// The golden rows of the parts of spec/types/: system, person, group, app, component, store, resource,
// technology, feature and repository, each a test.
import { expect, test } from 'vitest';
import { read, verdict } from './golden.ts';
import type { Files } from './golden.ts';
import { SIGNING } from './groups.ts';

const SHOP = { 'system-shop': { name: 'Shop' } };
const API = { 'app-api': { name: 'API', in: 'system-shop', kind: 'service' } };
/** Each model given has the verdict given. */
const each = (expected: string[], ...models: Files[]) => {
  for (const model of models) expect(verdict(model), JSON.stringify(model)).toEqual(expected);
};

// ---- system.md

test('system: `system-stripe` (`name: Stripe`, `external: true`) and `system-shop` with a description: PASS', () => {
  each(['PASS'], { 'system-stripe': { name: 'Stripe', external: true } }, { 'system-shop': { name: 'Shop', description: 'Online storefront.' } });
});

test('system: `systems/stripe.yaml` and `systems/system-.yaml`: system-id', () => {
  each(['ERROR: system-id'], { 'systems/stripe.yaml': { name: 'Stripe' } }, { 'systems/system-.yaml': { name: 'Empty' } });
});

test('system: `external: false`, `"true"` or `null`: system-external', () => {
  for (const value of ['false', '"true"', 'null']) each(['ERROR: system-external'], { 'systems/system-shop.yaml': `name: Shop\nexternal: ${value}\n` });
});

test('system: `external: true` and no name: system-name', () => {
  each(['ERROR: system-name'], { 'system-shop': { external: true } });
});

// ---- person.md

test('person: `person-shopper` (`name: Shopper`): PASS; `people/shopper.yaml`: person-id; no name: person-name', () => {
  each(['PASS'], { 'person-shopper': { name: 'Shopper' } });
  each(['ERROR: person-id'], { 'people/shopper.yaml': { name: 'Shopper' } });
  each(['ERROR: person-name'], { 'person-shopper': { description: 'Buys goods.' } });
});

// ---- app.md

test('app: a service, a worker, and two proxies: PASS', () => {
  each(['PASS'], { ...SHOP, ...API }, { ...SHOP, 'app-worker': { name: 'Worker', in: 'system-shop', kind: 'worker' } });
  each(['PASS'], { 'system-sentry': { name: 'Sentry' }, 'app-apigw': { name: 'Silo API Gateway', in: 'system-sentry', kind: 'proxy' } });
  each(['PASS'], { 'system-syncthing': { name: 'Syncthing' }, 'app-relay': { name: 'TCP Relay', in: 'system-syncthing', kind: 'proxy' } });
});

test('app: `apps/api.yaml`: app-id; `in: app-other`: app-in', () => {
  each(['ERROR: app-id'], { ...SHOP, 'apps/api.yaml': { name: 'API', in: 'system-shop', kind: 'service' } });
  each(['ERROR: app-in'], { ...SHOP, 'app-other': { name: 'Other', in: 'system-shop', kind: 'service' }, 'app-api': { name: 'API', in: 'app-other', kind: 'service' } });
});

test('app: `repository: repo-gateway`: PASS; `repo-no-such` or `system-shop`: app-repository', () => {
  const gateway = (repository: string) => ({ ...SHOP, 'repo-gateway': { name: 'gateway' }, 'app-gateway': { name: 'Gateway', in: 'system-shop', kind: 'service', repository } });
  each(['PASS'], gateway('repo-gateway'));
  each(['ERROR: app-repository'], gateway('repo-no-such'), gateway('system-shop'));
});

test('app: no `kind`, or `kind: gateway`: app-kind', () => {
  each(['ERROR: app-kind'], { ...SHOP, 'app-api': { name: 'API', in: 'system-shop' } }, { ...SHOP, 'app-apigw': { name: 'Silo API Gateway', in: 'system-shop', kind: 'gateway' } });
});

// ---- component.md

test('component: in one app, and in two: PASS', () => {
  each(['PASS'], { ...SHOP, ...API, 'component-auth': { name: 'Auth', in: 'app-api' } });
  each(['PASS'], {
    ...SHOP,
    'app-router': { name: 'Router', in: 'system-shop', kind: 'service' },
    'app-scheduler-consumer': { name: 'Consumer', in: 'system-shop', kind: 'worker' },
    'component-pay': { name: 'Payments', in: ['app-router', 'app-scheduler-consumer'] },
  });
});

