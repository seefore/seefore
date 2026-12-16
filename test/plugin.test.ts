import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished, test } from 'vitest';
import { parse } from 'yaml';
import { run } from '../src/server/command.ts';
import { readTexts } from '../src/server/files.ts';
import { goldenModel, MARKER, marked, recipe, sources } from './golden.ts';

const root = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** The six skills, by name. */
const SKILLS = ['model', 'flows', 'context', 'change', 'answer', 'review'];

/** The lines a skill may have: 120, and 180 for the two that hold the rules of reading the code in their own text. */
const MOST: Record<string, number> = { change: 180, review: 180 };

/** The words of a Git workflow, which no skill holds. */
const GIT = /\bgit\b|\bcommit|\bbranch|pull request|\bmerge/i;

const json = async (path: string): Promise<Record<string, unknown>> => JSON.parse(await readFile(root(path), 'utf8')) as Record<string, unknown>;
const skill = async (name: string) => (await readFile(root(`plugin/skills/${name}/SKILL.md`), 'utf8')).replace(/\s+/g, ' ');

test('the plugin and the marketplace name the plugin seefore', async () => {
  const plugin = await json('plugin/.claude-plugin/plugin.json');
  const pkg = await json('package.json');
  expect(plugin.name).toBe('seefore');
  expect(plugin.version).toBe(pkg.version);
  const lock = await json('package-lock.json');
  expect(lock.version).toBe(pkg.version);
  expect(lock.packages).toMatchObject({ '': { version: pkg.version } });
  expect(typeof plugin.description).toBe('string');

  const market = await json('.claude-plugin/marketplace.json');
  expect(market.name).toBe('seefore');
  expect(market.owner).toEqual({ name: 'seefore' });
  expect(market.plugins).toEqual([expect.objectContaining({ name: 'seefore', source: './plugin' })]);
});

test('the plugin says who made it, where it lives and under which licence, as the package does; the marketplace no longer speaks of a checkout', async () => {
  const plugin = await json('plugin/.claude-plugin/plugin.json');
  const pkg = await json('package.json');
  expect(plugin.author).toEqual({ name: 'seefore', url: 'https://github.com/seefore' });
  expect(plugin.license).toBe(pkg.license);
  expect(plugin.homepage).toBe(pkg.homepage);
  expect(plugin.keywords).toEqual(pkg.keywords);
  // The package names its repository as npm does, the plugin by its plain address.
  expect((pkg.repository as { url: string }).url).toBe(`git+${String(plugin.repository)}.git`);
  expect(JSON.stringify((await json('.claude-plugin/marketplace.json')).metadata)).not.toMatch(/checkout/);
});

// A plugin cannot say that it needs a command, so each skill says what to do where the command is missing.
const MISSING = 'If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and stop.';

async function temporary(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'seefore-skills-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function temporaryModel(records: Parameters<typeof sources>[0]) {
  const target = await temporary();
  for (const file of sources(records)) {
    await mkdir(dirname(join(target, file.path)), { recursive: true });
    await writeFile(join(target, file.path), file.text);
  }
  return target;
}

function isolated(home: string) {
  return {
    PATH: process.env['PATH'], HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home,
    CLAUDE_CONFIG_DIR: join(home, '.claude'), CODEX_HOME: join(home, '.codex'),
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_TELEMETRY: '1', DO_NOT_TRACK: '1', CI: '1',
  };
}

test('the checked-in skills and policies match the shared source', () => {
  execFileSync(process.execPath, [root('scripts/skills.ts'), '--check']);
});

test('the local installer exposes just six prefixed skills and keeps an unrelated review', async () => {
  const cwd = await temporary();
  const home = await temporary();
  const installed = join(cwd, '.agents/skills');
  const local = join(installed, 'review/SKILL.md');
  await mkdir(dirname(local), { recursive: true });
  const original = Buffer.from('---\nname: review\ndescription: Local review\n---\nKeep this file.\n');
  await writeFile(local, original);

  expect((await json('node_modules/skills/package.json')).version).toBe('1.11.0');
  execFileSync(process.execPath, [
    root('node_modules/skills/bin/cli.mjs'), 'add', root(''), '-a', 'codex', 'cursor', 'antigravity', 'claude-code', '-y',
  ], { cwd, env: isolated(home), timeout: 15_000 });

  const names = SKILLS.map(name => 'seefore-' + name).sort();
  expect(await readFile(local)).toEqual(original);
  expect((await readdir(installed)).sort()).toEqual(['review', ...names]);
  expect((await readdir(join(cwd, '.claude/skills'))).sort()).toEqual(names);
  for (const name of names) {
    for (const file of ['SKILL.md', 'agents/openai.yaml']) {
      const expected = await readFile(root(`skills/${name}/${file}`), 'utf8');
      expect(await readFile(join(installed, name, file), 'utf8')).toBe(expected);
      expect(await readFile(join(cwd, '.claude/skills', name, file), 'utf8')).toBe(expected);
    }
  }
}, 20_000);

test('the readme says that the skills need the command, and how a newer version of them is fetched', async () => {
  const readme = await readFile(root('README.md'), 'utf8');
  expect(readme).toContain('The skills run the command `seefore`, so install it first');
  expect(readme).toContain('claude plugin marketplace update seefore\nclaude plugin update seefore@seefore');
  expect(readme).toContain('npm install -g seefore');
  expect(readme).toContain('npx skills add seefore/seefore');
  expect(readme).toContain('/plugin marketplace add seefore/seefore');
  expect(readme).toContain('/plugin install seefore@seefore');
});

