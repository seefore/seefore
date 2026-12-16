import { existsSync, realpathSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parse } from 'yaml';
import { EXAMPLE } from '../scripts/example.ts';
import type { ModelAnswer, Problem } from '../src/model/answer.ts';
import { changeMark } from '../src/model/mark.ts';
import { readModel } from '../src/model/read.ts';
import { findModel, opener, readOptions, run } from '../src/server/command.ts';
import { readFolder, readTexts } from '../src/server/files.ts';
import { walkLines, walkReport } from '../src/server/report.ts';
import { markerText } from '../src/server/init.ts';
import { CANCEL, marked, changed, enteringModel, goldenModel, recipe, sources, steps } from './golden.ts';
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
  expect(readOptions([], '/here')).toEqual({ server: false, check: false, json: false, open: false, workdir: '/here', port: 4400, failOn: 'error', allowReview: false });
  expect(readOptions(['--server', '--workdir=models/shop', '--port=4411'], '/here')).toEqual({
    server: true,
    check: false,
    json: false,
    open: false,
    workdir: 'models/shop',
    port: 4411,
    failOn: 'error',
    allowReview: false,
  });
  // Port 0 is any free port, and is taken as the server takes it.
  expect(readOptions(['--server', '--port=0', '--open'], '/here')).toMatchObject({ server: true, port: 0, open: true });
  expect(readOptions(['check', '--fail-on=warning'], '/here')).toHaveProperty('failOn', 'warning');
  expect(readOptions(['check', '--allow-review'], '/here')).toHaveProperty('allowReview', true);
  expect(readOptions(['check', '--against=earlier'], '/here')).toHaveProperty('against', join('/here', 'earlier'));
});

test('the options read wrong', () => {
  expect(readOptions(['--x'], '/here')).toEqual({ error: 'unknown option "--x"' });
  expect(readOptions(['shop'], '/here')).toEqual({ error: 'unknown option "shop"' });
  expect(readOptions(['--port=abc'], '/here')).toEqual({ error: 'the port must be a number from 0 to 65535, not "abc"' });
  expect(readOptions(['--port=70000'], '/here')).toHaveProperty('error');
  expect(readOptions(['--port=-1'], '/here')).toHaveProperty('error');
  expect(readOptions(['--workdir='], '/here')).toHaveProperty('error');
  expect(readOptions(['--fail-on=info'], '/here')).toEqual({ error: '--fail-on must be error or warning, not "info"' });
});