test('component: `components/auth.yaml`: component-id; `in: system-shop`: component-in; `in: []`: list-unique', () => {
  each(['ERROR: component-id'], { ...SHOP, ...API, 'components/auth.yaml': { name: 'Auth', in: 'app-api' } });
  each(['ERROR: component-in'], { ...SHOP, 'component-auth': { name: 'Auth', in: 'system-shop' } });
  each(['ERROR: list-unique'], { ...SHOP, 'component-auth': { name: 'Auth', in: [] } });
});

// ---- store.md

test('store: a database in a system, one in an app, a kv and a search: PASS', () => {
  each(['PASS'], { ...SHOP, 'store-orders': { name: 'Orders DB', in: 'system-shop', kind: 'database' } });
  each(['PASS'], { 'system-syncthing': { name: 'Syncthing' }, 'app-syncthing': { name: 'Syncthing', in: 'system-syncthing', kind: 'desktop' }, 'store-file-index': { name: 'File Index', in: 'app-syncthing', kind: 'database' } });
  each(['PASS'], { ...SHOP, 'store-catalog-cache': { name: 'Catalog Cache', in: 'system-shop', kind: 'kv', description: 'Reloads from PostgreSQL on miss.' } });
  each(['PASS'], { ...SHOP, 'store-search': { name: 'Product Search', in: 'system-shop', kind: 'search' } });
});

test('store: `stores/orders.yaml`: store-id; `in: store-other`: store-in; `kind: cache` or `kind: index`: store-kind', () => {
  each(['ERROR: store-id'], { ...SHOP, 'stores/orders.yaml': { name: 'Orders DB', in: 'system-shop', kind: 'database' } });
  each(['ERROR: store-in'], { ...SHOP, 'store-other': { name: 'Other', in: 'system-shop', kind: 'database' }, 'store-db': { name: 'DB', in: 'store-other', kind: 'database' } });
  each(['ERROR: store-kind'], { ...SHOP, 'store-redis': { name: 'Cache', in: 'system-shop', kind: 'cache' } }, { ...SHOP, 'store-search': { name: 'Search', in: 'system-shop', kind: 'index' } });
});

// ---- resource.md

const STORES = {
  ...SHOP,
  'store-pg': { name: 'Postgres', in: 'system-shop', kind: 'database' },
  'store-redis': { name: 'Redis', in: 'system-shop', kind: 'kv' },
  'store-search': { name: 'Search', in: 'system-shop', kind: 'search' },
  'store-kafka': { name: 'Kafka', in: 'system-shop', kind: 'broker' },
};

test('resource: a table, a lock, and an index in a search store: PASS', () => {
  each(['PASS'], { ...STORES, 'resource-process-tracker': { name: 'Process Tracker', in: 'store-pg', kind: 'table', description: 'Polled by scheduler as a work queue.' } });
  each(['PASS'], { ...STORES, 'resource-api-lock': { name: 'API Payment Lock', in: 'store-redis', kind: 'lock' } });
  each(['PASS'], { ...STORES, 'resource-products-index': { name: 'Products Index', in: 'store-search', kind: 'index' } });
});

test('resource: an index in a database: resource-index; `resources/payment-attempt.yaml`: resource-id; `in: system-shop`: resource-in; `kind: broker`: resource-kind', () => {
  each(['ERROR: resource-index'], { ...STORES, 'resource-sql-idx': { name: 'Orders Created Index', in: 'store-pg', kind: 'index' } });
  each(['ERROR: resource-id'], { ...STORES, 'resources/payment-attempt.yaml': { name: 'Payment Attempt', in: 'store-pg', kind: 'table' } });
  each(['ERROR: resource-in'], { ...STORES, 'resource-orders': { name: 'Orders', in: 'system-shop', kind: 'table' } });
  each(['ERROR: resource-kind'], { ...STORES, 'resource-events': { name: 'Events', in: 'store-kafka', kind: 'broker' } });
});

// ---- technology.md

