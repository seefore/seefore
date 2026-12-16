// What a change writes, as its page shows it (src/model/diff.ts): each record with what it held
// before and what it holds after; a list or a map of entries by the entries that differ, with one
// entry as before at each side and the rest counted; an entry that changed by its lines that
// differ. Before is the model as it is, for an open change and a rejected one; an applied change
// has none. Then the model as it would be with an open change, which the pages under the change
// are drawn on, on the sample of the demo: the answer, the scenarios the change touches, and what
// it does to each outcome of a flow.
import { expect, test } from 'vitest';
import type { ModelRecord } from '../src/model/answer.ts';
import { catalogueOf } from '../src/model/catalogue.ts';
import { compareModels } from '../src/model/compare.ts';
import { asBeforeWords, asItWouldBe, changeWrites, entriesBetween, keyWritten, linesBetween, outcomesOf, outcomesWritten, scenariosTouched } from '../src/model/diff.ts';
import { readModel } from '../src/model/read.ts';
import type { SourceFile } from '../src/model/read.ts';
import { SAMPLE, SAMPLE_FILES } from '../src/ui/demo/sample.ts';
import { enteringModel, sources } from './golden.ts';

test('ending alternatives keep all the earlier demands even when the spelling, order or number of choices changes', () => {
  const model = (require: unknown, unchanged: unknown = 'data-order') =>
    new Map([['scenario-pay', { hidden: true, ends: { paid: { require, unchanged } } }]]);
  const card = { 'data-card': { status: ['held', 'charged'], answer: 'yes-received' } };
  const cash = { 'data-order': { method: 'cash' } };
  const original = model([card, cash]);
  const reordered = { 'data-card': { answer: ['yes-received'], status: ['charged', 'held'] } };
  expect(compareModels(original, model([cash, reordered], ['data-order']))).toEqual([]);
  expect(compareModels(original, model({ ...cash, ...card }))).toEqual([]);
  expect(compareModels(original, model({ 'data-card': { status: 'charged', answer: 'yes-received' } }))).toEqual([]);
  expect(compareModels(model(undefined), original)).toEqual([]);
  const wider = { 'data-card': { status: ['held', 'charged', 'released'], answer: 'yes-received' } };
  expect(compareModels(original, model([cash, wider]))).toMatchObject([{ rule: 'change-ending', message: expect.stringContaining('released') }]);
  const dropped = compareModels(original, new Map([['scenario-pay', { hidden: true, ends: { paid: {} } }]]));
  expect(dropped).toMatchObject([{ rule: 'change-ending', message: expect.stringMatching(/scenario-pay#paid.*data-card.answer.*no requirement.*unchanged.*data-order/) }]);
});

test('dropping a fact from one or both alternatives produces one finding for the ending', () => {
  const model = (count: number) => {
    const require = ['saved', 'sent'].map((row, i) => ({ 'data-notice': { row, ...(i < count ? { answer: 'accepted' } : {}) } }));
    return new Map([['scenario-notify', { ends: { done: { require } } }]]);
  };
  for (const count of [1, 0]) expect(compareModels(model(2), model(count))).toMatchObject([{ rule: 'change-ending', message: expect.stringContaining('data-notice.answer: accepted') }]);
});

test('a removed scenario is one finding, losing the ends key alone leaves the scenario in place', () => {
  const original = new Map([['scenario-called', { hidden: true, ends: { done: {}, refused: {} } }]]);
  expect(compareModels(original, new Map())).toMatchObject([{ rule: 'change-ending', message: expect.stringMatching(/scenario-called.*done.*refused/) }]);
  expect(compareModels(original, new Map([['scenario-called', { hidden: true }]])).map((diff) => diff.field)).toEqual(['ends.done', 'ends.refused']);
});

test('operations compare the Data that pass on each connection, including actions carrying nothing', () => {
  const model = (flow: Record<string, unknown>, data?: string[], to = 'resource-orders') => new Map([
    ['flow-save', flow],
    ['connection-orders', { to, data }],
    ['connection-events', { to: 'resource-events' }],
  ]);
  const write = { create: { 'connection-orders': ['data-order', 'data-note'], 'connection-events': [] } };
  const reordered = { create: { 'connection-events': [], 'connection-orders': ['data-note', 'data-order'] } };
  const original = model(write, ['data-order', 'data-note']);
  expect(compareModels(original, model(reordered, ['data-note', 'data-order', 'data-more']))).toEqual([]);
  expect(compareModels(original, model(write, ['data-order']))).toEqual([]);
  expect(compareModels(original, model({ create: { 'connection-orders': ['data-order'], 'connection-events': [] } }))).toMatchObject([
    { rule: 'change-operation', field: 'create.connection-orders', message: expect.stringMatching(/data-note.*to .*data-order/) },
  ]);
  expect(compareModels(original, model({ create: { 'connection-orders': ['data-order', 'data-note'] } }))).toMatchObject([
    { rule: 'change-operation', message: expect.stringMatching(/create.*connection-events.*no Data/) },
  ]);
  const send = { send: { 'connection-orders': ['data-order'] } };
  const sent = model(send, ['data-order'], 'app-orders');
  expect(compareModels(sent, model(send, ['data-order', 'data-note'], 'app-orders'))).toEqual([]);
  expect(compareModels(sent, model(send, ['data-order'], 'app-archive'))).toMatchObject([
    { rule: 'change-operation', field: 'to', connection: 'connection-orders', message: expect.stringMatching(/app-orders.*app-archive/) },
  ]);
  expect(compareModels(model({ read: { 'connection-orders': [] } }), new Map())).toMatchObject([{ rule: 'change-operation' }]);
});

test('debt is compared as declared IDs even if the number of exceptions stays the same', () => {
  const model = (debt?: string | string[]) => new Map([['rule-end', { debt }]]);
  const original = model(['scenario-a', 'scenario-b']);
  expect(compareModels(original, model(['scenario-b', 'scenario-a']))).toEqual([]);
  expect(compareModels(original, model('scenario-a'))).toEqual([]);
  expect(compareModels(model('scenario-a'), model(['scenario-a']))).toEqual([]);
  expect(compareModels(new Map(), model())).toEqual([]);
  expect(compareModels(original, model(['scenario-b', 'scenario-c']))).toMatchObject([{ rule: 'change-rule', message: 'Rule `rule-end` adds `scenario-c` to debt.' }]);
  expect(compareModels(new Map(), original)).toMatchObject([{ rule: 'change-rule', message: expect.stringMatching(/scenario-a.*scenario-b/) }]);
});

/** A record's file, a line an argument. */
const file = (path: string, ...lines: string[]): SourceFile => ({ path: `${path}.yaml`, text: `${lines.join('\n')}\n` });

/** A small shop: an API that writes the orders, an old store, and a scenario of four steps. */
const SHOP: SourceFile[] = [
  { path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' },
  file('systems/system-shop', 'name: Shop'),
  file('apps/app-api', 'name: API', 'in: system-shop', 'kind: service', 'description: Takes the orders.', 'technology:', '  - tech-go', '  - tech-sqlite'),
  file('stores/store-orders', 'name: Orders', 'in: system-shop', 'kind: database'),
  file('stores/store-old', 'name: Old orders', 'in: system-shop', 'kind: files'),
  file('technologies/tech-go', 'name: Go'),
  file('technologies/tech-sqlite', 'name: SQLite'),
  file('connections/connection-api-orders', 'from: app-api', 'to: store-orders', 'access: write', 'name: Saves the order'),
];

/** The shop with one change in it, its body as lines after its name and prompt; and what the change writes, as its page shows it. */
function written(...body: string[]) {
  const model = readModel([...SHOP, file('changes/change-a', 'name: A change', 'prompt: Make it so.', ...body)]);
  const catalogue = catalogueOf(model.records);
  return changeWrites(catalogue.record('change-a') as NonNullable<ReturnType<typeof catalogue.record>>, catalogue);
}

test('a short value stands for the one before; a key the record had not has no value before', () => {
  expect(keyWritten('description', 'Takes and keeps the orders.', { description: 'Takes the orders.' })).toEqual({ key: 'description', was: { text: 'Takes the orders.' }, now: { text: 'Takes and keeps the orders.' } });
  expect(keyWritten('description', 'Takes the orders.', { name: 'API' })).toEqual({ key: 'description', now: { text: 'Takes the orders.' } });
  // A value that is no string is YAML, as its file writes it; a list for a value that was none is no list of entries.
  expect(keyWritten('external', true, { external: false })).toEqual({ key: 'external', was: { yaml: 'false' }, now: { yaml: 'true' } });
  expect(keyWritten('technology', ['tech-go'], { technology: 'tech-go' })).toEqual({ key: 'technology', was: { text: 'tech-go' }, now: { yaml: '- tech-go' } });
});

test('a key taken out shows its value before, where there was one', () => {
  expect(keyWritten('technology', null, { technology: ['tech-go', 'tech-sqlite'] })).toEqual({ key: 'technology', was: { yaml: '- tech-go\n- tech-sqlite' }, out: true });
  expect(keyWritten('technology', null, { name: 'API' })).toEqual({ key: 'technology', out: true });
});

test('of a list, only the entries that differ are shown, with one entry as before at each side, and a run of two or more as before said in words', () => {
  const before = ['flow-take-payment', 'flow-reserve-stock', 'flow-pick-items', 'flow-pack-parcel', 'flow-print-label', { flow: 'flow-book-courier', on: { 'no-slot': 'next' } }, 'flow-hand-to-courier', 'flow-thank', 'flow-close'];
  // One changed, one put in after it, and one gone at the end.
  const after = [...before.slice(0, 5), { flow: 'flow-book-courier', on: { 'no-slot': 'courier-not-booked' } }, { flow: 'flow-copy-to-archive', in: 'app-engine' }, 'flow-hand-to-courier', 'flow-thank'];
  expect(entriesBetween('steps', before, after)).toEqual([
    { asBefore: '4 steps as before' },
    { same: '- flow-print-label' },
    // Of the entry that changed, only the line that differs is struck and written anew.
    { changed: [{ same: '- flow: flow-book-courier' }, { same: '  on:' }, { was: '    no-slot: next' }, { now: '    no-slot: courier-not-booked' }] },
    { put: '- flow: flow-copy-to-archive\n  in: app-engine' },
    { same: '- flow-hand-to-courier' },
    { same: '- flow-thank' },
    { gone: '- flow-close' },
  ]);
  // A string gone and another put in are two entries, not one that changed; one as before alone between two changes is shown, not counted.
  expect(entriesBetween('technology', ['tech-go', 'tech-sqlite'], ['tech-go', 'tech-postgres'])).toEqual([{ same: '- tech-go' }, { gone: '- tech-sqlite' }, { put: '- tech-postgres' }]);
  // An entry is known by the flow it names: a step written short and then long is one that changed.
  expect(entriesBetween('steps', ['flow-a', 'flow-b'], ['flow-a', { flow: 'flow-b', in: 'app-x' }])).toEqual([{ same: '- flow-a' }, { changed: [{ was: '- flow-b' }, { now: '- flow: flow-b' }, { now: '  in: app-x' }] }]);
  // Nothing differs: every entry is as before.
  expect(entriesBetween('steps', ['flow-a', 'flow-b'], ['flow-a', 'flow-b'])).toEqual([{ asBefore: '2 steps as before' }]);
});

test('a step that enters a scenario is known by that scenario: with a step put in before it and its route changed, it shows the lines that changed, as a step of a flow does', () => {
  const step = (key: string, id: string, route: string) => ({ [key]: id, on: { done: route } });
  const between = (key: string, id: string) => entriesBetween('steps', ['flow-hold', step(key, id, 'next')], ['flow-hold', 'flow-mark', step(key, id, 'stuck')]);
  const changed = (key: string, id: string) => [{ same: '- flow-hold' }, { changed: [{ same: `- ${key}: ${id}` }, { same: '  on:' }, { was: '    done: next' }, { now: '    done: stuck' }] }, { put: '- flow-mark' }];
  expect(between('flow', 'flow-release')).toEqual(changed('flow', 'flow-release'));
  expect(between('scenario', 'scenario-roll-back')).toEqual(changed('scenario', 'scenario-roll-back'));
});

test('of a map of entries, each entry is known by its key: one renamed, one put in and one gone, the rest as before', () => {
  const before = { ok: { name: 'Saved' }, full: { name: 'The store is full' }, slow: { name: 'No answer', set: { 'data-order': { status: 'late' } } }, lost: { name: 'Lost' } };
  const after = { ok: { name: 'Saved' }, full: { name: 'The store is full' }, slow: { name: 'No answer in time', set: { 'data-order': { status: 'late' } } }, kept: { name: 'Kept for later' } };
  expect(entriesBetween('outcomes', before, after)).toEqual([
    { same: 'ok:\n  name: Saved' },
    { same: 'full:\n  name: The store is full' },
    { changed: [{ same: 'slow:' }, { was: '  name: No answer' }, { now: '  name: No answer in time' }, { same: '  set:' }, { same: '    data-order:' }, { same: '      status: late' }] },
    { gone: 'lost:\n  name: Lost' },
    { put: 'kept:\n  name: Kept for later' },
  ]);
  // A list for a map is no list of entries.
  expect(entriesBetween('outcomes', before, ['ok'])).toBeUndefined();
});

test('the lines of two texts, and how a run of entries as before is said', () => {
  expect(linesBetween('a\nb\nc', 'a\nB\nc\nd')).toEqual([{ same: 'a' }, { was: 'b' }, { now: 'B' }, { same: 'c' }, { now: 'd' }]);
  expect([asBeforeWords(1, 'steps'), asBeforeWords(4, 'steps'), asBeforeWords(1, 'technology'), asBeforeWords(3, 'data'), asBeforeWords(2, 'access')]).toEqual(['1 step as before', '4 steps as before', '1 entry as before', '3 entries as before', '2 entries as before']);
});

const BODY = [
  'add:',
  '  stores/store-new:',
  '    name: New orders',
  '    in: system-shop',
  '    kind: files',
  '  connections/connection-api-new:',
  '    from: app-api',
  '    to: store-new',
  '    access: write',
  'update:',
  '  apps/app-api:',
  '    description: Takes and keeps the orders.',
  '    technology:',
  '      - tech-go',
  '      - tech-postgres',
  '    kind: null',
  'remove:',
  '  - stores/store-old',
];

test('an open change: a record added is its lines and the name it gives it, one removed the lines the model holds, and an update its keys against the model', () => {
  expect(written(...BODY)).toEqual({
    before: true,
    records: [
      { verb: 'add', path: 'stores/store-new', id: 'store-new', name: 'New orders', lines: 'name: New orders\nin: system-shop\nkind: files' },
      // A connection with no name is known by its ends, a record the change adds by the name it gives it.
      { verb: 'add', path: 'connections/connection-api-new', id: 'connection-api-new', name: 'API → New orders', lines: 'from: app-api\nto: store-new\naccess: write' },
      {
        verb: 'update',
        path: 'apps/app-api',
        id: 'app-api',
        name: 'API',
        keys: [
          { key: 'description', was: { text: 'Takes the orders.' }, now: { text: 'Takes and keeps the orders.' } },
          { key: 'technology', entries: [{ same: '- tech-go' }, { gone: '- tech-sqlite' }, { put: '- tech-postgres' }] },
          { key: 'kind', was: { text: 'service' }, out: true },
        ],
      },
      { verb: 'remove', path: 'stores/store-old', id: 'store-old', name: 'Old orders', lines: 'name: Old orders\nin: system-shop\nkind: files' },
    ],
  });
});

test('a rejected change is shown against the model as it is, as an open one; a record it names that the model has not has no value before', () => {
  const rejected = written(...BODY, 'status: rejected', 'why: Not now.');
  expect(rejected).toEqual({ ...written(...BODY), before: true });
  const gone = written('update:', '  apps/app-gone:', '    description: Here.', 'remove:', '  - stores/store-gone', 'status: rejected', 'why: Not now.');
  expect(gone.records).toEqual([
    { verb: 'update', path: 'apps/app-gone', id: 'app-gone', name: 'app-gone', keys: [{ key: 'description', now: { text: 'Here.' } }] },
    { verb: 'remove', path: 'stores/store-gone', id: 'store-gone', name: 'store-gone' },
  ]);
});

test('an applied change has no before: each key is the value it wrote alone, a key taken out says only that, and a record removed has no lines', () => {
  expect(written(...BODY, 'status: applied')).toEqual({
    before: false,
    records: [
      { verb: 'add', path: 'stores/store-new', id: 'store-new', name: 'New orders', lines: 'name: New orders\nin: system-shop\nkind: files' },
      { verb: 'add', path: 'connections/connection-api-new', id: 'connection-api-new', name: 'API → New orders', lines: 'from: app-api\nto: store-new\naccess: write' },
      {
        verb: 'update',
        path: 'apps/app-api',
        id: 'app-api',
        name: 'API',
        keys: [
          { key: 'description', now: { text: 'Takes and keeps the orders.' } },
          { key: 'technology', now: { yaml: '- tech-go\n- tech-postgres' } },
          { key: 'kind', out: true },
        ],
      },
      { verb: 'remove', path: 'stores/store-old', id: 'store-old', name: 'Old orders' },
    ],
  });
});

test('a change with no body writes nothing', () => {
  expect(written()).toEqual({ before: true, records: [] });
});

// ---- the model as it would be, on the sample of the demo

/** The sample, with the text of a file changed as given. */
const sample = (path: string, change: (text: string) => string): SourceFile[] => SAMPLE_FILES.map((file) => (file.path === path ? { ...file, text: change(file.text) } : file));
const FEE = 'changes/change-late-cancel-fee.yaml';

test('the answer as it would be with an open change: the records it adds and updates as the check read them, none it removes, every other as it is, and what the check says of that model', () => {
  const after = asItWouldBe(SAMPLE, 'change-late-cancel-fee');
  if (after === undefined) throw new Error('The sample lays its fuller change.');
  const ids = (records: readonly ModelRecord[]) => records.map((record) => record.id);
  // The records it adds are there, and the line of context it removes is not; the changes and the reviews stay.
  expect(ids(after.records)).toEqual(expect.arrayContaining(['data-fee', 'flow-check-late', 'flow-tell-billing-cancel', 'flow-charge-fee', 'flow-fee-later', 'rule-fee-only-when-late', 'change-late-cancel-fee', 'review-late-cancel-fee']));
  expect(ids(after.records)).not.toContain('context-free-cancel');
  expect(after.records).toHaveLength(SAMPLE.records.length + 6 - 1);
  // A record it updates is as the check read it there; one it does not write is today's, the same.
  const laid = SAMPLE.laid?.find((each) => each.change === 'change-late-cancel-fee');
  expect(after.records.find((record) => record.id === 'scenario-cancel-a-ride')).toBe(laid?.records.find((record) => record.id === 'scenario-cancel-a-ride'));
  expect(after.records.find((record) => record.id === 'flow-release-hold')).toBe(SAMPLE.records.find((record) => record.id === 'flow-release-hold'));
  // In the order of their files, as the check reads them.
  expect(after.records.map((record) => record.file)).toEqual(after.records.map((record) => record.file).sort());
  // What the check says there: the scenario it rewrites walked anew, the rule broken today holding, its new rule holding, no error, and nothing laid.
  expect(after.walks?.['scenario-cancel-a-ride']?.endings).toEqual({ cancelled: 6, 'cancelled-with-fee': 1, 'fee-later': 1, 'too-late': 1, untold: 8 });
  expect(after.rulings?.['rule-no-hold-left']?.state).toBe('holds');
  expect(after.rulings?.['rule-fee-only-when-late']?.state).toBe('holds');
  expect(after.problems.filter((problem) => problem.severity === 'error')).toEqual([]);
  expect(after.problems.map((problem) => `${problem.rule} ${problem.file}`)).toContain('scenario-assumes scenarios/scenario-cancel-a-ride.yaml');
  expect([after.name, after.folder, after.laid]).toEqual(['City rides', 'city-rides', undefined]);
});

test('there is no answer as it would be with a change that is not laid: none of that id, one decided, or one with an error of its own', () => {
  expect(asItWouldBe(SAMPLE, 'change-none')).toBeUndefined();
  expect(asItWouldBe(SAMPLE, 'review-late-cancel-fee')).toBeUndefined();
  const applied = { ...readModel(sample(FEE, (text) => `${text}status: applied\n`)), folder: 'city-rides' };
  expect(asItWouldBe(applied, 'change-late-cancel-fee')).toBeUndefined();
  const faulty = { ...readModel(sample(FEE, (text) => text.replace('  - context/context-free-cancel', '  - context/context-no-such'))), folder: 'city-rides' };
  expect(faulty.problems.some((problem) => problem.file === FEE && problem.severity === 'error')).toBe(true);
  expect(asItWouldBe(faulty, 'change-late-cancel-fee')).toBeUndefined();
  // The other change is laid all the same.
  expect(asItWouldBe(faulty, 'change-cache-sessions')?.records.some((record) => record.id === 'connection-api-sessions')).toBe(true);
});

test('the scenarios a change touches: those it writes, in the order of its body, then those that run a flow it writes, by name; none where it writes neither', () => {
  const touched = (files: readonly SourceFile[], id: string) => {
    const model = { ...readModel(files), folder: 'city-rides' };
    const after = asItWouldBe(model, id);
    return after === undefined ? undefined : scenariosTouched(catalogueOf(model.records).record(id) as ModelRecord, catalogueOf(after.records));
  };
  // The fuller change rewrites one scenario; the flows it adds run in that one alone.
  expect(touched(SAMPLE_FILES, 'change-late-cancel-fee')).toEqual([{ id: 'scenario-cancel-a-ride', verb: 'update' }]);
  expect(touched(SAMPLE_FILES, 'change-cache-sessions')).toEqual([]);
  // A change that updates a flow alone changes each scenario that runs it, by name; one that removes a scenario removes it.
  const small = 'changes/change-cache-sessions.yaml';
  // These preview edits intentionally change the set of fields the original base covers.
  const unmarked = (text: string) => text.replace(/base:[\s\S]*?update:/, 'update:');
  expect(touched(sample(small, (text) => `${unmarked(text)}  flows/flow-free-driver:\n    name: Free the driver\n`), 'change-cache-sessions')).toEqual([
    { id: 'scenario-cancel-a-ride', verb: 'update' },
    { id: 'scenario-finish-and-pay', verb: 'update' },
  ]);
  expect(touched(sample(small, (text) => `${unmarked(text)}remove:\n  - scenarios/scenario-ask-for-a-ride\n`), 'change-cache-sessions')).toEqual([{ id: 'scenario-ask-for-a-ride', verb: 'remove' }]);
});

test('the outcomes of a flow as a change would make it: each with what the change does to it, against the flow as it is, and those it takes out last; a flow with none has its one `ok`', () => {
  const hold = { name: 'Hold the fare on the card', outcomes: { ok: { name: 'The fare is held' }, refused: { name: 'The card is refused' }, 'no-answer': { name: 'No answer' } } };
  expect(outcomesWritten({ ...hold, outcomes: { ok: { name: 'The fare is held' }, refused: { name: 'The bank refuses the card' }, expired: { name: 'The card has expired' } } }, hold)).toEqual([
    { id: 'ok', fields: { name: 'The fare is held' } },
    { id: 'refused', fields: { name: 'The bank refuses the card' }, verb: 'update' },
    { id: 'expired', fields: { name: 'The card has expired' }, verb: 'add' },
    { id: 'no-answer', fields: { name: 'No answer' }, verb: 'remove' },
  ]);
  // A flow that writes no outcome has one, `ok`, named by the flow: given outcomes, the one it had is changed where they differ.
  expect(outcomesOf({ name: 'Ask for a ride' })).toEqual([['ok', { name: 'Ask for a ride' }]]);
  expect(outcomesWritten({ name: 'Give the fare back', outcomes: { ok: { name: 'The fare is given back' }, 'no-answer': { name: 'No answer' } } }, { name: 'Give the fare back' }).map((each) => `${each.id} ${each.verb ?? 'as before'}`)).toEqual(['ok update', 'no-answer add']);
  expect(outcomesWritten({ name: 'Ask for a ride', at: 'app-b' }, { name: 'Ask for a ride', at: 'app-a' })).toEqual([{ id: 'ok', fields: { name: 'Ask for a ride' } }]);
  // A flow the change adds has none before: each of its outcomes is added.
  expect(outcomesWritten(hold, undefined).map((each) => each.verb)).toEqual(['add', 'add', 'add']);
});

test('a change that updates a scenario touches each scenario that enters it, straight or through another; so does one that updates a flow of it', () => {
  const m = enteringModel();
  m['scenario-middle'] = { name: 'Roll back, then tell', hidden: true, steps: [{ scenario: 'scenario-roll-back', on: { undone: 'told', stuck: 'told' } }], ends: { told: { name: 'Told.' } } };
  m['scenario-outer'] = { name: 'Outer', feature: 'feature-refund', steps: [{ scenario: 'scenario-middle', on: { told: 'done' } }], ends: { done: { name: 'Done.' } } };
  const touched = (update: string, keys: Record<string, unknown>) => {
    const files = [...sources({ ...m, 'change-x': { name: 'X', prompt: 'Change it.', update: { [update]: keys } } })];
    const model = { ...readModel(files), folder: 'shop' };
    const after = asItWouldBe(model, 'change-x');
    return after === undefined ? undefined : scenariosTouched(catalogueOf(model.records).record('change-x') as ModelRecord, catalogueOf(after.records));
  };
  expect(touched('scenarios/scenario-roll-back', { name: 'Roll the order back' })).toEqual([
    { id: 'scenario-roll-back', verb: 'update' },
    { id: 'scenario-outer', verb: 'update' },
    { id: 'scenario-refund', verb: 'update' },
    { id: 'scenario-middle', verb: 'update' },
  ]);
  expect(touched('flows/flow-release', { name: 'Free the order' })?.map((each) => each.id)).toEqual(['scenario-outer', 'scenario-refund', 'scenario-roll-back', 'scenario-middle']);
  expect(touched('flows/flow-pay-back', { name: 'Pay back' })).toEqual([{ id: 'scenario-refund', verb: 'update' }]);
});

test('scenario headings stay distinct from steps even with the same title as a flow id', () => {
  const heading = { stage: 'flow-save' };
  const step = { flow: 'flow-save' };
  const diff = (before: unknown[], after: unknown[]) => entriesBetween('steps', before, after);
  expect(diff([step], [heading, step])).toEqual([{ put: '- stage: flow-save' }, { same: '- flow: flow-save' }]);
  expect(diff([step], [heading])).toEqual([{ gone: '- flow: flow-save' }, { put: '- stage: flow-save' }]);
  expect(diff([heading], [step])).toEqual([{ gone: '- stage: flow-save' }, { put: '- flow: flow-save' }]);
  const repeated = [heading, 'flow-check', heading, 'flow-save'];
  expect(diff(repeated, repeated)).toEqual([{ asBefore: '2 steps as before' }]);
  expect(diff([heading, 'flow-check'], [heading, 'flow-check', heading, 'flow-save'])).toEqual([
    { same: '- stage: flow-save' }, { same: '- flow-check' }, { put: '- stage: flow-save' }, { put: '- flow-save' },
  ]);
});

test('removing a stage keeps a single unchanged step and its heading visible on either side', () => {
  const before = [{ stage: 'S1' }, 'flow-1', { stage: 'S2' }, 'flow-2', { stage: 'S3' }, 'flow-3'];
  const after = before.filter((_, i) => i !== 2);
  expect(entriesBetween('steps', before, after)).toEqual([
    { same: '- stage: S1' }, { same: '- flow-1' }, { gone: '- stage: S2' },
    { same: '- flow-2' }, { same: '- stage: S3' }, { same: '- flow-3' },
  ]);
});

test('declaration comparison reports losses by effective step and ignores headings, stronger checks and map order', () => {
  const fact = { 'data-order': { status: 'paid' } };
  const flow = 'flow-save';
  const trigger = { name: 'Buy', data: ['data-order'] };
  const old = new Map([['scenario-pay', { trigger, init: fact, steps: [{ flow, when: fact, on: { failed: 'stop' } }] }]]);
  const now = new Map([['scenario-pay', { trigger: { name: 'Buy' }, steps: [{ stage: 'Pay' }, { flow, on: { failed: 'next' } }] }]]);
  const diffs = compareModels(old, now);
  expect(diffs.map(d => d.rule)).toEqual(Array(4).fill('change-journey'));
  expect(diffs.map(d => d.message)).toMatchObject([expect.stringContaining('data-order.status: paid'), expect.stringContaining('data-order'), expect.stringMatching(/flow-save.*paid/), expect.stringMatching(/failed.*stop.*next/)]);
  expect(compareModels(now, old)).toEqual([]);
  const rule = (outside: string[]) => new Map([['rule-a', { outside }]]);
  expect(compareModels(rule(['app-a', 'app-b']), rule(['app-b', 'app-a']))).toEqual([]);
  expect(compareModels(rule(['app-a']), rule(['app-b']))).toMatchObject([{ rule: 'change-rule', message: expect.stringMatching(/outside.*app-a.*app-b/) }]);
});

test('lost assignments, reads, result classes and added outbound Data have distinct evidence', () => {
  const model = (flow: Record<string, unknown>) => new Map([['flow-f', flow], ['connection-a', { to: 'app-a' }]]);
  const before = model({ send: { 'connection-a': [] }, outcomes: { ok: { set: { 'data-card': { status: 'paid' } } }, lost: {} } });
  const after = model({ send: { 'connection-a': ['data-card'] }, outcomes: { ok: {}, 'ok-lost': {} } });
  expect(compareModels(before, after).map(d => d.message)).toMatchObject([expect.stringContaining('data-card'), expect.stringContaining('data-card.status'), expect.stringMatching(/lost.*ok-lost.*success class/)]);
  expect(compareModels(model({ read: { 'connection-a': ['data-id'] } }), model({ read: { 'connection-a': [] } }))).toMatchObject([{ message: expect.stringMatching(/read.*data-id/) }]);
});

test('two arrivals with identical inputs still count as two starts, independent of captions and order', () => {
  const arrive = (name: string, data = ['data-order']) => ({ name, by: 'app-shop', data });
  const scenario = (...trigger: ReturnType<typeof arrive>[]) => new Map([['scenario-pay', { trigger }]]);
  const a = arrive('A counter sale');
  const b = arrive('A phone sale');
  const more = arrive('A delivery', ['data-order', 'data-address']);
  expect(compareModels(scenario(a, b), scenario(a))).toMatchObject([{ rule: 'change-journey', message: expect.stringContaining(b.name) }]);
  expect(compareModels(scenario(a, b), scenario(b))).toMatchObject([{ rule: 'change-journey', message: expect.stringContaining(a.name) }]);
  expect(compareModels(scenario(a, b), scenario(b, arrive('New caption')))).toEqual([]);
  expect(compareModels(scenario(a, more), scenario(more, a, b))).toEqual([]);
});

test('split, combined and reordered starting cases compare by concrete fact combinations', () => {
  const given = (status: string | string[]) => ({ 'data-card': { status, region: ['local', 'abroad'] } });
  const scenario = (init: unknown) => new Map([['scenario-pay', { init }]]);
  const combined = scenario(given(['active', 'expired']));
  const split = scenario([given('expired'), given('active')]);
  expect(compareModels(combined, split)).toEqual([]);
  expect(compareModels(split, combined)).toEqual([]);
  const lost = compareModels(combined, scenario(given('active')));
  expect(lost.length).toBeGreaterThan(0);
  for (const diff of lost) {
    expect(diff.message).toContain('expired');
    expect(diff.message).not.toContain('active');
  }
});

test('enlarged arrivals can trade matches, and losing a payload differs from losing an arrival', () => {
  const arrived = (name: string, ...data: string[]) => ({ name, data: ['data-card', ...data] });
  const scenario = (...trigger: ReturnType<typeof arrived>[]) => new Map([['scenario-pay', { trigger }]]);
  const a = arrived('A', 'data-voucher');
  const b = arrived('B', 'data-payment');
  const both = arrived('Both', 'data-payment', 'data-voucher');
  const extra = arrived('Extra', 'data-other', 'data-voucher');
  for (const old of [scenario(a, b), scenario(b, a)]) {
    for (const now of [scenario(both, extra), scenario(extra, both)]) expect(compareModels(old, now)).toEqual([]);
  }
  expect(compareModels(scenario(a), scenario(arrived('A')))).toMatchObject([{ message: expect.stringMatching(/trigger .*A.*lost .*data-voucher/) }]);
});

test('compare removed safeguards by effective id, leave ordinary steps quiet and distinguish unrelated guards', () => {
  const steps = (...steps: unknown[]) => new Map([['scenario-pay', { steps }]]);
  const guarded = (status: string) => ({ flow: 'flow-check', id: 'check', when: { 'data-card': { status } } });
  const reject = { flow: 'flow-authorize', on: { ok: 'next', denied: 'stopped' } };
  const old = steps(guarded('paid'), reject, 'flow-log', 'flow-save');
  expect(compareModels(old, steps('flow-save'))).toMatchObject([
    { rule: 'change-journey', message: expect.stringMatching(/check.*guard.*paid/) },
    { rule: 'change-journey', message: expect.stringMatching(/flow-authorize.*denied.*stopped/) },
  ]);
  expect(compareModels(old, steps(reject, guarded('unpaid'), 'flow-save'))).toMatchObject([{ message: expect.stringContaining('changed the guard') }]);
  expect(compareModels(old, steps(reject, guarded('paid')))).toEqual([]);
});
