// `seefore export`: one HTML file that holds the page and a model, and opens from a disk with no
// server and no network. What the command takes and refuses; what it puts into the file and what
// it keeps out; that the page reads the model as the command does; what the file says of when and
// from what it was made; and the file opened from disk in the Chrome that is installed. The page
// it writes into is built first: `npm run check` builds it, and so does `npm run build:export`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { skipsChrome, withChrome } from '../scripts/chrome.ts';
import { EXAMPLE, withFault } from '../scripts/example.ts';
import type { ModelAnswer } from '../src/model/answer.ts';
import { EMPTY_SLOT, SLOT_ID, answerOf, exportedFiles, isRead, readSlot, slotText } from '../src/model/exported.ts';
import type { Exported } from '../src/model/exported.ts';
import { blankComments } from '../src/model/yaml.ts';
import { run } from '../src/server/command.ts';
import { TEMPLATE, fillTemplate, statusPaths } from '../src/server/export.ts';
import { readFolder, readTexts } from '../src/server/files.ts';

const root = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const BUILT = 'the page to export is built: run "npm run build:export" first';
// Where there is no Chrome, the test that opens it is skipped; where a machine holds the check (`CI`), it runs and fails.
const SKIPPED = skipsChrome();

/** The folders the tests made, taken away at the end. */
const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

/** A new empty folder. */
function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'seefore-export-'));
  made.push(path);
  return path;
}

/** A new folder with the example in it, as `rides`: the folder, and the model in it. */
function withExample(): { work: string; model: string } {
  const work = folder();
  cpSync(EXAMPLE, join(work, 'rides'), { recursive: true });
  return { work, model: join(work, 'rides') };
}

