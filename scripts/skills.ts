// Both installers discover SKILL.md. Only the two generated trees use that filename.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = (name: string) => readFileSync(join(root, 'scripts/skills', name + '.md'), 'utf8').trim();
const actions = {
  model: 'model the parts, stores and connections of a system from source code',
  flows: 'trace a business journey through code and model its outcomes and critical writes',
  context: 'interview them about design constraints and record the agreed context and rules',
  change: 'draft a design change with its assumptions and proposed record edits',
  review: 'review a proposed design change or explicitly review the whole model read-only',
  answer: 'answer review points, amend a proposal or record an explicit decision on it',
};
type Skill = keyof typeof actions;

const preflight = source('preflight');
const failure = 'Writes are sequential. On a non-zero exit, never retry automatically. Run `seefore check --workdir=<target>`, inspect affected files, report any partial writes and stop.';

function render(skill: Skill, plugin: boolean): string {
  const name = plugin ? skill : 'seefore-' + skill;
  const writes = skill === 'model' ? ['rename', 'remove'] : skill === 'answer' ? ['apply'] : [];
  const reads = ['check', 'list', 'guide'];
  if (['flows', 'change', 'review', 'answer'].includes(skill)) reads.push('trace');
  const header = [
    '---', 'name: ' + name,
    'description: Run ONLY when the user explicitly asks Seefore to ' + actions[skill] + '.',
    'disable-model-invocation: true',
  ];
  if (plugin) {
    // Hide the short names from the general installer. Claude supplies the namespace.
    header.push('metadata:', '  internal: "true"',
      'allowed-tools: Bash(seefore --help) ' + [...reads, ...writes].map(verb => `Bash(seefore ${verb} *)`).join(' '));
    if (skill === 'review') header.push('context: fork', 'background: false');
  }
  header.push('---');

  const inspect = plugin ? 'Use Glob, Grep and Read for inspection.' :
    'Use file search and read tools or read-only shell commands for inspection.';
  const body = [preflight, source(skill)].join('\n\n')
    .replace('{{method}}', () => source(plugin ? 'readers' : 'single-pass'))
    .replaceAll('{{input}}', () => plugin ? '"$ARGUMENTS"' : 'any arguments or request passed by the user')
    .replaceAll('{{inspect}}', inspect)
    .replace('{{verbs}}', reads.join(', '))
    .replace('{{mutations}}', writes.length ? 'Limit mutating commands to ' + writes.join(' and ') + ' as specified below. ' + failure : 'Run no mutating CLI command.')
    .replace(/{{(\w+)}}/g, (_, ref) => {
      if (!Object.hasOwn(actions, ref)) throw new Error('Unknown skill reference ' + ref);
      return (plugin ? '/seefore:' : 'seefore-') + ref;
    });
  return header.join('\n') + '\n\n' + body + '\n';
}

const files = new Map<string, string>();
for (const skill of Object.keys(actions) as Skill[]) {
  files.set(`plugin/skills/${skill}/SKILL.md`, render(skill, true));
  files.set(`skills/seefore-${skill}/SKILL.md`, render(skill, false));
  files.set(`skills/seefore-${skill}/agents/openai.yaml`, 'policy:\n  allow_implicit_invocation: false\n');
}

const check = process.argv[2] === '--check';
if (process.argv.length !== (check ? 3 : 2)) throw new Error('Usage: node scripts/skills.ts [--check]');
for (const [path, text] of files) {
  const file = join(root, path);
  if (existsSync(file) && readFileSync(file, 'utf8') === text) continue;
  if (check) {
    console.error('Missing or stale ' + path + '. Run npm run skills.');
    process.exitCode = 1;
  } else {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}
for (const tree of ['plugin/skills', 'skills']) {
  if (!existsSync(join(root, tree))) continue;
  for (const path of readdirSync(join(root, tree), { encoding: 'utf8', recursive: true })) {
    const file = tree + '/' + path.replaceAll('\\', '/');
    if (/\/(SKILL\.md|agents\/openai\.yaml)$/.test(file) && !files.has(file)) {
      console.error('Unexpected skill file ' + file);
      process.exitCode = 1;
    }
  }
}
