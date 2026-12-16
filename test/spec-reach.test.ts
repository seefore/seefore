// The golden rows of `spec/05-reach.md`: an error in one record stops only the walks and the rules
// that need that record. Each row is a test, on the golden model of the spec with a second
// scenario beside `scenario-pay`.
import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { EXAMPLE } from '../scripts/example.ts';
import type { ModelRead, Problem, Ruling } from '../src/model/answer.ts';
import { Barred, Guarded, neededBy } from '../src/model/check.ts';
import { asItWouldBe } from '../src/model/diff.ts';
import { ofModel } from '../src/model/folders.ts';
import { readModel } from '../src/model/read.ts';
import { walk } from '../src/model/walk.ts';
import { readTexts } from '../src/server/files.ts';
import { RECIPES, changed, enteringModel, read, recipe, sources } from './golden.ts';
import type { Files, Model } from './golden.ts';
import { payment } from './groups.ts';

/** `scenario-check` only verifies the card at the gateway: it needs neither the engine, nor the payment service, nor the payment. */
const CHECK = {
  name: 'Check a card',
  feature: 'feature-pay',
  trigger: { name: 'A shopper shows a card', by: 'person-shopper', over: 'connection-shopper-gateway', data: 'data-card' },
  steps: [{ flow: 'flow-verify', on: { ok: 'fine', expired: 'refused' } }],
  ends: { fine: { name: 'The card is fine.', require: { 'data-card': { status: 'active' } } }, refused: { name: 'The card is refused.', require: { 'data-card': { status: 'expired' } } } },
};
const R = (kind: string, rest: Record<string, unknown>): Record<string, unknown> => ({ kind, name: 'A rule', ...rest });
const BURN = R('state', { change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } });
/** A rule of state on the card's status, which `verify` sets in both scenarios. */
const CARD = R('state', { change: { 'data-card': 'status' }, must: { 'data-card': { status: 'unset' } } });
/** A rule of end that a journey of `scenario-check` breaks, at `fine`, and journeys of `scenario-pay` too. */
const EXPIRED = R('end', { must: { 'data-card': { status: 'expired' } } });
const SHAPE = R('shape', { never: { from: { kind: 'people' }, to: { within: 'store-db' } } });
const WAY = R('way', { from: 'app-gateway', to: 'store-db', through: 'app-engine' });
/** A rule of place with `never`: the voucher never reaches the payment service. It reads every flow and connection. */
const NEVER = R('place', { data: 'data-voucher', at: 'app-no-such', never: true });

/** The model of the rows: the golden model, `scenario-check`, the rules given, each under its id, and what a row changes. */
const two = (rules: Record<string, Record<string, unknown>> = { 'rule-burn': BURN }, change?: (m: Model) => void): Model =>
  changed((m) => {
    m['scenario-check'] = structuredClone(CHECK);
    Object.assign(m, structuredClone(rules));
    change?.(m);
  });
/** A file with a quote left open: it does not read. */
const OPEN = 'name: "Left open\n';
/** The model with the payment service's file left open, which `scenario-pay` needs and `scenario-check` does not. */
const broken = (rules?: Record<string, Record<string, unknown>>): Files => ({ ...two(rules), 'system-payment': OPEN });

const errors = (model: ModelRead): string[] => model.problems.filter((problem) => problem.severity === 'error').map((problem) => `${problem.rule} ${problem.file}`);
const toldAs = (model: ModelRead, rule: string): Problem[] => model.problems.filter((problem) => problem.rule === rule);
const ruling = (model: ModelRead, id = 'rule-a'): Ruling | undefined => model.rulings?.[id];
/** What is told of a rule at its own file, each as its rule. */
const toldOf = (model: ModelRead, id = 'rule-a'): string[] => model.problems.filter((problem) => problem.record === id && problem.file.startsWith('rules/')).map((problem) => problem.rule);

test('the model as it is: both scenarios are walked, `rule-burn` holds (looked at 1), and nothing waits', () => {
  const model = read(two());
  expect(Object.keys(model.walks ?? {})).toEqual(['scenario-check', 'scenario-pay']);
  expect(model.walks?.['scenario-check']?.endings).toEqual({ fine: 1, refused: 1 });
  expect('notWalked' in model).toBe(false);
  expect(model.rulings).toEqual({ 'rule-burn': { state: 'holds', looked: 1, breaks: [], debt: [] } });
  expect(toldAs(model, 'scenario-not-walked')).toEqual([]);
});

