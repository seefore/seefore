// What the pages of the records ask of the model: addresses, order, the tree of Software, what
// each record is named by; and what the page of a scenario draws and lights at each step.
import { expect, test } from 'vitest';
import type { ModelRecord } from '../src/model/answer.ts';
import { addressOf, catalogueOf, decidesOn, triggerOf } from '../src/model/catalogue.ts';
import { arrowOf, scenarioView, stepLight } from '../src/model/view.ts';
import type { View } from '../src/model/view.ts';
import { goldenModel, read, recipe } from './golden.ts';
import type { Files } from './golden.ts';
import { SIGNING } from './groups.ts';

const records = (files: Files = goldenModel()): ModelRecord[] => read(files).records;
const golden = () => catalogueOf(records());

test('each folder has its pages: a person under Actors, a part under Models, a review on its change', () => {
  expect([addressOf('people', 'person-shopper'), addressOf('apps', 'app-api'), addressOf('resources', 'resource-orders'), addressOf('scenarios', 'scenario-pay'), addressOf('reviews', 'review-refund'), addressOf('marker', 'x')]).toEqual([
    '/actors/person-shopper',
    '/models/app-api',
    '/models/resource-orders',
    '/scenarios/scenario-pay',
    '/changes/change-refund',
    undefined,
  ]);
  expect([golden().address('flow-pay'), golden().address('flow-no-such')]).toEqual(['/flows/flow-pay', undefined]);
});

test('Software: each system with what is in it, apps first, then stores and what they hold', () => {
  expect(golden().software.map(({ record, depth }) => `${'  '.repeat(depth)}${record.id}`)).toEqual(['system-payment', 'system-shop', '  app-engine', '  app-gateway', '  store-db', '    resource-vouchers']);
});

test('names stand without regard to case, a connection with no name after those with one, and a part whose `in` names nothing still has a row', () => {
  const catalogue = catalogueOf([
    { kind: 'systems', id: 'system-b', file: '', fields: { name: 'beta' } },
    { kind: 'systems', id: 'system-a', file: '', fields: { name: 'Alpha' } },
    { kind: 'apps', id: 'app-lost', file: '', fields: { name: 'Lost', in: 'system-gone' } },
    { kind: 'connections', id: 'connection-a', file: '', fields: { from: 'app-lost', to: 'system-a' } },
    { kind: 'connections', id: 'connection-z', file: '', fields: { name: 'Zed', from: 'app-lost', to: 'system-b' } },
  ]);
  expect(catalogue.software.map(({ record }) => record.id)).toEqual(['system-a', 'system-b', 'app-lost']);
  expect(catalogue.of('connections').map((record) => record.id)).toEqual(['connection-z', 'connection-a']);
});

test('what a flow that only decides is about: the Data its results test and the Data they set, each once, in the order of the file; none for a flow with a verb', () => {
  const flows = goldenModel();
  // `verify` has no verb: both its results set the status of the card, and neither tests a fact.
  expect(decidesOn(flows['flow-verify'] as Record<string, unknown>)).toEqual({ tests: [], sets: ['data-card'] });
  // `pass` sends, and `lock` updates: their `data`, or their connection's, says what passes.
  expect(decidesOn(flows['flow-pass'] as Record<string, unknown>)).toBeUndefined();
  expect(decidesOn(flows['flow-lock'] as Record<string, unknown>)).toBeUndefined();
  // A `when` that is a list of state maps, any of which may hold: each Data of each map, once.
  const sorts = {
    name: 'Sort the sale',
    at: 'app-engine',
    outcomes: {
      'ok-paid': { name: 'Paid', when: [{ 'data-payment': { status: 'approved' } }, { 'data-voucher': { status: 'burned' }, 'data-payment': { status: 'declined' } }], set: { 'data-card': { status: 'active' } } },
      'ok-open': { name: 'Open', when: { 'data-voucher': { status: 'locked' } }, set: { 'data-voucher': { status: 'released' } } },
    },
  };
  expect(decidesOn(sorts)).toEqual({ tests: ['data-payment', 'data-voucher'], sets: ['data-card', 'data-voucher'] });
  // One with no result of its own tests and sets nothing.
  expect(decidesOn({ name: 'Note the sale', at: 'app-engine' })).toEqual({ tests: [], sets: [] });
});

