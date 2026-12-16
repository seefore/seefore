// What `seefore export` needs beside the reading of a model: the built page it writes the model
// into, what Git says of the model's folder, and the writing of the one file.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { link, lstat, open, rename, rm } from 'node:fs/promises';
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
 * the reader reads, changed or gone as Git's status says, or one of `paths`, the files the export
 * holds, that Git does not track. That last is asked of the list of tracked files, since the
 * status passes over a file that is ignored. What an export does not take does not count, so an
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
  const edited = changed || paths.some((path) => isRead(path) && !known.has(path));
  return { ...snapshot, commit, ...(edited ? { edited: true } : {}) };
}

/** What a disk answers where it cannot link one name to another file. */
const NO_LINKS = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EMLINK', 'EXDEV']);

/**
 * Writes the page to its file, whole or not at all. It is written under another name beside the
 * target first. Without `force` that file is then linked to the target's name, which fails where
 * the name is taken, as `EEXIST`: so two exports at once cannot write over each other, and a file
 * that came after the command looked is kept. With `force` it is moved onto the name, and what was
 * there is replaced in one step: the new file may be read and written by whom the old one could,
 * and is open to nobody else while it is written, so a page kept private stays so. On a disk with
 * no links the target is made as a new file, and taken away again where the writing fails.
 */
export async function writePage(target: string, page: string, force: boolean): Promise<void> {
  const staged = join(dirname(target), `.seefore-${randomUUID()}.tmp`);
  const kept = force ? await lstat(target).then((there) => (there.isFile() ? there.mode & 0o777 : undefined), () => undefined) : undefined;
  try {
    const file = await open(staged, 'wx', kept === undefined ? 0o666 : 0o600);
    try {
      await file.writeFile(page);
      if (kept !== undefined) await file.chmod(kept);
    } finally {
      await file.close();
    }
    if (force) {
      await rename(staged, target);
      return;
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
  } finally {
    await rm(staged, { force: true });
  }
}