test('`system-payment` with a quote left open: yaml-strict; `scenario-check` is walked as it was; `scenario-pay` is not, and is told so with the record it needs', () => {
  const model = read(broken());
  expect(errors(model)).toEqual(['yaml-strict systems/system-payment.yaml']);
  expect(model.walks).toEqual({ 'scenario-check': read(two()).walks?.['scenario-check'] });
  expect(model.notWalked).toEqual({ 'scenario-pay': ['system-payment'] });
  expect(toldAs(model, 'scenario-not-walked')).toMatchObject([
    {
      severity: 'info',
      file: 'scenarios/scenario-pay.yaml',
      record: 'scenario-pay',
      message: 'The scenario `scenario-pay` is not walked: it needs `system-payment`, which has an error.',
      fix: 'Mend `systems/system-payment.yaml` first.',
      second: { file: 'systems/system-payment.yaml', record: 'system-payment' },
    },
  ]);
});

test('the same, and a rule of state on the card, which both scenarios set: not-judged, looked at 2; it waits for `scenario-pay`, 1 of 2 walked', () => {
  const model = read(broken({ 'rule-a': CARD }));
  expect(ruling(read(two({ 'rule-a': CARD })))).toEqual({ state: 'holds', looked: 4, breaks: [], debt: [] });
  expect(ruling(model)).toEqual({ state: 'not-judged', looked: 2, breaks: [], debt: [], waits: { records: [], scenarios: ['scenario-pay'], walked: 1, of: 2 } });
  expect(toldAs(model, 'rule-not-judged')).toMatchObject([
    { severity: 'info', file: 'rules/rule-a.yaml', message: 'The rule `rule-a`, “A rule” is not judged: it found no break in the 1 of 2 scenarios that were walked, and `scenario-pay` was not walked.', fix: 'Mend `systems/system-payment.yaml` first.' },
  ]);
});

test('the same, and `rule-burn`, which only `scenario-pay` meets: not-judged, it looked at nothing in the scenario walked; no rule-looks-at-nothing', () => {
  const model = read(broken());
  expect(ruling(model, 'rule-burn')).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: [], scenarios: ['scenario-pay'], walked: 1, of: 2 } });
  expect(toldOf(model, 'rule-burn')).toEqual(['rule-not-judged']);
  expect(toldAs(model, 'rule-not-judged')[0]?.message).toBe('The rule `rule-burn`, “A rule” is not judged: it looked at nothing in the 1 of 2 scenarios that were walked, and `scenario-pay` was not walked.');
});

test('the same, and a rule of state with `never` and `after`: where `scenario-check` meets `after`, not-judged, looked at 1, it found no break; where it does not, it looked at nothing', () => {
  const never = (after: Record<string, unknown>) => ({ 'rule-a': R('state', { after, change: { 'data-card': 'status' }, never: true }) });
  const met = never({ 'data-card': { status: 'active' } });
  expect(ruling(read(two(met)))).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
  const model = read(broken(met));
  expect(ruling(model)).toEqual({ state: 'not-judged', looked: 1, breaks: [], debt: [], waits: { records: [], scenarios: ['scenario-pay'], walked: 1, of: 2 } });
  expect(toldAs(model, 'rule-not-judged')[0]?.message).toBe('The rule `rule-a`, “A rule” is not judged: it found no break in the 1 of 2 scenarios that were walked, and `scenario-pay` was not walked.');
  // Only `scenario-pay` burns a voucher: in the scenario walked, `after` is never met.
  const unmet = read(broken(never({ 'data-voucher': { status: 'burned' } })));
  expect(ruling(unmet)).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: [], scenarios: ['scenario-pay'], walked: 1, of: 2 } });
  expect(toldAs(unmet, 'rule-not-judged')[0]?.message).toBe('The rule `rule-a`, “A rule” is not judged: it looked at nothing in the 1 of 2 scenarios that were walked, and `scenario-pay` was not walked.');
});

test('the same, and a rule of end that `scenario-check` breaks: broken, `scenario-check at fine`; a break that a journey shows is told all the same', () => {
  const model = read(broken({ 'rule-a': EXPIRED }));
  expect(ruling(model)).toEqual({ state: 'broken', looked: 2, breaks: ['scenario-check at fine'], debt: [] });
  expect(errors(model)).toContain('rules/rule-a scenarios/scenario-check.yaml');
});

test('the same rule with `debt: scenario-pay`: broken, and no rule-debt-paid, since what stands in debt may break it in what was not walked', () => {
  const owing = { 'rule-a': { ...EXPIRED, debt: 'scenario-pay' } };
  expect(ruling(read(two(owing)))).toMatchObject({ state: 'broken', breaks: ['scenario-check at fine'], debt: ['scenario-pay'] });
  const model = read(broken(owing));
  expect(ruling(model)).toMatchObject({ state: 'broken', breaks: ['scenario-check at fine'], debt: [] });
  expect(toldAs(model, 'rule-debt-paid')).toEqual([]);
});

