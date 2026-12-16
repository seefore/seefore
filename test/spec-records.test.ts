// The golden rows of context, change, review and the form of a rule, each a test: those held on the
// records alone, and those that lay a change over the model and tell at the change what the model
// would say with it. The states a rule is judged to be in are in spec-rules.test.ts.
import { expect, test } from 'vitest';
import { baseMark, layOver } from '../src/model/change.ts';
import { changeMark } from '../src/model/mark.ts';
import { readModel } from '../src/model/read.ts';
import { enteringModel, goldenModel, marked, read, sources, told, verdict, verdictBut } from './golden.ts';
import type { Files } from './golden.ts';

const each = (expected: string[], ...models: Files[]) => {
  for (const model of models) expect(verdict(model), JSON.stringify(model)).toEqual(expected);
};

// ---- context.md

const PARTS = { 'system-shop': { name: 'Shop' }, 'app-api': { name: 'API', in: 'system-shop', kind: 'service' }, 'store-db': { name: 'DB', in: 'system-shop', kind: 'database' }, 'data-order': { name: 'Order' } };
const LINE = (fields: Record<string, unknown>) => ({ ...PARTS, 'context-a': fields });

test('context: a line that binds, one that decides, and lines about records: PASS', () => {
  each(['PASS'], LINE({ must: 'Nothing is deployed in the 30 minutes before a sale opens.', why: 'A deploy once took the shop down as a sale began.' }));
  each(['PASS'], LINE({ prefer: 'A new store is a PostgreSQL database.', why: 'The team runs one kind of database. It yields where a search needs another.' }));
  each(['PASS'], LINE({ must: 'A line.', why: 'A reason.', about: 'app-api' }), LINE({ must: 'A line.', why: 'A reason.', about: ['data-order', 'store-db'] }));
});

test('context: `must` beside `prefer`, or neither: context-line; no `why`: context-why', () => {
  each(['ERROR: context-line'], LINE({ must: 'A line.', prefer: 'Another.', why: 'A reason.' }), LINE({ why: 'A reason.' }));
  each(['ERROR: context-why'], LINE({ must: 'A line.' }));
});

test('context: `about` a record that is not there, a flow, or a rule: context-about', () => {
  const more = { 'flow-save-order': { name: 'Save the order', at: 'app-api' }, 'rule-order-in-its-table': { kind: 'shape', name: 'A rule', never: { kind: 'topic' } } };
  for (const about of ['app-no-such', 'flow-save-order', 'rule-order-in-its-table']) expect(verdictBut({ ...more, ...LINE({ must: 'A line.', why: 'A reason.', about }) }, ['WARN: flow-unused']), about).toEqual(['ERROR: context-about']);
});

test('context: one sentence in two files, in another case and with two spaces: context-twice', () => {
  each(['ERROR: context-twice'], { ...LINE({ prefer: 'A new store is a PostgreSQL database.', why: 'One kind.' }), 'context-b': { must: 'a new  store is a postgresql database.', why: 'One kind.' } });
});

test('context: `system`, `name` or `until`: unknown-key; `context/eu-data.yaml`: context-id; `must` over two lines or of 301 characters: string-format', () => {
  each(['ERROR: unknown-key'], LINE({ must: 'A line.', why: 'A reason.', system: 'system-shop' }), LINE({ must: 'A line.', why: 'A reason.', name: 'A line' }), LINE({ must: 'A line.', why: 'A reason.', until: '2028-12' }));
  each(['ERROR: context-id'], { 'context/eu-data.yaml': { must: 'A line.', why: 'A reason.' } });
  each(['ERROR: string-format'], LINE({ must: 'One line\nand a second', why: 'A reason.' }), LINE({ must: 'a'.repeat(301), why: 'A reason.' }));
});

test('context: twelve lines: PASS; thirteen: context-many', () => {
  const lines = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, at) => [`context-line-${at + 1}`, { must: `Sentence ${at + 1}.`, why: 'A reason.' }]));
  each(['PASS'], lines(12));
  each(['WARN: context-many'], lines(13));
});

// ---- change.md

/** The model of the Golden Cases of change.md: an order saved by the API, a scenario that ends with it saved, and a rule of state. */
const ORDERS = {
  'feature-ordering': { name: 'Ordering' },
  'system-shop': { name: 'Shop' },
  'app-api': { name: 'Order API', in: 'system-shop', kind: 'service', description: 'Takes orders.' },
  'store-db': { name: 'Database', in: 'system-shop', kind: 'database' },
  'resource-orders': { name: 'Orders', in: 'store-db', kind: 'table' },
  'connection-api-orders': { from: 'app-api', to: 'resource-orders', access: 'read-write', data: 'data-order' },
  'data-order': { name: 'Order', states: { status: ['saved', 'refunded'] } },
  'flow-save-order': { name: 'Save the order', at: 'app-api', create: { 'connection-api-orders': ['data-order'] }, outcomes: { ok: { name: 'Saved', set: { 'data-order': { status: 'saved' } } } } },
  'scenario-order': { name: 'Place an order', feature: 'feature-ordering', steps: [{ flow: 'flow-save-order', on: { ok: 'placed' } }], ends: { placed: { name: 'The order is saved.', require: { 'data-order': { status: 'saved' } } } } },
  'rule-refund-needs-a-saved-order': { kind: 'state', name: 'An order is refunded only once it is saved', change: { 'data-order': 'status' }, to: 'refunded', must: { 'data-order': { status: 'saved' } } },
};
const INPUT = { name: 'Refund an order', prompt: 'Let a customer get their money back for a saved order.' };
const CHANGE = (body: Record<string, unknown>, id = 'change-refund') => ({ ...ORDERS, [id]: marked(ORDERS, { ...INPUT, ...body }) });

test('change: an input alone, with what was given and assumed: PASS; an update of a name, and a key taken out: PASS', () => {
  each(['PASS'], CHANGE({ given: ['Only whole orders are refunded.'], assumed: ['No refund window, as nobody gave one.'] }));
  each(['PASS'], CHANGE({ update: { 'apps/app-api': { name: 'Orders API', description: null } } }));
});

test('change: unmarked drafts warn once per effective key or removal and skip no-ops', () => {
  const update = { 'apps/app-api': { name: 'Checkout', description: null, kind: 'service' } };
  const draft = { ...INPUT, update, remove: ['rules/rule-refund-needs-a-saved-order'] };
  const issues = read({ ...ORDERS, 'change-edit': draft }).problems.filter(p => p.rule === 'change-unmarked');
  expect(issues.map(p => p.field)).toEqual(['update', 'update', 'remove']);
  expect(issues.every(p => p.severity === 'warning')).toBe(true);
});

test('change: no `name`, or no `prompt`: change-input', () => {
  each(['ERROR: change-input'], { ...ORDERS, 'change-refund': { prompt: 'P.' } }, { ...ORDERS, 'change-refund': { name: 'N' } });
});

test('change: a wrong folder, an id that does not fit its folder, a change, a review: change-path', () => {
  const refund = { name: 'Refund', at: 'app-api' };
  each(['ERROR: change-path'], CHANGE({ add: { 'flow/flow-x': refund } }), CHANGE({ update: { 'flows/app-api': { name: 'X' } } }), CHANGE({ remove: ['changes/change-other'] }), CHANGE({ remove: ['reviews/review-refund'] }));
});

test('change: `add` of a record that is there: change-add-exists; `update` or `remove` of one that is not: change-no-record', () => {
  each(['ERROR: change-add-exists'], CHANGE({ add: { 'apps/app-api': { name: 'API', in: 'system-shop', kind: 'service' } } }));
  each(['ERROR: change-no-record'], CHANGE({ update: { 'apps/app-no-such': { name: 'X' } } }), CHANGE({ remove: ['flows/flow-no-such'] }));
});

test('change: `update` and `remove` of one record: change-twice', () => {
  each(['ERROR: change-base', 'ERROR: change-twice'], CHANGE({ update: { 'apps/app-api': { name: 'X' } }, remove: ['apps/app-api'] }));
});