/** The lines the command prints, to either stream, and how it ends, run from a folder. */
async function runIn(cwd: string, ...args: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(args, cwd, { out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out, err };
}

/** Every file under a folder, by its path from it, with its text. */
function treeOf(under: string): Record<string, string> {
  const files = readdirSync(under, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return Object.fromEntries(files.map((entry) => [join(entry.parentPath, entry.name).slice(under.length + 1), readFileSync(join(entry.parentPath, entry.name), 'utf8')]).sort());
}

/** What an exported page holds in its slot. */
function slotOf(page: string): Exported {
  const found = new RegExp(`<script type="application/json" id="${SLOT_ID}">([\\s\\S]*?)</script>`).exec(page);
  if (found === null) throw new Error('The page has no slot with a model in it.');
  return readSlot(found[1] as string);
}

/** What the page says of the model it holds: it reads its files as this does. */
const readingOf = (page: string): ModelAnswer => {
  const { folder: name, files, skipped } = slotOf(page);
  return answerOf(name, files, skipped);
};

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

test('the built page is one file that needs nothing beside it: its policy names its one script, and it holds its fonts, its licence and one empty slot', () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  expect(readdirSync(root('dist/export'), { recursive: true })).toEqual(['template.html']);
  const page = readFileSync(TEMPLATE, 'utf8');
  // The one script of the page, and the policy that lets that script run and no other.
  const scripts = [...page.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)];
  expect(scripts.length).toBe(1);
  const hash = createHash('sha256').update((scripts[0] as RegExpMatchArray)[1] as string).digest('base64');
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(page)?.[1] ?? '';
  expect(policy.split('; ')).toEqual(["default-src 'none'", `script-src 'sha256-${hash}'`, "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:', 'worker-src blob:', "base-uri 'none'", "form-action 'none'"]);
  // The policy stands before the script it lets run.
  expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf('<script type="module"'));
  // Nothing is fetched: no element names a file, and each of the twelve fonts is in the styles.
  expect(page).not.toMatch(/<(?:script|link|img|iframe|source)\b[^>]*\s(?:src|href)=/);
  expect(page.match(/url\(["']?data:font\/woff2/g)?.length).toBe(12);
  expect(page.split(EMPTY_SLOT).length - 1).toBe(1);
  for (const word of ['City rides', 'scenario-cancel-a-ride']) expect(page, word).not.toContain(word);
  // The file travels without the package, so it carries the licence and the notices of what is in it.
  for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) expect(page, file).toContain(readFileSync(root(file), 'utf8'));
  // The size of the page without a model: 3.1 MB as this is written. A model adds its own text.
  expect(statSync(TEMPLATE).size).toBeLessThan(3_400_000);
});

test('a model goes into the slot with every `<` escaped, and comes back as the same text', () => {
  const exported: Exported = { folder: 'shop', files: [{ path: 'seefore.yaml', text: 'name: "</script><!-- $& $1 Łódź \u2028"\n' }], skipped: [], snapshot: { at: '2026-12-16T12:00:00Z', version: '0.0.0' } };
  const text = slotText(exported);
  expect(text).not.toContain('<');
  expect(readSlot(text)).toEqual(exported);
  const page = fillTemplate(`<p>$&</p>${EMPTY_SLOT}<p>after</p>`, exported);
  expect(page.startsWith('<p>$&</p><script type="application/json" id="seefore-model">{')).toBe(true);
  expect(page.endsWith('</script><p>after</p>')).toBe(true);
  expect(slotOf(page)).toEqual(exported);
  // A page with no slot, or with two, is no page to export into.
  expect(() => fillTemplate('<p></p>', exported)).toThrow('0 places for a model');
  expect(() => fillTemplate(EMPTY_SLOT + EMPTY_SLOT, exported)).toThrow('2 places for a model');
  expect(() => readSlot('{"folder":"shop"}')).toThrow('This page holds no model.');
});

test('a comment keeps its `#` and loses its words, and nothing else moves', () => {
  const text = 'name: Shop # the shop\n# a line of its own\nkind: "a # in a value"\r\nnote: |\n  # in a block\nlast: 1 #\n';
  expect(blankComments(text)).toBe('name: Shop #\n#\nkind: "a # in a value"\r\nnote: |\n  # in a block\nlast: 1 #\n');
  expect(blankComments(text).split('\n').length).toBe(text.split('\n').length);
  expect(blankComments('format: 3\nname: Shop\n')).toBe('format: 3\nname: Shop\n');
});

test('an export takes the text of the marker and of the files that lie where a record does, and the path alone of any other', () => {
  expect(['seefore.yaml', 'apps/app-web.yaml', 'apps/credentials.yaml', 'changes/change-fee.yaml'].map(isRead)).toEqual([true, true, true, true]);
  expect(['SEEFORE.YAML', 'apps/app-web.yml', 'apps/deep/app-web.yaml', 'deploy/values.yaml', 'docker-compose.yaml'].map(isRead)).toEqual([false, false, false, false, false]);
  const files = [
    { path: 'seefore.yaml', text: 'format: 3\nname: Shop # ours\n' },
    { path: 'deploy/values.yaml', text: 'password: hunter2\n' },
    { path: 'changes/change-fee.yaml', text: 'name: A fee\n' },
    { path: 'reviews/deep/notes.yaml', text: 'say: private\n' },
  ];
  expect(exportedFiles(files, false)).toEqual([
    { path: 'seefore.yaml', text: 'format: 3\nname: Shop #\n' },
    { path: 'deploy/values.yaml', text: '' },
    { path: 'changes/change-fee.yaml', text: 'name: A fee\n' },
    { path: 'reviews/deep/notes.yaml', text: '' },
  ]);
  expect(exportedFiles(files, true).map((file) => file.path)).toEqual(['seefore.yaml', 'deploy/values.yaml']);
});

test('export writes one file, named by -o, --out or the folder of the model, says what it wrote, and leaves the model as it was', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  const before = treeOf(model);
  const first = await runIn(work, 'export', '--workdir=rides', '-o', 'architecture.html');
  expect(first.err).toEqual([]);
  expect(first.code).toBe(0);
  const size = statSync(join(work, 'architecture.html')).size;
  expect(first.out).toEqual(['seefore: 98 records read. No problem. 5 for information.', `seefore: wrote architecture.html, ${size.toLocaleString('en-US')} bytes`]);
  // The page with the model in it: the built page, and the files of the example.
  expect(size).toBeLessThan(statSync(TEMPLATE).size + 100_000);
  const page = readFileSync(join(work, 'architecture.html'), 'utf8');
  expect(slotOf(page).folder).toBe('rides');
  expect(page.replace(/<script type="application\/json" id="seefore-model">[\s\S]*?<\/script>/, EMPTY_SLOT)).toBe(readFileSync(TEMPLATE, 'utf8'));
  // The other spellings of the option, each to a name of its own.
  expect((await runIn(work, 'export', '--workdir=rides', '--out', 'two.html')).code).toBe(0);
  expect((await runIn(work, 'export', '--workdir=rides', '--out=deep.HTM')).code).toBe(0);
  expect(slotOf(readFileSync(join(work, 'two.html'), 'utf8')).files).toEqual(slotOf(page).files);
  // With no name, the folder of the model names the file, in the current folder: also where that is the model's own.
  expect((await runIn(work, 'export', '--workdir=rides')).out.at(-1)).toMatch(/^seefore: wrote rides\.html, /);
  expect((await runIn(model, 'export')).out.at(-1)).toMatch(/^seefore: wrote rides\.html, /);
  expect(existsSync(join(model, 'rides.html'))).toBe(true);
  rmSync(join(model, 'rides.html'));
  expect(treeOf(model)).toEqual(before);
  expect(readdirSync(work).sort()).toEqual(['architecture.html', 'deep.HTM', 'rides', 'rides.html', 'two.html']);
});

test('export keeps a file that is there unless --force is given, and writes to no name but a page’s', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  writeFileSync(join(work, 'notes.html'), 'mine');
  expect(await runIn(work, 'export', '--workdir=rides', '-o', 'notes.html')).toEqual({ code: 1, out: [], err: ['seefore: "notes.html" is there already; give --force to replace it'] });
  expect(readFileSync(join(work, 'notes.html'), 'utf8')).toBe('mine');
  // An earlier export is a file as any other.
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html')).code).toBe(0);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html')).code).toBe(1);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html', '--force')).code).toBe(0);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'notes.html', '--force')).code).toBe(0);
  expect(slotOf(readFileSync(join(work, 'notes.html'), 'utf8')).folder).toBe('rides');
  // No name of a model's file is written to, in any case of its letters, with --force or without.
  const before = treeOf(model);
  for (const name of ['rides/seefore.yaml', 'rides/SEEFORE.YAML', 'rides/apps/app-new.yml', 'page', 'page.html.txt', 'page.htmlx']) {
    expect(await runIn(work, 'export', '--workdir=rides', '--force', '-o', name), name).toEqual({ code: 1, out: [], err: [`seefore: "${name}" is no name for a page: give one that ends in .html or .htm`] });
  }
  expect(treeOf(model)).toEqual(before);
  // What is asked wrongly is refused before anything is read.
  expect((await runIn(work, 'export', '--workdir=rides', '--out=')).err).toEqual(['seefore: give a file, as in --out=<file>']);
  expect((await runIn(work, 'export', '--workdir=rides', '-o')).err).toEqual(['seefore: give --out a value, as in --out=<file>']);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'a.html', '--out=b.html')).err).toEqual(['seefore: give --out only once']);
  expect((await runIn(work, 'export', '--workdir=rides', '--json')).err).toEqual(['seefore: "--json" does not go with "export"']);
  expect((await runIn(work, 'export', 'rides')).err).toEqual(['seefore: run it as "seefore export [-o <file>] [--workdir=<dir>] [--no-changes] [--force]"']);
  expect(readdirSync(work).sort()).toEqual(['notes.html', 'page.html', 'rides']);
});

