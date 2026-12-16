// The verbs that read and write a model, run as the command runs them: list, guide, rename,
// remove and apply, on the shop of the guide's examples written as a folder, and what each prints.
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { EXAMPLES, RECIPES_OF } from '../src/model/guide.ts';
import { readRenameOptions, recipePatternLines, run } from '../src/server/command.ts';
import { listFiles, readFolder } from '../src/server/files.ts';
import { RECIPES, recipe, sources } from './golden.ts';

/** The lines the command prints, to either stream, and how it ends, run from a folder. */
async function runIn(cwd: string, ...args: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, cwd, { out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out, err };
}

/** A new folder that holds the files given, each path to its text. */
async function folderOf(files: Record<string, string>): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-verbs-'));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  return folder;
}

/** The shop of the guide's examples: one record per folder with no problem, an open change among them. */
const shop = () => folderOf({ 'seefore.yaml': 'format: 3\nname: Shop\n', ...Object.fromEntries(Object.values(EXAMPLES).map((example) => [example.path, `${example.text}\n`])) });

test('list prints one line a record, those of a folder, those near one, the model with a change, and the changes', async () => {
  const folder = await shop();
  const all = await runIn(folder, 'list');
  expect(all.code).toBe(0);
  expect(all.out).toContain('apps/app-order-api  Order API  in system-shop  service');
  expect(all.out).toContain('connections/connection-checkout-orders  Saves the order  component-checkout -> resource-order-table');
  expect(all.out).toContain('flows/flow-save-order  Save the order  at component-checkout  create connection-checkout-orders [data-order]  ok sets data-order.status=placed  full sets data-order.status=refused');
  expect((await runIn(folder, 'list', 'stores', 'technologies')).out).toEqual(['stores/store-orders  Orders  in system-shop  database', 'technologies/tech-postgres  PostgreSQL']);
  expect((await runIn(folder, 'list', '--near=tech-postgres')).out).toEqual(['technologies/tech-postgres  PostgreSQL', 'named by:', '  stores/store-orders  Orders  in system-shop  database']);
  expect((await runIn(folder, 'list', 'apps', 'technologies', '--change=change-api-on-node')).out).toEqual(['~ apps/app-order-api  Order API  in system-shop  service', '+ technologies/tech-node  Node.js', '  technologies/tech-postgres  PostgreSQL']);
  expect((await runIn(folder, 'list', 'changes')).out).toEqual(['changes/change-api-on-node  Say what the Order API runs on  nothing open  0c2350df']);
  // What is not there gives 1 and one line.
  for (const args of [['list', 'drafts'], ['list', '--near=app-nothing'], ['list', '--change=change-nothing'], ['list', '--colour']]) {
    const wrong = await runIn(folder, ...args);
    expect([wrong.code, wrong.out, wrong.err.length], args.join(' ')).toEqual([1, [], 1]);
  }
  await rm(folder, { recursive: true, force: true });
});

test('every verb takes the value of an option after a space as after =, and says the same', async () => {
  const folder = await shop();
  const list = `${folder}-list.txt`;
  await writeFile(list, 'store-orders store-orderbook\n');
  const before = await listFiles(folder);
  // Each from another folder, with its model given by --workdir too; the dry runs write nothing.
  for (const [spaced, joined] of [
    [['list', '--near', 'tech-postgres'], ['list', '--near=tech-postgres']],
    [['list', 'apps', '--change', 'change-api-on-node'], ['list', 'apps', '--change=change-api-on-node']],
    [['rename', '--list', list, '--dry-run'], ['rename', `--list=${list}`, '--dry-run']],
    [['remove', '--dry-run', 'context-one-region'], ['remove', '--dry-run', 'context-one-region']],
    [['apply', 'change-api-on-node', '--dry-run'], ['apply', 'change-api-on-node', '--dry-run']],
  ]) {
    const said = await runIn(tmpdir(), ...spaced, '--workdir', folder);
    expect(said.code, spaced.join(' ')).toBe(0);
    expect(said, spaced.join(' ')).toEqual(await runIn(tmpdir(), ...joined, `--workdir=${folder}`));
  }
  expect(await listFiles(folder)).toEqual(before);
  expect(await runIn(folder, 'list', '--near')).toEqual({ code: 1, out: [], err: ['seefore: give --near a value, as in --near=<id>'] });
  await rm(folder, { recursive: true, force: true });
  await rm(list);
});