test('change: `update` of `name` to what it is, and `null` for a key the record has not: change-no-effect', () => {
  each(['WARN: change-no-effect'], CHANGE({ update: { 'apps/app-api': { name: 'Order API' } } }), CHANGE({ update: { 'stores/store-db': { description: null } } }));
});

test('change: a base mark covers each key updated and each record removed, even after a decision', () => {
  const app = 'apps/app-api';
  const name = baseMark('Order API');
  const update = { [app]: { name: 'Checkout' } };
  for (const base of [{}, { [app]: {} }, { [app]: { name: 'ABCDEF12' } }, { [app]: { name: 12345678 } }, { [app]: 'absent' }, { [app]: name }]) {
    const model = read(CHANGE({ update, base }));
    expect(model.problems.filter((p) => p.severity === 'error'), JSON.stringify(base)).toMatchObject([{ rule: 'change-base', field: 'base' }]);
    expect(model.laid).toEqual([]);
  }
  const base = { [app]: { name } };
  each(['PASS'], CHANGE({ update, base }), CHANGE({ update, base, status: 'applied' }));
  each(['ERROR: change-base'],
    CHANGE({ update, base: { ...base, 'systems/system-shop': name } }),
    CHANGE({ update, base: { [app]: { name, kind: 'absent' } } }),
    CHANGE({ update: { ...update, 'systems/system-shop': { name: 'Web shop' } }, base }),
    CHANGE({ add: { 'apps/app-worker': { name: 'Worker' } }, base: { 'apps/app-worker': name } }),
    CHANGE({ remove: [app], base, status: 'applied' }),
    CHANGE({ update: { [app]: { name: 'API', kind: 'job' } }, base, status: 'rejected', why: 'Keep it.' }),
  );
  each(['PASS'], CHANGE({ remove: ['apps/app-gone'], base: { 'apps/app-gone': name }, status: 'applied' }));
});

test('change: warn only for marked keys whose current value would be overwritten, including null and missing keys', () => {
  const app = 'apps/app-api';
  const base = { [app]: { name: baseMark('API'), description: baseMark('Old text.') } };
  const update = (name: string, description: string | null) => ({ [app]: { name, description } });
  const both = read(CHANGE({ update: update('Checkout', null), base }));
  const behind = both.problems.filter((p) => p.rule === 'change-behind');
  expect(behind).toMatchObject([
    { field: 'update', message: expect.stringMatching(/change-refund.*replace .name.*apps\/app-api/) },
    { field: 'update', message: expect.stringMatching(/change-refund.*clear .description.*apps\/app-api/) },
  ]);
  expect(both.laid).toHaveLength(1);
  const same = read(CHANGE({ update: update('Order API', 'Takes orders.'), base }));
  expect(same.problems.filter((p) => p.record === 'change-refund').map((p) => p.rule)).toEqual(['change-no-effect', 'change-no-effect']);
  const description = (mark: string, value: string | null) => CHANGE({ update: { [app]: { description: value } }, base: { [app]: { description: mark } } });
  const missing = { name: 'Order API', kind: 'service', in: 'system-shop' };
  each(['WARN: change-behind'], description('absent', 'A new value.'), { ...description(baseMark('Takes orders.'), 'New.'), 'app-api': missing });
  each(['WARN: change-no-effect'], { ...description(baseMark('Takes orders.'), null), 'app-api': missing });
  each(['PASS'], description(baseMark('Takes orders.'), null), { ...description('absent', 'New.'), 'app-api': missing });
});

test('change: canonical marks ignore mapping order, keep list order and include the reason on a removed context line', () => {
  const path = 'context/context-free';
  const current = { must: 'Ordering is free.', why: 'A new policy.', about: ['system-shop', 'app-api'] };
  const removal = (old: object) => ({ ...CHANGE({ remove: [path], base: { [path]: baseMark(old) } }), 'context-free': current });
  each(['PASS'], removal({ about: current.about, why: current.why, must: current.must }));
  each(['WARN: change-behind'], removal({ ...current, about: [...current.about].reverse() }), removal({ ...current, why: 'An old policy.' }));
});

test('change: even a direct second overlay cannot bring a removed record back with only its updated keys', () => {
  const records = new Map(Object.entries(ORDERS));
  const removed = layOver(records, { remove: ['apps/app-api'] });
  expect(layOver(removed, { update: { 'apps/app-api': { name: 'New API' } } }).has('app-api')).toBe(false);
  expect(records.has('app-api')).toBe(true);
});

test('change: `status: applied`, and `status: rejected` with `why`: PASS; rejected with no `why`, `why` alone, `status: done`: change-status', () => {
  each(['PASS'], CHANGE({ status: 'applied' }), CHANGE({ status: 'rejected', why: 'Refunds are handled by the bank.' }));
  each(['ERROR: change-status'], CHANGE({ status: 'rejected' }), CHANGE({ why: 'No.' }), CHANGE({ status: 'done' }));
});

test('change: an applied change that adds a record that is there, or one with a key its folder has not: PASS', () => {
  each(['PASS'], CHANGE({ status: 'applied', add: { 'apps/app-api': { name: 'API', in: 'system-shop', kind: 'service' } } }));
  each(['PASS'], CHANGE({ status: 'applied', add: { 'apps/app-worker': { name: 'Worker', in: 'system-shop', kind: 'worker', owner: 'owner-shop' } } }));
});

test('change: two open changes that update `name` of `apps/app-api` to two names: change-same-key, on both; to one name: nothing', () => {
  const two = (second: string) => ({ ...CHANGE({ update: { 'apps/app-api': { name: 'Orders API' } } }), 'change-rename': marked(ORDERS, { name: 'Rename', prompt: 'Call it otherwise.', update: { 'apps/app-api': { name: second } } }) });
  expect(told(two('Shop API')).sort()).toEqual(['change-same-key changes/change-refund.yaml', 'change-same-key changes/change-rename.yaml']);
  each(['PASS'], two('Orders API'));
});

// A mapping says the same whatever the order of its keys, so two that differ in that alone are one value.
test('change: `update` of a mapping to what it is, its keys in another order: change-no-effect; two open changes that write one mapping, each in its own order: nothing', () => {
  const OUTCOMES = { ok: { name: 'Saved', set: { 'data-order': { status: 'saved' } } } };
  const turned = { ok: { set: { 'data-order': { status: 'saved' } }, name: 'Saved' } };
  each(['WARN: change-no-effect'], CHANGE({ update: { 'flows/flow-save-order': { outcomes: turned } } }));
  const both = { ok: { name: 'Stored', set: { 'data-order': { status: 'saved' } } } };
  const bothTurned = { ok: { set: { 'data-order': { status: 'saved' } }, name: 'Stored' } };
  expect(OUTCOMES).toEqual(ORDERS['flow-save-order'].outcomes);
  each(['PASS'], { ...CHANGE({ update: { 'flows/flow-save-order': { outcomes: both } } }), 'change-rename': marked(ORDERS, { name: 'Rename', prompt: 'Call it otherwise.', update: { 'flows/flow-save-order': { outcomes: bothTurned } } }) });
});

test('change: an update of a rule, or its removal: change-rule; the add of a rule: no change-rule', () => {
  const rule = ORDERS['rule-refund-needs-a-saved-order'];
  each(['WARN: change-rule'], CHANGE({ update: { 'rules/rule-refund-needs-a-saved-order': { must: [rule.must, { 'data-order': { status: 'refunded' } }] } } }), CHANGE({ remove: ['rules/rule-refund-needs-a-saved-order'] }));
  each(['PASS'], CHANGE({ add: { 'rules/rule-new': { kind: 'state', name: 'An order is never unrefunded', change: { 'data-order': 'status' }, after: { 'data-order': { status: 'refunded' } }, never: true } } }));
});

test('change: `changes/refund.yaml`: change-id; a key `owner`: unknown-key', () => {
  each(['ERROR: change-id'], { ...ORDERS, 'changes/refund.yaml': INPUT });
  each(['ERROR: unknown-key'], CHANGE({ owner: 'owner-shop' }));
});

// ---- change.md: the model as it would be with the change

