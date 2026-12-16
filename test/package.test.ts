// The package of seefore as npm ships it, tried as a person meets it: dist/package, which
// `npm run package` makes (`npm run check` makes it before the tests), is packed, the pack is
// installed in an empty folder, and the command is run from there. In a clone the command runs
// its TypeScript directly, and Node refuses that under `node_modules`: so only this test says
// that what is published starts at all. Installing fetches the two packages the command loads,
// from npm's cache on this machine where they are there.
import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';

const root = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const PACKAGE = root('dist/package');
const OWN = JSON.parse(readFileSync(root('package.json'), 'utf8')) as { version: string; private?: boolean };

/** The folder the test works in, the empty folder the pack is installed in, and the package there. */
let work = '';
let folder = '';
let installed = '';
let server: ChildProcess | undefined;

/** What the installed command writes, run in the folder it is installed in. */
const seefore = (...args: string[]): string => execFileSync(process.execPath, [join(installed, 'bin/seefore.js'), ...args], { cwd: folder, encoding: 'utf8' });

/** Every file under a folder, as a path from it. */
const filesOf = (under: string, at = ''): string[] => readdirSync(join(under, at), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesOf(under, join(at, entry.name)) : [join(at, entry.name)]));

/** A port that is free now. */
const freePort = (): Promise<number> =>
  new Promise((done, failed) => {
    const probe = createServer();
    probe.on('error', failed);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });

beforeAll(() => {
  expect(existsSync(join(PACKAGE, 'package.json')), 'the package is made: run "npm run package" first').toBe(true);
  work = mkdtempSync(join(tmpdir(), 'seefore-package-'));
  const [packed] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', work], { cwd: PACKAGE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) as [{ filename: string }];
  folder = join(work, 'empty');
  mkdirSync(folder);
  execFileSync('npm', ['install', join(work, packed.filename), '--prefer-offline', '--no-audit', '--no-fund'], { cwd: folder, stdio: 'pipe' });
  installed = join(folder, 'node_modules/seefore');
  // The example is no part of the package: a person has a model of their own, and here it stands for one.
  cpSync(root('examples/city-rides'), join(folder, 'rides'), { recursive: true });
}, 180_000);

afterAll(() => {
  server?.kill();
  if (work !== '') rmSync(work, { recursive: true, force: true });
});

test('the package holds the command as JavaScript, the page, the page an export writes into, the recipes and the licences, and none of the sources', () => {
  const files = filesOf(installed).filter((file) => !file.startsWith('node_modules'));
  for (const needed of ['bin/seefore.js', 'lib/server/main.js', 'lib/model/check.js', 'dist/ui/index.html', 'dist/export/template.html', 'recipes/README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md', 'package.json']) expect(files, needed).toContain(needed);
  expect(files.filter((file) => file.endsWith('.ts') || file.endsWith('.tsx'))).toEqual([]);
  expect(files.filter((file) => /^(src|test|scripts|spec|examples|plugin)\//.test(file))).toEqual([]);
  expect(readFileSync(join(installed, 'bin/seefore.js'), 'utf8')).toContain("await import('../lib/server/main.js');");
});

test('the package says what the repository says of itself, is not private, and depends on the two packages the command loads', () => {
  const said = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as Record<string, unknown>;
  expect(said).toMatchObject({ name: 'seefore', version: OWN.version, license: 'Apache-2.0', type: 'module', bin: { seefore: 'bin/seefore.js' }, homepage: 'https://seefore.dev' });
  expect(said['private']).toBeUndefined();
  expect(Object.keys(said['dependencies'] as Record<string, string>).sort()).toEqual(['yaml', 'zod']);
  // The repository's own package stays private: the clone is never published by mistake.
  expect(OWN.private).toBe(true);
  // And nothing else was installed beside it.
  expect(readdirSync(join(folder, 'node_modules')).filter((name) => !name.startsWith('.'))).toEqual(['seefore', 'yaml', 'zod']);
});

test('the installed package names seefore as its author and links to the project', () => {
  const { author } = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as { author?: unknown };
  expect(author).toEqual({ name: 'seefore', url: 'https://github.com/seefore' });
});

test('installed, `seefore --version` says the version, `check` reads a model, and `guide` gives the recipes the package holds', () => {
  expect(seefore('--version').trim()).toBe(`seefore ${OWN.version}`);
  const checked = seefore('check', '--workdir=rides');
  expect(checked).toContain('records read. No problem.');
  expect(checked).toContain('4 rules: 4 hold.');
  expect(seefore('guide', 'recipes')).toContain('only-one-app-reaches-the-database');
  expect(seefore('guide', 'only-one-app-reaches-the-database').split('\n')[0]).toBe('# Only one app reaches the database');
  for (const name of ['work-done-and-the-answer-lost', 'one-boundary-in-two-apps']) {
    expect(seefore('guide', name)).toBe(readFileSync(root(`recipes/${name}.md`), 'utf8'));
  }
});

test('installed, `seefore export` writes the model as one file, with nothing to build', () => {
  const said = seefore('export', '--workdir=rides', '-o', 'rides.html');
  expect(said).toContain('records read. No problem.');
  expect(said).toMatch(/seefore: wrote rides\.html, [\d,]+ bytes/);
  const page = readFileSync(join(folder, 'rides.html'), 'utf8');
  // The page the package ships, with the example in its slot and nothing else changed.
  const slot = /<script type="application\/json" id="seefore-model">([\s\S]*?)<\/script>/;
  const held = JSON.parse(slot.exec(page)?.[1] ?? 'null') as { folder: string; files: { path: string }[]; snapshot: { version: string } };
  expect(held.folder).toBe('rides');
  expect(held.files.map((file) => file.path)).toContain('seefore.yaml');
  expect(held.snapshot.version).toBe(OWN.version);
  expect(page.replace(slot, '<script type="application/json" id="seefore-model"></script>')).toBe(readFileSync(join(installed, 'dist/export/template.html'), 'utf8'));
  // A second run keeps the file that is there.
  expect(() => execFileSync(process.execPath, [join(installed, 'bin/seefore.js'), 'export', '--workdir=rides', '-o', 'rides.html'], { cwd: folder, encoding: 'utf8', stdio: 'pipe' })).toThrow('"rides.html" is there already; give --force to replace it');
});

test('installed, the server serves the built page and the model', async () => {
  const port = await freePort();
  const child = spawn(process.execPath, [join(installed, 'bin/seefore.js'), '--server', `--port=${port}`, '--workdir=rides'], { cwd: folder });
  server = child;
  const address = await new Promise<string>((done, failed) => {
    let said = '';
    const late = setTimeout(() => failed(new Error(`The server did not say its address. It said: ${said}`)), 20_000);
    const heard = (part: Buffer): void => {
      said += String(part);
      const found = /http:\/\/127\.0\.0\.1:\d+/.exec(said);
      if (found === null) return;
      clearTimeout(late);
      done(found[0]);
    };
    child.stdout.on('data', heard);
    child.stderr.on('data', heard);
    child.on('error', failed);
    child.on('exit', (code) => failed(new Error(`The server ended with ${String(code)}. It said: ${said}`)));
  });
  expect(address).toBe(`http://127.0.0.1:${port}`);
  const page = await fetch(`${address}/`);
  expect(page.status).toBe(200);
  expect(page.headers.get('content-type')).toContain('text/html');
  expect(await page.text()).toContain('<div id="root">');
  const model = (await (await fetch(`${address}/api/model`)).json()) as { name?: string; records: unknown[] };
  expect(model.name).toBe('City rides');
  expect(model.records.length).toBeGreaterThan(90);
}, 30_000);
