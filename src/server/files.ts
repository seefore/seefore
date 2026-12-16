import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { hostname } from 'node:os';
import { link, lstat, mkdir, open, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { FOLDER_NAMES, idFits } from '../model/folders.ts';
import { START, info } from '../model/problem.ts';
import type { ModelAnswer, Problem } from '../model/answer.ts';
import { answerOf, exportedFiles, isRead } from '../model/exported.ts';
import type { Reference, SourceFile } from '../model/read.ts';

/**
 * The `.yaml` and `.yml` files under a folder, at any depth, relative to it with `/`, in
 * order. It skips `node_modules` and folders whose name starts with a dot. It fails as Node
 * does when the folder is not there or cannot be read. What stands at the top under a name that
 * `left` holds is passed over whole, whatever it is: nothing is entered, and nothing is said of it.
 */
export async function listFiles(folder: string, skipped?: Problem[], left: readonly string[] = []): Promise<string[]> {
  const found: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (prefix === '' && left.includes(entry.name)) continue;
      const path = prefix + entry.name;
      const kind = prefix.slice(0, -1);
      const record = FOLDER_NAMES.includes(kind) && !entry.name.startsWith('.');
      if (entry.isSymbolicLink() && ((!prefix && FOLDER_NAMES.includes(entry.name)) || (record && /\.ya?ml$/.test(entry.name)))) {
        skipped?.push(info(path, START, 'record-skipped', `Skipped the symbolic link ${path}.`, 'Use a regular file or folder inside the model.'));
      } else if (record && entry.isFile() && !entry.name.includes('.') && idFits(kind, entry.name)) {
        skipped?.push(info(path, START, 'record-skipped', `Skipped ${path} because it has no extension.`, `Rename it to ${path}.yaml.`));
      } else if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) {
          await walk(join(dir, entry.name), `${prefix}${entry.name}/`);
        }
      } else if (entry.isFile() && /\.ya?ml$/.test(entry.name)) {
        found.push(prefix + entry.name);
      }
    }
  };
  await walk(folder, '');
  return found.sort();
}

/** The path and text of each YAML file under a folder, as `listFiles` finds them. */
export async function readTexts(folder: string, skipped?: Problem[]): Promise<SourceFile[]> {
  return Promise.all((await listFiles(folder, skipped)).map(async (path) => ({ path, text: await readFile(join(folder, path), 'utf8') })));
}

/**
 * The files an export holds, read from a folder. Only what the export takes is opened: where the
 * changes are left out, their folders are not entered, and a file that the reader reports by its
 * path alone is listed and never read. So a file that is kept out of the page cannot stop the
 * export, and its text is never in the command's hands.
 */
export async function readForExport(folder: string, withoutChanges: boolean, skipped?: Problem[]): Promise<SourceFile[]> {
  const paths = await listFiles(folder, skipped, withoutChanges ? ['changes', 'reviews'] : []);
  const texts = await Promise.all(paths.map(async (path) => ({ path, text: isRead(path) ? await readFile(join(folder, path), 'utf8') : '' })));
  return exportedFiles(texts, withoutChanges);
}

/** Reads the folder anew: the text of each YAML file goes into the reader of `src/model/`. */
export async function readFolder(folder: string, against?: Reference): Promise<ModelAnswer> {
  const skipped: Problem[] = [];
  const files = await readTexts(folder, skipped);
  return answerOf(basename(resolve(folder)), files, skipped, against);
}

/** Takes the files of removed records away. */
export async function removeFiles(folder: string, paths: readonly string[]): Promise<void> {
  await publish(folder, [], paths, []);
}

/**
 * Why files cannot be written as new ones below the model's folder, a line each; none when all
 * can. The reader passes over a link, and reads names as they are spelt. So a path that the
 * model has no file at may still be taken: by a link, or by `App-New.yaml` where `app-new.yaml`
 * is to go, on a disk that does not tell case apart. Each part of the way is looked up in its
 * folder's own list of names: a folder on the way must be a folder itself, and nothing may bear
 * the file's name, in any case. Case is held on every disk, so that a model does not come to
 * hold two names that another disk cannot. Nothing is written or made here.
 */