test('list says so when there is nothing to list, so that an empty model is told from one that is not there, and names a file it could not list', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-'));
  const none = await runIn(folder, 'list');
  expect([none.code, none.out, none.err.length]).toEqual([1, [], 1]);
  expect((await runIn(folder, 'init', '--name=Shop')).code).toBe(0);
  expect(await runIn(folder, 'list')).toEqual({ code: 0, out: ['No records yet.'], err: [] });
  expect(await runIn(folder, 'list', 'apps')).toEqual({ code: 0, out: ['No records yet.'], err: [] });
  expect(await runIn(folder, 'list', 'changes')).toEqual({ code: 0, out: ['No changes yet.'], err: [] });
  await writeFile(join(folder, 'architecture/seefore.yaml'), 'format: 3\nname: Shop\n');
  await mkdir(join(folder, 'architecture/stores'));
  await writeFile(join(folder, 'architecture/stores/store-broken.yaml'), 'name: Pg: the database\n');
  expect((await runIn(folder, 'list', 'stores')).out).toEqual(['Not listed, since it has an error: stores/store-broken.yaml. `seefore check` says what.']);
  // A faulty review, or change, is no record that `list` lists: with no folder named it is not said.
  await mkdir(join(folder, 'architecture/reviews'));
  await writeFile(join(folder, 'architecture/reviews/review-gone.yaml'), 'read: "12345678"\n');
  expect((await runIn(folder, 'list')).out).toEqual(['Not listed, since it has an error: stores/store-broken.yaml. `seefore check` says what.']);
  await rm(folder, { recursive: true, force: true });
});

