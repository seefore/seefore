import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { listFiles, readFolder } from '../src/server/files.ts';

test('the files of a small folder are listed, relative and in order', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-'));
  const files = ['shop.yaml', 'b/c/deep.yml', 'a.yaml', 'notes.md', '.git/x.yaml', 'node_modules/y/z.yaml'];
  for (const file of files) {
    await mkdir(join(folder, file, '..'), { recursive: true });
    await writeFile(join(folder, file), 'id: x\n');
  }
  expect(await listFiles(folder)).toEqual(['a.yaml', 'b/c/deep.yml', 'shop.yaml']);
});

test('record-skipped gives one notice for each link and missing extension without traversing it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'seefore-'));
  const folder = join(root, 'model');
  await mkdir(join(folder, 'apps'), { recursive: true });
  await writeFile(join(folder, 'seefore.yaml'), 'format: 3\nname: Shop\n');
  await writeFile(join(root, 'system-test.yaml'), 'name: [');
  await symlink(root, join(folder, 'systems'));
  await symlink(join(root, 'system-test.yaml'), join(folder, 'apps/app-test.yaml'));
  await symlink(join(root, 'gone'), join(folder, 'apps/app-gone.yaml'));
  for (const file of ['app-missing', 'README', '.seefore-write.lock', '.seefore-x.tmp'])
    await writeFile(join(folder, 'apps', file), 'name: [');
  expect(await listFiles(folder)).toEqual(['seefore.yaml']);
  const model = await readFolder(folder);
  expect(model.problems.map(p => [p.severity, p.rule, p.file])).toEqual(['apps/app-gone.yaml', 'apps/app-missing', 'apps/app-test.yaml', 'systems'].map(file => ['info', 'record-skipped', file]));
  expect(model.problems[1]?.fix).toContain('apps/app-missing.yaml');
  await writeFile(join(folder, 'apps/app-extra.yml'), 'name: Example');
  expect((await readFolder(folder)).problems.find(p => p.rule === 'unknown-folder')?.fix).toContain('apps/app-extra.yaml');
});