// A file's mode says who may read it only where the system keeps one, and the one who may do all reads every file.
const MODES = process.platform !== 'win32' && process.getuid?.() !== 0;

test.skipIf(!MODES)('--force keeps a replaced file open to whom it was, and to nobody else', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work } = withExample();
  const mode = (name: string): number => statSync(join(work, name)).mode & 0o777;
  // A new file is open as any file the person makes.
  writeFileSync(join(work, 'plain.txt'), '');
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html')).code).toBe(0);
  expect(mode('page.html')).toBe(mode('plain.txt'));
  // One kept private stays private when it is replaced, and one opened wider stays as wide.
  chmodSync(join(work, 'page.html'), 0o600);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html', '--force')).code).toBe(0);
  expect(mode('page.html')).toBe(0o600);
  chmodSync(join(work, 'page.html'), 0o664);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html', '--force', '--no-changes')).code).toBe(0);
  expect(mode('page.html')).toBe(0o664);
  expect(slotOf(readFileSync(join(work, 'page.html'), 'utf8')).snapshot.withoutChanges).toBe(true);
  expect(readdirSync(work).sort()).toEqual(['page.html', 'plain.txt', 'rides']);
});

test('--force writes into the file that is there, so that it stays the same file, and a shorter page leaves nothing of a longer one', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work } = withExample();
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html')).code).toBe(0);
  const first = statSync(join(work, 'page.html'));
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html', '--force', '--no-changes')).code).toBe(0);
  const second = statSync(join(work, 'page.html'));
  // The same file under the name: whatever is set on it, beside its mode too, is still set.
  expect(second.ino).toBe(first.ino);
  expect(second.size).toBeLessThan(first.size);
  const page = readFileSync(join(work, 'page.html'), 'utf8');
  expect(page.endsWith('</html>\n')).toBe(true);
  expect(slotOf(page).snapshot.withoutChanges).toBe(true);
  expect(page.replace(/<script type="application\/json" id="seefore-model">[\s\S]*?<\/script>/, EMPTY_SLOT)).toBe(readFileSync(TEMPLATE, 'utf8'));
  // And nothing that was written on the way is left beside it.
  expect(readdirSync(work).sort()).toEqual(['page.html', 'rides']);
});

test.skipIf(process.platform === 'win32')('--force writes no page through a link: the file it leads to stays as it was', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work } = withExample();
  writeFileSync(join(work, 'private.html'), 'mine');
  chmodSync(join(work, 'private.html'), 0o600);
  symlinkSync('private.html', join(work, 'link.html'));
  expect(await runIn(work, 'export', '--workdir=rides', '-o', 'link.html')).toEqual({ code: 1, out: [], err: ['seefore: "link.html" is there already; give --force to replace it'] });
  expect(await runIn(work, 'export', '--workdir=rides', '-o', 'link.html', '--force')).toEqual({ code: 1, out: [], err: ['seefore: cannot write "link.html": it is a link, and seefore writes no file through one'] });
  expect(lstatSync(join(work, 'link.html')).isSymbolicLink()).toBe(true);
  expect(readFileSync(join(work, 'private.html'), 'utf8')).toBe('mine');
  expect(statSync(join(work, 'private.html')).mode & 0o777).toBe(0o600);
  expect(readdirSync(work).sort()).toEqual(['link.html', 'private.html', 'rides']);
});

test.skipIf(process.platform !== 'darwin')('--force keeps the list of permissions a file of macOS has beside its mode', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work } = withExample();
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html')).code).toBe(0);
  const rights = (): string => execFileSync('/bin/ls', ['-le', join(work, 'page.html')], { encoding: 'utf8' });
  execFileSync('/bin/chmod', ['+a', 'everyone deny delete', join(work, 'page.html')]);
  expect(rights()).toContain('everyone deny delete');
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html', '--force', '--no-changes')).code).toBe(0);
  expect(rights()).toContain('everyone deny delete');
  expect(slotOf(readFileSync(join(work, 'page.html'), 'utf8')).snapshot.withoutChanges).toBe(true);
  // The rule would keep the folder from being taken away at the end.
  execFileSync('/bin/chmod', ['-N', join(work, 'page.html')]);
});