test('the same fault, and a rule of shape; a rule of ways: not-judged, each, and it waits for `system-payment`', () => {
  for (const rule of [SHAPE, WAY]) {
    expect(ruling(read(two({ 'rule-a': rule }))), String(rule['kind'])).toMatchObject({ state: 'holds' });
    const model = read(broken({ 'rule-a': rule }));
    expect(ruling(model), String(rule['kind'])).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: ['system-payment'], scenarios: [] } });
    expect(toldAs(model, 'rule-not-judged')[0]).toMatchObject({ message: 'The rule `rule-a`, “A rule” is not judged: it looks at every part and connection, and `system-payment` has an error.', fix: 'Mend `systems/system-payment.yaml` first.' });
  }
});

/** A step of `scenario-pay` that names no flow: an error of the scenario's own. */
const noFlow = (m: Model) => void ((m['scenario-pay']['steps'] as unknown[])[1] = 'flow-no-such');
/** `flow-pay` at a store, where no flow is: an error of the flow. */
const atStore = (m: Model) => void (m['flow-pay']['at'] = 'store-db');

test('a fault in a spare Data, in `flow-pay`, or in `scenario-pay` itself; the same two rules: holds, each, for they look at no Data, no flow and no scenario', () => {
  for (const rule of [SHAPE, WAY]) {
    const rules = { 'rule-a': rule };
    for (const model of [{ ...two(rules), 'data-spare': OPEN }, two(rules, atStore), two(rules, noFlow)]) {
      expect(errors(read(model)).length).toBeGreaterThan(0);
      expect(ruling(read(model))).toEqual(ruling(read(two(rules))));
    }
  }
});

test('`flow-pay` at a store, and a rule of place with `never`: not-judged, it waits for `flow-pay`; with a fault in a spare Data in its place: holds', () => {
  const rules = { 'rule-a': R('place', { data: 'data-voucher', at: 'system-payment', never: true }) };
  expect(ruling(read(two(rules)))).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
  const model = read(two(rules, atStore));
  expect(ruling(model)).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: ['flow-pay'], scenarios: [] } });
  expect(toldAs(model, 'rule-not-judged')[0]?.message).toBe('The rule `rule-a`, “A rule” is not judged: it reads every part, connection, flow and scenario, and `flow-pay` has an error.');
  expect(ruling(read({ ...two(rules), 'data-spare': OPEN }))).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
});

test('a fault in `data-payment`, and a rule of state that names it: not-judged, "it needs `data-payment`, which has an error"; no walk notes it', () => {
  const rules = { 'rule-a': R('state', { change: { 'data-payment': 'status' }, to: 'approved', must: { 'data-card': { status: 'active' } } }) };
  expect(ruling(read(two(rules)))).toMatchObject({ state: 'holds' });
  const model = read({ ...two(rules), 'data-payment': OPEN });
  expect(model.notWalked).toEqual({ 'scenario-pay': ['data-payment'] });
  expect(ruling(model)).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: ['data-payment'], named: true, scenarios: [] } });
  expect(toldAs(model, 'rule-not-judged')[0]).toMatchObject({ message: 'The rule `rule-a`, “A rule” is not judged: it needs `data-payment`, which has an error.', fix: 'Mend `data/data-payment.yaml` first.' });
  expect(model.walks?.['scenario-check']?.broken).toEqual([]);
});

test('a step of `scenario-pay` that names no flow: scenario-steps; it is not walked, and its error says why: no scenario-not-walked; `scenario-check` is walked', () => {
  const model = read(two(undefined, noFlow));
  expect(errors(model)).toEqual(['scenario-steps scenarios/scenario-pay.yaml']);
  expect(model.notWalked).toEqual({ 'scenario-pay': ['scenario-pay'] });
  expect(toldAs(model, 'scenario-not-walked')).toEqual([]);
  expect(Object.keys(model.walks ?? {})).toEqual(['scenario-check']);
});

test('`stores/system-payment.yaml` beside `systems/system-payment.yaml`: id-unique; `scenario-pay`, which needs that id, is not walked, and `scenario-check` is walked', () => {
  const model = read({ ...two(), 'stores/system-payment.yaml': { name: 'Payments', in: 'system-shop', kind: 'database' } });
  expect(errors(model)).toEqual(expect.arrayContaining(['id-unique stores/system-payment.yaml', 'id-unique systems/system-payment.yaml']));
  expect(Object.keys(model.notWalked ?? {})).toEqual(['scenario-pay']);
  expect(Object.keys(model.walks ?? {})).toEqual(['scenario-check']);
});