test('an option that takes a value takes it after a space as after =, one that takes none never takes the next word, and one left with no value is refused', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-spaced-'));
  const architecture = join(folder, 'architecture');
  expect((await runIn(folder, ['init', '--name', 'Corner shop'])).out[0]).toBe('Wrote architecture/seefore.yaml, the marker of the model "Corner shop".');
  expect(await readFile(join(architecture, 'seefore.yaml'), 'utf8')).toBe('format: 3\nname: Corner shop\n');
  const checked = await runIn('/here', ['check', `--workdir=${architecture}`]);
  expect(checked).toEqual({ code: 0, out: ['0 records read. No problem.'], err: [] });
  expect(await runIn('/here', ['check', '--workdir', architecture])).toEqual(checked);
  expect(await runIn('/here', ['--workdir', architecture, 'check'])).toEqual(checked);
  expect(await runIn('/here', ['check', '--fail-on', 'warning', '--workdir', architecture])).toEqual(checked);
  expect((await runIn('/here', ['--json', 'check', '--workdir', architecture])).code).toBe(0);
  expect(await runIn(folder, ['check', '--json', 'architecture'])).toEqual({ code: 1, out: [], err: ['seefore: unknown option "architecture"'] });
  // The port is taken as the port: the folder is what is wrong, so no server starts.
  expect(await runIn('/here', ['--server', '--port', '4401', '--workdir', 'nowhere'])).toEqual({ code: 1, out: [], err: ['seefore: cannot read the folder "nowhere"'] });
  expect((await runIn('/here', ['--server', '--port', 'abc'])).err).toEqual(['seefore: the port must be a number from 0 to 65535, not "abc"']);
  for (const [args, said] of [
    [['check', '--workdir'], 'give --workdir a value, as in --workdir=<dir>'],
    [['check', '--workdir', '--json'], 'give --workdir a value, as in --workdir=<dir>'],
    [['--server', '--port'], 'give --port a value, as in --port=<n>'],
    [['init', '--name', '-h'], 'give --name a value, as in --name=<name>'],
    [['check', '--fail-on'], 'give --fail-on a value, as in --fail-on=<severity>'],
    [['check', '--against'], 'give --against a value, as in --against=<dir>'],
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
  expect(lines).toEqual(['seefore: run it as "seefore <verb> [<options>]", the verb one of init, check, trace, list, guide, apply, rename, remove, export and --server; see seefore --help']);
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

async function modelFolder(files: Files): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-check-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  for (const file of sources(files)) {
    await mkdir(join(folder, file.path, '..'), { recursive: true });
    await writeFile(join(folder, file.path), file.text);
  }
  return folder;
}

test('trace writes the same verified replay in text and JSON, leaving the model and check report untouched', async () => {
  const files = await readTexts(EXAMPLE);
  const before = await runIn(EXAMPLE, ['check', '--json']);
  const scenario = 'scenario-cancel-a-ride';
  for (const [options, query] of [
    [['--ending=too-late'], 'case=2&took=ok.started&at=3'],
    [['--change=change-late-cancel-fee', '--via=flow-charge-fee', '--ending=cancelled-with-fee'], 'case=1&took=ok.ok.late.ok.ok.ok.ok.ok.ok.ok.ok.ok.ok&at=8'],
    [['--case=2', '--took=ok'], 'case=2&took=ok&at=2'],
    [['--case=1', '--took='], 'case=1&at=1'],
  ] as const) {
    const text = await runIn(join(EXAMPLE, 'scenarios'), ['trace', scenario, ...options]);
    const json = await runIn('/here', ['--workdir', EXAMPLE, 'trace', scenario, ...options.flatMap((opt) => opt.split('=')), '--json']);
    expect(text).toMatchObject({ code: 0, err: [] });
    expect(json).toEqual({ code: 0, err: [], out: [expect.any(String)] });
    const result = JSON.parse(json.out[0]);
    const preview = options[0].startsWith('--change');
    expect(result.url).toBe(`${preview ? '/changes/change-late-cancel-fee' : ''}/scenarios/${scenario}?${query}`);
    expect(text.out.at(-2)).toBe(result.url);
    expect(parse(text.out.at(-1)!)).toEqual({ show: result.show });
    if (options[0] === '--case=2') {
      expect(result.status).toBe('waiting');
      expect(text.out.join('\n')).toContain('waiting · choose started');
    }
  }
  expect(await runIn(EXAMPLE, ['check', '--json'])).toEqual(before);
  expect(await readTexts(EXAMPLE)).toEqual(files);
});

test('trace succeeds when it finds a counterexample or a journey at review, even when check fails', async () => {
  const m = enteringModel();
  m['scenario-refund'].steps = ['flow-hold', { scenario: 'scenario-roll-back', on: { undone: 'refunded' } }];
  const folder = await modelFolder({
    ...m, 'rule-hold': { kind: 'state', name: 'Never hold', change: { 'data-hold': 'status' }, to: 'held', never: true },
  });
  expect((await runIn(folder, ['check'])).code).toBe(1);
  const args = ['trace', 'scenario-refund', '--rule', 'rule-hold', '--ending=review'];
  const text = await runIn(folder, args);
  expect(text).toMatchObject({ code: 0, err: [] });
  expect(text.out.join('\n')).toContain('rule-hold broken before changing');
  const json = await runIn(folder, [...args, '--json']);
  expect(json).toMatchObject({ code: 0, err: [] });
  expect(JSON.parse(json.out[0])).toMatchObject({ broken: ['rule-hold'], show: { case: 1, took: ['ok', 'failed'], at: 1, ending: 'review' } });
  await writeFile(join(folder, 'flows/flow-hold.yaml'), '[');
  const blocked = await runIn(folder, [...args, '--json']);
  expect(blocked).toMatchObject({ code: 1, err: [] });
  expect(JSON.parse(blocked.out[0])).toMatchObject({ status: 'unavailable', reason: 'blocked', blockers: ['flow-hold'] });
});

test('trace rejects bad arguments, unknown selectors and stale choices on stderr even with --json', async () => {
  const root = 'scenario-cancel-a-ride';
  for (const args of [
    [], [root, root], ['scenarios/' + root], ['scenario-missing'], [root, '--ending=lost'], [root, '--rule=rule-missing'],
    [root, '--rule=rule-payment-through-billing'], [root, '--via=flow-charge-fee'], [root, '--via='], [root, '--via'],
    [root, '--via=a', '--via=b'], [root, '--ending=review', '--ending=review'], [root, '--against=.'], [root, '--allow-review'],
    [root, '--near=app-api'], [root, '--bogus'], [root, '--case=1'], [root, '--took=ok'], [root, '--json'],
    ...['0', '-1', '1.1', '1e2', '9007199254740992', '3'].map((n) => [root, `--case=${n}`, '--took=']),
    ...['.ok', 'ok.', 'ok..started'].map((took) => [root, '--case=1', `--took=${took}`]),
  ]) {
    expect(await runIn(EXAMPLE, ['trace', ...args, '--json']), args.join(' ')).toEqual({ code: 1, out: [], err: [expect.stringMatching(/^seefore: .+$/)] });
  }
  for (const [n, took, position] of [[1, 'ok.started', 2], [2, 'ok.started.ok', 3]] as const) {
    expect(await runIn(EXAMPLE, ['trace', root, '--case', String(n), '--took', took, '--json']))
      .toEqual({ code: 1, out: [], err: [expect.stringContaining(`Choice ${position}`)] });
  }
});

test('invalid choices and selectors cannot split a command error across stderr lines', () => {
  const bin = fileURLToPath(new URL('../bin/seefore.js', import.meta.url));
  for (const flags of [['--case=1', '--took=ok.hello\nworld'], ['--via=hello\r\nworld']]) {
    const result = spawnSync(process.execPath, [bin, 'trace', 'scenario-cancel-a-ride', '--json', ...flags], { cwd: EXAMPLE, encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/^seefore: [^\r\n]+\n$/);
    expect(result.stderr).toContain(flags[0] === '--case=1' ? 'hello\\nworld' : 'hello\\r\\nworld');
  }
});

test('trace distinguishes a failed assertion, no path and unavailable evidence in both output modes', async () => {
  const folder = await modelFolder({
    ...enteringModel(), 'scenario-bad': '[', 'rule-bad': '[', 'data-amount': '[',
    'rule-needs': { kind: 'end', name: 'Paid', must: { 'data-amount': { state: 'paid' } } },
    'rule-shape': { kind: 'shape', name: 'Ban topics', never: { kind: 'topic' } },
    'change-edit': { name: 'Edit', prompt: 'Rename.', update: { 'apps/app-shop': { name: 'New shop' } } },
  });
  const root = 'scenario-refund';
  for (const change of [undefined, 'change-edit']) {
    const side = change ? { model: 'after', change } : { model: 'before' };
    const options = change ? ['--change', change] : [];
    for (const [scenario, args, expected] of [
      [root, ['--ending=review'], { status: 'no-match', selectors: { ending: 'review' }, reason: 'no-matching-path' }],
      [root, ['--via=flow-release', '--case=1', '--took='], { status: 'no-match', selectors: { via: 'flow-release', case: 1, took: [] }, reason: 'replay-mismatch' }],
      [root, ['--rule=rule-needs'], { status: 'unavailable', selectors: { rule: 'rule-needs' }, rule: 'rule-needs', reason: 'rule-unavailable', blockers: ['data-amount'] }],
      [root, ['--rule=rule-bad'], { status: 'unavailable', selectors: { rule: 'rule-bad' }, rule: 'rule-bad', reason: 'rule-unavailable' }],
      ['scenario-bad', [], { status: 'unavailable', selectors: {}, reason: 'blocked', blockers: ['scenario-bad'] }],
    ] as const) {
      const request = ['trace', scenario, ...args, ...options];
      expect(await runIn(folder, request)).toEqual({ code: 1, out: [expect.stringContaining(scenario)], err: [] });
      const json = await runIn(folder, [...request, '--json']);
      expect(json).toEqual({ code: 1, out: [expect.any(String)], err: [] });
      expect(JSON.parse(json.out[0])).toEqual({ scenario, ...side, ...expected });
    }
    expect(await runIn(folder, ['trace', root, '--rule=rule-shape', '--json', ...options]))
      .toEqual({ code: 1, out: [], err: [expect.stringContaining('shape rule')] });
  }
});

/** Both output modes give the same exit. Drafts change only review policy, its message and the exit. */
async function checkExits(folder: string, strict: number, draft: number, ...options: string[]) {
  const args = ['check', `--workdir=${folder}`, ...options];
  const text = await runIn('/here', args);
  expect(text).toMatchObject({ code: strict, err: [] });
  expect(await runIn('/here', [...args, '--allow-review'])).toEqual({ ...text, code: draft,
    out: text.out.map(line => line.startsWith('Check failed on unfinished') ? 'Unfinished journeys permitted for this draft.' : line),
  });
  const json = await runIn('/here', [...args, '--json']);
  expect(json).toMatchObject({ code: strict, err: [] });
  expect(json.out).toHaveLength(1);
  const allowed = await runIn('/here', ['--allow-review', '--json', ...args]);
  expect(allowed).toEqual({ ...json, code: draft, out: [json.out[0].replace('"reviewPolicy":"fail"', '"reviewPolicy":"allow"')] });
  return { lines: text.out, result: JSON.parse(json.out[0]) };
}

test.each([2, 4])('a format %i marker stops check before change selection or any record errors', async (format) => {
  const folder = await modelFolder({ 'app-broken': '[' });
  await writeFile(join(folder, 'seefore.yaml'), `format: ${format}\nnew-key: true\n`);
  const plain = await checkExits(folder, 1, 1);
  expect(await checkExits(folder, 1, 1, '--change=change-unknown')).toEqual(plain);
  expect(plain.result).toMatchObject({ records: 0, errors: 1, problems: [{ rule: 'marker-format', line: 1, column: 9 }] });
  for (const field of ['review', 'walks', 'tooLarge', 'rulings', 'held', 'laid', 'change']) expect(plain.result).not.toHaveProperty(field);
  expect(plain.lines[0]).toContain(`This model uses format ${format}. This Seefore reads format 3.`);
  const advice = format === 2 ? 'Rewrite the earlier model' : 'Upgrade Seefore';
  expect(await runIn(folder, ['trace', 'scenario-missing', '--change=change-unknown', '--json']))
    .toEqual({ code: 1, out: [], err: [expect.stringContaining(advice)] });
  expect(plain.lines[1]).toContain(advice);
  const current = await modelFolder({});
  expect((await checkExits(current, 1, 1, `--against=${folder}`)).result.problems).toMatchObject([
    { rule: 'change-incomplete', message: expect.stringContaining(advice) },
  ]);
});

test.each([
  ['unknown-key', 'name: Shop\nextra: bad'],
  ['string-format', 'name: " Shop"'],
])('a selected change keeps the marker’s %s error once in text and JSON', async (rule, marker) => {
  const folder = await modelFolder({
    'change-edit': { name: 'Edit', prompt: 'Add a customer.', add: { 'people/person-customer': { name: 'Customer' } } },
  });
  await writeFile(join(folder, 'seefore.yaml'), `format: 3\n${marker}\n`);
  const base = await readFolder(folder);
  expect(base.problems).toMatchObject([{ file: 'seefore.yaml', rule, severity: 'error' }]);
  const preview = await checkExits(folder, 1, 1, '--change=change-edit');
  expect(preview.result).toMatchObject({ change: 'change-edit', records: 1, errors: 1, problems: base.problems });
  expect(base.laid![0].problems).toEqual(base.problems);
  const [fault] = base.problems;
  expect(preview.lines.filter((s) => s.includes('seefore.yaml:'))).toEqual([
    expect.stringContaining(`seefore.yaml:${fault.line}:${fault.column}: error: ${fault.message}`),
  ]);
});

test('check, trace and list distinguish unreadable changes, unavailable previews and unknown IDs', async () => {
  const folder = await modelFolder({
    'change-foo': '[', 'change-bad': { name: 'No prompt' },
    'changes/refund.yaml': { name: 'Refund', prompt: 'Add a refund.' },
    'change-missing': { name: 'Edit', prompt: 'Edit it.', update: { 'apps/app-absent': { name: 'Edited' } } },
    'change-kept': { name: 'Kept', prompt: 'Keep it.', status: 'applied' },
    'change-refused': { name: 'Refused', prompt: 'Try it.', status: 'rejected', why: 'Remove it.' },
  });
  const { problems } = await readFolder(folder);
  for (const args of [['check'], ['trace', 'scenario-refund'], ['list']]) {
    for (const id of ['change-foo', 'change-bad', 'change-missing', 'refund']) {
      const fault = problems.find((p) => p.file === `changes/${id}.yaml` && p.severity === 'error')!;
      const result = await runIn(folder, [...args, `--change=${id}`, '--json']);
      expect(result).toMatchObject({ code: 1, out: [], err: [expect.stringContaining(`${fault.file}:${fault.line}:${fault.column}`)] });
      expect(result.err[0]).toContain(fault.message);
    }
    for (const [id, message] of [
      ['change-kep', 'nearest is `change-kept`'],
      ['chnage-kept', 'nearest is `change-kept`'],
      ['change-kept', 'is applied'],
      ['change-refused', 'is rejected'],
    ]) {
      expect(await runIn(folder, [...args, '--change', id])).toEqual({ code: 1, out: [], err: [expect.stringContaining(message)] });
    }
  }
});

test('check and list take one bare change ID and refuse incompatible options', async () => {
  const option = '--change=change-edit';
  const wrong = [['--change'], ['--change='], ['--change=changes/change-edit'], ['--change=changes\\change-edit'], ['--change=change-edit.yaml'], [option, '--change', 'change-edit']];
  for (const args of [...wrong.flatMap((flags) => [['check', ...flags], ['list', ...flags]]), ['check', '--against=.', option], ['--server', option]]) {
    expect(await runIn('/here', args), args.join(' ')).toEqual({ code: 1, out: [], err: [expect.stringContaining('--change')] });
  }
});

test('a change can restore a hidden scenario even with a faulty base, another proposal and a broken review', async () => {
  const { 'scenario-roll-back': missing, ...base } = enteringModel();
  const folder = await modelFolder({
    ...base,
    'change-repair': { name: 'Repair', prompt: 'Restore the rollback.', add: { 'scenarios/scenario-roll-back': missing } },
    'change-other': { name: 'Other', prompt: 'Replace refund with cancel.', remove: ['scenarios/scenario-refund'], add: { 'scenarios/scenario-cancel': CANCEL['scenario-cancel'] } },
    'change-bad': '[', 'review-repair': '[',
  });
  const today = (await checkExits(folder, 1, 1)).result;
  expect(today.laid.map((side: { change: string }) => side.change)).toEqual(['change-other', 'change-repair']);
  const repair = await checkExits(folder, 0, 0, '--change=change-repair');
  expect(repair.result).toMatchObject(today.laid[1]);
  expect(repair.result).toMatchObject({ addedScenarios: ['scenario-roll-back'], removedScenarios: [], errors: 0, warnings: 0 });
  expect(Object.keys(repair.result.walks)).toEqual(['scenario-refund']);
  expect(repair.result).not.toHaveProperty('notWalked');
  expect(repair.lines.filter((s) => s.startsWith('scenario-roll-back'))).toEqual(['scenario-roll-back  added (hidden)']);
  expect(repair.lines).toContain('1 scenario walked.');

  const other = await checkExits(folder, 1, 1, '--change=change-other');
  expect(other.result).toMatchObject(today.laid[0]);
  expect(other.result).toMatchObject({ addedScenarios: ['scenario-cancel'], removedScenarios: ['scenario-refund'] });
  expect(other.result.walks).toEqual({});
  expect(other.result.notWalked).toEqual({ 'scenario-cancel': ['scenario-cancel'] });
  expect(other.lines).toEqual(expect.arrayContaining(['scenario-refund  removed', 'scenario-cancel  added', 'scenario-cancel  not walked, blocked by scenario-cancel']));
});

test('a selected change reports projected errors once, sorted with its own warnings at their original paths', async () => {
  const folder = await modelFolder({
    ...enteringModel(),
    'change-bad': {
      name: 'Release', prompt: 'Only release shipped orders.',
      base: { 'apps/app-shop': { name: 'deadbeef' } }, update: { 'apps/app-shop': { name: 'Counter' } },
      add: {
        'rules/rule-shipped': { kind: 'state', name: 'Only release shipped orders', change: { 'data-order': 'status' }, to: 'released', must: { 'data-order': { status: 'shipped' } } },
        'scenarios/scenario-broken': { name: 'Broken', feature: 'feature-refund', steps: ['flow-unknown'] },
      },
    },
  });
  const base = await readFolder(folder);
  const selected = await checkExits(folder, 1, 1, '--change=change-bad');
  expect(selected.result).toMatchObject({ errors: 2, warnings: 1, rulings: { 'rule-shipped': { state: 'broken', looked: 1, breaks: ['flow-release'], debt: [] } } });
  const problems = selected.result.problems.filter((p: Problem) => p.severity !== 'info');
  expect(problems).toEqual([
    base.problems.find((p) => p.rule === 'change-behind'),
    expect.objectContaining({ file: 'changes/change-bad.yaml', field: 'add', rule: 'scenario-steps', projected: expect.objectContaining({ file: 'scenarios/scenario-broken.yaml' }) }),
    base.laid![0].problems.find((p) => p.rule === 'rules/rule-shipped'),
  ]);
  expect(selected.lines).toContain('rule-shipped  broken');
  expect(selected.lines.filter((line) => /: (warning|error): /.test(line))).toEqual([
    expect.stringMatching(/^changes\/change-bad.yaml:/), expect.stringMatching(/^changes\/change-bad.yaml:/), expect.stringMatching(/^Preview: flows\/flow-release.yaml:/),
  ]);
});

test('only warnings on the selected change count with --fail-on=warning', async () => {
  const folder = await modelFolder({
    ...enteringModel(),
    'change-first': { name: 'First', prompt: 'Rename.', base: { 'apps/app-shop': { name: 'deadbeef' } }, update: { 'apps/app-shop': { name: 'First' } } },
    'change-second': { name: 'Second', prompt: 'Rename.', update: { 'apps/app-shop': { name: 'Second' } } },
  });
  const option = '--change=change-first';
  const checked = await checkExits(folder, 0, 0, option);
  expect(await checkExits(folder, 1, 1, option, '--fail-on=warning')).toEqual(checked);
  expect(checked.result.problems.filter((p: Problem) => p.severity === 'warning')).toMatchObject([
    { record: 'change-first', rule: 'change-behind' }, { record: 'change-first', rule: 'change-same-key' },
  ]);
});

test('one proposed walk can hit the limit during search without changing the base or hiding another walk', async () => {
  const states = Object.fromEntries([10, 10, 10, 5].map((n, i) => [`flag-${i}`, Array.from({ length: n }, (_, j) => `tag-${j}`)]));
  const model = enteringModel();
  const folder = await modelFolder({
    ...model, ...CANCEL,
    'change-many': {
      name: 'Many starts', prompt: 'Try more starts.',
      add: { 'data/data-flags': { name: 'Flags', states } },
      update: { 'scenarios/scenario-refund': { init: { 'data-flags': states } } },
    },
  });
  const base = JSON.parse((await runIn(folder, ['check', '--json'])).out[0]);
  expect(base).not.toHaveProperty('tooLarge');
  expect(Object.keys(base.walks)).toHaveLength(2);
  const preview = await checkExits(folder, 1, 1, '--change=change-many');
  expect(preview.result).toMatchObject(base.laid[0]);
  expect(Object.keys(preview.result.walks)).toEqual(['scenario-cancel']);
  expect(preview.result.tooLarge).toEqual({ 'scenario-refund': { configs: 10000, limit: 10000, journeys: null, truncated: true } });
  const traced = await runIn(folder, ['trace', 'scenario-refund', '--change=change-many', '--json']);
  expect(traced).toMatchObject({ code: 1, err: [] });
  expect(JSON.parse(traced.out[0])).toEqual({ status: 'unavailable', scenario: 'scenario-refund', model: 'after', change: 'change-many', selectors: {}, reason: 'run-too-large' });
  expect(preview.result).not.toHaveProperty('notWalked');
  expect(preview.lines).toContain('scenario-refund  stopped at the limit, 10 000 / 10 000 configurations');
  expect(preview.lines).toContain('1 of 2 scenarios walked. 1 cut short, 0 blocked.');
});

test('the plain size notice includes small walks and counts endings even with additional saved examples', () => {
  const files = changed((m) => {
    m['scenario-pay'].init = { 'data-card': { status: ['active', 'expired'] } };
    m['rule-active'] = { kind: 'state', name: 'A card turns active only from nothing', change: { 'data-card': 'status' }, to: 'active', must: { 'data-card': { status: 'unset' } } };
  });
  const model = readModel(sources(files));
  expect(model.walks!['scenario-pay'].journeys).toHaveLength(6);
  const report = walkReport(model);
  const walk = report.walks['scenario-pay'];
  expect(walk.journeys).toBe(5);
  walk.configs = 7999;
  expect(walkLines(report)).toEqual(['scenario-pay  5 journeys, 7 999 / 10 000 configurations']);
  walk.configs = 8000;
  expect(walkLines(report)).toEqual(['scenario-pay  5 journeys, 8 000 / 10 000 configurations']);
});

test('every verb finds the model: the folder given, else this folder, else architecture/ in it, else the nearest above that has either', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-find-'));
  expect(findModel(folder)).toBe(folder);
  const architecture = join(folder, 'architecture');
  expect((await runIn(folder, ['init', '--name=Shop'])).code).toBe(0);
  expect(findModel(folder)).toBe(architecture);
  expect(findModel(folder, 'elsewhere')).toBe('elsewhere');
  expect(findModel(architecture)).toBe(architecture);
  // From a folder below the top, and from a folder of the model itself: the nearest above. The folder given is still taken as given.
  await mkdir(join(folder, 'src/deep'), { recursive: true });
  await mkdir(join(architecture, 'systems'));
  expect(findModel(join(folder, 'src/deep'))).toBe(architecture);
  expect(findModel(join(architecture, 'systems'))).toBe(architecture);
  expect(findModel(join(folder, 'src/deep'), '.')).toBe('.');
  expect(await runIn(join(folder, 'src/deep'), ['check'])).toEqual({ code: 0, out: ['0 records read. No problem.'], err: [] });
  expect(await runIn(join(architecture, 'systems'), ['list'])).toEqual({ code: 0, out: ['No records yet.'], err: [] });
  // A model nearer by wins over one further up.
  await mkdir(join(folder, 'src/architecture'));
  await writeFile(join(folder, 'src/architecture/seefore.yaml'), 'format: 3\nname: Inner\n');
  expect(findModel(join(folder, 'src/deep'))).toBe(join(folder, 'src/architecture'));
  await rm(join(folder, 'src/architecture'), { recursive: true });
  // It looks no further up than the top of a repository: a model above that is another's.
  await mkdir(join(folder, 'src/.git'));
  expect(findModel(join(folder, 'src/deep'))).toBe(join(folder, 'src/deep'));
  expect(await runIn(join(folder, 'src/deep'), ['check'])).toEqual({ code: 1, out: [], err: [`seefore: "${join(folder, 'src/deep')}" is not a model: it has no seefore.yaml`] });
  await rm(join(folder, 'src'), { recursive: true });
  await rm(join(architecture, 'systems'), { recursive: true });
  expect(readOptions(['check'], folder)).toHaveProperty('workdir', architecture);
  expect(await runIn(folder, ['check'])).toEqual({ code: 0, out: ['0 records read. No problem.'], err: [] });
  expect(await runIn(folder, ['check', '--json'])).toEqual({ code: 0, out: [JSON.stringify({ folder: 'architecture', name: 'Shop', records: 0, recordCounts: { model: 0, changes: 0, reviews: 0 }, reviewPolicy: 'fail', errors: 0, warnings: 0, infos: 0, problems: [], review: 0, walks: {}, rulings: {}, held: { endings: { held: 0, of: 0 }, flows: { held: 0, of: 0 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } }, laid: [] })], err: [] });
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
  // Its journey runs past its one step to `review`. The step does nothing, and the last line says so.
  const unfinished = await checkExits(architecture, 1, 0);
  const size = 'scenario-order  1 journey, 1 / 10 000 configurations';
  const review = ['  `scenario-order` (1 journey)', '    flow-take.ok, past the last step', 'Check failed on unfinished journeys. Use `--allow-review` while drafting.'];
  expect(unfinished.lines.slice(-7)).toEqual(['6 records read. 0 errors, 0 warnings. 4 for information.', size, '1 scenario walked. 1 journey ends at `review`.', ...review, 'Flows that do something: 0 of 1.']);
  expect(unfinished.result).toMatchObject({ review: 1, walks: { 'scenario-order': { endings: { review: 1 } } }, held: { endings: { held: 0, of: 0 }, flows: { held: 0, of: 1 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } } });
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [{flow: flow-take, on: {ok: taken}}]\nends: {taken: {name: Taken.}}\n');
  // Routed to an ending, the step ends the journey, and does something; the ending asks nothing.
  expect((await runIn(folder, ['check'])).out.slice(-4)).toEqual(['6 records read. No problem. 3 for information.', size, '1 scenario walked.', 'Endings that ask something: 0 of 1.']);
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [flow-take]\n');
  // Each rule of the team is judged, and the check says what the rules came to.
  await mkdir(join(architecture, 'rules'));
  await writeFile(join(architecture, 'rules/rule-api-in-the-shop.yaml'), 'kind: shape\nname: Every app is in the shop\neach: {kind: apps}\nmust: {within: system-shop}\n');
  await writeFile(join(architecture, 'rules/rule-no-queue.yaml'), 'kind: shape\nname: Every queue is in the shop\neach: {kind: queue}\nmust: {within: system-shop}\n');
  const judged = await checkExits(architecture, 1, 0);
  expect(await checkExits(architecture, 1, 1, '--fail-on=warning')).toEqual(judged);
  expect(judged.lines.slice(-8)).toEqual(['8 records read. 0 errors, 1 warning. 4 for information.', size, '1 scenario walked. 1 journey ends at `review`.', ...review, '2 rules: 1 holds, 1 looks at nothing.', 'Flows that do something: 0 of 1.']);
  expect(judged.lines).toContain('rules/rule-no-queue.yaml:1:1: warning: The rule `rule-no-queue`, “Every queue is in the shop” looks at nothing: as written it cannot break.');
  // A scenario too large to walk is told so, and the check says how many it walked.
  const flags = Array.from({ length: 14 }, (_, index) => `flag-${index}: [raised, lowered]`);
  await mkdir(join(architecture, 'data'));
  await writeFile(join(architecture, 'data/data-flags.yaml'), `name: Flags\nstates:\n  ${flags.join('\n  ')}\n`);
  await writeFile(join(architecture, 'scenarios/scenario-many.yaml'), `name: Order in every case\nfeature: feature-ordering\ninit:\n  data-flags:\n    ${flags.join('\n    ')}\nsteps: [flow-take]\n`);
  const large = await runIn(folder, ['check']);
  expect(large.code).toBe(1);
  expect(large.out).toContain('scenarios/scenario-many.yaml:4:3: error: The scenario has more than 10 000 configurations in its starting cases alone: each combination of the tags `init` lists is one. It is not walked.');
  expect(large.out).toContain('scenario-many  stopped before search, 0 / 10 000 configurations');
  const report = JSON.parse((await runIn(folder, ['check', '--json'])).out[0]);
  expect(report.tooLarge).toEqual({ 'scenario-many': { configs: 0, limit: 10000, truncated: true, journeys: null } });
  const traced = await runIn(folder, ['trace', 'scenario-many', '--json']);
  expect(JSON.parse(traced.out[0])).toEqual({ status: 'unavailable', scenario: 'scenario-many', model: 'before', selectors: {}, reason: 'run-too-large' });
  expect(Object.keys(report.walks)).toEqual(['scenario-order']);
  expect(report.review).toBe(1);
  expect(report).not.toHaveProperty('notWalked');
  expect(large.out.slice(-6)).toEqual(['1 of 2 scenarios walked. 1 cut short, 0 blocked. 1 journey ends at `review`.', ...review, '2 rules: 1 holds, 1 looks at nothing.', 'Flows that do something: 0 of 1.']);
  await rm(join(architecture, 'scenarios/scenario-many.yaml'));
  await rm(join(architecture, 'data'), { recursive: true });
  // A hidden scenario is walked inside the scenario that enters it, not by itself: it is not counted among those walked.
  await writeFile(join(architecture, 'scenarios/scenario-take.yaml'), 'name: Take\nhidden: true\nsteps: [{flow: flow-take, on: {ok: taken}}]\nends: {taken: {name: Taken.}}\n');
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [{scenario: scenario-take, on: {taken: done}}]\nends: {done: {name: Done.}}\n');
  expect((await runIn(folder, ['check'])).out.slice(-3)).toEqual(['1 scenario walked.', '2 rules: 1 holds, 1 looks at nothing.', 'Endings that ask something: 0 of 2.']);
  expect(JSON.parse((await runIn(folder, ['check', '--json'])).out[0] as string).walks).toEqual({ 'scenario-order': { endings: { done: 1 }, review: [], broken: [], configs: 2, limit: 10000, truncated: false, journeys: 1 } });
  await rm(join(architecture, 'scenarios/scenario-take.yaml'));
  await writeFile(join(architecture, 'scenarios/scenario-order.yaml'), 'name: Order\nfeature: feature-ordering\nsteps: [flow-take]\n');
  await writeFile(join(architecture, 'apps/app-api.yaml'), 'name: API\nin: system-shop\n');
  // A scenario that needs a record with an error is not walked, and the check says which and why.
  expect((await runIn(folder, ['check'])).out.slice(-4)).toEqual(['0 of 1 scenarios walked.', 'Not walked: `scenario-order`, which needs `app-api`.', '2 rules: 2 not judged.', 'Flows that do something: 0 of 1.']);
  expect((await checkExits(architecture, 1, 1)).result).toMatchObject({ review: 0, walks: {}, notWalked: { 'scenario-order': ['app-api'] } });
  await rm(folder, { recursive: true, force: true });
});

test('the last lines name the first three records a scenario waits for, and say `walked whole` where a walk was cut short', async () => {
  const lay = async (files: Files) => (await runIn(await modelFolder(files), ['check'])).out;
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
  const both = await lay({ ...cut, 'rule-unseen': { name: 'Released on approval', kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-card': { status: 'active' } } } });
  expect(both.filter(line => line.includes('the rule found no break'))).toHaveLength(1);
  expect(both.join(' ')).toMatch(/rule-unseen.*no matching observation/);
  expect(both).toContain('2 rules: 2 not judged. Of those not judged, 1 found no break in the scenarios that were walked whole.');
  expect(said.filter((line) => line.includes(': error: ')).length).toBe(1);
  expect(said.slice(-3, -1)).toEqual(['1 of 2 scenarios walked. 1 cut short, 0 blocked.', '1 rule: 1 not judged. Of those not judged, 1 found no break in the scenarios that were walked whole.']);
});

test('--help says the verbs, a line each, and the options of one', async () => {
  const all = await runIn('/here', ['--help']);
  expect(all.code).toBe(0);
  expect(all.err).toEqual([]);
  const verbs = all.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0]);
  expect(verbs).toEqual(['init', 'check', 'trace', 'list', 'guide', 'apply', 'rename', 'remove', 'export', '--server']);
  expect(all.out.at(-1)).toBe('"seefore --version" says which version of seefore this is.');
  expect(await runIn('/here', ['-h'])).toEqual(all);

  const check = await runIn('/here', ['check', '--help']);
  expect(check.code).toBe(0);
  expect(check.out[0]).toBe('seefore check [--workdir=<dir>] [--change=<id> | --against=<dir>] [--scenario=<id>] [--json] [--fail-on=<severity>] [--allow-review]');
  expect(check.out[1]).toContain('Exits with 1 on errors or when a journey in the base model or selected preview ends at review');
  expect(check.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0])).toEqual(['--workdir=<dir>', '--change=<id>', '--scenario=<id>', '--against=<dir>', '--json', '--fail-on=<severity>', '--allow-review']);
  expect(check.out.find((line) => line.trim().startsWith('--change'))).toContain('Preview one open change without applying it');
  expect(check.out.find((line) => line.trim().startsWith('--json'))).toMatch(/journeys at review, endings, walk sizes and rule verdicts.*coverage and open change previews/);
  expect(check.out.find((line) => line.trim().startsWith('--fail-on'))).toContain('Use warning to fail on warnings too. Defaults to error');
  expect(check.out.find((line) => line.trim().startsWith('--allow-review'))).toContain('Errors still fail the check, as do warnings with --fail-on=warning');
  expect(await runIn('/here', ['check', '-h'])).toEqual(check);
  const trace = await runIn('/here', ['trace', '-h']);
  expect(trace.out[0]).toContain('seefore trace <scenario>');
  expect(trace.out.slice(2).map((line) => line.trim().split(' ')[0])).toEqual(['<scenario>', '--change=<id>', '--ending=<id>', '--rule=<id>', '--via=<step|flow|callee>', '--case=<n>', '--took=<a.b.c>', '--json', '--workdir=<dir>']);
  const guide = await runIn('/here', ['guide', '--help']);
  expect(guide.out[0]).toBe('seefore guide [<topic> | recipes | <recipe>]');
  expect(guide.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0])).toEqual(['<topic>', 'recipes', '<recipe>']);
  const server = await runIn('/here', ['--server', '--help']);
  expect(server.out[0]).toBe('seefore --server [--workdir=<dir>] [--port=<n>] [--open]');
  expect(server.out.filter((line) => line.startsWith('  ')).map((line) => line.trim().split(' ')[0])).toEqual(['--workdir=<dir>', '--port=<n>', '--open']);
  expect(server.out.find((line) => line.trim().startsWith('--workdir'))).toMatch(/Else the current folder when it holds seefore\.yaml, else architecture\/ in it, else the nearest folder above that has either, up to the top of the repository$/);
  expect(server.out.find((line) => line.trim().startsWith('--port'))).toMatch(/4400 when left out, and with 0 any that is free$/);
  expect(server.out.find((line) => line.trim().startsWith('--open'))).toMatch(/Opens the page in a browser once it is served: the browser of this machine, or the program BROWSER names$/);
  const list = await runIn('/here', ['list', '--help']);
  expect(list.out[0]).toBe('seefore list [<folder>...] [--near=<id>] [--change=<id>] [--json] [--workdir=<dir>]');
  expect(list.out.find((line) => line.trim().startsWith('--json'))).toMatch(/One line of JSON in place of the lines: the same records, each whole, with its kind, its id, its file and what it holds; and the files not listed for an error$/);
  const init = await runIn('/here', ['init', '--help']);
  const description = 'Starts a model by writing only seefore.yaml in the model folder';
  expect(all.out.find((line) => line.trim().startsWith('init '))).toContain(description);
  expect(init.out.slice(0, 2)).toEqual(['seefore init [<dir>] --name=<name>', `${description}.`]);
  expect(await runIn('/here', ['draw', '--help'])).toEqual({ code: 1, out: [], err: ['seefore: there is no verb "draw"; see seefore --help'] });
});