const WORD = { error: 'ERROR', warning: 'WARN', info: 'INFO' } as const;
/** All that is told at a change, of every severity, each once, as `ERROR: run-ending`; `PASS` when nothing is. */
const atChange = (model: Files, id = 'change-refund'): string[] => {
  const said = [...new Set(read(model).problems.filter((problem) => problem.file === `changes/${id}.yaml`).map((problem) => `${WORD[problem.severity]}: ${problem.rule}`))].sort();
  return said.length === 0 ? ['PASS'] : said;
};
/** Whether a change was laid over the model. */
const laid = (model: Files, id = 'change-refund'): boolean => (read(model).laid ?? []).some((each) => each.change === id);
const REFUND_ORDER = { name: 'Refund the order', at: 'app-api', update: { 'connection-api-orders': ['data-order'] }, outcomes: { ok: { name: 'Refunded', set: { 'data-order': { status: 'refunded' } } } } };
const REFUNDING = (steps: unknown[]) => ({ name: 'Refund an order', feature: 'feature-ordering', steps, ends: { refunded: { name: 'The order is refunded.', require: { 'data-order': { status: 'refunded' } } } } });
/** The model with its changes, changed as a row says. */
const withChanges = (changes: Record<string, Record<string, unknown>>, change?: (m: Record<string, Record<string, unknown>>) => void) => {
  const m: Record<string, Record<string, unknown>> = structuredClone(ORDERS);
  change?.(m);
  return { ...m, ...Object.fromEntries(Object.entries(changes).map(([id, body]) => [id, marked(m, { ...INPUT, ...body })])) };
};

test('change, laid: an input alone: PASS, laid with nothing new', () => {
  const m = CHANGE({ given: ['Only whole orders are refunded.'], assumed: ['No refund window, as nobody gave one.'] });
  expect(atChange(m)).toEqual(['PASS']);
  expect(laid(m)).toBe(true);
});

test('change, laid: `add` a flow that refunds, and a scenario that saves and then refunds: PASS, the new scenario is walked and the rule holds', () => {
  const m = CHANGE({ add: { 'flows/flow-refund-order': REFUND_ORDER, 'scenarios/scenario-refund': REFUNDING(['flow-save-order', { flow: 'flow-refund-order', on: { ok: 'refunded' } }]) } });
  expect(atChange(m)).toEqual(['PASS']);
  // What is laid keeps the records the change writes, as read there, and what the check says of the model as it would be.
  const [laid] = read(m).laid ?? [];
  expect(laid).toMatchObject({ change: 'change-refund', records: expect.arrayContaining([expect.objectContaining({ file: 'flows/flow-refund-order.yaml' }), expect.objectContaining({ file: 'scenarios/scenario-refund.yaml' })]) });
  expect(laid?.records).toHaveLength(2);
  expect(laid?.walks['scenario-refund']?.endings).toEqual({ refunded: 1 });
  expect(laid?.rulings['rule-refund-needs-a-saved-order']?.state).toBe('holds');
  expect(laid?.problems.filter((problem) => problem.severity === 'error')).toEqual([]);
});

test('change, laid: the same, where the new scenario refunds with no save before it: `rules/rule-refund-needs-a-saved-order`, on the change, at the line of the flow in it', () => {
  const m = CHANGE({ add: { 'flows/flow-refund-order': REFUND_ORDER, 'scenarios/scenario-refund': REFUNDING([{ flow: 'flow-refund-order', on: { ok: 'refunded' } }]) } });
  expect(atChange(m)).toEqual(['ERROR: rules/rule-refund-needs-a-saved-order']);
  const told = read(m).problems.find((problem) => problem.file === 'changes/change-refund.yaml');
  expect(told?.message).toMatch(/^With this change, `flows\/flow-refund-order`: /);
  // The change's file: name, prompt, then `add:` and the flow's path under it.
  expect(told).toMatchObject({ record: 'change-refund', field: 'add', line: 4 });
});

test('change, laid: `add` a scenario that ends `refunded` with no step that refunds: run-ending, on the change', () => {
  expect(atChange(CHANGE({ add: { 'scenarios/scenario-refund': REFUNDING([{ flow: 'flow-save-order', on: { ok: 'refunded' } }]) } }))).toEqual(['ERROR: run-ending']);
});

test('change, laid: `remove: [flows/flow-save-order]`, which a scenario still names: scenario-steps, on the change, at `remove`', () => {
  const m = CHANGE({ remove: ['flows/flow-save-order'] });
  expect(atChange(m)).toContain('ERROR: scenario-steps');
  expect(read(m).problems.find((problem) => problem.rule === 'scenario-steps')).toMatchObject({ file: 'changes/change-refund.yaml', field: 'remove' });
});

/** `placed` asks for the order refunded: an ending that fails today. */
const failing = (m: Record<string, Record<string, unknown>>) => ((m['scenario-order']['ends'] as Record<string, Record<string, unknown>>)['placed'] = { name: 'The order is saved.', require: { 'data-order': { status: 'refunded' } } });