test('`technologies/system-shop.yaml` beside `systems/system-shop.yaml`, or `features/data-payment.yaml` beside the Data: id-unique; the file no walk reads hides nothing: what needs the id is not walked, and a rule that names it is not judged', () => {
  const rules = { 'rule-a': R('place', { data: 'data-card', at: 'system-shop', must: { 'data-payment': { status: 'unset' } } }) };
  expect(ruling(read(two(rules)))).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
  for (const [beside, id, own, kept] of [
    ['technologies/system-shop.yaml', 'system-shop', 'systems/system-shop.yaml', ['scenario-check', 'scenario-pay']],
    ['features/data-payment.yaml', 'data-payment', 'data/data-payment.yaml', ['scenario-pay']],
  ] as const) {
    const model = read({ ...two(rules), [beside]: { name: 'Held twice' } });
    expect(errors(model), beside).toEqual(expect.arrayContaining([`id-unique ${own}`, `id-unique ${beside}`]));
    expect(model.notWalked, beside).toEqual(Object.fromEntries(kept.map((scenario) => [scenario, [id]])));
    expect(Object.keys(model.walks ?? {}), beside).toEqual(['scenario-check', 'scenario-pay'].filter((scenario) => !kept.some((each) => each === scenario)));
    // What is to mend is said by the record's own file, which the walk would read.
    for (const told of toldAs(model, 'scenario-not-walked')) expect(told, beside).toMatchObject({ fix: `Mend \`${own}\` first.`, second: { file: own, record: id } });
    expect(toldAs(model, 'scenario-not-walked').length, beside).toBe(kept.length);
    expect(ruling(model), beside).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: [id], named: true, scenarios: [] } });
    expect(toldOf(model), beside).toEqual(['rule-not-judged']);
  }
});

test('a file `sytems/system-x.yaml`: unknown-folder; both scenarios are walked and `rule-burn` holds; a rule of shape is not-judged, and waits for that path', () => {
  const model = read({ ...two({ 'rule-burn': BURN, 'rule-a': SHAPE }), 'sytems/system-x.yaml': { name: 'X' } });
  expect(errors(model)).toEqual(['unknown-folder sytems/system-x.yaml']);
  expect(Object.keys(model.walks ?? {})).toEqual(['scenario-check', 'scenario-pay']);
  expect('notWalked' in model).toBe(false);
  expect(ruling(model, 'rule-burn')).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
  expect(ruling(model)).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: ['sytems/system-x.yaml'], scenarios: [] } });
});

test('a fault in `feature-pay`, in a technology or in a repository: both scenarios are walked, and every rule is judged', () => {
  const rules = { 'rule-burn': BURN, 'rule-a': SHAPE, 'rule-b': WAY };
  for (const id of ['feature-pay', 'tech-go', 'repo-shop']) {
    const model = read({ ...two(rules), [id]: OPEN });
    expect(errors(model).map((each) => each.split(' ')[0]), id).toEqual(['yaml-strict']);
    expect(Object.keys(model.walks ?? {}), id).toEqual(['scenario-check', 'scenario-pay']);
    expect(Object.values(model.rulings ?? {}).map((each) => each.state), id).toEqual(['holds', 'holds', 'holds']);
  }
});

// ---- the models of `spec/03-enter.md`: `refund` and `cancel` both enter `roll-back`, which is hidden

/** `refund`, which reaches `undone` and `stuck` of `roll-back`, beside `cancel`, which reaches `stuck` alone: the order it enters with is shipped, and `release` asks for one that is reserved or shipped. */
const entering = (change?: (m: Model) => void): Model => {
  const m = enteringModel();
  (m['flow-release']['outcomes'] as Record<string, Record<string, unknown>>)['failed'] = { name: 'The release fails', when: { 'data-order': { status: ['reserved', 'shipped'] } } };
  m['flow-ship'] = { name: 'Ship the order', at: 'app-shop', outcomes: { ok: { name: 'The order is shipped', set: { 'data-order': { status: 'shipped' } } } } };
  m['scenario-cancel'] = { name: 'Cancel an order', feature: 'feature-refund', steps: ['flow-ship', { scenario: 'scenario-roll-back', on: { stuck: 'cancel-stuck' } }], ends: { 'cancel-stuck': { name: 'The cancel waits.' } } };
  change?.(m);
  return m;
};
const unreached = (model: ModelRead): string[] => model.problems.filter((problem) => ['ending-unreached', 'step-never-entered'].includes(problem.rule)).map((problem) => `${problem.rule} ${problem.file}: ${problem.message}`);

test('`refund` needs a record with an error, and `cancel`, which enters `roll-back` too, reaches only `stuck`: no ending-unreached for `undone`', () => {
  expect(unreached(read(entering()))).toEqual([]);
  // With `refund` gone, `cancel` alone walks `roll-back`, and `undone` is unreached: so the row is about what `refund` would reach.
  expect(unreached(read(entering((m) => void delete m['scenario-refund'])))).toEqual(['ending-unreached scenarios/scenario-roll-back.yaml: No journey reaches the ending `undone`.']);
  const model = read(entering((m) => void (m['flow-pay-back']['at'] = 'app-no-such')));
  expect(model.notWalked).toEqual({ 'scenario-refund': ['flow-pay-back'] });
  expect(Object.keys(model.walks ?? {})).toEqual(['scenario-cancel']);
  expect(unreached(model)).toEqual([]);
});