const ROUTER = (technology: unknown) => ({ ...SHOP, 'tech-rust': { name: 'Rust' }, 'tech-actix': { name: 'Actix' }, 'app-other': { name: 'Other', in: 'system-shop', kind: 'service' }, 'app-router': { name: 'Router', in: 'system-shop', kind: 'service', technology } });

test('technology: `tech-rust`: PASS; an app with `[tech-rust, tech-actix]` and a store with one: PASS', () => {
  each(['PASS'], { 'tech-rust': { name: 'Rust' } }, ROUTER(['tech-rust', 'tech-actix']));
  each(['PASS'], { ...SHOP, 'tech-postgresql': { name: 'PostgreSQL' }, 'store-pg': { name: 'Postgres', in: 'system-shop', kind: 'database', technology: 'tech-postgresql' } });
});

test('technology: `technologies/rust.yaml`: tech-id; `technology: app-other` on an app, `tech-missing` on a connection: tech-ref', () => {
  each(['ERROR: tech-id'], { 'technologies/rust.yaml': { name: 'Rust' } });
  each(['ERROR: tech-ref'], ROUTER('app-other'));
  each(['ERROR: tech-ref'], { ...SHOP, ...API, 'system-psp': { name: 'PSP', external: true }, 'connection-api-psp': { from: 'app-api', to: 'system-psp', technology: 'tech-missing' } });
});

// ---- feature.md

const FLOW = { ...SHOP, ...API, 'flow-take': { name: 'Take the order', at: 'app-api' } };
const SCENARIO = (feature?: string) => ({ name: 'Order', ...(feature !== undefined ? { feature } : {}), steps: ['flow-take'] });

test('feature: with a description, with a name alone, and one that no scenario names: PASS', () => {
  each(['PASS'], { 'feature-partner-checkout': { name: 'Partner checkout', description: "A partner's point of sale opens a checkout session and commits the sale." } }, { 'feature-pocket-login': { name: 'Pocket login' } });
});

test('feature: `features/checkout.yaml`: feature-id; no name: feature-name; `owner`, `only` or `touches`: unknown-key', () => {
  each(['ERROR: feature-id'], { 'features/checkout.yaml': { name: 'Checkout' } });
  each(['ERROR: feature-name'], { 'feature-checkout': { description: 'Buying with a token.' } });
  each(['ERROR: unknown-key'], { 'feature-checkout': { name: 'Checkout', owner: 'owner-shop-team' } }, { 'feature-checkout': { name: 'Checkout', only: 'when a partner is online' } }, { 'feature-checkout': { name: 'Checkout', touches: ['app-gateway'] } });
});

test('feature: a scenario with `feature: feature-no-such`, or with none: scenario-feature', () => {
  each(['ERROR: scenario-feature'], { ...FLOW, 'scenario-order': SCENARIO('feature-no-such') }, { ...FLOW, 'scenario-order': SCENARIO() });
});

test('feature: a rule of shape with `kind: features`: rule-shape', () => {
  each(['ERROR: rule-shape'], { ...SHOP, 'rule-a': { kind: 'shape', name: 'A rule', never: { kind: 'features' } } });
});

// ---- repository.md

const REPO = (fields: Record<string, unknown>) => ({ 'repo-gateway': { name: 'gateway', ...fields } });

test('repository: with a description and a url, one no app names, and an app with no repository in a model with none: PASS', () => {
  each(['PASS'], REPO({ description: 'The Go code of the gateway API.', url: 'git@github.com:example/gateway.git' }), { 'repo-infra': { name: 'infra' } }, { ...SHOP, ...API });
});

test('repository: `url` begun with https, ssh or git, and `user@host:path` for any user: PASS', () => {
  each(['PASS'], REPO({ url: 'https://example.com/a.git' }), REPO({ url: 'ssh://git@example.com/b.git' }), REPO({ url: 'git://example.com/c.git' }), REPO({ url: 'deploy@example.com:tea/gateway.git' }));
});

test('repository: `repositories/gateway.yaml`: repo-id', () => {
  each(['ERROR: repo-id'], { 'repositories/gateway.yaml': { name: 'gateway' } });
});

