import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { parse } from 'yaml';

// The plugin's frame, held now and when each skill's text is written.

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

test.each(SKILLS)('the skill %s says, where it first runs the command, what to do when the shell finds none: the line that installs it, and stop', async (skill) => {
  const text = (await readFile(root(`plugin/skills/${skill}/SKILL.md`), 'utf8')).replace(/\s+/g, ' ');
  expect(text).toContain(MISSING);
  // It stands with the skill's first run of the command, before any other.
  const first = text.search(/Run `seefore list/);
  expect(first).toBeGreaterThan(-1);
  expect(text.indexOf(MISSING)).toBeGreaterThan(first);
  expect(text.indexOf(MISSING) - first).toBeLessThan(200);
});

test('the readme says that the skills need the command, and how a newer version of them is fetched', async () => {
  const readme = await readFile(root('README.md'), 'utf8');
  expect(readme).toContain('The skills run the command `seefore`, so install it first');
  expect(readme).toContain('claude plugin marketplace update seefore\nclaude plugin update seefore@seefore');
  expect(readme).toContain('npm install -g seefore');
});

test('the plugin holds the six skills and no other', async () => {
  const folders = (await readdir(root('plugin/skills'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  expect(folders.sort()).toEqual([...SKILLS].sort());
});

test.each(SKILLS)('the skill %s has its front matter, no more lines than its limit and no word of Git', async (skill) => {
  const text = await readFile(root(`plugin/skills/${skill}/SKILL.md`), 'utf8');
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  expect(lines.length).toBeLessThanOrEqual(MOST[skill] ?? 120);
  expect(text.match(GIT)?.[0]).toBeUndefined();

  const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
  expect(front, 'front matter between two lines of ---').not.toBeNull();
  const matter = parse(front?.[1] ?? '') as Record<string, unknown>;
  expect(matter.name).toBe(skill);
  expect(typeof matter.description).toBe('string');
  expect(matter['disable-model-invocation']).toBe(true);
  const tools = String(matter['allowed-tools']);
  for (const verb of ['check', 'list', 'guide']) expect(tools).toContain(`Bash(seefore ${verb} *)`);
  for (const verb of ['rename', 'remove']) expect(tools.includes(`Bash(seefore ${verb} *)`)).toBe(skill === 'model');
  // Only the skill that answers a review decides a change, so only it may apply one.
  expect(tools.includes('Bash(seefore apply *)')).toBe(skill === 'answer');
  // Those and no other command: three each, with two more for model and one more for answer.
  expect(tools.match(/\bBash\(/g)).toHaveLength(skill === 'model' ? 5 : skill === 'answer' ? 4 : 3);
  expect(matter.context).toBe(skill === 'review' ? 'fork' : undefined);
});

test('the skill model removes only records of its own folders, and stops where another skill\'s work names one', async () => {
  const text = (await readFile(root('plugin/skills/model/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  // What is another skill's work is said at the top, and the sentence of a removal leans on it.
  // In v1 that work includes the scenarios.
  expect(text).toContain("A feature, a flow, a scenario, data, context, a rule or a change is another skill's work.");
  expect(text).toContain('a record that is no longer true goes by `seefore remove <id>`, never by another way, and only from a folder that step 4 names, with the records there that name it.');
  expect(text).toContain("Where it still refuses, another skill's work names the record: touch neither, and say so at the end.");
});

/** The readers that the skill `review` starts, each an agent of the plugin with a fresh context. */
const READERS = ['plain', 'assumed', 'failure', 'trust'];

test('the plugin ships the readers of a review and no other agent, and the skill review names each', async () => {
  const files = (await readdir(root('plugin/agents'))).filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -'.md'.length));
  expect(files.sort()).toEqual([...READERS].sort());
  const review = await readFile(root('plugin/skills/review/SKILL.md'), 'utf8');
  for (const reader of READERS) expect(review).toContain(`\`seefore:${reader}\``);
});

