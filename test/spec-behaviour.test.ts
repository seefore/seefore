// The golden rows of spec/types/ that are held on the records alone, without the walk: connection,
// data and its state maps, flow and scenario, each a test.
import { expect, test } from 'vitest';
import { goldenModel, told, verdict, verdictBut } from './golden.ts';
import type { Files } from './golden.ts';

const SHOP = { 'system-shop': { name: 'Shop' } };
/** Each model given has the verdict given. */
const each = (expected: string[], ...models: Files[]) => {
  for (const model of models) expect(verdict(model), JSON.stringify(model)).toEqual(expected);
};

// ---- connection.md

const NODES = { ...SHOP, 'app-node': { name: 'Node', in: 'system-shop', kind: 'desktop' }, 'app-relay': { name: 'Relay', in: 'system-shop', kind: 'proxy' }, 'app-lb': { name: 'Balancer', in: 'system-shop', kind: 'proxy' }, 'system-cdn': { name: 'CDN', external: true } };

test('connection: two routes between one pair, and two orders of `via`: PASS', () => {
  each(['PASS'], { ...NODES, 'connection-direct': { from: 'app-node', to: 'app-node', name: 'Sync' }, 'connection-relayed': { from: 'app-node', to: 'app-node', via: 'app-relay', name: 'Sync' } });
  each(['PASS'], { ...NODES, 'connection-a': { from: 'app-node', to: 'app-relay', via: ['system-cdn', 'app-lb'], name: 'Sync' }, 'connection-b': { from: 'app-node', to: 'app-relay', via: ['app-lb', 'system-cdn'], name: 'Sync' } });
});

test('connection: one hop as a word and as a list, and one set of technologies in two orders: connection-dup', () => {
  const model = { ...NODES, 'tech-tls': { name: 'TLS' }, 'tech-bep': { name: 'BEP' } };
  each(['WARN: connection-dup'], { ...model, 'connection-a': { from: 'app-node', to: 'app-node', via: 'app-relay', technology: ['tech-tls', 'tech-bep'] }, 'connection-b': { from: 'app-node', to: 'app-node', via: ['app-relay'], technology: ['tech-bep', 'tech-tls'] } });
});

test('connection: the gateway to the engine with the card, beside one with the voucher or with no data: PASS; beside one with `[data-card]`: connection-dup', () => {
  const golden = goldenModel();
  const twin = (data?: unknown) => ({ ...golden, 'connection-gateway-engine': { from: 'app-gateway', to: 'app-engine', data: 'data-card' }, 'connection-gateway-engine-too': { from: 'app-gateway', to: 'app-engine', ...(data !== undefined ? { data } : {}) } });
  each(['PASS'], twin('data-voucher'), twin());
  each(['WARN: connection-dup'], twin(['data-card']));
});

const KAFKA = { ...SHOP, 'app-api': { name: 'API', in: 'system-shop', kind: 'service' }, 'app-worker': { name: 'Worker', in: 'system-shop', kind: 'worker' }, 'app-shop': { name: 'Shop app', in: 'system-shop', kind: 'browser' }, 'store-kafka': { name: 'Kafka', in: 'system-shop', kind: 'broker' }, 'store-clickhouse': { name: 'ClickHouse', in: 'system-shop', kind: 'database' }, 'resource-topic-attempts': { name: 'Attempts', in: 'store-kafka', kind: 'topic' }, 'resource-ch-attempts': { name: 'Attempts', in: 'store-clickhouse', kind: 'table' }, 'tech-http': { name: 'HTTP' } };

test('connection: a store that reads a topic: PASS', () => {
  each(['PASS'], { ...KAFKA, 'connection-ch-consumes': { from: 'store-clickhouse', to: 'resource-topic-attempts', access: 'read' } });
});

test('connection: from a resource, or to a technology: connection-ends; via a store: connection-via; via its own end: connection-via-end; `access` to an app: connection-access', () => {
  each(['ERROR: connection-ends'], { ...KAFKA, 'connection-passive-actor': { from: 'resource-topic-attempts', to: 'resource-ch-attempts' } }, { ...KAFKA, 'connection-tech-target': { from: 'app-api', to: 'tech-http' } });
  each(['ERROR: connection-via'], { ...KAFKA, 'connection-via-store': { from: 'app-api', to: 'app-worker', via: 'store-kafka' } });
  each(['WARN: connection-via-end'], { ...KAFKA, 'connection-via-self': { from: 'app-shop', to: 'app-api', via: 'app-api' } });
  each(['ERROR: connection-access'], { ...KAFKA, 'connection-bad-access': { from: 'app-api', to: 'app-worker', access: 'write' } });
});