test('the same, where the file of `refund` does not read: no ending-unreached and no step-never-entered, of any scenario, since nobody knows what it enters', () => {
  const model = read({ ...entering(), 'scenario-refund': OPEN });
  expect(model.notWalked).toEqual({ 'scenario-refund': ['scenario-refund'] });
  expect(Object.keys(model.walks ?? {})).toEqual(['scenario-cancel']);
  expect(unreached(model)).toEqual([]);
});

// ---- an open change, held against the model it is laid over

const CHANGE = { name: 'A change', prompt: 'Change it.' };
/** `app-engine` in a system that is not there: an error of the app, which `scenario-pay` needs. */
const nowhere = (m: Model) => void (m['app-engine']['in'] = 'system-no-such');
const atChange = (model: ModelRead): string[] => model.problems.filter((problem) => problem.file === 'changes/change-a.yaml').map((problem) => `${problem.severity} ${problem.rule}`);

test('`app-engine` in a system that is not there, and an open change that mends it: nothing is laid on the change; under it both scenarios are walked', () => {
  const model = read({ ...two(undefined, nowhere), 'change-a': { ...CHANGE, update: { 'apps/app-engine': { in: 'system-shop' } } } });
  expect(errors(model)).toEqual(['app-in apps/app-engine.yaml']);
  expect(model.notWalked).toEqual({ 'scenario-pay': ['app-engine'] });
  expect(atChange(model)).toEqual(['warning change-unmarked']);
  const [laid] = model.laid ?? [];
  expect(Object.keys(laid?.walks ?? {})).toEqual(['scenario-check', 'scenario-pay']);
  expect(laid !== undefined && 'notWalked' in laid).toBe(false);
  expect(laid?.rulings).toEqual({ 'rule-burn': { state: 'holds', looked: 1, breaks: [], debt: [] } });
  expect(laid?.walks['scenario-pay']).toEqual(read(two()).walks?.['scenario-pay']);
});

test('the same error, and an open change that renames `flow-verify`: under the change too, `scenario-pay` is not walked', () => {
  const answer = { ...read({ ...two(undefined, nowhere), 'change-a': { ...CHANGE, update: { 'flows/flow-verify': { name: 'Look at the card' } } } }), folder: 'shop' };
  expect(atChange(answer)).toEqual(['warning change-unmarked']);
  const under = asItWouldBe(answer, 'change-a');
  expect(under?.notWalked).toEqual({ 'scenario-pay': ['app-engine'] });
  expect(Object.keys(under?.walks ?? {})).toEqual(['scenario-check']);
  expect(under?.rulings?.['rule-burn']).toMatchObject({ state: 'not-judged', waits: { scenarios: ['scenario-pay'], walked: 1, of: 2 } });
});

// ---- offers across all callers of a flow

const neverOffered = (model: ModelRead) => toldAs(model, 'outcome-never-offered');
const booking = () => recipe('only-one-part-may-change-a-fact.md', 'scenario-book-a-visit').records;
const bookingOutcomes = (m: Model) => m['flow-save-booking'].outcomes as Record<string, unknown>;
const conflict = { name: 'The slot is already taken', when: { 'data-booking': { slot: 'taken' } } };
const direct = {
  name: 'Try to book without checking first',
  feature: 'feature-booking',
  init: { 'data-booking': { slot: ['free', 'taken'] } },
  steps: [{ flow: 'flow-save-booking', on: { ok: 'done', failed: 'done', conflict: 'full' } }],
  ends: { done: { name: 'The insert finished.', require: { 'data-booking': { status: ['saved', 'failed'] } } }, full: { name: 'The slot was taken.', require: conflict.when } },
};

const blockedVisit = {
  'flow-other': { name: 'Another operation', at: 'app-no-such' },
  'scenario-other': { name: 'Another visit', feature: 'feature-booking', steps: [{ flow: 'flow-other', on: { ok: 'done' } }], ends: { done: { name: 'Done.' } } },
};

test('only a free slot reaches the insert. Report conflict once at its key until another caller offers it', () => {
  const m = booking();
  const before = read(m);
  const configurations = () => walk(new Map(Object.entries(m)), 'scenario-book-a-visit').configurations;
  const count = configurations();
  bookingOutcomes(m).conflict = conflict;
  const after = read(m);
  expect(after.problems).toMatchObject([
    {
      severity: 'info', rule: 'outcome-never-offered', file: 'flows/flow-save-booking.yaml', field: 'outcomes',
      message: 'No journey that enters `flow-save-booking` offers `conflict`. Its `when` requires `data-booking.slot: taken`.',
    },
  ]);
  const { file, line, column } = after.problems[0];
  expect(sources(m).find((f) => f.path === file)?.text.split('\n')[line - 1].slice(column - 1)).toBe('conflict:');
  expect(configurations()).toBe(count);
  expect(after.walks).toEqual(before.walks);
  expect(after.rulings).toEqual(before.rulings);
  expect(after.walks?.['scenario-book-a-visit'].endings).toEqual({ 'slot-taken': 1, booked: 1, 'not-saved': 1 });

  const both = read({ ...m, 'scenario-direct': direct });
  expect(both.walks?.['scenario-direct'].endings).toEqual({ done: 4, full: 1 });
  expect(neverOffered(both)).toEqual([]);
});