test('list --json gives one line of JSON: the records listed, each whole with what it holds, so that many are read at once', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-list-json-'));
  const lay = async (path: string, text: string) => {
    await mkdir(join(folder, path, '..'), { recursive: true });
    await writeFile(join(folder, path), text);
  };
  await lay('seefore.yaml', 'format: 3\nname: Shop\n');
  await lay('systems/system-shop.yaml', 'name: Shop\n');
  await lay('apps/app-api.yaml', 'name: API\nin: system-shop\nkind: service\n');
  await lay('data/data-order.yaml', 'name: Order\nstates:\n  status: [placed, paid]\n');
  await lay('flows/flow-pay.yaml', 'name: Pay\nat: app-api\noutcomes:\n  ok: {name: Paid, set: {data-order: {status: paid}}}\n  declined: {name: Declined}\n');
  const json = async (...args: string[]): Promise<Record<string, unknown>> => {
    const said = await runIn(folder, ['list', '--json', ...args]);
    expect(said.code).toBe(0);
    expect(said.err).toEqual([]);
    expect(said.out.length).toBe(1);
    return JSON.parse(said.out[0] as string) as Record<string, unknown>;
  };
  const system = { kind: 'systems', id: 'system-shop', file: 'systems/system-shop.yaml', fields: { name: 'Shop' } };
  const app = { kind: 'apps', id: 'app-api', file: 'apps/app-api.yaml', fields: { name: 'API', in: 'system-shop', kind: 'service' } };
  const order = { kind: 'data', id: 'data-order', file: 'data/data-order.yaml', fields: { name: 'Order', states: { status: ['placed', 'paid'] } } };
  const pay = { kind: 'flows', id: 'flow-pay', file: 'flows/flow-pay.yaml', fields: { name: 'Pay', at: 'app-api', outcomes: { ok: { name: 'Paid', set: { 'data-order': { status: 'paid' } } }, declined: { name: 'Declined' } } } };
  // The records in the order of the lines, each whole: the states of a thing and the results of a flow are there, and no file is opened for them.
  expect(await json()).toEqual({ folder: folder.split(sep).at(-1), name: 'Shop', records: [system, app, order, pay], notListed: [] });
  expect((await runIn(folder, ['list'])).out.map((line) => line.split('  ')[0])).toEqual(['systems/system-shop', 'apps/app-api', 'data/data-order', 'flows/flow-pay']);
  // Some folders alone, as the lines.
  expect(await json('data', 'flows')).toMatchObject({ records: [order, pay] });
  // Near a record: the record, each it names and each that names it.
  expect(await json('--near=app-api')).toMatchObject({ record: app, names: [system], namedBy: [pay] });
  expect(await json('--near=app-api')).not.toHaveProperty('records');
  // The model as a change would make it: each record the change touches says what it does to it.
  await lay('changes/change-ledger.yaml', 'name: A ledger\nprompt: Keep a ledger.\nadd:\n  stores/store-ledger: {name: Ledger, in: system-shop, kind: database}\nupdate:\n  apps/app-api: {name: The API}\nremove:\n  - data/data-order\n');
  const laid = (await json('--change=change-ledger')) as { records: { id: string; change?: string; fields: Record<string, unknown> }[] };
  expect(laid.records.map((record) => [record.id, record.change])).toEqual([['system-shop', undefined], ['app-api', 'update'], ['store-ledger', 'add'], ['data-order', 'remove'], ['flow-pay', undefined]]);
  expect(laid.records.find((record) => record.id === 'app-api')?.fields['name']).toBe('The API');
  expect(laid).toHaveProperty('notListed', []);
  // The changes: each whole, and while it is not decided, who is next on it and its mark, as its line says them.
  const changes = (await json('changes')) as { changes: { id: string; next?: string; mark?: string; fields: Record<string, unknown> }[] };
  const line = (await runIn(folder, ['list', 'changes'])).out[0]?.split('  ') ?? [];
  expect(changes.changes.map((change) => [`changes/${change.id}`, change.fields['name'], change.next, change.mark])).toEqual([line]);
  expect(changes.changes[0]?.fields['add']).toEqual({ 'stores/store-ledger': { name: 'Ledger', in: 'system-shop', kind: 'database' } });
  // A file with an error is no record: the JSON names it, as the last line of the lines does.
  await lay('stores/store-broken.yaml', 'name: "Left open\n');
  expect(await json()).toMatchObject({ records: [system, app, order, pay], notListed: ['stores/store-broken.yaml'] });
  expect((await runIn(folder, ['list'])).out.at(-1)).toBe('Not listed, since it has an error: stores/store-broken.yaml. `seefore check` says what.');
  // What is wrong is said as without --json: one line, and 1.
  expect(await runIn(folder, ['list', '--json', 'aps'])).toEqual({ code: 1, out: [], err: [(await runIn(folder, ['list', 'aps'])).err[0] as string] });
  expect((await runIn(folder, ['list', '--json', '--near=app-apy'])).err).toEqual(['seefore: No record has the id `app-apy`. The nearest id is `app-api`.']);
  // An empty model gives no records, where the lines say "No records yet."
  const empty = await mkdtemp(join(tmpdir(), 'seefore-list-empty-'));
  await writeFile(join(empty, 'seefore.yaml'), 'format: 3\nname: Shop\n');
  expect(JSON.parse((await runIn(empty, ['list', '--json'])).out[0] as string)).toEqual({ folder: empty.split(sep).at(-1), name: 'Shop', records: [], notListed: [] });
  await rm(folder, { recursive: true, force: true });
  await rm(empty, { recursive: true, force: true });
});