export async function blockedWrites(folder: string, paths: readonly string[]): Promise<string[]> {
  const reasons: string[] = [];
  const said = (path: string) => `\`${path}\``;
  for (const path of paths) {
    const parts = path.split('/');
    const refuse = (why: string) => reasons.push(`${said(path)} cannot be written: ${why}`);
    let dir = folder;
    for (const [index, part] of parts.entries()) {
      const names = await readdir(dir, { withFileTypes: true });
      const entry = names.find((each) => each.name === part) ?? names.find((each) => each.name.toLowerCase() === part.toLowerCase());
      if (entry === undefined) {
        // Nothing of that name: the folder is made, and the file is new. The disk is asked once more, since it may hold the name under a spelling that its list does not show.
        if (await lstat(join(dir, part)).then(() => true, () => false)) refuse(`${said(parts.slice(0, index + 1).join('/'))} is there under another spelling`);
        break;
      }
      const there = said([...parts.slice(0, index), entry.name].join('/'));
      if (entry.name !== part) refuse(`${there} is there, and the two differ only by case, which not every disk tells apart`);
      else if (entry.isSymbolicLink()) refuse(`${there} is a link, and seefore writes no file through one`);
      else if (index === parts.length - 1) refuse('it is there already, and was not when the model was read');
      else if (!entry.isDirectory()) refuse(`${there} is no folder`);
      else {
        dir = join(dir, part);
        continue;
      }
      break;
    }
  }
  return reasons;
}

/** The paths a rename writes where the model has no file: each new path that no file of the same rename leaves. */
export function newOfRename(changed: readonly { from: string; to: string }[]): string[] {
  const left = new Set(changed.map((file) => file.from));
  return changed.filter((file) => !left.has(file.to)).map((file) => file.to);
}

/**
 * Cooperative writers take the same exclusive file before reading any model data.
 * A preview must also work on a read-only model. It checks for a busy writer without
 * creating a lock and makes no guarantee about a later invocation.
 */
export async function withModelLock<T>(folder: string, preview: boolean, work: () => Promise<T>): Promise<T> {
  const lock = join(await realpath(folder), '.seefore-write.lock');
  const busy = async () => {
    const owner = await lstat(lock).then(s => s.isFile() && s.size < 256 ? readFile(lock, 'utf8') : '', () => '').catch(() => '');
    const writer = /^(.*) pid ([1-9]\d*)$/.exec(owner.trim());
    if (writer?.[1] === hostname()) {
      try { process.kill(Number(writer[2]), 0); }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ESRCH')
          throw new Error(`The local writer (${owner.trim()}) is no longer running. Verify the interrupted edit before removing the stale lock: ${lock}`);
      }
    }
    throw new Error(`Model busy (${owner.trim() || 'unknown owner'}). Check the writer before removing a stale lock: ${lock}`);
  };
  if (preview) {
    const held = await lstat(lock).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
    });
    if (held) await busy();
    return work();
  }
  // Finish in-flight publication before handing a termination signal back to the OS.
  // Removing the lock in a signal handler could admit a writer while an I/O is pending.
  const signals = (['SIGINT', 'SIGTERM', 'SIGHUP'] as const).filter(s => !process.listenerCount(s));
  let pending: NodeJS.Signals | undefined;
  const defer = (signal: NodeJS.Signals) => { pending ??= signal; };
  for (const signal of signals) process.on(signal, defer);
  try {
    const owner = await open(lock, 'wx', 0o600).catch(async (err: NodeJS.ErrnoException) => {
      if (err.code === 'EEXIST') await busy();
      throw err;
    });
    try {
      await owner.writeFile(`${hostname()} pid ${process.pid}\n`);
      return await work();
    } finally {
      await owner.close();
      await rm(lock);
    }
  } finally {
    for (const signal of signals) process.off(signal, defer);
    if (pending) process.kill(process.pid, pending);
  }
}

/** A directory rename alone would allow replacing a read-only file. Check
 * the actual target without creating or truncating it before publication. */
async function replacementMode(dest: string): Promise<number> {
  const file = await open(dest, constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const mode = (await file.stat()).mode & 0o777;
    if (!(mode & 0o222)) throw new Error(`Read-only file: ${dest}`);
    return mode;
  } finally {
    await file.close();
  }
}

