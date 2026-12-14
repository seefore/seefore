// seefore names its own licence, and lists what it ships of others with their licences. The list,
// THIRD_PARTY_NOTICES.md, is written by `npm run notices`; this test holds it to the packages as
// they are now, so that a new or a raised package cannot be shipped unlisted, and holds each
// licence to those that were looked at, so that one under another licence fails here first.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { NOTICES, notices, shipped } from '../scripts/notices.ts';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');

test('THIRD_PARTY_NOTICES.md is what the packages write now', () => {
  expect(readFileSync(NOTICES, 'utf8'), 'run "npm run notices"').toBe(notices());
});

/** The licences that were looked at and ask for no more than their text going along. */
const PLAIN = new Set(['MIT', 'ISC', 'BSD-3-Clause', 'OFL-1.1']);

test('every package that is shipped is under a licence that was looked at: a plain one, or the layout engine under its own', () => {
  const all = shipped();
  expect(all.length).toBeGreaterThan(10);
  for (const each of all) expect(PLAIN.has(each.licence) || (each.name === 'elkjs' && each.licence === 'EPL-2.0 OR GPL-3.0-or-later'), `${each.name} is under ${each.licence}`).toBe(true);
  for (const font of all.filter((each) => each.name.startsWith('@fontsource/'))) expect(font.text, font.name).toContain('SIL OPEN FONT LICENSE');
});

test('the layout engine keeps both API copyrights and points to the sources of the shipped release', () => {
  const { version } = JSON.parse(read('node_modules/elkjs/package.json')) as { version: string };
  const section = notices().split('## The fonts')[0];
  expect(section).toContain('Copyright (c) 2017 Kiel University and others.');
  expect(section).toContain('Copyright (c) 2021 Kiel University and others.');
  expect(section).toContain(`seefore distributes \`elkjs\` ${version} under the Eclipse Public License 2.0`);
  // Check the elkjs release notes on upgrade. The worker can use a different ELK patch release.
  expect(section).toContain('https://github.com/kieler/elkjs/tree/0.12.1)');
  expect(section).toContain('https://github.com/eclipse/elk/tree/v0.12.1)');
});

test('seefore names its own licence in its file, its package, its plugin and its readme', () => {
  expect(read('LICENSE')).toContain('Apache License');
  expect(read('LICENSE')).toContain('Version 2.0, January 2004');
  expect((JSON.parse(read('package.json')) as { license?: string }).license).toBe('Apache-2.0');
  expect((JSON.parse(read('plugin/.claude-plugin/plugin.json')) as { license?: string }).license).toBe('Apache-2.0');
  expect(read('README.md')).toContain('Apache License, version 2.0');
  expect(read('README.md')).toContain('THIRD_PARTY_NOTICES.md');
});