test('what a part, a connection, a flow, a feature and a Data are named by', () => {
  const catalogue = golden();
  // By name: Burn, Lock, Pay, Put the voucher back.
  expect(catalogue.flowsAt('app-engine').map((flow) => flow.id)).toEqual(['flow-burn', 'flow-lock', 'flow-pay', 'flow-restore']);
  expect(catalogue.flowsOn('connection-engine-vouchers').map((flow) => flow.id)).toEqual(['flow-burn', 'flow-lock', 'flow-restore']);
  expect(catalogue.stepsOf('flow-pay').map((step) => `${step.scenario.id} ${step.index} ${step.id}`)).toEqual(['scenario-pay 3 flow-pay']);
  expect(catalogue.scenariosOf('feature-pay').map((scenario) => scenario.id)).toEqual(['scenario-pay']);
  const setters = catalogue.setters('data-voucher').get('status');
  expect([...(setters ?? [])].map(([tag, flows]) => `${tag}: ${flows.map((flow) => flow.id).join(' ')}`)).toEqual(['locked: flow-lock', 'burned: flow-burn', 'released: flow-restore']);
  expect(catalogue.namedBy('data-card').map((record) => record.id)).toEqual(['connection-engine-payment', 'connection-gateway-engine', 'connection-shopper-gateway', 'flow-verify', 'scenario-pay']);
});

test('the page of a scenario draws the parts its steps act at, the ends of its connections and of its trigger, in what holds them; and those connections alone', () => {
  const view = scenarioView(records(), 'scenario-pay');
  expect(view.boxes.map((box) => `${box.frame ? `[${box.id}]` : box.id}${box.in ? ` in ${box.in}` : ''}`)).toEqual(['person-shopper', 'system-payment', '[system-shop]', 'app-engine in system-shop', 'app-gateway in system-shop', 'store-db in system-shop']);
  expect(view.arrows.map((arrow) => `${arrow.id}: ${arrow.connections.join(' ')}`)).toEqual([
    'person-shopper->app-gateway: connection-shopper-gateway',
    'app-engine->system-payment: connection-engine-payment',
    'app-engine->store-db: connection-engine-vouchers',
    'app-gateway->app-engine: connection-gateway-engine',
  ]);
});

test('a step is lit at the arrow of its connection, or at the box of its part where it acts on none', () => {
  const all = records();
  const view = scenarioView(all, 'scenario-pay');
  expect([stepLight(view, all, 'flow-pass'), stepLight(view, all, 'flow-lock'), stepLight(view, all, 'flow-verify')]).toEqual(['app-gateway->app-engine', 'app-engine->store-db', 'app-gateway']);
});

test('the page of a scenario draws and lights the flows of the steps of a scenario it enters as its own; a hidden scenario draws its own steps', () => {
  const all = records(recipe('a-rollback-that-two-journeys-run.md').records);
  // The cancel marks the order alone; the release of the stock is inside the scenario it enters.
  const cancel = scenarioView(all, 'scenario-cancel-an-order');
  expect(cancel.arrows.map((arrow) => `${arrow.id}: ${arrow.connections.join(' ')}`)).toEqual(['app-orders->store-db: connection-orders-table connection-orders-stock']);
  expect(stepLight(cancel, all, 'flow-release-stock')).toBe('app-orders->store-db');
  const hidden = scenarioView(all, 'scenario-give-back-stock');
  expect(hidden.arrows.map((arrow) => `${arrow.id}: ${arrow.connections.join(' ')}`)).toEqual(['app-orders->store-db: connection-orders-stock']);
  // A scenario that enters itself is drawn with its own steps alone.
  const circle = records({ ...recipe('a-rollback-that-two-journeys-run.md').records, 'scenario-give-back-stock': { name: 'Give back', hidden: true, steps: ['flow-release-stock', { scenario: 'scenario-give-back-stock' }] } });
  expect(scenarioView(circle, 'scenario-give-back-stock').arrows.map((arrow) => arrow.id)).toEqual(['app-orders->store-db']);
});

/** The recipe of a module built into a server and a worker: `component-locks` is in both. */
const shared = (more: Files = {}): ModelRecord[] => records({ ...recipe('one-module-in-two-apps.md').records, ...more });
const boxesIn = (view: View) => view.boxes.map((box) => `${box.frame ? `[${box.id}]` : box.id}${box.in ? ` in ${box.in}` : ''}`);

