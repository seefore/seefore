import type { ModelRead, ModelRecord } from './answer.ts';
import { decidesOn } from './catalogue.ts';
import { writtenBy } from './change.ts';
import { FOLDER_NAMES, connectionsOf, VERBS, ofModel } from './folders.ts';
import { outcomesOf, strings } from './judge.ts';
import { changeMark } from './mark.ts';
import { list, nearest, quote } from './problem.ts';
import { namesOf } from './references.ts';
import { fileSteps } from './steps.ts';

/**
 * What `seefore list` prints, worked out from what the check read: one line a record, so that a
 * skill finds every record without reading the files. Nothing here reads the disk or prints.
 */

/** What is asked of `list`: some folders alone; one record and what it names and is named by; the model as a change would make it. */
export type ListAsked = { folders?: readonly string[]; near?: string; change?: string };

/** What a change laid over the model does to a record. */
type Mark = 'add' | 'update' | 'remove';

/** A record as `list --json` gives it: whole, as the check read it; and where a change is laid over the model, what the change does to it. */
export type ListedRecord = ModelRecord & { change?: Mark };

/** A change as `list changes --json` gives it: whole; and while it is not decided, who is next on it and its mark. */
export type ListedChange = ModelRecord & { next?: string; mark?: string };

/**
 * What `seefore list --json` gives, beside the folder and the name of the model: the records
 * listed; or with `near`, the one record, each it names and each that names it; or with `changes`,
 * the changes.
 */
export type Listed = { records: ListedRecord[] } | { record: ListedRecord; names: ListedRecord[]; namedBy: ListedRecord[] } | { changes: ListedChange[] };

/** What was asked for, found in the model: the records in their order, with the marks of a change laid over them; one record and what is near it; or the changes. */
type Found = { changes: ListedChange[] } | { records: ModelRecord[]; marks: Map<string, Mark>; near?: { record: ModelRecord; names: ModelRecord[]; namedBy: ModelRecord[] } };

