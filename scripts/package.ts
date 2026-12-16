// `npm run package`: makes the package of seefore as npm ships it, in dist/package/. It builds the
// page and the page an export writes a model into, writes the command and the model as
// JavaScript, and puts beside them what the command reads when it runs: the two built pages, the
// recipes and its own version. `npm publish ./dist/package`
// publishes that folder; the repository's own package.json stays private, so that the clone,
// which runs its TypeScript directly, is never published by mistake.
//
// The package depends on the packages its own files load and on no other: the rest of what the
// repository needs is in the built page already, or builds it. test/package.test.ts packs this
// folder, installs it in an empty one and runs the command there.
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
/** Where the package is made. */
const PACKAGE = join(ROOT, 'dist/package');

/** What the package says of itself beside its name and version: taken from the repository's own package.json, key by key. */
const SAID = ['name', 'version', 'description', 'keywords', 'license', 'author', 'homepage', 'repository', 'bugs', 'type', 'bin', 'engines'] as const;
/** What is copied as it is: what the command reads, and what a package must hold of its licence and of others'. */
const COPIED = ['dist/ui', 'dist/export', 'recipes', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'README.md'] as const;

/**
 * The packages a file of JavaScript loads: every name that is neither a path nor a part of Node.
 * Only a statement that starts a line and holds names alone before `from` counts, so that a
 * sentence with "from" in it, inside a text of the code, is not read as one.
 */
function loaded(text: string): string[] {
  return [...text.matchAll(/^(?:import|export)\s+[\w\s{},*$]*?\s*from\s+['"]([^'"]+)['"]|^import\s+['"]([^'"]+)['"]/gm)]
    .map((found) => (found[1] ?? found[2]) as string)
    .filter((name) => !name.startsWith('.') && !name.startsWith('node:'))
    .map((name) => (name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : (name.split('/')[0] as string)));
}

/** Every file under a folder, as a path from it. */
function filesOf(folder: string, under = ''): string[] {
  return readdirSync(join(folder, under), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesOf(folder, join(under, entry.name)) : [join(under, entry.name)]));
}

const run = (command: string, args: readonly string[]): void => void execFileSync(command, args, { cwd: ROOT, stdio: 'inherit' });

rmSync(PACKAGE, { recursive: true, force: true });
mkdirSync(PACKAGE, { recursive: true });
run('npx', ['vite', 'build']);
run('npx', ['vite', 'build', '--config', 'vite.export.config.ts']);
run('npx', ['tsc', '-p', 'src/server/tsconfig.package.json']);
for (const path of COPIED) cpSync(join(ROOT, path), join(PACKAGE, path), { recursive: true });

// The command's first file is the clone's own, with the one line that says what it starts.
const START = ["await import('../src/server/main.ts');", "await import('../lib/server/main.js');"] as const;
const bin = readFileSync(join(ROOT, 'bin/seefore.js'), 'utf8');
if (!bin.includes(START[0])) throw new Error('bin/seefore.js no longer has the line that starts the command from its sources.');
mkdirSync(join(PACKAGE, 'bin'), { recursive: true });
writeFileSync(join(PACKAGE, 'bin/seefore.js'), bin.replace(START[0], START[1]));
chmodSync(join(PACKAGE, 'bin/seefore.js'), 0o755);

const own = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Record<string, unknown> & { dependencies: Record<string, string> };
const lib = filesOf(join(PACKAGE, 'lib'));
const needed = [...new Set(lib.flatMap((file) => loaded(readFileSync(join(PACKAGE, 'lib', file), 'utf8'))))].sort();
const unknown = needed.filter((name) => own.dependencies[name] === undefined);
if (unknown.length > 0) throw new Error(`The command loads ${unknown.join(', ')}, which package.json does not list under "dependencies".`);
const stray = lib.filter((file) => !file.endsWith('.js'));
if (stray.length > 0) throw new Error(`The compiled command holds what is no JavaScript: ${stray.join(', ')}.`);

const manifest = { ...Object.fromEntries(SAID.filter((key) => own[key] !== undefined).map((key) => [key, own[key]])), dependencies: Object.fromEntries(needed.map((name) => [name, own.dependencies[name]])) };
writeFileSync(join(PACKAGE, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nThe package ${String(own['name'])} ${String(own['version'])} is in dist/package: ${lib.length} files of the command, and it depends on ${needed.join(' and ')}.`);