test('a component in two apps stands under each in Software, each app holds it, and its own `in` names both', () => {
  const catalogue = catalogueOf(shared());
  expect(catalogue.software.map(({ record, depth }) => `${'  '.repeat(depth)}${record.id}`)).toEqual(['system-shop', '  app-worker', '    component-locks', '  app-server', '    component-locks', '  store-cache', '    resource-cart-locks']);
  expect([catalogue.inside('app-server'), catalogue.inside('app-worker')].map((held) => held.map((record) => record.id))).toEqual([['component-locks'], ['component-locks']]);
  expect(catalogue.record('component-locks')?.fields.in).toEqual(['app-server', 'app-worker']);
});

test('on a journey a component in two apps stands in the app its step names, and only there; where two steps name both, in both, each step lit in its own', () => {
  const all = shared();
  const checkout = scenarioView(all, 'scenario-check-out');
  expect(boxesIn(checkout)).toEqual(['[system-shop]', '[app-server] in system-shop', 'store-cache in system-shop', 'component-locks@app-server in app-server']);
  expect(checkout.arrows.map((arrow) => arrow.id)).toEqual(['component-locks@app-server->store-cache']);
  expect(stepLight(checkout, all, 'flow-take-cart-lock', 'app-server')).toBe('component-locks@app-server->store-cache');
  const crossed = scenarioView(all, 'scenario-use-a-lock-the-other-app-took');
  expect(boxesIn(crossed)).toEqual(['[system-shop]', '[app-server] in system-shop', '[app-worker] in system-shop', 'store-cache in system-shop', 'component-locks@app-server in app-server', 'component-locks@app-worker in app-worker']);
  expect([stepLight(crossed, all, 'flow-take-cart-lock', 'app-server'), stepLight(crossed, all, 'flow-release-cart-lock', 'app-worker')]).toEqual(['component-locks@app-server->store-cache', 'component-locks@app-worker->store-cache']);
});

test('a step lights the box of a component in two apps in its own app where its flow acts on no drawn connection', () => {
  const all = shared({ 'flow-check-lock': { name: 'Check the lock', at: 'component-locks' } });
  const checkout = all.find((record) => record.id === 'scenario-check-out') as ModelRecord;
  (checkout.fields.steps as unknown[]).unshift({ flow: 'flow-check-lock', in: 'app-worker' });
  const view = scenarioView(all, 'scenario-check-out');
  expect(view.boxes.map((box) => box.id)).toContain('component-locks@app-worker');
  expect(stepLight(view, all, 'flow-check-lock', 'app-worker')).toBe('component-locks@app-worker');
});

test('a connection from a component in two apps that a flow at one of those apps acts on is drawn in that app; a trigger over one to it, in the app of the first step', () => {
  const all = shared({
    'person-clerk': { name: 'Clerk' },
    'connection-clerk-locks': { from: 'person-clerk', to: 'component-locks' },
    'connection-locks-cart': { from: 'component-locks', to: 'resource-cart-locks', access: 'read' },
    'flow-peek-lock': { name: 'Peek at the lock', at: 'app-worker', read: 'connection-locks-cart' },
    'scenario-peek': { name: 'A clerk peeks', feature: 'feature-checkout', trigger: { name: 'A clerk asks', by: 'person-clerk', over: 'connection-clerk-locks' }, steps: [{ flow: 'flow-take-cart-lock', in: 'app-server' }, 'flow-peek-lock'] },
  });
  const view = scenarioView(all, 'scenario-peek');
  expect(view.arrows.map((arrow) => `${arrow.id}: ${arrow.connections.join(' ')}`)).toEqual([
    'person-clerk->component-locks@app-server: connection-clerk-locks',
    'component-locks@app-server->store-cache: connection-locks-cart-locks',
    'component-locks@app-worker->store-cache: connection-locks-cart',
  ]);
  expect(arrowOf(view, 'connection-clerk-locks', 'app-server')).toBe('person-clerk->component-locks@app-server');
  expect(stepLight(view, all, 'flow-peek-lock')).toBe('component-locks@app-worker->store-cache');
});