/** The folders of the records of the model, in their order: every folder but `changes` and `reviews`. */
const FOLDERS: readonly string[] = FOLDER_NAMES.filter(ofModel);

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);
const ids = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []);
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The order of the lines: by folder, then by id. */
function byPlace(a: ModelRecord, b: ModelRecord): number {
  const folders = FOLDERS.indexOf(a.kind) - FOLDERS.indexOf(b.kind);
  return folders !== 0 ? folders : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * One record in a line: its path, its name, and what it has of what it is in; a connection's two
 * ends and what lies between them; a flow's part and what it acts on, or, of one that only
 * decides, the Data its results test and set; a scenario's feature, or that it is hidden, and its
 * steps; and its kind.
 */
function recordLine(record: ModelRecord): string {
  const fields = record.fields;
  const parts = [`${record.kind}/${record.id}`, text(fields.name) ?? text(fields.must) ?? text(fields.prefer) ?? (record.kind === 'connections' ? 'No name' : record.id)];
  const within = ids(fields.in);
  if (within.length > 0) parts.push(`in ${within.join(', ')}`);
  if (record.kind === 'connections') {
    // What it passes through stands in the line: without it a reader takes a connection through a proxy for a direct one.
    const via = ids(fields.via);
    parts.push(`${String(fields.from)} -> ${String(fields.to)}${via.length > 0 ? ` via ${via.join(', ')}` : ''}`);
  }
  if (record.kind === 'flows') {
    parts.push(`at ${String(fields.at)}`);
    for (const verb of VERBS) {
      const operation = fields[verb];
      if (operation === undefined) continue;
      const lines = connectionsOf(operation).map((id) => isMap(operation) ? `${id} [${strings(operation[id]).join(', ')}]` : id);
      parts.push(`${verb} ${lines.join(', ')}`);
    }
    for (const [outcome, result] of outcomesOf(fields)) if (result.reply !== undefined)
      parts.push(`${outcome} reply ${result.reply === 'later' ? 'later' : `[${strings(result.reply).join(', ')}]`}`);
    // A flow with no verb names no `data`: what it decides on is read from its results.
    const decides = decidesOn(fields);
    if (decides !== undefined && decides.tests.length > 0) parts.push(`tests ${decides.tests.join(', ')}`);
    if (decides !== undefined && decides.sets.length > 0) parts.push(`sets ${decides.sets.join(', ')}`);
  }
  if (record.kind === 'scenarios') {
    if (fields.hidden === true) parts.push('hidden');
    if (text(fields.feature) !== undefined) parts.push(fields.feature as string);
    const steps = fileSteps(fields.steps).length;
    parts.push(steps === 1 ? '1 step' : `${steps} steps`);
  }
  if (text(fields.kind) !== undefined) parts.push(fields.kind as string);
  if (record.kind === 'systems' && fields.external === true) parts.push('external');
  return parts.join('  ');
}

/** The points of a review, each with its severity and status; a point with none is open. */
const pointsOf = (review: ModelRecord | undefined): { severity: unknown; status: string }[] =>
  isMap(review?.fields.points) ? Object.values(review.fields.points).map((point) => ({ severity: isMap(point) ? point.severity : undefined, status: isMap(point) && typeof point.status === 'string' ? point.status : 'open' })) : [];

/**
 * Who is next on a change, from its review: the corrector while a block is open, the second reading
 * while a point of either severity is fixed, the person while a block is declined or reopened. A
 * note that is open, declined or reopened waits for nobody; one that is fixed was corrected, and the
 * correction is read again as a block's is.
 */
function nextOn(review: ModelRecord | undefined): string {
  if (review === undefined) return 'no review';
  const points = pointsOf(review);
  const count = (status: string) => points.filter((point) => point.severity === 'block' && point.status === status).length;
  const fixed = points.filter((point) => point.status === 'fixed').length;
  if (count('open') > 0) return `the corrector: ${count('open')} open`;
  if (fixed > 0) return `the second reading: ${fixed} fixed`;
  const person = (['declined', 'reopened'] as const).filter((status) => count(status) > 0).map((status) => `${count(status)} ${status}`);
  return person.length > 0 ? `the person: ${person.join(', ')}` : 'nothing open';
}

/**
 * One line a change: its path, its name, who is next, and its mark, which a review writes into
 * `read`; or, once it is decided, `applied` or `rejected`, since its reading is over.
 */
function changeLine(change: ListedChange): string {
  const status = text(change.fields.status);
  return [`changes/${change.id}`, text(change.fields.name) ?? change.id, ...(status !== undefined ? [status] : [change.next ?? '', change.mark ?? ''])].join('  ');
}

/** The changes, by id, each with who is next on it and its mark while it is not decided. */
function changesOf(records: readonly ModelRecord[]): ListedChange[] {
  const changes = records.filter((record) => record.kind === 'changes').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const review = (change: ModelRecord) => records.find((record) => record.kind === 'reviews' && record.id === `review-${change.id.slice('change-'.length)}`);
  return changes.map((change) => (text(change.fields.status) !== undefined ? change : { ...change, next: nextOn(review(change)), mark: changeMark(change.fields) }));
}

/**
 * What is asked of `list`, found in the model, or the one line of an error. `folders` keeps the
 * records of those folders, and `changes` alone gives the changes; `near` gives one record, each
 * record it names and each that names it; `change` gives the model as that change would make it,
 * each record it adds, updates or removes marked, and is an error for a decided change or one the
 * check could not lay.
 */
function find(model: ModelRead, asked: ListAsked): Found | { error: string } {
  const folders = asked.folders ?? [];
  if (folders.length === 1 && folders[0] === 'changes') {
    if (asked.near !== undefined || asked.change !== undefined) return { error: 'The changes are listed alone, with no record near and no change laid over the model.' };
    return { changes: changesOf(model.records) };
  }
  for (const folder of folders) {
    if (folder === 'changes' || folder === 'reviews') return { error: `${quote(folder)} holds no records of the model. The changes are listed alone: \`changes\` gives each, with who is next.` };
    if (!FOLDERS.includes(folder)) {
      const close = nearest(folder, FOLDERS);
      return { error: `${quote(folder)} is not a folder of the model.${close !== undefined ? ` The nearest is ${quote(close)}.` : ''} The folders are ${list(FOLDERS)}, and \`changes\` lists the changes.` };
    }
  }

  // The records to list: those of today, or those the change would leave, with each it removes still there.
  const today = model.records.filter((record) => ofModel(record.kind));
  let shown = today;
  const marks = new Map<string, Mark>();
  if (asked.change !== undefined) {
    const changes = model.records.filter((record) => record.kind === 'changes');
    const change = changes.find((record) => record.id === asked.change);
    if (change === undefined) {
      const all = changes.map((each) => each.id).sort();
      const close = nearest(asked.change, all);
      const which = close !== undefined ? ` The nearest is ${quote(close)}.` : all.length > 0 ? ` The changes are ${list(all)}.` : ' There are no changes.';
      return { error: `There is no change ${quote(asked.change)}.${which}` };
    }
    // A decided change is laid over the model no more: one applied is in it already.
    if (change.fields.status === 'applied') return { error: `The change ${quote(change.id)} is applied: the model has its records already.` };
    if (change.fields.status === 'rejected') return { error: `The change ${quote(change.id)} is rejected: it is not laid over the model.` };
    const laid = model.laid?.find((each) => each.change === change.id);
    if (laid === undefined) return { error: `The check could not lay the change ${quote(change.id)} over the model, so the model as it would be is not known. Run \`seefore check\` and mend changes/${change.id}.yaml.` };
    for (const each of writtenBy(change.fields)) marks.set(each.path, each.verb);
    const touched = (record: ModelRecord) => marks.get(`${record.kind}/${record.id}`);
    shown = [...today.filter((record) => touched(record) !== 'update'), ...laid.records.filter((record) => touched(record) !== undefined)];
  }
  shown = [...shown].sort(byPlace);
  const kept = (record: ModelRecord): boolean => folders.length === 0 || folders.includes(record.kind);

  if (asked.near === undefined) return { records: shown.filter(kept), marks };

  // One record, by its id or by its path, and what is near it.
  const near = asked.near;
  const record = shown.find((each) => each.id === near || `${each.kind}/${each.id}` === near);
  if (record === undefined) {
    const id = near.includes('/') ? near.slice(near.indexOf('/') + 1) : near;
    const close = nearest(id, shown.map((each) => each.id));
    return { error: `No record has the id ${quote(id)}.${close !== undefined ? ` The nearest id is ${quote(close)}.` : ''}` };
  }
  const names = namesOf(record.kind, record.fields);
  const itNames = shown.filter((each) => each !== record && names.has(each.id) && kept(each));
  const namesIt = shown.filter((each) => each !== record && namesOf(each.kind, each.fields).has(record.id) && kept(each));
  return { records: [], marks, near: { record, names: itNames, namedBy: namesIt } };
}

/**
 * What `seefore list` prints: its lines, or the one line of an error. A line a record; with
 * `near`, the record, then under `names:` each record it names and under `named by:` each that
 * names it; with `change`, each line marked `+`, `~` or `-` for a record the change adds, updates
 * or removes; with `changes`, a line a change.
 */
export function listLines(model: ModelRead, asked: ListAsked): { lines: string[] } | { error: string } {
  const found = find(model, asked);
  if ('error' in found) return found;
  if ('changes' in found) return { lines: found.changes.map(changeLine) };
  const marked = (record: ModelRecord): string => {
    if (asked.change === undefined) return recordLine(record);
    const verb = found.marks.get(`${record.kind}/${record.id}`);
    return `${verb === 'add' ? '+' : verb === 'update' ? '~' : verb === 'remove' ? '-' : ' '} ${recordLine(record)}`;
  };
  if (found.near === undefined) return { lines: found.records.map(marked) };
  const lines = [marked(found.near.record)];
  if (found.near.names.length > 0) lines.push('names:', ...found.near.names.map((each) => `  ${marked(each)}`));
  if (found.near.namedBy.length > 0) lines.push('named by:', ...found.near.namedBy.map((each) => `  ${marked(each)}`));
  return { lines };
}

/**
 * What `seefore list --json` gives: the same records as the lines, each whole, with what it holds,
 * so that many are read at once and no file is opened for them; or the one line of an error.
 * Where a change is laid over the model, each record it touches says what the change does to it.
 */
export function listed(model: ModelRead, asked: ListAsked): Listed | { error: string } {
  const found = find(model, asked);
  if ('error' in found) return found;
  if ('changes' in found) return { changes: found.changes };
  const whole = (record: ModelRecord): ListedRecord => {
    const change = found.marks.get(`${record.kind}/${record.id}`);
    return change === undefined ? record : { ...record, change };
  };
  if (found.near === undefined) return { records: found.records.map(whole) };
  return { record: whole(found.near.record), names: found.near.names.map(whole), namedBy: found.near.namedBy.map(whole) };
}