test('change, laid: fixing a failing ending by changing its demand warns about the new promise alone', () => {
  expect(atChange(withChanges({ 'change-refund': { update: { 'apps/app-api': { name: 'Orders API' } } } }, failing))).toEqual(['PASS']);
  const mend = { update: { 'scenarios/scenario-order': { ends: { placed: { name: 'The order is saved.', require: { 'data-order': { status: 'saved' } } } } } } };
  const m = withChanges({ 'change-refund': mend }, failing);
  expect(atChange(m)).toEqual(['WARN: change-ending']);
  expect(read(m).problems.find((p) => p.rule === 'change-ending')?.message).toMatch(/scenario-order#placed.*refunded.*saved/);
});

test('change, laid: only the proposal dropping a check is warned, independently of other proposals and the base walks', () => {
  const drop = { ...INPUT, update: { 'scenarios/scenario-order': { ends: { placed: { name: 'The order was placed.' } } } } };
  const keep = { ...INPUT, update: { 'scenarios/scenario-order': { ends: { placed: { name: 'Saved.', require: [{ 'data-order': { status: ['saved'] } }] } } } } };
  const result = read({ ...ORDERS, 'change-drop': drop, 'change-keep': keep, 'change-done': { ...drop, status: 'applied' }, 'change-no': { ...drop, status: 'rejected', why: 'Keep it.' } });
  expect(result.problems.filter((p) => p.rule === 'change-ending')).toMatchObject([
    { file: 'changes/change-drop.yaml', record: 'change-drop', field: 'update', line: 6, column: 7, message: expect.stringMatching(/scenario-order#placed.*data-order.status: saved.*no requirement/) },
  ]);
  expect(result.laid).toHaveLength(2);
  expect(result.walks).toEqual(read(ORDERS).walks);
  expect(result.held).toEqual(read(ORDERS).held);
});

test('change, laid: dropping the verb warns at the key. Changing permissions alone cannot narrow a write', () => {
  const drop = read(CHANGE({ update: { 'flows/flow-save-order': { create: null } } }));
  expect(drop.problems.filter((p) => p.rule === 'change-operation')).toMatchObject([
    { file: 'changes/change-refund.yaml', line: 5, column: 5, message: expect.stringMatching(/flow-save-order.*create.*connection-api-orders.*resource-orders.*data-order/) },
  ]);
  const wider = read(CHANGE({ update: { 'connections/connection-api-orders': { data: null } } }));
  expect(wider.problems.filter((p) => p.rule === 'change-operation')).toEqual([]);
  const shrink = read(CHANGE({ update: { 'flows/flow-save-order': { create: { 'connection-api-orders': [] } } } }));
  expect(shrink.problems.filter((p) => p.rule === 'change-operation')).toMatchObject([
    { file: 'changes/change-refund.yaml', line: 6, column: 7, message: expect.stringMatching(/flow-save-order.*data-order.*no Data/) },
  ]);
});

test('change, laid: a bad technology reference cannot hide a dropped write, even if both edits are proposed together', () => {
  const drop = { 'flows/flow-save-order': { create: null } };
  const bad = { technology: 'tech-missing' };
  const existing = { ...CHANGE({ update: drop }), 'connection-api-orders': { ...ORDERS['connection-api-orders'], ...bad } };
  const proposed = CHANGE({ update: { ...drop, 'connections/connection-api-orders': bad } });
  for (const model of [existing, proposed]) {
    const { problems } = read(model);
    expect(problems.filter((p) => p.rule === 'tech-ref')).toMatchObject([{ file: model === existing ? 'connections/connection-api-orders.yaml' : 'changes/change-refund.yaml' }]);
    expect(problems.filter((p) => p.rule.startsWith('change-'))).toMatchObject([
      { rule: 'change-operation', file: 'changes/change-refund.yaml', line: 5, column: 5, message: expect.stringMatching(/flow-save-order.*create.*connection-api-orders/) },
    ]);
  }
});

test('change, laid: changing a destination still warns at the connection when the caller has a bad actor', () => {
  const m = {
    ...CHANGE({ update: { 'connections/connection-api-orders': { to: 'resource-archive', data: null } } }),
    'resource-archive': { name: 'Archive', in: 'store-db', kind: 'table' },
    'flow-save-order': { ...ORDERS['flow-save-order'], at: 'app-no-such' },
  };
  const { problems } = read(m);
  expect(problems.map((p) => p.rule)).toContain('flow-at');
  expect(problems.filter((p) => p.rule.startsWith('change-'))).toMatchObject([
    { rule: 'change-operation', file: 'changes/change-refund.yaml', line: 5, column: 5, message: expect.stringMatching(/flow-save-order.*resource-orders.*resource-archive/) },
  ]);
});

test('change, laid: an unavailable connection only blocks its own write and is reported on the affected edit', () => {
  const drop = CHANGE({ update: { 'flows/flow-save-order': { create: null } } });
  for (const connection of ['name: [', undefined]) {
    const m: Files = { ...drop };
    if (connection) m['connection-api-orders'] = connection;
    else delete m['connection-api-orders'];
    const result = read(m);
    expect(result.problems.filter((p) => p.file === 'changes/change-refund.yaml')).toMatchObject([
      { rule: 'change-incomplete', severity: 'info', line: 5, column: 5, message: expect.stringMatching(/flow-save-order.*connection-api-orders/) },
    ]);
  }
  const rename = CHANGE({ update: { 'flows/flow-save-order': { name: 'Save' } } });
  expect(atChange({ ...rename, 'connection-api-orders': 'name: [' })).toEqual(['PASS']);
});

test('change, laid: malformed flow data only affect comparisons on the connections the flow names', () => {
  const model = (connection: string) => ({
    ...CHANGE({ update: { [`connections/${connection}`]: { data: null } }, base: { [`connections/${connection}`]: { data: baseMark('data-order') } } }),
    'resource-archive': { name: 'Archive', in: 'store-db', kind: 'table' },
    'connection-api-archive': { ...ORDERS['connection-api-orders'], to: 'resource-archive' },
    'flow-save-order': { ...ORDERS['flow-save-order'], data: 3 },
  });
  const compared = (id: string) => read(model(id)).problems.filter((p) => p.rule.startsWith('change-'));
  expect(compared('connection-api-orders')).toMatchObject([
    { file: 'changes/change-refund.yaml', rule: 'change-incomplete', line: 5, column: 5, message: expect.stringMatching(/flow-save-order.*connection-api-orders/) },
  ]);
  expect(compared('connection-api-archive')).toEqual([]);
});

test('change, laid: a faulty sibling connection cannot hide the loss of another write', () => {
  const m = {
    ...CHANGE({ update: { 'flows/flow-save-order': { create: { 'connection-api-orders': ['data-order'] } } } }),
    'resource-archive': { name: 'Archive', in: 'store-db', kind: 'table' },
    'connection-api-archive': { ...ORDERS['connection-api-orders'], to: 'resource-archive' },
    'flow-save-order': { ...ORDERS['flow-save-order'], create: { 'connection-api-orders': ['data-order'], 'connection-api-archive': ['data-order'] } },
  };
  for (const sibling of [{ ...ORDERS['connection-api-orders'], technology: 'tech-missing' }, 'name: [']) {
    const { problems } = read({ ...m, 'connection-api-orders': sibling });
    expect(problems.filter((p) => p.rule === 'change-operation')).toMatchObject([
      { file: 'changes/change-refund.yaml', message: expect.stringMatching(/create.*connection-api-archive/) },
    ]);
  }
});

test('change, laid: an invalid flow or connection prevents comparison without reporting a lost write', () => {
  for (const [path, edit] of Object.entries({ 'flows/flow-save-order': { create: 5 }, 'connections/connection-api-orders': { to: null } })) {
    const result = read(CHANGE({ update: { [path]: edit } }));
    const problems = result.problems.filter((p) => p.file === 'changes/change-refund.yaml');
    expect(problems.some((p) => p.severity === 'error')).toBe(true);
    expect(problems.filter((p) => p.rule.startsWith('change-'))).toMatchObject([
      { rule: 'change-incomplete', severity: 'info', field: 'update', message: expect.stringContaining(path.split('/')[1]) },
    ]);
  }
});

test('change, laid: a delete can still pass a rule about the store that performed the update', () => {
  const m = {
    ...CHANGE({ update: { 'flows/flow-save-order': { update: null, delete: { 'connection-api-orders': ['data-order'] } } } }),
    'flow-save-order': { name: 'Save the order', at: 'app-api', update: { 'connection-api-orders': ['data-order'] }, outcomes: ORDERS['flow-save-order'].outcomes },
    'rule-saved-at-orders': { kind: 'state', name: 'Saved at Orders', change: { 'data-order': 'status' }, to: 'saved', outside: 'resource-orders', never: true },
  };
  const result = read(m);
  expect(result.rulings?.['rule-saved-at-orders']?.state).toBe('holds');
  expect(result.laid?.[0].rulings?.['rule-saved-at-orders']?.state).toBe('holds');
  expect(result.problems.filter((p) => p.rule === 'change-operation')).toMatchObject([{ line: 6, column: 5, message: expect.stringMatching(/update.*delete/) }]);
  const { update, ...flow } = m['flow-save-order'];
  const current = sources({ ...ORDERS, 'flow-save-order': { ...flow, delete: update } });
  const against = readModel(current, { folder: 'before', files: sources({ ...ORDERS, 'flow-save-order': m['flow-save-order'] }) });
  expect(against.problems.filter((p) => p.rule === 'change-operation')).toMatchObject([
    { file: 'flows/flow-save-order.yaml', field: 'delete', line: 9, column: 1, message: expect.stringMatching(/update.*delete/) },
  ]);
});

test('change, laid: removal needs just the rule ID even when its debt names a missing scenario', () => {
  const id = 'rule-refund-needs-a-saved-order';
  const broken = { ...ORDERS, [id]: { ...ORDERS[id], debt: 'scenario-no-such' } };
  const m = { ...broken, 'change-refund': marked(broken, { ...INPUT, remove: [`rules/${id}`] }) };
  expect(read(m).problems.map((p) => p.rule)).toContain('rule-ref');
  expect(atChange(m)).toEqual(['WARN: change-rule']);
  const ambiguous = sources({ ...ORDERS, [`apps/${id}.yaml`]: ORDERS['app-api'] });
  const current = sources(ORDERS).filter((file) => file.path !== `rules/${id}.yaml`);
  const result = readModel(current, { folder: 'before', files: ambiguous });
  expect(result.problems.filter((p) => p.rule.startsWith('change-'))).toMatchObject([{ rule: 'change-incomplete', severity: 'error' }]);
});

test('change, laid: a removed flow and rule point to their own removal items, with one warning for the rule', () => {
  const result = read(CHANGE({ remove: ['scenarios/scenario-order', 'flows/flow-save-order', 'rules/rule-refund-needs-a-saved-order'] }));
  expect(result.problems.filter((p) => p.file === 'changes/change-refund.yaml' && p.severity === 'warning')).toMatchObject([
    { rule: 'change-ending', line: 4, column: 5, message: expect.stringMatching(/scenario-order.*placed/) },
    { rule: 'change-operation', line: 5, column: 5, message: expect.stringContaining('flow-save-order') },
    { rule: 'change-rule', line: 6, column: 5, message: expect.stringContaining('rule-refund-needs-a-saved-order') },
  ]);
});

/** A rule of shape broken today and not judged: the app is in a system that is not there, an error, and a rule of shape waits for every part. */
const hidden = (m: Record<string, Record<string, unknown>>) => {
  m['rule-api-only-creates'] = { kind: 'shape', name: 'The API has write access alone', each: { from: { id: 'app-api' }, to: { id: 'resource-orders' } }, must: { access: 'write' } };
  m['app-api']['in'] = 'system-no-such';
};
const IDS = { update: { 'apps/app-api': { in: 'system-shop' } } };

test('change, laid: a rule of shape that is broken today but not judged, because a part has an error; a change that only mends the part: nothing is laid, the break was there', () => {
  const today = read(withChanges({ 'change-refund': IDS }, hidden));
  expect(today.rulings?.['rule-api-only-creates']).toEqual({ state: 'not-judged', breaks: [], debt: [], waits: { records: ['app-api'], named: true, scenarios: [] } });
  expect(today.laid?.[0]?.rulings['rule-api-only-creates']).toMatchObject({ state: 'broken', breaks: ['connection-api-orders'] });
  expect(atChange(withChanges({ 'change-refund': IDS }, hidden))).toEqual(['PASS']);
  // The same, where the change also adds a second connection that breaks the rule: that one is laid.
  const more = { ...IDS, add: { 'connections/connection-api-orders-too': { from: 'app-api', to: 'resource-orders', access: 'read' } } };
  expect(atChange(withChanges({ 'change-refund': more }, hidden))).toEqual(['ERROR: rules/rule-api-only-creates']);
});

test('change, laid: `flow-refund-order`, and a scenario that refunds with no save, whose step names `flow-refund-ordr`; a change that mends the step: the break, on the change', () => {
  const typo = (m: Record<string, Record<string, unknown>>) => {
    m['flow-refund-order'] = REFUND_ORDER;
    m['scenario-refund'] = REFUNDING([{ flow: 'flow-refund-ordr', on: { ok: 'refunded' } }]);
  };
  const mend = { update: { 'scenarios/scenario-refund': { steps: [{ flow: 'flow-refund-order', on: { ok: 'refunded' } }] } } };
  expect(atChange(withChanges({ 'change-refund': mend }, typo))).toEqual(['ERROR: rules/rule-refund-needs-a-saved-order']);
});

test('change, laid: an ending that fails today, and a change that makes a second ending of the same scenario fail: run-ending, on the change, for the second ending alone', () => {
  const two = (m: Record<string, Record<string, unknown>>) => {
    (m['flow-save-order']['outcomes'] as Record<string, unknown>)['failed'] = { name: 'Not saved' };
    m['scenario-order']['steps'] = [{ flow: 'flow-save-order', on: { ok: 'placed', failed: 'refused' } }];
    (m['scenario-order']['ends'] as Record<string, unknown>)['refused'] = { name: 'Refused, and the money is back.', require: { 'data-order': { status: 'refunded' } } };
  };
  const m = withChanges({ 'change-refund': { update: { 'flows/flow-save-order': { outcomes: { ok: { name: 'Saved' }, failed: { name: 'Not saved' } } } } } }, two);
  const endings = read(m).problems.filter((problem) => problem.file === 'changes/change-refund.yaml' && problem.rule === 'run-ending');
  expect(endings.map((problem) => problem.message)).toEqual([expect.stringContaining('the ending `placed`')]);
});

test('change, laid: a step of a flow at a shared component with no `in` today, and a change that gives it one and takes it from another step of that flow: step-host, on the change, for the other step', () => {
  const shared = (m: Record<string, Record<string, unknown>>) => {
    m['app-worker'] = { name: 'Worker', in: 'system-shop', kind: 'worker' };
    m['component-orders'] = { name: 'Orders module', in: ['app-api', 'app-worker'] };
    m['connection-module-orders'] = { from: 'component-orders', to: 'resource-orders', access: 'read-write', data: 'data-order' };
    m['flow-save-order'] = { ...m['flow-save-order'], at: 'component-orders', create: { 'connection-module-orders': ['data-order'] } };
    m['scenario-order']['steps'] = [{ flow: 'flow-save-order' }, { flow: 'flow-save-order', id: 'save-again', in: 'app-worker', on: { ok: 'placed' } }];
  };
  const moved = { update: { 'scenarios/scenario-order': { steps: [{ flow: 'flow-save-order', in: 'app-api' }, { flow: 'flow-save-order', id: 'save-again', on: { ok: 'placed' } }] } } };
  const m = withChanges({ 'change-refund': moved }, shared);
  expect(read(m).problems.filter((problem) => problem.rule === 'step-host').map((problem) => [problem.file, problem.message.split(',')[0]])).toEqual([
    ['changes/change-refund.yaml', 'With this change'],
    ['scenarios/scenario-order.yaml', 'At the step `flow-save-order`'],
  ]);
  expect(read(m).problems.find((problem) => problem.file === 'changes/change-refund.yaml' && problem.rule === 'step-host')?.message).toContain('At the step `save-again`');
});

test('change, laid: a record with an error today, and a change elsewhere that adds a scenario whose ending fails, or a connection that breaks a rule: run-ending; rules/<id>; each on the change', () => {
  // An app whose system is not there: an error of its own, which withholds the walk and the rules of the model.
  const broken = (m: Record<string, Record<string, unknown>>) => {
    m['app-old'] = { name: 'Old', in: 'system-gone', kind: 'service' };
    m['rule-api-alone'] = { kind: 'shape', name: 'The API alone writes the orders', each: { to: { id: 'resource-orders' }, access: ['write', 'read-write'] }, must: { from: { id: 'app-api' } } };
  };
  expect(atChange(withChanges({ 'change-refund': { add: { 'scenarios/scenario-refund': REFUNDING([{ flow: 'flow-save-order', on: { ok: 'refunded' } }]) } } }, broken))).toEqual(['ERROR: run-ending']);
  expect(atChange(withChanges({ 'change-refund': { add: { 'connections/connection-old-orders': { from: 'app-old', to: 'resource-orders', access: 'write' } } } }, broken))).toEqual(['ERROR: rules/rule-api-alone']);
});

/** Two rules more: an order changes only in its table; an order is saved only once. */
const rules = (m: Record<string, Record<string, unknown>>) => {
  m['rule-saved-in-its-table'] = { kind: 'state', name: 'An order changes only in its table', change: { 'data-order': 'status' }, outside: 'resource-orders', never: true };
  m['rule-saved-from-nothing'] = { kind: 'state', name: 'An order is saved only once', change: { 'data-order': 'status' }, to: 'saved', must: { 'data-order': { status: 'unset' } } };
};

test('change, laid: `update` of a rule so that it names a table that is not there; so that it holds a key of another kind; so that it looks at nothing: rule-ref; rule-shape; rule-looks-at-nothing, each on the change, with change-rule', () => {
  const update = (path: string, keys: Record<string, unknown>) => withChanges({ 'change-refund': { update: { [path]: keys } } }, rules);
  expect(atChange(update('rules/rule-saved-in-its-table', { outside: 'resource-no-such' }))).toEqual(['ERROR: rule-ref', 'WARN: change-rule']);
  expect(atChange(update('rules/rule-saved-in-its-table', { through: 'app-api' }))).toEqual(['ERROR: rule-shape', 'WARN: change-rule']);
  expect(atChange(update('rules/rule-saved-from-nothing', { to: 'refunded' }))).toEqual(['WARN: change-rule', 'WARN: rule-looks-at-nothing']);
});

test("change, laid: `update` of a rule's `must` to allow one more state; `remove` of a rule: change-rule alone, the rule is still well formed, or gone", () => {
  const must = [{ 'data-order': { status: 'unset' } }, { 'data-order': { status: 'refunded' } }];
  expect(atChange(withChanges({ 'change-refund': { update: { 'rules/rule-saved-from-nothing': { must } } } }, rules))).toEqual(['WARN: change-rule']);
  expect(atChange(withChanges({ 'change-refund': { remove: ['rules/rule-saved-in-its-table'] } }, rules))).toEqual(['WARN: change-rule']);
});

test('change, laid: `add` of a rule: no change-rule; what the new rule says is laid on the change', () => {
  const rule = { kind: 'state', name: 'An order is never unrefunded', change: { 'data-order': 'status' }, after: { 'data-order': { status: 'refunded' } }, never: true };
  expect(atChange(withChanges({ 'change-refund': { add: { 'rules/rule-new': rule } } }, rules))).toEqual(['WARN: rule-looks-at-nothing']);
});

test('change, laid: `add` of a record that is there, `update` or `remove` of one that is not: neither is laid, having an error of its own', () => {
  for (const body of [{ add: { 'apps/app-api': { name: 'API', in: 'system-shop', kind: 'service' } } }, { update: { 'apps/app-no-such': { name: 'X' } } }, { remove: ['flows/flow-no-such'] }]) expect(laid(CHANGE(body)), JSON.stringify(body)).toBe(false);
});

test('change, laid: a decided change is not laid', () => {
  expect(laid(CHANGE({ status: 'applied', remove: ['flows/flow-save-order'] }))).toBe(false);
});

test('change, laid: two open changes are each held alone, so both may add the same record', () => {
  const add = { add: { 'flows/flow-refund-order': REFUND_ORDER, 'scenarios/scenario-refund': REFUNDING(['flow-save-order', { flow: 'flow-refund-order', on: { ok: 'refunded' } }]) } };
  const m = withChanges({ 'change-refund': add, 'change-again': add });
  expect([atChange(m), atChange(m, 'change-again')]).toEqual([['PASS'], ['PASS']]);
});

// ---- review.md

const REFUND_FLOW = { name: 'Refund the order', at: 'app-api', update: { 'connection-api-orders': ['data-order'] }, outcomes: { ok: { name: 'Refunded', set: { 'data-order': { status: 'refunded' } } } } };
/** The change of the review rows: it adds the refund, and a scenario that saves an order and refunds it. */
const REFUND_SCENARIO = { name: 'Refund an order', feature: 'feature-ordering', steps: ['flow-save-order', { flow: 'flow-refund-order', on: { ok: 'refunded' } }], ends: { refunded: { name: 'The order is refunded.' } } };
const REFUND = { ...INPUT, add: { 'flows/flow-refund-order': REFUND_FLOW, 'scenarios/scenario-refund': REFUND_SCENARIO } };
const MARK = changeMark(REFUND);
/** A point in form: a note about the need, with the keys given over it. */
const author = (say: string) => ({ by: 'author', say });
const reviewer = (say: string) => ({ by: 'reviewer', say });
const person = (say: string) => ({ by: 'person', say });
const POINT = (fields: Record<string, unknown> = {}) => ({ name: 'A point', severity: 'note', about: ['need'], finding: 'Something is not right.', ...fields });
const REVIEW = (review: Record<string, unknown>, change: Record<string, unknown> = REFUND) => ({ ...ORDERS, 'change-refund': change, 'review-refund': { read: MARK, ...review } });

test('review: `read` alone; points about records, outcomes, endings and steps; statuses with the comments they need: PASS', () => {
  each(['PASS'], REVIEW({}));
  each(
    ['PASS'],
    REVIEW({
      points: {
        'no-window': POINT({ severity: 'block', about: ['flows/flow-refund-order', 'need'], recommendation: 'Say the window.' }),
        'refused-stays': POINT({ about: ['flows/flow-save-order#ok', 'scenarios/scenario-order#placed', 'scenarios/scenario-order#flow-save-order'] }),
      },
    }),
  );
  each(
    ['PASS'],
    REVIEW({
      points: {
        a: POINT({ status: 'fixed', comments: [author('Done.')] }),
        b: POINT({ status: 'closed', comments: [reviewer('Done.')] }),
        c: POINT({ status: 'declined', comments: [author('No.')] }),
        d: POINT({ status: 'reopened', comments: [author('Done.'), reviewer('Not yet.')] }),
        e: POINT({ status: 'settled', comments: [author('No.'), person('It stands.')] }),
      },
    }),
  );
});

test('review: a `reopened` point whose two comments say the same words: PASS, a thread is a sequence', () => {
  each(['PASS'], REVIEW({ points: { a: POINT({ status: 'reopened', comments: [author('Done.'), reviewer('Done.')] }) } }));
});

test('review: `review-returns`, where no `change-returns` is there: review-no-change', () => {
  each(['ERROR: review-no-change'], { ...ORDERS, 'change-refund': REFUND, 'review-returns': { read: MARK } });
});

test('review: no `read`, an unquoted number, seven characters, capitals: review-read', () => {
  each(['ERROR: review-read'], REVIEW({ read: undefined }), { ...ORDERS, 'change-refund': REFUND, 'reviews/review-refund.yaml': 'read: 12345678\n' }, REVIEW({ read: 'c10dcc9' }), REVIEW({ read: 'C10DCC9B' }));
});

test('review: a point with no name, no finding, a severity of its own, no address, four, or one twice: review-point', () => {
  const { name: _name, ...noName } = POINT();
  const { finding: _finding, ...noFinding } = POINT();
  each(
    ['ERROR: review-point'],
    REVIEW({ points: { p: noName } }),
    REVIEW({ points: { p: noFinding } }),
    REVIEW({ points: { p: POINT({ severity: 'major' }) } }),
    REVIEW({ points: { p: POINT({ about: [] }) } }),
    REVIEW({ points: { p: POINT({ about: ['need', 'apps/app-api', 'stores/store-db', 'data/data-order'] }) } }),
    REVIEW({ points: { p: POINT({ about: ['need', 'need'] }) } }),
  );
});

test('review: a block with no recommendation, `fixed` with no comment, `reopened` with one, `status: done`: review-status; a note with no recommendation: PASS', () => {
  each(['ERROR: review-status'], REVIEW({ points: { p: POINT({ severity: 'block' }) } }), REVIEW({ points: { p: POINT({ status: 'fixed' }) } }), REVIEW({ points: { p: POINT({ status: 'reopened', comments: [author('Done.')] }) } }), REVIEW({ points: { p: POINT({ status: 'done' }) } }));
  each(['PASS'], REVIEW({ points: { p: POINT() } }));
});

test('review: thirteen points: review-many; a reopened point with five comments: review-thread; a settled one with five: PASS', () => {
  const thirteen = Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`point-${at + 1}`, POINT()]));
  each(['WARN: review-many'], REVIEW({ points: thirteen }));
  const five = [author('One.'), reviewer('Two.'), author('Three.'), reviewer('Four.'), reviewer('Five.')];
  each(['WARN: review-thread'], REVIEW({ points: { p: POINT({ status: 'reopened', comments: five }) } }));
  each(['PASS'], REVIEW({ points: { p: POINT({ status: 'settled', comments: [...five.slice(0, 4), person('Five.')] }) } }));
});

