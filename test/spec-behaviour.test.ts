// The golden rows of spec/types/ that are held on the records alone, without the walk: connection,
// data and its state maps, flow and scenario, and those of spec/03-enter.md, each a test.
import { expect, test } from 'vitest';
import { goldenModel, notHeld, read, told, verdict, verdictBut } from './golden.ts';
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
  const twin = (data?: unknown) => ({ ...golden, 'flow-pass': { ...golden['flow-pass'], send: { 'connection-gateway-engine': ['data-card'] } }, 'connection-gateway-engine': { from: 'app-gateway', to: 'app-engine', data: 'data-card' }, 'connection-gateway-engine-too': { from: 'app-gateway', to: 'app-engine', ...(data !== undefined ? { data } : {}) } });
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
  each(['ERROR: connection-data'], { ...golden, 'connection-other': { ...golden['connection-engine-vouchers'], data: ['data-voucher', 'flow-lock'] } }, { ...golden, 'connection-other': { ...golden['connection-engine-vouchers'], data: 'data-no-such' } });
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

test('flow: one that only decides, one that locks the voucher, one that passes the card and voucher: PASS', () => {
  flowsEach(
    ['PASS'],
    { 'flow-classify-card': { name: 'Classify the card', at: 'app-gateway', outcomes: { 'ok-corporate': { name: 'Corporate' }, 'ok-personal': { name: 'Personal' } } } },
    { 'flow-lock-voucher': { name: 'Lock the voucher', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] } } },
    { 'flow-pass-to-engine': { name: 'Pass to the engine', at: 'app-gateway', send: { 'connection-gateway-engine': ['data-card', 'data-voucher'] } } },
  );
});

/** Someone outside who acts in a flow of their own: the payment service, which calls the engine back with the payment, and the shopper, who sends the card and the voucher to the gateway. */
const CALLBACK = { 'connection-payment-engine': { from: 'system-payment', to: 'app-engine', data: 'data-payment' } };
const CHARGE = {
  name: 'Charge the card and tell the engine',
  at: 'system-payment',
  send: { 'connection-payment-engine': ['data-payment'] },
  outcomes: {
    ok: { name: 'The card is charged, and the engine is told', set: { 'data-payment': { status: 'approved' } } },
    unheard: { name: 'The card is charged, but the call back is lost', set: { 'data-payment': { status: 'approved' } } },
    never: { name: 'The service does not charge' },
  },
};
const SEND = { name: 'Send the card and the voucher', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'The shopper sends them' }, never: { name: 'The shopper does not come back' } } };

test('flow: `flow-charge` of the payment service, `external: true`, that sends the payment to the engine; the shopper who sends the card and the voucher to the gateway, or who pays on the page of the payment service: PASS', () => {
  const page = { 'connection-shopper-payment': { from: 'person-shopper', to: 'system-payment', data: 'data-card' } };
  flowsEach(['PASS'], { ...CALLBACK, 'flow-charge': CHARGE }, { 'flow-send': SEND }, { 'flow-send': { ...SEND, send: { 'connection-shopper-gateway': ['data-card'] } } }, { ...page, 'flow-send': { ...SEND, send: { 'connection-shopper-payment': ['data-card'] } } });
});

test('flow: `at: system-shop`, a system of ours; `at: store-db`; or `at` a connection: flow-at', () => {
  flowsEach(['ERROR: flow-at'], { 'flow-x': { name: 'X', at: 'system-shop' } }, { 'flow-x': { name: 'X', at: 'store-db' } }, { 'flow-x': { name: 'X', at: 'connection-gateway-engine' } });
  expect(read(FLOWS({ 'flow-x': { name: 'X', at: 'system-shop' } })).problems.find((problem) => problem.rule === 'flow-at')?.message).toBe(
    '`at` names `system-shop`, a system of ours: a flow of ours acts at the app or the component that does it, and only a system marked `external: true` acts as a whole.',
  );
});

test('flow: at the shopper, a `send` to `system-shop`, a system of ours: flow-verb, someone outside sends to an app or a component of ours', () => {
  const shop = { 'connection-shopper-shop': { from: 'person-shopper', to: 'system-shop' } };
  flowsEach(['ERROR: flow-verb'], { ...shop, 'flow-x': { ...SEND, send: { 'connection-shopper-shop': [] } } });
  expect(read(FLOWS({ ...shop, 'flow-x': { ...SEND, send: { 'connection-shopper-shop': [] } } })).problems.find((problem) => problem.rule === 'flow-verb')).toMatchObject({
    field: 'send',
    message: '`send` names `connection-shopper-shop`, but it ends at `system-shop`, a system of ours: someone outside sends to the app or the component of ours that takes the call, or to another outside system.',
    fix: 'Give the flow one `send` on a connection from them, to an app or a component of ours or to another outside system.',
  });
  // A flow of ours may still call a system of ours as a whole, as before.
  flowsEach(['PASS'], { 'connection-engine-shop': { from: 'app-engine', to: 'system-shop' }, 'flow-x': { name: 'X', at: 'app-engine', send: { 'connection-engine-shop': [] } } });
});