test('the trigger a journey starts with is the one that brings what it starts with; the first where several bring the same, or none does', () => {
  const catalogue = golden();
  const pay = catalogue.record('scenario-pay') as ModelRecord;
  const card = { name: 'The bank sends a card', by: 'system-payment', data: 'data-card' };
  const both = { ...pay, fields: { ...pay.fields, trigger: [card, pay.fields.trigger] } };
  expect([triggerOf(catalogue, both, ['data-voucher', 'data-card']), triggerOf(catalogue, both, ['data-card']), triggerOf(catalogue, both, ['data-payment'])].map((trigger) => trigger?.name)).toEqual(['A shopper pays', 'The bank sends a card', 'The bank sends a card']);
  // One trigger is the trigger of every journey; a trigger with no `data` brings what its `over` lists.
  const over = { ...pay, fields: { ...pay.fields, trigger: [card, { name: 'Over the line', by: 'person-shopper', over: 'connection-shopper-gateway' }] } };
  expect([triggerOf(catalogue, pay, []), triggerOf(catalogue, over, ['data-card', 'data-voucher'])].map((trigger) => trigger?.name)).toEqual(['A shopper pays', 'Over the line']);
});

test('Software lists the actual groups including empty ones, and the same component under its two owners', () => {
  const catalogue = catalogueOf(records({ ...SIGNING, 'group-empty': { name: 'Empty', in: 'app-person' } }));
  expect(catalogue.address('group-signing')).toBe('/models/group-signing');
  expect(catalogue.inside('group-person-crypto').map((r) => r.id)).toEqual(['component-kms', 'component-person-signer']);
  const tree = catalogue.software.map(({ record, depth }) => [record.id, depth]);
  expect(tree.filter(([id]) => id === 'component-kms')).toEqual([['component-kms', 4], ['component-kms', 4]]);
  expect(tree).toContainEqual(['group-empty', 3]);
  expect(tree.slice(0, 4)).toEqual([['system-signing', 0], ['group-signing', 1], ['app-corporate', 2], ['group-corporate-crypto', 3]]);
});

test('scenario filtering counts the active hosts before drawing a frame or badge, keeping each step on its arrow', () => {
  const all = shared({
    'group-platform': { name: 'Platform', in: 'system-shop' },
    'app-server': { name: 'Server', kind: 'service', in: 'group-platform' },
    'app-worker': { name: 'Worker', kind: 'worker', in: 'group-platform' },
    'group-server': { name: 'Locks', in: 'app-server' },
    'component-extra': { name: 'Unused here', in: 'group-server' },
    'component-locks': { name: 'Locks', in: ['group-server', 'app-worker'] },
  });
  const one = scenarioView(all, 'scenario-check-out');
  expect(one.boxes.find((box) => box.id === 'app-server')?.badge?.id).toBe('group-platform');
  expect(one.boxes.find((box) => box.id === 'component-locks@app-server')?.badge?.id).toBe('group-server');
  expect(one.boxes.map((box) => box.id)).not.toContain('component-locks@app-worker');
  const both = scenarioView(all, 'scenario-use-a-lock-the-other-app-took');
  expect(boxesIn(both)).toContain('[group-platform] in system-shop');
  expect(both.arrows).toEqual(scenarioView(shared(), 'scenario-use-a-lock-the-other-app-took').arrows);
  expect(stepLight(both, all, 'flow-take-cart-lock', 'app-server')).toBe('component-locks@app-server->store-cache');
  expect(stepLight(both, all, 'flow-release-cart-lock', 'app-worker')).toBe('component-locks@app-worker->store-cache');
});

test('headings leave the first host, diagram and flow step links in place', () => {
  const m = goldenModel();
  const written = m['scenario-pay']['steps'] as unknown[];
  written.splice(1, 0, { stage: 'Pay' });
  written.unshift({ stage: 'Check' });
  const marked = records(m);
  const c = catalogueOf(marked);
  expect(c.stepsOf('flow-verify').map((s) => s.index)).toEqual([0]);
  expect(c.stepsOf('flow-pass').map((s) => s.index)).toEqual([1]);
  expect(scenarioView(marked, 'scenario-pay')).toEqual(scenarioView(records(), 'scenario-pay'));
});

test('Named by ignores headings and still finds the flow and nested Data references in the step', () => {
  const m = goldenModel();
  m['flow-unused'] = {
    name: 'Unused flow', at: 'app-engine',
    outcomes: { stage: { name: 'Card staged', set: { 'data-card': { status: 'active' } } } },
  };
  const written = m['scenario-pay']['steps'] as unknown[];
  written.unshift({ stage: 'flow-unused' });
  const catalogue = catalogueOf(records(m));
  const names = (id: string) => catalogue.namedBy(id).map((record) => record.id);
  expect(names('flow-unused')).toEqual([]);
  expect(names('flow-verify')).toContain('scenario-pay');
  expect(names('data-payment')).toContain('scenario-pay');
  expect(names('data-card')).toContain('flow-unused'); // An outcome called stage is still scanned.
});