test('the plugin holds the six skills and no other', async () => {
  const folders = (await readdir(root('plugin/skills'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  expect(folders.sort()).toEqual([...SKILLS].sort());
});

const defaults: Record<string, string> = {
  model: 'With no source scope, model the whole repository',
  flows: 'With no question, list existing scenarios, ask which journey to trace and stop',
  context: 'With nothing typed, ask first which decision',
  change: 'With no prompt, ask what they want changed and stop',
  review: 'With no id, take the sole unreviewed open change. With several, name them and stop.',
  answer: 'With no id, take the sole open change. With several, name them and stop.',
};

for (const plugin of [true, false]) {
  const tree = plugin ? 'plugin/skills' : 'skills';
  test.each(SKILLS)(tree + '/%s keeps invocation, model targeting and edit permissions explicit', async (skill) => {
    const name = plugin ? skill : 'seefore-' + skill;
    const folder = root(`${tree}/${name}`);
    const text = await readFile(join(folder, 'SKILL.md'), 'utf8');
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
    expect(front).not.toBeNull();
    const matter = parse(front![1]) as Record<string, unknown>;
    const body = text.slice(front![0].length).trim().replace(/\s+/g, ' ');
    expect(text.trimEnd().split('\n').length).toBeLessThanOrEqual(MOST[skill] ?? 120);
    expect(text).not.toMatch(GIT);
    expect(text).not.toMatch(/CLAUDE\.md|format 2|review v1|\{\{|shell is for `seefore` alone/i);
    expect(text).not.toMatch(FORMAT_1);
    expect(matter.name).toBe(name);
    expect(matter.description).toMatch(/^Run ONLY when the user explicitly asks Seefore to /);
    expect(matter['disable-model-invocation']).toBe(true);
    expect(body).toMatch(/^Only act on an explicit request.*root `seefore.yaml`.*`architecture\/`.*`models\/shop\/`/);
    expect(body).toContain(defaults[skill]);
    expect(body).toContain('Edit YAML directly only in the folders specified below inside `<target>/`');
    expect(body).toContain('Never run project builds, test suites or unrelated commands');
    expect(body).toContain('one at a time');

    const first = body.indexOf('Run `seefore --help`');
    expect(first).toBeGreaterThan(-1);
    expect(body.slice(first, first + 200)).toContain(MISSING);
    expect(body).toMatch(/`trace`.*`--change=`.*`seefore check --help`.*npm install -g seefore@latest.*Stop without editing/);
    expect(body).toMatch(/Resolve `<target>` once.*explicit `--workdir`.*cwd.*`architecture\/seefore.yaml`.*Keep source scope separate/);
    expect(body).toContain('`seefore check --workdir=<target> --json`. Inspect `problems` on exit 0 or 1');
    expect(body).toMatch(/is not a model: it has no seefore\.yaml.*`seefore init --name=<name>` for `architecture\/` by default/);
    expect(body).toMatch(/`seefore init <target> --name=<name>` only for an explicit model path.*Stop without writing.*read failures.*relay stderr or the JSON `error\.message` and stop without writing/);
    expect(body).toMatch(/any `error` on `seefore\.yaml`.*`marker-missing`.*`unknown-key`.*`marker-format`.*`message` and `fix` verbatim and stop without writing/);
    expect(body).toMatch(/migration to Format 3.*CLI upgrade.*malformed marker/);

    const verbs = ['check', 'list', 'guide'];
    if (['change', 'review', 'flows', 'answer'].includes(skill)) verbs.push('trace');
    if (skill === 'model') verbs.push('rename', 'remove');
    if (skill === 'answer') verbs.push('apply');
    const calls = [...body.matchAll(/`seefore (list|check|trace|guide|rename|remove|apply|--server)\b([^`]*)`/g)];
    for (const [command, verb, flags] of calls) {
      if (verb !== '--server') expect(verbs, command).toContain(verb);
      if (verb === 'guide' || flags === ' --help') expect(flags, command).not.toContain('--workdir');
      else if (skill === 'flows' && verb === 'check' && flags.includes('<copy>')) {
        expect(flags).toMatch(/^ --workdir=<copy>( --against=<target>)? --json$/);
      } else expect(flags, command).toMatch(/ --workdir=<target>( |$)/);
    }
    expect(calls.filter(([, verb]) => verb !== '--server' && verb !== 'guide').at(1)?.[0]).toBe('`seefore check --workdir=<target> --json`');
    if (skill === 'model' || skill === 'answer') {
      expect(body).toMatch(/non-zero exit, never retry automatically.*`seefore check --workdir=<target>`.*partial writes and stop/);
    } else expect(body).toContain('Run no mutating CLI command');
    if (skill === 'model') expect(body).toMatch(/services\/orders.*limits all source inspection.*never replaces `<target>`/);
    if (skill === 'answer') {
      expect(body).toContain('Only the typed word `yes` applies a change');
      expect(body).toContain('A yes on a review question never authorizes applying');
      expect(body).toContain('`seefore apply <id> --workdir=<target>` once');
    }
    if (skill === 'flows') {
      expect(body).toMatch(/isolated temporary folder outside the repository.*Mutate only `<copy>` and remove it afterward/);
      expect(body).toContain('`seefore check --workdir=<copy> --against=<target> --json`');
    }
    if (['change', 'review', 'answer'].includes(skill)) {
      expect(body).toContain('`seefore check --change=<id> --workdir=<target> --json`');
      expect(body).toContain('`seefore trace <scenario> --change=<id> --workdir=<target> --json`');
    }

    if (plugin) {
      expect(matter.metadata).toEqual({ internal: 'true' });
      expect(matter.context).toBe(skill === 'review' ? 'fork' : undefined);
      expect(matter.background).toBe(skill === 'review' ? false : undefined);
      expect(matter['allowed-tools']).toBe('Bash(seefore --help) ' + verbs.map(verb => `Bash(seefore ${verb} *)`).join(' '));
      expect(body).toContain('"$ARGUMENTS"');
    } else {
      expect(matter).not.toHaveProperty('metadata');
      expect(matter).not.toHaveProperty('context');
      expect(matter).not.toHaveProperty('background');
      expect(matter).not.toHaveProperty('allowed-tools');
      expect(text).not.toMatch(/\$ARGUMENTS|\/seefore:|\b(Glob|Grep|Read)\b|Bash\(/);
      expect(body).toContain('any arguments or request passed by the user');
      expect(body).toContain('read-only shell commands for inspection');
      expect(parse(await readFile(join(folder, 'agents/openai.yaml'), 'utf8'))).toEqual({ policy: { allow_implicit_invocation: false } });
    }
  });
}

test('the skill model removes only records of its own folders, and stops where another skill\'s work names one', async () => {
  const text = (await readFile(root('plugin/skills/model/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(text).toContain('Other skills own ordinary edits');
  expect(text).toMatch(/direct edits and removals to step 4 folders.*seefore remove .*only after a dry run/);
  expect(text).toContain("If another skill's work names a removal, leave both alone and report it.");
  expect(text).toMatch(/rule, flow, scenario, Data or feature.*seefore rename .*--dry-run.*authorization covering every affected file.*outside scope, report and stop/);
});

/** The readers that the skill `review` starts, each an agent of the plugin with a fresh context. */
const READERS = ['plain', 'assumed', 'failure', 'trust'];

test('Claude still discovers the namespaced skills and readers when the installer hides short names', async ({ skip }) => {
  const cwd = await temporary();
  const validation = spawnSync('claude', ['plugin', 'validate', '--json', root('plugin')], {
    cwd, env: isolated(cwd), encoding: 'utf8', timeout: 15_000,
  });
  if ((validation.error as NodeJS.ErrnoException)?.code === 'ENOENT') return skip('Claude Code is not installed');
  expect(validation.status, validation.stderr || validation.stdout).toBe(0);
  const { provides } = JSON.parse(validation.stdout);
  expect(provides.skills.sort()).toEqual(SKILLS.map(name => 'seefore:' + name).sort());
  expect(provides.agents.sort()).toEqual(READERS.map(name => 'seefore:' + name).sort());
}, 20_000);

test('the universal review verifies code and model evidence separately without counting agreement', async () => {
  const review = (await readFile(root('skills/seefore-review/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(review).not.toMatch(/subagent|reader|agreement|seefore:/i);
  expect(review).toMatch(/single pass.*Only the design.*at most 12 source files.*verify its lines this session/);
  expect(review).toMatch(/decided without asking the person.*`assumed`.*affected walked scenarios.*2–3 concrete edge or legacy cases/);
  expect(review).toContain('Rank strictly by severity, impact and verified evidence');
  expect(review).toContain('A trace verifies the YAML model only');
  expect(review).toContain('copy the exact returned `show`');
  expect(review).toContain('With no source code continue the model review');
  expect(review).toMatch(/`shape`, `way` and static `never`.*`walks: \{\}`.*structural review.*report the gap/);
  expect(review).toContain('`seefore-answer <id> --workdir=<target>`');
  const claude = await skill('review');
  expect(claude).toContain('four isolated subagents');
  expect(claude).toContain('three or more independent readers');
  expect(claude.split('## Proposal review')[1]).not.toContain('single pass');
});

test('the plugin ships the readers of a review and no other agent, and the skill review names each', async () => {
  const files = (await readdir(root('plugin/agents'))).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -'.md'.length));
  expect(files.sort()).toEqual([...READERS].sort());
  const review = await readFile(root('plugin/skills/review/SKILL.md'), 'utf8');
  for (const reader of READERS) expect(review).toContain(`\`seefore:${reader}\``);
});

test.each(READERS)('the reader %s has only read tools: its front matter, at most 80 lines and no word of Git', async (reader) => {
  const text = await readFile(root(`plugin/agents/${reader}.md`), 'utf8');
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  expect(lines.length).toBeLessThanOrEqual(80);
  expect(text.match(GIT)?.[0]).toBeUndefined();

  const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
  expect(front, 'front matter between two lines of ---').not.toBeNull();
  const matter = parse(front?.[1] ?? '') as Record<string, unknown>;
  expect(matter.name).toBe(reader);
  expect(typeof matter.description).toBe('string');
  // A reader has no shell and no way to write: what it finds comes back as its answer alone.
  expect(matter.tools).toBe('Read, Glob, Grep');
  expect(matter.model).toBe('opus');
  expect(matter.effort).toBe('medium');
  expect(text).not.toMatch(/CLAUDE\.md|format 2|review v1/i);
});

test('the reader plain asks of the words a change writes whether its records hold them, and makes no point of wording alone', async () => {
  const plain = await readFile(root('plugin/agents/plain.md'), 'utf8');
  // A name, a caption or the sentence of an ending that claims more than its records hold is a point; so is one act written as several flows.
  expect(plain).toContain('**Words that claim more than the records hold are a point**: a name, a caption, the sentence\n  of an ending.');
  expect(plain).toContain('ask which step, `set` or `require` makes it true:\n  with none, the model says something false.');
  expect(plain).toContain('So is one act of the code written as several flows.');
  // It held no point of a name at all before: wording alone is still none.
  expect(plain).not.toContain('of wording, of a name');
  expect(plain).toContain('**No point** of wording alone,');
  // The first reason of a block is what such words are: the model would say something false.
  expect(plain).toContain('the model would say something false');
});

test('the reader plain alone reads the code, and the skills change and review say where it is in reach', async () => {
  const reader = (name: string): Promise<string> => readFile(root(`plugin/agents/${name}.md`), 'utf8');
  const plain = await reader('plain');
  expect(plain).toContain('## The code in reach');
  expect(plain).toContain('## Only the design');
  expect(plain).not.toContain('Read no code');
  // A reader with a lens reads the model alone, and hears of no folder: its numbers were measured so.
  for (const lens of READERS.filter((name) => name !== 'plain')) {
    expect(await reader(lens)).toContain('Read no code.');
    expect(await reader(lens)).not.toContain('The code in reach');
  }
  for (const name of ['change', 'review']) {
    // A sentence may run over the end of a line.
    const text = await skill(name);
    expect(text).toContain('The code in reach');
    // What is in reach comes from the records of repositories, never from a search for a folder.
    expect(text).toContain('seefore list repositories');
    expect(text).toMatch(/never look for it/i);
    // A place of the code lives in a last message alone.
    expect(text).toContain('No file, folder or line of the code stands in');
  }
  const review = await skill('review');
  // The folders go to one reader, and what it cites is opened before its point is kept.
  expect(review).toContain('To `plain` alone add a line for each folder in reach');
  expect(review).toContain('Before you keep it, open that file, in a folder you handed');
  // What a search did not find is told by the repository's id, never by a folder.
  expect(await skill('change')).toContain('"I searched the code of `<the repository\'s id>`');
  expect(await skill('change')).not.toContain('`<folder>`');
  // The skills that draft and correct from a person's word alone stay as they were.
  for (const name of ['context', 'answer']) expect(await skill(name)).not.toContain('The code in reach');
});

/** Obsolete keys and folders that a skill or reader must not suggest. */
const FORMAT_1 = /`(does|after|removes|owner|opens|touches|only|fields|workspace|infrastructure)`|\binfra-|\bowner-|owners\//;

test('skills and readers use the current language and point to the recipes', async () => {
  for (const name of READERS) expect((await readFile(root(`plugin/agents/${name}.md`), 'utf8')).match(FORMAT_1)?.[0], name).toBeUndefined();
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('`seefore guide recipes`');
  expect(flows).toMatch(/seefore guide flows.*payloads.*follow-a-download/);
  const guide = await readFile(root('src/model/guide.ts'), 'utf8');
  expect(guide).toContain('Map each verb to connections and exact lists. Use [] for none.');
  expect(guide).toContain('Keep a miss on separate Data');
  expect(flows).toContain('Check every clause of an ending against `require`, `unchanged` or a specific rule that judged that path.');
  expect((await readFile(root('plugin/skills/change/SKILL.md'), 'utf8')).replace(/\s+/g, ' ')).toContain('The id is `change-` and a few words of what it does');
});

test('model keeps internal business decisions during discovery, cleanup and parallel work', async () => {
  const model = (await readFile(root('plugin/skills/model/SKILL.md'), 'utf8')).replace(/^ +> /gm, '').replace(/\s+/g, ' ');
  expect(model).toContain('owns a business decision, even without a connection');
  expect(model).toMatch(/`part-alone`.*Keep a component that owns a decision/);
  expect(model).toContain('Report modules that own business decisions even without connections');
  expect(model).toContain('missing component, store, resource and system');
  expect(model).not.toContain('that still has none goes');
});

test('model looks for other exits and context reports the limits of the drawn boundary', async () => {
  const model = (await readFile(root('plugin/skills/model/SKILL.md'), 'utf8')).replace(/^ +> /gm, '').replace(/\s+/g, ' ');
  expect(model).toMatch(/startup code, plugins and background jobs.*Follow step 3/);
  expect(model).toMatch(/Only when the person typed .--parallel-agents=.*Otherwise work alone.*disjoint batches.*Add only evidenced connections.*shared app report only.*Never edit existing files or run checks.*Parent reconciles/);
  const context = (await readFile(root('plugin/skills/context/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(context).toContain('Inspect no code');
  expect(context).toMatch(/`shape`.*direct callers.*`way`.*`through`/);
  expect(context).toContain('`seefore guide one-boundary-in-two-apps`');
  expect(context).toMatch(/`seefore check --workdir=<target> --json`.*`rulings`.*`state`, `looked`, `breaks` and `debt`/);
  expect(context).toContain('Check the model records to identify the callers');
  expect(context).toContain('what each rule covers, what it omits and what remains unverified');
});

test('flows checks the observation and the action behind an ending, including the paths left open', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('What was saved? What did the caller learn? Who still owes work?');
  expect(flows).toContain('handoff into the worker');
  expect(flows).toContain('including cancellation and cleanup');
  expect(flows).toContain('Give each result a distinct caption. Name remote effects even when the caller gets no answer.');
  expect(flows).toContain('Never claim the caller confirmed an unobserved effect.');
  expect(flows).not.toContain('Limit each caption to what the observer knows');
  expect(flows).toContain('work-done-and-the-answer-lost');
  expect(flows).toContain('Preserve earlier confirmation');
  expect(flows).toContain('`init` facts as assumptions');
  expect(flows).toContain('seefore guide flows');
  expect(flows).toContain('Give known failures declared endings. Use `review` for an unknown continuation');
  expect(flows).toContain('Use `--allow-review` only while drafting. Finish with `seefore check --workdir=<target> --json`.');
  expect(flows).toContain('Inspect the report on either exit');
  expect(flows).toContain('`namedBy` through flows and hidden scenarios to every caller');
  expect(flows).toContain('actor, verb, target, actual payload and chosen result');
  expect(flows).toContain('temporary folder outside the repository');
  expect(flows).toContain('`seefore check --workdir=<copy> --json`');
  expect(flows).toContain('If no safe copy is available, mark it untested.');
  expect(flows).toContain('source revision if known. Say when the revision is unknown.');
  expect(flows).not.toMatch(/until responsibility passes|two results that leave the same state are one|one journey a call/i);
});

test('flows can protect a critical write without turning a local decision or a team policy into a table rule', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('Leave changes to `/seefore:change` and policies, exceptions and team obligations to `/seefore:context`.');
  expect(flows).not.toContain('Leave changes and rules to their skills.');
  expect(flows).toMatch(/every setter \(even unused flows\) and caller.*technical `state` rule only if the code and question require a successful write carrying the Data/);
  expect(flows).toMatch(/Reuse an equivalent rule if present.*seefore guide rules.*seefore guide only-one-part-may-change-a-fact/);
  expect(flows).toContain('It cannot prove the verb or that a row remains.');
  expect(flows).toContain('Keep a local decision at the deciding part. Check the later save separately');
  expect(flows).toContain('Find the producer and check its write. Enter it only for a linked journey.');
  expect(flows).toContain('Name each added or reused rule and its limits.');
});

test('flows tests two edits separately and distinguishes a model failure from a comparison warning', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('Never alter the original for this test.');
  expect(flows).toContain('Check the unchanged copy, then each independent edit.');
  expect(flows).toContain('If `seefore check --help` lists `--against`, run `seefore check --workdir=<copy> --against=<target> --json`.');
  expect(flows).toContain('Otherwise use `seefore check --workdir=<copy> --json`.');
  expect(flows).toContain('Remove the chosen write or send. Drop any orphaned replies. Keep outcomes, sets and routes.');
  expect(flows).toContain('Restore the copy. Remove one material `require` fact or `unchanged` target');
  expect(flows).toContain('Inspect JSON on both exits. Count only new findings.');
  expect(flows).toContain('Fix `flow-data` or `flow-verb` in the copy and retry.');
  expect(flows).toContain('Invalid edits or a persistent `scenario-not-walked` leave the test unverified.');
  expect(flows).toContain('A matching rule error, `run-absent` or ending error means the model protects the promise.');
  expect(flows).toMatch(/change-operation.*change-ending.*comparison alone caught it.*missing standalone protection/);
  expect(flows).toContain('Missing comparison or `change-incomplete` leaves comparison unverified. Report the standalone result.');
  expect(flows).toContain('Report a miss only after a valid, complete comparison if both checks let the edit through.');
  expect(flows).toContain('both test results');
});

test('the flows skill writes steps that two journeys share once, as a hidden scenario that each enters, after a recipe that is there; the change skill reads the scenarios that enter one it touches', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('Share steps in a hidden scenario as in `a-rollback-that-two-journeys-run`.');
  await readFile(root('recipes/a-rollback-that-two-journeys-run.md'), 'utf8');
  expect((await readFile(root('plugin/skills/change/SKILL.md'), 'utf8')).replace(/\s+/g, ' ')).toContain('the scenarios that run those flows, those that enter such a scenario,');
});

/** What is asked of steps that an app may start together, or not wait for: in the same words wherever it is asked. */
const QUESTION = 'when this step fails, may the others already have happened?';

test('the flows skill and the reader failure ask what may already have happened when a step fails, and the recipes that answer it are there', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  // The signs in the code that the flows skill looks for, and the question it then asks.
  expect(flows).toContain('steps started together (`Promise.all`, a wait group, `parallelize`), work not awaited.');
  expect(flows).toContain(`For the last two ask "${QUESTION}"`);
  // A reader with a lens reads no code, so it asks of the steps as they are written.
  expect((await readFile(root('plugin/agents/failure.md'), 'utf8')).replace(/\s+/g, ' ')).toContain(`At steps in a row that each send or write: ${QUESTION}`);
  // The recipes lead with the same question, and their list says it where it says what seefore leaves out.
  expect(await readFile(root('recipes/start-three-then-wait.md'), 'utf8')).toContain(QUESTION);
  expect(await readFile(root('recipes/README.md'), 'utf8')).toContain(QUESTION);
  await readFile(root('recipes/work-that-nobody-waits-for.md'), 'utf8');
});

test('the flows skill asks of a loop over items or a fan-out which of the four ways fits, after a recipe that holds them', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('a loop over items or a fan-out (ask which of the four ways in `many-of-one-kind` fits)');
  expect(await readFile(root('recipes/many-of-one-kind.md'), 'utf8')).toContain('written in one of four ways, by what the rule is about');
});

test('the flows skill says both ways to take a job off a queue, as the recipe shows them', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('queues with `a-crash-after-taking-a-job`');
  expect(await readFile(root('recipes/a-crash-after-taking-a-job.md'), 'utf8')).toContain('takes the job with a `read`, does the work, and only then takes it off with a `delete`');
});

test('the flows skill stops a journey before a part the model lacks, at `review` and with the part named in the scenario, as a recipe does; it writes no part unasked, and goes on once the part is there', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain("For a missing part write **no flow on it** and none after it. Route the result that leads to it to `review`, and name the part in the scenario's `description`.");
  expect(flows).toContain('If the first step is missing, report the gap and wait to write the scenario.');
  // What it asks, and what it does with the answer: the parts are the person's to agree to.
  expect(flows).toContain('a lock on an existing store');
  expect(flows).toContain('Add only parts the person has already approved');
  expect(flows).toContain('Use approval already given');
  expect(flows).toContain('**what the model lacks**, numbered');
  expect(flows).toContain('Ask "Shall I add them?" for any listed parts not yet approved.');
  expect(flows).toContain('write its connections, the flows that waited for it and the steps after them, in place of the route to `review`');
  expect(flows).toContain('Write no part they did not agree to.');
  // The recipe that shows it: a result routed to `review`, and a description that names the part.
  const shown = await readFile(root('recipes/a-part-the-model-lacks.md'), 'utf8');
  expect(shown).toContain('on: {ok: review, refused: no-address}');
  expect(shown).toMatch(/\n {2}description: Stops once the address is given\. The model lacks the bucket/);
});