test('flow: at the shopper, a `send` to a system with a fault of its own, `external: false`, or an id two files hold: that fault alone, and no flow-verb', () => {
  const to = (more: Files) => ({ ...more, 'connection-shopper-x': { from: 'person-shopper', to: 'system-x' }, 'flow-x': { ...SEND, send: { 'connection-shopper-x': [] } } });
  expect(told(FLOWS(to({ 'systems/system-x.yaml': { name: 'X', external: false } }))).filter((each) => !each.startsWith('flow-unused'))).toEqual(['system-external systems/system-x.yaml']);
  expect(told(FLOWS(to({ 'systems/system-x.yaml': { name: 'X', external: true }, 'stores/system-x.yaml': { name: 'X', in: 'system-shop', kind: 'database' } }))).filter((each) => each.startsWith('flow-'))).toEqual(['flow-unused flows/flow-x.yaml']);
});

test('flow: at the shopper with no verb, with a `read` of the voucher table, or with a `send` on the connection from the gateway: flow-verb', () => {
  const reads = { 'connection-shopper-vouchers': { from: 'person-shopper', to: 'resource-vouchers', access: 'read' } };
  const { send: _send, ...decides } = SEND;
  flowsEach(['ERROR: flow-verb'], { 'flow-x': decides }, { ...reads, 'flow-x': { ...decides, read: { 'connection-shopper-vouchers': [] } } }, { 'flow-x': { ...SEND, send: { 'connection-gateway-engine': ['data-card', 'data-voucher'] } } });
  const said = (flow: Record<string, unknown>, more: Files = {}) => read(FLOWS({ ...more, 'flow-x': flow })).problems.find((problem) => problem.rule === 'flow-verb');
  expect(said(decides)).toMatchObject({ field: 'at', message: 'The flow is at `person-shopper`, someone outside, and has no verb. Someone outside acts in a flow only by a `send`.' });
  expect(said({ ...decides, read: { 'connection-shopper-vouchers': [] } }, reads)).toMatchObject({ field: 'read', message: 'The flow is at `person-shopper`, someone outside, and holds `read`. Someone outside acts in a flow only by a `send`.' });
  expect(said({ ...SEND, send: { 'connection-gateway-engine': ['data-card', 'data-voucher'] } })?.message).toBe('`send` names `connection-gateway-engine`, but it starts at `app-gateway`, not at `person-shopper`.');
});

test('flow: at the shopper or at the payment service, where every result goes on, or `outcomes` is left out: flow-always-acts, a warning; with `ok` and one result that does not go on: none', () => {
  const { outcomes: _outcomes, ...one } = SEND;
  flowsEach(
    ['WARN: flow-always-acts'],
    { 'flow-x': one },
    { 'flow-x': { ...SEND, outcomes: { ok: { name: 'The shopper sends them' }, 'ok-later': { name: 'The shopper sends them a day later' } } } },
    { ...CALLBACK, 'flow-x': { ...CHARGE, outcomes: { ok: CHARGE.outcomes.ok } } },
  );
  flowsEach(['PASS'], { 'flow-x': SEND }, { ...CALLBACK, 'flow-x': { ...CHARGE, outcomes: { ok: CHARGE.outcomes.ok, unheard: CHARGE.outcomes.unheard } } });
  // A flow of ours with one result is no flow of someone outside: it says nothing.
  flowsEach(['PASS'], { 'flow-x': { name: 'X', at: 'app-gateway', send: { 'connection-gateway-engine': ['data-card', 'data-voucher'] } } });
  expect(read(FLOWS({ 'flow-x': one })).problems.find((problem) => problem.rule === 'flow-always-acts')).toMatchObject({
    severity: 'warning',
    file: 'flows/flow-x.yaml',
    field: 'at',
    message: 'Every result of the flow goes on, as if `person-shopper` always acted. Someone outside may always not act: not come back, not answer, or give up.',
    fix: 'Add the result where they do not act, as `never`, and route it in each scenario that names the flow.',
  });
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
    { ...SHARED, 'component-mailer': { name: 'Mailer', in: 'app-gateway' }, 'flow-x': { name: 'X', at: 'component-mailer', send: { 'connection-auth-engine': [] } } },
    { ...SHARED, 'flow-x': { name: 'X', at: 'app-engine', update: { 'connection-codec-vouchers': ['data-voucher'] } } },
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
  flowsEach(['PASS'], { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] }, create: { 'connection-engine-ledger': ['data-voucher'] } } }, { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', read: { 'connection-engine-vouchers': ['data-voucher'] }, update: { 'connection-engine-vouchers': ['data-voucher'] } } });
});