test('connection: the engine to the voucher table, read-write, with the voucher: PASS; `data` with a flow, or with no record: connection-data', () => {
  each(['PASS'], goldenModel());
  const golden = goldenModel();
  each(['ERROR: connection-data'], { ...golden, 'connection-engine-vouchers': { ...golden['connection-engine-vouchers'], data: ['data-voucher', 'flow-lock'] } }, { ...golden, 'connection-engine-vouchers': { ...golden['connection-engine-vouchers'], data: 'data-no-such' } });
});

// ---- data.md

const DATA = (states: unknown) => ({ 'data-voucher': { name: 'Discount voucher', states } });

test('data: a group of four states, two groups, one tag in two groups, and a Data with no states: PASS', () => {
  each(['PASS'], DATA({ status: ['presented', 'authorized', 'rejected', 'burned'] }));
  each(['PASS'], { 'data-document': { name: 'Document', states: { auth: ['unknown', 'unauthorized', 'authorized'], signature: ['unsigned', 'signed'] } } });
  each(['PASS'], { 'data-document': { name: 'Document', states: { auth: ['unknown', 'authorized'], signature: ['unknown', 'signed'] } } });
  each(['PASS'], { 'data-receipt': { name: 'Receipt' } });
});

test('data: `data/voucher.yaml`: data-id; no name: data-name', () => {
  each(['ERROR: data-id'], { 'data/voucher.yaml': { name: 'Voucher' } });
  each(['ERROR: data-name'], { 'data-order': { states: { status: ['unconfirmed', 'saved'] } } });
});

test('data: a flat list, an empty map, one tag, a tag twice, a group or a tag that is no tag, a reserved word: data-states', () => {
  each(
    ['ERROR: data-states'],
    DATA(['presented', 'authorized']),
    DATA({}),
    DATA({ signature: ['signed'] }),
    DATA({ status: ['saved', 'saved'] }),
    DATA({ 'Signed By': ['unsigned', 'signed'] }),
    DATA({ status: [true, false] }),
    DATA({ status: ['saved', 'Not Sure'] }),
    DATA({ step: ['1st', '2nd'] }),
    DATA({ status: ['saved', 'a'.repeat(41)] }),
    DATA({ enabled: ['off', 'on'] }),
    DATA({ verified: ['no', 'yes'] }),
    DATA({ status: ['unset', 'saved'] }),
  );
});

test('data: a group written twice: yaml-strict; `stored_in` or `fields`: unknown-key', () => {
  each(['ERROR: yaml-strict'], { 'data/data-voucher.yaml': 'name: Voucher\nstates: {status: [saved, held], status: [none, spent]}\n' });
  each(['ERROR: unknown-key'], { 'data-order': { name: 'Order', stored_in: 'resource-orders' } }, { 'data-order': { name: 'Order', fields: [{ name: 'status' }] } });
});

/** A state map in a field that takes a list of tags, the `when` of a step; and in one that sets a state, the `set` of an outcome. */
const MAPPED = (map: unknown, exact: boolean) => {
  const golden = goldenModel();
  golden['data-document'] = { name: 'Document', states: { auth: ['unknown', 'authorized'], signature: ['unsigned', 'signed'] } };
  golden['data-receipt'] = { name: 'Receipt' };
  if (exact) golden['flow-burn'] = { ...golden['flow-burn'], outcomes: { ok: { name: 'Burned', set: map } } };
  else golden['scenario-pay'] = { ...golden['scenario-pay'], init: map };
  return golden;
};

