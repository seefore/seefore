// The golden rows of rule.md and rule-*.md that judge a rule, each a test, on the model of the
// Golden Cases of spec/02-run.md: the state each rule comes to, what it looked at, what breaks it
// and what stands in debt, and what the judging tells. The rows of a rule's own form are in
// spec-records.test.ts. Where a row of ways keeps "these connections only", the flows and the
// scenario that use the others would have errors, so the row is judged on the parts alone.
import { expect, test } from 'vitest';
import type { Problem } from '../src/model/answer.ts';
import { walk } from '../src/model/walk.ts';
import { HELD_RULES, changed, enteringModel, goldenModel, judged, read, recipe, st, steps, unroute, walkVerdict } from './golden.ts';
import type { Files, Model } from './golden.ts';
import { CORE, SIGNING } from './groups.ts';

const WORD: Record<Problem['severity'], string> = { error: 'ERROR', warning: 'WARN', info: 'INFO' };

/**
 * What the judging says of one rule: its state, what it looked at, what breaks it and what stands
 * in debt, and what it tells: a break as `rules/<id> <record>`, at the record that breaks it, and
 * a state or a debt as `WARN: rule-debt-paid`.
 */
function ruled(files: Files, id = 'rule-a') {
  const model = read(files);
  const told = model.problems
    .filter((problem) => problem.rule === `rules/${id}` || (judged(problem.rule) && !problem.rule.startsWith('rules/') && problem.record === id))
    .map((problem) => (problem.rule.startsWith('rules/') ? `${problem.rule} ${problem.record}` : `${WORD[problem.severity]}: ${problem.rule}`));
  return { ...model.rulings?.[id], told };
}

/** A rule's state as a row says it. */
const holds = (looked: number, debt: string[] = [], told: string[] = []) => ({ state: 'holds', looked, breaks: [], debt, told });
const broken = (looked: number, breaks: string[], id = 'rule-a') => ({ state: 'broken', looked, breaks: [...breaks].sort(), debt: [], told: breaks.map((who) => `rules/${id} ${who.includes(' -> ') ? id : who.split(' at ')[0]}`).sort() });
const NOTHING = { state: 'nothing', looked: 0, breaks: [], debt: [], told: ['WARN: rule-looks-at-nothing'] };
/** Not judged, for the one scenario of the golden model, which was not walked whole. */
const NOT_JUDGED = { state: 'not-judged', breaks: [], debt: [], waits: { records: [], scenarios: ['scenario-pay'], walked: 0, of: 1 }, told: ['INFO: rule-not-judged'] };

const R = (kind: string, rest: Record<string, unknown>): Record<string, unknown> => ({ kind, name: 'A rule', ...rest });
/** The golden model with `rule-a`, changed as a row says. */
const withRule = (rule: Record<string, unknown>, change?: (m: Model) => void) =>
  changed((m) => {
    m['rule-a'] = rule;
    change?.(m);
  });
/** The parts and connections of the golden model, with no flow, scenario or feature, and `rule-a`. */
const parts = (rule: Record<string, unknown>, change?: (m: Model) => void) =>
  withRule(rule, (m) => {
    for (const id of Object.keys(m)) if (/^(flow|scenario|feature)-/.test(id)) delete m[id];
    change?.(m);
  });
const dropConnections = (m: Model) => {
  for (const id of Object.keys(m)) if (id.startsWith('connection-')) delete m[id];
};

// ---- rule.md

const BURN = R('state', { change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } });
const noLock = (m: Model) => steps(m).splice(2, 1);
/** `verify` with one outcome, under a `when` that never holds at the step: no outcome is possible. */
const noOutcome = (m: Model) => {
  m['flow-verify']['outcomes'] = { ok: { name: 'Card is active', when: { 'data-card': { status: 'expired' } } } };
  unroute(st(m, 'flow-verify'));
};

test('`rule-burn`: holds (looked at 1)', () => {
  expect(ruled(withRule(BURN))).toEqual(holds(1));
});

test('the `lock` step removed: broken, `flow-burn`, reported as `rules/rule-burn` at the flow, with the rule as the second place', () => {
  const m = withRule(BURN, noLock);
  expect(ruled(m)).toEqual(broken(1, ['flow-burn']));
  const told = read(m).problems.find((problem) => problem.rule === 'rules/rule-a');
  expect(told).toMatchObject({ severity: 'error', file: 'flows/flow-burn.yaml', record: 'flow-burn', second: { file: 'rules/rule-a.yaml', record: 'rule-a' } });
  expect(told?.message).toContain('A rule');
});

test('the same, with `debt: flow-burn`: holds, 1 in debt', () => {
  expect(ruled(withRule({ ...BURN, debt: 'flow-burn' }, noLock))).toMatchObject({ ...holds(1, ['flow-burn']), debtSites: [{ id: 'flow-burn', example: { scenario: 'scenario-pay', step: 'flow-burn' } }] });
});

test('`debt: flow-burn`, where nothing breaks: holds, rule-debt-paid', () => {
  expect(ruled(withRule({ ...BURN, debt: 'flow-burn' }))).toEqual(holds(1, [], ['WARN: rule-debt-paid']));
});

test('`flow-pay` at a store, so that `scenario-pay`, which needs it, is not walked; or a scenario where no outcome is possible: not-judged (rule-not-judged), it waits for `scenario-pay`, 0 of 1 walked whole', () => {
  expect(ruled(withRule(BURN, (m) => (m['flow-pay']['at'] = 'store-db')))).toEqual(NOT_JUDGED);
  expect(ruled(withRule(BURN, noOutcome))).toEqual(NOT_JUDGED);
});

test('a rule of place with `never`, in a model whose scenario has such an error: judged all the same, it needs no journey', () => {
  expect(ruled(withRule(R('place', { data: 'data-card', at: 'system-payment', never: true }), noOutcome))).toEqual(broken(1, ['flow-pay', 'connection-engine-payment']));
});

test('`rule-burn` broken in one scenario, beside another scenario that raises run-absent: broken, `flow-burn`', () => {
  const m = withRule(BURN, (m) => {
    noLock(m);
    // The voucher comes to the gateway, and `lock` asks for it at the engine, with no `pass`.
    const lock = [{ flow: 'flow-verify', on: { expired: 'stopped' } }, { flow: 'flow-lock', on: { duplicate: 'stopped', timeout: 'retry' } }];
    m['scenario-lock'] = { name: 'Lock with no pass', feature: 'feature-pay', trigger: m['scenario-pay']['trigger'], steps: lock, ends: { stopped: { name: 'Stopped.' } } };
  });
  expect(walkVerdict(m)).toContain('ERROR: run-absent');
  expect(ruled(m)).toEqual(broken(1, ['flow-burn']));
});