test('a mistyped topic of guide gets the nearest one named, a recipe among them, as the other verbs do for an id', async () => {
  expect((await runIn('/here', ['guide', 'scenarois'])).err[0]).toMatch(/^seefore: There is no topic `scenarois`\. The nearest is `scenarios`\. The topics are the folders /);
  expect((await runIn('/here', ['guide', 'a-lost-repl'])).err[0]).toMatch(/^seefore: There is no topic `a-lost-repl`\. The nearest is `a-lost-reply`\. /);
  expect((await runIn('/here', ['guide', 'recipe'])).err[0]).toMatch(/^seefore: There is no topic `recipe`\. The nearest is `recipes`\. /);
  expect((await runIn('/here', ['guide', 'zzzzzz'])).err[0]).toMatch(/^seefore: There is no topic `zzzzzz`\. The topics are the folders /);
});

test('the program that opens the page: the one BROWSER names, else the one of the system', () => {
  const address = 'http://127.0.0.1:4400';
  expect(opener(address, 'darwin')).toEqual(['open', address]);
  expect(opener(address, 'linux')).toEqual(['xdg-open', address]);
  expect(opener(address, 'win32')).toEqual(['cmd', '/c', 'start', '', address]);
  expect(opener(address, 'darwin', '/usr/bin/firefox')).toEqual(['/usr/bin/firefox', address]);
  expect(opener(address, 'linux', '')).toEqual(['xdg-open', address]);
});