test('data: state maps of one fact, of two facts of one Data, of a list of tags and of `unset`: PASS; a list or `unset` where the map sets a state: state-ref', () => {
  each(['PASS'], MAPPED({ 'data-voucher': { status: 'burned' } }, true), MAPPED({ 'data-document': { auth: 'authorized', signature: 'signed' } }, true));
  each(['PASS'], MAPPED({ 'data-voucher': { status: ['locked', 'burned'] } }, false), MAPPED({ 'data-voucher': { status: 'unset' } }, false));
  each(['ERROR: state-ref'], MAPPED({ 'data-voucher': { status: ['locked', 'burned'] } }, true), MAPPED({ 'data-voucher': { status: 'unset' } }, true));
});

test('data: no group, no full id, a Data with no states, no such group, no such tag, an empty list, an empty map: state-ref', () => {
  for (const map of [{ 'data-voucher': 'burned' }, { voucher: { status: 'burned' } }, { 'data-receipt': { status: 'kept' } }, { 'data-voucher': { use: 'burned' } }, { 'data-voucher': { status: 'expired' } }, { 'data-voucher': { status: [] } }, {}, { 'data-voucher': {} }])
    expect(verdictBut(MAPPED(map, false), ['WARN: ending-unused']), JSON.stringify(map)).toEqual(['ERROR: state-ref']);
});

// ---- flow.md

/** The golden model with these flows beside its own; a flow that no scenario names warns, which these rows leave out. */
const FLOWS = (flows: Files) => ({ ...goldenModel(), ...flows });
const flowVerdict = (flows: Files) => verdictBut(FLOWS(flows), ['WARN: flow-unused']);
const flowsEach = (expected: string[], ...models: Files[]) => {
  for (const model of models) expect(flowVerdict(model), JSON.stringify(model)).toEqual(expected);
};

test('flow: one that only decides, one that locks the voucher, one that passes all the connection lists: PASS', () => {
  flowsEach(
    ['PASS'],
    { 'flow-classify-card': { name: 'Classify the card', at: 'app-gateway', outcomes: { 'ok-corporate': { name: 'Corporate' }, 'ok-personal': { name: 'Personal' } } } },
    { 'flow-lock-voucher': { name: 'Lock the voucher', at: 'app-engine', update: 'connection-engine-vouchers', data: 'data-voucher' } },
    { 'flow-pass-to-engine': { name: 'Pass to the engine', at: 'app-gateway', send: 'connection-gateway-engine' } },
  );
});

test('flow: `at: system-payment`, or `at` a connection: flow-at', () => {
  flowsEach(['ERROR: flow-at'], { 'flow-x': { name: 'X', at: 'system-payment' } }, { 'flow-x': { name: 'X', at: 'connection-gateway-engine' } });
});

/** The golden model with a component in the gateway and the engine, one beside it in the gateway, and their connections. */
const SHARED = {
  'component-codec': { name: 'Codec', in: ['app-gateway', 'app-engine'] },
  'component-auth': { name: 'Auth', in: 'app-gateway' },
  'connection-auth-engine': { from: 'component-auth', to: 'app-engine' },
  'connection-codec-vouchers': { from: 'component-codec', to: 'resource-vouchers', access: 'read-write' },
};

test('flow: at a component in two apps; at a component with a verb on a connection of the component beside it; at the engine on a connection of a shared component: PASS', () => {
  flowsEach(
    ['PASS'],
    { ...SHARED, 'flow-x': { name: 'X', at: 'component-codec' } },
    { ...SHARED, 'component-mailer': { name: 'Mailer', in: 'app-gateway' }, 'flow-x': { name: 'X', at: 'component-mailer', send: 'connection-auth-engine' } },
    { ...SHARED, 'flow-x': { name: 'X', at: 'app-engine', update: 'connection-codec-vouchers' } },
  );
});

/** A second table of the database, and a table of another database, with the engine's connections to them. */
const TABLES = {
  'resource-ledger': { name: 'Ledger', in: 'store-db', kind: 'table' },
  'store-other': { name: 'Other', in: 'system-shop', kind: 'database' },
  'resource-elsewhere': { name: 'Elsewhere', in: 'store-other', kind: 'table' },
  'connection-engine-ledger': { from: 'app-engine', to: 'resource-ledger', access: 'read-write' },
  'connection-engine-elsewhere': { from: 'app-engine', to: 'resource-elsewhere', access: 'read-write' },
  'connection-engine-reads': { from: 'app-engine', to: 'resource-vouchers', access: 'read' },
  'component-codec': { name: 'Codec', in: ['app-gateway', 'app-engine'] },
  'connection-gateway-codec': { from: 'app-gateway', to: 'component-codec' },
  'connection-gateway-shopper': { from: 'app-gateway', to: 'person-shopper' },
};

