import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { expect, test, vi } from 'vitest';
import { readModel } from '../src/model/read.ts';
import { findModel, readOptions, run } from '../src/server/command.ts';
import { readFolder } from '../src/server/files.ts';
import { markerText } from '../src/server/init.ts';
import { changed, sources } from './golden.ts';
import type { Files } from './golden.ts';

/**
 * Every path the command reads or looks at through the file system, while `reads.on`: the modules
 * of the file system are the real ones, each call that reads also written down.
 */
const reads = vi.hoisted(() => {
  type Call = (...args: unknown[]) => unknown;
  const kept = {
    on: false,
    paths: [] as string[],
    /** The real module, with each of the calls named written down when it is made. */
    recording: (real: Record<string, unknown>, names: readonly string[]) => ({
      ...real,
      ...Object.fromEntries(
        names.map((name) => [
          name,
          (...args: unknown[]) => {
            if (kept.on) kept.paths.push(String(args[0]));
            return (real[name] as Call)(...args);
          },
        ]),
      ),
    }),
  };
  return kept;
});
vi.mock('node:fs/promises', async (original) => reads.recording(await original<Record<string, unknown>>(), ['readFile', 'readdir', 'opendir', 'stat', 'lstat', 'access', 'realpath']));
vi.mock('node:fs', async (original) => reads.recording(await original<Record<string, unknown>>(), ['existsSync', 'readFileSync', 'readdirSync', 'statSync', 'lstatSync', 'accessSync', 'realpathSync', 'opendirSync']));

test('the options read right', () => {
  expect(readOptions([], '/here')).toEqual({ server: false, check: false, json: false, workdir: '/here', port: 4400, failOn: 'error' });
  expect(readOptions(['--server', '--workdir=models/shop', '--port=4411'], '/here')).toEqual({
    server: true,
    check: false,
    json: false,
    workdir: 'models/shop',
    port: 4411,
    failOn: 'error',
  });
  expect(readOptions(['check', '--fail-on=warning'], '/here')).toHaveProperty('failOn', 'warning');
});

test('the options read wrong', () => {
  expect(readOptions(['--x'], '/here')).toEqual({ error: 'unknown option "--x"' });
  expect(readOptions(['shop'], '/here')).toEqual({ error: 'unknown option "shop"' });
  expect(readOptions(['--port=abc'], '/here')).toEqual({ error: 'the port must be a number from 1 to 65535, not "abc"' });
  expect(readOptions(['--port=70000'], '/here')).toHaveProperty('error');
  expect(readOptions(['--workdir='], '/here')).toHaveProperty('error');
  expect(readOptions(['--fail-on=info'], '/here')).toEqual({ error: '--fail-on must be error or warning, not "info"' });
});

test('an option that takes a value takes it after a space as after =, one that takes none never takes the next word, and one left with no value is refused', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-spaced-'));
  const architecture = join(folder, 'architecture');
  expect((await runIn(folder, ['init', '--name', 'Corner shop'])).out[0]).toBe('Wrote architecture/seefore.yaml, the marker of the model "Corner shop".');
  expect(await readFile(join(architecture, 'seefore.yaml'), 'utf8')).toBe('format: 2\nname: Corner shop\n');
  const checked = await runIn('/here', ['check', `--workdir=${architecture}`]);
  expect(checked).toEqual({ code: 0, out: ['0 records read. No problem.'], err: [] });
  expect(await runIn('/here', ['check', '--workdir', architecture])).toEqual(checked);
  expect(await runIn('/here', ['--workdir', architecture, 'check'])).toEqual(checked);
  expect(await runIn('/here', ['check', '--fail-on', 'warning', '--workdir', architecture])).toEqual(checked);
  expect((await runIn('/here', ['--json', 'check', '--workdir', architecture])).code).toBe(0);
  expect(await runIn(folder, ['check', '--json', 'architecture'])).toEqual({ code: 1, out: [], err: ['seefore: unknown option "architecture"'] });
  // The port is taken as the port: the folder is what is wrong, so no server starts.
  expect(await runIn('/here', ['--server', '--port', '4401', '--workdir', 'nowhere'])).toEqual({ code: 1, out: [], err: ['seefore: cannot read the folder "nowhere"'] });
  expect((await runIn('/here', ['--server', '--port', 'abc'])).err).toEqual(['seefore: the port must be a number from 1 to 65535, not "abc"']);
  for (const [args, said] of [
    [['check', '--workdir'], 'give --workdir a value, as in --workdir=<dir>'],
    [['check', '--workdir', '--json'], 'give --workdir a value, as in --workdir=<dir>'],
    [['--server', '--port'], 'give --port a value, as in --port=<n>'],
    [['init', '--name', '-h'], 'give --name a value, as in --name=<name>'],
    [['check', '--fail-on'], 'give --fail-on a value, as in --fail-on=<severity>'],
  ] as const) {
    expect(await runIn(folder, [...args]), args.join(' ')).toEqual({ code: 1, out: [], err: [`seefore: ${said}`] });
  }
  await rm(folder, { recursive: true, force: true });
});