test.each(READERS)('the reader %s reads and writes nothing: its front matter, at most 80 lines and no word of Git', async (reader) => {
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
  for (const name of SKILLS) expect((await readFile(root(`plugin/skills/${name}/SKILL.md`), 'utf8')).match(FORMAT_1)?.[0], name).toBeUndefined();
  for (const name of READERS) expect((await readFile(root(`plugin/agents/${name}.md`), 'utf8')).match(FORMAT_1)?.[0], name).toBeUndefined();
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('`seefore guide recipes`');
  expect(flows).toContain('Map each verb to connections and exact lists. Use `[]` for none.');
  expect(flows).toContain('Keep a miss on separate Data');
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
  expect(model.match(/startup code, plugins and background jobs/g)).toHaveLength(2);
  const context = (await readFile(root('plugin/skills/context/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(context).toContain('Read no code');
  expect(context).toMatch(/`shape`.*direct callers.*`way`.*`through`/);
  expect(context).toContain('`seefore guide one-boundary-in-two-apps`');
  expect(context).toMatch(/`seefore check --json`.*`rulings`.*`state`, `looked`, `breaks` and `debt`/);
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
  expect(flows).toContain('explicit refusal (`ok-refused`)');
  expect(flows).toContain('Preserve earlier confirmation');
  expect(flows).toContain('`init` facts as assumptions');
  expect(flows).toContain('Omit `outcomes` only for one unconditional `ok` with no `when` or `set`');
  expect(flows).toContain('Give known failures declared endings. Use `review` for an unknown continuation');
  expect(flows).toContain('Use `--allow-review` only while drafting. Finish with `seefore check --json`.');
  expect(flows).toContain('Read the report on either exit');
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
  expect(flows).toContain('`seefore guide rules` and `seefore guide only-one-part-may-change-a-fact`. Reuse an equivalent rule if present.');
  expect(flows).toContain('It cannot prove the verb or that a row remains.');
  expect(flows).toContain('Keep a local decision at the deciding part. Check the later save separately');
  expect(flows).toContain('Find the producer and check its write. Enter it only for a linked journey.');
  expect(flows).toContain('Name each added or reused rule and its limits.');
});

test('flows tests two edits separately and distinguishes a model failure from a comparison warning', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('Never alter the original for this test.');
  expect(flows).toContain('Check the unchanged copy, then each independent edit.');
  expect(flows).toContain('If `seefore check --help` lists `--against`, run `seefore check --workdir=<copy> --against=<original> --json`.');
  expect(flows).toContain('Otherwise use `seefore check --workdir=<copy> --json`.');
  expect(flows).toContain('Remove the chosen write or send. Drop any orphaned replies. Keep outcomes, sets and routes.');
  expect(flows).toContain('Restore the copy. Remove one material `require` fact or `unchanged` target');
  expect(flows).toContain('Read the JSON even on exit 0. Count only new findings for the edit.');
  expect(flows).toContain('Fix `flow-data` or `flow-verb` in the copy and retry.');
  expect(flows).toContain('If the edit cannot be valid (an outside actor needs its `send`) or `scenario-not-walked` persists, mark the test unverified.');
  expect(flows).toContain('A matching rule error, `run-absent` or ending error means the model protects the promise.');
  expect(flows).toContain('A `change-operation` or `change-ending` warning alone means the standalone model accepted the edit. Only the comparison caught it.');
  expect(flows).toContain('Report the unprotected operation in test 1. Expect this result for the weaker ending in test 2.');
  expect(flows).toContain('If comparison is unavailable or reports `change-incomplete`, report the standalone result and mark comparison unverified.');
  expect(flows).toContain('Report a miss only after a valid, complete comparison if both checks let the edit through.');
  expect(flows).toContain('both test results');
});

test('the flows skill writes steps that two journeys share once, as a hidden scenario that each enters, after a recipe that is there; the change skill reads the scenarios that enter one it touches', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  expect(flows).toContain('Steps two journeys share stand once, in a scenario with `hidden: true` that each enters in a step `scenario: <id>`, as the recipe `a-rollback-that-two-journeys-run` does.');
  await readFile(root('recipes/a-rollback-that-two-journeys-run.md'), 'utf8');
  expect((await readFile(root('plugin/skills/change/SKILL.md'), 'utf8')).replace(/\s+/g, ' ')).toContain('the scenarios that run those flows, those that enter such a scenario,');
});

/** What is asked of steps that an app may start together, or not wait for: in the same words wherever it is asked. */
const QUESTION = 'when this step fails, may the others already have happened?';

test('the flows skill and the reader failure ask what may already have happened when a step fails, and the recipes that answer it are there', async () => {
  const flows = (await readFile(root('plugin/skills/flows/SKILL.md'), 'utf8')).replace(/\s+/g, ' ');
  // The signs in the code that the flows skill looks for, and the question it then asks.
  expect(flows).toContain('steps started together (`Promise.all`, a wait group, `parallelize`), work not awaited.');
  expect(flows).toContain(`Of the last two ask: ${QUESTION}`);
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
  expect(flows).toContain('taking a job off a queue is a `delete`, or a `read` where the queue keeps it until a `delete` after the work.');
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
    expect(text).toContain('seefore list changes --json');
    expect(text).toContain('seefore check --json');
    expect(text).toContain('currentBase');
    expect(text).toContain('change-behind');
    expect(text).toContain('Never refresh');
    expect(text).toContain('reconcile');
  }
  const review = await skill('review');
  expect(review).toContain('Run `seefore check --json` even if the review is current. For each `change-behind` on this proposal');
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
  expect(await skill('review')).toContain('as `seefore guide review` says: run it once before you write.');
  expect(await skill('context')).toContain('as `seefore guide context` says');
  // In v1 a scenario has the steps, and a flow has results.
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