test('flow: an update and a create on two tables of one database; a read and an update on one connection: PASS', () => {
  flowsEach(['PASS'], { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', update: 'connection-engine-vouchers', create: 'connection-engine-ledger' } }, { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', read: 'connection-engine-vouchers', update: 'connection-engine-vouchers' } });
});

test('flow: a send beside an update; store verbs in two databases; a send to a table; an update of an app; a create on a read; a send to a shared component or a person; a verb on a connection of another app: flow-verb', () => {
  flowsEach(
    ['ERROR: flow-verb'],
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', send: 'connection-engine-payment', update: 'connection-engine-vouchers' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', update: 'connection-engine-vouchers', create: 'connection-engine-elsewhere' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', send: 'connection-engine-vouchers' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', update: 'connection-gateway-engine' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', create: 'connection-engine-reads' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', send: 'connection-gateway-codec' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', send: 'connection-gateway-shopper' } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', update: 'connection-engine-vouchers' } },
  );
});

test('flow: `data` with no verb, or a Data the connection does not accept: flow-data', () => {
  flowsEach(['ERROR: flow-data'], { 'flow-x': { name: 'X', at: 'app-gateway', data: 'data-card' } }, { 'flow-x': { name: 'X', at: 'app-engine', update: 'connection-engine-vouchers', data: 'data-card' } });
});

test('flow: `outcomes: {}`, or an outcome `Not OK` or `exhausted`: flow-outcomes; two outcomes captioned alike: outcome-name', () => {
  flowsEach(['ERROR: flow-outcomes'], { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: {} } }, { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: { 'Not OK': { name: 'Not OK' } } } }, { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: { ok: { name: 'Done' }, exhausted: { name: 'Given up' } } } });
  flowsEach(['ERROR: outcome-name'], { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: { ok: { name: 'Payment failed' }, failed: { name: 'payment  failed' } } } });
});

test('flow: a flow that no scenario names: flow-unused; `require` or `reply`: unknown-key', () => {
  expect(verdict(FLOWS({ 'flow-x': { name: 'X', at: 'app-gateway' } }))).toEqual(['WARN: flow-unused']);
  flowsEach(['ERROR: unknown-key'], { 'flow-x': { name: 'X', at: 'app-engine', require: { 'data-voucher': { status: 'locked' } } } }, { 'flow-x': { name: 'X', at: 'app-gateway', reply: 'connection-gateway-engine' } });
});

// ---- scenario.md

/** The golden model with another scenario of its feature beside `scenario-pay`. */
const SCENARIO = (scenario: Record<string, unknown>, more: Files = {}) => ({ ...goldenModel(), ...more, 'scenario-x': { name: 'X', feature: 'feature-pay', ...scenario } });
const scenarioEach = (expected: string[], ...models: Files[]) => {
  for (const model of models) expect(verdictBut(model, ['WARN: ending-unused']), JSON.stringify(model)).toEqual(expected);
};

test('scenario: a step under a condition with its routes, and an ending; with `exhausted` to an ending, `next` or `review` beside: PASS', () => {
  const lock = (on: Record<string, string> = {}) => SCENARIO({ steps: ['flow-verify', { flow: 'flow-lock', when: { 'data-card': { status: 'active' } }, on: { duplicate: 'stopped', timeout: 'retry', ...on } }], ends: { stopped: { name: 'Stopped.' } } });
  scenarioEach(['PASS'], lock(), lock({ exhausted: 'stopped' }), lock({ exhausted: 'next' }), lock({ exhausted: 'review' }));
});

test('scenario: one flow twice, each step with its own id: PASS; with no id on the second, or the id of an ending: step-id', () => {
  scenarioEach(['PASS'], SCENARIO({ steps: ['flow-verify', 'flow-lock', { flow: 'flow-verify', id: 'verify-again' }] }));
  scenarioEach(['ERROR: step-id'], SCENARIO({ steps: ['flow-verify', 'flow-lock', 'flow-verify'] }), SCENARIO({ steps: ['flow-verify', 'flow-lock', { flow: 'flow-verify', id: 'stopped', on: { ok: 'stopped' } }], ends: { stopped: { name: 'Stopped.' } } }));
});