test('each proposed model checks its own callers, including the second starting case', () => {
  const m = booking();
  const outcomes = { ...bookingOutcomes(m), conflict };
  const change = { ...CHANGE, update: { 'flows/flow-save-booking': { outcomes } } };
  const model = read({ ...m, 'change-a': change, 'change-b': { ...change, add: { 'scenarios/scenario-direct': direct } } });
  expect(errors(model)).toEqual([]);
  expect(neverOffered(model)).toMatchObject([{ file: 'changes/change-a.yaml', field: 'update' }]);
  expect(model.laid?.map((laid) => [laid.change, laid.problems.filter((p) => p.rule === 'outcome-never-offered').length])).toEqual([['change-a', 1], ['change-b', 0]]);

  // The comparison also walks by force when a dependency is faulty.
  m['app-booking-api'].in = 'system-no-such';
  const blocked = read({ ...m, 'change-a': change });
  expect(blocked.laid?.[0].notWalked).toEqual({ 'scenario-book-a-visit': ['app-booking-api'] });
  expect(neverOffered(blocked)).toEqual([]);
});

test('mending a dependency exposes an existing conflict on the flow without blaming the repair', () => {
  const m = booking();
  m['app-booking-api'].in = 'system-no-such';
  const mend = { 'apps/app-booking-api': { in: 'system-clinic' } };
  const outcomes = { ...bookingOutcomes(m), conflict };
  // A different blocked caller still forces a comparison on the proposed side.
  const added = read({ ...m, ...blockedVisit, 'change-a': { ...CHANGE, update: { ...mend, 'flows/flow-save-booking': { outcomes } } } });
  expect(added.laid?.[0].notWalked).toEqual({ 'scenario-other': ['flow-other'] });
  expect(neverOffered(added)).toMatchObject([{ record: 'change-a' }]);

  bookingOutcomes(m).conflict = conflict;
  const repaired = read({ ...m, 'change-a': { ...CHANGE, update: mend } });
  expect(repaired.notWalked).toEqual({ 'scenario-book-a-visit': ['app-booking-api'] });
  expect(atChange(repaired)).toEqual(['warning change-unmarked']);
  expect(repaired.laid?.[0].problems).toMatchObject([{ rule: 'outcome-never-offered', record: 'flow-save-booking' }]);
});

test('a blocked or cut caller may reach release through two hidden scenarios, even beyond the fault', () => {
  const m = entering();
  const { 'scenario-refund': refund, ...cancel } = m;
  expect(neverOffered(read(cancel))).toMatchObject([{ record: 'flow-release', message: expect.stringContaining('offers `ok`') }]);
  m['scenario-middle'] = { name: 'Undo the order', hidden: true, steps: [{ scenario: 'scenario-roll-back', on: { undone: 'undone', stuck: 'stuck' } }], ends: m['scenario-roll-back'].ends };
  (refund.steps as Record<string, unknown>[])[1].scenario = 'scenario-middle';
  const both = read(m);
  expect(errors(both)).toEqual([]);
  expect(neverOffered(both)).toEqual([]);

  const blocked = read({ ...m, 'flow-pay-back': { ...m['flow-pay-back'], at: 'app-no-such' } });
  expect(blocked.notWalked).toEqual({ 'scenario-refund': ['flow-pay-back'] });
  expect(neverOffered(blocked)).toEqual([]);
  (m['flow-hold'].outcomes as Record<string, Record<string, unknown>>).ok.when = { 'data-order': { status: 'shipped' } };
  const cut = read(m);
  expect(toldAs(cut, 'run-no-outcome')).toMatchObject([{ record: 'scenario-refund' }]);
  expect(neverOffered(cut)).toEqual([]);
});

test('a system with the same id as a blocked caller cannot hide its call to the insert', () => {
  const m = booking();
  bookingOutcomes(m).conflict = conflict;
  const model = read({ ...m, 'scenario-direct': direct, 'systems/scenario-direct.yaml': { name: 'Collision' } });
  expect(model.notWalked).toEqual({ 'scenario-direct': ['scenario-direct'] });
  expect(neverOffered(model)).toEqual([]);
});

