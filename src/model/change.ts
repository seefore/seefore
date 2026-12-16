import type { ModelRead, ModelRecord, Problem } from './answer.ts';
import { info, START } from './problem.ts';
import { EXHAUSTED } from './course.ts';
import { FOLDER_NAMES, idFits, ofModel } from './folders.ts';
import { canonical, sha256 } from './mark.ts';
import { isTag } from './records.ts';

/**
 * A change of `spec/types/change.md` as the model sees it: the record each of its paths names,
 * and the model as it would be with the change laid over it. A change is no record of the model,
 * so it is laid over the records alone: no change and no review is in what it makes.
 */

/** The fields of a record, as its file holds them. */
type Fields = Readonly<Record<string, unknown>>;

const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The record a path of a change names, as `apps/app-ledger`: its folder and its id, when the path is one. */
export function pathOf(path: string): { folder: string; id: string } | undefined {
  const [folder, id, ...rest] = path.split('/');
  if (rest.length > 0 || folder === undefined || id === undefined || !ofModel(folder) || !FOLDER_NAMES.includes(folder) || !idFits(folder, id)) return undefined;
  return { folder, id };
}

/** What a change writes: each record it adds and updates, by its path, and each it removes. */
export type Written = { verb: 'add' | 'update' | 'remove'; path: string; folder: string; id: string };

/** The records a change names, in the order of its body: `add`, `update`, `remove`. A path that names no record is left out; the check tells it. */
export function writtenBy(change: Fields): Written[] {
  const keys = (value: unknown) => (isMap(value) ? Object.keys(value) : []);
  const paths: ['add' | 'update' | 'remove', string][] = [
    ...keys(change['add']).map((path): ['add', string] => ['add', path]),
    ...keys(change['update']).map((path): ['update', string] => ['update', path]),
    ...(Array.isArray(change['remove']) ? change['remove'] : []).filter((path): path is string => typeof path === 'string').map((path): ['remove', string] => ['remove', path]),
  ];
  return paths.flatMap(([verb, path]) => {
    const record = pathOf(path);
    return record === undefined ? [] : [{ verb, path, ...record }];
  });
}

/** A draft can name an unknown key such as constructor. Only fields in the record count. */
export function baseValue(fields: Fields, key: string): unknown {
  return Object.hasOwn(fields, key) ? fields[key] : undefined;
}

/** Mark the parsed value, including every field of a record being removed. Only a key can be absent. */
export function baseMark(value: unknown): string {
  return value === undefined ? 'absent' : sha256(canonical(value)).slice(0, 8);
}

/** Everything the proposal can overwrite, independent of the marks it already has. */
export function baseTargets(change: Fields): { path: string; keys?: string[] }[] {
  const updates = isMap(change.update) ? change.update : {};
  const removals = Array.isArray(change.remove) ? change.remove.filter((path): path is string => typeof path === 'string') : [];
  return [
    ...Object.entries(updates).map(([path, edits]) => ({ path, keys: Object.keys(isMap(edits) ? edits : {}) })),
    ...removals.map((path) => ({ path })),
  ];
}

/**
 * The records as they would be with a change, by id: what it adds, whole; what it updates, with
 * each key it writes replaced whole, and taken out where it writes `null`; what it removes, gone.
 * The records given are not changed.
 */
export function layOver(records: ReadonlyMap<string, Fields>, change: Fields): Map<string, Fields> {
  const after = new Map(records);
  const add = isMap(change['add']) ? change['add'] : {};
  const update = isMap(change['update']) ? change['update'] : {};
  for (const { verb, path, id } of writtenBy(change)) {
    if (verb === 'remove') after.delete(id);
    else if (verb === 'add') after.set(id, isMap(add[path]) ? add[path] : {});
    else {
      const current = after.get(id);
      if (current === undefined) continue;
      const merged: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(isMap(update[path]) ? update[path] : {})) {
        if (value === null) delete merged[key];
        else merged[key] = value;
      }
      after.set(id, merged);
    }
  }
  return after;
}

/** Historical addresses keep their syntax even when the target has disappeared. */
export function addressForm(address: string): boolean {
  if (address === 'need') return true;
  const [path = '', part, ...rest] = address.split('#');
  const record = pathOf(path);
  if (!record || rest.length) return false;
  if (part === undefined) return true;
  if (record.folder === 'flows') return isTag(part) && part !== EXHAUSTED;
  // Explicit steps and endings use tags. An unnamed step takes the full ID of its flow or callee.
  return record.folder === 'scenarios' && (isTag(part) || idFits('flows', part) || idFits('scenarios', part));
}

/**
 * Whether an address of a review names something in these records: the path of a record; an
 * outcome of a flow, as `flows/<id>#<outcome>`, where a flow that lists none has `ok`; an ending
 * or a step of a scenario, as `scenarios/<id>#<ending>` or `#<step>`, by the step's id; or `need`.
 */
export function names(records: ReadonlyMap<string, Fields>, address: string): boolean {
  if (address === 'need') return true;
  const [path = '', part, ...rest] = address.split('#');
  const record = pathOf(path);
  const fields = record === undefined ? undefined : records.get(record.id);
  if (fields === undefined || rest.length > 0) return false;
  if (part === undefined) return true;
  if (record?.folder === 'flows') return Object.hasOwn(isMap(fields['outcomes']) ? fields['outcomes'] : { ok: {} }, part);
  if (record?.folder === 'scenarios') return (isMap(fields['ends']) && Object.hasOwn(fields['ends'], part)) || partsOf(fields).steps.includes(part);
  return false;
}

/** What an address may name after `#` in a record: the outcomes of a flow; the endings and the step ids of a scenario, a step with no `id` by its flow's, or by the scenario's it enters. */
export function partsOf(fields: Fields): { outcomes: string[]; ends: string[]; steps: string[] } {
  const steps = (Array.isArray(fields['steps']) ? fields['steps'] : []).flatMap((step): string[] => {
    if (typeof step === 'string') return [step];
    const id = isMap(step) ? (step['id'] ?? step['flow'] ?? step['scenario']) : undefined;
    return typeof id === 'string' ? [id] : [];
  });
  return { outcomes: Object.keys(isMap(fields['outcomes']) ? fields['outcomes'] : { ok: {} }), ends: Object.keys(isMap(fields['ends']) ? fields['ends'] : {}), steps };
}

/** A walk's review reasons include the expanded step path and outcome. Compare per root. */
export function applyBlockers(model: ModelRead, change: ModelRecord): Problem[] {
  const blocked = model.problems.filter((p) => p.file === change.file &&
    (p.severity === 'error' || p.rule === 'change-unmarked' || p.rule === 'change-behind'));
  const preview = model.laid?.find((side) => side.change === change.id);
  for (const [root, walk] of Object.entries(preview?.walks ?? {})) {
    const existing = new Set(model.walks?.[root]?.review);
    for (const reason of walk.review) if (!existing.has(reason))
      blocked.push(info(change.file, START, 'scenario-incomplete', `${root} now ends at \`review\`: ${reason}.`, 'Complete the new path before applying.'));
  }
  return blocked;
}