/** The number of the skills in words, as the plugin and the marketplace say it. */
const COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

test('the plugin and the marketplace say how many skills there are', async () => {
  for (const description of [(await json('plugin/.claude-plugin/plugin.json')).description, ((await json('.claude-plugin/marketplace.json')).plugins as { description?: unknown }[])[0]?.description]) {
    expect(String(description)).toMatch(new RegExp(`^${COUNT[SKILLS.length]} skills `));
  }
});

test('authors reconcile stale edits before taking marks and reviewers leave the proposal alone', async () => {
  for (const name of ['change', 'answer']) {
    const text = await skill(name);
    expect(text).toContain('seefore list changes --workdir=<target> --json');
    expect(text).toContain('seefore check --workdir=<target> --json');
    expect(text).toContain('currentBase');
    expect(text).toContain('change-behind');
    expect(text).toContain('Never refresh');
    expect(text).toContain('reconcile');
  }
  const review = await skill('review');
  expect(review).toContain('Use the preflight report even if the review is current. For each `change-behind` on this proposal');
  expect(review).toContain('Leave `base` to the author.');
});

test('a review is read and written as `reviews/review-<name>.yaml`, never by the id of its change, and a skill points only at guides it can run', async () => {
  const texts = await Promise.all([...SKILLS.map((name) => readFile(root(`plugin/skills/${name}/SKILL.md`), 'utf8')), ...READERS.map((name) => readFile(root(`plugin/agents/${name}.md`), 'utf8'))]);
  for (const text of texts.map((each) => each.replace(/\s+/g, ' '))) {
    // `<id>` is the change's id, `change-<name>`: its review is not `reviews/<id>.yaml`.
    expect(text).not.toMatch(/reviews\/<id>/);
    // No guide stands below in a skill, and a bare "the guide" names none: a skill names the command.
    expect(text).not.toMatch(/guide below|as the guide says/i);
  }
  for (const name of ['review', 'answer']) expect(await skill(name)).toContain('`reviews/review-<name>.yaml`');
  expect(await skill('review')).toContain('as `seefore guide review` says. Run it once before you write.');
  expect(await skill('context')).toContain('as `seefore guide context` says');
  // A scenario has the steps, and a flow has results.
  expect(await skill('review')).toContain('| `seefore:failure` | The steps of each scenario the change moves, and each result of their flows');
});