test('a hidden call resolves only through its scenario file, regardless of which folder duplicates its id', () => {
  const m = entering();
  m['scenario-cancel'].steps = ['flow-ship', { flow: 'flow-release', on: { failed: 'cancel-stuck' } }];
  const other = booking();
  bookingOutcomes(other).conflict = conflict;
  const app = { 'apps/scenario-roll-back.yaml': { name: 'Collision' } };
  const store = { 'stores/scenario-roll-back.yaml': { name: 'Collision' } };
  for (const collision of [app, store]) {
    const model = read({ ...m, ...other, ...collision });
    expect(model.notWalked).toEqual({ 'scenario-refund': ['scenario-roll-back'] });
    expect(model.walks?.['scenario-cancel'].endings).toEqual({ 'cancel-stuck': 1 });
    expect(neverOffered(model)).toMatchObject([{ record: 'flow-save-booking' }]);
  }
  delete m['scenario-roll-back'];
  const missing = read({ ...m, ...other, ...app, ...store });
  expect(missing.notWalked).toEqual({ 'scenario-refund': ['scenario-roll-back'] });
  expect(neverOffered(missing)).toEqual([]);
});

test('an unrelated blocked caller and an unused flow leave the finding intact. An unknown caller withholds it', () => {
  const m = booking();
  bookingOutcomes(m).conflict = conflict;
  m['flow-unused'] = m['flow-save-booking'];
  const unrelated = read({ ...m, ...blockedVisit });
  expect(unrelated.notWalked).toEqual({ 'scenario-other': ['flow-other'] });
  expect(toldAs(unrelated, 'flow-unused')).toMatchObject([{ record: 'flow-unused' }]);
  expect(neverOffered(unrelated)).toMatchObject([{ record: 'flow-save-booking' }]);
  const typo = read({ ...m, 'scenario-direct': { ...direct, steps: [{ ...direct.steps[0], flow: 'flow-save-bookng' }] } });
  expect(errors(typo)).toEqual(['scenario-steps scenarios/scenario-direct.yaml']);
  expect(neverOffered(typo)).toEqual([]);
  for (const bad of [OPEN, { ...direct, steps: [{}] }, { ...direct, steps: [{ scenario: 'scenario-no-such' }] }]) {
    expect(neverOffered(read({ ...m, 'scenario-other': bad }))).toEqual([]);
  }
});

// ---- what a walk reads

test('the guard: the records with no error are read as they are, and a walk that asks for one that has an error is stopped, whatever it comes to ask', () => {
  const m = two();
  const guarded = new Guarded(
    Object.entries(m).filter(([id]) => id !== 'flow-pay'),
    new Set(['flow-pay']),
  );
  expect(guarded.get('app-gateway')).toEqual(m['app-gateway']);
  expect(guarded.has('app-no-such')).toBe(false);
  expect(() => guarded.get('flow-pay')).toThrow(Barred);
  expect(() => guarded.has('flow-pay')).toThrow(Barred);
  // `scenario-check` never asks for it, and is walked; `scenario-pay` does, and is stopped: with the record merely left out, it would be walked as if the flow were empty.
  expect(walk(guarded, 'scenario-check').endings).toEqual({ fine: 1, refused: 1 });
  expect(() => walk(guarded, 'scenario-pay')).toThrow(Barred);
});

/** A map that notes each id asked of it, and whether all of it was read at once. */
class Noting extends Map<string, Readonly<Record<string, unknown>>> {
  readonly asked = new Set<string>();
  whole = false;
  override get(id: string) {
    this.asked.add(id);
    return super.get(id);
  }
  override has(id: string) {
    this.asked.add(id);
    return super.has(id);
  }
  override keys() {
    this.whole = true;
    return super.keys();
  }
  override values() {
    this.whole = true;
    return super.values();
  }
  override entries() {
    this.whole = true;
    return super.entries();
  }
  override [Symbol.iterator]() {
    this.whole = true;
    return super[Symbol.iterator]();
  }
}

test('every walk of the example, of these models and of the recipes reads only what its scenario needs, and the rules it is given with what they need', async () => {
  const models: [string, ModelRead][] = [
    ['the example', readModel(await readTexts(EXAMPLE))],
    ['the golden model', read(two({ 'rule-burn': BURN, 'rule-a': CARD, 'rule-b': EXPIRED, 'rule-c': NEVER }))],
    ['the entering model', read(entering())],
    ...readdirSync(RECIPES)
      .filter((name) => name.endsWith('.md') && name !== 'README.md')
      .map((name): [string, ModelRead] => [name, readModel(sources(recipe(name).records))]),
  ];
  let walks = 0;
  for (const [name, model] of models) {
    const records = model.records.filter((record) => ofModel(record.kind));
    const written = new Map(records.map((record) => [record.id, { folder: record.kind, fields: record.fields }]));
    const rules = records.filter((record) => record.kind === 'rules' && model.rulings?.[record.id]?.waits === undefined && model.problems.every((problem) => problem.file !== record.file || problem.severity !== 'error')).map((record) => record.id);
    const byRules = new Set(rules.flatMap((id) => [...neededBy(written, id)]));
    for (const scenario of records.filter((record) => record.kind === 'scenarios' && model.walks?.[record.id] !== undefined)) {
      const noting = new Noting(records.map((record) => [record.id, record.fields]));
      walk(noting, scenario.id, rules);
      const needed = neededBy(written, scenario.id);
      expect([...noting.asked].filter((id) => written.has(id) && !needed.has(id) && !byRules.has(id)), `${name}, ${scenario.id}`).toEqual([]);
      expect(noting.whole, `${name}, ${scenario.id}`).toBe(false);
      walks++;
    }
  }
  expect(walks).toBeGreaterThan(40);
});

