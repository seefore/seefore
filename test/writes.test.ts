// What the commands that write may touch: `remove` takes records alone, never a change or a
// review, and nothing while the marker does not read; and no command writes through a link, where
// a name differs only by case, or where a file came after the look.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, stat, mkdir, mkdtemp, readFile, readdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { baseMark } from '../src/model/change.ts';
import { changeMark } from '../src/model/mark.ts';
import type { SourceFile } from '../src/model/read.ts';
import { removeRecords } from '../src/model/remove.ts';
import { renameRecords } from '../src/model/rename.ts';
import { run } from '../src/server/command.ts';
import { withModelLock, blockedWrites, writeApplied, writeRenamed } from '../src/server/files.ts';
import { enteringModel, sources as recordFiles } from './golden.ts';

/** A small shop: the API writes the orders, and a clerk whom nothing names. */
const SHOP: Record<string, string> = {
  'seefore.yaml': 'format: 3\nname: Shop\n',
  'systems/system-shop.yaml': 'name: Shop\n',
  'apps/app-api.yaml': 'name: API\nin: system-shop\nkind: service\n',
  'stores/store-orders.yaml': 'name: Orders\nin: system-shop\nkind: database\n',
  'people/person-clerk.yaml': 'name: Clerk\n',
  'connections/connection-api-orders.yaml': 'from: app-api\nto: store-orders\naccess: write\n',
};
const sources = (files: Record<string, string>): SourceFile[] => Object.entries(files).map(([path, text]) => ({ path, text }));

/** An open change that has the clerk call the API, and its review, which is about the orders. */
const BY_CLERK = 'name: The clerk calls the API\nprompt: Let the clerk type in orders.\nadd:\n  connections/connection-clerk-api: {from: person-clerk, to: app-api}\n';
const CHANGED: Record<string, string> = {
  ...SHOP,
  'changes/change-by-clerk.yaml': BY_CLERK,
  'reviews/review-by-clerk.yaml': `read: "${changeMark(parse(BY_CLERK))}"\npoints:\n  where-kept:\n    name: Nothing says where a typed order goes\n    severity: note\n    about: [stores/store-orders]\n    finding: The orders the clerk types are kept nowhere the change says.\n`,
};

/** A new folder that holds the files given. */
async function folderOf(files: Record<string, string>): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-writes-'));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  return folder;
}

/** Every file under a folder with its text, at any depth: what a refused call must leave as it was. */
async function everything(folder: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) await walk(join(dir, entry.name), `${prefix}${entry.name}/`);
      else if (entry.isFile()) found[prefix + entry.name] = await readFile(join(dir, entry.name), 'utf8');
      else found[prefix + entry.name] = '(a link)';
    }
  };
  await walk(folder, '');
  return found;
}