test('a folder that is not there, or no --server, ends with 1 and one line', async () => {
  const lines: string[] = [];
  const io = { out: (line: string) => lines.push(line), err: (line: string) => lines.push(line) };

  expect(await run(['--server', '--workdir=nowhere'], '/here', io)).toBe(1);
  expect(lines).toEqual(['seefore: cannot read the folder "nowhere"']);

  lines.length = 0;
  expect(await run(['--workdir=nowhere'], '/here', io)).toBe(1);
  expect(lines).toEqual(['seefore: run it as "seefore <verb> [<options>]", the verb one of init, check, list, guide, apply, rename, remove and --server; see seefore --help']);
});

test('a folder with no seefore.yaml is not a model', async () => {
  const lines: string[] = [];
  const io = { out: (line: string) => lines.push(line), err: (line: string) => lines.push(line) };
  const folder = await mkdtemp(join(tmpdir(), 'seefore-'));
  expect(await run(['--server', `--workdir=${folder}`], '/here', io)).toBe(1);
  expect(lines).toEqual([`seefore: "${folder}" is not a model: it has no seefore.yaml`]);
});

async function runIn(cwd: string, args: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, cwd, { out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out, err };
}

test('every verb finds the model: the folder given, else this folder, else architecture/ in it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-find-'));
  expect(findModel(folder)).toBe(folder);
  const architecture = join(folder, 'architecture');
  expect((await runIn(folder, ['init', '--name=Shop'])).code).toBe(0);
  expect(findModel(folder)).toBe(architecture);
  expect(findModel(folder, 'elsewhere')).toBe('elsewhere');
  expect(findModel(architecture)).toBe(architecture);
  expect(readOptions(['check'], folder)).toHaveProperty('workdir', architecture);
  expect(await runIn(folder, ['check'])).toEqual({ code: 0, out: ['0 records read. No problem.'], err: [] });
  expect(await runIn(folder, ['check', '--json'])).toEqual({ code: 0, out: [JSON.stringify({ folder: 'architecture', name: 'Shop', records: 0, errors: 0, warnings: 0, infos: 0, problems: [], review: 0, walks: {}, rulings: {}, held: { endings: { held: 0, of: 0 }, flows: { held: 0, of: 0 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } } })], err: [] });
  // A record and its fault, with how many there are of each kind.
  await mkdir(join(architecture, 'systems'));
  await writeFile(join(architecture, 'systems/system-shop.yaml'), 'name: Shop\n');
  await mkdir(join(architecture, 'technologies'));
  await writeFile(join(architecture, 'technologies/tech-go.yaml'), 'name: Go\ncolour: red\n');
  const checked = await runIn(folder, ['check']);
  expect(checked.code).toBe(1);
  // A record with a fault of its own is not counted as read; that nothing names it is said all the same.
  expect(checked.out.at(-1)).toBe('1 record read. 1 error, 0 warnings. 1 for information.');
  expect(checked.out).toContain('technologies/tech-go.yaml:1:1: info: No other record names `tech-go`.');
  expect(checked.out.find((line) => line.includes(': error: '))).toMatch(/^technologies\/tech-go.yaml:2:1: error: `colour` is not a key of a technology\./);
  await writeFile(join(architecture, 'technologies/tech-go.yaml'), 'name: Go\n');
  expect((await runIn(folder, ['check'])).out.at(-1)).toBe('2 records read. No problem. 1 for information.');
  // A scenario is walked once no record has an error; while one has, the check says that it is not.
  await mkdir(join(architecture, 'apps'));
  await writeFile(join(architecture, 'apps/app-api.yaml'), 'name: API\nin: system-shop\nkind: service\n');
  await mkdir(join(architecture, 'features'));
  await writeFile(join(architecture, 'features/feature-ordering.yaml'), 'name: Ordering\n');
  await mkdir(join(architecture, 'flows'));
  await writeFile(join(architecture, 'flows/flow-take.yaml'), 'name: Take the order\nat: app-api\n');
  await mkdir(join(architecture, 'scenarios'));
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [flow-take]\n');
  // Its journey runs past its one step to `review`: the check says so beside the scenarios walked, since "No problem" leaves that unsaid.
  // Its one step does nothing, and the last line says so: a count that falls short is said, and no other.
  expect((await runIn(folder, ['check'])).out.slice(-3)).toEqual(['6 records read. No problem. 4 for information.', '1 scenario walked. 1 journey ends at `review`: nothing is decided there yet.', 'Flows that do something: 0 of 1.']);
  expect(JSON.parse((await runIn(folder, ['check', '--json'])).out[0] as string)).toMatchObject({ review: 1, walks: { 'scenario-order': { endings: { review: 1 } } }, held: { endings: { held: 0, of: 0 }, flows: { held: 0, of: 1 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } } });
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [{flow: flow-take, on: {ok: taken}}]\nends: {taken: {name: Taken.}}\n');
  // Routed to an ending, the step ends the journey, and does something; the ending asks nothing.
  expect((await runIn(folder, ['check'])).out.slice(-3)).toEqual(['6 records read. No problem. 3 for information.', '1 scenario walked.', 'Endings that ask something: 0 of 1.']);
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [flow-take]\n');
  // Each rule of the team is judged, and the check says what the rules came to.
  await mkdir(join(architecture, 'rules'));
  await writeFile(join(architecture, 'rules/rule-api-in-the-shop.yaml'), 'kind: shape\nname: Every app is in the shop\neach: {kind: apps}\nmust: {within: system-shop}\n');
  await writeFile(join(architecture, 'rules/rule-no-queue.yaml'), 'kind: shape\nname: Every queue is in the shop\neach: {kind: queue}\nmust: {within: system-shop}\n');
  const judged = await runIn(folder, ['check']);
  expect(judged.out.slice(-4)).toEqual(['8 records read. 0 errors, 1 warning. 4 for information.', '1 scenario walked. 1 journey ends at `review`: nothing is decided there yet.', '2 rules: 1 holds, 1 looks at nothing.', 'Flows that do something: 0 of 1.']);
  expect(judged.out).toContain('rules/rule-no-queue.yaml:1:1: warning: The rule `rule-no-queue`, “Every queue is in the shop” looks at nothing: as written it cannot break.');
  // A scenario too large to walk is told so, and the check says how many it walked.
  const flags = Array.from({ length: 14 }, (_, index) => `flag-${index}: [raised, lowered]`);
  await mkdir(join(architecture, 'data'));
  await writeFile(join(architecture, 'data/data-flags.yaml'), `name: Flags\nstates:\n  ${flags.join('\n  ')}\n`);
  await writeFile(join(architecture, 'scenarios/scenario-many.yaml'), `name: Order in every case\nfeature: feature-ordering\ninit:\n  data-flags:\n    ${flags.join('\n    ')}\nsteps: [flow-take]\n`);
  const large = await runIn(folder, ['check']);
  expect(large.code).toBe(1);
  expect(large.out).toContain('scenarios/scenario-many.yaml:4:3: error: The scenario has more than 10 000 configurations in its starting cases alone: each combination of the tags `init` lists is one. It is not walked.');
  expect(large.out.slice(-3)).toEqual(['1 of 2 scenarios walked. 1 journey ends at `review`: nothing is decided there yet.', '2 rules: 1 holds, 1 looks at nothing.', 'Flows that do something: 0 of 1.']);
  await rm(join(architecture, 'scenarios/scenario-many.yaml'));
  await rm(join(architecture, 'data'), { recursive: true });
  // A hidden scenario is walked inside the scenario that enters it, not by itself: it is not counted among those walked.
  await writeFile(join(architecture, 'scenarios/scenario-take.yaml'), 'name: Take\nhidden: true\nsteps: [{flow: flow-take, on: {ok: taken}}]\nends: {taken: {name: Taken.}}\n');
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [{scenario: scenario-take, on: {taken: done}}]\nends: {done: {name: Done.}}\n');
  expect((await runIn(folder, ['check'])).out.slice(-3)).toEqual(['1 scenario walked.', '2 rules: 1 holds, 1 looks at nothing.', 'Endings that ask something: 0 of 2.']);
  expect(JSON.parse((await runIn(folder, ['check', '--json'])).out[0] as string).walks).toEqual({ 'scenario-order': { endings: { done: 1 }, review: [], broken: [] } });
  await rm(join(architecture, 'scenarios/scenario-take.yaml'));
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [flow-take]\n');
  await writeFile(join(architecture, 'apps/app-api.yaml'), 'name: API\nin: system-shop\n');
  // A scenario that needs a record with an error is not walked, and the check says which and why.
  expect((await runIn(folder, ['check'])).out.slice(-4)).toEqual(['0 of 1 scenarios walked.', 'Not walked: `scenario-order`, which needs `app-api`.', '2 rules: 2 not judged.', 'Flows that do something: 0 of 1.']);
  expect(JSON.parse((await runIn(folder, ['check', '--json'])).out[0] as string)).toMatchObject({ walks: {}, notWalked: { 'scenario-order': ['app-api'] } });
  await rm(folder, { recursive: true, force: true });
});

