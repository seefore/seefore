// `npm run notices`: writes THIRD_PARTY_NOTICES.md, the list of what seefore ships of others, each
// with its licence and the text of it, from the packages the lockfile says seefore needs when it
// runs. test/notices.test.ts holds the file to what this writes, and each licence to those that
// were looked at.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
/** Where the list is written. */
export const NOTICES = join(ROOT, 'THIRD_PARTY_NOTICES.md');

/** A package that is shipped: its name and version, its licence as its package says it, where its source is, and the text of its licence file, where it has one. */
export type Shipped = { name: string; version: string; licence: string; source: string; text?: string };

type Locked = { version?: string; dev?: boolean; optional?: boolean; devOptional?: boolean };
type Manifest = { license?: unknown; repository?: unknown };

/** The address of a package's source, from what its package says: the form with `git+` and `.git` is made plain, and a short form, with `github:` or without, is read as GitHub's. */
function sourceOf(repository: unknown): string {
  const url = typeof repository === 'string' ? repository : typeof repository === 'object' && repository !== null && typeof (repository as { url?: unknown }).url === 'string' ? (repository as { url: string }).url : '';
  if (url === '') return '';
  const short = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(url);
  if (short !== null) return `https://github.com/${short[1] as string}`;
  return url.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '');
}

/**
 * The packages seefore needs when it runs, by name: those of the lockfile that are not only for
 * building it. The built page holds most of them, the command the rest. A package of types alone
 * is left out: it holds no code.
 */
export function shipped(): Shipped[] {
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')) as { packages: Record<string, Locked> };
  return Object.entries(lock.packages)
    .filter(([path, locked]) => path !== '' && locked.dev !== true && locked.devOptional !== true && locked.optional !== true)
    .map(([path, locked]): Shipped => {
      const folder = join(ROOT, path);
      const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Manifest;
      const file = readdirSync(folder).find((name) => /^(licen[sc]e|copying)(\.|$)/i.test(name));
      const text = file !== undefined && existsSync(join(folder, file)) ? readFileSync(join(folder, file), 'utf8').trim() : undefined;
      return { name: path.replace(/^.*node_modules\//, ''), version: locked.version ?? '', licence: typeof manifest.license === 'string' ? manifest.license : 'not said', source: sourceOf(manifest.repository), ...(text !== undefined ? { text } : {}) };
    })
    .filter((each) => !each.name.startsWith('@types/'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** The page build strips the copyright headers from the two modules in elk-api.js. */
function elkNotices(elk: Shipped): string[] {
  const api = readFileSync(join(ROOT, 'node_modules/elkjs/lib/elk-api.js'), 'utf8');
  const copyrights = api.match(/Copyright \(c\) .+/g);
  if (!copyrights) throw new Error('No copyright notices found in elkjs/lib/elk-api.js.');
  // The elkjs release notes name the Eclipse ELK version used to build the worker.
  const engine = '0.12.1';
  return [
    `seefore distributes \`elkjs\` ${elk.version} under the Eclipse Public License 2.0 (EPL-2.0).`,
    `The source code for [elkjs ${elk.version}](${elk.source}/tree/${elk.version})`,
    `and [Eclipse ELK ${engine}](https://github.com/eclipse/elk/tree/v${engine})`,
    'is available under the same licence. The secondary licence terms appear below.',
    '',
    '~~~~text',
    ...copyrights,
    '~~~~',
  ];
}

/** The text of the list: what it is, the two things that are no plain permissive package, a table of all, and the text of each licence as its package holds it. */
export function notices(): string {
  const all = shipped();
  const of = (name: string) => all.find((each) => each.name === name);
  const elk = of('elkjs');
  const fonts = all.filter((each) => each.name.startsWith('@fontsource/'));
  const lines: string[] = [
    '# What seefore ships of others',
    '',
    'seefore itself is under the Apache License, version 2.0: see `LICENSE`. The built page and the',
    'command also hold the work of others. Each is listed here with its licence, as its own package',
    'says it, and with the text of that licence.',
    '',
    'This file is written by `npm run notices` from the packages seefore needs when it runs, and a',
    'test holds it to them. Do not edit it by hand.',
    '',
    '## The layout engine of the diagrams',
    '',
    ...(elk !== undefined ? elkNotices(elk) : ['None is shipped.']),
    '',
    '## The fonts',
    '',
    ...(fonts.length > 0
      ? [
          `${fonts.map((font) => `\`${font.name}\` ${font.version}`).join(' and ')} are shipped as files of the`,
          'built page, unchanged. Each is under the SIL Open Font License 1.1, whose text, with the',
          'copyright of the font, stands below.',
        ]
      : ['None is shipped.']),
    '',
    '## Every package',
    '',
    '| Package | Version | Licence | Source |',
    '| --- | --- | --- | --- |',
    ...all.map((each) => `| \`${each.name}\` | ${each.version} | ${each.licence} | ${each.source} |`),
    '',
    '## The text of each licence',
    '',
    ...all.flatMap((each) => [`### ${each.name} ${each.version}`, '', ...(each.text !== undefined ? ['~~~~text', each.text, '~~~~'] : [`Its package holds no licence file. It says: ${each.licence}.`]), '']),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(NOTICES, notices());
