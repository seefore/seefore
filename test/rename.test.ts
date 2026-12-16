// `seefore rename` on models of the model format: every place an id stands is rewritten, and only its
// characters; a change's paths and records and a review's addresses follow; a connection follows
// its end; a refusal does nothing; and a rename leaves a model saying what it said.
import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { EXAMPLE } from '../scripts/example.ts';
import { baseMark } from '../src/model/change.ts';
import { PREFIX, ofModel } from '../src/model/folders.ts';
import { changeMark } from '../src/model/mark.ts';
import { readModel } from '../src/model/read.ts';
import type { SourceFile } from '../src/model/read.ts';
import { readRenames, renameRecords } from '../src/model/rename.ts';
import type { Rename, Renamed } from '../src/model/rename.ts';
import { readTexts } from '../src/server/files.ts';
import { RECIPES, enteringModel, goldenModel, recipe, sources } from './golden.ts';
import { CORE } from './groups.ts';

const MARKER: SourceFile = { path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' };
const file = (path: string, text: string): SourceFile => ({ path: `${path}.yaml`, text });
const lines = (...written: string[]): string => `${written.join('\n')}\n`;
const pairs = (...written: string[]): Rename[] => written.map((line) => ({ old: line.split(' ')[0] as string, new: line.split(' ')[1] as string }));

/** A rename that must be done: its files and account, or the test fails with the refusals. */
function renamed(files: readonly SourceFile[], ...written: string[]): Renamed {
  const done = renameRecords(files, pairs(...written));
  if ('refusals' in done) throw new Error(done.refusals.join('\n'));
  return done;
}
test('rename follows both kinds of evidence, preserving choices and prose, and refreshes only current review marks', () => {
  const change = { name: 'Refund', prompt: 'Clarify the refund.', update: { 'apps/app-shop': { name: 'Shop service' } } };
  const point = { name: 'Refund', severity: 'note', about: ['scenarios/scenario-refund#flow-hold'], finding: 'At app-shop.' };
  const trace = { kind: 'trace', scenario: 'scenario-refund', case: 1, took: ['ok', 'ok', 'ok'], at: 2, ending: 'refunded' };
  const points = { first: { ...point, show: trace }, second: { ...point, show: { kind: 'diagram', focus: ['app-shop'], highlight: ['app-shop'] } } };
  for (const mark of [changeMark(change), 'deadbeef']) {
    const model = sources({ ...enteringModel(), 'change-refund': change, 'review-refund': { read: mark, points } });
    const done = renamed(model, 'scenario-refund scenario-return', 'app-shop app-ledger');
    const review = parse(textAt(done.files, 'reviews/review-refund.yaml')!);
    const updated = changeMark(parse(textAt(done.files, 'changes/change-refund.yaml')!));
    expect(updated).not.toBe(changeMark(change));
    expect(review.read).toBe(mark === 'deadbeef' ? mark : updated);
    expect(review.points.first).toMatchObject({ finding: 'At app-shop.', about: ['scenarios/scenario-return#flow-hold'], show: { ...trace, scenario: 'scenario-return' } });
    expect(review.points.second.show).toEqual({ kind: 'diagram', focus: ['app-ledger'], highlight: ['app-ledger'] });
    expect(readModel(done.files).problems.filter((p) => p.severity === 'error')).toEqual([]);
  }
});

/** The refusals of a rename that must be refused. */
function refused(files: readonly SourceFile[], ...written: string[]): string[] {
  const done = renameRecords(files, pairs(...written));
  if (!('refusals' in done)) throw new Error(`renamed: ${JSON.stringify(done.account)}`);
  return done.refusals;
}
const textAt = (files: readonly SourceFile[], path: string): string | undefined => files.find((each) => each.path === path)?.text;

test('rename carries each current baseline mark through the City Rides rename and preserves any earlier drift', async () => {
  const files = await readTexts(EXAMPLE);
  const path = 'changes/change-late-cancel-fee.yaml';
  const original = parse(textAt(files, path)!);
  for (const stale of [false, true]) {
    const before = !stale ? files : files.map((f) => f.path === 'connections/connection-api-billing.yaml' ? { ...f, text: f.text + '  - data-driver\n' } : f);
    const result = renamed(before, 'data-hold data-card-hold');
    const change = parse(textAt(result.files, path)!);
    const base = change.base;
    expect(base['data/data-card-hold']).toEqual(original.base['data/data-hold']);
    expect(base['data/data-hold']).toBeUndefined();
    expect(base['connections/connection-api-billing'].data).toBe(stale ? '5ebfa070' : '245fcbfe');
    expect(base['scenarios/scenario-cancel-a-ride']).toMatchObject({ steps: 'c187da46', ends: 'ba6cf531' });
    expect(parse(textAt(result.files, 'reviews/review-late-cancel-fee.yaml')!).read).toBe(changeMark(change));
    const problems = readModel(result.files).problems.filter((p) => p.severity !== 'info');
    expect(problems).toMatchObject(stale ? [{ rule: 'change-behind', message: expect.stringContaining('connection-api-billing') }] : []);
  }
});

test('a removed record can change its mark alone. Rename preserves quotes, comments and stale reviews', () => {
  const path = 'changes/change-drop.yaml';
  const context = { prefer: 'One shop.', why: 'Keep it small.', about: ['system-shop'] };
  const mark = baseMark(context);
  const body = lines('name: Drop the preference', 'prompt: Allow more shops.', 'base:', `  context/context-one: '${mark}' # keep this`, 'remove: [context/context-one]');
  for (const read of [changeMark(parse(body)), 'deadbeef']) {
    const files = sources({
      'system-shop': { name: 'Shop' }, 'context-one': context, 'change-drop': body,
      'review-drop': { read, points: { drop: { name: 'Drops preference', severity: 'note', about: ['need'], finding: 'One shop is fine.' } } },
    });
    const done = renamed(files, 'system-shop system-store');
    const next = body.replace(mark, baseMark({ ...context, about: ['system-store'] }));
    expect(textAt(done.files, path)).toBe(next);
    expect(done.account.files).toContainEqual({ from: path, to: path, places: 1 });
    expect(parse(textAt(done.files, 'reviews/review-drop.yaml')!).read).toBe(read === 'deadbeef' ? read : changeMark(parse(next)));
  }
});

test.each(['"\\x6336c8056"', '|-\n      c36c8056', '>-\r\n      c36c8056'])('rename updates a current mark written as %s', (spelling) => {
  const body = lines('name: Move API', 'prompt: Move the API.', 'base:', '  apps/app-api:', `    in: ${spelling}`, 'update:', '  apps/app-api: {in: system-other}');
  const files = sources({
    'system-shop': { name: 'Shop' }, 'system-other': { name: 'Other' },
    'app-api': { name: 'API', kind: 'service', in: 'system-shop' }, 'change-move': body,
  });
  expect(readModel(files).problems.filter((p) => p.severity !== 'info')).toEqual([]);
  const done = renamed(files, 'system-shop system-store');
  const after = textAt(done.files, 'changes/change-move.yaml')!;
  expect(parse(after).base['apps/app-api'].in).toBe(baseMark('system-store'));
  expect(after).toBe(body.replace(spelling, spelling.startsWith('"') ? '"b3bd71ae"' : spelling.replace('c36c8056', 'b3bd71ae')));
  expect(readModel(done.files).problems.filter((p) => p.severity !== 'info')).toEqual([]);
});

test('a batch can swap two marked paths without a collision', () => {
  const files = sources({
    'system-shop': { name: 'Shop' }, 'system-store': { name: 'Store' },
    'change-both': {
      name: 'Both', prompt: 'Rename both shops.',
      update: { 'systems/system-shop': { name: 'First' }, 'systems/system-store': { name: 'Second' } },
      base: { 'systems/system-shop': { name: baseMark('Shop') }, 'systems/system-store': { name: baseMark('Store') } },
    },
  });
  const done = renamed(files, 'system-shop system-store', 'system-store system-shop');
  expect(readModel(done.files).problems).toEqual([]);
  expect(parse(textAt(done.files, 'changes/change-both.yaml')!).base['systems/system-store']).toEqual({ name: baseMark('Shop') });
});

test('decided changes move both kinds of paths and retain historical baseline marks', () => {
  for (const decision of [{ status: 'applied' }, { status: 'rejected', why: 'Keep it.' }]) {
    const files = sources({
      'system-shop': { name: 'Shop' }, 'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
      'change-move': {
        ...decision, name: 'Move', prompt: 'Move the shop.',
        update: { 'apps/app-api': { in: 'system-other' } }, remove: ['systems/system-shop'],
        base: { 'apps/app-api': { in: baseMark('system-shop') }, 'systems/system-shop': 'deadbeef' },
      },
    });
    const done = renamed(files, 'system-shop system-store', 'app-api app-orders');
    expect(parse(textAt(done.files, 'changes/change-move.yaml')!).base).toEqual({ 'apps/app-orders': { in: baseMark('system-shop') }, 'systems/system-store': 'deadbeef' });
    expect(readModel(done.files).problems.filter((p) => p.severity !== 'info')).toEqual([]);
  }
});
/** Every problem of a model, in one line each, so that a failing test says what is wrong. */
const problems = (files: readonly SourceFile[]): string[] => readModel(files).problems.map((problem) => `${problem.file}:${problem.line}: ${problem.rule}: ${problem.message}`);
/** The files that still name an id as a whole word, anywhere in their text. */
const naming = (files: readonly SourceFile[], id: string): string[] => files.filter((each) => new RegExp(`(?<![a-z0-9-])${id}(?![a-z0-9-])`).test(each.text)).map((each) => each.path);

/** A shop in which every key of the model format that holds an id holds one: values, lists, the Data of state maps, a rule's selectors and picks. */
const SHOP: SourceFile[] = [
  MARKER,
  file('features/feature-ordering', 'name: Ordering\n'),
  file('systems/system-shop', 'name: Shop\n'),
  file('systems/system-bank', 'name: Bank\nexternal: true\n'),
  file('people/person-customer', 'name: Customer\n'),
  file('technologies/tech-go', 'name: Go\n'),
  file('repositories/repo-shop', 'name: shop\nurl: https://example.org/tea/shop\n'),
  file('apps/app-api', 'name: API\nin: system-shop\nkind: service\ntechnology: [tech-go]\nrepository: repo-shop\n'),
  file('apps/app-web', 'name: Web\nin: system-shop\nkind: browser\n'),
  file('components/component-checkout', 'name: Checkout\nin: [app-api, app-web]\n'),
  file('stores/store-db', 'name: Database\nin: system-shop\nkind: database\ntechnology: tech-go\n'),
  file('resources/resource-orders', 'name: Orders\nin: store-db\nkind: table\n'),
  file('connections/connection-customer-web', 'from: person-customer\nto: app-web\ndata: [data-order]\n'),
  file('connections/connection-web-api', 'from: app-web\nto: app-api\ndata: [data-order]\n'),
  file('connections/connection-checkout-orders', 'from: component-checkout\nto: resource-orders\naccess: read-write\ndata: data-order\n'),
  file('connections/connection-api-bank', 'from: app-api\nto: system-bank\nvia: [app-web]\ntechnology: [tech-go]\ndata: [data-order]\n'),
  file('data/data-order', lines('name: Order', 'states:', '  status: [saved, paid]')),
  file(
    'flows/flow-save',
    lines('name: Save the order', 'at: component-checkout', 'create: {connection-checkout-orders: [data-order]}', 'outcomes:', '  ok:', '    name: Saved', '    set: {data-order: {status: saved}}'),
  ),
  file('flows/flow-pay', lines('name: Pay', 'at: app-api', 'send: {connection-api-bank: [data-order]}', 'outcomes:', '  ok:', '    name: Paid', '    when:', '      data-order: {status: saved}', '    set: {data-order: {status: paid}}')),
  file(
    'scenarios/scenario-order',
    lines(
      'name: Order and pay',
      'feature: feature-ordering',
      'trigger: {name: A customer orders, by: person-customer, over: connection-customer-web, data: [data-order]}',
      'steps:',
      '  - flow: flow-pass',
      '  - {flow: flow-save, in: app-api}',
      '  - flow: flow-pay',
      '    when: [{data-order: {status: saved}}, {data-order: {status: paid}}]',
      '    on: {ok: paid}',
      'ends:',
      '  paid:',
      '    name: Paid.',
      '    require: [{data-order: {status: paid}}, {data-order: {status: saved}}]',
      '    unchanged: []',
    ).replace('    unchanged: []\n', ''),
  ),
  file('flows/flow-pass', lines('name: Pass the order on', 'at: app-web', 'send: {connection-web-api: [data-order]}')),
  file('rules/rule-only-checkout-writes', lines('kind: shape', 'name: Only the checkout writes the orders', 'each: {to: {id: resource-orders}, access: [write, read-write], data: [data-order]}', 'must: {from: {id: component-checkout, technology: none, not: {within: store-db}}}')),
  file('rules/rule-bank-through-api', lines('kind: way', 'name: The bank is reached through the API', 'from: {kind: people}', 'to: [system-bank]', 'through: app-api')),
  file('rules/rule-paid-once-saved', lines('kind: state', 'name: An order is paid only once saved', 'change: {data-order: status}', 'to: paid', 'at: app-api', 'must: {data-order: {status: saved}}')),
  file('rules/rule-order-stays-in-shop', lines('kind: place', 'name: An order stays in the shop', 'data: data-order', 'outside: [system-shop]', 'never: true', 'debt: [connection-api-bank, flow-pay]')),
  file('rules/rule-ends-paid', lines('kind: end', 'name: A journey ends with the order paid', 'after: {data-order: {status: saved}}', 'must: {data-order: {status: paid}}')),
  file('context/context-orders-kept', lines('must: An order is never lost.', 'why: It is what the shop promises.', 'about: [resource-orders, data-order]')),
];

test('the shop reads with no problem', () => {
  expect(problems(SHOP)).toEqual([]);
});

test('every place the model format holds an id is rewritten, and the shop reads as it did after', () => {
  const before = problems(SHOP);
  const list = [
    'feature-ordering feature-buying',
    'system-shop system-webshop',
    'system-bank system-payments',
    'person-customer person-buyer',
    'tech-go tech-golang',
    'repo-shop repo-webshop',
    'app-api app-backend',
    'app-web app-frontend',
    'component-checkout component-till',
    'store-db store-main',
    'resource-orders resource-purchases',
    'data-order data-purchase',
    'flow-save flow-keep',
    'flow-pay flow-charge',
    'flow-pass flow-forward',
    'scenario-order scenario-buy',
    'rule-paid-once-saved rule-charged-once-kept',
    'context-orders-kept context-purchases-kept',
  ];
  const done = renamed(SHOP, ...list);
  const swap = (text: string) => list.reduce((said, line) => said.split(line.split(' ')[1] as string).join(line.split(' ')[0] as string), text);
  // What the shop says is what it said, with the new ids in the old's place; and no old id is left anywhere.
  expect(problems(done.files).map(swap).sort()).toEqual(before.map(swap).sort());
  for (const old of list.map((line) => line.split(' ')[0] as string)) expect(naming(done.files, old), old).toEqual([]);
  expect(textAt(done.files, 'rules/rule-only-checkout-writes.yaml')).toBe(
    lines('kind: shape', 'name: Only the checkout writes the orders', 'each: {to: {id: resource-purchases}, access: [write, read-write], data: [data-purchase]}', 'must: {from: {id: component-till, technology: none, not: {within: store-main}}}'),
  );
  expect(textAt(done.files, 'rules/rule-charged-once-kept.yaml')).toBe(lines('kind: state', 'name: An order is paid only once saved', 'change: {data-purchase: status}', 'to: paid', 'at: app-backend', 'must: {data-purchase: {status: saved}}'));
  expect(textAt(done.files, 'flows/flow-charge.yaml')).toContain('      data-purchase: {status: saved}\n    set: {data-purchase: {status: paid}}');
  // A connection that names its ends in its id follows them.
  expect(done.account.renamed).toContainEqual({ old: 'connection-api-bank', new: 'connection-backend-payments', follows: 'app-api and system-bank' });
});

test("only the id's own characters change: comments, quotes, layout and line ends stay to the letter", () => {
  const model = [
    MARKER,
    file('systems/system-shop', 'name: Shop\n'),
    file('apps/app-api', 'name: API\nin: system-shop\nkind: service\n'),
    file('apps/app-api-gateway', 'name: Gateway\nin: system-shop\nkind: proxy\n'),
    file('components/component-checkout', 'name: Checkout\r\nin: app-api\r\ndescription: Runs inside app-api.\r\n'),
    file('connections/connection-api-orders', lines('# Where the API keeps an order.', 'from: "app-api"   # the one that writes', '', "to: 'store-orders'", 'via: [ app-api-gateway ,app-api ]', 'name: Saves the order, as app-api does')),
  ];
  const done = renamed(model, 'app-api app-backend');
  expect(textAt(done.files, 'components/component-checkout.yaml')).toBe('name: Checkout\r\nin: app-backend\r\ndescription: Runs inside app-api.\r\n');
  expect(textAt(done.files, 'connections/connection-backend-orders.yaml')).toBe(lines('# Where the API keeps an order.', 'from: "app-backend"   # the one that writes', '', "to: 'store-orders'", 'via: [ app-api-gateway ,app-backend ]', 'name: Saves the order, as app-api does'));
  expect(textAt(done.files, 'apps/app-backend.yaml')).toBe('name: API\nin: system-shop\nkind: service\n');
  expect(textAt(done.files, 'apps/app-api-gateway.yaml')).toBe('name: Gateway\nin: system-shop\nkind: proxy\n');
});

/** A change that adds a connection, updates the scenario and removes a person, and a review that read it. */
const BY_POST = lines(
  'name: Orders by post',
  'prompt: The clerk types in the orders that come by post.',
  'add:',
  '  connections/connection-clerk-web:',
  '    from: person-clerk',
  '    to: app-web',
  'update:',
  '  apps/app-web:',
  '    description: Takes the orders.',
  '  scenarios/scenario-order:',
  '    steps: [flow-pass, flow-save]',
  'remove:',
  '  - people/person-courier',
);
const CHANGED: SourceFile[] = [
  ...SHOP,
  file('people/person-clerk', 'name: Clerk\n'),
  file('people/person-courier', 'name: Courier\n'),
  file('changes/change-by-post', BY_POST),
  file(
    'reviews/review-by-post',
    lines(
      `read: "${changeMark(parse(BY_POST))}"`,
      'points:',
      '  clerk-sees-nothing:',
      '    name: The clerk cannot see an order',
      '    severity: note',
      '    about: [connections/connection-clerk-web, scenarios/scenario-order#flow-save, need]',
      '    finding: The connection `connection-clerk-web` is the only one of the clerk.',
      '  pay-unsaid:',
      '    name: The payment is left out',
      '    severity: note',
      '    about: [scenarios/scenario-order#flow-pay, flows/flow-pay#ok]',
      '    finding: The change takes the payment out of the journey.',
    ),
  ),
];

test("a change's paths and records, and a review's addresses, are rewritten; a step's id that is its flow's follows the flow", () => {
  const done = renamed(CHANGED, 'app-web app-frontend', 'flow-save flow-keep', 'person-clerk person-typist', 'person-courier person-rider', 'flow-pay flow-charge');
  expect(textAt(done.files, 'changes/change-by-post.yaml')).toBe(
    lines(
      'name: Orders by post',
      'prompt: The clerk types in the orders that come by post.',
      'add:',
      '  connections/connection-typist-frontend:',
      '    from: person-typist',
      '    to: app-frontend',
      'update:',
      '  apps/app-frontend:',
      '    description: Takes the orders.',
      '  scenarios/scenario-order:',
      '    steps: [flow-pass, flow-keep]',
      'remove:',
      '  - people/person-rider',
    ),
  );
  // `flow-save` is the id of its step, which has none of its own; `flow-pay`'s step has none either. An outcome of a flow keeps its tag.
  const review = textAt(done.files, 'reviews/review-by-post.yaml') ?? '';
  expect(review).toContain('    about: [connections/connection-typist-frontend, scenarios/scenario-order#flow-keep, need]');
  expect(review).toContain('    about: [scenarios/scenario-order#flow-charge, flows/flow-charge#ok]');
  // The prose that names an old id in backticks is told, and left as it is.
  expect(done.account.prose).toContainEqual({ file: 'reviews/review-by-post.yaml', line: 7, text: 'finding: The connection `connection-clerk-web` is the only one of the clerk.' });
});

test("a review that read its change as it was takes the change's new mark, and is told among the files; one that was behind stays behind", () => {
  const behind = (files: readonly SourceFile[]): string[] => problems(files).filter((each) => each.includes(': review-behind: '));
  // The change removes `person-courier`, which the review does not name: only the review's mark moves.
  const done = renamed(CHANGED, 'person-courier person-rider');
  const mark = changeMark(parse(textAt(done.files, 'changes/change-by-post.yaml') ?? ''));
  expect(mark).not.toBe(changeMark(parse(BY_POST)));
  expect(textAt(done.files, 'reviews/review-by-post.yaml')).toBe((textAt(CHANGED, 'reviews/review-by-post.yaml') ?? '').replace(changeMark(parse(BY_POST)), mark));
  expect(done.account.files).toContainEqual({ from: 'reviews/review-by-post.yaml', to: 'reviews/review-by-post.yaml', places: 1 });
  expect(behind(done.files)).toEqual([]);
  const late = CHANGED.map((each) => (each.path === 'reviews/review-by-post.yaml' ? { ...each, text: each.text.replace(changeMark(parse(BY_POST)), '0badc0de') } : each));
  const left = renamed(late, 'person-courier person-rider');
  expect(textAt(left.files, 'reviews/review-by-post.yaml')).toBe(textAt(late, 'reviews/review-by-post.yaml'));
  expect(left.account.files.map((each) => each.to)).not.toContain('reviews/review-by-post.yaml');
  expect(behind(left.files)).toHaveLength(1);
});

test("an update of a rule in an open change holds no `kind`: its keys are read by the kind of the rule's own file, or of the change that adds it", () => {
  const update = file('changes/change-reach', lines('name: Reach the bank', 'prompt: Say how the bank is reached.', 'update:', '  rules/rule-bank-through-api:', '    from: {kind: people, not: {id: person-customer}}', '    to: system-bank', '  rules/rule-ends-paid:', '    after: {data-order: {status: saved}}'));
  const added = file('changes/change-new', lines('name: A new rule', 'prompt: Add it.', 'add:', '  rules/rule-new:', '    kind: way', '    name: Nothing reaches the bank', '    to: system-bank', '    never: true'));
  const later = file('changes/change-later', lines('name: Later', 'prompt: Change the new rule.', 'update:', '  rules/rule-new:', '    from: app-web'));
  const done = renamed([...SHOP, update, added, later], 'system-bank system-payments', 'person-customer person-buyer', 'data-order data-purchase', 'app-web app-site');
  expect(textAt(done.files, 'changes/change-reach.yaml')).toBe(
    lines('name: Reach the bank', 'prompt: Say how the bank is reached.', 'update:', '  rules/rule-bank-through-api:', '    from: {kind: people, not: {id: person-buyer}}', '    to: system-payments', '  rules/rule-ends-paid:', '    after: {data-purchase: {status: saved}}'),
  );
  expect(textAt(done.files, 'changes/change-later.yaml')).toContain('    from: app-site\n');
});

test('a step with an id of its own keeps it when its flow is renamed, and so does the address of it', () => {
  const model = CHANGED.map((each) => (each.path === 'scenarios/scenario-order.yaml' ? { ...each, text: each.text.replace('  - {flow: flow-save, in: app-api}\n', '  - {flow: flow-save, in: app-api, id: save}\n') } : each));
  const done = renamed(model.map((each) => (each.path === 'reviews/review-by-post.yaml' ? { ...each, text: each.text.replace('scenario-order#flow-save', 'scenario-order#save') } : each)), 'flow-save flow-keep');
  expect(textAt(done.files, 'scenarios/scenario-order.yaml')).toContain('  - {flow: flow-keep, in: app-api, id: save}\n');
  expect(textAt(done.files, 'reviews/review-by-post.yaml')).toContain('scenarios/scenario-order#save, need]');
});

test('a rename that would give two steps of one scenario one id is refused, in a scenario and in a change; with a step id of its own it is done', () => {
  // `flow-pay` has a step with no id of its own, so its id is its flow's: `flow-charge` would be that of the step beside it.
  const clash = SHOP.map((each) => (each.path === 'scenarios/scenario-order.yaml' ? { ...each, text: each.text.replace('  - flow: flow-pass\n', '  - {flow: flow-pass, id: flow-charge}\n') } : each));
  expect(problems(clash)).toEqual([]);
  expect(refused(clash, 'flow-pay flow-charge')).toEqual(["`scenarios/scenario-order` would have two steps with the id `flow-charge`: a step with no `id` of its own takes its flow's. Give one of them an `id` of its own first, or give the flow another new id."]);
  const change = file('changes/change-steps', lines('name: Steps', 'prompt: Name the steps.', 'update:', '  scenarios/scenario-order:', '    steps: [{flow: flow-pass, id: flow-charge}, flow-pay]'));
  expect(refused([...SHOP, change], 'flow-pay flow-charge')).toEqual(["`scenarios/scenario-order`, as `changes/change-steps.yaml` writes it, would have two steps with the id `flow-charge`: a step with no `id` of its own takes its flow's. Give one of them an `id` of its own first, or give the flow another new id."]);
  const own = clash.map((each) => (each.path === 'scenarios/scenario-order.yaml' ? { ...each, text: each.text.replace('  - flow: flow-pay\n', '  - flow: flow-pay\n    id: pay\n') } : each));
  expect(problems(renamed(own, 'flow-pay flow-charge').files)).toEqual([]);
});

test('a model whose marker does not say format 3 is not renamed: what names a record there is not known', () => {
  for (const marker of ['format: 1\nname: Shop\n', 'format: [\n']) expect(refused([{ path: 'seefore.yaml', text: marker }, ...SHOP.slice(1)], 'app-api app-backend')).toHaveLength(1);
  expect(refused(SHOP.slice(1), 'app-api app-backend')).toEqual(['There is no `seefore.yaml`, so this is no model.']);
});

test('a new id must fit the current folder, including in a batch', () => {
  expect(refused(SHOP, 'store-db app-db')).toMatchObject([expect.stringMatching(/stores.*apps.*store-/)]);
  expect(refused(SHOP, 'app-api app-main\nstore-db app-db')).toHaveLength(1);
  const fixed = renamed([...SHOP, file('apps/store-worker', 'name: Worker\nin: system-shop\nkind: worker\n')], 'store-worker app-worker');
  expect(textAt(fixed.files, 'apps/app-worker.yaml')).toContain('name: Worker');
});

test('a connection follows its end, unless the list renames it, its new id is taken or it is too long', () => {
  expect(renamed(SHOP, 'app-web app-site').account.renamed).toEqual([
    { old: 'app-web', new: 'app-site' },
    { old: 'connection-customer-web', new: 'connection-customer-site', follows: 'app-web' },
    { old: 'connection-web-api', new: 'connection-site-api', follows: 'app-web' },
  ]);
  expect(renamed(SHOP, 'app-web app-site', 'connection-web-api connection-site-checkout').account.renamed).toContainEqual({ old: 'connection-web-api', new: 'connection-site-checkout' });
  const taken = [...SHOP, file('connections/connection-customer-site', 'from: person-customer\nto: app-api\n')];
  expect(renamed(taken, 'app-web app-site').account.left).toEqual([{ id: 'connection-customer-web', would: 'connection-customer-site', why: '`connection-customer-site` is taken' }]);
  const long = `app-${'x'.repeat(70)}`;
  expect(renamed(SHOP, `app-web ${long}`).account.left.map((each) => each.id)).toEqual(['connection-customer-web', 'connection-web-api']);
});

test('each refusal says what to do, and nothing is done', () => {
  expect(refused(SHOP, 'app-apj app-other')).toEqual(['`app-apj` names no record: no file of the model has that id, and no change adds it. The nearest id is `app-api`.']);
  expect(refused(SHOP, 'app-api app-web')[0]).toBe('`app-web` is taken: `apps/app-web.yaml` has it. Give `app-api` another id, or rename that one too in a list.');
  expect(refused(SHOP, 'app-api backend')[0]).toMatch(/^`backend` does not begin with the word of a folder of the model/);
  expect(refused(SHOP, 'app-api App-Backend')).toHaveLength(1);
  expect(refused(CHANGED, 'change-by-post change-post')).toEqual(['`change-by-post` names a change. `rename` renames records of the model; a change and its review keep their id.']);
  expect(refused(SHOP, 'app-api app-api')).toEqual(['`app-api` is its id already, so there is nothing to rename.']);
  const broken = [...SHOP, file('stores/store-odd', 'name: [\nin: app-api\n')];
  expect(refused(broken, 'app-api app-backend')[0]).toMatch(/^`stores\/store-odd.yaml` names `app-api`, and YAML cannot read it as a mapping/);
});

test('a list is done as one, so `a b` with `b c` is no clash', () => {
  const done = renamed(SHOP, 'app-api app-web', 'app-web app-site');
  expect(textAt(done.files, 'apps/app-web.yaml')).toBe('name: API\nin: system-shop\nkind: service\ntechnology: [tech-go]\nrepository: repo-shop\n');
  expect(textAt(done.files, 'apps/app-site.yaml')).toBe('name: Web\nin: system-shop\nkind: browser\n');
  expect(problems(done.files)).toEqual(problems(SHOP));
});

test('a list is read a line a pair, blank lines left out', () => {
  expect(readRenames('app-api app-backend\n\n  app-web   app-site  \n')).toEqual([
    { old: 'app-api', new: 'app-backend', line: 1 },
    { old: 'app-web', new: 'app-site', line: 3 },
  ]);
  expect(readRenames('app-api\n')).toEqual({ refusals: ['Line 1 of the list holds one word. A line holds the old id and the new, as `app-api app-orders`.'] });
});

/** Each recipe of recipes/ and the model of 02-run.md, as files. */
const MODELS: [string, SourceFile[]][] = [
  ...readdirSync(RECIPES)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .map((name): [string, SourceFile[]] => [name, sources(recipe(name).records)]),
  ['02-run.md', sources(goldenModel())],
];

test.each(MODELS)('every record of %s, renamed alone, leaves the model saying what it said', (_name, files) => {
  const before = readModel(files);
  for (const record of before.records.filter((each) => ofModel(each.kind))) {
    const word = PREFIX[record.kind] as string;
    const done = renamed(files, `${record.id} ${word}-zz-${record.id.slice(word.length + 1)}`);
    // Every id the rename moved, the record's and each connection's that followed it, reads as one mark before and after.
    const marks = done.account.renamed.map((each, index) => [each.old, each.new, `§${index}`] as const).sort((a, b) => b[0].length - a[0].length);
    const swap = (text: string) => marks.reduce((said, [old, now, mark]) => said.split(now).join(mark).split(old).join(mark), text);
    const say = (files: readonly SourceFile[]) => {
      const model = readModel(files);
      const walks = Object.entries(model.walks ?? {}).map(([id, walk]) => `${swap(id)} ${JSON.stringify(Object.entries(walk.endings).sort())} ${walk.broken.map(swap).sort().join(',')}`);
      const rulings = Object.entries(model.rulings ?? {}).map(([id, ruling]) => `${swap(id)} ${ruling.state} ${ruling.breaks.map(swap).sort().join(',')}`);
      return [...model.problems.map((problem) => `${problem.severity} ${swap(problem.rule)} ${swap(problem.file)} ${swap(problem.message)}`), ...walks, ...rulings].sort();
    };
    expect(say(done.files), record.id).toEqual(say(files));
  }
}, 60_000);

test("a scenario that a step enters is renamed there; the step's id that is the scenario's follows it, and so does a review's address of the step", () => {
  const model = sources({
    ...enteringModel(),
    'change-pay-more': { name: 'Pay more back', prompt: 'Pay all the money back.', update: { 'flows/flow-pay-back': { name: 'Pay all the money back' } } },
    'review-pay-more': { read: '00000000', points: { first: { name: 'The roll back comes first', severity: 'note', about: ['scenarios/scenario-refund#scenario-roll-back', 'scenarios/scenario-roll-back#undone'], finding: 'The money waits for the order.' } } },
  });
  // A step with no id of its own is named by the scenario it enters, as one is by its flow.
  expect(problems(model).filter((each) => each.includes('review-about'))).toEqual([]);
  const done = renamed(model, 'scenario-roll-back scenario-undo');
  expect(textAt(done.files, 'scenarios/scenario-refund.yaml')).toContain('  - scenario: scenario-undo\n');
  expect(problems(done.files).filter((each) => each.includes('review-about'))).toEqual([]);
  expect(textAt(done.files, 'reviews/review-pay-more.yaml')).toContain('      - scenarios/scenario-refund#scenario-undo\n      - scenarios/scenario-undo#undone\n');
  expect(naming(done.files, 'scenario-roll-back')).toEqual([]);
  // A second step that enters it under the new id would share it: refused, as for a flow.
  const twice = sources({ ...enteringModel(), 'scenario-refund': { ...enteringModel()['scenario-refund'], steps: ['flow-hold', { scenario: 'scenario-roll-back', id: 'scenario-undo', on: { stuck: 'refund-stuck' } }, { scenario: 'scenario-roll-back', on: { undone: 'next', stuck: 'refund-stuck' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }] } });
  expect(problems(twice).filter((each) => each.includes('error'))).toEqual([]);
  expect(refused(twice, 'scenario-roll-back scenario-undo')).toEqual(["`scenarios/scenario-refund` would have two steps with the id `scenario-undo`: a step with no `id` of its own takes the scenario's it enters. Give one of them an `id` of its own first, or give the scenario another new id."]);
});

test('a group follows its owner, and its members, context, picks, exclusions and places follow it', () => {
  const files = sources({
    ...CORE,
    'context-note': { must: 'Isolate trusted code.', why: 'An audit requires it.', about: 'group-kernel' },
    'rule-via': { name: 'Use kernel', kind: 'way', from: { kind: 'components', within: 'app-core', not: { within: 'group-kernel' } }, through: ['group-kernel'], to: 'system-provider' },
    'rule-call': { name: 'Check provider', kind: 'way', from: 'component-service', through: 'group-kernel', to: 'system-provider' },
    'rule-place': { name: 'No reads', kind: 'place', by: 'read', data: 'data-order', at: 'group-kernel', never: true },
    'data-order': { name: 'Order', states: { status: ['new', 'saved'] } },
    'rule-state': { name: 'Only kernel', kind: 'state', change: { 'data-order': 'status' }, to: 'saved', outside: 'group-kernel', never: true },
  });
  const result = renamed(files, 'group-kernel group-boundary', 'app-core app-service').files;
  expect(naming(result, 'group-kernel')).toEqual([]);
  expect(naming(result, 'app-core')).toEqual([]);
  expect(textAt(result, 'groups/group-boundary.yaml')).toContain('in: app-service');
  expect(naming(result, 'group-boundary')).toHaveLength(7);
  expect(readModel(result).problems.filter((problem) => problem.severity === 'error')).toEqual([]);
});

test('a heading that looks like a flow id stays literal when the following step is renamed', () => {
  const m = goldenModel();
  (m['scenario-pay']['steps'] as unknown[]).splice(1, 0, { stage: 'flow-pass' });
  const done = renamed(sources(m), 'flow-pass flow-forward');
  const scenario = parse(textAt(done.files, 'scenarios/scenario-pay.yaml') as string);
  expect(scenario.steps.slice(1, 3)).toEqual([{ stage: 'flow-pass' }, 'flow-forward']);
});