/** The lines the command prints in a folder, to either stream, and how it ends. */
async function runIn(folder: string, ...args: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run([...args, `--workdir=${folder}`], '/here', { out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out, err };
}

test('remove takes no file that is not a record: not at the root of a project, nor below it, nor deeper in a folder of the model', async () => {
  const folder = await folderOf({ ...SHOP, 'docker-compose.yml': 'services: {}\n', 'k8s/deploy.yaml': 'kind: Deployment\n', 'apps/charts/app-deep.yaml': 'name: Deep\n' });
  const before = await everything(folder);
  expect(await runIn(folder, 'remove', 'docker-compose', 'deploy')).toEqual({ code: 1, out: [], err: ['seefore: there is no record `docker-compose`', 'seefore: there is no record `deploy`', 'seefore: nothing is removed'] });
  for (const name of ['k8s/deploy', 'k8s/deploy.yaml', 'docker-compose.yml', 'app-deep', 'apps/charts/app-deep', 'seefore', 'seefore.yaml'])
    expect((await runIn(folder, 'remove', name)).err).toEqual([`seefore: there is no record \`${name}\``, 'seefore: nothing is removed']);
  // One name that is no record stops the whole call, though the other is one.
  expect((await runIn(folder, 'remove', 'person-clerk', 'deploy')).code).toBe(1);
  expect(await everything(folder)).toEqual(before);
  // A record goes as before, and nothing else with it.
  expect(await runIn(folder, 'remove', 'person-clerk')).toEqual({ code: 0, out: ['people/person-clerk.yaml', '1 record removed.'], err: [] });
  const { 'people/person-clerk.yaml': _gone, ...rest } = before;
  expect(await everything(folder)).toEqual(rest);
});

test('remove takes neither a change nor its review, by any name, and says what keeps a record', async () => {
  const folder = await folderOf(CHANGED);
  const before = await everything(folder);
  // The clerk is named by an open change: the hint is to decide the change, not to remove it.
  const alone = await runIn(folder, 'remove', 'person-clerk');
  expect(alone.code).toBe(1);
  expect(alone.err[0]).toMatch(/^seefore: `person-clerk` stays: changes\/change-by-clerk\.yaml:\d+:\d+ names it$/);
  expect(alone.err.slice(1)).toEqual(['seefore: an open change or its review names it: decide the change first', 'seefore: nothing is removed']);
  expect(await runIn(folder, 'remove', 'person-clerk', 'changes/change-by-clerk', 'reviews/review-by-clerk')).toEqual({
    code: 1,
    out: [],
    err: [
      'seefore: `changes/change-by-clerk` is a change, and `remove` takes records of the model alone. A change ends when it is applied or rejected.',
      'seefore: `reviews/review-by-clerk` is a review, and `remove` takes records of the model alone. A review stays with its change.',
      'seefore: nothing is removed',
    ],
  });
  expect((await runIn(folder, 'remove', 'change-by-clerk', '--dry-run')).err[0]).toMatch(/is a change/);
  // A store that a record names and that the review names gets both hints.
  const store = await runIn(folder, 'remove', 'store-orders');
  expect(store.err.slice(-3)).toEqual(['seefore: remove what names it in the same call, or change it first', 'seefore: an open change or its review names it: decide the change first', 'seefore: nothing is removed']);
  expect(await everything(folder)).toEqual(before);
});

test('a name with no ending is a `.yaml` file, a name with its ending is that very file, and one id in two folders is named with its folder', () => {
  const files = sources({ ...SHOP, 'apps/app-test.yaml': 'name: Test\nin: system-shop\nkind: job\n', 'apps/app-odd.yml': 'name: Odd\nin: system-shop\nkind: job\n', 'stores/app-test.yaml': 'name: Misplaced\nin: system-shop\nkind: kv\n' });
  const one = files.filter((file) => file.path !== 'stores/app-test.yaml');
  // The ending typed is the ending meant: `.yml` does not take the `.yaml` file.
  expect(removeRecords(one, ['apps/app-test.yml'])).toEqual({ refusals: ['there is no record `apps/app-test.yml`'] });
  for (const name of ['app-test', 'apps/app-test', 'app-test.yaml', 'apps/app-test.yaml']) expect(removeRecords(one, [name])).toEqual({ files: ['apps/app-test.yaml'] });
  // A file that the check faults for its ending goes by its whole name alone.
  expect(removeRecords(one, ['app-odd'])).toEqual({ refusals: ['there is no record `app-odd`'] });
  for (const name of ['app-odd.yml', 'apps/app-odd.yml']) expect(removeRecords(one, [name])).toEqual({ files: ['apps/app-odd.yml'] });
  expect(removeRecords(files, ['app-test'])).toEqual({ refusals: ['2 records have the id `app-test`: `apps/app-test`, `stores/app-test`. Name one with its folder, as `apps/app-test`.'] });
  expect(removeRecords(files, ['stores/app-test'])).toEqual({ files: ['stores/app-test.yaml'] });
});

test('nothing is removed while the marker does not read, since nothing that names a record would be seen', () => {
  const named = { ...SHOP, 'connections/connection-clerk-api.yaml': 'from: person-clerk\nto: app-api\n' };
  expect(removeRecords(sources(named), ['person-clerk'])).toEqual({ refusals: ['`person-clerk` stays: connections/connection-clerk-api.yaml:1:7 names it', 'remove what names it in the same call, or change it first'] });
  expect(removeRecords(sources({ ...named, 'seefore.yaml': 'format: 1\nname: Shop\n' }), ['person-clerk'])).toEqual({ refusals: [expect.stringContaining('This model uses format 1. This Seefore reads format 3. Rewrite the earlier model')] });
  expect(removeRecords(sources({ ...named, 'seefore.yaml': 'format: [\n' }), ['person-clerk'])).toEqual({ refusals: ['`seefore.yaml` does not read as format 3, so no record is read, and none can be held against the rest: mend it first'] });
});

test('a removal that would break a rule anew is refused; a break that was there, hidden by an error, is not laid on it', () => {
  const rule = { 'rules/rule-api-writes.yaml': 'kind: shape\nname: The API writes the orders\nnever: {kind: stores, connection: {access: none}}\n' };
  const model = { ...SHOP, ...rule, 'connections/connection-clerk-orders.yaml': 'from: person-clerk\nto: store-orders\naccess: read\n' };
  // Every connection to the store has an access, before the removal and after it: the rule holds, and the connection goes.
  expect(removeRecords(sources(model), ['connection-api-orders'])).toEqual({ files: ['connections/connection-api-orders.yaml'] });
  // A rule that the API's connection alone keeps whole breaks without it: the removal is refused, and says why.
  const broken = { ...model, 'rules/rule-orders-written.yaml': 'kind: shape\nname: Every store is written by an app\neach: {kind: stores}\nmust: {connection: {from: {kind: apps}, access: [write, read-write]}}\n' };
  expect(removeRecords(sources(broken), ['connection-api-orders'])).toEqual({ refusals: ['After removal, stores/store-orders.yaml:1:1: `store-orders` breaks the rule `rule-orders-written`, “Every store is written by an app”. It does not match `connection` of `must`.'] });
  // While a step names no flow, no rule is judged; the break was there all the same, so it is not laid on removing the clerk.
  const hidden = { ...broken, 'connections/connection-api-orders.yaml': 'from: app-api\nto: store-orders\naccess: read\n', 'features/feature-x.yaml': 'name: X\n', 'scenarios/scenario-x.yaml': 'name: X\nfeature: feature-x\nsteps: [flow-no-such]\n' };
  expect(removeRecords(sources(hidden), ['connection-clerk-orders'])).toEqual({ files: ['connections/connection-clerk-orders.yaml'] });
});

const ADDS = 'name: A worker\nprompt: Add a worker with a cache.\nadd:\n  apps/app-worker: {name: Worker, in: system-shop, kind: worker}\n  components/component-gate: {name: Gate, in: app-worker}\n  stores/store-cache: {name: Cache, in: system-shop, kind: kv}\n  technologies/tech-redis: {name: Redis}\n';

test('apply writes no file through a link, and nothing at all while one is in the way; a dry run says the same', async () => {
  const folder = await folderOf({ ...SHOP, 'changes/change-worker.yaml': ADDS });
  const outside = await folderOf({ 'target.yaml': 'kept: outside the model\n', 'dir/there.txt': 'kept\n' });
  // A link to a file outside, a link to a folder outside, and a link to nothing. The reader passes over each.
  await symlink(join(outside, 'target.yaml'), join(folder, 'apps/app-worker.yaml'));
  await symlink(join(outside, 'dir'), join(folder, 'components'));
  await symlink(join(outside, 'nowhere.yaml'), join(folder, 'stores/store-cache.yaml'));
  const before = [await everything(folder), await everything(outside)];
  const refused = {
    code: 1,
    out: [],
    err: [
      'seefore: `apps/app-worker.yaml` cannot be written: `apps/app-worker.yaml` is a link, and seefore writes no file through one',
      'seefore: `components/component-gate.yaml` cannot be written: `components` is a link, and seefore writes no file through one',
      'seefore: `stores/store-cache.yaml` cannot be written: `stores/store-cache.yaml` is a link, and seefore writes no file through one',
      'seefore: nothing is applied',
    ],
  };
  expect(await runIn(folder, 'apply', 'change-worker', '--dry-run')).toEqual(refused);
  expect(await runIn(folder, 'apply', 'change-worker')).toEqual(refused);
  // Not the file outside, not the folder outside, not the one record whose path was free, not the status.
  expect([await everything(folder), await everything(outside)]).toEqual(before);
  expect(existsSync(join(folder, 'technologies/tech-redis.yaml'))).toBe(false);
});

test('a name that differs only by case is in the way of a new file and of a new folder, on any disk', async () => {
  const kept = 'kept: not a record\n';
  const folder = await folderOf({ ...SHOP, 'apps/App-New.yaml': kept });
  const before = await everything(folder);
  const refused = { code: 1, out: [], err: ['seefore: `apps/app-new.yaml` cannot be written: `apps/App-New.yaml` is there, and the two differ only by case, which not every disk tells apart', 'seefore: nothing is renamed'] };
  expect(await runIn(folder, 'rename', 'app-api', 'app-new', '--dry-run')).toEqual(refused);
  expect(await runIn(folder, 'rename', 'app-api', 'app-new')).toEqual(refused);
  expect(await everything(folder)).toEqual(before);

  const other = await folderOf({ ...SHOP, 'Technologies/notes.txt': kept, 'changes/change-redis.yaml': 'name: Redis\nprompt: Name Redis.\nadd:\n  technologies/tech-redis: {name: Redis}\n' });
  const was = await everything(other);
  expect(await runIn(other, 'apply', 'change-redis')).toEqual({
    code: 1,
    out: [],
    err: ['seefore: `technologies/tech-redis.yaml` cannot be written: `Technologies` is there, and the two differ only by case, which not every disk tells apart', 'seefore: nothing is applied'],
  });
  expect(await everything(other)).toEqual(was);
});

test('a path that is free is not in the way, and a new file is written only where nothing is, though one came after the look', async () => {
  const open = 'name: A worker\nprompt: Add one.\n';
  const folder = await folderOf({ ...SHOP, 'changes/change-worker.yaml': open });
  // A file in a folder that is there, and one in a folder that is yet to be made.
  expect(await blockedWrites(folder, ['apps/app-worker.yaml', 'components/component-gate.yaml'])).toEqual([]);
  expect(await blockedWrites(folder, ['apps/app-api.yaml', 'seefore.yaml/app-x.yaml'])).toEqual(['`apps/app-api.yaml` cannot be written: it is there already, and was not when the model was read', '`seefore.yaml/app-x.yaml` cannot be written: `seefore.yaml` is no folder']);
  // The file came between the look and the write: the write fails, and the file is as it was.
  await writeFile(join(folder, 'apps/app-worker.yaml'), 'kept: came later\n');
  const change = { path: 'changes/change-worker.yaml', text: `${open}status: applied\n` };
  await expect(writeApplied(folder, [{ path: 'apps/app-worker.yaml', text: 'name: Worker\nin: system-shop\n' }], [], change, ['apps/app-worker.yaml'])).rejects.toMatchObject({ code: 'EEXIST' });
  expect(await readFile(join(folder, 'apps/app-worker.yaml'), 'utf8')).toBe('kept: came later\n');
  expect(await readFile(join(folder, 'changes/change-worker.yaml'), 'utf8')).toBe(open);
  await expect(writeRenamed(folder, [{ path: 'apps/app-worker.yaml', text: SHOP['apps/app-api.yaml'] as string }], [{ from: 'apps/app-api.yaml', to: 'apps/app-worker.yaml' }])).rejects.toMatchObject({ code: 'EEXIST' });
  expect(await readFile(join(folder, 'apps/app-worker.yaml'), 'utf8')).toBe('kept: came later\n');
  expect(existsSync(join(folder, 'apps/app-api.yaml'))).toBe(true);
  // A record that is updated is written over, as it must be.
  await writeApplied(folder, [{ path: 'apps/app-api.yaml', text: 'name: The API\nin: system-shop\nkind: service\n' }], [], change, []);
  expect(await readFile(join(folder, 'apps/app-api.yaml'), 'utf8')).toBe('name: The API\nin: system-shop\nkind: service\n');
});

test('an id that one line of a list leaves and another takes stays taken: a connection that would follow its end there keeps its id, and no file is lost', async () => {
  const model = {
    ...SHOP,
    'apps/app-a.yaml': 'name: A\nin: system-shop\nkind: job\n',
    'connections/connection-a.yaml': 'from: app-a\nto: app-api\nname: Follows its end\n',
    'connections/connection-x.yaml': 'from: app-api\nto: app-a\nname: Is renamed to b\n',
    'connections/connection-b.yaml': 'from: app-api\nto: store-orders\naccess: read\nname: Is renamed to c\n',
  };
  // `connection-a` names its end `app-a` in its id, so it would follow it to `connection-b`, which the second line takes.
  const renames = [
    { old: 'app-a', new: 'app-b' },
    { old: 'connection-x', new: 'connection-b' },
    { old: 'connection-b', new: 'connection-c' },
  ];
  const done = renameRecords(sources(model), renames);
  if ('refusals' in done) throw new Error(done.refusals.join('\n'));
  expect(done.account.left).toEqual([{ id: 'connection-a', would: 'connection-b', why: '`connection-b` is taken' }]);
  const folder = await folderOf({ ...model, 'moves.txt': 'app-a app-b\nconnection-x connection-b\nconnection-b connection-c\n' });
  expect((await runIn(folder, 'rename', `--list=${join(folder, 'moves.txt')}`)).code).toBe(0);
  const after = await everything(folder);
  expect(Object.keys(after).filter((path) => /^connections\/connection-[abc]\.yaml$/.test(path)).sort()).toEqual(['connections/connection-a.yaml', 'connections/connection-b.yaml', 'connections/connection-c.yaml']);
  expect(after['connections/connection-a.yaml']).toBe('from: app-b\nto: app-api\nname: Follows its end\n');
  expect(after['connections/connection-b.yaml']).toBe('from: app-api\nto: app-b\nname: Is renamed to b\n');
  expect(after['connections/connection-c.yaml']).toBe('from: app-api\nto: store-orders\naccess: read\nname: Is renamed to c\n');
  expect((await runIn(folder, 'check')).out[0]).toMatch(/^9 records read\. No problem/);
});

test('remove refuses a scenario that another enters, and says which step names it; with the scenario that enters it, both go', () => {
  const files = recordFiles(enteringModel());
  expect(removeRecords(files, ['scenario-roll-back'])).toEqual({ refusals: [expect.stringMatching(/^`scenario-roll-back` stays: scenarios\/scenario-refund\.yaml:\d+:\d+ names it$/), 'remove what names it in the same call, or change it first'] });
  expect(removeRecords(files, ['scenario-roll-back', 'scenario-refund'])).toEqual({ files: ['scenarios/scenario-refund.yaml', 'scenarios/scenario-roll-back.yaml'] });
});

test('cross-kind renames leave every file untouched in single and batch mode', async () => {
  const folder = await folderOf({ ...SHOP, 'pairs.txt': 'app-api app-main\nstore-orders app-orders\n' });
  const before = await everything(folder);
  for (const names of [['store-orders', 'app-orders'], [`--list=${join(folder, 'pairs.txt')}`]]) {
    for (const flags of [['--dry-run'], []]) {
      const result = await runIn(folder, 'rename', ...names, ...flags);
      expect(result.code).toBe(1);
      expect(result.err.join(' ')).toMatch(/stores.*apps/);
      expect(await everything(folder)).toEqual(before);
    }
  }
});

test('removal protects the step host even when the host was already invalid', async () => {
  const folder = await folderOf({
    ...SHOP,
    'features/feature-job.yaml': 'name: Job',
    'apps/app-worker.yaml': 'name: Worker\nin: system-shop\nkind: worker',
    'components/component-lib.yaml': 'name: Library\nin: [app-api, app-worker]',
    'flows/flow-tidy.yaml': 'name: Tidy\nat: component-lib',
    'scenarios/scenario-tidy.yaml': 'name: Tidy\nfeature: feature-job\nsteps: [{flow: flow-tidy, in: app-worker, on: {ok: done}}]\nends: {done: {name: Done}}',
  });
  const first = await runIn(folder, 'remove', 'app-worker', '--dry-run');
  expect(first.err.join('\n')).toMatch(/component-lib.yaml[\s\S]*scenario-tidy.yaml/);
  await writeFile(join(folder, 'components/component-lib.yaml'), 'name: Library\nin: app-api');
  const before = await everything(folder);
  for (const args of [['--dry-run'], []]) {
    const result = await runIn(folder, 'remove', 'app-worker', ...args);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('scenario-tidy.yaml:3:');
    expect(await everything(folder)).toEqual(before);
  }
  expect((await runIn(folder, 'remove', 'app-worker', 'scenario-tidy')).code).toBe(0);
});

test('all writers contend on the resolved model before reading and release even on failure', async () => {
  const folder = await folderOf(CHANGED);
  const other = await folderOf(SHOP);
  const link = join(other, 'same');
  await symlink(folder, link);
  const before = await everything(folder);
  await expect(withModelLock(folder, false, async () => {
    for (const args of [['remove', 'person-clerk'], ['rename', 'app-api', 'app-new'], ['apply', 'change-by-clerk']]) {
      const result = await runIn(link, ...args);
      expect(result.code).toBe(1);
      expect(result.out).toEqual([]);
      expect(result.err.join()).toContain(`pid ${process.pid}`);
    }
    expect((await runIn(other, 'remove', 'person-clerk')).code).toBe(0);
    throw new Error('interrupted');
  })).rejects.toThrow('interrupted');
  expect(await everything(folder)).toEqual(before);
  expect((await runIn(folder, 'rename', 'app-api', 'app-next')).code).toBe(0);
  expect((await runIn(folder, 'apply', 'change-by-clerk')).code).toBe(0);
  expect(Object.entries(await everything(folder)).some(([path, text]) => path.startsWith('connections/') && text.includes('person-clerk') && text.includes('app-next'))).toBe(true);
  const lock = join(folder, '.seefore-write.lock');
  await writeFile(lock, 'dead-host pid 999999');
  expect((await runIn(folder, 'remove', 'person-clerk')).err.join()).toContain('dead-host pid 999999');
  expect(await readFile(lock, 'utf8')).toBe('dead-host pid 999999');
});

test('staging fails before replacement and interrupted publication reports progress with the decision still open', async () => {
  const folder = await folderOf(CHANGED);
  const change = { path: 'changes/change-by-clerk.yaml', text: 'status: applied\n' };
  const edit = { path: 'apps/app-api.yaml', text: 'name: Another API\n' };
  const gone = ['stores/store-orders.yaml'];
  const before = await everything(folder);
  await expect(writeApplied(folder, [edit, { ...edit, path: 'apps/missing.yaml' }], gone, change, []))
    .rejects.toThrow('Completed: none. Pending: apps/app-api.yaml, apps/missing.yaml');
  expect(await everything(folder)).toEqual(before);
  const late = { ...edit, path: 'people/person-clerk.yaml' };
  await expect(writeApplied(folder, [edit, late], gone, change, [late.path]))
    .rejects.toThrow(`Completed: ${edit.path}. Pending: ${late.path}, ${gone[0]}, ${change.path}`);
  expect(await everything(folder)).toEqual({ ...before, [edit.path]: edit.text });
});

test('direct removal locations agree with rename, including repeated lists and mapping keys', () => {
  const model = {
    ...SHOP, 'data/data-card.yaml': 'name: Card\nstates: {status: [active, expired]}\n',
    'features/feature-test.yaml': 'name: Test\n',
    'flows/flow-use.yaml': 'name: Use data-card\nat: app-api\n',
    'scenarios/scenario-test.yaml': 'name: Test\nfeature: feature-test\nsteps: [{flow: flow-use, on: {ok: done}}]\nends:\n  done:\n    name: Done\n    require: [{data-card: {status: active}}, {data-card: {status: expired}}]\n    unchanged: data-card\n  other:\n    name: Other\n    unchanged: [data-card]\n',
    'rules/rule-a.yaml': 'name: Protect data-card\nkind: shape\nnever: {data: data-card}\n',
  };
  const input = sources(model);
  const rename = renameRecords(input, [{ old: 'data-card', new: 'data-visa' }]);
  if ('refusals' in rename) throw new Error(rename.refusals.join());
  const removal = removeRecords(input, ['data-card']);
  if ('files' in removal) throw new Error('removal should be blocked');
  const locations = removal.refusals.filter(line => line.endsWith('names it'));
  expect(locations).toHaveLength(rename.account.files.reduce((sum, f) => sum + f.places, 0));
  expect(locations.map(line => line.split(' ')[2])).toEqual(['rules/rule-a.yaml:3:15', 'scenarios/scenario-test.yaml:7:16', 'scenarios/scenario-test.yaml:7:47', 'scenarios/scenario-test.yaml:8:16', 'scenarios/scenario-test.yaml:11:17']);
});

test.each(['before', 'after'])('a killed writer leaves complete files and a recoverable lock %s publishing a new ID', async phase => {
  const { 'connections/connection-api-orders.yaml': edge, ...rest } = SHOP;
  const connection = 'connections/connection-saves.yaml';
  const folder = await folderOf({ ...rest, [connection]: edge });
  const main = new URL('../src/server/main.ts', import.meta.url).href;
  // Interrupt a real CLI process at the no-overwrite publication boundary.
  // Limit the hook to this test child, keeping fault injection out of the writer.
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const link = fs.link;
    fs.link = async (...args) => {
      if ('${phase}' === 'after') await link(...args);
      process.kill(process.pid, 'SIGKILL');
    };
    syncBuiltinESMExports();
    process.argv = ['node', 'seefore', 'rename', 'app-api', 'app-web'];
    await import('${main}');
  `], { cwd: folder, encoding: 'utf8' });
  expect(child.signal, child.stderr).toBe('SIGKILL');
  expect(child.stdout).toBe('');
  const lock = join(folder, '.seefore-write.lock');
  const retry = () => runIn(folder, 'rename', 'app-api', 'app-web');
  expect((await retry()).err.join()).toContain(`pid ${child.pid}) is no longer running`);
  expect(await readFile(join(folder, connection), 'utf8')).toBe(edge.replace('app-api', 'app-web'));
  const original = join(folder, 'apps/app-api.yaml');
  const target = join(folder, 'apps/app-web.yaml');
  expect(await readFile(original, 'utf8')).toBe(SHOP['apps/app-api.yaml']);
  expect(existsSync(target)).toBe(phase === 'after');
  // The child has exited. The user can now remove its lock and inspect both paths.
  await unlink(lock);
  if (phase === 'before') {
    expect((await retry()).code).toBe(0);
    expect(existsSync(original)).toBe(false);
    expect((await runIn(folder, 'check')).code).toBe(0);
  } else {
    const both = await everything(folder);
    expect((await retry()).code).toBe(1);
    expect(await everything(folder)).toEqual(both);
  }
  expect(await readFile(target, 'utf8')).toBe(SHOP['apps/app-api.yaml']);
});

test('publish a rename chain from the free end, preserving the middle on collision', async () => {
  const b = 'systems/system-b.yaml', z = 'systems/system-z.yaml', a = 'systems/system-a.yaml';
  const original = { 'seefore.yaml': SHOP['seefore.yaml']!, [b]: 'name: B\n', [z]: 'name: Z\n' };
  const batch = renameRecords(sources(original), [{ old: 'system-z', new: 'system-b' }, { old: 'system-b', new: 'system-a' }]);
  if ('refusals' in batch) throw new Error(batch.refusals.join());
  const collision = { ...original, [a]: 'name: Late arrival\n' };
  const folder = await folderOf(collision);
  await expect(writeRenamed(folder, batch.files, batch.account.files)).rejects.toMatchObject({ code: 'EEXIST' });
  expect(await everything(folder)).toEqual(collision);
  const clear = await folderOf(original);
  await writeRenamed(clear, batch.files, batch.account.files);
  expect(await everything(clear)).toEqual({ 'seefore.yaml': original['seefore.yaml'], [a]: original[b], [b]: original[z] });
});

test('a failed swap keeps the displaced record in a named recovery file', async () => {
  const original = { 'seefore.yaml': SHOP['seefore.yaml']!, 'systems/system-a.yaml': 'name: A\n', 'systems/system-b.yaml': 'name: B\n' };
  const folder = await folderOf(original);
  const main = new URL('../src/server/main.ts', import.meta.url).href;
  await writeFile(join(folder, 'swap.txt'), 'system-a system-b\nsystem-b system-a\n');
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const rename = fs.rename;
    let count = 0;
    fs.rename = async (...args) => {
      if (++count === 2) throw new Error('injected stop');
      return rename(...args);
    };
    syncBuiltinESMExports();
    process.argv = ['node', 'seefore', 'rename', '--list=swap.txt'];
    await import('${main}');
  `], { cwd: folder, encoding: 'utf8' });
  expect(child.status).toBe(1);
  expect(child.stderr).toContain('injected stop');
  const files = await everything(folder);
  for (const id of ['a','b']) {
    const backup = Object.keys(files).find(key => key.endsWith(`-system-${id}.yaml.bak`));
    expect(backup).toBeDefined();
    expect(child.stderr).toContain(backup);
    expect(files[backup!]).toBe(`name: ${id.toUpperCase()}\n`);
  }
  const clean = await folderOf({ ...original, 'swap.txt': 'system-a system-b\nsystem-b system-a\n' });
  expect((await runIn(clean, 'rename', '--list=' + join(clean, 'swap.txt'))).code).toBe(0);
  expect(Object.keys(await everything(clean)).filter(f => f.endsWith('.bak'))).toEqual([]);
});