test('--open goes with --server alone', async () => {
  expect(await runIn('/here', ['check', '--open'])).toEqual({ code: 1, out: [], err: ['seefore: --open goes with "--server"'] });
  expect(await runIn('/here', ['--server', '--json'])).toEqual({ code: 1, out: [], err: ['seefore: --json goes with "check", "trace" and "list"'] });
  expect(await runIn('/here', ['list', '--open'])).toEqual({ code: 1, out: [], err: ['seefore: unknown option "--open"'] });
});

test('the server with port 0 takes a free port and says which; with --open it gives the address to the program that opens a browser, and goes on where there is none', async () => {
  const root = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
  expect(await readFile(root('dist/ui/index.html'), 'utf8').catch(() => ''), 'the page is built: run "npm run build" first').not.toBe('');
  const folder = await mkdtemp(join(tmpdir(), 'seefore-open-'));
  await writeFile(join(folder, 'seefore.yaml'), 'format: 3\nname: Shop\n');
  await mkdir(join(folder, 'technologies'));
  await writeFile(join(folder, 'technologies/tech-go.yaml'), 'name: Go\n');
  // In place of a browser: a program that writes down each word it is given, a line each; and one that starts and ends with a fault, as `xdg-open` does on a machine with no screen.
  const opened = join(folder, 'opened');
  const browser = join(folder, 'browser');
  await writeFile(browser, `#!/bin/sh\nprintf '%s\\n' "$@" > "${opened}"\n`);
  await chmod(browser, 0o755);
  const failing = join(folder, 'failing');
  await writeFile(failing, '#!/bin/sh\nexit 3\n');
  await chmod(failing, 0o755);
  /** Starts the command, waits for the line that says its address, gives `then` the address and what the command wrote as an error, and stops it. */
  const served = async (BROWSER: string, then: (address: string, err: () => string) => Promise<void>): Promise<void> => {
    const child = spawn(process.execPath, [root('bin/seefore.js'), '--server', '--port=0', '--open'], { cwd: folder, env: { ...process.env, BROWSER } });
    let out = '';
    let err = '';
    child.stderr.on('data', (chunk) => (err += String(chunk)));
    try {
      const address = await new Promise<string>((done, fail) => {
        child.stdout.on('data', (chunk) => {
          out += String(chunk);
          const found = /^seefore: (http:\/\/127\.0\.0\.1:\d+)$/m.exec(out);
          if (found) done(found[1] as string);
        });
        child.once('exit', () => fail(new Error(`the command ended before it said its address: ${out}${err}`)));
      });
      expect(out).toContain('seefore: 0 errors, 0 warnings, 1 info.');
      await then(address, () => err);
    } finally {
      child.kill();
    }
  };
  const until = async (holds: () => Promise<boolean>): Promise<boolean> => {
    for (let tries = 0; tries < 100; tries++) {
      if (await holds()) return true;
      await new Promise((done) => setTimeout(done, 50));
    }
    return false;
  };
  await served(browser, async (address) => {
    // A free port, not 0, and the model is served there.
    expect(address).not.toBe('http://127.0.0.1:0');
    expect(((await (await fetch(`${address}/api/model`)).json()) as ModelAnswer).name).toBe('Shop');
    // The program was given that address, and nothing else.
    expect(await until(async () => (await readFile(opened, 'utf8').catch(() => '')) === `${address}\n`)).toBe(true);
  });
  // No such program, or one that starts and ends with a fault: one line says so, with the address to open, and the server goes on.
  for (const program of [join(folder, 'no-browser'), failing]) {
    await served(program, async (address, err) => {
      expect(await until(async () => err() !== ''), program).toBe(true);
      expect(err(), program).toBe(`seefore: cannot open a browser with "${program}"; open ${address} yourself\n`);
      expect((await fetch(`${address}/api/model`)).status).toBe(200);
    });
  }
  await rm(folder, { recursive: true, force: true });
}, 30_000);

test('--version prints the version of package.json and ends with 0', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  expect(await runIn('/here', ['--version'])).toEqual({ code: 0, out: [`seefore ${version}`], err: [] });
});

