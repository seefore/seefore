// What `seefore export` needs beside the reading of a model: the built page it writes the model
// into, what Git says of the model's folder, and the writing of the one file.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, lstat, open, readFile, rm } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMPTY_SLOT, filledSlot, isRead, isTaken } from '../model/exported.ts';
import type { Exported, Snapshot } from '../model/exported.ts';

/** The built page with an empty slot for a model, found from this file, so that the command works from any folder. */
export const TEMPLATE = fileURLToPath(new URL('../../dist/export/template.html', import.meta.url));

/** The page with the model in its slot. It throws where the page has no one slot: a build that an export cannot use. */
export function fillTemplate(template: string, exported: Exported): string {
  const parts = template.split(EMPTY_SLOT);
  if (parts.length !== 2) throw new Error(`the export page has ${parts.length - 1} places for a model, not one; build it again with "npm run build:export"`);
  // Joined, not replaced: a model's text may hold `$&`, which a replacement would read as a pattern.
  return `${parts[0]}${filledSlot(exported)}${parts[1]}`;
}

/** What Git writes for a command run in a folder; none where Git is not there, the folder is in no repository, or the command fails. */
function git(folder: string, args: readonly string[]): Promise<string | undefined> {
  return new Promise((done) => {
    // Git is only asked: it takes no lock and refreshes nothing, so an export leaves the repository as it was.
    execFile('git', ['-C', folder, ...args], { env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, timeout: 10_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (error, stdout) => done(error ? undefined : stdout));
  });
}

/** The paths `git status --porcelain -z` names, each from the top of the repository: both the new and the old path of a rename. */
export function statusPaths(status: string): string[] {
  const paths: string[] = [];
  const entries = status.split('\0');
  for (let at = 0; at < entries.length; at++) {
    const entry = entries[at] as string;
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    // A rename or a copy names where it came from in the entry after it, which bears no state.
    if (entry[0] === 'R' || entry[0] === 'C') paths.push(entries[++at] ?? '');
  }
  return paths.filter((path) => path !== '');
}

/**
 * When and from what an export is made. Where the model's folder lies in a Git repository with a
 * commit, it names the commit, and says whether a file the export takes differs from it: a file
 * the reader reads, changed or gone as Git's status says; one of `paths`, the files the export
 * holds, that Git does not track; or a tracked file that the export would take and does not hold.
 * The last two are asked of the list of tracked files, since the status passes over a file that
 * is ignored, and over one that a sparse checkout leaves out. What an export does not take does not count, so an
 * earlier export beside the model, a file that is no record, and a change where changes are left
 * out leave the model as the commit has it.
 */
export async function snapshotOf(folder: string, version: string, withoutChanges: boolean, paths: readonly string[], now = new Date()): Promise<Snapshot> {
  const snapshot: Snapshot = { at: `${now.toISOString().slice(0, 19)}Z`, version, ...(withoutChanges ? { withoutChanges: true } : {}) };
  const commit = (await git(folder, ['rev-parse', '--short', 'HEAD']))?.trim();
  const prefix = (await git(folder, ['rev-parse', '--show-prefix']))?.replace(/\r?\n$/, '');
  const status = await git(folder, ['status', '--porcelain=v1', '-z', '--untracked-files=no', '--', '.']);
  // The tracked files of the folder, each by its path from it.
  const tracked = await git(folder, ['ls-files', '-z', '--', '.']);
  if (!commit || prefix === undefined || status === undefined || tracked === undefined) return snapshot;
  const known = new Set(tracked.split('\0'));
  const changed = statusPaths(status).some((path) => {
    if (!path.startsWith(prefix)) return false;
    const inModel = path.slice(prefix.length);
    return isRead(inModel) && isTaken(inModel, withoutChanges);
  });
  // Held against the tracked files both ways: a file in the page that Git does not track, and a tracked file
  // that is not in the page, as one that a sparse checkout leaves out, which the status does not name.
  const held = new Set(paths);
  const edited = changed || paths.some((path) => isRead(path) && !known.has(path)) || [...known].some((path) => isRead(path) && isTaken(path, withoutChanges) && !held.has(path));
  return { ...snapshot, commit, ...(edited ? { edited: true } : {}) };
}

/** What a disk answers where it cannot link one name to another file. */
const NO_LINKS = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EMLINK', 'EXDEV']);

/** Writes the whole of a text into an open file from its start, and cuts the file off after it. */
async function writeWhole(file: FileHandle, data: Buffer): Promise<void> {
  for (let at = 0; at < data.length; ) at += (await file.write(data, at, data.length - at, at)).bytesWritten;
  await file.truncate(data.length);
}

/**
 * Writes the page into a file that is there, in place of what it held. The file stays the same
 * file, so whatever says who may read it stays with it: its mode, its owner, and a list of
 * permissions kept beside those, which a new file under the old name would not have. A link is
 * refused, since the page would land in the file it leads to, and so is anything that is no file.
 *
 * What the file held is copied beside it first, as the file was, and written back where the
 * writing fails: so a write that fails for want of room fails before the file is touched. Where
 * the writing back fails too, the copy is left and the error says where it is. A command that is
 * stopped halfway leaves the copy as well.
 */
async function replaceInPlace(target: string, page: string): Promise<void> {
  const there = await lstat(target);
  if (there.isSymbolicLink()) throw new Error('it is a link, and seefore writes no file through one');
  if (!there.isFile()) throw new Error('it is no file');
  // The link is refused once more as the file is opened: one put there since the look is not followed.
  const file = await open(target, constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0));
  const copy = join(dirname(target), `.seefore-${randomUUID()}.bak`);
  let left = false;
  try {
    if (!(await file.stat()).isFile()) throw new Error('it is no file');
    await copyFile(target, copy, constants.COPYFILE_EXCL);
    try {
      await writeWhole(file, Buffer.from(page));
    } catch (failed) {
      try {
        await writeWhole(file, await readFile(copy));
      } catch {
        left = true;
        throw new Error(`${failed instanceof Error ? failed.message : String(failed)}; what the file held is kept in ${copy}`, { cause: failed });
      }
      throw failed;
    }
  } finally {
    await file.close();
    if (!left) await rm(copy, { force: true });
  }
}

/**
 * Writes the page to its file. A new file is written under another name beside the target first,
 * and that file is then linked to the target's name, which fails where the name is taken, as
 * `EEXIST`: so two exports at once cannot write over each other, a file that came after the
 * command looked is kept, and the file is there whole or not at all. On a disk with no links the
 * target is made as a new file, and taken away again where the writing fails. With `force`, a
 * file that is there is written into, as `replaceInPlace` says.
 */
export async function writePage(target: string, page: string, force: boolean): Promise<void> {
  const taken = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'EEXIST';
  if (force && (await lstat(target).then(() => true, () => false))) return replaceInPlace(target, page);
  const staged = join(dirname(target), `.seefore-${randomUUID()}.tmp`);
  try {
    const file = await open(staged, 'wx', 0o666);
    try {
      await file.writeFile(page);
    } finally {
      await file.close();
    }
    try {
      await link(staged, target);
    } catch (error) {
      if (!NO_LINKS.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      const made = await open(target, 'wx', 0o666);
      try {
        await made.writeFile(page);
      } catch (failed) {
        await rm(target, { force: true });
        throw failed;
      } finally {
        await made.close();
      }
    }
  } catch (error) {
    // The name was taken since the look: with `force` the file that came is written into as any other.
    if (!force || !taken(error)) throw error;
    await replaceInPlace(target, page);
  } finally {
    await rm(staged, { force: true });
  }
}