test('the last lines name the first three records a scenario waits for, and say `walked whole` where a walk was cut short', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-reach-'));
  const lay = async (files: Files): Promise<string[]> => {
    await rm(folder, { recursive: true, force: true });
    for (const file of sources(files)) {
      await mkdir(join(folder, file.path, '..'), { recursive: true });
      await writeFile(join(folder, file.path), file.text);
    }
    return (await runIn(folder, ['check'])).out;
  };
  // Five files that `scenario-pay` needs, each with a quote left open.
  const open = Object.fromEntries(['system-payment', 'app-engine', 'store-db', 'data-voucher', 'data-payment'].map((id) => [id, 'name: "Left open\n']));
  expect((await lay({ ...changed(() => {}), ...open })).slice(-2)).toEqual(['0 of 1 scenarios walked.', 'Not walked: `scenario-pay`, which needs `app-engine`, `data-payment`, `data-voucher` and 2 more.']);
  // No record has an error: every outcome of `lock` only for an unset voucher cuts the walk of `scenario-pay` short, and a second scenario is walked whole.
  const cut = changed((m) => {
    const outcomes = m['flow-lock']?.['outcomes'] as Record<string, Record<string, unknown>>;
    for (const outcome of Object.values(outcomes)) outcome['when'] = { 'data-voucher': { status: 'unset' } };
    (outcomes['timeout'] as Record<string, unknown>)['set'] = { 'data-voucher': { status: 'released' } };
    m['scenario-check'] = {
      name: 'Check a card',
      feature: 'feature-pay',
      trigger: { name: 'A shopper shows a card', by: 'person-shopper', over: 'connection-shopper-gateway', data: 'data-card' },
      steps: [{ flow: 'flow-verify', on: { ok: 'fine', expired: 'refused' } }],
      ends: { fine: { name: 'The card is fine.' }, refused: { name: 'The card is refused.' } },
    };
    m['rule-card'] = { kind: 'state', name: 'The card is set once', change: { 'data-card': 'status' }, must: { 'data-card': { status: 'unset' } } };
  });
  const said = await lay(cut);
  expect(said.filter((line) => line.includes(': error: ')).length).toBe(1);
  expect(said.slice(-3, -1)).toEqual(['2 scenarios walked.', '1 rule: 1 not judged. Of those not judged, 1 found no break in the scenarios that were walked whole.']);
  await rm(folder, { recursive: true, force: true });
});