/** Stage everything first. A link publishes a new file without replacing a late arrival.
 * Replacements are atomic per file. The change decision always comes after the removals. */
async function publish(folder: string, written: readonly SourceFile[], gone: readonly string[], fresh: readonly string[],
  { decision, cycles = [], origins }: { decision?: SourceFile; cycles?: readonly string[]; origins?: ReadonlyMap<string, string> } = {}) {
  const staged = new Map<string, string>();
  const backups: string[] = [];
  let displaced = false;
  const files = decision ? [...written, decision] : written;
  const paths = [...written.map(f => f.path), ...gone, ...(decision ? [decision.path] : [])];
  let completed = 0;
  try {
    for (const { path, text } of files) {
      const dest = join(folder, path);
      const dir = dirname(dest);
      await mkdir(dir, { recursive: true });
      const tmp = join(dir, `.seefore-${randomUUID()}.tmp`);
      const existing = fresh.includes(path) ? undefined : await replacementMode(dest);
      const source = origins?.get(path);
      const mode = source && source !== path ? (await lstat(join(folder, source))).mode & 0o777 : existing;
      const file = await open(tmp, 'wx', mode === undefined ? 0o666 : 0o600);
      staged.set(path, tmp);
      try {
        await file.writeFile(text);
        if (mode !== undefined) await file.chmod(mode);
      } finally {
        await file.close();
      }
    }
    // A cycle has no free end. Keep every original until the entire swap has landed.
    const save = new Set(cycles);
    for (const path of cycles) {
      const backup = join(dirname(path), `.seefore-${randomUUID()}-${basename(path)}.bak`);
      await link(join(folder, path), join(folder, backup));
      backups.push(backup);
    }
    for (const path of paths) {
      const dest = join(folder, path);
      const tmp = staged.get(path);
      if (!tmp) await rm(dest);
      else if (fresh.includes(path)) await link(tmp, dest);
      else {
        await rename(tmp, dest);
        staged.delete(path);
        if (save.has(path)) displaced = true;
      }
      completed++;
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const recovery = displaced ? ` Original files retained: ${backups.join(', ')}.` : '';
    const message = `Write stopped. Completed: ${paths.slice(0, completed).join(', ') || 'none'}. Pending: ${paths.slice(completed).join(', ')}. ${reason}${recovery}`;
    throw Object.assign(new Error(message, { cause: error }), { code: (error as NodeJS.ErrnoException).code });
  } finally {
    if (!displaced || completed === paths.length)
      await Promise.all(backups.map(path => rm(join(folder, path), { force: true })));
    await Promise.all([...staged.values()].map(tmp => rm(tmp, { force: true })));
  }
}

export async function writeRenamed(folder: string, files: readonly SourceFile[], changed: readonly { from: string; to: string }[]): Promise<void> {
  const written = new Set(changed.map(file => file.to));
  const gone = changed.filter(file => !written.has(file.from)).map(file => file.from);
  const fresh = newOfRename(changed);
  const targets = new Map(files.map(file => [file.path, file]));
  const moves = new Map(changed.filter(f => f.from !== f.to).map(f => [f.to, f.from]));
  // References can be safely rewritten first. For Z → B → A, publish B at A
  // before replacing B with Z. Whatever remains after the chains is cyclic.
  const edits = files.filter(file => written.has(file.path) && !moves.has(file.path));
  for (const end of fresh) {
    let path = end;
    while (moves.has(path)) {
      edits.push(targets.get(path)!);
      const source = moves.get(path)!;
      moves.delete(path);
      path = source;
    }
  }
  const cycles = [...moves.keys()];
  for (const path of cycles) edits.push(targets.get(path)!);
  await publish(folder, edits, gone, fresh, { cycles, origins: new Map(changed.map(f => [f.to, f.from])) });
}

export async function writeApplied(folder: string, written: readonly SourceFile[], gone: readonly string[], change: SourceFile, fresh: readonly string[]): Promise<void> {
  await publish(folder, written, gone, fresh, { decision: change });
}