test.skipIf(process.platform === 'win32')('--no-changes says nothing of changes and reviews that are links: what is left out is passed over whole', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  for (const name of ['changes', 'reviews']) {
    renameSync(join(model, name), join(work, name));
    symlinkSync(join(work, name), join(model, name));
  }
  // With the changes, the page says what the command says: each link was passed over.
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'with.html')).code).toBe(0);
  const all = readFileSync(join(work, 'with.html'), 'utf8');
  expect(slotOf(all).skipped.map((problem) => problem.file)).toEqual(['changes', 'reviews']);
  expect(readingOf(all)).toEqual(await readFolder(model));
  // Without them, no line of the page names either.
  const said = await runIn(work, 'export', '--workdir=rides', '-o', 'without.html', '--no-changes');
  expect(said.code).toBe(0);
  const page = readFileSync(join(work, 'without.html'), 'utf8');
  expect(slotOf(page).skipped).toEqual([]);
  expect(readingOf(page).problems.filter((problem) => /changes|reviews/.test(`${problem.file} ${problem.message}`))).toEqual([]);
  const infos = readingOf(page).problems.filter((problem) => problem.severity === 'info').length;
  expect(said.out[0]).toBe(`seefore: 96 records read. No problem. ${infos} for information. Changes and reviews are left out.`);
});

test.skipIf(!MODES)('export opens only the files the page holds: one that is kept out cannot stop it', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  const locked = [join(model, 'changes/change-late-cancel-fee.yaml'), join(model, 'docker-compose.yml'), join(model, 'reviews')];
  writeFileSync(join(model, 'docker-compose.yml'), 'services: {}\n');
  try {
    // A YAML file that is no part of the model is listed and never opened.
    chmodSync(locked[1] as string, 0o000);
    expect((await runIn(work, 'export', '--workdir=rides', '-o', 'one.html')).code).toBe(0);
    expect(slotOf(readFileSync(join(work, 'one.html'), 'utf8')).files.find((file) => file.path === 'docker-compose.yml')).toEqual({ path: 'docker-compose.yml', text: '' });
    // A change that cannot be read stops an export that takes the changes, and not one that leaves them out.
    chmodSync(locked[0] as string, 0o000);
    const stopped = await runIn(work, 'export', '--workdir=rides', '-o', 'two.html');
    expect(stopped.code).toBe(1);
    expect(stopped.err[0]).toMatch(/^seefore: cannot read .*change-late-cancel-fee\.yaml: /);
    expect(existsSync(join(work, 'two.html'))).toBe(false);
    // Nor does a folder of reviews that cannot even be listed.
    chmodSync(locked[2] as string, 0o000);
    const without = await runIn(work, 'export', '--workdir=rides', '-o', 'two.html', '--no-changes');
    expect(without).toEqual({ code: 0, out: [expect.stringMatching(/^seefore: 96 records read\. .* Changes and reviews are left out\.$/), expect.stringMatching(/^seefore: wrote two\.html, /)], err: [] });
  } finally {
    chmodSync(locked[2] as string, 0o755);
    for (const file of locked.slice(0, 2)) chmodSync(file, 0o644);
  }
});

test('export gives 1 and writes nothing where there is no model to read or no place to write', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work } = withExample();
  mkdirSync(join(work, 'empty'));
  mkdirSync(join(work, 'old'));
  writeFileSync(join(work, 'old/seefore.yaml'), 'format: 2\nname: Shop\n');
  mkdirSync(join(work, 'torn'));
  writeFileSync(join(work, 'torn/seefore.yaml'), 'format: 3\nname: [\n');
  expect(await runIn(work, 'export', '--workdir=nowhere', '-o', 'a.html')).toEqual({ code: 1, out: [], err: [`seefore: cannot read the folder "${join(work, 'nowhere')}"`] });
  expect(await runIn(work, 'export', '--workdir=empty', '-o', 'a.html')).toEqual({ code: 1, out: [], err: [`seefore: "${join(work, 'empty')}" is not a model: it has no seefore.yaml`] });
  const old = await runIn(work, 'export', '--workdir=old', '-o', 'a.html');
  expect(old.code).toBe(1);
  expect(old.err[0]).toMatch(/^seefore: This model uses format 2\. .* No record is read, so nothing is exported$/);
  expect(await runIn(work, 'export', '--workdir=torn', '-o', 'a.html')).toEqual({ code: 1, out: [], err: ['seefore: `seefore.yaml` does not read as format 3, so no record is read, and nothing is exported: mend it first'] });
  // No folder to write into: nothing is made on the way.
  const lost = await runIn(work, 'export', '--workdir=rides', '-o', 'not/there/a.html');
  expect(lost.code).toBe(1);
  expect(lost.out).toEqual([]);
  expect(lost.err[0]).toMatch(/^seefore: cannot write "not\/there\/a\.html": /);
  // A folder that bears the name is not replaced, even with --force, and stays as it was.
  mkdirSync(join(work, 'held.html'));
  writeFileSync(join(work, 'held.html/kept.txt'), 'kept');
  const held = await runIn(work, 'export', '--workdir=rides', '-o', 'held.html', '--force');
  expect(held.code).toBe(1);
  expect(held.err[0]).toMatch(/^seefore: cannot write "held\.html": /);
  expect(readFileSync(join(work, 'held.html/kept.txt'), 'utf8')).toBe('kept');
  // And no file that was written on the way is left behind.
  expect(readdirSync(work, { recursive: true }).filter((name) => String(name).includes('.seefore-'))).toEqual([]);
  expect(readdirSync(work).sort()).toEqual(['empty', 'held.html', 'old', 'rides', 'torn']);
});