test('check --against compares the two bases, keeping the open proposal and current walks separate', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  const ref = await modelFolder({ ...records, 'change-skip': '[', 'review-skip': '[' });
  const flow = records['flow-submit-charge'];
  delete flow['send'];
  delete flow['data'];
  const base = await modelFolder(records);
  const alone = await checkExits(base, 0, 0);
  expect(alone.result.warnings).toBe(0);
  const against = `--against=${ref}`;
  const compared = await checkExits(base, 0, 0, against);
  expect(compared.result).toMatchObject({ warnings: 1, errors: 0, walks: alone.result.walks, held: alone.result.held, rulings: alone.result.rulings });
  expect(compared.result.problems).toMatchObject([{ file: 'flows/flow-submit-charge.yaml', rule: 'change-operation', severity: 'warning', message: expect.stringMatching(/flow-submit-charge.*send.*system-processor.*data-payment/) }]);
  expect(compared.lines.join('\n')).toContain(ref);
  expect(compared.lines.join('\n')).toContain('Mend: Confirm');
  expect(await checkExits(base, 1, 1, against, '--fail-on=warning')).toEqual(compared);
  // The reference is relative to the invocation, even with an explicit target elsewhere.
  expect(await runIn(ref, ['check', '--against', '.', `--workdir=${base}`])).toEqual({ code: 0, out: compared.lines, err: [] });
  const ends = structuredClone(records['scenario-worker-charge']['ends']) as Record<string, Record<string, unknown>>;
  delete ends['accepted']['require'];
  const folder = await modelFolder({ ...records, 'change-drop': marked(records, { name: 'Drop the check', prompt: 'Try it.', update: { 'scenarios/scenario-worker-charge': { ends } } }) });
  const both = await checkExits(folder, 0, 0, against);
  expect(both.result.problems.filter((p: { severity: string }) => p.severity === 'warning')).toMatchObject([
    { file: 'changes/change-drop.yaml', rule: 'change-ending', message: expect.stringMatching(/#accepted.*answer: accepted/) },
    { file: 'flows/flow-submit-charge.yaml', rule: 'change-operation' },
  ]);
});

test('check --against still compares a scenario with a journey left at review', async () => {
  const { records } = recipe('a-part-the-model-lacks.md');
  const ref = await modelFolder(records);
  const ends = records['scenario-upload-a-photo']['ends'] as Record<string, Record<string, unknown>>;
  delete ends['no-address']['require'];
  const folder = await modelFolder(records);
  const against = `--against=${ref}`;
  const compared = await checkExits(folder, 1, 0, against);
  expect(compared.result).toMatchObject({ review: 1, errors: 0, warnings: 1 });
  expect(compared.result.problems).toContainEqual(expect.objectContaining({ rule: 'change-ending', field: 'ends', line: 11, column: 3, message: expect.stringMatching(/#no-address.*address: refused/) }));
  expect(await checkExits(folder, 1, 1, against, '--fail-on=warning')).toEqual(compared);
});

test('check --json keeps paths to steps outside the saved journeys private to the viewer', async () => {
  const folder = await modelFolder(recipe('a-code-sent-back.md').records);
  const id = 'scenario-check-a-code-never-kept';
  expect((await readFolder(folder)).walks?.[id]?.stepPaths).toHaveLength(1);
  const result = await runIn(folder, ['check', '--json']);
  expect(JSON.parse(result.out[0]).walks[id]).toEqual({ endings: { 'not-back': 1 }, review: [], broken: [], cut: true, journeys: 1, configs: 3, limit: 10000, truncated: false });
});

test('dry run and apply both report outstanding decisions and invalid reviews without refusing the change', async () => {
  const change = marked(enteringModel(), { name: 'Refund', prompt: 'Clarify the refund.', update: { 'flows/flow-pay-back': { name: 'Refund the order' } } });
  const question = { name: 'Refund window', severity: 'question', about: ['need'], finding: 'No limit.', recommendation: 'How long?' };
  for (const [review, expected] of [
    [{ read: changeMark(change), points: { window: question } }, 'Review: 1 question for the person.'],
    ['read: [', 'Review: invalid.'],
  ] as const) {
    const folder = await modelFolder({ ...enteringModel(), 'change-refund': change, 'review-refund': review });
    if (typeof review === 'string') {
      const shown = await runIn(folder, ['check', '--change=change-refund', '--json']);
      expect(shown.code).toBe(0);
      expect(JSON.parse(shown.out[0]).problems).toContainEqual(expect.objectContaining({ rule: 'review-invalid', severity: 'info' }));
    }
    for (const flags of [['--dry-run'], []]) {
      const result = await runIn(folder, ['apply', 'change-refund', ...flags]);
      expect(result.code).toBe(0);
      expect(result.out).toContainEqual(expect.stringContaining(expected));
      const after = await readFolder(folder);
      expect(after.records.find((r) => r.id === 'change-refund')?.fields.status).toBe(flags.length ? undefined : 'applied');
    }
  }
});

test('dry run and apply show each exception once and the directory comparison still sees it after apply', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  const ref = await modelFolder(records);
  const rule = { kind: 'end', name: 'Definite answers', must: { 'data-payment': { answer: ['accepted', 'refused'] } }, debt: 'scenario-worker-charge' };
  const folder = await modelFolder({ ...records, 'change-excuse': { name: 'Allow silence', prompt: 'Allow silence.', add: { 'rules/rule-answered': rule } } });
  const warnings = (lines: string[]) => lines.filter((line) => line.includes(': warning:'));
  const before = await checkExits(folder, 0, 0);
  expect(before.result.problems).toMatchObject([{ rule: 'change-rule', file: 'changes/change-excuse.yaml', message: expect.stringContaining('scenario-worker-charge') }]);
  for (const flags of [['--dry-run'], []]) {
    const done = await runIn(folder, ['apply', 'change-excuse', ...flags]);
    expect(done.code).toBe(0);
    expect(warnings(done.out)).toEqual(warnings(before.lines));
  }
  expect((await checkExits(folder, 0, 0)).result.warnings).toBe(0);
  const checked = await checkExits(folder, 0, 0, `--against=${ref}`);
  expect(checked.result.problems).toMatchObject([{ rule: 'change-rule', file: 'rules/rule-answered.yaml', field: 'debt', message: expect.stringContaining('scenario-worker-charge') }]);
});

test('a deleted declaration points to the current marker and names its old path', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  const ref = await modelFolder(records);
  delete records['rule-shop-through-billing'];
  delete records['scenario-worker-charge'];
  delete records['flow-submit-charge'];
  const { result } = await checkExits(await modelFolder(records), 0, 0, `--against=${ref}`);
  const losses = result.problems.filter((p: { rule: string }) => p.rule.startsWith('change-'));
  expect(losses).toMatchObject([
    { rule: 'change-ending', message: expect.stringMatching(/scenario-worker-charge.yaml.*accepted.*refused.*unconfirmed/) },
    { rule: 'change-operation', message: expect.stringMatching(/flow-submit-charge.yaml.*send/) },
    { rule: 'change-rule', message: expect.stringContaining('rules/rule-shop-through-billing.yaml') },
  ]);
  for (const loss of losses) {
    expect(loss).toMatchObject({ file: 'seefore.yaml', line: 1, column: 1 });
    expect(loss).not.toHaveProperty('field');
  }
});

test('check --against only compares declarations it needs and preserves ordinary current errors', async () => {
  const clean = await modelFolder({});
  const faulty = await modelFolder({ 'context-a': { must: 'One region.' }, 'feature-shop': 'name: [', 'tech-go': {}, 'repo-shop': {} });
  const earlier = await checkExits(clean, 0, 0, `--against=${faulty}`);
  expect(earlier.result.problems).toEqual([]);
  expect(await checkExits(faulty, 1, 1, `--against=${clean}`)).toEqual(await checkExits(faulty, 1, 1));
});

test('check --against reports a removed rule even if its old debt referred to a missing scenario', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  const ref = await modelFolder({ ...records, 'rule-answer': { name: 'Answer', kind: 'end', must: { 'data-payment': { answer: 'accepted' } }, debt: 'scenario-missing' } });
  const { result } = await checkExits(await modelFolder(records), 0, 0, `--against=${ref}`);
  expect(result.problems).toMatchObject([{ rule: 'change-rule', message: expect.stringContaining('rules/rule-answer.yaml') }]);
});

test('check --against reports the lost write when another connection in the same flow is unreadable', async () => {
  const shared = {
    'system-shop': { name: 'Shop' },
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'store-db': { name: 'Database', in: 'system-shop', kind: 'database' },
    'connection-orders': 'name: [',
    'connection-archive': { from: 'app-api', to: 'store-db', access: 'write' },
  };
  const folder = (create: string[]) => modelFolder({ ...shared, 'flow-save': { name: 'Save', at: 'app-api', create: Object.fromEntries(create.map((id) => [id, []])) } });
  const ref = await folder(['connection-orders', 'connection-archive']);
  const { result } = await checkExits(await folder(['connection-orders']), 1, 1, `--against=${ref}`);
  expect(result.problems.filter((p: { rule: string }) => p.rule === 'change-operation')).toMatchObject([
    { file: 'flows/flow-save.yaml', field: 'create', message: expect.stringMatching(/flow-save.*create.*connection-archive/) },
  ]);
  expect(result.problems).toContainEqual(expect.objectContaining({ rule: 'change-incomplete', severity: 'error', message: expect.stringMatching(/connection-orders.*flow-save/) }));
});

test('check --against attributes a missing connection to the side whose flow needs it', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  delete records['connection-charges-processor'];
  const invalid = await modelFolder(records);
  delete records['flow-submit-charge']['send'];
  const clean = await modelFolder(records);
  for (const [current, ref, severity] of [[clean, invalid, 'error'], [invalid, clean, 'info']]) {
    const { result } = await checkExits(current, 1, 1, `--against=${ref}`);
    expect(result.problems.filter((p: { rule: string }) => p.rule.startsWith('change-'))).toMatchObject([
      { rule: 'change-incomplete', severity, message: expect.stringMatching(/flow-submit-charge.*connection-charges-processor/) },
    ]);
  }
});

test('an unreadable declaration prevents comparison on either side without inventing a removal', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  const valid = await modelFolder(records);
  for (const id of ['flow-submit-charge', 'connection-charges-processor', 'scenario-worker-charge', 'rule-shop-through-billing']) {
    for (const text of ['name: [', '{}']) {
      const invalid = await modelFolder({ ...records, [id]: text });
      for (const [current, ref] of [[valid, invalid], [invalid, valid]]) {
        const { result } = await checkExits(current, 1, 1, `--against=${ref}`);
        expect(result.problems.filter((p: { rule: string }) => p.rule.startsWith('change-'))).toMatchObject([
          { rule: 'change-incomplete', severity: ref === invalid ? 'error' : 'info', message: expect.stringContaining(id) },
        ]);
      }
    }
  }
});

test('only check accepts --against and the reference must name a readable format 3 model', async () => {
  const folder = await modelFolder({});
  expect((await runIn(folder, ['--server', '--against=.'])).err).toEqual(['seefore: --against goes with "check"']);
  expect((await runIn(folder, ['check', '--against='])).code).toBe(1);
  expect((await runIn(folder, ['check', '--against=missing'])).err[0]).toContain('missing');
  const ref = await modelFolder({});
  await rm(join(ref, 'seefore.yaml'));
  const option = `--against=${ref}`;
  expect((await checkExits(folder, 1, 1, option)).result.problems).toMatchObject([{ rule: 'change-incomplete', message: expect.stringContaining('seefore.yaml') }]);
  for (const format of [1, 2]) {
    await writeFile(join(ref, 'seefore.yaml'), `format: ${format}\nname: Old\n`);
    expect((await checkExits(folder, 1, 1, option)).result.problems).toMatchObject([{ rule: 'change-incomplete', message: expect.stringContaining('format 3') }]);
  }
});

test('only check takes --allow-review', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-option-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  for (const args of [['init', '--name=Shop'], ['list'], ['guide'], ['apply', 'change-shop'], ['rename', 'app-shop', 'app-store'], ['remove', 'app-shop'], ['--server']]) {
    expect(await runIn(folder, [...args, '--allow-review']), args[0]).toEqual({ code: 1, out: [], err: [expect.stringContaining('--allow-review')] });
  }
  expect(await readdir(folder)).toEqual([]);
});

test('an outcome never offered is information in text and JSON, even with --fail-on=warning', async () => {
  const model = enteringModel();
  const outcomes = model['flow-release'].outcomes as Record<string, unknown>;
  outcomes.shipped = { name: 'Already shipped', when: { 'data-order': { status: 'shipped' } } };
  const folder = await modelFolder(model);
  const checked = await checkExits(folder, 0, 0);
  expect(await checkExits(folder, 0, 0, '--fail-on=warning')).toEqual(checked);
  expect(checked.result).toMatchObject({ errors: 0, warnings: 0, review: 0 });
  const problems = checked.result.problems.filter((p: Problem) => p.rule === 'outcome-never-offered');
  expect(problems).toMatchObject([{ severity: 'info', file: 'flows/flow-release.yaml', field: 'outcomes' }]);
  const { file, line, column, message } = problems[0];
  expect(checked.lines).toContain(`${file}:${line}:${column}: info: ${message}`);
  expect(message).toContain('offers `shipped`');
  expect(checked.result.walks['scenario-refund']).not.toHaveProperty('offers');
});

test('an explicit review and an exhausted retry both fail the check at either severity', async () => {
  for (const [name, reason] of [['a-part-the-model-lacks', 'flow-ask-for-address.ok'], ['a-retry-that-runs-out', 'flow-send-to-warehouse.exhausted']]) {
    const folder = await modelFolder(recipe(`${name}.md`).records);
    const checked = await checkExits(folder, 1, 0);
    expect(checked.result).toMatchObject({ errors: 0, warnings: 0, review: 1 });
    expect(checked.lines).toContain(`    ${reason}`);
    expect(await checkExits(folder, 1, 0, '--fail-on=error')).toEqual(checked);
    expect(await checkExits(folder, 1, 0, '--fail-on=warning')).toEqual(checked);
  }
});

test('a new timeout is shown per caller and blocks both apply modes', async () => {
  const model = enteringModel();
  const outcomes = model['flow-release'].outcomes as Record<string, unknown>;
  const folder = await modelFolder({
    ...model,
    ...CANCEL,
    'data-channel': { name: 'Channel', states: { source: ['online', 'store'] } },
    'scenario-refund': { ...model['scenario-refund'], init: { 'data-channel': { source: ['online', 'store'] } } },
    'change-timeout': marked(model, { name: 'Allow a timeout', prompt: 'What follows a timeout?', update: { 'flows/flow-release': { outcomes: { ...outcomes, timeout: { name: 'No answer' } } } } }),
  });
  const open = await checkExits(folder, 0, 0);
  expect(await checkExits(folder, 0, 0, '--fail-on=warning')).toEqual(open);
  expect(open.result.review).toBe(0);
  expect(open.result.problems).toContainEqual(expect.objectContaining({ file: 'changes/change-timeout.yaml', rule: 'scenario-incomplete', severity: 'info', message: expect.stringMatching(/^With this change/) }));
  expect(open.lines.join('\n')).not.toContain('--allow-review');
  const preview = await checkExits(folder, 1, 0, '--change=change-timeout');
  expect(preview.result).toMatchObject(open.result.laid[0]);
  expect(preview.result).toMatchObject({ change: 'change-timeout', review: 3, errors: 0, warnings: 0 });
  expect(preview.lines).toContain('2 scenarios walked. 3 journeys end at `review`.');
  expect(preview.lines).toContain('Check failed on unfinished journeys. Use `--allow-review` while drafting.');
  for (const options of [['--dry-run'], []]) {
    const result = await runIn(folder, ['apply', 'change-timeout', ...options]);
    expect(result.code).toBe(1);
    expect(result.err.join('\n')).toMatch(/scenario-cancel.*flow-release.timeout/);
    expect(result.err.join('\n')).toMatch(/scenario-refund.*flow-release.timeout/);
  }
  expect(await checkExits(folder, 0, 0)).toEqual(open);
});