test('repository: no name, a path for a name, `.`, `..` or a tab in it: repo-name', () => {
  each(['ERROR: repo-name'], { 'repo-gateway': { url: 'https://example.com/a.git' } }, REPO({ name: 'example/gateway' }), REPO({ name: '../gateway' }), REPO({ name: '.' }), REPO({ name: '..' }), REPO({ name: 'gate\tway' }));
});

test('repository: a path on a disk, a space, or a slash in the host of `git@host:path`: repo-url', () => {
  each(['ERROR: repo-url'], REPO({ url: '/home/me/src/gateway' }), REPO({ url: 'https://example.com/my gateway.git' }), REPO({ url: 'git@example.com/tea:gateway.git' }));
});

test('repository: `workspace: true`, or `path: cmd/api`: unknown-key', () => {
  each(['ERROR: unknown-key'], REPO({ workspace: true }), REPO({ path: 'cmd/api' }));
});

// ---- group.md
test('a boundary has one system or app as its owner, and each placement has a distinct host', () => {
  const members = (inValue: string | string[]) => ({ ...SIGNING, 'component-kms': { name: 'Keys', in: inValue } });
  each(['PASS'], SIGNING, members(['group-person-crypto', 'app-corporate']), { ...SIGNING, 'store-db': { name: 'DB', in: 'group-person-crypto', kind: 'database' }, 'store-log': { name: 'Log', in: 'group-signing', kind: 'broker' } });
  each(['ERROR: group-id'], { ...SHOP, 'groups/kernel.yaml': { name: 'Kernel', in: 'system-shop' } });
  each(['ERROR: group-name'], { ...SHOP, 'group-kernel': { in: 'system-shop' } });
  for (const owner of ['group-signing', 'app-absent', 'component-auth', ['app-person']]) each(['ERROR: group-in'], { ...SIGNING, 'group-bad': { name: 'Bad', in: owner } });
  each(['ERROR: component-in'], members('group-signing'), members(['app-person', 'group-person-crypto']), { ...members(['group-person-crypto', 'group-audit']), 'group-audit': { name: 'Audit', in: 'app-person' } });
  each(['ERROR: list-unique'], members(['group-person-crypto', 'group-person-crypto']));
  each(['ERROR: app-in'], { ...SIGNING, 'app-bad': { name: 'Bad', kind: 'service', in: 'group-person-crypto' } });
  each(['ERROR: store-in'], { ...SIGNING, 'store-db': { name: 'DB', kind: 'database', in: 'group-absent' } });
});

test('a connected component still counts for its app when its description or another placement is faulty', () => {
  const shop = { ...SHOP, ...API, 'connection-serve': { from: 'component-serve', to: 'system-shop' } };
  const direct = read({ ...shop, 'component-serve': { name: 'Serve', in: 'app-api', description: '   ' } });
  expect(direct.problems.map((p) => [p.rule, p.record])).toEqual([['string-format', 'component-serve']]);
  const grouped = read({
    ...shop,
    'group-api': { name: 'Handlers', in: 'app-api' },
    'group-bad': { name: 'Other handlers', in: 'app-missing' },
    'component-serve': { name: 'Serve', in: ['group-api', 'group-bad'] },
  });
  expect(grouped.problems.map((p) => [p.rule, p.record])).toEqual([['group-in', 'group-bad']]);
});

test('a group alone does not connect its app or its component', () => {
  const model = read({
    ...SHOP, ...API,
    'group-api': { name: 'Handlers', in: 'app-api' },
    'component-serve': { name: 'Serve', in: 'group-api' },
  });
  expect(model.problems.map((p) => [p.rule, p.record])).toEqual([['part-alone', 'app-api'], ['part-alone', 'component-serve']]);
});

test('only membership uses a group and a connection to a grouped component reaches its app', () => {
  const m = read({ ...SHOP, ...API, 'group-api': { name: 'API group', in: 'app-api' }, 'group-empty': { name: 'Empty', in: 'system-shop' },
    'context-note': { must: 'Keep one owner.', why: 'The service contract requires it.', about: 'group-empty' },
    'component-serve': { name: 'Serve', in: 'group-api' }, 'connection-api': { from: 'component-serve', to: 'system-shop' } });
  expect(m.problems.map((p) => [p.rule, p.record])).toEqual([['record-unused', 'group-empty']]);
});
