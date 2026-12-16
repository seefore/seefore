// The readme is the first page a stranger reads, so what it shows must be so. This holds it to
// the repository: the pictures and pages it leads to are there, the rule it quotes is the
// example's own file, the line of the check it quotes is what the check says when that one line
// of the example is changed, and the commands of its quickstart are commands seefore has.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { EXAMPLE, withFault } from '../scripts/example.ts';
import { readModel } from '../src/model/read.ts';
import { readTexts } from '../src/server/files.ts';

const root = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const README = readFileSync(root('README.md'), 'utf8');
/** The blocks of the readme in fences, each with the word after its fence. */
const blocks = [...README.matchAll(/^```(\w*)\n([\s\S]*?)^```$/gm)].map((found) => ({ kind: found[1] as string, text: found[2] as string }));

test('every picture and every page of the repository that the readme leads to is there', () => {
  const pictures = [...README.matchAll(/(?:src|srcset)="([^"]+)"/g)].map((found) => found[1] as string);
  // The pages it leads to: by a link of Markdown, and by one of HTML.
  const pages = [...README.matchAll(/\]\(([^)#]+)\)|href="([^"#]+)"/g)].map((found) => (found[1] ?? found[2]) as string).filter((to) => !to.startsWith('http'));
  expect(pictures.sort()).toEqual(['docs/architecture.webp', 'docs/cancel-a-ride.webp', 'docs/logo-dark.svg', 'docs/logo-dark.svg', 'docs/logo-light.svg']);
  for (const path of [...pictures, ...pages]) expect(existsSync(root(path)), path).toBe(true);
});

test('the logos hold the wordmark as shapes, so that they look the same where the font is not installed', () => {
  for (const logo of ['docs/logo-dark.svg', 'docs/logo-light.svg']) {
    const svg = readFileSync(root(logo), 'utf8');
    expect(svg, logo).not.toMatch(/<text|font-family/);
    expect(svg, logo).toContain('aria-label="seefore."');
  }
});

test('the rule the readme quotes is the file of the example, word for word', () => {
  expect(blocks.map((block) => block.text)).toContain(readFileSync(`${EXAMPLE}/rules/rule-no-hold-left.yaml`, 'utf8'));
});

test('the check reports the README example and warns that the proposal would overwrite both edits', async () => {
  const files = withFault(await readTexts(EXAMPLE));
  // Both the route and the new ending shown in the README are in the changed scenario.
  const changed = files.find((file) => file.path === 'scenarios/scenario-cancel-a-ride.yaml')?.text ?? '';
  expect(changed).toContain(blocks.find((block) => block.text.includes('exhausted: hold-left'))?.text ?? 'no such block');
  expect(changed).toContain(blocks.find((block) => block.text.includes('  hold-left:'))?.text ?? 'no such block');
  const { problems } = readModel(files);
  const errors = problems.filter((problem) => problem.severity === 'error');
  expect(errors.length).toBe(1);
  const [said] = errors;
  expect(blocks.find((block) => block.kind === 'text' && block.text.includes('error:'))?.text).toBe(`${said?.file}:${said?.line}:${said?.column}: error: ${said?.message}\n  Mend: ${said?.fix}\n`);
  expect(problems.filter((problem) => problem.severity === 'warning').map((problem) => `${problem.rule} ${problem.message}`)).toEqual([
    'change-behind `change-late-cancel-fee` would replace `steps` on `scenarios/scenario-cancel-a-ride`, which changed since the proposal was written.',
    'change-journey Scenario `scenario-cancel-a-ride` routes `flow-release-hold` outcome `exhausted` from `hold-left` to `next`.',
    'change-behind `change-late-cancel-fee` would replace `ends` on `scenarios/scenario-cancel-a-ride`, which changed since the proposal was written.',
    'change-ending Removed ending `scenario-cancel-a-ride#hold-left`.',
    'step-never-entered The step `flow-release-later` is skipped in every journey that reaches it, or none reaches it.',
  ]);
  expect(README).toContain('The check also warns that the step after it, `flow-release-later`, is now entered by no journey.');
  expect(README).toContain('would overwrite your edits to `steps` and `ends` (`change-behind`) and remove the new `hold-left` ending (`change-ending`)');
  // And the example as it is has no such fault: the readme's first command says so.
  expect(readModel(await readTexts(EXAMPLE)).problems.filter((problem) => problem.severity !== 'info')).toEqual([]);
});

test('the commands of the quickstart are commands seefore has, and the skill it names is one the plugin ships', () => {
  const help = readFileSync(root('src/server/command.ts'), 'utf8');
  const commands = blocks.filter((block) => block.kind === 'sh').flatMap((block) => [...block.text.matchAll(/^seefore (\S+)/gm)].map((found) => found[1] as string));
  expect([...new Set(commands)].sort()).toEqual(['--server', 'check', 'export', 'init', 'trace']);
  for (const verb of ['init', 'check', 'trace', 'export']) expect(help, verb).toContain(`verb: '${verb}'`);
  expect(help).toContain('--server');
  expect(README).toContain('/seefore:model');
  expect(existsSync(root('plugin/skills/model/SKILL.md'))).toBe(true);
  const market = JSON.parse(readFileSync(root('.claude-plugin/marketplace.json'), 'utf8')) as { name: string; plugins: { name: string }[] };
  expect(README).toContain(`/plugin install ${market.plugins[0]?.name}@${market.name}`);
});

test('the overview of the spec, where the readme leads, leads on to every file of the spec, and to nothing that is not there', () => {
  const overview = readFileSync(root('spec/00-overview.md'), 'utf8');
  const led = [...overview.matchAll(/\]\(([^)]+)\)/g)].map((found) => found[1] as string);
  for (const to of led) expect(existsSync(root(`spec/${to}`)), to).toBe(true);
  const files = [...readdirSync(root('spec')).filter((name) => name.endsWith('.md') && name !== '00-overview.md'), ...readdirSync(root('spec/types')).map((name) => `types/${name}`)];
  expect(led.filter((to) => !to.startsWith('..')).sort()).toEqual(files.sort());
  // Each folder it names beside a kind is the folder that kind's own page names.
  for (const [, page, folder] of overview.matchAll(/\]\((types\/[\w-]+\.md)\) \| `([a-z]+\/)`/g)) expect(readFileSync(root(`spec/${page}`), 'utf8'), page).toContain(`Folder: \`${folder}\``);
  expect(overview.split('\n').length).toBeLessThanOrEqual(100);
});