test('of two exports started at once to one new name, one writes the file and the other refuses', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work } = withExample();
  const both = await Promise.all([runIn(work, 'export', '--workdir=rides', '-o', 'same.html'), runIn(work, 'export', '--workdir=rides', '-o', 'same.html', '--no-changes')]);
  expect(both.map((each) => each.code).sort()).toEqual([0, 1]);
  const refused = both.find((each) => each.code === 1);
  expect(refused).toEqual({ code: 1, out: [], err: ['seefore: "same.html" is there already; give --force to replace it'] });
  // The file is whole, and is the one the export that gave 0 wrote.
  const kept = slotOf(readFileSync(join(work, 'same.html'), 'utf8'));
  expect(kept.snapshot.withoutChanges === true).toBe(both[1].code === 0);
  expect(readdirSync(work).sort()).toEqual(['rides', 'same.html']);
});

test('the page reads the example as the command does, with its problems and its open change where a fault is put in', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'sound.html')).code).toBe(0);
  const sound = readingOf(readFileSync(join(work, 'sound.html'), 'utf8'));
  expect(sound).toEqual(await readFolder(model));
  expect(sound.laid?.map((side) => side.change)).toEqual(['change-late-cancel-fee']);
  // The fault the readme shows: a rule breaks, and the open change would write over the edit.
  for (const file of withFault(await readTexts(model))) writeFileSync(join(model, file.path), file.text);
  const said = await runIn(work, 'export', '--workdir=rides', '-o', 'faulty.html');
  expect(said.code).toBe(0);
  const faulty = readingOf(readFileSync(join(work, 'faulty.html'), 'utf8'));
  expect(faulty).toEqual(await readFolder(model));
  const infos = faulty.problems.filter((problem) => problem.severity === 'info').length;
  expect(said.out[0]).toBe(`seefore: 98 records read. 1 error, 5 warnings. ${infos} for information.`);
});

test('--no-changes leaves the changes and their reviews out of the file, and the command says of the model what the page will', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  for (const file of withFault(await readTexts(model))) writeFileSync(join(model, file.path), file.text);
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'with.html')).code).toBe(0);
  const said = await runIn(work, 'export', '--workdir=rides', '-o', 'without.html', '--no-changes');
  expect(said.code).toBe(0);
  const all = readFileSync(join(work, 'with.html'), 'utf8');
  const page = readFileSync(join(work, 'without.html'), 'utf8');
  for (const phrase of ['change-late-cancel-fee', 'review-late-cancel-fee', 'cancelled-with-fee']) {
    expect(all, phrase).toContain(phrase);
    expect(page, phrase).not.toContain(phrase);
  }
  const { files, snapshot } = slotOf(page);
  expect(files.filter((file) => file.path.startsWith('changes/') || file.path.startsWith('reviews/'))).toEqual([]);
  expect(snapshot.withoutChanges).toBe(true);
  expect(slotOf(all).snapshot.withoutChanges).toBeUndefined();
  // What the command prints is counted on the files the page holds: without the change, its warnings are gone.
  const reading = readingOf(page);
  const count = (severity: string): number => reading.problems.filter((problem) => problem.severity === severity).length;
  expect(reading.records.filter((record) => record.kind === 'changes' || record.kind === 'reviews')).toEqual([]);
  expect(reading.laid ?? []).toEqual([]);
  expect(said.out[0]).toBe(`seefore: ${reading.records.length} records read. ${count('error')} error, ${count('warning')} warning. ${count('info')} for information. Changes and reviews are left out.`);
  expect([reading.records.length, count('error'), count('warning')]).toEqual([96, 1, 1]);
});