test('review: a line added to `given` after the reading: review-behind; the change decided after it: PASS', () => {
  each(['WARN: review-behind'], REVIEW({}, { ...REFUND, given: ['A refund is whole.'] }));
  each(['PASS'], REVIEW({}, { ...REFUND, status: 'applied' }));
});

test('review: the review of a decided change, with thirteen points about a record that is gone: PASS', () => {
  const thirteen = Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`point-${at + 1}`, POINT({ about: ['apps/app-gone'] })]));
  each(['PASS'], REVIEW({ read: '00000000', points: thirteen }, { ...REFUND, status: 'rejected', why: 'Not now.' }));
});

test('review: `about: [apps/app-no-such]`; `flows/flow-save-order#saves`; `flows/flow-refund-order#declined`; `apps/app-api#placed`: review-about', () => {
  for (const address of ['apps/app-no-such', 'flows/flow-save-order#saves', 'flows/flow-refund-order#declined', 'apps/app-api#placed']) each(['ERROR: review-about'], REVIEW({ points: { a: POINT({ about: [address] }) } }));
});

test('review: an address that names what only the change adds, or what only the model has today, names something; the review of a decided change is not asked', () => {
  each(['PASS'], REVIEW({ points: { a: POINT({ about: ['flows/flow-refund-order#ok', 'scenarios/scenario-refund#refunded', 'scenarios/scenario-refund#flow-refund-order'] }) } }));
  const removes = { ...INPUT, remove: ['flows/flow-save-order'], update: { 'scenarios/scenario-order': { steps: [] } } };
  expect(told({ ...ORDERS, 'change-refund': removes, 'review-refund': { read: changeMark(removes), points: { a: POINT({ about: ['flows/flow-save-order#ok'] }) } } }).filter((each) => each.startsWith('review-'))).toEqual([]);
  each(['PASS'], REVIEW({ points: { a: POINT({ about: ['apps/app-gone'] }) } }, { ...REFUND, status: 'applied' }));
});