test('--help says the verbs, a line each, and the options of one', async () => {
  const all = await runIn('/here', ['--help']);
  expect(all.code).toBe(0);
  expect(all.err).toEqual([]);
  const verbs = all.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0]);
  expect(verbs).toEqual(['init', 'check', 'list', 'guide', 'apply', 'rename', 'remove', '--server']);
  expect(all.out.at(-1)).toBe('"seefore --version" says which version of seefore this is.');
  expect(await runIn('/here', ['-h'])).toEqual(all);

  const check = await runIn('/here', ['check', '--help']);
  expect(check.code).toBe(0);
  expect(check.out[0]).toBe('seefore check [--workdir=<dir>] [--json] [--fail-on=<severity>]');
  expect(check.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0])).toEqual(['--workdir=<dir>', '--json', '--fail-on=<severity>']);
  // What `--json` gives: the problems, the counts, how many journeys end at `review` (its key `review`, there whenever the walks are), the walks, the rulings, and how much is held to something (its key `held`).
  expect(check.out.find((line) => line.trim().startsWith('--json'))).toMatch(/the problems, how many of each severity, how many journeys end at review, what each walk came to, the state of each rule, and how much is held to something$/);
  expect(check.out.find((line) => line.trim().startsWith('--fail-on'))).toMatch(/With warning, it ends with 1 on a warning too, not only on an error; error is the default$/);
  expect(await runIn('/here', ['check', '-h'])).toEqual(check);
  const guide = await runIn('/here', ['guide', '--help']);
  expect(guide.out[0]).toBe('seefore guide [<topic> | recipes | <recipe>]');
  expect(guide.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0])).toEqual(['<topic>', 'recipes', '<recipe>']);
  expect((await runIn('/here', ['--server', '--help'])).out[0]).toBe('seefore --server [--workdir=<dir>] [--port=<n>]');
  expect((await runIn('/here', ['init', '--help'])).out[0]).toBe('seefore init [<dir>] --name=<name>');
  expect(await runIn('/here', ['draw', '--help'])).toEqual({ code: 1, out: [], err: ['seefore: there is no verb "draw"; see seefore --help'] });
});