test('a declared failure and an unreachable review pass, but the ending must still hold', async () => {
  const model = enteringModel();
  const outcomes = model['flow-release'].outcomes as Record<string, unknown>;
  outcomes.timeout = { name: 'No answer', when: { 'data-order': { status: 'shipped' } } };
  model['scenario-roll-back'].steps = [{ flow: 'flow-release', on: { ok: 'undone', failed: 'stuck', timeout: 'review' } }];
  const hold = { status: 'held' };
  model['scenario-refund'].ends = { refunded: { name: 'The money is paid back.' }, 'refund-stuck': { name: 'The hold remains.', require: { 'data-hold': hold } } };
  const folder = await modelFolder(model);
  const complete = await checkExits(folder, 0, 0);
  expect(await checkExits(folder, 0, 0, '--fail-on=warning')).toEqual(complete);
  expect(complete.result).toMatchObject({ review: 0, walks: { 'scenario-refund': { endings: { refunded: 1, 'refund-stuck': 1 }, review: [] } } });
  hold.status = 'freed';
  const broken = await checkExits(await modelFolder(model), 1, 1);
  expect(broken.result.problems).toContainEqual(expect.objectContaining({ severity: 'error', rule: 'run-ending' }));
});

test('--allow-review cannot excuse a retry with no exit or a malformed model without walks', async () => {
  const folder = await modelFolder({
    'system-shop': { name: 'Shop' },
    'app-shop': { name: 'Shop', in: 'system-shop', kind: 'service' },
    'feature-orders': { name: 'Orders' },
    'flow-order': { name: 'Place an order', at: 'app-shop', outcomes: { timeout: { name: 'No answer' } } },
    'scenario-order': { name: 'Order', feature: 'feature-orders', steps: [{ flow: 'flow-order', on: { timeout: 'retry' } }] },
  });
  const retry = await checkExits(folder, 1, 1);
  expect(await checkExits(folder, 1, 1, '--fail-on=warning')).toEqual(retry);
  expect(retry.result).toMatchObject({ errors: 1, warnings: 0, review: 1 });
  expect(retry.result.problems).toContainEqual(expect.objectContaining({ severity: 'error', rule: 'run-no-exit' }));
  await writeFile(join(folder, 'seefore.yaml'), 'format: 8\nname: Shop\n');
  const malformed = await checkExits(folder, 1, 1);
  expect(malformed.result.errors).toBeGreaterThan(0);
  expect(malformed.result).not.toHaveProperty('walks');
  expect(malformed.result).not.toHaveProperty('review');
});

test.each(['applied', 'rejected'])('rename refuses a collision before writing any file when a change is %s', async (status) => {
  const folder = await modelFolder({
    'system-shop': { name: 'Shop' },
    'change-combine': {
      name: 'Combine', prompt: 'Combine the shops.', status, ...(status === 'rejected' && { why: 'Keep separate shops.' }),
      update: { 'systems/system-shop': { name: 'Shop' } }, remove: ['systems/system-store'],
      base: { 'systems/system-shop': { name: 'feedbeef' }, 'systems/system-store': 'deadbeef' },
    },
  });
  const path = join(folder, 'changes/change-combine.yaml');
  const before = await readFile(path, 'utf8');
  expect((await runIn(folder, ['check'])).code).toBe(0);
  for (const flags of [['--dry-run'], []]) {
    const result = await runIn(folder, ['rename', 'system-shop', 'system-store', ...flags]);
    expect(result).toMatchObject({ code: 1, out: [], err: [expect.stringMatching(/change-combine.*systems\/system-store/), 'seefore: nothing is renamed'] });
    expect(await readFile(path, 'utf8')).toBe(before);
    expect(await readdir(join(folder, 'systems'))).toEqual(['system-shop.yaml']);
  }
});

test.each([false, true])('inherited names in updates are diagnosed as unknown keys and remain listable (marked: %s)', async (marked) => {
  const path = 'apps/app-api';
  const folder = await modelFolder({
    'system-shop': { name: 'Shop' },
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'change-edit': {
      name: 'Edit', prompt: 'Edit the API.', update: { [path]: { constructor: 'New', toString: 'Text' } },
      ...(marked && { base: { [path]: { constructor: 'absent', toString: 'absent' } } }),
    },
  });
  const check = await runIn(folder, ['check', '--json']);
  expect(check).toMatchObject({ code: 1, err: [] });
  expect(JSON.parse(check.out[0]).problems.filter((p: Problem) => p.record === 'change-edit').map((p: Problem) => p.rule).sort()).toEqual(marked ? ['unknown-key', 'unknown-key'] : ['change-unmarked', 'change-unmarked', 'unknown-key', 'unknown-key']);
  expect((await runIn(folder, ['list', 'changes'])).code).toBe(0);
  const listed = await runIn(folder, ['list', 'changes', '--json']);
  expect(JSON.parse(listed.out[0]).changes[0].currentBase[path]).toEqual({ constructor: 'absent', toString: 'absent' });
  expect((await runIn(folder, ['rename', 'system-shop', 'system-store'])).code).toBe(0);
});

test('check, list and apply identify exactly what a stale proposal will overwrite', async () => {
  const proposal = [
    'name: Rename the shop', 'prompt: Rename it and drop the location preference.', 'base:',
    '  systems/system-shop: {name: "deadbeef"}', '  context/context-location: "deadbeef"',
    'update:', '  systems/system-shop:', '    name: Tea shop', 'remove:', '  - context/context-location', '',
  ].join('\n');
  const folder = await modelFolder({
    'system-shop': { name: 'Tea store' },
    'context-location': { prefer: 'One region.', why: 'Customers live nearby.' },
    'change-rename': proposal,
  });
  const path = 'changes/change-rename.yaml';
  const checked = await checkExits(folder, 0, 0);
  expect(checked.result.problems).toMatchObject([
    { file: path, line: 8, column: 5, severity: 'warning', rule: 'change-behind', field: 'update' },
    { file: path, line: 10, column: 5, severity: 'warning', rule: 'change-behind', field: 'remove' },
  ]);
  expect(await checkExits(folder, 1, 1, '--fail-on=warning')).toEqual(checked);
  const selected = await checkExits(folder, 0, 0, '--change=change-rename');
  expect(selected.result.problems).toEqual(checked.result.problems);
  expect(await checkExits(folder, 1, 1, '--change=change-rename', '--fail-on=warning')).toEqual(selected);
  const listing = await runIn(folder, ['list', 'changes', '--json']);
  const [change] = JSON.parse(listing.out[0]).changes;
  expect(change.fields.base['systems/system-shop'].name).toBe('deadbeef');
  expect(change.currentBase['systems/system-shop'].name).not.toBe('deadbeef');
  expect(change.currentBase['context/context-location']).toMatch(/^[a-f0-9]{8}$/);
  const warnings = checked.lines.filter((line) => line.includes(': warning:'));
  expect(warnings).toHaveLength(2);
  for (const flags of [['--dry-run'], []]) {
    const done = await runIn(folder, ['apply', 'change-rename', ...flags]);
    expect(done.code).toBe(1);
    expect(done.err.filter((line) => line.includes(': warning:'))).toEqual(warnings);
    expect(await readFile(join(folder, path), 'utf8')).toBe(proposal);
    expect(await readFile(join(folder, 'systems/system-shop.yaml'), 'utf8')).toBe('name: Tea store\n');
  }
  expect(change.next).toContain('apply blocked');
  await writeFile(join(folder, path), proposal.replace(/base:[\s\S]*?update:/, 'update:'));
  expect((await runIn(folder, ['apply', 'change-rename'])).code).toBe(1);
  expect((await checkExits(folder, 1, 1, '--fail-on=warning')).result.problems.map((p: Problem) => p.rule)).toEqual(['change-unmarked', 'change-unmarked']);
  await writeFile(join(folder, path), proposal.replace(/base:[\s\S]*?update:/, `base: ${JSON.stringify(change.currentBase)}\nupdate:`));
  expect((await runIn(folder, ['apply', 'change-rename'])).code).toBe(0);
  expect((await checkExits(folder, 0, 0)).result.problems).toEqual([]);
});

test('check --fail-on=warning ends with 1 where the model has a warning, as for an error, and prints the same as without it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-fail-on-'));
  await writeFile(join(folder, 'seefore.yaml'), 'format: 3\nname: Shop\n');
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
  expect(await checkExits(folder, 0, 0)).toEqual(await checkExits(folder, 1, 1, '--fail-on=warning'));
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
  await writeFile(join(model, 'seefore.yaml'), 'format: 3\nname: Shop\n');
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

async function initFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-init-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test('init writes only the marker in architecture by default', async () => {
  const folder = await initFolder();
  expect(await runIn(folder, ['init', '--name=Shop'])).toEqual({
    code: 0,
    out: ['Wrote architecture/seefore.yaml, the marker of the model "Shop".'],
    err: [],
  });
  expect((await readdir(folder, { recursive: true })).sort()).toEqual(['architecture', join('architecture', 'seefore.yaml')]);
  expect(await readFile(join(folder, 'architecture/seefore.yaml'), 'utf8')).toBe('format: 3\nname: Shop\n');
  expect((await readFolder(join(folder, 'architecture'))).problems).toEqual([]);

  // Neither a second init nor one inside the model changes it.
  expect(await runIn(folder, ['init', '--name=Other'])).toEqual({ code: 1, out: [], err: ['seefore: "architecture" is a model already: it has seefore.yaml. Nothing is written.'] });
  expect(await runIn(join(folder, 'architecture'), ['init', 'inner', '--name=Other'])).toEqual({ code: 1, out: [], err: [expect.stringContaining('is inside the model')] });
  expect(await readFile(join(folder, 'architecture/seefore.yaml'), 'utf8')).toBe('format: 3\nname: Shop\n');
  expect((await readdir(folder, { recursive: true })).sort()).toEqual(['architecture', join('architecture', 'seefore.yaml')]);
});

test('init creates a nested model without looking at or changing CLAUDE.md', async () => {
  const folder = await initFolder();
  const file = join(folder, 'CLAUDE.md');
  const before = Buffer.from('# Shop\nRun the tests with npm test.');
  await writeFile(file, before);
  reads.paths.length = 0;
  reads.on = true;
  try {
    expect(await runIn(folder, ['init', 'models/shop', '--name=Corner shop'])).toEqual({
      code: 0,
      out: ['Wrote models/shop/seefore.yaml, the marker of the model "Corner shop".'],
      err: [],
    });
  } finally {
    reads.on = false;
  }
  expect(reads.paths).toContain(join(folder, 'models/shop/seefore.yaml'));
  expect(reads.paths).not.toContain(file);
  expect(await readFile(file)).toEqual(before);
  expect((await readdir(folder, { recursive: true })).sort()).toEqual(['CLAUDE.md', 'models', join('models', 'shop'), join('models', 'shop', 'seefore.yaml')]);
  expect(await readFile(join(folder, 'models/shop/seefore.yaml'), 'utf8')).toBe('format: 3\nname: Corner shop\n');
});

test('init in the current folder succeeds even when CLAUDE.md is a directory', async () => {
  const folder = await initFolder();
  await mkdir(join(folder, 'CLAUDE.md'));
  expect(await runIn(folder, ['init', '.', '--name=Shop'])).toEqual({
    code: 0,
    out: ['Wrote seefore.yaml, the marker of the model "Shop".'],
    err: [],
  });
  expect((await readdir(folder)).sort()).toEqual(['CLAUDE.md', 'seefore.yaml']);
  expect(await readdir(join(folder, 'CLAUDE.md'))).toEqual([]);
  expect(await readFile(join(folder, 'seefore.yaml'), 'utf8')).toBe('format: 3\nname: Shop\n');
});