test('a file holds no words of a comment and no text of a YAML file that is no part of the model, and the command names a file that is no record', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  const marker = readFileSync(join(model, 'seefore.yaml'), 'utf8');
  writeFileSync(join(model, 'seefore.yaml'), marker.replace(/^name: .*$/m, () => 'name: "Łódź </script><!-- $& rides"'));
  const rider = join(model, 'people', readdirSync(join(model, 'people'))[0] as string);
  // A comment after a value: the check quotes such a comment in what it says of it.
  writeFileSync(rider, `${readFileSync(rider, 'utf8').trimEnd()} # comment-phrase-7Q\n`);
  mkdirSync(join(model, 'deploy'));
  writeFileSync(join(model, 'deploy/values.yaml'), 'password: stray-phrase-4K\n');
  writeFileSync(join(model, 'docker-compose.yml'), 'services: stray-phrase-4K\n');
  writeFileSync(join(model, 'apps/credentials.yaml'), 'password: credential-phrase-9Z\n');
  const said = await runIn(work, 'export', '--workdir=rides', '-o', 'page.html');
  expect(said.code).toBe(0);
  // Two files lie where a record does and give none: the one with the comment, and the one that never was a record.
  expect(said.err).toEqual([`seefore: the page holds the whole text of \`apps/credentials.yaml\` and \`people/${basename(rider)}\`, though they do not read as records: a page shares every file in the folders of the model`]);
  const page = readFileSync(join(work, 'page.html'), 'utf8');
  expect(page).not.toContain('comment-phrase-7Q');
  expect(page).not.toContain('stray-phrase-4K');
  // What lies in a folder of the model is shared whole, as the command warned.
  expect(page).toContain('credential-phrase-9Z');
  const { files } = slotOf(page);
  expect(files.filter((file) => file.text === '').map((file) => file.path)).toEqual(['deploy/values.yaml', 'docker-compose.yml']);
  expect(files.find((file) => file.path === 'seefore.yaml')?.text).toBe(readFileSync(join(model, 'seefore.yaml'), 'utf8'));
  // The name of the model went through the page as text, markup and all.
  expect(readingOf(page).name).toBe('Łódź </script><!-- $& rides');
  expect(page.split('</script>').length).toBe(readFileSync(TEMPLATE, 'utf8').split('</script>').length);
  // The page says of the model what the command says of the folder: each problem at its place, and the same words but where a comment is quoted.
  const page_ = readingOf(page);
  const command = await readFolder(model);
  expect(page_.records).toEqual(command.records);
  expect(page_.problems.map(({ message, ...rest }) => ({ ...rest, message: message.replace('# comment-phrase-7Q', '#') }))).toEqual(command.problems.map(({ message, ...rest }) => ({ ...rest, message: message.replace('# comment-phrase-7Q', '#') })));
  expect(command.problems.filter((problem) => problem.message.includes('comment-phrase-7Q')).length).toBe(1);
  expect(command.problems.filter((problem) => problem.rule === 'unknown-folder').map((problem) => problem.file)).toEqual(['deploy/values.yaml', 'docker-compose.yml']);
});

test('the command names every file the page holds whole that is no record, however many', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  const names = ['apps/credentials.yaml', 'apps/keys.yaml', 'data/dump.yaml', 'flows/notes.yaml', 'stores/secrets.yaml'];
  for (const name of names) writeFileSync(join(model, name), 'password: hunter2\n');
  const said = await runIn(work, 'export', '--workdir=rides', '-o', 'page.html');
  expect(said.code).toBe(0);
  expect(said.err).toEqual(['seefore: the page holds the whole text of `apps/credentials.yaml`, `apps/keys.yaml`, `data/dump.yaml`, `flows/notes.yaml` and `stores/secrets.yaml`, though they do not read as records: a page shares every file in the folders of the model']);
  // One alone is said as one.
  for (const name of names.slice(1)) rmSync(join(model, name));
  expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html', '--force')).err).toEqual(['seefore: the page holds the whole text of `apps/credentials.yaml`, though it does not read as a record: a page shares every file in the folders of the model']);
});

test('the paths Git names in its status are read with both ends of a rename', () => {
  expect(statusPaths(' M rides/apps/app-web.yaml\0?? rides/page.html\0R  rides/apps/app-new.yaml\0rides/apps/app-old.yaml\0 D rides/rules/rule-a.yaml\0')).toEqual([
    'rides/apps/app-web.yaml',
    'rides/page.html',
    'rides/apps/app-new.yaml',
    'rides/apps/app-old.yaml',
    'rides/rules/rule-a.yaml',
  ]);
  expect(statusPaths('')).toEqual([]);
});