test('flow: a send beside an update; store verbs in two databases; a send to a table; an update of an app; a create on a read; a send to a shared component or a person; a verb on a connection of another app: flow-verb', () => {
  flowsEach(
    ['ERROR: flow-verb'],
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', send: { 'connection-engine-payment': ['data-card'] }, update: { 'connection-engine-vouchers': ['data-voucher'] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] }, create: { 'connection-engine-elsewhere': [] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', send: { 'connection-engine-vouchers': ['data-voucher'] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', update: { 'connection-gateway-engine': ['data-card', 'data-voucher'] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-engine', create: { 'connection-engine-reads': [] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', send: { 'connection-gateway-codec': [] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', send: { 'connection-gateway-shopper': [] } } },
    { ...TABLES, 'flow-x': { name: 'X', at: 'app-gateway', update: { 'connection-engine-vouchers': ['data-voucher'] } } },
  );
});

test('flow: `data` with no verb, or a Data the connection does not accept: flow-data', () => {
  flowsEach(['ERROR: flow-data'], { 'flow-x': { name: 'X', at: 'app-gateway', data: 'data-card' } }, { 'flow-x': { name: 'X', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-card'] } } });
  const told = read({ ...goldenModel(), 'flow-x': { name: 'X', at: 'app-gateway', data: 'data-card' } }).problems.find((problem) => problem.rule === 'flow-data');
  expect(told?.fix).toBe('List the Data on each operation instead.');
});

test('flow: `outcomes: {}`, or an outcome `Not OK` or `exhausted`: flow-outcomes; two outcomes captioned alike: outcome-name', () => {
  flowsEach(['ERROR: flow-outcomes'], { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: {} } }, { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: { 'Not OK': { name: 'Not OK' } } } }, { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: { ok: { name: 'Done' }, exhausted: { name: 'Given up' } } } });
  flowsEach(['ERROR: outcome-name'], { 'flow-x': { name: 'X', at: 'app-gateway', outcomes: { ok: { name: 'Payment failed' }, failed: { name: 'payment  failed' } } } });
});