test('--version prints the version of package.json and ends with 0', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  expect(await runIn('/here', ['--version'])).toEqual({ code: 0, out: [`seefore ${version}`], err: [] });
});

test('check --fail-on=warning ends with 1 where the model has a warning, as for an error, and prints the same as without it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-fail-on-'));
  await writeFile(join(folder, 'seefore.yaml'), 'format: 2\nname: Shop\n');
  await mkdir(join(folder, 'systems'));
  await writeFile(join(folder, 'systems/system-shop.yaml'), 'name: Shop\n');
  await mkdir(join(folder, 'rules'));
  await writeFile(join(folder, 'rules/rule-no-queue.yaml'), 'kind: shape\nname: Every queue is in the shop\neach: {kind: queue}\nmust: {within: system-shop}\n');
  const plain = await runIn(folder, ['check']);
  expect(plain.code).toBe(0);
  expect(plain.out).toContain('rules/rule-no-queue.yaml:1:1: warning: The rule `rule-no-queue`, “Every queue is in the shop” looks at nothing: as written it cannot break.');
  expect(await runIn(folder, ['check', '--fail-on=error'])).toEqual(plain);
  expect(await runIn(folder, ['check', '--fail-on=warning'])).toEqual({ ...plain, code: 1 });
  expect(await runIn(folder, ['check', '--fail-on', 'warning'])).toEqual({ ...plain, code: 1 });
  const json = await runIn(folder, ['check', '--json']);
  expect(json.code).toBe(0);
  expect(await runIn(folder, ['check', '--json', '--fail-on=warning'])).toEqual({ ...json, code: 1 });
  // With no warning left, it ends with 0; with an error, with 1 whatever it fails on.
  await rm(join(folder, 'rules'), { recursive: true });
  expect((await runIn(folder, ['check', '--fail-on=warning'])).code).toBe(0);
  await writeFile(join(folder, 'systems/system-shop.yaml'), 'name: Shop\ncolour: red\n');
  expect((await runIn(folder, ['check', '--fail-on=warning'])).code).toBe(1);
  expect((await runIn(folder, ['check', '--fail-on=error'])).code).toBe(1);
  expect(await runIn(folder, ['check', '--fail-on=info'])).toEqual({ code: 1, out: [], err: ['seefore: --fail-on must be error or warning, not "info"'] });
  expect(await runIn(folder, ['--server', '--fail-on=warning'])).toEqual({ code: 1, out: [], err: ['seefore: --fail-on goes with "check"'] });
  await rm(folder, { recursive: true, force: true });
});