test('`rule-burn`, in a model where an ending fails its `require` or its `unchanged`: judged all the same, and both verdicts are reported', () => {
  const require = withRule(BURN, (m) => ((m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['paid'] = { name: 'Paid.', require: { 'data-voucher': { status: 'locked' } } }));
  expect(walkVerdict(require)).toContain('ERROR: run-ending');
  expect(ruled(require)).toEqual(holds(1));
  const unchanged = withRule(BURN, (m) => ((m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['stopped'] = { name: 'Stopped.', unchanged: 'data-voucher' }));
  expect(walkVerdict(unchanged)).toContain('ERROR: run-changed');
  expect(ruled(unchanged)).toEqual(holds(1));
});

test('`rule-burn` beside a rule with `kind: route`, a rule with a dead id, or a rule that is broken: holds (looked at 1), each rule is judged by itself', () => {
  for (const other of [{ ...BURN, kind: 'route' }, { ...BURN, debt: 'flow-no-such' }, R('place', { data: 'data-voucher', at: 'resource-vouchers', never: true })]) {
    const m = withRule(BURN, (m) => (m['rule-b'] = other));
    expect(ruled(m), JSON.stringify(other)).toEqual(holds(1));
  }
  expect(read(withRule(BURN, (m) => (m['rule-b'] = { ...BURN, kind: 'route' }))).rulings?.['rule-b']).toEqual({ state: 'not-judged', breaks: [], debt: [] });
});

// ---- context.md

test('context: a model with a faulty context line and a sound rule: the rule is judged all the same', () => {
  expect(ruled(withRule(BURN, (m) => (m['context-a'] = { must: 'Nothing is deployed before a sale.', prefer: 'Deploy on Mondays.', why: 'A deploy once took the shop down.' })))).toEqual(holds(1));
});

test('context: a model with a faulty flow that its one scenario needs, and that rule: the rule is not-judged (rule-not-judged)', () => {
  expect(ruled(withRule(BURN, (m) => (m['flow-pay']['at'] = 'store-db')))).toEqual(NOT_JUDGED);
});

// ---- rule-shape.md

const ONLY_ENGINE = R('shape', { each: { to: { id: 'resource-vouchers' }, access: ['write', 'read-write'] }, must: { from: { id: 'app-engine' } } });
const NO_PERSON_IN_DB = R('shape', { never: { from: { kind: 'people' }, to: { within: 'store-db' } } });
const NO_VOUCHER_OUT = R('shape', { never: { to: { external: true }, data: 'data-voucher' } });
const OUT = { to: { external: true } };
const noData = (m: Model) => delete m['connection-engine-payment']['data'];

test('shape: `each` connection that writes the voucher table `must` be from the engine: holds (looked at 1); then with a connection from the gateway that writes it: broken, that connection', () => {
  expect(ruled(withRule(ONLY_ENGINE))).toEqual(holds(1));
  expect(ruled(withRule(ONLY_ENGINE, (m) => (m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', access: 'write' })))).toEqual(broken(2, ['connection-gateway-vouchers']));
});

test('shape: the connection from the gateway that writes the voucher table breaks it, told at the connection with the line of `must` it does not match', () => {
  const m = withRule(ONLY_ENGINE, (m) => (m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', access: 'write' }));
  expect(read(m).problems.find((problem) => problem.rule === 'rules/rule-a')).toMatchObject({
    file: 'connections/connection-gateway-vouchers.yaml',
    message: '`connection-gateway-vouchers` breaks the rule `rule-a`, “A rule”. It does not match `from` of `must`.',
    second: { record: 'rule-a' },
  });
  // A ban has no `must`: its break says no line.
  expect(read(withRule(NO_PERSON_IN_DB, (m) => (m['connection-shopper-vouchers'] = { from: 'person-shopper', to: 'resource-vouchers', access: 'read' }))).problems.find((problem) => problem.rule === 'rules/rule-a')?.message).toBe('`connection-shopper-vouchers` breaks the rule `rule-a`, “A rule”.');
});

test('shape: `never` a connection from a person to anything within the database: holds; then with one from the shopper to the voucher table: broken, that connection', () => {
  expect(ruled(withRule(NO_PERSON_IN_DB))).toEqual(holds(11));
  expect(ruled(withRule(NO_PERSON_IN_DB, (m) => (m['connection-shopper-vouchers'] = { from: 'person-shopper', to: 'resource-vouchers', access: 'read' })))).toEqual(broken(12, ['connection-shopper-vouchers']));
});

test('shape: `each: {kind: queue}`, `must: {within: system-shop}`: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(R('shape', { each: { kind: 'queue' }, must: { within: 'system-shop' } })))).toEqual(NOTHING);
});

test('shape: `never` a connection to an outside system that accepts the voucher: holds; then with the connection to the payment service listing no `data`: broken, that connection', () => {
  expect(ruled(withRule(NO_VOUCHER_OUT))).toEqual(holds(11));
  expect(ruled(withRule(NO_VOUCHER_OUT, noData))).toEqual(broken(11, ['connection-engine-payment']));
});

test('shape: `each` system but the shop `must` be outside: holds (looked at 1)', () => {
  expect(ruled(withRule(R('shape', { each: { kind: 'systems', not: { id: 'system-shop' } }, must: { external: true } })))).toEqual(holds(1));
});

test('shape: `each` connection to an outside system `must` accept the card, where the one to the payment service lists no `data`: holds; then with `not: {data: none}` in `must`: broken, that connection', () => {
  expect(ruled(withRule(R('shape', { each: OUT, must: { data: 'data-card' } }), noData))).toEqual(holds(1));
  expect(ruled(withRule(R('shape', { each: OUT, must: { data: 'data-card', not: { data: 'none' } } }), noData))).toEqual(broken(1, ['connection-engine-payment']));
});

test('shape: `each` connection `must: {data: any}`: holds (looked at 4); then where one lists no `data`: broken, that connection', () => {
  const rule = R('shape', { each: { kind: 'connections' }, must: { data: 'any' } });
  expect(ruled(withRule(rule))).toEqual(holds(4));
  expect(ruled(withRule(rule, noData))).toEqual(broken(4, ['connection-engine-payment']));
});

test('shape: `each` app `must` end a connection from an app: broken, `app-gateway`; then `each` resource: holds', () => {
  const must = { connection: { from: { kind: 'apps' } } };
  expect(ruled(withRule(R('shape', { each: { kind: 'apps' }, must })))).toEqual(broken(2, ['app-gateway']));
  expect(ruled(withRule(R('shape', { each: { kind: 'resources' }, must })))).toEqual(holds(1));
});

test('shape: `each` app `must` have a connection at it, `connection: any`: holds (looked at 2); `never` a store with none, `connection: none`: broken, `store-db`, the connection ends at its table', () => {
  expect(ruled(withRule(R('shape', { each: { kind: 'apps' }, must: { connection: 'any' } })))).toEqual(holds(2));
  expect(ruled(withRule(R('shape', { never: { kind: 'stores', connection: 'none' } })))).toEqual(broken(11, ['store-db']));
  // A connection has no connection at its ends: neither word chooses one.
  expect(ruled(withRule(R('shape', { never: { kind: 'connections', connection: 'none' } })))).toEqual(holds(11));
  expect(ruled(withRule(R('shape', { never: { kind: 'connections', connection: 'any' } })))).toEqual(holds(11));
});

test('shape: `never` a person, a system or a resource with `technology: none`, then with `any`: holds both times, since they have no such key', () => {
  for (const word of ['none', 'any']) expect(ruled(withRule(R('shape', { never: { kind: ['people', 'systems', 'resources'], technology: word } })))).toEqual(holds(11));
});

test('shape: `never` a connection from a mobile app to the database, with no mobile app: nothing, rule-looks-at-nothing; then `never: {kind: mobile}`: holds', () => {
  expect(ruled(withRule(R('shape', { never: { from: { kind: 'mobile' }, to: { within: 'store-db' } } })))).toEqual(NOTHING);
  expect(ruled(withRule(R('shape', { never: { kind: 'mobile' } })))).toEqual(holds(11));
});

// ---- rule-way.md

const GATE = R('way', { from: { kind: 'people' }, to: 'app-engine', through: 'app-gateway' });
const NEVER_DB = R('way', { from: { kind: 'people' }, to: 'store-db', never: true });
const straight = (fields: Record<string, unknown> = {}) => (m: Model) => (m['connection-shopper-engine'] = { from: 'person-shopper', to: 'app-engine', ...fields });
/** Three components in the gateway, and the connections a row gives, alone. */
const levels =
  (connections: Record<string, Record<string, unknown>>) =>
  (m: Model): void => {
    dropConnections(m);
    m['component-auth'] = { name: 'Auth', in: 'app-gateway' };
    m['component-repo'] = { name: 'Repository', in: 'app-gateway' };
    m['component-public'] = { name: 'Public pages', in: 'app-gateway' };
    Object.assign(m, connections);
  };
/** A proxy that two routes pass, the shopper's to the engine and the staff's to an archive. */
const relay =
  (extra: Record<string, Record<string, unknown>> = {}) =>
  (m: Model): void => {
    dropConnections(m);
    m['person-staff'] = { name: 'Staff' };
    m['app-relay'] = { name: 'Relay', in: 'system-shop', kind: 'proxy' };
    m['app-archive'] = { name: 'Archive', in: 'system-shop', kind: 'service' };
    m['connection-shopper-engine'] = { from: 'person-shopper', to: 'app-engine', via: 'app-relay' };
    Object.assign(m, extra);
  };

test('way: every way from a person to the engine passes the gateway: holds (looked at 1 pair)', () => {
  expect(ruled(withRule(GATE))).toEqual(holds(1));
});

test('way: the same, with a connection from the shopper straight to the engine: broken, `person-shopper -> app-engine`; with it in `debt`: holds, 1 in debt; with `via: app-gateway`: holds', () => {
  expect(ruled(withRule(GATE, straight()))).toEqual(broken(1, ['person-shopper -> app-engine']));
  expect(ruled(withRule({ ...GATE, debt: 'connection-shopper-engine' }, straight()))).toEqual({ ...holds(1, ['connection-shopper-engine']), debtSites: [{ id: 'connection-shopper-engine', from: 'person-shopper', to: 'app-engine', allRoutes: true }] });
  expect(ruled(withRule(GATE, straight({ via: 'app-gateway' })))).toEqual(holds(1));
});

test('way: the straight connection not in `debt`, where `debt` names one from staff to an archive: broken, and rule-debt-paid, no way that breaks it goes by the archive\'s', () => {
  const staff = (m: Model) => {
    straight()(m);
    m['person-staff'] = { name: 'Staff' };
    m['app-archive'] = { name: 'Archive', in: 'system-shop', kind: 'service' };
    m['connection-staff-archive'] = { from: 'person-staff', to: 'app-archive' };
  };
  expect(ruled(withRule({ ...GATE, debt: 'connection-staff-archive' }, staff))).toEqual({ ...broken(1, ['person-shopper -> app-engine']), told: ['rules/rule-a rule-a', 'WARN: rule-debt-paid'] });
});

test('way: with the straight connection only, in `debt`, `through` the gateway: holds (looked at 1 pair), 1 in debt; the way is let be, and the rule looks at it', () => {
  const only = (m: Model) => {
    dropConnections(m);
    straight()(m);
  };
  expect(ruled(parts(R('way', { from: 'person-shopper', to: 'app-engine', through: 'app-gateway', debt: 'connection-shopper-engine' }), only))).toEqual({ ...holds(1, ['connection-shopper-engine']), debtSites: [{ id: 'connection-shopper-engine', from: 'person-shopper', to: 'app-engine', allRoutes: true }] });
});

test('way: from the shopper `never` to what is in the shop: broken, three ways, told once at the rule: to the gateway, by its connection, and 2 more ends', () => {
  const m = withRule(R('way', { from: 'person-shopper', to: { within: 'system-shop' }, never: true }));
  expect(ruled(m)).toMatchObject({ state: 'broken', looked: 3, breaks: ['person-shopper -> app-engine', 'person-shopper -> app-gateway', 'person-shopper -> resource-vouchers'], told: ['rules/rule-a rule-a'] });
  expect(read(m).problems.find((problem) => problem.rule === 'rules/rule-a')).toMatchObject({
    file: 'rules/rule-a.yaml',
    field: 'never',
    message: 'A way from `person-shopper` to `app-gateway` breaks the rule `rule-a`, “A rule”. It goes by `connection-shopper-gateway`. Ways from `person-shopper` break it at 2 more ends.',
  });
  // One end: the connections of the shortest way, in order.
  expect(read(withRule(NEVER_DB)).problems.find((problem) => problem.rule === 'rules/rule-a')?.message).toBe(
    'A way from `person-shopper` to `resource-vouchers` breaks the rule `rule-a`, “A rule”. It goes by `connection-shopper-gateway`, `connection-gateway-engine` and `connection-engine-vouchers`.',
  );
});

test('way: `never` from the shopper to the payment service: broken; from the engine to the shopper: holds; that, `through` the gateway: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(R('way', { from: 'person-shopper', to: 'system-payment', never: true })))).toEqual(broken(1, ['person-shopper -> system-payment']));
  expect(ruled(withRule(R('way', { from: 'app-engine', to: 'person-shopper', never: true })))).toEqual(holds(1));
  expect(ruled(withRule(R('way', { from: 'app-engine', to: 'person-shopper', through: 'app-gateway' })))).toEqual(NOTHING);
});

// What a way asks of a thing, it asks once: asked anew at every place, this model took eight seconds to judge, more than a test is given.
test('way: in a model of 250 apps, each joined to the next two, `never` from an app to the database: broken, a way from each app', () => {
  const apps = Array.from({ length: 250 }, (_, index) => `app-a${index}`);
  const m: Model = { 'system-shop': { name: 'Shop' }, 'store-db': { name: 'Database', in: 'system-shop', kind: 'database' }, 'rule-a': R('way', { from: { kind: 'apps' }, to: 'store-db', never: true }) };
  apps.forEach((app, index) => {
    m[app] = { name: `App ${index}`, in: 'system-shop', kind: 'service' };
    for (const to of apps.slice(index + 1, index + 3)) m[`connection-${app.slice(4)}-${to.slice(4)}`] = { from: app, to };
  });
  m['connection-a249-db'] = { from: 'app-a249', to: 'store-db', access: 'write' };
  const model = read(m);
  expect(model.problems.filter((problem) => problem.severity === 'error' && !problem.rule.startsWith('rules/'))).toEqual([]);
  expect(model.rulings?.['rule-a']).toMatchObject({ state: 'broken', looked: 250 });
  expect(model.rulings?.['rule-a']?.breaks).toHaveLength(250);
  // The shortest way from the first app: by each second app, then the last, to the database.
  expect(model.problems.find((problem) => problem.rule === 'rules/rule-a' && problem.message.startsWith('A way from `app-a0` '))?.message.match(/`connection-[^`]+`/g)).toHaveLength(126);
});

test('way: from people to every system outside the shop, `through` the engine: holds (looked at 1 pair)', () => {
  expect(ruled(withRule(R('way', { from: { kind: 'people' }, to: { kind: 'systems', not: { within: 'system-shop' } }, through: 'app-engine' })))).toEqual(holds(1));
});

test('way: `never` from people to `store-db`: broken, `person-shopper -> resource-vouchers` (the table is in the store)', () => {
  expect(ruled(withRule(NEVER_DB))).toEqual(broken(1, ['person-shopper -> resource-vouchers']));
});

test('way: `not: {id: system-shop}` keeps internal starts and `not: {within: system-shop}` excludes them', () => {
  const shop: Model = {
    'system-shop': { name: 'Shop' },
    'person-shopper': { name: 'Shopper' },
    'app-web': { name: 'Web', in: 'system-shop', kind: 'browser' },
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'component-orders': { name: 'Orders', in: 'app-api' },
    'store-db': { name: 'Database', in: 'system-shop', kind: 'database' },
    'connection-shopper-web': { from: 'person-shopper', to: 'app-web' },
    'connection-web-api': { from: 'app-web', to: 'app-api' },
    'connection-api-db': { from: 'app-api', to: 'store-db', access: 'write' },
  };
  const from = (pick: Record<string, unknown>) => ruled({ ...shop, 'rule-a': { ...NEVER_DB, from: pick } });
  const inside = ['app-api -> store-db', 'app-web -> store-db', 'component-orders -> store-db'];
  const shopper = 'person-shopper -> store-db';
  expect(from({ id: 'system-shop' })).toEqual(broken(4, ['system-shop -> store-db', ...inside]));
  expect(from({ not: { id: 'system-shop' } })).toEqual(broken(4, [shopper, ...inside]));
  expect(from({ not: { within: 'system-shop' } })).toEqual(broken(1, [shopper]));

  shop['app-worker'] = { name: 'Worker', in: 'system-shop', kind: 'worker' };
  shop['connection-worker-db'] = { from: 'app-worker', to: 'store-db', access: 'write' };
  expect(from({ not: { id: 'system-shop' } })).toEqual(broken(5, [shopper, ...inside, 'app-worker -> store-db']));
  expect(from({ not: { within: 'system-shop' } })).toEqual(broken(1, [shopper]));
});

test('way: `never` from the engine to itself: holds; then with a connection from the engine to itself: broken', () => {
  const rule = R('way', { from: 'app-engine', to: 'app-engine', never: true });
  expect(ruled(withRule(rule))).toEqual(holds(1));
  expect(ruled(withRule(rule, (m) => (m['connection-engine-engine'] = { from: 'app-engine', to: 'app-engine' })))).toEqual(broken(1, ['app-engine -> app-engine']));
});

test('way: up, down and sideways: the shopper to a component of the gateway, the gateway to the store; the shopper to the gateway, a component to the table; a component to the one beside it', () => {
  const up = levels({ 'connection-a': { from: 'person-shopper', to: 'component-auth' }, 'connection-b': { from: 'app-gateway', to: 'store-db', access: 'write' } });
  expect(ruled(parts(NEVER_DB, up))).toEqual(broken(1, ['person-shopper -> store-db']));
  const down = levels({ 'connection-a': { from: 'person-shopper', to: 'app-gateway' }, 'connection-b': { from: 'component-repo', to: 'resource-vouchers', access: 'write' } });
  expect(ruled(parts(NEVER_DB, down))).toEqual(broken(1, ['person-shopper -> resource-vouchers']));
  const sideways = levels({ 'connection-a': { from: 'person-shopper', to: 'component-public' }, 'connection-b': { from: 'component-repo', to: 'store-db', access: 'write' } });
  expect(ruled(parts(NEVER_DB, sideways))).toEqual(holds(1));
});

test('way: one connection, the shopper to the gateway or a component of it, `never` to what is in the shop but not in the gateway: holds; then the shopper to the engine: broken', () => {
  const except = R('way', { from: { kind: 'people' }, to: { within: 'system-shop', not: { within: 'app-gateway' } }, never: true });
  const only = (to: string) => (m: Model) => {
    dropConnections(m);
    m['component-auth'] = { name: 'Auth', in: 'app-gateway' };
    m['connection-a'] = { from: 'person-shopper', to };
  };
  expect(ruled(parts(except, only('app-gateway')))).toEqual(holds(1));
  expect(ruled(parts(except, only('component-auth')))).toEqual(holds(1));
  expect(ruled(parts(except, only('app-engine')))).toEqual(broken(1, ['person-shopper -> app-engine']));
});

test('way: the shopper to the gateway and the gateway to the payment service, `through` what is in the shop but not in the gateway: broken, the way passes only what `not` leaves out', () => {
  const rule = R('way', { from: { kind: 'people' }, to: 'system-payment', through: { within: 'system-shop', not: { within: 'app-gateway' } } });
  const m = parts(rule, (m) => {
    dropConnections(m);
    m['connection-a'] = { from: 'person-shopper', to: 'app-gateway' };
    m['connection-b'] = { from: 'app-gateway', to: 'system-payment' };
  });
  expect(ruled(m)).toEqual(broken(1, ['person-shopper -> system-payment']));
});

test('way: the shopper reads `store-db` and the shop calls the payment service: holds, a store is passive; where the shopper calls the gateway: broken, the gateway is in the shop', () => {
  const rule = R('way', { from: { kind: 'people' }, to: 'system-payment', never: true });
  const shop = (first: Record<string, unknown>) => (m: Model) => {
    dropConnections(m);
    m['connection-first'] = first;
    m['connection-shop-payment'] = { from: 'system-shop', to: 'system-payment' };
  };
  expect(ruled(parts(rule, shop({ from: 'person-shopper', to: 'store-db', access: 'read' })))).toEqual(holds(1));
  expect(ruled(parts(rule, shop({ from: 'person-shopper', to: 'app-gateway' })))).toEqual(broken(1, ['person-shopper -> system-payment']));
});

test('way: the shopper to a component of the gateway, and that component to the engine, `through` the gateway: holds', () => {
  const m = parts(R('way', { from: { kind: 'people' }, to: 'app-engine', through: 'app-gateway' }), levels({ 'connection-a': { from: 'person-shopper', to: 'component-auth' }, 'connection-b': { from: 'component-auth', to: 'app-engine' } }));
  expect(ruled(m)).toEqual(holds(1));
});

test('way: two connections `via` one proxy, `never` from the shopper to the archive: holds, the routes do not join at the hop; to the proxy: broken, the hop is reached', () => {
  const staff = { 'connection-staff-archive': { from: 'person-staff', to: 'app-archive', via: 'app-relay' } };
  expect(ruled(parts(R('way', { from: 'person-shopper', to: 'app-archive', never: true }), relay(staff)))).toEqual(holds(1));
  expect(ruled(parts(R('way', { from: 'person-shopper', to: 'app-relay', never: true }), relay(staff)))).toEqual(broken(1, ['person-shopper -> app-relay']));
});

test("way: the shopper's connection ends at the proxy, and the proxy has one of its own to the archive: broken", () => {
  const extra = { 'connection-shopper-relay': { from: 'person-shopper', to: 'app-relay' }, 'connection-relay-archive': { from: 'app-relay', to: 'app-archive' } };
  expect(ruled(parts(R('way', { from: 'person-shopper', to: 'app-archive', never: true }), relay(extra)))).toEqual(broken(1, ['person-shopper -> app-archive']));
});

test('way: `never` from a mobile app to `store-db`, with no mobile app; from the gateway to the engine `through` the gateway: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(R('way', { from: { kind: 'mobile' }, to: 'store-db', never: true })))).toEqual(NOTHING);
  expect(ruled(withRule(R('way', { from: 'app-gateway', to: 'app-engine', through: 'app-gateway' })))).toEqual(NOTHING);
});

test('way: the payment service calls a billing app; `never` from the engine to billing: holds, a way does not go on from an outside system; from the payment service: broken, it may start there', () => {
  const billing = (m: Model) => {
    m['app-billing'] = { name: 'Billing', in: 'system-shop', kind: 'service' };
    m['connection-payment-billing'] = { from: 'system-payment', to: 'app-billing' };
  };
  expect(ruled(withRule(R('way', { from: 'app-engine', to: 'app-billing', never: true }), billing))).toEqual(holds(1));
  expect(ruled(withRule(R('way', { from: 'system-payment', to: 'app-billing', never: true }), billing))).toEqual(broken(1, ['system-payment -> app-billing']));
});

test('way: the engine has a connection to the shopper; `never` from the engine to the gateway: holds, a way does not go on from a person', () => {
  expect(ruled(withRule(R('way', { from: 'app-engine', to: 'app-gateway', never: true }), (m) => (m['connection-engine-shopper'] = { from: 'app-engine', to: 'person-shopper' })))).toEqual(holds(1));
});

/** The payment service charges the card and calls the engine back with the payment, in a flow of its own that no scenario names. */
const charge = (m: Model) => {
  m['connection-payment-engine'] = { from: 'system-payment', to: 'app-engine', data: 'data-payment' };
  m['flow-charge'] = { name: 'Charge the card and call back', at: 'system-payment', send: { 'connection-payment-engine': ['data-payment'] }, outcomes: { ok: { name: 'Charged', set: { 'data-payment': { status: 'approved' } } }, never: { name: 'Not charged' } } };
};

// ---- rule-place.md

const ONCE = R('place', { data: 'data-card', at: 'system-payment', must: { 'data-payment': { status: 'unset' } } });
const payTwice = (m: Model) => steps(m).splice(4, 0, { flow: 'flow-pay', id: 'pay-again', on: { declined: 'next' } });
const TABLE = R('place', { data: 'data-voucher', outside: 'resource-vouchers', never: true });
const log = (data?: string) => (m: Model) => {
  m['resource-log'] = { name: 'Log', in: 'store-db', kind: 'table' };
  m['connection-engine-log'] = { from: 'app-engine', to: 'resource-log', access: 'write', ...(data !== undefined ? { data } : {}) };
};
const DELETE = R('place', { data: 'data-voucher', at: 'resource-vouchers', by: 'delete', never: true });
/** A step after `lock` that deletes the voucher from its table, and sets it `released`. */
const drop = (m: Model) => {
  m['flow-drop'] = { name: 'Take the voucher out', at: 'app-engine', delete: { 'connection-engine-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Taken out', set: { 'data-voucher': { status: 'released' } } } } };
  steps(m).splice(3, 0, 'flow-drop');
};

test('place: the card reaches the payment service only while no payment was asked: holds (looked at 1)', () => {
  expect(ruled(withRule(ONCE))).toEqual(holds(1));
});

test('place: the same with the `pay` step twice; the same with `at: connection-engine-payment`: broken, `flow-pay`', () => {
  expect(ruled(withRule(ONCE, payTwice))).toEqual(broken(3, ['flow-pay']));
  expect(ruled(withRule({ ...ONCE, at: 'connection-engine-payment' }, payTwice))).toEqual(broken(3, ['flow-pay']));
});

test('place: the voucher at the payment service `must` be locked: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(R('place', { data: 'data-voucher', at: 'system-payment', must: { 'data-voucher': { status: 'locked' } } })))).toEqual({ ...NOTHING, unseenTargets: ['system-payment'] });
});

test('place: the voucher `never` outside its table: holds', () => {
  expect(ruled(withRule(TABLE))).toEqual(holds(1));
});

test('place: the same, with a connection from the engine to another table that accepts the voucher: broken, the connection; and a flow that `create`s on it: the flow too, though no scenario uses it', () => {
  expect(ruled(withRule(TABLE, log('data-voucher')))).toEqual(broken(1, ['connection-engine-log']));
  const flow = (m: Model) => {
    log('data-voucher')(m);
    m['flow-log'] = { name: 'Log the voucher', at: 'app-engine', create: { 'connection-engine-log': ['data-voucher'] } };
  };
  expect(ruled(withRule(TABLE, flow))).toEqual(broken(1, ['connection-engine-log', 'flow-log']));
});

test('place: the same, where that connection lists no `data`: broken, the connection, it accepts any Data', () => {
  expect(ruled(withRule(TABLE, log()))).toEqual(broken(1, ['connection-engine-log']));
});

test('place: the card `never` at the payment service: broken, `flow-pay` and the connection; the voucher: holds', () => {
  expect(ruled(withRule(R('place', { data: 'data-card', at: 'system-payment', never: true })))).toEqual(broken(1, ['connection-engine-payment', 'flow-pay']));
  expect(ruled(withRule(R('place', { data: 'data-voucher', at: 'system-payment', never: true })))).toEqual(holds(1));
});

test('place: the payment `never` at the gateway, where the connection from the gateway to the engine accepts it: broken, that connection, the payment can come back', () => {
  const m = withRule(R('place', { data: 'data-payment', at: 'app-gateway', never: true }), (m) => (m['connection-gateway-engine']['data'] as string[]).push('data-payment'));
  expect(ruled(m)).toEqual(broken(1, ['connection-gateway-engine']));
});

test('place: the voucher `never` deleted from its table: holds; then a flow that `delete`s it there: broken, that flow', () => {
  expect(ruled(withRule(DELETE))).toEqual(holds(1));
  expect(ruled(withRule(DELETE, (m) => (m['flow-drop'] = { name: 'Drop the voucher', at: 'app-engine', delete: { 'connection-engine-vouchers': ['data-voucher'] } })))).toEqual(broken(1, ['flow-drop']));
});

test('place: the same with no `by`: broken, the three flows that write there, and `connection-engine-vouchers`; then where that connection has `access: read` and its flows only read: holds', () => {
  const { by: _by, ...noBy } = DELETE;
  expect(ruled(withRule(noBy))).toEqual(broken(3, ['connection-engine-vouchers', 'flow-burn', 'flow-lock', 'flow-restore']));
  const readOnly = (m: Model) => {
    m['connection-engine-vouchers']['access'] = 'read';
    for (const flow of ['flow-lock', 'flow-burn', 'flow-restore']) {
      delete m[flow]['update'];
      m[flow]['read'] = { 'connection-engine-vouchers': ['data-voucher'] };
    }
  };
  expect(ruled(withRule(noBy, readOnly))).toEqual(holds(1));
});

test('place: the card leaves the shop only when `active`: holds; then without `verify`: broken, `flow-pay`', () => {
  const rule = R('place', { data: 'data-card', outside: 'system-shop', must: { 'data-card': { status: 'active' } } });
  expect(ruled(withRule(rule))).toEqual(holds(1));
  expect(ruled(withRule(rule, (m) => steps(m).shift()))).toEqual(broken(1, ['flow-pay']));
});

test('place: the voucher deleted from its table `must` be locked, by a flow after `lock` that deletes it and sets it `released`: holds (looked at 1, the state as it was stored); `must` released: broken, that flow', () => {
  const rule = (status: string) => R('place', { data: 'data-voucher', at: 'resource-vouchers', by: 'delete', must: { 'data-voucher': { status } } });
  expect(ruled(withRule(rule('locked'), drop))).toEqual(holds(1));
  expect(ruled(withRule(rule('released'), drop))).toEqual(broken(1, ['flow-drop']));
});

test('place: one flow at the engine reads the card from a table and updates the voucher, in one transaction; the card `never` there `by: update`: holds, each act is judged by its own verb; `by: read`: broken, that flow', () => {
  const both = (m: Model) => {
    m['resource-cards'] = { name: 'Cards', in: 'store-db', kind: 'table' };
    m['connection-engine-cards'] = { from: 'app-engine', to: 'resource-cards', access: 'read', data: 'data-card' };
    m['flow-check'] = { name: 'Check the card and lock the voucher', at: 'app-engine', read: { 'connection-engine-cards': ['data-card'] }, update: { 'connection-engine-vouchers': ['data-voucher'] } };
    steps(m).splice(3, 0, 'flow-check');
  };
  const rule = (at: string, by: string) => R('place', { data: 'data-card', at, by, never: true });
  for (const at of ['connection-engine-cards', 'app-engine']) {
    expect(ruled(withRule(rule(at, 'update'), both)), at).toEqual(holds(1));
    expect(ruled(withRule(rule(at, 'read'), both)), at).toEqual(broken(1, ['flow-check']));
  }
  // With `must`, the walk judges each act by its own verb too: the read brings the card to the engine, the update does not.
  const must = (by: string) => R('place', { data: 'data-card', at: 'app-engine', by, must: { 'data-card': { status: 'expired' } } });
  expect(ruled(withRule(must('update'), both))).toEqual({ ...NOTHING, unseenTargets: ['app-engine'] });
  expect(ruled(withRule(must('read'), both))).toEqual(broken(1, ['flow-check']));
});

test('place: the payment `never` passes the connection from the payment service to the engine, `by: send`, with a flow of the payment service that sends it there: broken, that flow, a flow of someone outside is looked at; with no `by`: the connection too', () => {
  const rule = (by: Record<string, unknown>) => R('place', { data: 'data-payment', at: 'connection-payment-engine', ...by, never: true });
  expect(ruled(withRule(rule({ by: 'send' }), charge))).toEqual(broken(1, ['flow-charge']));
  expect(ruled(withRule(rule({}), charge))).toEqual(broken(1, ['connection-payment-engine', 'flow-charge']));
  expect(ruled(withRule(R('place', { data: 'data-payment', at: 'app-engine', by: 'send', never: true }), charge))).toEqual(broken(1, ['flow-charge']));
});

// ---- rule-state.md

const FINAL = R('state', { change: { 'data-voucher': 'status' }, after: { 'data-voucher': { status: 'burned' } }, never: true });
const ENGINE = R('state', { change: { 'data-payment': 'status' }, outside: 'app-engine', never: true });
const LOCKED = (at: string) => R('state', { change: { 'data-voucher': 'status' }, to: 'locked', at, must: { 'data-voucher': { status: 'unset' } } });

test('state: `rule-burn`: holds (looked at 1); with the `lock` step removed: broken, `flow-burn`', () => {
  expect(ruled(withRule(BURN))).toEqual(holds(1));
  expect(ruled(withRule(BURN, noLock))).toEqual(broken(1, ['flow-burn']));
});

test('state: the voucher `never` changes once burned: holds; with `restore` put after the burn: broken, `flow-restore`', () => {
  expect(ruled(withRule(FINAL))).toEqual(holds(1));
  const restoreAfter = (m: Model) => {
    unroute(st(m, 'flow-burn'));
    st(m, 'flow-restore').when = { 'data-payment': { status: 'approved' } };
  };
  expect(ruled(withRule(FINAL, restoreAfter))).toEqual(broken(1, ['flow-restore']));
});

test('state: `never`, `after` the card expired and the payment approved: nothing, rule-looks-at-nothing, no journey meets `after`', () => {
  expect(ruled(withRule(R('state', { change: { 'data-voucher': 'status' }, after: { 'data-card': { status: 'expired' }, 'data-payment': { status: 'approved' } }, never: true })))).toEqual(NOTHING);
});

test('state: `change` of a fact that no flow sets, `after` the payment `approved`, `never: true`: holds, a journey meets `after`, though none can change the fact', () => {
  const receipt = (m: Model) => (m['data-receipt'] = { name: 'Receipt', states: { status: ['printed', 'lost'] } });
  expect(ruled(withRule(R('state', { change: { 'data-receipt': 'status' }, after: { 'data-payment': { status: 'approved' } }, never: true }), receipt))).toEqual(holds(1));
  // The scenario that cannot change the fact walks the same configurations as it does with no such rule.
  const m = withRule(R('state', { change: { 'data-receipt': 'status' }, after: { 'data-payment': { status: 'approved' } }, never: true }), receipt);
  const records = new Map(read(m).records.map((record) => [record.id, record.fields]));
  expect(walk(records, 'scenario-pay', ['rule-a']).configurations).toBe(walk(records, 'scenario-pay', []).configurations);
});

test('state: the payment changes only in the engine: holds; with a flow at the gateway that sets it, in no scenario: broken, that flow', () => {
  expect(ruled(withRule(ENGINE))).toEqual(holds(1));
  const claim = (m: Model) => (m['flow-claim'] = { name: 'Claim the payment', at: 'app-gateway', outcomes: { ok: { name: 'Called approved', set: { 'data-payment': { status: 'approved' } } } } });
  expect(ruled(withRule(ENGINE, claim))).toEqual(broken(1, ['flow-claim']));
});

test('state: the payment changes only in the engine, with a flow of the payment service that sets it, in no scenario: broken, that flow, a change from outside; with `outside: [app-engine, system-payment]`: holds', () => {
  expect(ruled(withRule(ENGINE, charge))).toEqual(broken(1, ['flow-charge']));
  expect(ruled(withRule({ ...ENGINE, outside: ['app-engine', 'system-payment'] }, charge))).toEqual(holds(1));
});

test('state: the card `never` changes at the shopper: holds; with a flow of the shopper that sets it, in no scenario: broken, that flow', () => {
  const rule = R('state', { change: { 'data-card': 'status' }, at: 'person-shopper', never: true });
  expect(ruled(withRule(rule))).toEqual(holds(1));
  const show = (m: Model) => (m['flow-show'] = { name: 'Show the card', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card'] }, outcomes: { ok: { name: 'Shown', set: { 'data-card': { status: 'active' } } }, never: { name: 'Not shown' } } });
  expect(ruled(withRule(rule, show))).toEqual(broken(1, ['flow-show']));
});

test('state: in a first step where the shopper shows the card and it turns active, the card turns active `at` the shopper only from `unset`: holds (looked at 1); `outside` the shopper, `never`: broken, that flow; `at` the gateway, the far part: nothing', () => {
  const first = (m: Model) => {
    m['flow-show'] = { name: 'Show the card', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'Shown', set: { 'data-card': { status: 'active' } } }, never: { name: 'Not shown' } } };
    m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
    steps(m).unshift({ flow: 'flow-show', on: { never: 'stopped' } });
  };
  const at = (where: Record<string, unknown>, demand: Record<string, unknown>) => R('state', { change: { 'data-card': 'status' }, to: 'active', ...where, ...demand });
  expect(ruled(withRule(at({ at: 'person-shopper' }, { must: { 'data-card': { status: 'unset' } } }), first))).toEqual(holds(1));
  expect(ruled(withRule(at({ outside: 'person-shopper' }, { never: true }), first))).toEqual(broken(1, ['flow-verify']));
  expect(ruled(withRule(at({ at: 'app-gateway' }, { must: { 'data-card': { status: 'expired' } } }), (m) => {
    first(m);
    m['flow-verify']['outcomes'] = { ok: { name: 'Card is active' }, expired: { name: 'Card is expired', set: { 'data-card': { status: 'expired' } } } };
  }))).toEqual(NOTHING);
});

test('a model with no flow of someone outside is judged as it was: rules of place and of state at the payment service, at a connection, outside the engine and in the shop', () => {
  const m = withRule(R('place', { data: 'data-card', at: 'system-payment', never: true }), (m) => {
    m['rule-b'] = R('state', { change: { 'data-payment': 'status' }, outside: 'app-engine', never: true });
    m['rule-c'] = BURN;
    m['rule-d'] = R('place', { data: 'data-voucher', outside: 'resource-vouchers', never: true });
    m['rule-e'] = R('state', { change: { 'data-voucher': 'status' }, at: 'system-payment', never: true });
    m['rule-f'] = R('place', { data: 'data-card', at: 'connection-engine-payment', by: 'send', never: true });
    m['rule-g'] = R('state', { change: { 'data-payment': 'status' }, at: 'system-shop', must: { 'data-card': { status: 'active' } } });
    m['flow-gw'] = { name: 'Set the payment at the gateway', at: 'app-gateway', outcomes: { ok: { name: 'Set', set: { 'data-payment': { status: 'approved' } } } } };
  });
  const model = read(m);
  expect(model.rulings).toEqual({
    'rule-a': { state: 'broken', looked: 1, breaks: ['connection-engine-payment', 'flow-pay'], debt: [] },
    'rule-b': { state: 'broken', looked: 1, breaks: ['flow-gw'], debt: [] },
    'rule-c': { state: 'holds', looked: 1, breaks: [], debt: [] },
    'rule-d': { state: 'holds', looked: 1, breaks: [], debt: [] },
    'rule-e': { state: 'holds', looked: 1, breaks: [], debt: [] },
    'rule-f': { state: 'broken', looked: 1, breaks: ['flow-pay'], debt: [] },
    'rule-g': { state: 'holds', looked: 2, breaks: [], debt: [] },
  });
  // What `spec/04-held.md` tells of the model is no part of its judging.
  expect(model.problems.filter((problem) => !HELD_RULES.has(problem.rule)).map((problem) => `${problem.severity} ${problem.rule} ${problem.record}`)).toEqual([
    'error rules/rule-a connection-engine-payment',
    'warning flow-unused flow-gw',
    'error rules/rule-b flow-gw',
    'error rules/rule-a flow-pay',
    'error rules/rule-f flow-pay',
  ]);
  expect(model.walks?.['scenario-pay']).toMatchObject({ endings: { stopped: 4, paid: 1 }, broken: ['rule-a', 'rule-f'] });
});

test('state: locked, `at` the voucher table, only from `unset`: holds (looked at 1); `at: store-db` or `at: system-shop`: holds (looked at 1), the table is in the store, the engine in the system', () => {
  for (const at of ['resource-vouchers', 'store-db', 'system-shop']) expect(ruled(withRule(LOCKED(at))), at).toEqual(holds(1));
});

test('state: the voucher changes only in its table: holds; where `duplicate` of `lock` sets it `released`: broken, `flow-lock`, a result that is not `ok` stores nothing; with `to: locked`: holds', () => {
  const table = (to?: string) => R('state', { change: { 'data-voucher': 'status' }, ...(to !== undefined ? { to } : {}), outside: 'resource-vouchers', never: true });
  expect(ruled(withRule(table()))).toEqual(holds(1));
  const refused = (m: Model) => {
    ((m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>)['duplicate'] as Record<string, unknown>)['set'] = { 'data-voucher': { status: 'released' } };
  };
  expect(ruled(withRule(table(), refused))).toEqual(broken(1, ['flow-lock']));
  expect(ruled(withRule(table('locked'), refused))).toEqual(holds(1));
  // The same change does happen at the engine, where the flow acts.
  expect(ruled(withRule(R('state', { change: { 'data-voucher': 'status' }, outside: 'app-engine', never: true }), refused))).toEqual(holds(1));
});

test('state: `never`, `outside: [store-db, app-gateway]`: holds, a list may mix kinds', () => {
  expect(ruled(withRule(R('state', { change: { 'data-voucher': 'status' }, outside: ['store-db', 'app-gateway'], never: true })))).toEqual(holds(1));
});

test('state: a flow at a component in the gateway and the engine sets the voucher, on a step with `in` the gateway: `never` at the engine: holds; at the gateway: broken, that flow; outside that component: holds', () => {
  const shared = (m: Model) => {
    m['data-voucher']['states'] = { status: ['locked', 'burned', 'released'], check: ['seen', 'missed'] };
    m['component-checks'] = { name: 'Checks', in: ['app-gateway', 'app-engine'] };
    m['flow-look'] = { name: 'Look at the voucher', at: 'component-checks', outcomes: { ok: { name: 'Seen', set: { 'data-voucher': { check: 'seen' } } } } };
    steps(m).splice(1, 0, { flow: 'flow-look', in: 'app-gateway' });
  };
  const rule = (where: Record<string, unknown>) => R('state', { change: { 'data-voucher': 'check' }, ...where, never: true });
  expect(ruled(withRule(rule({ at: 'app-engine' }), shared))).toEqual(holds(1));
  expect(ruled(withRule(rule({ at: 'app-gateway' }), shared))).toEqual(broken(1, ['flow-look']));
  expect(ruled(withRule(rule({ outside: 'component-checks' }), shared))).toEqual(holds(1));
});

// The two rows below are on the records of the recipe `two-tables-changed-together.md`, whose two scenarios each run the flow once.
test('state: one flow `update`s the account table and `create`s a notice in the outbox table, and sets both: the notice `never` changes at the account table: holds; outside it: broken, that flow', () => {
  const { records } = recipe('two-tables-changed-together.md');
  const rule = (where: Record<string, unknown>) => ({ ...records, 'rule-a': R('state', { change: { 'data-notice': 'status' }, ...where, never: true }) });
  expect(ruled(rule({ at: 'resource-accounts' }))).toEqual(holds(1));
  expect(ruled(rule({ outside: 'resource-accounts' }))).toEqual(broken(2, ['flow-change-account']));
});

test('state: the same flow, naming only the account as what passes; the notice `never` changes outside the outbox table: broken, that flow, it sets the notice and writes it nowhere', () => {
  const { records } = recipe('two-tables-changed-together.md');
  const m: Model = { ...records, 'rule-a': R('state', { change: { 'data-notice': 'status' }, outside: 'resource-outbox', never: true }) };
  m['flow-change-account']['create'] = { 'connection-api-outbox': [] };
  expect(ruled(m)).toEqual(broken(2, ['flow-change-account']));
});

test('state: the card changes to `expired` at the engine only while active: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(R('state', { change: { 'data-card': 'status' }, to: 'expired', at: 'app-engine', must: { 'data-card': { status: 'active' } } })))).toEqual(NOTHING);
});

test('state: two paths that set the fact alike and bring their Data to one place only as the last step is entered, in a scenario with no retry: looked at 2, once on each path', () => {
  // `one` uses the Data `d`, so it is at the app on that path; `onebis` does not, and the last step brings it there. The walk with no retry notes each path.
  const m: Files = {
    'system-s': { name: 'S' },
    'feature-f': { name: 'F' },
    'app-a': { name: 'A', in: 'system-s', kind: 'service' },
    'data-d': { name: 'D', states: { status: ['seen', 'gone'] } },
    'data-f': { name: 'F', states: { status: ['first', 'second', 'mid', 'last'] } },
    'flow-zero': { name: 'Zero', at: 'app-a', outcomes: { ok: { name: 'First', set: { 'data-f': { status: 'first' } } }, alt: { name: 'Second', set: { 'data-f': { status: 'second' } } } } },
    'flow-one': { name: 'One', at: 'app-a', outcomes: { ok: { name: 'Mid', when: { 'data-d': { status: 'unset' } }, set: { 'data-f': { status: 'mid' } } } } },
    'flow-onebis': { name: 'One bis', at: 'app-a', outcomes: { ok: { name: 'Mid', set: { 'data-f': { status: 'mid' } } } } },
    'flow-two': { name: 'Two', at: 'app-a', outcomes: { ok: { name: 'Last', when: { 'data-d': { status: 'unset' } }, set: { 'data-f': { status: 'last' } } } } },
    'rule-w': { kind: 'state', name: 'F goes last only from mid', change: { 'data-f': 'status' }, to: 'last', must: { 'data-f': { status: 'mid' } } },
    'scenario-x': {
      name: 'X',
      feature: 'feature-f',
      steps: [{ flow: 'flow-zero', on: { alt: 'next' } }, { flow: 'flow-one', when: { 'data-f': { status: 'first' } } }, { flow: 'flow-onebis', when: { 'data-f': { status: 'second' } } }, { flow: 'flow-two', on: { ok: 'done' } }],
      ends: { done: { name: 'Done.' } },
    },
  };
  expect(read(m).rulings?.['rule-w']).toEqual({ state: 'holds', looked: 2, breaks: [], debt: [] });
});

test('state: a move made at a step both entered afresh and entered again by a retry, with the same facts, is looked at once, whichever entry the walk takes first', () => {
  // `zero` holds the fact on `wait` and tries again; once its tries are used up, `one` is entered afresh with it held. On `free`, `one` stalls, holds it, and is entered again with it held.
  // The order of `zero`'s outcomes decides which of those two entries of `one` the walk comes to first.
  const model = (waitFirst: boolean): Files => {
    const go = { name: 'Go on', set: { 'data-f': { status: 'free' } } };
    const wait = { name: 'Wait', set: { 'data-f': { status: 'held' } } };
    return {
      'system-s': { name: 'S' },
      'feature-f': { name: 'F' },
      'app-a': { name: 'A', in: 'system-s', kind: 'service' },
      'data-f': { name: 'F', states: { status: ['held', 'free', 'gone'] } },
      'flow-zero': { name: 'Zero', at: 'app-a', outcomes: waitFirst ? { wait, ok: go } : { ok: go, wait } },
      'flow-one': { name: 'One', at: 'app-a', outcomes: { ok: { name: 'Done', set: { 'data-f': { status: 'gone' } } }, stall: { name: 'Stall', set: { 'data-f': { status: 'held' } } } } },
      'rule-w': { kind: 'state', name: 'F is gone only from held or free', change: { 'data-f': 'status' }, to: 'gone', must: { 'data-f': { status: ['held', 'free'] } } },
      'scenario-x': { name: 'X', feature: 'feature-f', steps: [{ flow: 'flow-zero', on: { wait: 'retry', exhausted: 'next' } }, { flow: 'flow-one', on: { ok: 'done', stall: 'retry', exhausted: 'done' } }], ends: { done: { name: 'Done.' } } },
    };
  };
  // Once from `free`, once from `held`.
  for (const waitFirst of [false, true]) expect(read(model(waitFirst)).rulings?.['rule-w'], `wait first: ${waitFirst}`).toEqual({ state: 'holds', looked: 2, breaks: [], debt: [] });
});

// ---- rule-end.md

const NO_LOCK = R('end', { must: { 'data-voucher': { status: ['unset', 'burned', 'released'] } } });
const PAID = R('end', { after: { 'data-payment': { status: 'approved' } }, must: { 'data-voucher': { status: 'burned' } } });

test('end: no journey ends with the voucher locked: holds (looked at 5); with `declined` routed to `stopped`, past `restore`: broken, `scenario-pay` at `stopped`', () => {
  expect(ruled(withRule(NO_LOCK))).toEqual(holds(5));
  const m = withRule(NO_LOCK, (m) => ((st(m, 'flow-pay').on as Record<string, string>)['declined'] = 'stopped'));
  expect(ruled(m)).toEqual(broken(5, ['scenario-pay at stopped']));
  expect(read(m).problems.find((problem) => problem.rule === 'rules/rule-a')).toMatchObject({ file: 'scenarios/scenario-pay.yaml', field: 'ends', second: { record: 'rule-a' } });
});

test('end: `debt: scenario-pay`, where nothing breaks: holds, rule-debt-paid', () => {
  expect(ruled(withRule({ ...NO_LOCK, debt: 'scenario-pay' }))).toEqual(holds(5, [], ['WARN: rule-debt-paid']));
});

test('end: `after` the payment is approved, the voucher `must` be burned: holds (looked at 1); with `burn` removed and `ok` of `pay` routed to `paid`: broken, `scenario-pay` at `paid`, and the scenario raises run-ending', () => {
  expect(ruled(withRule(PAID))).toEqual(holds(1));
  const m = withRule(PAID, (m) => {
    steps(m).splice(4, 1);
    (st(m, 'flow-pay').on as Record<string, string>)['ok'] = 'paid';
  });
  expect(ruled(m)).toEqual(broken(1, ['scenario-pay at paid']));
  expect(walkVerdict(m)).toContain('ERROR: run-ending');
});

test('end: `after` a state no journey reaches: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(R('end', { after: { 'data-card': { status: 'expired' }, 'data-payment': { status: 'approved' } }, must: { 'data-voucher': { status: 'burned' } } })))).toEqual(NOTHING);
});

test('end: the first rule, where one journey ends at `review`: holds (looked at 4), that journey is not judged', () => {
  const m = withRule(NO_LOCK, (m) => {
    unroute(st(m, 'flow-pay'), 'declined');
    steps(m).pop();
  });
  expect(ruled(m)).toEqual(holds(4));
});

test('end: a model with no scenario: nothing, rule-looks-at-nothing', () => {
  expect(ruled(withRule(NO_LOCK, (m) => delete m['scenario-pay']))).toEqual(NOTHING);
});

test('the golden model and every rule it can hold beside one another: each judged by itself, as alone', () => {
  const m: Model = goldenModel();
  const alone: Record<string, unknown> = {};
  const rules = { 'rule-burn': BURN, 'rule-once': ONCE, 'rule-table': TABLE, 'rule-final': FINAL, 'rule-engine': ENGINE, 'rule-no-lock': NO_LOCK, 'rule-paid': PAID, 'rule-gate': GATE, 'rule-only-engine': ONLY_ENGINE };
  for (const [id, rule] of Object.entries(rules)) {
    m[id] = rule;
    alone[id] = ruled({ ...goldenModel(), [id]: rule }, id);
  }
  for (const id of Object.keys(rules)) expect(ruled(m, id), id).toEqual(alone[id]);
});

// ---- rule-end.md, on the scenarios of spec/03-enter.md that enter one: an ending of a scenario entered is no end

/** No journey ends with the hold held; and `refund` of the entering model, with `stuck` routed as given and the hold freed after `roll-back`. */
const NO_HOLD = R('end', { must: { 'data-hold': { status: ['unset', 'freed'] } } });
const freedAfter = (stuck: string): Model => {
  const m = enteringModel();
  m['rule-a'] = NO_HOLD;
  m['flow-free'] = { name: 'Free the hold', at: 'app-shop', outcomes: { ok: { name: 'The hold is freed', set: { 'data-hold': { status: 'freed' } } } } };
  m['scenario-refund']['steps'] = ['flow-hold', { scenario: 'scenario-roll-back', on: { undone: 'next', stuck } }, 'flow-free', { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  if (stuck === 'next') delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
  return m;
};

test('end: `roll-back` ends at `stuck` with the hold held, and `refund` routes `stuck` to `next` and frees the hold after: holds, no rule of end is judged at `stuck`', () => {
  const m = freedAfter('next');
  expect(walkVerdict(m)).toEqual(['PASS']);
  expect(ruled(m)).toEqual(holds(2));
});

test('end: the same, where `refund` routes `stuck` to its ending `refund-stuck`: broken once, `scenario-refund` at `refund-stuck`', () => {
  const m = freedAfter('refund-stuck');
  expect(ruled(m)).toEqual(broken(2, ['scenario-refund at refund-stuck']));
  expect(read(m).problems.filter((problem) => problem.rule === 'rules/rule-a').map((problem) => `${problem.file} ${problem.field}`)).toEqual(['scenarios/scenario-refund.yaml ends']);
});

// ---- Group boundaries: static picks cover all placements, a step uses one host.
test('a kernel boundary and an egress proxy make different promises', () => {
  const way = (through: unknown) => R('way', { from: { kind: 'components', within: 'app-core' }, to: 'system-provider', through });
  const call = (from: string) => ({ 'connection-direct': { from, to: 'system-provider' } });
  const other = {
    'app-other': { name: 'Other', kind: 'service', in: 'system-shop' },
    'group-other': { name: 'Trusted Kernel', in: 'app-other' },
    'component-other': { name: 'Other gate', in: 'group-other' },
    'connection-direct': { from: 'component-service', via: 'component-other', to: 'system-provider' },
  };
  const cases: [Files, string[], string][] = [
    [{}, [], 'holds'],
    [call('component-service'), ['component-service -> system-provider'], 'broken'],
    [call('component-decide'), [], 'broken'],
    [{ ...call('component-new'), 'component-new': { name: 'New', in: 'app-core' } }, ['component-new -> system-provider'], 'broken'],
    [other, ['component-service -> system-provider'], 'broken'],
  ];
  for (const [extra, breaks, proxy] of cases) {
    const gate = (pick: unknown) => ruled({ ...CORE, ...extra, 'rule-a': way(pick) });
    const kernel = gate('group-kernel');
    expect(kernel).toMatchObject({ state: breaks.length ? 'broken' : 'holds', breaks });
    expect(kernel).toEqual(gate({ within: 'group-kernel' }));
    expect(kernel).toEqual(gate(['component-decide', 'component-egress']));
    expect(gate('component-egress').state).toBe(proxy);
  }
  const { 'connection-gate': omitted, ...gap } = CORE;
  expect(ruled({ ...gap, 'rule-a': R('way', { from: 'component-service', to: 'system-provider', never: true }) })).toEqual(holds(1));
  expect(ruled({ ...CORE, 'rule-a': R('way', { from: 'group-kernel', through: 'group-kernel', to: 'system-provider' }) })).toEqual(NOTHING);
});

test('each path must meet both groups, possibly through the same shared component', () => {
  const p = 'component-person-signer';
  const c = 'component-corpo-signer';
  const gate = (through: string) => R('way', { from: 'component-auth', to: 'system-provider', through });
  const cases: [string[][], string, string][] = [
    [[[]], 'broken', 'broken'],
    [[[p]], 'holds', 'broken'],
    [[[c]], 'broken', 'holds'],
    [[[p, c]], 'holds', 'holds'],
    [[[c, p]], 'holds', 'holds'],
    [[['component-kms']], 'holds', 'holds'],
    [[[p], [c]], 'broken', 'broken'],
  ];
  for (const [routes, person, corporate] of cases) {
    const m: Files = { ...SIGNING, 'system-provider': { name: 'Provider', external: true }, 'rule-p': gate('group-person-crypto'), 'rule-c': gate('group-corporate-crypto') };
    routes.forEach((via, i) => { m[`connection-path-${i}`] = { from: 'component-auth', to: 'system-provider', ...(via.length ? { via } : {}) }; });
    const r = read(m).rulings!;
    for (const [id, state] of [['rule-p', person], ['rule-c', corporate]])
      expect(r[id]).toMatchObject({ state, looked: 1, breaks: state === 'broken' ? ['component-auth -> system-provider'] : [] });
  }
});

test('shared KMS reads and changes state in its active app group and the system group above it', () => {
  for (const host of ['app-gateway', 'app-engine']) {
    const m = goldenModel();
    m['group-signing'] = { name: 'Signing', in: 'system-shop' };
    m['app-gateway'].in = m['app-engine'].in = 'group-signing';
    m['group-person'] = { name: 'Crypto', in: 'app-gateway' };
    m['group-corporate'] = { name: 'Crypto', in: 'app-engine' };
    m['component-kms'] = { name: 'Keys', in: ['group-person', 'group-corporate'] };
    m['data-key'] = { name: 'Key', states: { status: ['seen', 'missing'] } };
    m['connection-key'] = { from: 'component-kms', to: 'store-db', access: 'read', data: 'data-key' };
    m['flow-look'] = { name: 'Look up key', at: 'component-kms', read: { 'connection-key': ['data-key'] }, outcomes: { ok: { name: 'Found', set: { 'data-key': { status: 'seen' } } } } };
    steps(m).splice(1, 0, { flow: 'flow-look', in: host });
    const places = { 'group-person': host === 'app-gateway', 'group-corporate': host === 'app-engine', 'group-signing': true };
    const expected = new Map<string, boolean>();
    for (const [group, inside] of Object.entries(places)) {
      for (const key of ['at', 'outside']) {
        for (const kind of ['place', 'state']) {
          const id = `rule-${kind}-${key}-${group}`;
          const watches = kind === 'state' ? { change: { 'data-key': 'status' } } : { by: 'read', data: 'data-key' };
          m[id] = R(kind, { ...watches, [key]: group, never: true });
          expected.set(id, key === 'at' ? inside : !inside);
        }
      }
    }
    const model = read(m);
    expect(model.problems.filter((p) => p.severity === 'error' && !p.rule.startsWith('rules/'))).toEqual([]);
    expect(model.walks?.['scenario-pay']?.journeys.length).toBeGreaterThan(0);
    for (const [id, breaks] of expected)
      expect(model.rulings?.[id], id).toMatchObject({ state: breaks ? 'broken' : 'holds', breaks: breaks ? ['flow-look'] : [] });
  }
});

test('a group of stores is a part for arrivals, and a store or resource names where a write happens', () => {
  const m = goldenModel();
  m['group-storage'] = { name: 'Storage', in: 'system-shop' };
  m['store-db'].in = 'group-storage';
  const check = (at: string, demand: object) => ruled({ ...m, 'rule-a': R('place', { at, by: 'update', data: 'data-voucher', ...demand }) });
  expect(check('group-storage', { never: true })).toEqual(holds(1));
  expect(check('store-db', { never: true }).breaks).toEqual(['flow-burn', 'flow-lock', 'flow-restore']);
  const must = { must: { 'data-voucher': { status: 'burned' } } };
  expect(check('group-storage', must)).toEqual({ ...NOTHING, unseenTargets: ['group-storage'] });
  expect(check('store-db', must).breaks).toEqual(['flow-lock', 'flow-restore']);
  const state = (at: string) => ruled({ ...m, 'rule-a': R('state', { at, change: { 'data-voucher': 'status' }, to: 'locked', never: true }) });
  expect(state('group-storage')).toEqual(holds(1));
  expect(state('store-db').breaks).toEqual(['flow-lock']);
  const link = { from: 'app-core', to: 'store-db', access: 'read', data: 'data-key' };
  const at = (place: string | string[]) => read({ ...CORE, 'group-storage': m['group-storage'], 'store-db': m['store-db'], 'data-key': { name: 'Key' }, 'connection-read': link, 'rule-a': R('place', { at: place, data: 'data-key', never: true }) });
  expect(at('group-storage').rulings?.['rule-a']?.breaks).toEqual(['connection-read']);
  expect(at(['group-storage', 'app-core']).rulings?.['rule-a']?.state).toBe('broken');
  expect(at(['group-storage', 'store-db']).problems.map((p) => p.rule)).toContain('rule-shape');
});

test('empty scopes, invalid selectors and missing groups have distinct verdicts', () => {
  const m = { ...CORE, 'group-empty': { name: 'Empty', in: 'app-core' } };
  const way = (through: unknown) => R('way', { from: 'component-service', to: 'system-provider', through });
  const shape = (each: unknown) => R('shape', { each, must: { connection: 'any' } });
  const result = (rule: Record<string, unknown>) => ruled({ ...m, 'rule-a': rule });
  expect(result(shape({ within: 'group-empty' }))).toEqual(NOTHING);
  expect(result(shape({ within: 'group-kernel' }))).toEqual(holds(2));
  expect(result(shape({ kind: 'components' }))).toEqual(holds(3));
  expect(result(way('group-empty')).breaks).toEqual(['component-service -> system-provider']);
  expect(result(way(['group-empty', 'group-kernel']))).toEqual(holds(1));
  expect(result(R('way', { from: 'group-empty', never: true }))).toEqual(NOTHING);
  expect(result(R('place', { at: 'group-empty', never: true }))).toEqual(holds(1));
  for (const select of [{ id: 'group-kernel' }, { kind: 'groups' }, { not: { id: 'group-kernel' } }, { not: { within: 'group-missing' } }]) {
    for (const rule of [shape(select), way(select)]) {
      const bad = read({ ...m, 'rule-a': rule });
      expect(bad.rulings?.['rule-a']?.state).toBe('not-judged');
      expect(bad.problems.filter((p) => p.record === 'rule-a').map((p) => p.rule)).toEqual([select.not?.within ? 'rule-ref' : 'rule-shape']);
    }
  }
});

test('moving an app group moves its members across the app boundary', () => {
  const { 'connection-start': start, 'connection-gate': gate, ...rest } = CORE;
  const check = (host: string, grouped = true) => ruled({
    ...rest,
    'component-egress': { name: 'Egress', in: grouped ? 'group-kernel' : 'app-core' },
    'app-other': { name: 'Other', kind: 'service', in: 'system-shop' },
    'group-kernel': { name: 'Kernel', in: host },
    'rule-a': R('way', { from: 'app-core', to: 'system-provider', never: true }),
  });
  expect(check('app-core')).toEqual(check('app-core', false));
  expect(check('app-core').breaks).toEqual(['app-core -> system-provider', 'component-egress -> system-provider']);
  expect(check('app-other').state).toBe('holds');
});

test('a group extends a duty to new members, while a list of approved entries stays closed', () => {
  const approved = ['oauth', 'public', 'orders', 'profile', 'teams', 'search', 'events'].map((name) => `component-${name}`);
  const files: Files = {
    'system-shop': { name: 'Shop' },
    'app-edge': { name: 'Edge', kind: 'service', in: 'system-shop' },
    'app-backend': { name: 'Backend', kind: 'service', in: 'system-shop' },
    'group-entries': { name: 'Entries', in: 'app-backend' },
    'component-auth': { name: 'Authentication', in: 'app-backend' },
    'store-db': { name: 'Sessions', kind: 'database', in: 'group-entries' },
    'rule-duty': R('shape', { each: { kind: 'components', within: 'group-entries', not: { id: approved.slice(0, 2) } }, must: { connection: { to: { id: 'component-auth' } } } }),
    'rule-approved': R('shape', { never: { kind: 'connections', from: { id: 'app-edge' }, to: { within: 'app-backend', not: { id: approved } } } }),
  };
  const entry = (id: string) => {
    files[id] = { name: id, in: 'group-entries' };
    files[`connection-edge-${id}`] = { from: 'app-edge', to: id };
  };
  const protect = (id: string) => { files[`connection-auth-${id}`] = { from: id, to: 'component-auth' }; };
  approved.forEach(entry);
  approved.slice(2).forEach(protect);
  expect(ruled(files, 'rule-duty')).toEqual(holds(5));
  expect(ruled(files, 'rule-approved').state).toBe('holds');
  entry('component-new');
  expect(ruled(files, 'rule-duty').breaks).toEqual(['component-new']);
  protect('component-new');
  expect(ruled(files, 'rule-duty')).toEqual(holds(6));
  expect(ruled(files, 'rule-approved').breaks).toEqual(['connection-edge-component-new']);
});

test('static state prohibitions exempt only outcome assignments pinned in every alternative', () => {
  const paid = { 'data-payment': { status: 'approved' } };
  const rule = R('state', { change: { 'data-payment': 'status' }, to: 'approved', never: true });
  const result = (when?: unknown) => ruled(withRule(rule, m => {
    m['flow-pay'].outcomes = { ok: { name: 'Paid', when, set: paid }, declined: { name: 'Declined' } };
  }));
  expect(result(paid).state).toBe('holds');
  expect(result([paid, { ...paid, 'data-card': { status: 'active' } }]).state).toBe('holds');
  for (const guard of [undefined, [paid, { 'data-card': { status: 'active' } }], { 'data-payment': { status: ['approved', 'declined'] } }])
    expect(result(guard).breaks).toEqual(['flow-pay']);
});

test('place coverage retains the overall verdict while naming unmatched targets', () => {
  const rule = R('place', { at: ['connection-engine-payment', 'connection-gateway-engine'], data: 'data-voucher', must: { 'data-card': { status: 'active' } } });
  expect(ruled(withRule(rule))).toMatchObject({ state: 'holds', unseenTargets: ['connection-engine-payment'] });
  expect(ruled(withRule({ ...rule, data: 'data-card' }))).not.toHaveProperty('unseenTargets');
});

test('a static through gate reports the shared component memberships it uses', () => {
  const way = (parents: string[]) => ruled({
    'system-shop': { name: 'Shop' },
    'system-bank': { name: 'Bank', external: true },
    'app-api': { name: 'API', kind: 'service', in: 'system-shop' },
    'app-worker': { name: 'Worker', kind: 'worker', in: 'system-shop' },
    'component-billing': { name: 'Billing', in: parents },
    'connection-bank': { from: 'component-billing', to: 'system-bank' },
    'rule-a': R('way', { from: 'app-api', to: 'system-bank', through: 'app-worker' }),
  });
  const both = ['app-api', 'app-worker'];
  expect(way(both)).toMatchObject({ state: 'holds', memberships: { 'component-billing': both } });
  expect(way(['app-api'])).toMatchObject({ state: 'broken' });
});

test('a second root can add observed debt without editing the rule, and unrelated blockers keep the witnessed debt', () => {
  const base = withRule({ ...BURN, debt: 'flow-burn' }, noLock);
  const proposed = read({ ...base, 'change-second': { name: 'Again', prompt: 'Try again', add: { 'scenarios/scenario-again': { ...base['scenario-pay'], name: 'Again' } } } });
  const sites = proposed.laid?.[0]?.rulings['rule-a']?.debtSites;
  expect(sites).toHaveLength(2);
  expect(sites?.filter(s => s.added)).toMatchObject([{ id: 'flow-burn', example: { scenario: 'scenario-again', model: 'after', change: 'change-second' } }]);
  const blocked = read({ ...base, 'scenario-bad': '[' });
  expect(blocked.rulings?.['rule-a']).toMatchObject({ state: 'not-judged', debt: ['flow-burn'], debtSites: [{ example: { scenario: 'scenario-pay' } }] });
});