test('the file says when and from what it was made: the commit, and local edits only of what the export takes', async () => {
  expect(existsSync(TEMPLATE), BUILT).toBe(true);
  const { work, model } = withExample();
  const snapshot = async (...more: string[]) => {
    const said = await runIn(work, 'export', '--workdir=rides', '-o', 'out.html', '--force', ...more);
    expect(said.code).toBe(0);
    return slotOf(readFileSync(join(work, 'out.html'), 'utf8')).snapshot;
  };
  // Outside a repository there is no commit to name.
  const outside = await snapshot();
  expect(outside).toEqual({ at: outside.at, version: JSON.parse(readFileSync(root('package.json'), 'utf8')).version });
  expect(outside.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  expect(Math.abs(Date.now() - Date.parse(outside.at))).toBeLessThan(60_000);
  // In one with no commit yet, neither.
  git(work, 'init', '-q');
  expect((await snapshot()).commit).toBeUndefined();
  git(work, 'add', 'rides');
  git(work, 'commit', '-q', '-m', 'The model');
  const commit = git(work, 'rev-parse', '--short', 'HEAD').trim();
  expect(await snapshot()).toEqual({ ...outside, at: expect.any(String), commit });
  // What the export does not take leaves the model as the commit has it: an earlier export in the model's folder, and a YAML file that is no part of it.
  expect((await runIn(model, 'export', '-o', 'earlier.html')).code).toBe(0);
  writeFileSync(join(model, 'docker-compose.yml'), 'services: {}\n');
  expect((await snapshot()).edited).toBeUndefined();
  // A record changed, a record gone and a record new are each a local edit.
  const record = join(model, 'people', readdirSync(join(model, 'people'))[0] as string);
  const text = readFileSync(record, 'utf8');
  writeFileSync(record, `${text}description: Edited.\n`);
  expect(await snapshot()).toEqual({ ...outside, at: expect.any(String), commit, edited: true });
  rmSync(record);
  expect((await snapshot()).edited).toBe(true);
  writeFileSync(record, text);
  expect((await snapshot()).edited).toBeUndefined();
  writeFileSync(join(model, 'people/person-new.yaml'), 'name: New\n');
  expect((await snapshot()).edited).toBe(true);
  rmSync(join(model, 'people/person-new.yaml'));
  // A change edited is an edit of the model with its changes, and none of the model without them.
  const change = join(model, 'changes/change-late-cancel-fee.yaml');
  writeFileSync(change, `${readFileSync(change, 'utf8')}\n`);
  expect((await snapshot()).edited).toBe(true);
  expect(await snapshot('--no-changes')).toEqual({ ...outside, at: expect.any(String), commit, withoutChanges: true });
  git(work, 'checkout', '-q', '--', 'rides');
  // A record that Git is told to pass over is in the page all the same, and is no part of the commit: a local edit, though the status is clean.
  writeFileSync(join(work, '.gitignore'), 'rides/people/person-ignored.yaml\n*.html\n');
  git(work, 'add', '.gitignore');
  git(work, 'commit', '-q', '-m', 'Pass over a record');
  expect((await snapshot()).edited).toBeUndefined();
  writeFileSync(join(model, 'people/person-ignored.yaml'), 'name: Passed over\n');
  expect(git(work, 'status', '--porcelain', '--', 'rides/people')).toBe('');
  expect((await snapshot()).edited).toBe(true);
  rmSync(join(model, 'people/person-ignored.yaml'));
  // One added to the index and not yet in a commit is an edit too.
  writeFileSync(join(model, 'people/person-staged.yaml'), 'name: Staged\n');
  git(work, 'add', 'rides/people/person-staged.yaml');
  expect((await snapshot()).edited).toBe(true);
  git(work, 'rm', '-q', '-f', '--cached', 'rides/people/person-staged.yaml');
  rmSync(join(model, 'people/person-staged.yaml'));
  expect((await snapshot()).edited).toBeUndefined();
  // A record of the commit that is not in the folder, as a sparse checkout leaves it out: the status is clean, and the page is not the commit's model.
  git(work, 'update-index', '--skip-worktree', `rides/people/${basename(record)}`);
  rmSync(record);
  expect(git(work, 'status', '--porcelain', '--', 'rides/people')).toBe('');
  expect((await snapshot()).edited).toBe(true);
  // Unless what is left out is a change, and the export leaves the changes out.
  writeFileSync(record, text);
  git(work, 'update-index', '--no-skip-worktree', `rides/people/${basename(record)}`);
  git(work, 'update-index', '--skip-worktree', 'rides/changes/change-late-cancel-fee.yaml');
  rmSync(change);
  expect((await snapshot()).edited).toBe(true);
  expect((await snapshot('--no-changes')).edited).toBeUndefined();
});

/** Whether the page shows a diagram that is drawn: its boxes and its lines are there, and it is neither still laid out nor failed. */
const DRAWN = `(() => {
  const main = document.querySelector('#main-content');
  return !!main && main.querySelectorAll('.react-flow__node').length > 0 && main.querySelectorAll('.react-flow__edge-path').length > 0 && main.querySelector('.canvas-empty') === null;
})()`;
/** Whether the page area shows a page: some text that is not the line of reading, no missing page or record, and its diagram drawn where it has one. */
const SHOWS = `(() => {
  const main = document.querySelector('#main-content');
  const text = main?.innerText.trim() ?? '';
  const missing = [...(main?.querySelectorAll('.empty-state h2') ?? [])].some((title) => title.textContent.startsWith('No such'));
  return text !== '' && text !== 'Reading…' && !missing && (main?.querySelector('.canvas-frame') === null || ${DRAWN});
})()`;
/** The boxes of the diagram, by their ids. */
const BOXES = `[...document.querySelectorAll('#main-content .react-flow__node')].map((node) => node.dataset.id).sort().join(' ')`;
/** What the page was kept from by its policy, and what it fetched beside itself. */
const KEPT_FROM = `({ refused: window.refusedByPolicy, fetched: performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => !name.startsWith('data:') && !name.startsWith('blob:')) })`;

test.skipIf(SKIPPED)(
  SKIPPED ? 'the exported file, opened from disk with the network off (skipped: there is no Chrome)' : 'the exported file, opened from disk with the network off: every page shows, each diagram is drawn, a replay keeps its place, and the policy refuses nothing',
  async () => {
    expect(existsSync(TEMPLATE), BUILT).toBe(true);
    const { work, model } = withExample();
    const marker = readFileSync(join(model, 'seefore.yaml'), 'utf8');
    writeFileSync(join(model, 'seefore.yaml'), marker.replace(/^name: .*$/m, () => 'name: "Łódź </script><b>$&</b>"'));
    expect((await runIn(work, 'export', '--workdir=rides', '-o', 'page.html')).code).toBe(0);
    // The file alone, in a folder with nothing beside it.
    const alone = folder();
    cpSync(join(work, 'page.html'), join(alone, 'page.html'));
    const address = pathToFileURL(join(alone, 'page.html')).href;
    await withChrome(async (page) => {
      await page.send('Network.enable');
      await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.refusedByPolicy = []; document.addEventListener('securitypolicyviolation', (event) => window.refusedByPolicy.push(event.violatedDirective + ' ' + event.blockedURI));` });
      /** Opens an address of the file as a load of its own, as a double click, a reload or a shared link is. */
      const load = async (to: string): Promise<void> => {
        await page.open('about:blank');
        await page.open(`${address}${to}`);
      };
      await load('');
      await page.until(DRAWN);
      // The model's name is text in the page, markup and all, and nothing in it ran or broke the page.
      expect(await page.value('document.querySelector(".brand-project").textContent')).toBe('Łódź </script><b>$&</b>');
      expect(await page.value('document.querySelector(".brand-project b")')).toBeNull();
      // The two fonts are those of the page, and the foot of the navigation says it is a copy.
      await page.until(`document.fonts.status === 'loaded'`);
      expect(await page.value(`[...new Set([...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', '')))].sort()`)).toEqual(['IBM Plex Mono', 'Inter']);
      const note = await page.value<string[]>(`[...document.querySelectorAll('.side-note p')].map((line) => line.textContent)`);
      expect(note[0]).toBe('Snapshot');
      expect(note[1]).toMatch(/^\d{1,2} \w{3} \d{4}, \d\d:\d\d UTC$/);
      expect(note[2]).toBe(`seefore ${JSON.parse(readFileSync(root('package.json'), 'utf8')).version}`);
      // A change of scope is laid out anew by the same worker.
      const systems = await page.value<string>(BOXES);
      await page.value(`[...document.querySelectorAll('a')].find((link) => link.textContent === 'Containers').click()`);
      await page.until(`location.href.includes('depth=containers') && ${DRAWN} && ${BOXES} !== ${JSON.stringify(systems)}`);
      expect(await page.value(KEPT_FROM)).toEqual({ refused: [], fetched: [] });
      expect(page.errors()).toEqual([]);

      const entries = await page.value<{ title: string; to: string }[]>(`[...document.querySelectorAll('.sidebar-navigation a')].map((link) => ({ title: link.textContent, to: link.getAttribute('href') }))`);
      expect(entries.map((entry) => entry.title)).toEqual(['Architecture', 'Context', 'Features', 'Models', 'Rules', 'Changes', 'Problems']);
      for (const { title, to } of entries) {
        await load(to);
        await page.until(SHOWS).catch(() => undefined);
        expect(await page.value<boolean>(SHOWS), `${title} shows its page`).toBe(true);
        expect(await page.value(KEPT_FROM), title).toEqual({ refused: [], fetched: [] });
        expect(page.errors(), `${title} writes no error`).toEqual([]);
      }

      // A scenario by its address: its diagram is drawn, and the replay stands where the address says.
      const scenario = `${address}#/scenarios/scenario-finish-and-pay?case=1&at=0`;
      await load('#/scenarios/scenario-finish-and-pay?case=1&at=0');
      await page.until(`document.querySelector('.sidebar-title')?.textContent === 'Finish the ride and pay' && ${DRAWN}`);
      await page.value(`document.querySelector('[aria-label="Scenario view"] a:last-child').click()`);
      const overview = `${scenario}&view=overview`;
      await page.until(`location.href === ${JSON.stringify(overview)} && document.querySelectorAll('.journey-step').length === 5`);
      // Back and Forward go between the two, and a reload stays.
      await page.value('history.back()');
      await page.until(`location.href === ${JSON.stringify(scenario)} && ${DRAWN}`);
      await page.value('history.forward()');
      await page.until(`location.href === ${JSON.stringify(overview)} && document.querySelectorAll('.journey-step').length === 5`);
      await load(`#/scenarios/scenario-finish-and-pay?case=1&at=0&view=overview`);
      await page.until(`document.querySelectorAll('.journey-step').length === 5`);
      expect(await page.value('location.href')).toBe(overview);
      // A replay written after a second `#`, as a long one is, is read from there.
      await load('#/scenarios/scenario-finish-and-pay#case=1&at=0');
      await page.until(`location.href === ${JSON.stringify(scenario)} && ${DRAWN}`);
      expect(await page.value('document.querySelector(".sidebar-title").textContent')).toBe('Finish the ride and pay');
      expect(await page.value(KEPT_FROM)).toEqual({ refused: [], fetched: [] });
      expect(page.errors()).toEqual([]);
    });
  },
  120_000,
);