test('the check opens no folder but the model’s: it says the same with another folder of YAML beside the model and without one', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'seefore-workspace-'));
  const model = join(workspace, 'architecture');
  await mkdir(model, { recursive: true });
  await writeFile(join(model, 'seefore.yaml'), 'format: 2\nname: Shop\n');
  // What the check says, and every path it reads, each of which lies in the model's folder.
  const said = async () => {
    reads.paths.length = 0;
    reads.on = true;
    try {
      return [await runIn('/here', ['check', `--workdir=${model}`]), await runIn('/here', ['check', '--json', `--workdir=${model}`])];
    } finally {
      reads.on = false;
      expect(reads.paths).toContain(join(model, 'seefore.yaml'));
      expect(reads.paths.filter((path) => path !== model && !path.startsWith(model + sep))).toEqual([]);
    }
  };
  const without = await said();
  expect(without[0]).toEqual({ code: 0, out: ['0 records read. No problem.'], err: [] });
  // A checkout beside the model, with files of its own, changes nothing that is said.
  await mkdir(join(workspace, 'shop-deploy', 'apps'), { recursive: true });
  await writeFile(join(workspace, 'shop-deploy', 'apps', 'app-elsewhere.yaml'), 'name: Elsewhere\n');
  expect(await said()).toEqual(without);
  await rm(workspace, { recursive: true, force: true });
});

const CLAUDE_LINES = [
  '## Architecture',
  "This system's architecture is a seefore model in `architecture/`: one YAML file a record.",
  'Before you add, remove or join parts, read its records, and the lines in its `context/`.',
  'When the parts of the code change, offer `/seefore:model`. For a design, offer `/seefore:change`.',
  'After the model changes, `seefore check` must show no error.',
];

test('init writes the marker and the lines in CLAUDE.md, once', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-init-'));
  expect(await runIn(folder, ['init', '--name=Shop'])).toEqual({
    code: 0,
    out: ['Wrote architecture/seefore.yaml, the marker of the model "Shop".', 'Wrote CLAUDE.md, with five lines under "## Architecture".', 'Next, in Claude Code: /seefore:model'],
    err: [],
  });
  expect(await readFile(join(folder, 'architecture/seefore.yaml'), 'utf8')).toBe('format: 2\nname: Shop\n');
  expect(await readFile(join(folder, 'CLAUDE.md'), 'utf8')).toBe(`${CLAUDE_LINES.join('\n')}\n`);
  expect((await readFolder(join(folder, 'architecture'))).problems).toEqual([]);

  // A second model where one is already: refused, and nothing is written.
  expect(await runIn(folder, ['init', '--name=Other'])).toEqual({ code: 1, out: [], err: ['seefore: "architecture" is a model already: it has seefore.yaml. Nothing is written.'] });
  expect(await readFile(join(folder, 'architecture/seefore.yaml'), 'utf8')).toBe('format: 2\nname: Shop\n');
  expect(await runIn(join(folder, 'architecture'), ['init', 'inner', '--name=Other'])).toEqual({ code: 1, out: [], err: ['seefore: this folder is a model already: it has seefore.yaml. Nothing is written.'] });
  expect((await readdir(folder, { recursive: true })).sort()).toEqual(['CLAUDE.md', 'architecture', 'architecture/seefore.yaml']);
});