test('following namedBy through the hidden worker scenario finds both callers and flags an unreadable connection', async () => {
  const { records } = recipe('a-job-that-runs-again-later.md');
  const folder = await folderOf(Object.fromEntries(sources(records).map(({ path, text }) => [path, text])));
  try {
    const near = async (id: string) => {
      const { code, out } = await runIn(folder, 'list', `--near=${id}`, '--json');
      expect(code).toBe(0);
      return JSON.parse(out[0]) as { namedBy: { id: string }[]; notListed: string[] };
    };
    const flow = await near('flow-save-recovery');
    expect(flow.notListed).toEqual([]);
    expect(flow.namedBy.map((record) => record.id)).toEqual(['scenario-dispatch-job']);
    const callers = await near(flow.namedBy[0].id);
    expect(callers.namedBy.map((record) => record.id).sort()).toEqual(['scenario-first-run', 'scenario-later-run']);
    const file = 'connections/connection-worker-jobs.yaml';
    await writeFile(join(folder, file), 'data: [unclosed');
    expect((await near('flow-save-recovery')).notListed).toEqual([file]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('guide prints the words of the format for a folder and for a skill, and the topics with none', async () => {
  const apps = await runIn(process.cwd(), 'guide', 'apps');
  expect(apps.code).toBe(0);
  expect(apps.out[0]).toBe('# apps: one app a file');
  expect(apps.out).toContain('  repository (may be left out)');
  const model = await runIn(process.cwd(), 'guide', 'model');
  expect(model.out.filter((line) => line.startsWith('# ')).map((line) => line.split(':')[0])).toEqual(['# people', '# systems', '# groups', '# apps', '# components', '# stores', '# resources', '# connections', '# technologies', '# repositories']);
  expect((await runIn(process.cwd(), 'guide')).out).toContain('  answer        changes and reviews');
  for (const args of [['guide', 'nothing'], ['guide', 'format-3'], ['guide', 'apps', 'stores'], ['guide', '--all']]) {
    const wrong = await runIn(process.cwd(), ...args);
    expect([wrong.code, wrong.out, wrong.err.length], args.join(' ')).toEqual([1, [], 1]);
  }
});

test('rename rewrites the folder, moves the files and prints a file a line; a dry run lists proposed edits and writes nothing', async () => {
  const folder = await shop();
  const before = await listFiles(folder);
  const dry = await runIn(folder, 'rename', '--dry-run', 'store-orders', 'store-orderbook');
  expect(dry.code).toBe(0);
  expect(dry.out.at(-1)).toBe('A dry run: nothing is written.');
  expect(await listFiles(folder)).toEqual(before);
  const ran = await runIn(folder, 'rename', 'store-orders', 'store-orderbook');
  expect(dry.out.at(-2)).toBe('1 record would be renamed, 1 place rewritten in 2 files.');
  expect(ran).toMatchObject({ code: 0, err: [] });
  expect(ran.out.slice(0, -1)).toEqual(dry.out.slice(0, -2));
  expect(ran.out).toEqual(['store-orders -> store-orderbook', 'resources/resource-order-table.yaml: 1 place', 'stores/store-orders.yaml -> stores/store-orderbook.yaml', '1 record renamed, 1 place rewritten in 2 files.']);
  expect(await readFile(join(folder, 'resources/resource-order-table.yaml'), 'utf8')).toContain('in: store-orderbook\n');
  // The model reads as it did: with no problem, its change laid with nothing new.
  expect((await readFolder(folder)).problems).toEqual([]);
  await rm(folder, { recursive: true, force: true });
});

test('rename takes a list from a file; a refusal prints its lines, gives 1 and writes nothing', async () => {
  const folder = await shop();
  const list = join(folder, '..', `${folder.split('/').pop()}-list.txt`);
  await writeFile(list, 'component-checkout component-till\nresource-order-table resource-orders\n');
  const ran = await runIn(folder, 'rename', `--list=${list}`);
  expect(ran.code).toBe(0);
  expect(ran.out).toContain('connection-checkout-orders -> connection-till-orders, with its end component-checkout');
  expect((await readFolder(folder)).problems).toEqual([]);
  const before = await listFiles(folder);
  expect(await runIn(folder, 'rename', 'component-till', 'store-orders')).toEqual({
    code: 1,
    out: [],
    err: ['seefore: `component-till` belongs to `components`, but `store-orders` belongs to `stores`. A rename must keep the record in its folder. Use an id starting with `component-`.', 'seefore: nothing is renamed'],
  });
  expect((await runIn(folder, 'rename', 'component-till', 'component-orders')).err).toEqual([]);
  expect(await runIn(folder, 'rename', 'component-orders', 'resource-orders')).toEqual({ code: 1, out: [], err: ['seefore: `component-orders` belongs to `components`, but `resource-orders` belongs to `resources`. A rename must keep the record in its folder. Use an id starting with `component-`.', 'seefore: nothing is renamed'] });
  expect((await listFiles(folder)).length).toBe(before.length);
  expect((await runIn(folder, 'rename', 'app-order-api')).err).toEqual(['seefore: run it as "seefore rename <old> <new> [--workdir=<dir>] [--dry-run]" or "seefore rename --list=<file> [--workdir=<dir>] [--dry-run]"']);
  expect((await runIn(folder, 'rename', '--list=nowhere.txt')).err).toEqual(['seefore: cannot read the list "nowhere.txt"']);
  await rm(folder, { recursive: true, force: true });
});

test.each([1, 2])('rename and apply refuse format %i and write nothing', async (format) => {
  const folder = await folderOf({
    'seefore.yaml': `format: ${format}\nname: Shop\n`,
    'people/person-customer.yaml': 'name: Customer\n',
    'connections/connection-customer-orders.yaml': 'from: person-customer\nto: store-orders\n',
    'flows/flow-order.yaml': 'name: Order\ndoes: connection-customer-orders\n',
    'changes/change-a.yaml': 'name: A\nprompt: B\nupdate:\n  people/person-customer:\n    name: Buyer\n',
  });
  const before = await listFiles(folder);
  const refused = expect.stringContaining(`This model uses format ${format}. This Seefore reads format 3. Rewrite the earlier model`);
  for (const dry of [['--dry-run'], []]) expect(await runIn(folder, 'rename', 'connection-customer-orders', 'connection-customer-checkout', ...dry)).toEqual({ code: 1, out: [], err: [refused, 'seefore: nothing is renamed'] });
  expect((await runIn(folder, 'apply', 'change-a', '--dry-run')).err[0]).toEqual(refused);
  expect(await listFiles(folder)).toEqual(before);
  expect(await readFile(join(folder, 'flows/flow-order.yaml'), 'utf8')).toBe('name: Order\ndoes: connection-customer-orders\n');
  await rm(folder, { recursive: true, force: true });
});

test('the options of rename read right and wrong', () => {
  expect(readRenameOptions(['rename', 'app-api', 'app-backend'], '/here')).toEqual({ workdir: '/here', dryRun: false, ids: ['app-api', 'app-backend'] });
  expect(readRenameOptions(['--dry-run', 'rename', '--list=names.txt', '--workdir=shop'], '/here')).toEqual({ workdir: 'shop', dryRun: true, ids: [], list: 'names.txt' });
  expect(readRenameOptions(['rename', 'a', 'b', '--list=names.txt'], '/here')).toEqual({ error: 'give "<old> <new>" or "--list=<file>", not both' });
  expect(readRenameOptions(['rename', 'a', 'b', '--json'], '/here')).toEqual({ error: '"--json" does not go with "rename"' });
});

test('remove takes records away, and refuses while a record that stays names one of them; a dry run says what would go', async () => {
  const folder = await shop();
  const refused = await runIn(folder, 'remove', 'tech-postgres');
  expect(refused).toEqual({ code: 1, out: [], err: ['seefore: `tech-postgres` stays: stores/store-orders.yaml:4:14 names it', 'seefore: remove what names it in the same call, or change it first', 'seefore: nothing is removed'] });
  expect((await runIn(folder, 'remove', 'context-one-region', '--dry-run')).out).toEqual(['context/context-one-region.yaml', '1 record would be removed.', 'A dry run: nothing is removed.']);
  expect(existsSync(join(folder, 'context/context-one-region.yaml'))).toBe(true);
  expect(await runIn(folder, 'remove', 'context-one-region')).toEqual({ code: 0, out: ['context/context-one-region.yaml', '1 record removed.'], err: [] });
  expect(existsSync(join(folder, 'context/context-one-region.yaml'))).toBe(false);
  expect((await runIn(folder, 'remove', 'app-web')).err).toEqual(['seefore: there is no record `app-web`', 'seefore: nothing is removed']);
  await rm(folder, { recursive: true, force: true });
});

test("apply lays the guide's change onto the files and marks it applied, after a dry run that writes nothing; check is clean afterwards", async () => {
  const folder = await shop();
  const change = await readFile(join(folder, 'changes/change-api-on-node.yaml'), 'utf8');
  const lines = ['+ technologies/tech-node', '~ apps/app-order-api: technology', 'Review: nothing open.'];
  const after = `${Object.keys(EXAMPLES).length + 1} records read. No problem.`;
  const before = await listFiles(folder);
  // While the change is open the check says that it laid it: a clean check else does not show that a change was held.
  expect((await runIn(folder, 'check')).out.slice(0, 3)).toEqual([`${Object.keys(EXAMPLES).length} records read. No problem.`, '16 model records, 1 change, 1 review.', 'Open changes: 1, each laid over the model alone and held with it.']);
  const dry = await runIn(folder, 'apply', 'change-api-on-node', '--dry-run');
  expect(dry).toEqual({ code: 0, out: [...lines, 'Would apply: 1 added, 1 updated, 0 removed.', after, 'A dry run: nothing is written.'], err: [] });
  expect(await listFiles(folder)).toEqual(before);
  expect(await runIn(folder, 'apply', 'change-api-on-node')).toEqual({ code: 0, out: [...lines, 'Applied: 1 added, 1 updated, 0 removed. `status: applied` is written.', after], err: [] });
  expect(await readFile(join(folder, 'changes/change-api-on-node.yaml'), 'utf8')).toBe(`${change}status: applied\n`);
  expect(await readFile(join(folder, 'technologies/tech-node.yaml'), 'utf8')).toBe('name: Node.js\ndescription: The runtime the services of the shop run on.\n');
  const checked = await runIn(folder, 'check');
  expect([checked.code, checked.out[0]]).toEqual([0, after]);
  // Once applied, it is refused; so is a change the check faults, with each error as the check prints it.
  expect(await runIn(folder, 'apply', 'change-api-on-node')).toEqual({ code: 1, out: [], err: ['seefore: `changes/change-api-on-node` is applied already.', 'seefore: nothing is applied'] });
  await writeFile(join(folder, 'changes/change-more.yaml'), 'name: More\nprompt: Copy more.\nupdate:\n  stores/store-copies:\n    kind: database\n');
  const faulted = await runIn(folder, 'apply', 'change-more');
  expect(faulted.code).toBe(1);
  expect(faulted.err[0]).toBe('seefore: Cannot apply `changes/change-more`:');
  expect(faulted.err[1]).toMatch(/^changes\/change-more\.yaml:4:3: error: `update` names `stores\/store-copies`/);
  expect(faulted.err.at(-1)).toBe('seefore: nothing is applied');
  expect((await runIn(folder, 'apply')).err).toEqual(['seefore: run it as "seefore apply <change> [--workdir=<dir>] [--dry-run]"']);
  expect((await runIn(folder, 'apply', 'change-more', '--json')).err).toEqual(['seefore: unknown option "--json"']);
  await rm(folder, { recursive: true, force: true });
});

test('guide recipes lists the recipes, a line each with what it shows, and guide <recipe> prints one whole: the examples the skills follow', async () => {
  const recipes = await runIn(process.cwd(), 'guide', 'recipes');
  expect(recipes.code).toBe(0);
  expect(recipes.out[0]).toMatch(/^seefore guide <recipe>: /);
  expect(recipes.out).toContainEqual(expect.stringMatching(/^ {2}a-lost-reply +Trying again, and finding out what the first try did$/));
  const listed = recipes.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(/\s+/)[0]);
  expect(listed.sort()).toEqual([...new Set(Object.values(RECIPES_OF).flat())].sort());
  const one = await runIn(process.cwd(), 'guide', 'a-lost-reply');
  expect([one.code, one.out[0]]).toEqual([0, '# A lost reply']);
  expect(one.out).toContain('expect:');
  expect(await runIn(process.cwd(), 'guide', 'a-lost-reply.md')).toEqual(one);
  expect((await runIn(process.cwd(), 'guide', '../a-lost-reply.md')).code).toBe(1);
  expect(recipes.out.join(' ')).toContain('ending-asks-nothing');
  expect((await runIn(process.cwd(), 'guide')).out.at(-1)).toBe('Recipes, common situations written in the format: `seefore guide recipes`.');
});

test('a pattern can have a padded empty cell or point to several recipes in order', () => {
  const table = [
    '| Problem | Approach | Recipe |',
    '| :--- | :--- | :--- |',
    '|   In memory  | A store inside the app |     |',
    '| A batch | Follow one item | [Choose a way](many-of-one-kind.md), [Retry](a-batch-tried-again-whole.md) |',
  ];
  expect(recipePatternLines(table.join('\n'))).toEqual([
    '- In memory — A store inside the app',
    '- A batch — Follow one item (many-of-one-kind, a-batch-tried-again-whole)',
  ]);
});

test('guide recipes prints every pattern with its runnable recipes in order and names the limits of a walk', async () => {
  const index = await readFile(join(RECIPES, 'README.md'), 'utf8');
  const table = index.split('| Said to be impossible | How it is said | Recipe |')[1].trim().split(/\r?\n\r?\n/)[0];
  const rows = table.split('\n').slice(1);
  const { out } = await runIn(process.cwd(), 'guide', 'recipes');
  const patterns = out.slice(out.indexOf('Said to be impossible, and how it is said') + 1, out.indexOf('What seefore leaves out')).filter(Boolean);
  expect(patterns).toHaveLength(rows.length);
  for (const [i, row] of rows.entries()) {
    const [, problem, approach, links] = row.split('|');
    const names = [...links.matchAll(/\]\(([^)]+)\.md\)/g)].map(([, name]) => name);
    expect(patterns[i]).toBe(`- ${problem.trim()} — ${approach.trim()}${names.length ? ` (${names.join(', ')})` : ''}`);
    for (const name of names) expect((await runIn(process.cwd(), 'guide', name)).code, name).toBe(0);
  }
  // Keep the key recommendations even if a row is removed from the index.
  for (const [problem, name] of [
    ['race', 'one-against-another'],
    ['batch', 'many-of-one-kind'],
    ['Compensation', 'a-rollback-that-two-journeys-run'],
    ['outside actor', 'a-code-sent-back'],
    ['answer was lost', 'work-done-and-the-answer-lost'],
  ]) {
    const line = patterns.find((line) => line.includes(problem));
    expect(line?.match(/\(([^)]+)\)$/)?.[1].split(', ')).toContain(name);
  }
  expect(patterns).toContainEqual(expect.stringContaining('A store inside the app'));
  expect(out).toContain('- seefore never walks interleavings.');
  expect(out).toContain('- A journey holds one of each Data.');
  for (const section of ['Test concurrent work in the owning system', 'Test quantities, time and identity in the application']) {
    const body = index.split('### ' + section)[1].split('### ')[0].trim();
    expect(out.join('\n')).toContain(body);
  }
  expect(out).toContain('- A journey has no clock, no number and one value of each fact.');
});