test('review: `reviews/refund.yaml`: review-id; a key `reviewer`, or `owner` on a point: unknown-key', () => {
  // The id alone is told: a review that names no change by its id is not said to read none.
  expect(verdict({ ...ORDERS, 'change-refund': REFUND, 'reviews/refund.yaml': { read: MARK } })).toEqual(['ERROR: review-id']);
  each(['ERROR: unknown-key'], REVIEW({ reviewer: 'Ann' }), REVIEW({ points: { p: POINT({ owner: 'owner-shop' }) } }));
});

// ---- the form of a rule: rule.md and rule-*.md

const GOLDEN = goldenModel();
const RULE = (rule: Record<string, unknown>) => ({ ...GOLDEN, 'rule-a': { name: 'A rule', ...rule } });
const BURN = { kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } };

test('rule: `kind: route`, a key `through`, `must` beside `never`, neither, `never: false`, no `name`: rule-shape', () => {
  const { name: _name, ...noName } = { name: '', ...BURN };
  each(
    ['ERROR: rule-shape'],
    RULE({ ...BURN, kind: 'route' }),
    RULE({ ...BURN, through: 'app-gateway' }),
    RULE({ ...BURN, never: true }),
    RULE({ kind: 'state', change: { 'data-voucher': 'status' } }),
    RULE({ kind: 'state', change: { 'data-voucher': 'status' }, never: false }),
    { ...GOLDEN, 'rule-a': noName },
  );
});