test('init adds to a CLAUDE.md that is there, after a blank line, and not twice', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-init-'));
  await writeFile(join(folder, 'CLAUDE.md'), '# Shop\nRun the tests with npm test.');
  expect((await runIn(folder, ['init', 'models/shop', '--name=Corner shop'])).out).toEqual([
    'Wrote models/shop/seefore.yaml, the marker of the model "Corner shop".',
    'Added five lines under "## Architecture" at the end of CLAUDE.md.',
    'Next, in Claude Code: /seefore:model',
  ]);
  const lines = [CLAUDE_LINES[0], CLAUDE_LINES[1]?.replace('architecture/', 'models/shop/'), ...CLAUDE_LINES.slice(2)];
  const written = `# Shop\nRun the tests with npm test.\n\n${lines.join('\n')}\n`;
  expect(await readFile(join(folder, 'CLAUDE.md'), 'utf8')).toBe(written);
  expect(await readFile(join(folder, 'models/shop/seefore.yaml'), 'utf8')).toBe('format: 2\nname: Corner shop\n');

  // The marker is gone, the lines are not: init writes the marker again and leaves CLAUDE.md as it is.
  await rm(join(folder, 'models'), { recursive: true });
  expect(await runIn(folder, ['init', 'models/shop', '--name=Corner shop'])).toEqual({
    code: 0,
    out: ['Wrote models/shop/seefore.yaml, the marker of the model "Corner shop".', 'CLAUDE.md has the lines under "## Architecture" already: nothing is added to it.', 'Next, in Claude Code: /seefore:model'],
    err: [],
  });
  expect(await readFile(join(folder, 'CLAUDE.md'), 'utf8')).toBe(written);
});

test('init with no name, or a name the marker refuses, says so in one line and writes nothing', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-init-'));
  expect(await runIn(folder, ['init'])).toEqual({ code: 1, out: [], err: ['seefore: give the model a name, as in seefore init --name=Shop, or --name="Corner shop" for one with a space'] });
  expect(await runIn(folder, ['init', '--name='])).toHaveProperty('code', 1);
  expect((await runIn(folder, ['init', '--name= Shop'])).err).toEqual(['seefore: `name` starts or ends with a space. Take the space off. Nothing is written.']);
  expect((await runIn(folder, ['init', `--name=${'x'.repeat(101)}`])).err).toEqual(['seefore: The name is longer than 100 characters. Nothing is written.']);
  expect((await runIn(folder, ['init', 'a', 'b', '--name=Shop'])).err).toEqual(['seefore: give one folder, as in seefore init architecture --name=Shop']);
  expect((await runIn(folder, ['init', '--name=Shop', '--json'])).err).toEqual(['seefore: "--json" does not go with "init"']);
  expect(await readdir(folder)).toEqual([]);
});

test('a name YAML would misread is written in quotes, and reads back as it was given', async () => {
  for (const name of ['Shop', 'Corner shop', "Ann's shop", 'true', '1.0', 'null', 'Shop: the back office', 'Shop # two', '#1 shop', '- shop', '"Shop"', "'Shop'", '@shop', '`shop`', '[shop]', '{shop}', 'shop!', '!shop', '&shop', '*shop', '% shop', 'Shop\\n', 'Café']) {
    const text = markerText(name);
    expect(readModel([{ path: 'seefore.yaml', text }]), text).toEqual({ name, records: [], problems: [], rulings: {}, laid: [], walks: {}, held: { endings: { held: 0, of: 0 }, flows: { held: 0, of: 0 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } } });
  }
  expect(markerText('Corner shop')).toBe('format: 2\nname: Corner shop\n');
  expect(markerText('true')).toBe('format: 2\nname: "true"\n');
});