test.each(['SIGINT', 'SIGTERM', 'SIGHUP'])('defer %s while writing and release the lock before exiting', async signal => {
  const folder = await folderOf(SHOP);
  const api = new URL('../src/server/files.ts', import.meta.url).href;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { withModelLock } from '${api}';
    import { writeFile } from 'node:fs/promises';
    await withModelLock('.', false, async () => {
      process.kill(process.pid, '${signal}');
      await new Promise(resolve => setTimeout(resolve, 40));
      await writeFile('finished', 'yes');
    });
  `], { cwd: folder, encoding: 'utf8' });
  expect(child.signal, child.stderr).toBe(signal);
  expect(existsSync(join(folder, '.seefore-write.lock'))).toBe(false);
  expect(await readFile(join(folder, 'finished'), 'utf8')).toBe('yes');
});

test.each([true, false])('apply needs a verifiable original, even with a saved mark: %s', async saved => {
  const path = 'systems/system-shop';
  const original = 'Original';
  for (const [text, duplicate, removing] of [
    ['name: Newer\nname: Typo\n', false, true],
    ['name: [Newer]\n', false, false],
    ['name: Newer\n', true, true],
  ] as const) {
    const draft = { name: 'Change shop', prompt: 'Change shop',
      ...(removing ? { remove: [path] } : { update: { [path]: { name: 'Proposal' } } }),
      ...(saved && { base: { [path]: removing ? baseMark({ name: original }) : { name: baseMark(original) } } }),
    };
    const folder = await folderOf({
      'seefore.yaml': SHOP['seefore.yaml']!, [path + '.yaml']: text, 'changes/change-shop.yaml': JSON.stringify(draft),
      ...(duplicate && { 'apps/system-shop.yaml': 'name: Another\n' }),
    });
    const before = await everything(folder);
    const listed = JSON.parse((await runIn(folder, 'list', 'changes', '--json')).out[0]!);
    expect(listed.changes[0].next).toMatch(/apply blocked.*verify.*systems\/system-shop/);
    expect(listed.changes[0].currentBase).toBeUndefined();
    const report = JSON.parse((await runIn(folder, 'check', '--json')).out[0]!);
    expect(report.problems).toContainEqual(expect.objectContaining({ rule: 'change-unmarked', record: 'change-shop' }));
    for (const flags of [['--dry-run'], []]) {
      const result = await runIn(folder, 'apply', 'change-shop', ...flags);
      expect(result.code).toBe(1);
      expect(result.err.join()).toContain('Cannot verify the original');
      expect(await everything(folder)).toEqual(before);
    }
  }
});

test.skipIf(process.platform === 'win32')('preflight every replacement including the decision and preserve group-write mode', async () => {
  const folder = await folderOf(CHANGED);
  const api = 'apps/app-api.yaml', system = 'systems/system-shop.yaml';
  const edits = [{ path: api, text: 'name: Edited\n' }, { path: system, text: 'name: Edited too\n' }];
  const change = { path: 'changes/change-by-clerk.yaml', text: 'status: applied\n' };
  const publish = () => writeApplied(folder, edits, [], change, []);
  for (const target of [system, change.path]) {
    await chmod(join(folder, target), 0o444);
    await expect(publish()).rejects.toThrow(target);
    expect(await everything(folder)).toEqual(CHANGED);
    await chmod(join(folder, target), 0o664);
  }
  await publish();
  for (const target of [system, change.path]) expect((await stat(join(folder, target))).mode & 0o777).toBe(0o664);
});

test.skipIf(process.platform === 'win32')('a rename carries a private source mode to a fresh name', async () => {
  const folder = await folderOf(SHOP);
  await chmod(join(folder, 'people/person-clerk.yaml'), 0o600);
  expect((await runIn(folder, 'rename', 'person-clerk', 'person-admin')).code).toBe(0);
  expect((await stat(join(folder, 'people/person-admin.yaml'))).mode & 0o777).toBe(0o600);
});

test('a proposal must remove the surviving reference, even if step-host already failed', async () => {
  const worker = 'apps/app-worker', scenario = 'scenarios/scenario-tidy';
  const original = { name: 'Worker', in: 'system-shop', kind: 'service' };
  const tidy = { flow: 'flow-tidy', in: 'app-worker', on: { ok: 'done' } };
  const proposal = { name: 'Cleanup', prompt: 'Remove worker', remove: [worker], base: { [worker]: baseMark(original) } };
  const path = 'changes/change-cleanup.yaml';
  const folder = await folderOf({
    ...SHOP, [worker + '.yaml']: JSON.stringify(original), [path]: JSON.stringify(proposal),
    'features/feature-job.yaml': 'name: Job', 'flows/flow-tidy.yaml': 'name: Tidy\nat: app-api',
    [scenario + '.yaml']: JSON.stringify({ name: 'Tidy', feature: 'feature-job', steps: [tidy], ends: { done: { name: 'Done' } } }),
  });
  const before = await everything(folder);
  for (const flags of [['--dry-run'], []]) {
    const result = await runIn(folder, 'apply', 'change-cleanup', ...flags);
    expect(result.code).toBe(1);
    expect(result.err.join()).toContain('scenario-tidy.yaml');
    expect(await everything(folder)).toEqual(before);
  }
  expect((await runIn(folder, 'list', 'changes')).out.join()).toContain('apply blocked');
  await writeFile(join(folder, path), JSON.stringify({ ...proposal,
    update: { [scenario]: { steps: [{ flow: tidy.flow, on: tidy.on }] } },
    base: { ...proposal.base, [scenario]: { steps: baseMark([tidy]) } },
  }));
  expect((await runIn(folder, 'apply', 'change-cleanup')).code).toBe(0);
  expect((await runIn(folder, 'check')).code).toBe(0);
});