/** A component in a server and a worker, and a flow at it that takes a lease in a store of the system. */
const LEASE = {
  'app-server': { name: 'Server', in: 'system-shop', kind: 'service' },
  'app-worker': { name: 'Worker', in: 'system-shop', kind: 'worker' },
  'component-lease': { name: 'Lease', in: ['app-server', 'app-worker'] },
  'flow-acquire-lease': { name: 'Acquire the lease', at: 'component-lease' },
};

test('scenario: a flow at a shared component, run in the server in one scenario and in the worker in another: PASS', () => {
  scenarioEach(['PASS'], { ...SCENARIO({ steps: [{ flow: 'flow-acquire-lease', in: 'app-server' }] }, LEASE), 'scenario-y': { name: 'Y', feature: 'feature-pay', steps: [{ flow: 'flow-acquire-lease', in: 'app-worker' }] } });
});

test('scenario: that step with no `in`, with `in` an app the component is not in, or `in` on a flow at an app: step-host', () => {
  scenarioEach(['ERROR: step-host'], SCENARIO({ steps: ['flow-acquire-lease'] }, LEASE), SCENARIO({ steps: [{ flow: 'flow-acquire-lease', in: 'app-gateway' }] }, LEASE), SCENARIO({ steps: [{ flow: 'flow-verify', in: 'app-gateway' }] }));
});

test('scenario: no name: scenario-name; `steps: []`, or a step `flow-no-such`: scenario-steps', () => {
  scenarioEach(['ERROR: scenario-name'], { ...goldenModel(), 'scenario-x': { feature: 'feature-pay', steps: ['flow-verify'] } });
  scenarioEach(['ERROR: scenario-steps'], SCENARIO({ steps: [] }), SCENARIO({ steps: ['flow-no-such'] }));
});

test('scenario: no feature, `feature-no-such`, or a flow for a feature: scenario-feature', () => {
  scenarioEach(['ERROR: scenario-feature'], { ...goldenModel(), 'scenario-x': { name: 'X', steps: ['flow-verify'] } }, SCENARIO({ feature: 'feature-no-such', steps: ['flow-verify'] }), SCENARIO({ feature: 'flow-verify', steps: ['flow-verify'] }));
});

test('scenario: a trigger by the engine, or a list of two: PASS', () => {
  scenarioEach(['PASS'], SCENARIO({ trigger: { name: 'Every ten seconds the sync wakes up', by: 'app-engine' }, steps: ['flow-lock'] }));
  scenarioEach(['PASS'], SCENARIO({ trigger: [{ name: 'A shopper pays', by: 'person-shopper' }, { name: 'A partner pays', over: 'connection-shopper-gateway' }], steps: ['flow-verify'] }));
});

test('scenario: a trigger with `over` and no `by`; with `by` and `data` and no `over`; with `over` and no `data`: PASS', () => {
  scenarioEach(['PASS'], SCENARIO({ trigger: { name: 'A shopper pays', over: 'connection-shopper-gateway' }, steps: ['flow-verify'] }));
  scenarioEach(['PASS'], SCENARIO({ trigger: { name: 'A shopper pays', by: 'person-shopper', data: 'data-card' }, steps: ['flow-verify'] }));
  scenarioEach(['PASS'], SCENARIO({ trigger: { name: 'A shopper pays', by: 'person-shopper', over: 'connection-shopper-gateway' }, steps: ['flow-verify'] }));
});

test('scenario: `over` a connection that ends at a component in two apps, one of them the app of the first step: PASS', () => {
  const codec = { 'component-codec': { name: 'Codec', in: ['app-gateway', 'app-engine'] }, 'connection-shopper-codec': { from: 'person-shopper', to: 'component-codec' } };
  scenarioEach(['PASS'], SCENARIO({ trigger: { name: 'A shopper pays', by: 'person-shopper', over: 'connection-shopper-codec' }, steps: ['flow-verify'] }, codec));
});