test('each retry recipe points to the command for the other', async () => {
  const retry = 'a-retry-that-runs-out';
  const worker = 'a-job-that-runs-again-later';
  for (const [topic, other] of [[retry, worker], [worker, retry]]) {
    const guide = await runIn(process.cwd(), 'guide', topic);
    expect(guide.code).toBe(0);
    expect(guide.out).toContainEqual(expect.stringContaining(`\`seefore guide ${other}\``));
  }
});

test('list near a group shows the owner and member, and remove keeps the group while it has a member', async () => {
  const folder = await shop();
  try {
    const near = await runIn(folder, 'list', '--near=group-ordering');
    expect(near.code).toBe(0);
    expect(near.out.join('\n')).toContain('apps/app-order-api');
    expect(near.out.join('\n')).toContain('components/component-checkout');
    const refused = await runIn(folder, 'remove', 'group-ordering');
    expect(refused.code).toBe(1);
    expect(refused.err.join('\n')).toContain('components/component-checkout.yaml');
    expect(existsSync(join(folder, 'groups/group-ordering.yaml'))).toBe(true);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('list distinguishes a bad marker, unreadable records and empty folders', async () => {
  const folder = await folderOf({
    'seefore.yaml': 'format: 2\nname: Shop\n',
    'changes/change-bad.yaml': 'name: [',
    'flows/flow-tidy.yaml': 'name: [',
    'systems/system-shop.yaml': 'name: Shop\n',
  });
  for (const scope of [[], ['changes'], ['scenarios']]) {
    const result = await runIn(folder, 'list', ...scope, '--json');
    expect(result.code).toBe(1);
    expect(JSON.parse(result.out[0]!)).toEqual({ error: expect.objectContaining({ rule: 'marker-format', message: expect.stringMatching(/format 2.*format 3/) }) });
    expect((await runIn(folder, 'list', ...scope)).err.join()).toContain('marker-format');
  }
  await writeFile(join(folder, 'seefore.yaml'), 'format: 3\nname: Shop\n');
  expect(JSON.parse((await runIn(folder, 'list', 'changes', '--json')).out[0]!)).toMatchObject({ changes: [], notListed: ['changes/change-bad.yaml'] });
  expect((await runIn(folder, 'list', 'changes')).out).toEqual([expect.stringContaining('changes/change-bad.yaml')]);
  expect((await runIn(folder, 'list', '--near=flow-tidy')).err.join()).toContain('flows/flow-tidy.yaml');
  await rm(folder, { recursive: true, force: true });
});

test('guide rules explains permission checks and the store verbs that count as arrivals', async () => {
  const text = (await runIn(process.cwd(), 'guide', 'rules')).out.join(' ').replace(/\s+/g, ' ');
  expect(text).toMatch(/never.*without by.*permission.*both non-person ends/);
  expect(text).toMatch(/outside: app-client.*must.*store or resource/);
  expect(text).toMatch(/store.*omitting by.*create and update.*by: delete/);
});