test('flow: a flow that no scenario names: flow-unused; `require`: unknown-key, scalar `reply`: flow-verb', () => {
  expect(verdict(FLOWS({ 'flow-x': { name: 'X', at: 'app-gateway' } }))).toEqual(['WARN: flow-unused']);
  flowsEach(['ERROR: unknown-key'], { 'flow-x': { name: 'X', at: 'app-engine', require: { 'data-voucher': { status: 'locked' } } } });
  flowsEach(['ERROR: flow-verb'], { 'flow-x': { name: 'X', at: 'app-gateway', reply: 'connection-gateway-engine' } });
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

test('scenario: a step with `in` whose flow is at the shopper: step-host, they act in no app of ours', () => {
  const m = SCENARIO({ steps: [{ flow: 'flow-send', in: 'app-gateway' }, 'flow-verify'] }, { 'flow-send': SEND });
  scenarioEach(['ERROR: step-host'], m);
  expect(read(m).problems.find((problem) => problem.rule === 'step-host')?.message).toBe('At the step `flow-send`, the flow `flow-send` is a flow of someone outside, who acts in no app of ours, so the step names none in `in`.');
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

test('scenario: before a first step of the shopper, a trigger that is its sentence alone, or no trigger: PASS', () => {
  scenarioEach(['PASS'], SCENARIO({ trigger: { name: 'A shopper comes back to pay' }, steps: ['flow-send', 'flow-verify'] }, { 'flow-send': SEND }), SCENARIO({ steps: ['flow-send', 'flow-verify'] }, { 'flow-send': SEND }));
});

test('scenario: before a first step of the shopper, a trigger with `by`, `over` or `data`: trigger-form, said plainly, once for the trigger', () => {
  const before = (trigger: Record<string, unknown>) => SCENARIO({ trigger: { name: 'A shopper comes back to pay', ...trigger }, steps: ['flow-send', 'flow-verify'] }, { 'flow-send': SEND });
  scenarioEach(['ERROR: trigger-form'], before({ by: 'person-shopper' }), before({ over: 'connection-shopper-gateway' }), before({ data: 'data-card' }), before({ by: 'store-db' }));
  const told = read(before({ by: 'person-shopper', over: 'connection-shopper-gateway' })).problems.filter((problem) => problem.rule === 'trigger-form');
  expect(told).toHaveLength(1);
  expect(told[0]).toMatchObject({
    field: 'trigger',
    message: 'The first step, `flow-send`, is a flow of someone outside, `person-shopper`: it says who acts and what they send. The trigger is then its sentence alone, and this one names `by` and `over` too.',
    fix: 'Take `by`, `over` and `data` out of the trigger, and keep its sentence.',
  });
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

test('scenario: a step whose `when` is a list of state maps, any of which may hold: PASS; a group the Data has not in one of them: state-ref, at that map; one map twice, or an item that is no map: list-unique; state-ref', () => {
  const under = (when: unknown) => SCENARIO({ steps: ['flow-verify', { flow: 'flow-lock', when, on: { duplicate: 'stopped', timeout: 'stopped' } }], ends: { stopped: { name: 'Stopped.' } } });
  const active = { 'data-card': { status: 'active' } };
  const unset = { 'data-voucher': { status: 'unset' } };
  scenarioEach(['PASS'], under([active, unset]), under([active]));
  const frozen = read(under([active, { 'data-card': { kind: 'frozen' } }])).problems.filter((problem) => problem.severity === 'error');
  expect(frozen.map((problem) => `${problem.rule}: ${problem.message}`)).toEqual(['state-ref: `when` of the step `flow-lock`: `data-card` has no group `kind`. Its groups are `status`.']);
  // It is told at the map at fault: further down the file where that map is the second of the list than where it is the first.
  const lineOf = (when: unknown) => read(under(when)).problems.find((problem) => problem.rule === 'state-ref')?.line ?? 0;
  expect(lineOf([active, { 'data-card': { kind: 'frozen' } }])).toBeGreaterThan(lineOf([{ 'data-card': { kind: 'frozen' } }, active]));
  const said = (when: unknown) => read(under(when)).problems.filter((problem) => problem.severity === 'error').map((problem) => `${problem.rule}: ${problem.message}`);
  expect(said([active, active])).toEqual(['list-unique: The second state map in `when` of the second step is the same as an item before it. Keep one.']);
  expect(said([active, 'data-card'])).toEqual(['state-ref: The second state map in `when` of the second step must be a mapping, but this is text.']);
});

test('flow: an outcome whose `when` is a list of state maps: PASS; a group the Data has not in one of them: state-ref, at that map; one map twice: list-unique', () => {
  const classify = (when: unknown) => ({ ...goldenModel(), 'flow-classify': { name: 'Classify the card', at: 'app-gateway', outcomes: { 'ok-known': { name: 'A card we know', when }, 'ok-new': { name: 'A new card' } } } });
  const active = { 'data-card': { status: 'active' } };
  const locked = { 'data-voucher': { status: 'locked' } };
  expect(verdictBut(classify([active, locked]), ['WARN: flow-unused'])).toEqual(['PASS']);
  const said = (when: unknown) => read(classify(when)).problems.filter((problem) => problem.severity === 'error').map((problem) => `${problem.rule} ${problem.field}: ${problem.message}`);
  expect(said([active, { 'data-card': { kind: 'frozen' } }])).toEqual(['state-ref outcomes: `outcomes.ok-known.when[1]`: `data-card` has no group `kind`. Its groups are `status`.']);
  expect(said([active, active])).toEqual(['list-unique outcomes: The second state map in `outcomes.ok-known.when` is the same as an item before it. Keep one.']);
});

test('scenario: an ending whose `require` is a list of state maps, any of which may hold: PASS; a group the Data has not in one of them: state-ref, at that map; one map twice: list-unique', () => {
  const ending = (require: unknown) => SCENARIO({ steps: [{ flow: 'flow-verify', on: { ok: 'stopped', expired: 'stopped' } }], ends: { stopped: { name: 'Stopped.', require } } });
  const active = { 'data-card': { status: 'active' } };
  scenarioEach(['PASS'], ending([active, { 'data-card': { status: 'expired' } }]), ending([active]));
  const frozen = ending([active, { 'data-card': { kind: 'frozen' } }]);
  scenarioEach(['ERROR: state-ref'], frozen);
  expect(read(frozen).problems.find((problem) => problem.rule === 'state-ref')?.message).toBe('`ends.stopped.require[1]`: `data-card` has no group `kind`. Its groups are `status`.');
  scenarioEach(['ERROR: list-unique'], ending([active, active]));
  // An item of the list is a state map, and is called one, in the ending it is of.
  const said = (require: unknown) => read(ending(require)).problems.filter((problem) => problem.severity === 'error').map((problem) => `${problem.rule}: ${problem.message}`);
  expect(said([active, active])).toEqual(['list-unique: The second state map in `ends.stopped.require` is the same as an item before it. Keep one.']);
  expect(said([active, 'data-card'])).toEqual(['state-ref: The second state map in `ends.stopped.require` must be a mapping, but this is text.']);
});

// ---- 03-enter.md: a step that enters a scenario, and `hidden`

/** A hidden scenario beside the golden model, which `scenario-x` may enter: the voucher is let go, or letting it go fails. */
const ROLL_BACK = {
  'flow-let-go': { name: 'Let the voucher go', at: 'app-engine', outcomes: { ok: { name: 'It is let go' }, failed: { name: 'Letting it go fails' } } },
  'scenario-roll-back': { name: 'Roll back', hidden: true, steps: [{ flow: 'flow-let-go', on: { ok: 'undone', failed: 'stuck' } }], ends: { undone: { name: 'Undone.' }, stuck: { name: 'Stuck.' } } },
};
const STOPPED = { stopped: { name: 'Stopped.' } };
/** `scenario-x` with a step that enters `roll-back` after `verify`. */
const ENTERS = (step: Record<string, unknown> = {}, more: Files = {}) => SCENARIO({ steps: ['flow-verify', { scenario: 'scenario-roll-back', on: { undone: 'next', stuck: 'stopped' }, ...step }], ends: STOPPED }, { ...ROLL_BACK, ...more });

test('scenario: a step that enters `roll-back`, which is hidden, routing its endings; a second such step with an id of its own: PASS', () => {
  scenarioEach(['PASS'], ENTERS());
  const twice = SCENARIO({ steps: ['flow-verify', { scenario: 'scenario-roll-back', on: { undone: 'next', stuck: 'stopped' } }, { scenario: 'scenario-roll-back', id: 'roll-back-again', on: { stuck: 'stopped' } }], ends: STOPPED }, ROLL_BACK);
  scenarioEach(['PASS'], twice);
  // With no id of its own, the second takes the scenario's, which the first has: step-id.
  scenarioEach(['ERROR: step-id'], SCENARIO({ steps: [{ scenario: 'scenario-roll-back', on: { stuck: 'stopped' } }, { scenario: 'scenario-roll-back', on: { stuck: 'stopped' } }], ends: STOPPED }, ROLL_BACK));
});

test('scenario: `on` of that step names `done`, no ending of `roll-back`; or `exhausted`; or routes `undone: retry`: route-outcome; route-outcome; route-target', () => {
  scenarioEach(['ERROR: route-outcome'], ENTERS({ on: { done: 'next', stuck: 'stopped' } }), ENTERS({ on: { undone: 'next', stuck: 'stopped', exhausted: 'stopped' } }));
  scenarioEach(['ERROR: route-target'], ENTERS({ on: { undone: 'retry', stuck: 'stopped' } }), ENTERS({ on: { undone: 'stoped', stuck: 'stopped' } }));
  expect(read(ENTERS({ on: { done: 'next', stuck: 'stopped' } })).problems.find((problem) => problem.rule === 'route-outcome')).toMatchObject({
    message: 'At the step `scenario-roll-back`, `done` is no ending of `scenario-roll-back`. Its endings are `undone` and `stuck`.',
    fix: 'Name its endings. A step inside may be tried again.',
  });
  expect(read(ENTERS({ on: { undone: 'retry', stuck: 'stopped' } })).problems.find((problem) => problem.rule === 'route-target')?.message).toBe('At the step `scenario-roll-back`, `undone` is routed to `retry`: a step that enters a scenario is not tried again.');
});

test('scenario: a step with `flow` and `scenario`; with neither; with `scenario: flow-verify`; with `in` beside `scenario`: step-form, and no other fault of the step', () => {
  const at = (step: Record<string, unknown>) => SCENARIO({ steps: ['flow-lock', step] }, step['scenario'] === 'scenario-roll-back' ? ROLL_BACK : {});
  scenarioEach(['ERROR: step-form'], at({ flow: 'flow-verify', scenario: 'scenario-roll-back' }), at({ when: { 'data-card': { status: 'active' } } }), at({ scenario: 'flow-verify' }), at({ scenario: 'scenario-roll-back', in: 'app-gateway' }));
  expect(read(at({ when: { 'data-card': { status: 'active' } } })).problems.filter((problem) => problem.rule === 'step-form').map((problem) => problem.message)).toEqual(['The second step names neither a flow nor a scenario.']);
  expect(read(at({ scenario: 'flow-verify' })).problems.find((problem) => problem.rule === 'step-form')?.message).toBe('The step `flow-verify` enters `flow-verify`, but it is a flow.');
  // A bare id is a flow, as before: a scenario's id there is `scenario-steps`.
  scenarioEach(['ERROR: scenario-steps'], SCENARIO({ steps: ['scenario-pay'] }));
});

test('scenario: a step of wrong form whose id is alike only by what it names wrongly: step-form alone, and no step-id', () => {
  // `scenario-pay` of the golden model runs `flow-pay` already, at a step whose id is `flow-pay`.
  const pay = (step: Record<string, unknown>) => {
    const m = goldenModel();
    (m['scenario-pay']['steps'] as unknown[]).push(step);
    return m;
  };
  for (const step of [{ scenario: 'flow-pay' }, { flow: 'flow-pay', scenario: 'scenario-pay' }, { flow: 'flow-pay', scenario: 'flow-pay' }]) {
    expect(verdict(pay(step)), JSON.stringify(step)).toEqual(['ERROR: step-form']);
    expect(read(pay(step)).problems.filter(notHeld).filter((problem) => problem.file === 'scenarios/scenario-pay.yaml').map((problem) => problem.rule)).toEqual(['step-form']);
  }
});

test('scenario: `a` enters `b`, and `b` enters `a`; `a` enters `a`: step-circle, naming the circle', () => {
  const into = (id: string, to: string) => ({ name: id, feature: 'feature-pay', steps: ['flow-verify', { scenario: to, on: { done: 'done' } }], ends: { done: { name: 'Done.' } } });
  const two = { ...goldenModel(), 'scenario-a': into('scenario-a', 'scenario-b'), 'scenario-b': into('scenario-b', 'scenario-a') };
  scenarioEach(['ERROR: step-circle'], two, { ...goldenModel(), 'scenario-a': into('scenario-a', 'scenario-a') });
  expect(read(two).problems.filter((problem) => problem.rule === 'step-circle').map((problem) => `${problem.file}: ${problem.message}`)).toEqual([
    'scenarios/scenario-a.yaml: The step `scenario-b` makes a circle: `scenario-a` enters `scenario-b`, which enters `scenario-a`. No scenario may reach itself.',
    'scenarios/scenario-b.yaml: The step `scenario-a` makes a circle: `scenario-b` enters `scenario-a`, which enters `scenario-b`. No scenario may reach itself.',
  ]);
});

test('scenario: `hidden: false`; a hidden scenario with a `trigger`, with a `feature`, or with an `init`: hidden-form', () => {
  const rollBack = (fields: Record<string, unknown>) => ENTERS({}, { 'scenario-roll-back': { ...ROLL_BACK['scenario-roll-back'], ...fields } });
  scenarioEach(
    ['ERROR: hidden-form'],
    rollBack({ hidden: false, feature: 'feature-pay' }),
    rollBack({ trigger: { name: 'A shopper rolls back' } }),
    rollBack({ feature: 'feature-pay' }),
    rollBack({ init: { 'data-card': { status: 'active' } } }),
  );
  expect(read(rollBack({ trigger: { name: 'A shopper rolls back' } })).problems.find((problem) => problem.rule === 'hidden-form')).toMatchObject({
    field: 'trigger',
    message: 'The scenario is hidden and holds `trigger`: it is entered from other scenarios, and has no start of its own.',
    fix: 'Leave it out: it is entered, not started.',
  });
});

test('scenario: a hidden scenario with a `trigger` whose `over` names no connection, or with an `init` that names a fact the Data has not: hidden-form alone', () => {
  const rollBack = (fields: Record<string, unknown>) => ENTERS({}, { 'scenario-roll-back': { ...ROLL_BACK['scenario-roll-back'], ...fields } });
  for (const [key, model] of Object.entries({ trigger: rollBack({ trigger: { name: 'A shopper rolls back', over: 'connection-no-such' } }), init: rollBack({ init: { 'data-card': { kind: 'frozen' } } }) }))
    expect(read(model).problems.filter(notHeld).filter((problem) => problem.file === 'scenarios/scenario-roll-back.yaml').map((problem) => problem.rule), key).toEqual(['hidden-form']);
});

test('scenario: a hidden scenario that nothing enters: hidden-unused, and nothing of its steps or endings', () => {
  const m = { ...goldenModel(), ...ROLL_BACK };
  expect(verdict(m)).toEqual(['WARN: hidden-unused']);
  expect(read(m).problems.filter((problem) => problem.file === 'scenarios/scenario-roll-back.yaml').map((problem) => problem.rule)).toEqual(['hidden-unused']);
});

test('scenario: a hidden scenario that only a hidden scenario nothing enters enters: hidden-unused for each, and nothing of their steps or endings', () => {
  const outer = { name: 'Outer', hidden: true, steps: ['flow-verify', { scenario: 'scenario-roll-back', on: { undone: 'done', stuck: 'done' } }], ends: { done: { name: 'Done.' } } };
  const m = { ...goldenModel(), ...ROLL_BACK, 'scenario-outer-hidden': outer };
  expect(verdict(m)).toEqual(['WARN: hidden-unused']);
  const files = ['scenarios/scenario-outer-hidden.yaml', 'scenarios/scenario-roll-back.yaml'];
  expect(read(m).problems.filter((problem) => files.includes(problem.file)).map((problem) => `${problem.file} ${problem.rule}: ${problem.message}`).sort()).toEqual([
    'scenarios/scenario-outer-hidden.yaml hidden-unused: No scenario enters `scenario-outer-hidden`, and it is hidden: nothing walks it.',
    'scenarios/scenario-roll-back.yaml hidden-unused: `scenario-roll-back` is entered only from `scenario-outer-hidden`, which nothing walks, and it is hidden: nothing walks it.',
  ]);
  // A scenario that is walked enters the outer one: both are walked, through it.
  const walked = { ...m, 'scenario-x': { name: 'X', feature: 'feature-pay', steps: [{ scenario: 'scenario-outer-hidden', on: { done: 'done' } }], ends: { done: { name: 'Done.' } } } };
  expect(verdict(walked)).toEqual(['PASS']);
});

test('scenario: a first step that enters `roll-back`, under a trigger whose `over` ends away from the part of its first flow: trigger-form; then at it: PASS', () => {
  const first = (trigger: Record<string, unknown>) => SCENARIO({ trigger, steps: [{ scenario: 'scenario-roll-back', on: { undone: 'stopped', stuck: 'stopped' } }], ends: STOPPED }, ROLL_BACK);
  scenarioEach(['ERROR: trigger-form'], first({ name: 'A shopper pays', over: 'connection-shopper-gateway' }));
  expect(read(first({ name: 'A shopper pays', over: 'connection-shopper-gateway' })).problems.find((problem) => problem.rule === 'trigger-form')?.message).toBe('`connection-shopper-gateway` ends away from the part of the first flow reached, `flow-let-go` of `scenario-roll-back`.');
  scenarioEach(['PASS'], first({ name: 'The gateway passes it on', over: 'connection-gateway-engine' }));
  // Where that flow is at someone outside, the trigger is its sentence alone.
  const outside = (trigger: Record<string, unknown>) => SCENARIO({ trigger, steps: [{ scenario: 'scenario-roll-back', on: { undone: 'stopped', stuck: 'stopped' } }], ends: STOPPED }, { ...ROLL_BACK, 'flow-let-go': { ...ROLL_BACK['flow-let-go'], at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] } } });
  scenarioEach(['PASS'], outside({ name: 'A shopper lets it go' }));
  expect(read(outside({ name: 'A shopper lets it go', by: 'person-shopper' })).problems.find((problem) => problem.rule === 'trigger-form')?.message).toBe(
    'The first flow reached, `flow-let-go` of `scenario-roll-back`, is a flow of someone outside, `person-shopper`: it says who acts and what they send. The trigger is then its sentence alone, and this one names `by` too.',
  );
});

test('scenario: headings label steps without naming them, and text faults use the title rule', () => {
  const withTitle = (stage: unknown) => SCENARIO({ steps: [{ stage }, 'flow-verify', { stage: 'A' }, 'flow-pass'] });
  scenarioEach(['PASS'], withTitle('A'), withTitle('A'.repeat(100)));
  for (const stage of ['', ' ', ' Pay', 'Pay ', 'Pay\nnow', 'A'.repeat(101)])
    scenarioEach(['ERROR: string-format'], withTitle(stage));
  for (const stage of [true, false, null, 2, ['Pay'], { name: 'Pay' }])
    scenarioEach(['ERROR: stage-form'], withTitle(stage));
});

test('scenario: a stage needs a step of its own and cannot be hidden, nested or mixed with a step', () => {
  const heading = { stage: 'Verify' };
  const faults = (steps: unknown[]) => read(SCENARIO({ steps })).problems.filter((p) => p.severity === 'error');
  for (const steps of [[heading], [heading, heading, 'flow-verify'], ['flow-verify', heading]]) {
    expect(faults(steps)).toMatchObject([{ rule: 'stage-form', field: 'steps', line: steps.indexOf(heading) + 4 }]);
  }
  for (const sibling of [{ flow: 'flow-verify' }, { scenario: 'scenario-pay' }, { id: 'bad_tag' }, { when: {} }, { steps: ['flow-pass'] }, { typo: true }]) {
    expect(faults([{ ...heading, ...sibling }, 'flow-verify'])).toMatchObject([{ rule: 'stage-form', field: 'steps', line: 5, column: 5 }]);
  }
  const hidden = { name: 'Hidden', hidden: true, steps: [heading, 'flow-verify'] };
  expect(read({ ...goldenModel(), 'scenario-x': hidden }).problems.filter((p) => p.severity === 'error')).toMatchObject([{ rule: 'stage-form', field: 'steps' }]);
});

test('scenario: step numbers exclude headings while positions in the file include them', () => {
  const faults = (...steps: unknown[]) => read(SCENARIO({ steps })).problems.filter((p) => p.severity === 'error');
  const h = { stage: 'Verify' };
  expect(faults(h, { flow: false })).toMatchObject([{ rule: 'scenario-steps', message: expect.stringContaining('first step'), field: 'steps', line: 5, column: 11 }]);
  for (const bad of ['Bad id', { flow: 'Bad id' }]) {
    expect(faults(h, bad)).toMatchObject([{ rule: 'scenario-steps', message: expect.stringMatching(/first step/i), line: 5 }]);
  }
  expect(faults(h, { flow: 'flow-verify', id: 'Bad tag' })).toMatchObject([{ rule: 'step-id', message: expect.stringContaining('first step'), line: 6 }]);
  const typo = { flow: 'flow-verify', route: 'next' };
  const without = faults(typo)[0];
  expect(without.message).not.toContain('`stage`');
  expect(faults(h, typo)).toMatchObject([{ rule: 'unknown-key', message: without.message, line: without.line + 1 }]);
  expect(faults(h, {})).toMatchObject([{ rule: 'step-form', message: expect.stringContaining('first step'), line: 5 }]);
  expect(faults(h, 'flow-verify', h, 'flow-verify')).toMatchObject([{ rule: 'step-id', message: expect.stringContaining('steps 1 and 2'), line: 7 }]);
});

test('scenario: trigger.over still checks the first flow through headings and leading calls', () => {
  const call = (scenario: string) => [{ stage: 'Start' }, { scenario }];
  const outer = { trigger: { name: 'Start', over: 'connection-shopper-gateway' }, steps: call('scenario-middle') };
  const model = (flow: string) => SCENARIO(outer, {
    'scenario-middle': { name: 'Middle', feature: 'feature-pay', steps: call('scenario-inner') },
    'scenario-inner': { name: 'Inner', feature: 'feature-pay', steps: [{ stage: 'Check' }, flow] },
  });
  scenarioEach(['PASS'], model('flow-verify'));
  scenarioEach(['ERROR: trigger-form'], model('flow-lock'));
});

test('only an unconditional opening request in an independent visible scenario is exempt', () => {
  const { outcomes, ...outside } = SEND;
  const warnings = (steps: unknown[], hidden = false) => read({ ...FLOWS({ 'flow-x': outside }),
    'scenario-caller': { name: 'Caller', ...(hidden ? { hidden } : { feature: 'feature-pay' }), steps }
  }).problems.filter(p => p.rule === 'flow-always-acts');
  expect(warnings([{ stage: 'Start' }, 'flow-x'])).toEqual([]);
  expect(warnings(['flow-verify', 'flow-x'])).toHaveLength(1);
  expect(warnings(['flow-x', { id: 'again', flow: 'flow-x' }])).toHaveLength(1);
  expect(warnings(['flow-x'], true)).toHaveLength(1);
  expect(warnings([{ flow: 'flow-x', when: { 'data-card': { status: 'active' } } }])).toHaveLength(1);
});

test('a scalar verb names the mapping it needs', () => {
  const bad = read(FLOWS({ 'flow-x': { ...SEND, send: 'connection-shopper-gateway' } }));
  expect(bad.problems.find(p => p.rule === 'flow-verb')?.fix).toContain('send: {connection-example: [data-order]}');
});