test('the readers separate decisions from defects and only refresh a mark after checking amendments', async () => {
  for (const reader of READERS) {
    const text = await readFile(root(`plugin/agents/${reader}.md`), 'utf8');
    expect(text).toContain('severity: <block | question | note>');
    expect(text).toContain('A question');
  }
  const answer = await skill('answer');
  expect(answer).toContain('Never update `read`');
  expect(answer).toContain('`status: settled` and append `{by: person, say: ...}`');
  expect(answer).toContain('Put policy in `given` and reconcile conflicting `assumed`');
  expect(answer).toContain('including when only `given` changed');
  const review = await skill('review');
  expect(review).toContain('even with zero fixed points');
  expect(review).toContain('Never close a question');
  expect(review).toContain('Recheck `about` and `show` on open and reopened points');
  expect(review).toContain('Preserve settled answers. Keep or add a block');
});

test('model and context agree on where a group belongs and how to use it', async () => {
  expect(await skill('model')).toContain('Write each `groups/` record after its system or app and before its members.');
  const context = await skill('context');
  expect(context).toContain('`about`, `within`, `through`, `at` or `outside`');
  expect(context).toContain('Keep an approved list of IDs explicit if a new member needs approval.');
});

/** Exercise the real CLI entry point, including its separate output streams and exit code. */
async function cliIn(cwd: string, ...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, cwd, { out: line => out.push(line), err: line => err.push(line) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const cli = (...args: string[]) => cliIn(process.cwd(), ...args);

test('the capability probes and every named guide work without a model', async () => {
  expect((await cli('--help')).out).toMatch(/\btrace\b/);
  expect((await cli('check', '--help')).out).toContain('--change=');
  const guides = new Set<string>();
  for (const name of SKILLS) {
    for (const [, topic] of (await skill(name)).matchAll(/`seefore guide ([a-z-]+)`/g)) guides.add(topic);
  }
  for (const topic of guides) expect(await cli('guide', topic), topic).toMatchObject({ code: 0, err: '' });
  expect(await cli('guide', 'flows', '--workdir=.')).toMatchObject({ code: 1, out: '' });
});

test('a missing marker, unreadable model and valid empty model have distinct preflight results', async () => {
  const folder = await temporary();
  const check = (path: string) => cli('check', '--workdir=' + path, '--json');
  expect(await check(folder)).toEqual({ code: 1, out: '', err: expect.stringContaining('is not a model: it has no seefore.yaml') });
  const absent = await check(join(folder, 'absent'));
  expect(absent).toMatchObject({ code: 1, err: '' });
  expect(JSON.parse(absent.out)).toEqual({ error: { file: join(folder, 'absent'), message: expect.stringContaining('cannot read the folder') } });
  await writeFile(join(folder, 'seefore.yaml'), MARKER);
  const empty = await check(folder);
  expect(empty).toMatchObject({ code: 0, err: '' });
  expect(JSON.parse(empty.out)).toMatchObject({ records: 0, problems: [] });
});

test.each([
  { explicit: false, target: 'architecture' },
  { explicit: true, target: 'models/shop' },
])('the suggested init command keeps project YAML outside $target', async ({ explicit, target }) => {
  const cwd = await temporary();
  await writeFile(join(cwd, 'compose.yaml'), 'services: {}\n');
  const folder = join(cwd, target);
  if (explicit) await mkdir(folder, { recursive: true });
  const before = await cli('check', '--workdir=' + (explicit ? folder : cwd), '--json');
  expect(before).toMatchObject({ code: 1, out: '', err: expect.stringContaining('is not a model: it has no seefore.yaml') });
  expect(await cliIn(cwd, 'init', ...(explicit ? [target] : []), '--name=Shop')).toMatchObject({ code: 0, err: '' });
  expect(await readFile(join(folder, 'seefore.yaml'), 'utf8')).toBe(MARKER);
  const after = await cliIn(cwd, 'check', ...(explicit ? ['--workdir=' + folder] : []), '--json');
  expect(after).toMatchObject({ code: 0, err: '' });
  expect(JSON.parse(after.out)).toMatchObject({ records: 0, problems: [] });
});

test.each([
  { marker: 'extra key', rule: 'unknown-key', records: 1 },
  { marker: 'directory', rule: 'marker-missing', records: 0 },
  { marker: 'symlink', rule: 'marker-missing', records: 0 },
])('preflight reports a JSON $rule error for seefore.yaml ($marker) with a proposal on disk', async ({ marker, rule, records }) => {
  const folder = await temporary();
  const file = join(folder, 'seefore.yaml');
  if (marker === 'directory') await mkdir(file);
  else if (marker === 'symlink') {
    const original = join(await temporary(), 'seefore.yaml');
    await writeFile(original, MARKER);
    await symlink(original, file);
  } else await writeFile(file, MARKER + 'extra: bad\n');
  await mkdir(join(folder, 'changes'));
  await writeFile(join(folder, 'changes/change-add.yaml'), 'name: Add customer\nprompt: Add a customer.\nadd:\n  people/person-customer: {name: Customer}\n');
  const result = await cli('check', '--workdir=' + folder, '--json');
  expect(result).toMatchObject({ code: 1, err: '' });
  expect(JSON.parse(result.out)).toMatchObject({
    records,
    problems: [{ file: 'seefore.yaml', severity: 'error', rule, message: expect.stringMatching(/./), fix: expect.stringMatching(/./) }],
  });
});

test.each([
  ['earlier', 'format: 1\nname: Shop'],
  ['earlier', 'format: 2\nname: Shop'],
  ['newer', 'format: 4\nname: Shop'],
  ['quoted format', 'format: "3"\nname: Shop'],
  ['missing name', 'format: 3'],
  ['malformed YAML', 'format: ['],
])('preflight reports a marker-format problem for %s (%s)', async (kind, marker) => {
  const folder = await temporary();
  const file = join(folder, 'seefore.yaml');
  await writeFile(file, marker);
  const result = await cli('check', '--workdir=' + folder, '--json');
  expect(result).toMatchObject({ code: 1, err: '' });
  const { problems } = JSON.parse(result.out);
  expect(problems[0]).toMatchObject({ file: 'seefore.yaml', rule: 'marker-format', message: expect.stringMatching(/./), fix: expect.stringMatching(/./) });
  if (kind === 'earlier') expect(problems[0].fix).toContain('Rewrite the earlier model for `format: 3`');
  else if (kind === 'newer') expect(problems[0].fix).toContain('Upgrade Seefore to a version that reads format 4');
  else expect(problems[0].fix).not.toMatch(/Rewrite the earlier model|Upgrade Seefore/);
  expect(await readFile(file, 'utf8')).toBe(marker);
});

test('the flows comparison detects two independent edits on exit zero and leaves the target untouched', async () => {
  const { records } = recipe('one-boundary-in-two-apps.md');
  const target = await temporaryModel(records);
  const before = await readTexts(target);
  const copy = await temporary();
  const compare = async () => {
    const result = await cli('check', '--workdir=' + copy, '--against=' + target, '--json');
    expect(result).toMatchObject({ code: 0, err: '' });
    return JSON.parse(result.out).problems.filter((p: { severity: string }) => p.severity === 'warning');
  };
  await cp(target, copy, { recursive: true });
  expect(await compare()).toEqual([]);
  delete records['flow-submit-charge']['send'];
  const flow = sources({ 'flow-submit-charge': records['flow-submit-charge'] }, null)[0];
  await writeFile(join(copy, flow.path), flow.text);
  expect(await compare()).toMatchObject([{ rule: 'change-operation', file: flow.path }]);

  await cp(target, copy, { recursive: true });
  const ends = records['scenario-worker-charge']['ends'] as Record<string, Record<string, unknown>>;
  delete ends['accepted']['require'];
  const scenario = sources({ 'scenario-worker-charge': records['scenario-worker-charge'] }, null)[0];
  await writeFile(join(copy, scenario.path), scenario.text);
  expect(await compare()).toMatchObject([{ rule: 'change-ending', file: scenario.path }]);
  expect(await readTexts(target)).toEqual(before);
});

test.each(['skills/seefore-', 'plugin/skills/'])('both distributions distinguish scoped evidence, write permissions and read-only review in %s', async prefix => {
  const prompt = async (id: string) => (await readFile(root(`${prefix}${id}/SKILL.md`), 'utf8')).replace(/\s+/g, ' ');
  for (const id of SKILLS)
    expect(await prompt(id)).toMatch(/confirmed absent from its parent.*explicit model path.*Never initialize automatically.*permission errors.*relay stderr/);
  expect(await prompt('change')).toMatch(/nested or other repository only at a path.*explicitly supplied for this design.*Without that path report.*Never look for it or search neighboring/);
  expect(await prompt('model')).toMatch(/owned client without local code.*handlers or configuration.*internals unverified.*--dry-run.*authorization covering every affected file.*outside scope, report and stop/);
  for (const id of ['context', 'flows']) expect(await prompt(id)).toMatch(/stale .*authorized coordinated rename/);
  const flows = await prompt('flows');
  expect(flows).toMatch(/place, end, shape or way checks in the report only.*code, a counterexample and limits.*no policy/);
  expect(flows).toMatch(/looked: 0.*rule-looks-at-nothing.*inconclusive.*comparison warnings/);
  expect(await prompt('model')).toMatch(/Never delete.*by hand.*6\. Verify.*recheck/);
  expect(await prompt('change')).toContain('Exclude unrelated projects');
  expect(flows).toMatch(/callback.*cite the receiving handler/i);
  expect(flows).toMatch(/comparison alone.*weaker ending.*remaining checks/);
  const [whole, proposal] = (await prompt('review')).split('## Proposal review');
  expect(whole).toMatch(/Only when explicitly asked.*read-only.*single pass.*changes: \[\].*12 source files.*witness or gap.*2–3 high-impact paths.*no walks continue structural review.*in the session.*No writes/);
  expect(proposal).toMatch(/sole unreviewed open change.*With several.*stop.*With none, stop/);
});

test('a coordinated rule rename exposes a proposal edit before either file changes', async () => {
  const records = goldenModel();
  const old = 'rule-card';
  const next = 'rule-card-verified';
  records[old] = { name: 'Cards are checked', kind: 'end', must: { 'data-card': { status: ['active', 'expired'] } } };
  records['change-name'] = marked(records, { name: 'Clarify the rule', prompt: 'Check the wording', update: { 'rules/rule-card': { name: 'Verify cards' } } });
  const target = await temporaryModel(records);
  const before = await readTexts(target);
  const rename = ['rename', old, next, '--workdir=' + target];
  const preview = await cli(...rename, '--dry-run');
  expect(preview.code).toBe(0);
  expect(preview.out).toContain('changes/change-name.yaml: 2 places');
  expect(preview.out).toContain('rules/rule-card.yaml -> rules/rule-card-verified.yaml');
  expect(await readTexts(target)).toEqual(before);
  expect((await cli(...rename)).code).toBe(0);
  const proposal = parse(await readFile(join(target, 'changes/change-name.yaml'), 'utf8'));
  for (const key of ['update', 'base']) expect(Object.keys(proposal[key])).toEqual(['rules/' + next]);
  expect((await cli('check', '--workdir=' + target, '--change=change-name', '--fail-on=warning')).code).toBe(0);
});

test('a whole-model review can inspect both outcomes with no proposals and leave every file intact', async () => {
  const target = await temporaryModel(goldenModel());
  const before = await readTexts(target);
  const inspect = async (...args: string[]) => {
    const result = await cli(...args, '--workdir=' + target, '--json');
    expect(result).toMatchObject({ code: 0, err: '' });
    return JSON.parse(result.out);
  };
  expect((await inspect('list', 'changes')).changes).toEqual([]);
  expect((await inspect('check')).walks['scenario-pay'].endings).toHaveProperty('stopped');
  for (const ending of ['paid', 'stopped']) {
    const result = await inspect('trace', 'scenario-pay', '--ending=' + ending);
    expect(result.show.ending).toBe(ending);
  }
  expect(await readTexts(target)).toEqual(before);
});