test('rule: `debt: flow-no-such`: rule-ref; `debt: scenario-pay` or `app-engine` on a rule of state: rule-shape', () => {
  each(['ERROR: rule-ref'], RULE({ ...BURN, debt: 'flow-no-such' }));
  each(['ERROR: rule-shape'], RULE({ ...BURN, debt: 'scenario-pay' }), RULE({ ...BURN, debt: 'app-engine' }));
});

test('rule of shape: an `id` of a flow, a `within` of a Data or of a connection; a key not known; `each` with no `must`; a value no record has: rule-shape', () => {
  each(
    ['ERROR: rule-shape'],
    RULE({ kind: 'shape', never: { id: 'flow-pay' } }),
    RULE({ kind: 'shape', never: { within: 'data-card' } }),
    RULE({ kind: 'shape', each: { within: 'connection-gateway-engine' }, must: { kind: 'apps' } }),
    RULE({ kind: 'shape', never: { colour: 'red' } }),
    RULE({ kind: 'shape', each: { kind: 'apps' } }),
    RULE({ kind: 'shape', never: { from: { kind: 'peopl' } } }),
    RULE({ kind: 'shape', each: { access: 'writ' }, must: { kind: 'apps' } }),
    RULE({ kind: 'shape', never: { kind: 'flows' } }),
  );
});

test('rule of shape: `never: {via: potato}`, `{not: none}`, `{from: any}` or `{kind: 123}`; a rule of ways with `from: {not: {access: write}}`: rule-shape', () => {
  each(
    ['ERROR: rule-shape'],
    RULE({ kind: 'shape', never: { via: 'potato' } }),
    RULE({ kind: 'shape', never: { not: 'none' } }),
    RULE({ kind: 'shape', never: { from: 'any' } }),
    RULE({ kind: 'shape', never: { to: 'none' } }),
    RULE({ kind: 'shape', never: { kind: 123 } }),
    RULE({ kind: 'way', from: { kind: 'people', not: { access: 'write' } }, to: 'app-engine', never: true }),
  );
  // What `via` and `connection` take is said with the value that is none of it.
  const via = read(RULE({ kind: 'shape', never: { via: 'potato' } })).problems.find((problem) => problem.rule === 'rule-shape');
  expect(via).toMatchObject({ file: 'rules/rule-a.yaml', line: 4, field: 'never' });
  expect(via?.message).toBe('`never.via` must be one of `any` and `none`, or a mapping, and this is `potato`.');
});

test('rule of shape: `never: {access: [read, any]}`, `{data: [data-card, none]}`, `{data: app-engine}` or `{technology: data-card}`: rule-shape; each word alone, a list of real values, a Data and a technology: PASS', () => {
  const TECH = (rule: Record<string, unknown>) => ({ ...RULE(rule), 'tech-go': { name: 'Go' } });
  const stores = { each: { to: { kind: 'resources' } } };
  each(
    ['ERROR: rule-shape'],
    RULE({ kind: 'shape', never: { access: ['read', 'any'] } }),
    RULE({ kind: 'shape', never: { access: ['none', 'write'] } }),
    RULE({ kind: 'shape', never: { data: ['data-card', 'none'] } }),
    RULE({ kind: 'shape', never: { kind: 'apps', technology: ['any', 'none'] } }),
    RULE({ kind: 'shape', never: { from: { technology: ['tech-go', 'any'] } } }),
    RULE({ kind: 'shape', never: { data: 'app-engine' } }),
    RULE({ kind: 'shape', never: { data: ['data-card', 'app-engine'] } }),
    RULE({ kind: 'shape', never: { technology: 'data-card' } }),
    TECH({ kind: 'shape', never: { data: 'tech-go' } }),
    RULE({ kind: 'shape', never: { to: { technology: 'app-engine' } } }),
  );
  // A word in a list is told at its place, and a record of another kind with what it is.
  const word = read(RULE({ kind: 'shape', never: { data: ['data-card', 'none'] } })).problems.find((problem) => problem.rule === 'rule-shape');
  expect(word).toMatchObject({ file: 'rules/rule-a.yaml', field: 'never', message: 'The second id in `never.data` is `none`: `any` and `none` stand alone, never in a list.' });
  const access = read(RULE({ kind: 'shape', never: { access: ['read', 'any'] } })).problems.find((problem) => problem.rule === 'rule-shape');
  expect(access?.message).toBe('The second id in `never.access` must be one of `read`, `write` and `read-write`.');
  const app = read(RULE({ kind: 'shape', never: { data: 'app-engine' } })).problems.find((problem) => problem.rule === 'rule-shape');
  expect(app).toMatchObject({ message: '`data` names `app-engine`, which is an app: it names Data.', fix: 'Name Data there, or take `data` out.' });
  const data = read(RULE({ kind: 'shape', never: { technology: 'data-card' } })).problems.find((problem) => problem.rule === 'rule-shape');
  expect(data).toMatchObject({ message: '`technology` names `data-card`, which is a Data: it names a technology.', fix: 'Name a technology there, or take `technology` out.' });
  // An id that names no record stays `rule-ref`.
  each(['ERROR: rule-ref'], RULE({ kind: 'shape', never: { data: 'data-no-such' } }), RULE({ kind: 'shape', never: { technology: 'tech-no-such' } }));
  for (const alone of ['any', 'none']) {
    each(['PASS'], RULE({ kind: 'shape', ...stores, must: { access: alone } }), RULE({ kind: 'shape', ...stores, must: { data: alone } }), RULE({ kind: 'shape', each: { kind: 'apps' }, must: { technology: alone } }));
  }
  each(
    ['PASS'],
    RULE({ kind: 'shape', ...stores, must: { access: ['write', 'read-write'] } }),
    RULE({ kind: 'shape', ...stores, must: { data: ['data-voucher', 'data-card'] } }),
    TECH({ kind: 'shape', each: { kind: 'apps' }, must: { technology: ['tech-go'] } }),
    TECH({ kind: 'shape', never: { from: { technology: 'tech-go' }, data: 'data-payment' } }),
  );
});

