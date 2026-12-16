// `seefore apply` on a model: a change laid onto the texts of the files, lines
// moved and never written anew where they can be, `status: applied` its one new last line; what
// the check faults refused; and what it says of the review and the rest of the model.
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import type { Problem } from '../src/model/answer.ts';
import { applyChange } from '../src/model/apply.ts';
import type { Applied } from '../src/model/apply.ts';
import { baseMark } from '../src/model/change.ts';
import { EXAMPLES } from '../src/model/guide.ts';
import { changeMark } from '../src/model/mark.ts';
import { readModel } from '../src/model/read.ts';
import type { SourceFile } from '../src/model/read.ts';
import { marked, recipe, sources } from './golden.ts';

/** A record's file, a line an argument, ending with a line break. */
const file = (path: string, ...lines: string[]): SourceFile => ({ path: `${path}.yaml`, text: `${lines.join('\n')}\n` });

/** A small shop as a person writes it, with folded text: a customer calls the API, which writes the orders. One store stands alone. */
const SHOP: SourceFile[] = [
  { path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' },
  file('systems/system-shop', 'name: Shop', 'description: Sells things online.'),
  file('apps/app-api', 'name: API', 'in: system-shop', 'description: >-', '  Takes the orders', '  and keeps them.', 'kind: service', 'technology:', '  - tech-go'),
  file('stores/store-orders', 'name: Orders', 'in: system-shop', 'kind: database'),
  file('stores/store-old', 'name: Old orders', 'in: system-shop', 'kind: files'),
  file('people/person-customer', 'name: Customer'),
  file('technologies/tech-go', 'name: Go'),
  file('repositories/repo-api', 'name: api', 'url: https://example.org/tea/api'),
  file('connections/connection-customer-api', 'from: person-customer', 'to: app-api', 'name: Places an order'),
  file('connections/connection-api-orders', 'from: app-api', 'to: store-orders', 'access: write', 'name: Saves the order'),
];

/** The errors and warnings of a model: information, as a store that stands alone, is no fault here. */
const faults = (problems: readonly Problem[]): string[] => problems.filter((problem) => problem.severity !== 'info').map((problem) => `${problem.file}:${problem.line}: ${problem.rule}: ${problem.message}`);

/** The shop with one change, `changes/change-a.yaml`, whose body is the text given. */
function proposalText(body: string, model = SHOP) {
  const text = `name: A change\nprompt: Make it so.\n${body}`;
  const fields = parse(text);
  if (fields.base || fields.status) return text;
  const records = Object.fromEntries(model.filter(f => !/^(reviews|changes)\//.test(f.path)).map(f => [f.path.split('/').at(-1)!.slice(0, -5), parse(f.text)]));
  const { base } = marked(records, fields);
  return base ? text.replace('prompt:', `base: ${JSON.stringify(base)}\nprompt:`) : text;
}
const withChange = (body: string, model: SourceFile[] = SHOP, id = 'change-a'): SourceFile[] => [...model, { path: `changes/${id}.yaml`, text: proposalText(body, model) }];
const markOf = (body: string): string => changeMark(parse(proposalText(body)));

/** What applying the change comes to, when it is not refused. */
function applied(files: readonly SourceFile[], id = 'change-a'): Applied {
  const done = applyChange(files, id);
  if ('refusals' in done) throw new Error([...done.refusals, ...done.faults.map((problem) => problem.message)].join('\n'));
  return done;
}

/** The text a file is written with. */
const written = (done: Applied, path: string): string | undefined => done.written.find((each) => each.path === path)?.text;

test('the shop reads with no error and no warning', () => {
  expect(faults(readModel(SHOP).problems)).toEqual([]);
});

test('applying one change leaves the competing edit behind, without a new error summary', () => {
  const proposal = (key: string, value: string, original: string) =>
    `base:\n  systems/system-shop: {${key}: "${baseMark(original)}"}\nupdate:\n  systems/system-shop:\n    ${key}: ${value}\n`;
  const first = proposal('name', 'Tea shop', 'Shop');
  const other = withChange(proposal('name', 'Tea store', 'Shop'), SHOP, 'change-other');
  const independent = withChange(proposal('description', 'Sells tea.', 'Sells things online.'), other, 'change-independent');
  const done = applied(withChange(first, independent));
  expect(done.warnings.map((p) => p.rule)).toEqual(['change-same-key']);
  expect(done.said).toEqual(['Review: none.']);
  expect(done.after.problems.filter((p) => p.severity !== 'info')).toMatchObject([{ record: 'change-other', rule: 'change-behind' }]);
  expect(done.change.text).toContain(first);
  const blocked = applyChange(withChange(first + '    description: New\n'), 'change-a');
  expect(blocked).toMatchObject({ faults: [{ rule: 'change-base' }] });
});

test('apply still reports a dropped operation when the connection has a pre-existing technology error', () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  records['connection-charges-processor']['technology'] = 'tech-missing';
  const done = applied(withChange('update:\n  flows/flow-submit-charge: {send: null}\n', sources(records)));
  expect(done.after.problems.map((p) => p.rule)).toContain('tech-ref');
  expect(done.warnings).toMatchObject([{ rule: 'change-operation', message: expect.stringMatching(/flow-submit-charge.*send.*connection-charges-processor/) }]);
});

test('apply keeps each loss warning once and writes the change without changing the ending counts', () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  records['rule-answered'] = { name: 'Only definite answers', kind: 'end', must: { 'data-payment': { answer: ['accepted', 'refused'] } } };
  const files = sources({
    ...records,
    'change-a': marked(records, {
      name: 'Record an exception',
      prompt: 'Allow the worker to finish without an answer.',
      update: { 'flows/flow-submit-charge': { send: null }, 'rules/rule-answered': { debt: 'scenario-worker-charge' } },
      remove: ['rules/rule-shop-through-billing'],
    }),
  });
  const before = readModel(files);
  expect(before.rulings?.['rule-answered']?.state).toBe('broken');
  const done = applied(files);
  expect(done.warnings).toEqual(before.problems.filter((p) => p.file === 'changes/change-a.yaml' && p.severity === 'warning'));
  expect(done.warnings).toMatchObject([
    { rule: 'change-operation', message: expect.stringContaining('send') },
    { rule: 'change-rule', message: expect.stringMatching(/rule-answered.*scenario-worker-charge.*debt/) },
    { rule: 'change-rule', message: expect.stringContaining('rule-shop-through-billing') },
  ]);
  expect(done.after.rulings?.['rule-answered']).toMatchObject({ state: 'holds', debt: ['scenario-worker-charge'] });
  expect(done.after.walks?.['scenario-worker-charge'].endings).toEqual(before.walks?.['scenario-worker-charge'].endings);
  expect(faults(done.after.problems)).toEqual([]);
});

test('an apply names the files of the records it adds, which must be new, and no other file it writes or takes away', () => {
  const done = applied(withChange('add:\n  apps/app-worker: {name: Worker, in: system-shop, kind: worker}\n  technologies/tech-redis: {name: Redis}\nupdate:\n  systems/system-shop: {description: Sells things.}\nremove:\n  - stores/store-old\n'));
  expect(done.fresh).toEqual(['apps/app-worker.yaml', 'technologies/tech-redis.yaml']);
  expect(done.written.map((each) => each.path)).toEqual(['apps/app-worker.yaml', 'technologies/tech-redis.yaml', 'systems/system-shop.yaml']);
  expect(done.gone).toEqual(['stores/store-old.yaml']);
});

test('a new record is its lines in the change, moved left to the first column, with folded text as it is folded', () => {
  const body = [
    'add:',
    '  apps/app-worker:',
    '    name: Worker',
    '    in: system-shop',
    '    kind: worker',
    '    description: >-',
    '      Takes each order off the list,',
    '      and packs it.',
    '',
    '  connections/connection-api-worker:',
    '    from: app-api',
    '    to: app-worker',
    '    name: Hands the order on',
    '',
    '',
  ].join('\n');
  const done = applied(withChange(body));
  expect(done.lines).toEqual(['+ apps/app-worker', '+ connections/connection-api-worker']);
  expect([done.added, done.updated, done.removed]).toEqual([2, 0, 0]);
  // The blank lines between the records and at the end of the change go with neither.
  expect(written(done, 'apps/app-worker.yaml')).toBe('name: Worker\nin: system-shop\nkind: worker\ndescription: >-\n  Takes each order off the list,\n  and packs it.\n');
  expect(written(done, 'connections/connection-api-worker.yaml')).toBe('from: app-api\nto: app-worker\nname: Hands the order on\n');
  expect(done.whole).toEqual([]);
  expect(done.after.records.find((each) => each.id === 'app-worker')?.fields).toEqual({ name: 'Worker', in: 'system-shop', kind: 'worker', description: 'Takes each order off the list, and packs it.' });
  expect(faults(done.after.problems)).toEqual([]);
});

test('a change that adds a repository and an app that names it is laid and applied, each key at its place; one that names no repository is told at the change', () => {
  const body = ['add:', '  repositories/repo-worker:', '    name: worker', '    url: https://example.org/tea/worker', '  apps/app-worker:', '    name: Worker', '    in: system-shop', '    kind: worker', '    repository: repo-worker', ''].join('\n');
  const files = withChange(body);
  const read = readModel(files);
  expect(faults(read.problems)).toEqual([]);
  expect(read.laid?.map((laid) => [laid.change, laid.records.map((record) => `${record.kind}/${record.id}`).sort()])).toEqual([['change-a', ['apps/app-worker', 'repositories/repo-worker']]]);
  const done = applied(files);
  expect(done.lines).toEqual(['+ repositories/repo-worker', '+ apps/app-worker']);
  expect(written(done, 'apps/app-worker.yaml')).toBe('name: Worker\nin: system-shop\nkind: worker\nrepository: repo-worker\n');
  const wrong = readModel(withChange('add:\n  apps/app-worker: {name: Worker, in: system-shop, kind: worker, repository: repo-nowhere}\n')).problems.filter((problem) => problem.severity === 'error');
  expect(wrong.map((problem) => [problem.file, problem.rule])).toEqual([['changes/change-a.yaml', 'app-repository']]);
  expect(wrong[0]?.message).toMatch(/^With this change, `apps\/app-worker`: `repository` names `repo-nowhere`/);
});

test('an update rewrites only the keys it names: a new key at its place, a key taken out, one with no effect left, every other line as it was', () => {
  const body = ['update:', '  apps/app-api:', '    name: Order API', '    kind: service', '    technology: null', '    repository: repo-api', ''].join('\n');
  const done = applied(withChange(body));
  expect(done.lines).toEqual(['~ apps/app-api: name, kind, technology, repository']);
  expect([done.added, done.updated, done.removed]).toEqual([0, 1, 0]);
  // `repository` goes after `kind`, the nearest key before it in the order of an app's keys; the folded description is not touched.
  expect(written(done, 'apps/app-api.yaml')).toBe('name: Order API\nin: system-shop\ndescription: >-\n  Takes the orders\n  and keeps them.\nkind: service\nrepository: repo-api\n');
  expect(done.warnings.map((problem) => [problem.rule, problem.message])).toEqual([['change-no-effect', '`kind` of `apps/app-api` under `update` is what the record says already.']]);
  // A file that nothing changes is not written.
  const same = applied(withChange('update:\n  apps/app-api:\n    kind: service\n'));
  expect(same.lines).toEqual(['~ apps/app-api: kind']);
  expect(same.written).toEqual([]);
});

test("an update of a rule writes a key of its kind at its place in the order of that kind, every other line as it was", () => {
  const rule = file('rules/rule-api-reached', 'kind: way', 'name: The customer reaches the orders through the API', 'from: {kind: people}', 'to: store-orders', 'never: true');
  const body = ['update:', '  rules/rule-api-reached:', '    through: app-api', '    never: null', ''].join('\n');
  const done = applied(withChange(body, [...SHOP, rule]));
  expect(done.whole).toEqual([]);
  expect(written(done, 'rules/rule-api-reached.yaml')).toBe('kind: way\nname: The customer reaches the orders through the API\nfrom: {kind: people}\nto: store-orders\nthrough: app-api\n');
});

test("the files it removes go, and `status: applied` is the change's one new last line", () => {
  const files = withChange('remove:\n  - stores/store-old\n');
  const done = applied(files);
  expect(done.lines).toEqual(['- stores/store-old']);
  expect([done.added, done.updated, done.removed]).toEqual([0, 0, 1]);
  expect(done.gone).toEqual(['stores/store-old.yaml']);
  expect(done.written).toEqual([]);
  expect(done.change).toEqual({ path: 'changes/change-a.yaml', text: `${files.at(-1)?.text}status: applied\n` });
  expect(done.after.records.some((each) => each.id === 'store-old')).toBe(false);
  expect(done.after.records.find((each) => each.kind === 'changes')?.fields.status).toBe('applied');
  // A file that ends with no line break gets one first; one with carriage returns gets its own.
  const raw = files.at(-1)!;
  for (const text of [raw.text.trimEnd(), raw.text.replaceAll('\n', '\r\n')]) {
    const result = applied([...SHOP, { ...raw, text }]);
    const eol = text.includes('\r') ? '\r\n' : '\n';
    expect(result.change.text).toBe(`${text.trimEnd()}${eol}status: applied${eol}`);
  }
});

test('what the check faults, a decided change, an input alone and a change that is not there are refused, and nothing moves', () => {
  const faulted = applyChange(withChange('update:\n  apps/app-apy:\n    name: Nothing\n'), 'change-a');
  expect(faulted).toEqual({ refusals: ['The check faults `changes/change-a`:'], faults: [expect.objectContaining({ file: 'changes/change-a.yaml', rule: 'change-no-record' })] });
  // A file that does not read is faulted at itself.
  const unread = applyChange([...SHOP, { path: 'changes/change-a.yaml', text: 'name: A change\nprompt: Make it: so.\n' }], 'change-a');
  expect('faults' in unread && unread.faults.map((problem) => problem.rule)).toEqual(['yaml-strict']);
  expect(applyChange(withChange('status: applied\nremove:\n  - stores/store-old\n'), 'change-a')).toEqual({ refusals: ['`changes/change-a` is applied already.'], faults: [] });
  expect(applyChange(withChange('status: rejected\nwhy: Not now.\nremove:\n  - stores/store-old\n'), 'change-a')).toEqual({
    refusals: ['`changes/change-a` is rejected. To open it again, take `status` and `why` out of its file.'],
    faults: [],
  });
  expect(applyChange(withChange('given:\n  - The old store goes.\n'), 'change-a')).toEqual({ refusals: ['`changes/change-a` has no `add`, `update` or `remove`: there is nothing to apply.'], faults: [] });
  // A change is named by its id, and may be named by its path.
  expect(applyChange(withChange(''), 'change-b')).toEqual({ refusals: ['There is no change `change-b`. The nearest is `change-a`.'], faults: [] });
  expect(applyChange(withChange(''), 'change-another')).toEqual({ refusals: ['There is no change `change-another`. The changes are `change-a`.'], faults: [] });
  expect(applyChange(SHOP, 'change-another')).toEqual({ refusals: ['There is no change `change-another`. There are no changes.'], faults: [] });
  expect(applyChange(withChange('remove:\n  - stores/store-old\n'), 'changes/change-a.yaml')).toHaveProperty('gone', ['stores/store-old.yaml']);
});

/** The keys of a point under its name, in a status: a recommendation when it is a block, and the comments its status has had. */
const point = (status: string, severity = 'block') => [
  `    severity: ${severity}`,
  '    about: [need]',
  '    finding: Something is not right.',
  ...(severity === 'block' ? ['    recommendation: Something is right.'] : []),
  ...(status === 'open' ? [] : [`    status: ${status}`, '    comments:', `      - {by: ${status === 'closed' ? 'reviewer' : 'author'}, say: Said why.}`, ...(status === 'reopened' ? ['      - {by: reviewer, say: Said what is still open.}'] : [])]),
];

test('it says what waits and what is wrong elsewhere, and applies all the same', () => {
  const body = 'add:\n  apps/app-worker:\n    name: Worker\n    in: system-shop\n    kind: worker\nupdate:\n  systems/system-shop:\n    description: Sells things online and by post.\n';
  const review = file('reviews/review-a', `read: "${markOf(body)}"`, 'points:', ...['open', 'fixed', 'declined', 'reopened', 'closed'].flatMap((status) => [`  point-${status}:`, `    name: A point that is ${status}`, ...point(status)]), '  point-note:', '    name: A note', ...point('open', 'note'));
  const model = [
    ...SHOP,
    review,
    file('stores/store-broken', 'name: Broken', 'in: system-shop'),
    file('rules/rule-orders-by-the-api', 'kind: shape', 'name: The orders are written only by the API', 'each: {to: {id: store-orders}, access: [write, read-write]}', 'must: {from: {id: app-api}}'),
    // Another open change: it adds the same record, and writes the same key otherwise.
    file('changes/change-other', 'name: Other', 'prompt: Make it otherwise.', 'add:', '  apps/app-worker:', '    name: Worker', '    in: system-shop', '    kind: worker', 'update:', '  systems/system-shop:', '    description: Sells things in shops.'),
  ];
  const done = applied(withChange(body, model));
  expect(done.warnings.map((problem) => problem.rule)).toEqual(['change-same-key']);
  expect(done.said).toEqual([
    'Review: 1 block open, 1 fixed and not read again, 2 wait for the person. 1 advisory note open.',
    'The model has 1 error of its own: `seefore check` lists it.',
    'With them, the rules of `rules/` are not all judged with this change.',
    'The check now faults `changes/change-other`: 1 error.',
  ]);
  expect(written(done, 'systems/system-shop.yaml')).toBe('name: Shop\ndescription: Sells things online and by post.\n');
  // With no review, and nothing wrong elsewhere, it says that there is no review and no more.
  expect(applied(withChange(body)).said).toEqual(['Review: none.']);
  expect(applied(withChange(body, [...SHOP, file('reviews/review-a', `read: "${markOf(body)}"`, 'points:', '  point-note:', '    name: A note', ...point('open', 'note'))])).said).toEqual(['Review: no action required. 1 advisory note open.']);
});

test('a fixed note is fixed and not read again, as a fixed block is; the word "block" goes with the first count of blocks, and a note that is open or declined waits for nobody', () => {
  const body = 'remove:\n  - stores/store-old\n';
  /** What it says of a review whose points are in these statuses, each with its severity. */
  const said = (...points: [string, string][]) =>
    applied(withChange(body, [...SHOP, file('reviews/review-a', `read: "${markOf(body)}"`, 'points:', ...points.flatMap(([status, severity], index) => [`  point-${index}:`, `    name: Point ${index}`, ...point(status, severity)]))])).said;
  expect(said(['fixed', 'note'])).toEqual(['Review: 1 fixed and not read again.']);
  expect(said(['fixed', 'note'], ['fixed', 'block'], ['declined', 'block'])).toEqual(['Review: 2 fixed and not read again, 1 block waits for the person.']);
  expect(said(['open', 'block'], ['fixed', 'note'])).toEqual(['Review: 1 block open, 1 fixed and not read again.']);
  expect(said(['open', 'note'], ['declined', 'note'], ['closed', 'block'])).toEqual(['Review: no action required. 1 advisory note open.']);
});

test('it says when the review read the change before it moved, after its line of the review', () => {
  const body = 'remove:\n  - stores/store-old\n';
  expect(applied(withChange(body, [...SHOP, file('reviews/review-a', 'read: "3f9a0c21"')])).said).toEqual(['Review: another reading needed.', `The review read the change as \`3f9a0c21\`; it is \`${markOf(body)}\` now.`]);
  expect(applied(withChange(body, [...SHOP, file('reviews/review-a', `read: "${markOf(body)}"`)])).said).toEqual(['Review: nothing open.']);
});

test('a record in braces and a file with carriage returns are written by the library, which is said of a file that was there; a file with no line break at its end gets one', () => {
  const body = 'add:\n  apps/app-worker: {name: Worker, in: system-shop, kind: worker}\nupdate:\n  apps/app-api: {name: Order API}\n  systems/system-shop:\n    name: The shop\n  people/person-customer:\n    description: Buys things.\n';
  const model = SHOP.map((each) =>
    each.path === 'systems/system-shop.yaml' ? { ...each, text: each.text.replaceAll('\n', '\r\n') } : each.path === 'people/person-customer.yaml' ? { ...each, text: each.text.trimEnd() } : each,
  );
  const files = withChange(body, model);
  const done = applied(files);
  expect(done.whole).toEqual(['apps/app-worker.yaml', 'apps/app-api.yaml', 'systems/system-shop.yaml']);
  expect(done.said).toEqual([
    'Review: none.',
    "`apps/app-api.yaml` is written anew, since its lines could not be moved: its layout is the library's.",
    "`systems/system-shop.yaml` is written anew, since its lines could not be moved: its layout is the library's.",
  ]);
  expect(written(done, 'apps/app-worker.yaml')).toBe('name: Worker\nin: system-shop\nkind: worker\n');
  // The library writes a whole file: the folded text is unfolded.
  expect(written(done, 'apps/app-api.yaml')).toBe('name: Order API\nin: system-shop\ndescription: Takes the orders and keeps them.\nkind: service\ntechnology:\n  - tech-go\n');
  expect(written(done, 'systems/system-shop.yaml')).toBe('name: The shop\ndescription: Sells things online.\n');
  expect(written(done, 'people/person-customer.yaml')).toBe('name: Customer\ndescription: Buys things.\n');
  // Each reads back as the check laid it.
  const laid = readModel(files).laid?.[0]?.records ?? [];
  expect(laid).toHaveLength(4);
  for (const record of laid) expect(done.after.records.find((each) => each.file === record.file)?.fields).toEqual(record.fields);
});

test('the example change of the guide applies, and the check is clean afterwards with the change decided', () => {
  const files = [{ path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' }, ...Object.values(EXAMPLES).map((example) => ({ path: example.path, text: `${example.text}\n` }))];
  const done = applied(files, 'change-api-on-node');
  expect(done.lines).toEqual(['+ technologies/tech-node', '~ apps/app-order-api: technology']);
  expect(done.warnings).toEqual([]);
  expect(done.said).toEqual(['Review: nothing open.']);
  expect(done.whole).toEqual([]);
  expect(written(done, 'apps/app-order-api.yaml')).toBe('name: Order API\nin: system-shop\nkind: service\ntechnology: [tech-node]\nrepository: repo-shop\ndescription: Takes the orders that customers place, and keeps them.\n');
  expect(written(done, 'technologies/tech-node.yaml')).toBe('name: Node.js\ndescription: The runtime the services of the shop run on.\n');
  // The model as it is afterwards is the one the files give, with no problem, and the change is laid no more.
  const after = readModel([...files.filter((each) => !done.written.some((one) => one.path === each.path) && each.path !== done.change.path), ...done.written, done.change]);
  expect(after).toEqual(done.after);
  expect(after.problems).toEqual([]);
  expect(after.laid).toEqual([]);
  expect(after.records.find((each) => each.kind === 'changes')?.fields.status).toBe('applied');
});

test('two changes can add different members to a group without editing its record', () => {
  const shop = [...SHOP, file('groups/group-order', 'name: Ordering', 'in: app-api')];
  const a = withChange('add:\n  components/component-a: {name: Checkout, in: group-order}\n', shop);
  const files = withChange('add:\n  components/component-b: {name: Fulfilment, in: group-order}\n', a, 'change-b');
  expect(faults(readModel(files).problems)).toEqual([]);
  const first = applied(files);
  expect(first.written.map((f) => f.path)).toEqual(['components/component-a.yaml']);
  const second = applied([...files.filter((f) => f.path !== first.change.path), ...first.written, first.change], 'change-b');
  expect(second.written.map((f) => f.path)).toEqual(['components/component-b.yaml']);
  expect(second.after.records.filter((r) => r.fields.in === 'group-order').map((r) => r.id).sort()).toEqual(['component-a', 'component-b']);
});