test('an unresolved group stops dependent walks and the whole picture without blaming children, in either file order', () => {
  const m = payment(true);
  m['connection-shopper-gateway'].to = 'app-gateway';
  m['group-card'].in = 'app-missing';
  m['rule-shape'] = R('shape', { never: { kind: 'mobile' } });
  m['rule-place'] = R('place', { at: 'group-card', never: true });
  m['scenario-check'] = structuredClone(CHECK);
  m['flow-independent'] = { ...m['flow-verify'], at: 'app-gateway' };
  (m['scenario-check'].steps as { flow: string }[])[0].flow = 'flow-independent';
  for (const entries of [Object.entries(m), Object.entries(m).reverse()]) {
    const result = read(Object.fromEntries(entries));
    expect(result.problems.filter((p) => p.severity === 'error').map((p) => [p.rule, p.record])).toEqual([['group-in', 'group-card']]);
    expect(result.notWalked).toEqual({ 'scenario-pay': ['group-card'] });
    expect(result.walks?.['scenario-check']).toBeDefined();
    for (const id of ['rule-shape', 'rule-pass', 'rule-place']) expect(result.rulings?.[id]).toMatchObject({ state: 'not-judged', waits: { records: ['group-card'] } });
    expect(result.problems.filter((p) => p.rule === 'rule-not-judged')).toHaveLength(3);
  }
});

test('a shared component with a bad group leaves its step host unresolved, even if its other placement is valid', () => {
  const m = payment(true);
  m['component-gate'].in = ['group-card', 'app-engine'];
  m['group-card'].in = 'store-db';
  m['connection-shopper-gateway'].to = 'app-gateway';
  const [first, second] = m['scenario-pay'].steps as Record<string, unknown>[];
  m['scenario-pay'].steps = [{ ...first, in: 'app-gateway' }, { flow: second, in: 'app-gateway' }, ...(m['scenario-pay'].steps as unknown[]).slice(2)];
  const result = read(m);
  expect(result.problems.filter((p) => p.severity === 'error').map((p) => p.rule)).toEqual(['group-in']);
  expect(result.notWalked).toEqual({ 'scenario-pay': ['group-card'] });
});

test('a duplicate or misnamed group cannot create phantom hosts, even beside a direct placement', () => {
  for (const duplicate of [false, true]) {
    const m = payment(true);
    m['connection-shopper-gateway'].to = 'app-gateway';
    if (duplicate) m['systems/group-card.yaml'] = { name: 'Duplicate' };
    else {
      m['groups/card.yaml'] = m['group-card'];
      delete m['group-card'];
    }
    const group = duplicate ? 'group-card' : 'card';
    m['component-gate'].in = ['app-gateway', group];
    const model = read(m);
    expect(model.problems.filter((p) => p.severity === 'error').map((p) => p.rule).sort()).toEqual(duplicate ? ['id-unique', 'id-unique', 'system-id'] : ['group-id']);
    expect(model.notWalked).toEqual({ 'scenario-pay': [group] });
  }
});

test('reach counts executable steps, joins repeated calls and points to the skipped call in the file', () => {
  const m = enteringModel();
  const written = m['scenario-refund']['steps'] as unknown[];
  const skip = { scenario: 'scenario-roll-back', id: 'early', when: { 'data-order': { status: 'shipped' } } };
  written.splice(1, 0, { stage: 'Release' }, skip, { stage: 'Release' });
  written.unshift({ stage: 'Reserve' });
  const result = walk(new Map(Object.entries(m)), 'scenario-refund');
  expect(result.reach['scenario-refund'].steps.map(({ at, entered }) => [at, entered])).toEqual([[1, true], [3, false], [5, true], [6, true]]);
  expect(result.reach['scenario-roll-back'].steps).toEqual([{ own: 'flow-release', at: 0, entered: true }]);
  const skipped = read(m).problems.filter((p) => p.rule === 'step-never-entered');
  expect(skipped).toMatchObject([{ file: 'scenarios/scenario-refund.yaml', field: 'steps', line: 9, message: expect.stringContaining('early') }]);
});
