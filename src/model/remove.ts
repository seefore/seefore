import { isScalar } from 'yaml';
import type { Scalar } from 'yaml';
import { recordDocuments, visitRecord } from './rename.ts';
import { FOLDER_NAMES, ofModel } from './folders.ts';
import { quote } from './problem.ts';
import { markerFault, problemsToCompare } from './read.ts';
import type { SourceFile } from './read.ts';

/**
 * `seefore remove`: which files go when records are removed, or why none does. Pure: files in,
 * paths out. Nothing reads or writes the disk here.
 */

/** What a removal comes to: the files that go, or why nothing goes, a line a reason. */
export type Removal = { files: string[] } | { refusals: string[] };

/** A path without `.yaml` or `.yml` at its end. */
const bare = (path: string): string => path.replace(/\.ya?ml$/, '');

/** The last part of a path: a file's name. */
const last = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The folder of a file that lies directly in a folder of the model. Any other file is no record, whatever its name, and has none. */
function folderOf(path: string): string | undefined {
  const parts = path.split('/');
  return parts.length === 2 && FOLDER_NAMES.includes(parts[0] as string) ? parts[0] : undefined;
}

/** True of a file that a removal may take: one directly in a folder of the model, but for a change and a review. */
function removable(path: string): boolean {
  const folder = folderOf(path);
  return folder !== undefined && ofModel(folder);
}

/** True of the file of a change, and of a review. */
function ofChange(path: string): boolean {
  const folder = folderOf(path);
  return folder !== undefined && !ofModel(folder);
}

/**
 * Which files go when the records named are removed. A record is named by its id, or by its
 * folder and id, as `stores/store-orders`, which also names a file that does not parse. A name
 * finds only a file directly in a folder of the model: no other YAML file under the model's
 * folder is a record, though it has the name. With no ending the name is that of a `.yaml` file;
 * with its ending it is that very file, as `apps/app-odd.yml`, which the check faults. A change
 * and a review are not removed: a change ends when it is applied or rejected.
 *
 * Nothing goes when a name finds no file or two, when the marker does not read, or when the
 * model would gain an error without the files: a record that another names goes with it, or after
 * it, never alone. What the model says is held with its walk and its rules run all the same, so a
 * break that a record's error hides today is not laid on the removal.
 */
export function removeRecords(files: readonly SourceFile[], asked: readonly string[]): Removal {
  // With a marker that does not read, no record is read: nothing that names the one to go would be seen.
  const unread = markerFault(files, 'none can be held against the rest');
  if (unread !== undefined) return { refusals: [unread] };

  const refusals: string[] = [];
  const gone = new Set<string>();
  for (const name of asked) {
    const ending = /\.ya?ml$/.test(name);
    const named = (file: SourceFile): boolean => (ending ? file.path === name || last(file.path) === name : file.path.endsWith('.yaml') && (bare(file.path) === name || bare(last(file.path)) === name));
    const found = files.filter((file) => removable(file.path) && named(file));
    // A change and a review have ids of their own, so only a path names one: said, so that nobody takes it for missing.
    const kept = files.find((file) => ofChange(file.path) && (bare(file.path) === bare(name) || bare(last(file.path)) === bare(name)));
    if (found.length === 1) gone.add((found[0] as SourceFile).path);
    else if (found.length > 1) refusals.push(`${found.length} records have the id ${quote(name)}: ${found.map((file) => quote(bare(file.path))).join(', ')}. Name one with its folder, as ${quote(bare((found[0] as SourceFile).path))}.`);
    else if (kept === undefined) refusals.push(`there is no record ${quote(name)}`);
    else if (folderOf(kept.path) === 'changes') refusals.push(`${quote(name)} is a change, and \`remove\` takes records of the model alone. A change ends when it is applied or rejected.`);
    else refusals.push(`${quote(name)} is a review, and \`remove\` takes records of the model alone. A review stays with its change.`);
  }
  if (refusals.length > 0) return { refusals };

  const references = directReferences(files, gone);
  if (references.length) return { refusals: [
    ...references.map(({ id, path, line, column }) => `${quote(id)} stays: ${path}:${line}:${column} names it`),
    ...(references.some(r => removable(r.path)) ? ['remove what names it in the same call, or change it first'] : []),
    ...(references.some(r => ofChange(r.path)) ? ['an open change or its review names it: decide the change first'] : []),
  ] };

  const today = problemsToCompare(files);
  // The model without them may have no error that it did not have with them.
  const errors = (problems: ReturnType<typeof problemsToCompare>) => problems.filter((problem) => problem.severity === 'error');
  const key = (problem: { file: string; rule: string; message: string }) => `${problem.file}\n${problem.rule}\n${problem.message}`;
  const before = new Set(errors(today).map(key));
  const fresh = [...new Map(errors(problemsToCompare(files.filter((file) => !gone.has(file.path)))).filter((problem) => !before.has(key(problem))).map((problem) => [key(problem), problem])).values()];
  if (fresh.length === 0) return { files: [...gone].sort() };

  // Said of the record that was to go, which is still there: who names it, and where.
  const ids = [...gone].map((path) => bare(last(path)));
  const namedIn = (problem: (typeof fresh)[number]): string[] => ids.filter((id) => problem.message.includes(quote(id)));
  const stays = (problem: (typeof fresh)[number]): string => {
    const named = namedIn(problem);
    const where = `${problem.file}:${problem.line}:${problem.column}`;
    return named.length > 0 ? `${named.map(quote).join(', ')} ${named.length === 1 ? 'stays' : 'stay'}: ${where} names it` : `${where}: ${problem.message}`;
  };
  // What to do next follows what keeps the record. A record that names it may go with it; a change is decided first, and is
  // never removed here. A problem that names none of them, as a rule that breaks without one, says what it is and gets no hint.
  const byRecord = fresh.some((problem) => removable(problem.file) && namedIn(problem).length > 0);
  const byChange = fresh.some((problem) => ofChange(problem.file));
  return {
    refusals: [
      ...fresh.map(stays),
      ...(byRecord ? ['remove what names it in the same call, or change it first'] : []),
      ...(byChange ? ['an open change or its review names it: decide the change first'] : []),
    ],
  };
}

/** A recorded decision is history. Only live records and open edits can keep a record. */
function directReferences(files: readonly SourceFile[], gone: ReadonlySet<string>) {
  const { known, docs, ruleKinds } = recordDocuments(files);
  const leaving = new Set([...gone].filter(path => path.endsWith('.yaml')).map(bare));
  const refs: { path: string; id: string; line: number; column: number }[] = [];
  const decided = (path: string) => ['applied', 'rejected'].includes(String(docs.get(path)?.get('status')));
  for (const { path, folder, text } of known) {
    const doc = docs.get(path);
    if (!doc || gone.has(path)) continue;
    if (folder === 'changes' && decided(path)) continue;
    if (folder === 'reviews' && decided(path.replace('reviews/review-', 'changes/change-'))) continue;
    const record = (node: Scalar, target: string) => {
      if (!leaving.has(target) || !node.range) return;
      const start = node.range[0];
      const lines = text.slice(0, start).split(/\r\n?|\n/);
      refs.push({ path, id: last(target), line: lines.length, column: lines.at(-1)!.length + 1 });
    };
    visitRecord(doc, folder, ruleKinds, (node, kinds) => {
      for (const kind of kinds) record(node, `${kind}/${String(node.value)}`);
    }, node => {
      if (isScalar(node)) record(node, String(node.value).split('#')[0]!);
    });
  }
  return refs;
}