test('init with no name, or a name the marker refuses, says so in one line and writes nothing', async () => {
  const folder = await initFolder();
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
  expect(markerText('Corner shop')).toBe('format: 3\nname: Corner shop\n');
  expect(markerText('true')).toBe('format: 3\nname: "true"\n');
});

test('only newly unfinished roots block a change', async () => {
  const model = enteringModel();
  const outcomes = model['flow-release'].outcomes as Record<string, unknown>;
  outcomes.timeout = { name: 'No answer' };
  const folder = await modelFolder({ ...model,
    'change-add': { name: 'Another feature', prompt: 'Add it.', add: { 'features/feature-other': { name: 'Other' } } },
  });
  expect((await runIn(folder, ['apply', 'change-add', '--dry-run'])).code).toBe(0);
  await writeFile(join(folder, 'changes/change-add.yaml'), 'name: Another caller\nprompt: Try it.\nadd:\n  scenarios/scenario-again: ' + JSON.stringify(model['scenario-refund']) + '\n');
  const result = await runIn(folder, ['apply', 'change-add']);
  expect(result.code).toBe(1);
  expect(result.err.join('\n')).toMatch(/scenario-again.*timeout/);
});

test('scenario focus preserves errors and global waits while reporting one root and no static verdict', async () => {
  const folder = await modelFolder({ ...enteringModel(), 'scenario-bad': '[',
    'rule-hold': { name: 'Check the hold', kind: 'state', change: { 'data-hold': 'status' }, to: 'freed', must: { 'data-hold': { status: 'held' } } },
    'rule-shape': { name: 'Static', kind: 'shape', never: { kind: 'queue' } },
  });
  const result = await runIn(folder, ['check', '--scenario', 'scenario-refund', '--json']);
  expect(result.code).toBe(1);
  const { focus, ...global } = JSON.parse(result.out[0]);
  expect(global).toEqual(JSON.parse((await runIn(folder, ['check', '--json'])).out[0]));
  expect(global.rulings['rule-hold'].state).toBe('not-judged');
  expect(focus).toEqual({ scenario: 'scenario-refund', complete: true, rules: { 'rule-hold': { looked: 1, debt: [], breaks: [] } } });
  for (const id of ['scenario-missing', 'scenario-roll-back'])
    expect((await runIn(folder, ['check', '--scenario=' + id])).err.join()).toContain('visible');
});

test('a forced comparison cannot supply coverage or replay evidence in a blocked preview', async () => {
  const folder = await modelFolder({
    'feature-ordering': { name: 'Ordering' },
    'system-shop': { name: 'Shop' },
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'flow-take': { name: 'Take', at: 'app-api' },
    'scenario-order': { name: 'Order', feature: 'feature-ordering', steps: [{ flow: 'flow-take', on: { ok: 'taken' } }], ends: { taken: { name: 'Taken.' } } },
    'change-confirm': {
      name: 'Confirm', prompt: 'Confirm the order.',
      add: { 'flows/flow-confirm': { name: 'Confirm', at: 'app-nowhere' } },
      update: { 'scenarios/scenario-order': { steps: ['flow-take', { flow: 'flow-confirm', on: { lost: 'taken' } }] } },
    },
  });
  const base = await readFolder(folder);
  expect(base.problems.filter(p => p.comparisonOnly)).toEqual(expect.arrayContaining([
    expect.objectContaining({ message: expect.stringMatching(/^Comparison only .*review/) }),
  ]));
  const preview = await checkExits(folder, 1, 1, '--change=change-confirm');
  expect(preview.result.notWalked['scenario-order']).toBeDefined();
  expect(preview.result.walks['scenario-order']).toBeUndefined();
  expect(preview.result.problems.some((p: Problem) => p.comparisonOnly)).toBe(false);
});

test('init checks the physical target, including links, before creating anything', async () => {
  const folder = await modelFolder({});
  const other = await mkdtemp(join(tmpdir(), 'seefore-other-'));
  onTestFinished(() => rm(other, { recursive: true, force: true }));
  await mkdir(join(folder, 'apps'), { recursive: true });
  await symlink(join(folder, 'apps'), join(other, 'link'));
  for (const dir of [join(folder, 'apps', 'new'), join(other, 'link', 'new')])
    expect((await runIn(other, ['init', dir, '--name=New'])).code).toBe(1);
  expect(existsSync(join(folder, 'apps', 'new'))).toBe(false);
  for (const name of ['bad\x07', 'two\nlines']) {
    const bad = await runIn(folder, ['init', other, `--name=${name}`]);
    expect(bad.err).toEqual(['seefore: Use a one-line name of 1 to 100 characters without control characters. Nothing is written.']);
    expect(existsSync(join(other, 'seefore.yaml'))).toBe(false);
  }
  expect((await runIn(folder, ['init', other, '--name=Łódź'])).code).toBe(0);
  expect(JSON.parse((await runIn(other, ['check', '--json'])).out[0]).name).toBe('Łódź');
});

test('reject duplicate scalar options before reading or writing and explain unknown verbs', async () => {
  for (const [verb, key] of [['check', '--against'], ['check', '--fail-on'], ['--server', '--port'], ['rename', '--list'], ['init', '--name'],
    ...['list', 'apply', 'remove', 'rename', 'trace', 'check', '--server'].map(v => [v, '--workdir'])])
    expect((await runIn('/here', [verb, `${key}=a`, key, 'b'])).err).toEqual([`seefore: give ${key} only once`]);
  for (const verb of ['chek', 'Check', 'server'])
    expect((await runIn('/here', [verb])).err[0]).toMatch(/unknown command .*?(check|--server)/);
});

test('the executable needs the current folder only for relative paths', async () => {
  const folder = await modelFolder({});
  const main = new URL('../src/server/main.ts', import.meta.url).href;
  const start = (args: string[]) => spawnSync(process.execPath, ['--input-type=module', '-e',
    `process.argv = ['node', 'seefore', ...${JSON.stringify(args)}]; process.cwd = () => { throw Object.assign(new Error('gone'), {code:'ENOENT'}) }; await import('${main}');`], { encoding: 'utf8' });
  for (const args of [['--version'], ['guide'], ['check', '--workdir', folder]]) {
    const command = start(args);
    expect(command.status, command.stderr).toBe(0);
  }
  const wrong = start(['init', 'there', '--name=Test']);
  expect(wrong.stderr).toContain('absolute');
  expect(wrong.stderr).not.toContain('--workdir');
  const root = realpathSync(await mkdtemp(join(tmpdir(), 'seefore-absolute-')));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const holder = join(root, 'holder');
  await mkdir(holder);
  const target = join(root, 'a', 'inner');
  const absolute = spawnSync(process.execPath, [fileURLToPath(new URL('../bin/seefore.js', import.meta.url)), 'init', target, '--name=Test'], { cwd: holder, encoding: 'utf8' });
  expect(absolute.stdout).toContain('Wrote ../a/inner/seefore.yaml');
  expect(start(['init', join(root, 'other'), '--name=Test']).stdout).toContain(`Wrote ${join(root, 'other', 'seefore.yaml').split(sep).join('/')}`);
  const bad = start(['check', '--workdir=.']);
  expect(bad.status).toBe(1);
  expect(bad.stderr.trim().split('\n')).toEqual([expect.stringContaining('absolute paths')]);
});

test('list uses the proposal side for omitted records, lookup errors and repairs', async () => {
  const part = { name: 'Worker', in: 'system-shop' };
  const lookup = ['list', 'apps', '--change=change-edit'];
  for (const repair of [false, true]) {
    const model = { 'system-shop': { name: 'Shop' }, 'app-worker': { ...part, ...(!repair && { kind: 'service' }) } };
    const draft = marked(model, { name: 'Edit', prompt: 'Edit',
      ...(!repair && { add: { 'apps/app-other': { ...part, name: 'Other' } } }),
      update: { 'apps/app-worker': { kind: repair ? 'service' : null } } });
    const folder = await modelFolder({ ...model, 'change-edit': draft });
    const json = JSON.parse((await runIn(folder, [...lookup, '--json'])).out[0]!);
    expect(json.notListed).toEqual(repair ? [] : ['apps/app-other.yaml', 'apps/app-worker.yaml']);
    expect(json.records).toHaveLength(repair ? 1 : 0);
    const lines = (await runIn(folder, lookup)).out.join();
    if (repair) expect(lines).not.toContain('Not listed');
    else {
      expect(lines).toContain('apps/app-worker.yaml');
      expect((await runIn(folder, [...lookup, '--near=app-other'])).err.join()).toContain('apps/app-other.yaml');
    }
  }
});

test('list makes skipped folders and extensionless records visible in their own scope', async () => {
  const folder = await modelFolder({ 'systems/system-shop': 'name: Shop' });
  await symlink('missing', join(folder, 'data'));
  for (const [scope, path] of [['data', 'data'], ['systems', 'systems/system-shop']]) {
    const args = ['list', scope];
    expect((await runIn(folder, args)).out.join()).toContain('Skipped');
    expect(JSON.parse((await runIn(folder, [...args, '--json'])).out[0]!).notListed).toEqual([path]);
  }
});

test('removing a failure exit while its flow remains used fails strict comparison and strict preview', async () => {
  const base = goldenModel();
  base['scenario-second'] = { ...base['scenario-pay'], name: 'Pay another way' };
  const update = { steps: steps(base).slice(1) };
  const now = { ...base, 'scenario-pay': { ...base['scenario-pay'], ...update } };
  const change = marked(base, { name: 'Skip verification', prompt: 'Check the exit', update: { 'scenarios/scenario-pay': update } });
  const strict = '--fail-on=warning';
  const after = await modelFolder(now);
  await checkExits(after, 0, 0, strict);
  const old = await modelFolder(base);
  const preview = await modelFolder({ ...base, 'change-skip': change });
  for (const [folder, flag] of [[after, `--against=${old}`], [preview, '--change=change-skip']]) {
    const { result } = await checkExits(folder, 1, 1, strict, flag);
    expect(result.problems.filter((p: Problem) => p.severity === 'warning')).toMatchObject([
      { rule: 'change-journey', message: expect.stringMatching(/flow-verify.*expired.*stopped/) },
    ]);
  }
});

test('a removed ID names additions of the same kind without guessing a rename', async () => {
  const base = goldenModel();
  const now: Files = { ...base, 'scenario-charge': base['scenario-pay'] };
  delete now['scenario-pay'];
  const { result } = await checkExits(await modelFolder(now), 1, 1, `--against=${await modelFolder(base)}`, '--fail-on=warning');
  expect(result.problems).toContainEqual(expect.objectContaining({ rule: 'change-ending', message: expect.stringMatching(/scenario-pay.*scenario-charge.*by ID/) }));
});

test('model read failures have structured output in JSON mode for every reader and reference', async () => {
  const folder = await modelFolder({});
  for (const args of [['check', '--against=gone'], ['check', '--workdir=gone'], ['trace', 'scenario-pay', '--workdir=gone'], ['list', '--workdir=gone']]) {
    const text = await runIn(folder, args);
    expect(text.err[0]).toContain('cannot read');
    const json = await runIn(folder, [...args, '--json']);
    expect(json).toMatchObject({ code: 1, err: [] });
    expect(JSON.parse(json.out[0])).toMatchObject({ error: { message: text.err[0].slice('seefore: '.length), file: expect.stringContaining('gone') } });
  }
});