test('scenario: a first step that names no flow is told as such, and the trigger over a connection is not held against a part nobody knows', () => {
  const m = goldenModel();
  ((m['scenario-pay'] as Record<string, unknown>)['steps'] as unknown[])[0] = { flow: 'flow-verfy', on: { expired: 'stopped' } };
  expect(told(m)).toEqual(['flow-unused flows/flow-verify.yaml', 'scenario-steps scenarios/scenario-pay.yaml']);
});

test('scenario: a trigger with no name, `by` a store, `over` from a store, `over` away from the first step, `data` not accepted: trigger-form', () => {
  const more = { 'connection-db-gateway': { from: 'store-db', to: 'app-gateway' } };
  scenarioEach(
    ['ERROR: trigger-form'],
    SCENARIO({ trigger: { by: 'person-shopper' }, steps: ['flow-verify'] }),
    SCENARIO({ trigger: { name: 'A store calls', by: 'store-db' }, steps: ['flow-verify'] }),
    SCENARIO({ trigger: { name: 'A store calls', over: 'connection-db-gateway' }, steps: ['flow-verify'] }, more),
    SCENARIO({ trigger: { name: 'A shopper pays', over: 'connection-shopper-gateway' }, steps: ['flow-lock'] }),
    SCENARIO({ trigger: { name: 'A shopper pays', over: 'connection-shopper-gateway', data: 'data-payment' }, steps: ['flow-verify'] }),
  );
});

test('scenario: a route of an outcome the flow has not: route-outcome; a route to `stoped` or to a flow: route-target', () => {
  const ends = { stopped: { name: 'Stopped.' } };
  scenarioEach(['ERROR: route-outcome'], SCENARIO({ steps: [{ flow: 'flow-verify', on: { refused: 'stopped' } }], ends }));
  scenarioEach(['ERROR: route-target'], SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'stoped' } }], ends }), SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'flow-lock' } }], ends }));
});

test('scenario: `exhausted` on a step with no `retry`: route-outcome, it can never be taken; `exhausted: retry`: route-target', () => {
  const ends = { stopped: { name: 'Stopped.' } };
  scenarioEach(['ERROR: route-outcome'], SCENARIO({ steps: ['flow-verify', { flow: 'flow-lock', on: { duplicate: 'stopped', exhausted: 'stopped' } }], ends }), SCENARIO({ steps: ['flow-verify', { flow: 'flow-lock', on: { timeout: 'next', exhausted: 'retry' } }], ends }));
  scenarioEach(['ERROR: route-target'], SCENARIO({ steps: ['flow-verify', { flow: 'flow-lock', on: { duplicate: 'stopped', timeout: 'retry', exhausted: 'retry' } }], ends }));
  expect(told(SCENARIO({ steps: ['flow-verify', { flow: 'flow-lock', on: { duplicate: 'stopped', exhausted: 'stopped' } }], ends }))).toEqual(['route-outcome scenarios/scenario-x.yaml']);
});

test('scenario: an ending called `review` or `exhausted`, one with no name, `unchanged` of no Data, or of a Data with no states: ending-form', () => {
  const receipt = { 'data-receipt': { name: 'Receipt' } };
  scenarioEach(
    ['ERROR: ending-form'],
    SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'review' } }], ends: { review: { name: 'Later' } } }),
    SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'exhausted' } }], ends: { exhausted: { name: 'Given up.' } } }),
    SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'paid' } }], ends: { paid: {} } }),
    SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'paid' } }], ends: { paid: { name: 'Paid.', unchanged: 'data-no-such' } } }),
    SCENARIO({ steps: [{ flow: 'flow-verify', on: { expired: 'paid' } }], ends: { paid: { name: 'Paid.', unchanged: 'data-receipt' } } }, receipt),
  );
});

test('scenario: an ending that no route names: ending-unused', () => {
  expect(verdict(SCENARIO({ steps: ['flow-verify'], ends: { refunded: { name: 'Refunded.' } } }))).toEqual(['WARN: ending-unused']);
});

test('scenario: a `when` or an `init` with a group the Data has not: state-ref', () => {
  scenarioEach(['ERROR: state-ref'], SCENARIO({ steps: [{ flow: 'flow-verify', when: { 'data-card': { kind: 'frozen' } } }] }), SCENARIO({ init: { 'data-card': { kind: 'frozen' } }, steps: ['flow-verify'] }));
});