test('rule of shape: `never: {}`, `{kind: []}` or `{kind: [apps, apps]}`: list-unique', () => {
  each(['ERROR: list-unique'], RULE({ kind: 'shape', never: {} }), RULE({ kind: 'shape', never: { kind: [] } }), RULE({ kind: 'shape', never: { kind: ['apps', 'apps'] } }));
});

test('rule of shape: `within: system-shopp`: rule-ref', () => {
  each(['ERROR: rule-ref'], RULE({ kind: 'shape', never: { within: 'system-shopp' } }));
});

test('rule of ways: `through` with no end, `through` beside `never`, a pick with `access`, a kind no record has or `kind: connections`, a pick of a connection, a flow or a Data: rule-shape; `to: app-no-such`: rule-ref', () => {
  const gate = { kind: 'way', from: { kind: 'people' }, to: 'app-engine', through: 'app-gateway' };
  each(
    ['ERROR: rule-shape'],
    RULE({ kind: 'way', through: 'app-gateway' }),
    RULE({ ...gate, never: true }),
    RULE({ kind: 'way', from: { access: 'write' }, to: 'app-engine', never: true }),
    RULE({ kind: 'way', from: { kind: 'peopl' }, to: 'app-engine', never: true }),
    // A way starts, ends and passes at things alone: `connections` is no kind of a pick, alone, in a list or under `not`.
    RULE({ kind: 'way', from: { kind: 'connections' }, to: 'app-engine', never: true }),
    RULE({ kind: 'way', from: { kind: ['people', 'connections'] }, to: 'app-engine', never: true }),
    RULE({ ...gate, through: { kind: 'apps', not: { kind: 'connections' } } }),
    RULE({ ...gate, to: 'connection-gateway-engine' }),
    RULE({ ...gate, through: 'flow-pass' }),
    RULE({ ...gate, from: { within: 'data-card' } }),
  );
  each(['ERROR: rule-ref'], RULE({ ...gate, to: 'app-no-such' }));
});

test('rule of place: `at` beside `outside`, `by: post`, places of two kinds: rule-shape; `at: app-no-such`: rule-ref; a tag the Data has not in `must`: state-ref', () => {
  const card = { kind: 'place', data: 'data-card', at: 'system-payment', must: { 'data-payment': { status: 'unset' } } };
  each(['ERROR: rule-shape'], RULE({ ...card, outside: 'store-db' }), RULE({ ...card, by: 'post' }), RULE({ kind: 'place', data: 'data-voucher', outside: ['store-db', 'app-engine'], never: true }));
  each(['ERROR: rule-ref'], RULE({ ...card, at: 'app-no-such' }));
  each(['ERROR: state-ref'], RULE({ ...card, must: { 'data-payment': { status: 'shredded' } } }));
});

test('rule of place: `at: person-shopper`, or a list with the shopper: rule-shape, nothing is sent to a person; a rule of state `at: person-shopper`, or `outside` them and the engine: PASS', () => {
  const card = { kind: 'place', data: 'data-card', at: 'person-shopper', never: true };
  each(['ERROR: rule-shape'], RULE(card), RULE({ ...card, at: ['person-shopper', 'app-gateway'] }));
  expect(read(RULE(card)).problems.find((problem) => problem.rule === 'rule-shape')?.message).toBe('A rule of place names no person: nothing is sent to a person, so the rule would look at nothing there.');
  each(['PASS'], RULE({ ...BURN, at: 'person-shopper' }), RULE({ ...BURN, outside: ['person-shopper', 'app-engine'] }));
});

test('rule of state: `change` that is no map or names no group, a tag the group has not, `at` beside `outside`, a place that is none: rule-shape; `change` of a Data that is not there: rule-ref', () => {
  each(
    ['ERROR: rule-shape'],
    RULE({ ...BURN, change: 'data-voucher' }),
    RULE({ ...BURN, change: { 'data-voucher': 'use' } }),
    RULE({ ...BURN, to: 'shredded' }),
    RULE({ ...BURN, at: 'app-engine', outside: 'app-gateway' }),
    RULE({ ...BURN, at: 'flow-pay' }),
    RULE({ ...BURN, outside: 'data-card' }),
  );
  each(['ERROR: rule-ref'], RULE({ ...BURN, change: { 'data-basket': 'status' } }));
});

test('rule of end: `debt: flow-pay`, or `never: true`: rule-shape', () => {
  const end = { kind: 'end', must: { 'data-voucher': { status: ['unset', 'burned', 'released'] } } };
  each(['ERROR: rule-shape'], RULE({ ...end, debt: 'flow-pay' }), RULE({ kind: 'end', never: true }));
});

test('rule of end: `debt: scenario-roll-back`, a hidden scenario: rule-shape, and the rule is not judged', () => {
  const m = { ...enteringModel(), 'rule-a': { kind: 'end', name: 'A rule', must: { 'data-hold': { status: ['unset', 'freed'] } }, debt: 'scenario-roll-back' } };
  expect(verdict(m)).toEqual(['ERROR: rule-shape']);
  expect(read(m).problems.find((problem) => problem.rule === 'rule-shape')).toMatchObject({
    file: 'rules/rule-a.yaml',
    message: '`debt` names `scenario-roll-back`, a hidden scenario: no journey ends in it, so it can break no rule of end.',
    fix: 'Name the scenario whose journey ends there.',
  });
  expect(read(m).rulings?.['rule-a']?.state).toBe('not-judged');
});

test('a change can add a heading without changing a walk, and a malformed heading is blamed on the change', () => {
  const change = (heading: unknown) => CHANGE({ update: { 'scenarios/scenario-order': {
    steps: [heading, { flow: 'flow-save-order', on: { ok: 'placed' } }],
  } } });
  const model = read(change({ stage: 'Place an order' }));
  expect(model.laid?.[0]?.walks['scenario-order']).toEqual(model.walks?.['scenario-order']);
  expect(model.problems.filter((p) => p.file === 'changes/change-refund.yaml')).toEqual([]);
  expect(atChange(change({ stage: 'Place an order', flow: 'flow-save-order' }))).toEqual(['ERROR: stage-form', 'INFO: change-incomplete']);
});

test('removing the only matched operation explains an idle place rule on both comparisons', () => {
  const base = { ...ORDERS, 'rule-written': { name: 'Write saved orders', kind: 'place', at: 'resource-orders', data: 'data-order', must: { 'data-order': { status: 'saved' } } } };
  const draft = { ...base, ...CHANGE({ update: { 'flows/flow-save-order': { create: null } } }) };
  const { create, ...flow } = base['flow-save-order'];
  const current = readModel(sources({ ...base, 'flow-save-order': flow }), { folder: 'before', files: sources(base) });
  expect(read(base).rulings?.['rule-written']?.state).toBe('holds');
  for (const result of [read(draft), current]) expect(result.problems.filter(p => p.rule === 'rule-looks-at-nothing').map(p => p.fix)).toContainEqual(expect.stringContaining('flow-save-order.create.connection-api-orders'));
});

test('state changes selected at a connection point to the matching lost write in a proposal and comparison', () => {
  const base = { ...ORDERS, 'rule-written': { name: 'Save once', kind: 'state', at: 'connection-api-orders', change: { 'data-order': 'status' }, to: 'saved', must: { 'data-order': { status: 'unset' } } } };
  const draft = { ...base, ...CHANGE({ update: { 'flows/flow-save-order': { create: null } } }) };
  const { create, ...flow } = base['flow-save-order'];
  const current = readModel(sources({ ...base, 'flow-save-order': flow }), { folder: 'before', files: sources(base) });
  for (const result of [read(draft), current]) expect(result.problems.filter(p => p.rule === 'rule-looks-at-nothing').map(p => p.fix)).toContainEqual(expect.stringContaining('flow-save-order.create.connection-api-orders'));
});
