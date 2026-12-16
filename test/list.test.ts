// `seefore list` on a model: a line a record; some folders; what is near a
// record; the model as a change would make it; and the changes, with who is next on each.
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { baseMark } from '../src/model/change.ts';
import { listed, listLines } from '../src/model/list.ts';
import type { ListAsked } from '../src/model/list.ts';
import { changeMark } from '../src/model/mark.ts';
import { readModel } from '../src/model/read.ts';
import type { SourceFile } from '../src/model/read.ts';
import { enteringModel, goldenModel, recipe, sources } from './golden.ts';

const file = (path: string, text: string): SourceFile => ({ path: `${path}.yaml`, text });

const MODEL: SourceFile[] = [
  { path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' },
  file('people/person-clerk', 'name: Clerk\n'),
  file('people/person-customer', 'name: Customer\n'),
  file('systems/system-shop', 'name: Shop\n'),
  file('systems/system-bank', 'name: Bank\nexternal: true\n'),
  file('apps/app-api', 'name: API\nin: system-shop\nkind: service\ntechnology: [tech-go]\n'),
  file('stores/store-orders', 'name: Orders\nin: system-shop\nkind: database\n'),
  file('connections/connection-api-orders', 'from: app-api\nto: store-orders\naccess: write\n'),
  file('connections/connection-customer-api', 'from: person-customer\nto: app-api\nvia: [system-bank]\nname: Places an order\n'),
  file('technologies/tech-go', 'name: Go\n'),
  file('features/feature-ordering', 'name: Ordering\n'),
  file('data/data-order', 'name: Order\n'),
  file('flows/flow-save', 'name: Save the order\nat: app-api\ncreate: {connection-api-orders: [data-order]}\n'),
  file('scenarios/scenario-order', 'name: Order\nfeature: feature-ordering\nsteps: [{flow: flow-save, on: {ok: saved}}]\nends: {saved: {name: Saved.}}\n'),
  file('rules/rule-api-in-go', 'kind: shape\nname: The API is written in Go\neach: {kind: apps}\nmust: {technology: tech-go}\n'),
  file('context/context-one-host', 'must: All of it runs on one host.\nwhy: There is one host.\nabout: [system-shop]\n'),
];
const LEDGER = `base: {apps/app-api: {description: "absent"}, people/person-clerk: "${baseMark({ name: 'Clerk' })}"}\n` + 'name: A ledger\nprompt: Keep a ledger.\nadd:\n  stores/store-ledger: {name: Ledger, in: system-shop, kind: database}\n  connections/connection-api-ledger: {from: app-api, to: store-ledger, access: write}\nupdate:\n  apps/app-api: {description: Takes the orders.}\nremove: [people/person-clerk]\n';
const changeText: Record<string, string> = {
  'change-ledger': LEDGER,
  'change-done': 'name: Done\nprompt: Nothing more.\n',
  'change-fixing': 'name: Fixing\nprompt: Mend it.\n',
  'change-waiting': 'name: Waiting\nprompt: Ask the person.\n',
  'change-broken': 'name: A broken change\nprompt: Rename it.\nupdate:\n  apps/app-apy: {name: Nothing}\n',
};
/** A point of a review, under its id, with its severity and status. */
const point = (id: string, severity = 'block', status = 'open') => [
  `  ${id}:`,
  `    name: Point ${id}`,
  `    severity: ${severity}`,
  '    about: [need]',
  '    finding: Something is not right.',
  ...(severity === 'block' ? ['    recommendation: Something is right.'] : []),
  ...(status === 'open' ? [] : [`    status: ${status}`, '    comments:', `      - {by: ${status === 'closed' ? 'reviewer' : 'author'}, say: Said why.}`, ...(status === 'reopened' || status === 'settled' ? [`      - {by: ${status === 'settled' ? 'person' : 'reviewer'}, say: Said more.}`] : [])]),
];
const review = (change: string, points: string[]) => file(`reviews/review-${change.slice('change-'.length)}`, `read: "${changeMark(parse(changeText[change] as string))}"\n${points.length > 0 ? `points:\n${points.join('\n')}\n` : ''}`);
const CHANGED: SourceFile[] = [...MODEL, ...Object.entries(changeText).map(([id, text]) => file(`changes/${id}`, text))];

test('list changes offers a complete currentBase when the draft has no marks or its coverage needs repair', () => {
  const app = 'apps/app-api';
  const saved = { [app]: { name: baseMark('API') } };
  const proposal = { name: 'Change', prompt: 'Revise the API.', update: { [app]: { name: 'Ordering', description: 'Takes orders.' } }, remove: ['people/person-clerk'] };
  const currentBase = { [app]: { name: baseMark('API'), description: 'absent' }, 'people/person-clerk': baseMark({ name: 'Clerk' }) };
  const draft = (extra: object) => readModel([...MODEL, ...sources({ 'change-edit': { ...proposal, ...extra } }, null)]);
  const changes = { folders: ['changes'] };
  expect(listed(draft({}), changes)).toMatchObject({ changes: [{ currentBase }] });
  const missing = draft({ base: saved });
  expect(missing.problems.filter((p) => p.rule === 'change-base')).toHaveLength(2);
  expect(missing.laid).toEqual([]);
  expect(listed(missing, changes)).toMatchObject({ changes: [{ fields: { base: saved }, currentBase }] });
  const extra = draft({ update: { [app]: { name: 'Ordering' } }, base: currentBase });
  expect(extra.problems.filter((p) => p.rule === 'change-base')).toHaveLength(1);
  const result = listed(extra, changes);
  expect('changes' in result && result.changes[0].currentBase).toEqual({ ...currentBase, ...saved });
  for (const model of [draft({ status: 'applied' }), draft({ update: undefined, remove: undefined })]) {
    const listedDraft = listed(model, changes);
    expect(listedDraft).toMatchObject({ changes: [{ id: 'change-edit' }] });
    expect('changes' in listedDraft && listedDraft.changes[0]).not.toHaveProperty('currentBase');
  }
});

test('list withholds the whole candidate for unresolved targets while check still reports a stale sibling', () => {
  const proposal = {
    name: 'Edit', prompt: 'Revise names.',
    update: { 'apps/app-api': { name: 'Ordering' }, 'people/person-clerk': { name: 'Staff' } },
    base: { 'apps/app-api': { name: baseMark('Old API') }, 'people/person-clerk': { name: baseMark('Sales') } },
  };
  const rest = [...MODEL.filter((f) => f.path !== 'people/person-clerk.yaml'), ...sources({ 'change-edit': proposal }, null)];
  const clerk = file('people/person-clerk', 'name: Clerk');
  for (const files of [[], [file('people/person-clerk', 'name: []')], [clerk, file('systems/person-clerk', 'name: Shop')], [clerk, file('systems/person-clerk', 'name: []')]]) {
    const model = readModel([...rest, ...files]);
    expect(model.problems.filter((p) => p.rule === 'change-behind')).toMatchObject([{ message: expect.stringContaining('apps/app-api') }]);
    const result = listed(model, { folders: ['changes'] });
    expect(result).toMatchObject({ changes: [{ id: 'change-edit' }] });
    expect('changes' in result && result.changes[0]).not.toHaveProperty('currentBase');
  }
});
const ALL: SourceFile[] = [
  ...CHANGED,
  review('change-ledger', [...point('one'), ...point('two'), ...point('three', 'note')]),
  review('change-done', point('one', 'block', 'closed')),
  review('change-fixing', [...point('one', 'block', 'fixed'), ...point('two', 'block', 'closed')]),
  review('change-waiting', [...point('one', 'block', 'declined'), ...point('two', 'block', 'reopened')]),
];
const model = readModel(ALL);
const lines = (asked: ListAsked): string[] => {
  const said = listLines(model, asked);
  if ('error' in said) throw new Error(said.error);
  return said.lines;
};
const error = (asked: ListAsked): string => {
  const said = listLines(model, asked);
  return 'error' in said ? said.error : `listed: ${said.lines.join(' | ')}`;
};
const markOf = (id: string) => changeMark(parse(changeText[id] as string));

test('a flow that only decides says the Data its results test and set, where a flow with a verb says what it acts on', () => {
  const flowsOf = (files: Parameters<typeof sources>[0]) => {
    const said = listLines(readModel(sources(files)), { folders: ['flows'] });
    return 'error' in said ? [said.error] : said.lines;
  };
  expect(flowsOf(goldenModel())).toEqual([
    'flows/flow-burn  Burn the voucher  at app-engine  update connection-engine-vouchers [data-voucher]  ok sets data-voucher.status=burned',
    'flows/flow-lock  Lock the voucher  at app-engine  update connection-engine-vouchers [data-voucher]  ok sets data-voucher.status=locked',
    'flows/flow-pass  Pass both to the engine  at app-gateway  send connection-gateway-engine [data-card, data-voucher]',
    'flows/flow-pay  Pay  at app-engine  send connection-engine-payment [data-card]  ok sets data-payment.status=approved  declined sets data-payment.status=declined',
    'flows/flow-restore  Put the voucher back  at app-engine  update connection-engine-vouchers [data-voucher]  ok sets data-voucher.status=released',
    'flows/flow-verify  Verify the card  at app-gateway  sets data-card',
  ]);
  // One whose result stands under a `when` that is a list tests the Data of its maps, once.
  expect(flowsOf(recipe('a-batch-tried-again-whole.md').records).find((line) => line.startsWith('flows/flow-see-what-waits'))).toBe('flows/flow-see-what-waits  See which endpoints still wait  at app-worker  tests data-message');
});

test('the model is as the tests take it: only the broken change is faulted, and every other is laid', () => {
  // What is said for information is no fault: an order with no states gives its ending nothing to ask, and the connection to the store lists no Data.
  expect(model.problems.filter((problem) => problem.severity !== 'info').map((problem) => `${problem.file} ${problem.rule}`)).toEqual(['changes/change-broken.yaml change-no-record']);
  expect(model.laid?.map((laid) => laid.change)).toEqual(['change-done', 'change-fixing', 'change-ledger', 'change-waiting']);
});

const RECORDS = [
  'features/feature-ordering  Ordering',
  'systems/system-bank  Bank  external',
  'systems/system-shop  Shop',
  'people/person-clerk  Clerk',
  'people/person-customer  Customer',
  'apps/app-api  API  in system-shop  service',
  'stores/store-orders  Orders  in system-shop  database',
  'connections/connection-api-orders  No name  app-api -> store-orders',
  'connections/connection-customer-api  Places an order  person-customer -> app-api via system-bank',
  'technologies/tech-go  Go',
  'data/data-order  Order',
  'flows/flow-save  Save the order  at app-api  create connection-api-orders [data-order]',
  'scenarios/scenario-order  Order  feature-ordering  1 step',
  'rules/rule-api-in-go  The API is written in Go  shape',
  'context/context-one-host  must All of it runs on one host.',
];

test("a line a record, in the order of the folders and then of the ids: its path, its name, what it is in, its two ends and its hops, a flow's part and acts, a scenario's feature and steps, and its kind", () => {
  expect(lines({})).toEqual(RECORDS);
});

test('some folders alone; a folder that is not there is an error that names the folders', () => {
  expect(lines({ folders: ['connections', 'apps'] })).toEqual([
    'apps/app-api  API  in system-shop  service',
    'connections/connection-api-orders  No name  app-api -> store-orders',
    'connections/connection-customer-api  Places an order  person-customer -> app-api via system-bank',
  ]);
  expect(error({ folders: ['apps', 'app'] })).toBe(
    '`app` is not a folder of the model. The nearest is `apps`. The folders are `features`, `systems`, `people`, `groups`, `apps`, `components`, `stores`, `resources`, `connections`, `technologies`, `data`, `flows`, `scenarios`, `rules`, `context` and `repositories`, and `changes` lists the changes.',
  );
  // A review is no record of the model; the folder `changes` alone is the list of the changes.
  expect(error({ folders: ['reviews'] })).toMatch(/^`reviews` holds no records of the model\./);
});

test('near a record: its line, what it names, and what names it, a flow by its act and a rule by its selector among them', () => {
  expect(lines({ near: 'app-api' })).toEqual([
    'apps/app-api  API  in system-shop  service',
    'names:',
    '  systems/system-shop  Shop',
    '  technologies/tech-go  Go',
    'named by:',
    '  connections/connection-api-orders  No name  app-api -> store-orders',
    '  connections/connection-customer-api  Places an order  person-customer -> app-api via system-bank',
    '  flows/flow-save  Save the order  at app-api  create connection-api-orders [data-order]',
  ]);
  expect(lines({ near: 'technologies/tech-go' })).toEqual(['technologies/tech-go  Go', 'named by:', '  apps/app-api  API  in system-shop  service', '  rules/rule-api-in-go  The API is written in Go  shape']);
  expect(lines({ near: 'person-clerk' })).toEqual(['people/person-clerk  Clerk']);
  expect(lines({ near: 'app-api', folders: ['flows'] })).toEqual(['apps/app-api  API  in system-shop  service', 'named by:', '  flows/flow-save  Save the order  at app-api  create connection-api-orders [data-order]']);
  expect(error({ near: 'app-apu' })).toBe('No record has the id `app-apu`. The nearest id is `app-api`.');
  expect(error({ near: 'app-elsewhere' })).toBe('No record has the id `app-elsewhere`.');
});

test('the model as a change would make it: each record it adds, updates and removes marked, the one it removes still listed', () => {
  expect(lines({ change: 'change-ledger' })).toEqual([
    '  features/feature-ordering  Ordering',
    '  systems/system-bank  Bank  external',
    '  systems/system-shop  Shop',
    '- people/person-clerk  Clerk',
    '  people/person-customer  Customer',
    '~ apps/app-api  API  in system-shop  service',
    '+ stores/store-ledger  Ledger  in system-shop  database',
    '  stores/store-orders  Orders  in system-shop  database',
    '+ connections/connection-api-ledger  No name  app-api -> store-ledger',
    ...RECORDS.slice(7).map((line) => `  ${line}`),
  ]);
  // A record the change adds is near only with the change.
  expect(lines({ change: 'change-ledger', near: 'store-ledger' })).toEqual(['+ stores/store-ledger  Ledger  in system-shop  database', 'names:', '    systems/system-shop  Shop', 'named by:', '  + connections/connection-api-ledger  No name  app-api -> store-ledger']);
  expect(error({ near: 'store-ledger' })).toBe('No record has the id `store-ledger`.');
  expect(error({ change: 'change-ledgr' })).toBe('There is no change `change-ledgr`. The nearest is `change-ledger`.');
  expect(error({ change: 'change-elsewhere' })).toMatch(/^There is no change `change-elsewhere`\. The changes are `change-broken`, /);
  expect(error({ change: 'change-broken' })).toMatch(/^changes\/change-broken.yaml:4:3: .*apps\/app-apy/);
});

test('a line a change, with who is next from its review: the corrector, the second reading, the person or nobody; and its mark', () => {
  expect(lines({ folders: ['changes'] })).toEqual([
    expect.stringMatching(/changes\/change-broken .*apply blocked: .*app-apy.*no review/),
    `changes/change-done  Done  nothing open  ${markOf('change-done')}`,
    `changes/change-fixing  Fixing  the second reading: 1 fixed  ${markOf('change-fixing')}`,
    `changes/change-ledger  A ledger  the corrector: 2 open  1 advisory note  ${markOf('change-ledger')}`,
    `changes/change-waiting  Waiting  the person: 1 declined, 1 reopened  ${markOf('change-waiting')}`,
  ]);
  expect(error({ folders: ['changes'], near: 'app-api' })).toBe('The changes are listed alone, with no record near and no change laid over the model.');
  expect(listLines(readModel(MODEL), { folders: ['changes'] })).toEqual({ lines: [] });
  // The mark printed is the one a review writes into `read`, and then it is not behind.
  expect(model.problems.filter((problem) => problem.rule === 'review-behind')).toEqual([]);
});

test('a decided change says applied or rejected in place of who is next, is not laid, and asking for the model as it would make it says why', () => {
  const decided = readModel([
    ...ALL,
    file('changes/change-kept', 'name: Kept\nprompt: Keep the orders.\nstatus: applied\nadd:\n  stores/store-orders: {name: Orders, in: system-shop, kind: database}\n'),
    file('changes/change-refused', 'name: Refused\nprompt: Rename the API.\nstatus: rejected\nwhy: The API keeps its name.\nupdate:\n  apps/app-api: {name: Order API}\n'),
  ]);
  const said = listLines(decided, { folders: ['changes'] });
  expect('lines' in said && said.lines.filter((line) => line.includes('Kept') || line.includes('Refused'))).toEqual(['changes/change-kept  Kept  applied', 'changes/change-refused  Refused  rejected']);
  expect(decided.laid?.map((laid) => laid.change)).toEqual(['change-done', 'change-fixing', 'change-ledger', 'change-waiting']);
  expect(listLines(decided, { change: 'change-kept' })).toEqual({ error: 'The change `change-kept` is applied: the model has its records already.' });
  expect(listLines(decided, { change: 'change-refused' })).toEqual({ error: 'The change `change-refused` is rejected: it is not laid over the model.' });
});

test('a hidden scenario says so in its line, in the place of a feature; and a scenario is near each it enters', () => {
  const records = enteringModel();
  (records['scenario-refund']['steps'] as unknown[]).unshift({ stage: 'Return the money' });
  const entering = readModel(sources(records));
  const said = listLines(entering, { folders: ['scenarios'] });
  expect('lines' in said && said.lines).toEqual(['scenarios/scenario-refund  Refund an order  feature-refund  3 steps', 'scenarios/scenario-roll-back  Roll an order back  hidden  1 step']);
  const near = listLines(entering, { near: 'scenario-roll-back', folders: ['scenarios'] });
  expect('lines' in near && near.lines).toEqual(['scenarios/scenario-roll-back  Roll an order back  hidden  1 step', 'named by:', '  scenarios/scenario-refund  Refund an order  feature-refund  3 steps']);
});
