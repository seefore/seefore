import { stringify } from 'yaml';
import type { ModelAnswer, ModelRead, ModelRecord } from './answer.ts';
import type { Catalogue } from './catalogue.ts';
import { pathOf, writtenBy } from './change.ts';
import { isMap } from './judge.ts';
import { canonical } from './mark.ts';
import { isStage } from './steps.ts';

/**
 * What a change writes, for its pages: each record it adds, updates and removes, with what the
 * record held before and what it holds after. A key that holds a list or a map of entries is told
 * by the entries that differ, each with one entry as before at its side, and the rest counted in
 * words; an entry that changed, by its lines that differ. What a record held before is read in the
 * model as it is, for a change that is open or rejected. An applied change has written its values
 * into the model already, and what was there before is not kept: it has no before. Then the model
 * as it would be with an open change, which the pages under the change are drawn on: the scenarios
 * the change touches, and what it does to each outcome of a flow. Plain functions, worked out here
 * so that the page only draws them.
 */

/** The fields of a record, as its file holds them. */
type Fields = Readonly<Record<string, unknown>>;

/** A value as the page shows it: a string as a sentence; anything else as YAML, as its file writes it. */
export type Value = { text: string } | { yaml: string };

/** A line of an entry that changed: as before; as it was, and is no more; or as it is now. */
export type Line = { same: string } | { was: string } | { now: string };

/**
 * A piece of a list or a map of entries, as the page shows it, each entry as its file writes it:
 * one as before, beside one that differs; one that changed, line by line; one put in; one gone;
 * or, in the place of a run of entries as before, how many they are, as "4 steps as before".
 */
export type Piece = { same: string } | { changed: Line[] } | { put: string } | { gone: string } | { asBefore: string };

/**
 * A key an update writes: a value for the one before; a key taken out; or a list or a map of
 * entries, by the entries that differ. `was` is left out where the record had no such key, or
 * where what it held before is not known.
 */
export type KeyWritten = { key: string; was?: Value; now: Value } | { key: string; was?: Value; out: true } | { key: string; entries: Piece[] };

/**
 * A record a change writes, by its path, its id and its name: one it adds, with its lines; one it
 * updates, with each key it writes; one it removes, with the lines it had, where they are known.
 */
export type RecordWritten =
  | { verb: 'add'; path: string; id: string; name: string; lines: string }
  | { verb: 'update'; path: string; id: string; name: string; keys: KeyWritten[] }
  | { verb: 'remove'; path: string; id: string; name: string; lines?: string };

/** What a change writes: each record, in the order of its body, `add`, `update`, `remove`; and whether what each held before is known, which it is not once the change is applied. */
export type ChangeWrites = { records: RecordWritten[]; before: boolean };

/** A value as YAML writes it in its file, as `seefore apply` writes a record whole, with no line break at its end. */
export const yamlOf = (value: unknown, collectionStyle?: 'flow'): string => stringify(value, { collectionStyle, lineWidth: 0, aliasDuplicateObjects: false }).replace(/\n$/, '');

/** A value as the page shows it: a string as a sentence, else as YAML. */
export const valueOf = (value: unknown): Value => (typeof value === 'string' ? { text: value } : { yaml: yamlOf(value) });

/** The name a record has in its fields, where it has one. */
const nameIn = (fields: unknown): string | undefined => (isMap(fields) && typeof fields['name'] === 'string' ? fields['name'] : undefined);

/** The id a path of a change names: the part after its folder, where the path is no good. */
const idOf = (path: string): string => pathOf(path)?.id ?? path.slice(path.indexOf('/') + 1);

/**
 * What a change writes, record by record, with what each held before in the model as it is, and
 * what the change writes in its place. A record added is named by the name the change gives it, a
 * connection with none by its two ends; any other by its name in the model, or its id where the
 * model has it not. Once the change is applied nothing is known of before: a key shows its value
 * now alone, and a record removed has no lines.
 */
export function changeWrites(change: ModelRecord, catalogue: Catalogue): ChangeWrites {
  const { fields } = change;
  const before = fields['status'] !== 'applied';
  const add = isMap(fields['add']) ? fields['add'] : {};
  const update = isMap(fields['update']) ? fields['update'] : {};
  const remove = Array.isArray(fields['remove']) ? fields['remove'].filter((path): path is string => typeof path === 'string') : [];
  /** The fields of the record a path names, as the model holds them before the change: none where it holds no record of that folder, or once the change is applied. */
  const held = (path: string): Fields | undefined => {
    const named = pathOf(path);
    const record = named === undefined ? undefined : catalogue.record(named.id);
    return before && record !== undefined && record.kind === named?.folder ? record.fields : undefined;
  };
  /** The name of a record the change adds, or of one it names: as the change gives it, else as the model has it. */
  const added = new Map(Object.entries(add).map(([path, record]) => [idOf(path), record]));
  const nameOf = (id: string): string => nameIn(added.get(id)) ?? catalogue.nameOf(id);
  const addedName = (path: string, record: unknown): string => {
    if (nameIn(record) !== undefined || !isMap(record) || pathOf(path)?.folder !== 'connections') return nameIn(record) ?? idOf(path);
    return `${nameOf(String(record['from']))} → ${nameOf(String(record['to']))}`;
  };
  return {
    before,
    records: [
      ...Object.entries(add).map(([path, record]): RecordWritten => ({ verb: 'add', path, id: idOf(path), name: addedName(path, record), lines: yamlOf(record) })),
      ...Object.entries(update).map(([path, keys]): RecordWritten => ({
        verb: 'update',
        path,
        id: idOf(path),
        name: catalogue.nameOf(idOf(path)),
        keys: Object.entries(isMap(keys) ? keys : {}).map(([key, now]) => keyWritten(key, now, held(path))),
      })),
      ...remove.map((path): RecordWritten => {
        const record = held(path);
        return { verb: 'remove', path, id: idOf(path), name: catalogue.nameOf(idOf(path)), ...(record !== undefined ? { lines: yamlOf(record) } : {}) };
      }),
    ],
  };
}

/**
 * One key an update writes, against the fields the record held before, where they are known:
 * `null` takes it out; a list for a list, or a map for a map, is told by the entries that differ;
 * any other value stands for the one before, which is left out where there was none.
 */
export function keyWritten(key: string, now: unknown, before: Fields | undefined): KeyWritten {
  const had = before !== undefined && Object.hasOwn(before, key);
  const was = had ? { was: valueOf(before[key]) } : {};
  if (now === null) return { key, ...was, out: true };
  const entries = had ? entriesBetween(key, before[key], now) : undefined;
  if (entries !== undefined) return { key, entries };
  return { key, ...was, now: valueOf(now) };
}

// ---- lists and maps of entries

/** An entry of a list or a map: as its file writes it, what makes two the same, and, for one in a list, what it is known by. */
type Entry = { text: string; same: string; by?: string; whole: boolean; heading?: true };

/** One step of two lists set side by side: an entry as before, one that changed, one gone, or one put in. */
type Step<T> = { same: T } | { changed: [T, T] } | { gone: T } | { put: T };

/**
 * Two lists set side by side along the longest run they have in common, in order: each item as
 * before, gone or put in. Within a run of differences what is gone comes first.
 */
function compare<T>(before: readonly T[], after: readonly T[], same: (one: T, other: T) => boolean): Step<T>[] {
  // How long a run in common the rest of each list has, from each place in both.
  const rest: number[][] = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let at = before.length - 1; at >= 0; at--)
    for (let to = after.length - 1; to >= 0; to--) (rest[at] as number[])[to] = same(before[at] as T, after[to] as T) ? (rest[at + 1]?.[to + 1] ?? 0) + 1 : Math.max(rest[at + 1]?.[to] ?? 0, rest[at]?.[to + 1] ?? 0);
  const steps: Step<T>[] = [];
  let gone: Step<T>[] = [];
  let put: Step<T>[] = [];
  const close = () => {
    steps.push(...gone, ...put);
    gone = [];
    put = [];
  };
  let at = 0;
  let to = 0;
  while (at < before.length || to < after.length) {
    if (at < before.length && to < after.length && same(before[at] as T, after[to] as T)) {
      close();
      steps.push({ same: after[to] as T });
      at++;
      to++;
    } else if (to >= after.length || (at < before.length && (rest[at + 1]?.[to] ?? 0) >= (rest[at]?.[to + 1] ?? 0))) gone.push({ gone: before[at++] as T });
    else put.push({ put: after[to++] as T });
  }
  close();
  return steps;
}

/**
 * The lines of two texts set side by side: each line as before, as it was, or as it is now. Within
 * a run of differences the lines as they were come first.
 */
export function linesBetween(before: string, after: string): Line[] {
  return compare(before.split('\n'), after.split('\n'), (one, other) => one === other).map((step): Line => ('same' in step ? { same: step.same } : 'gone' in step ? { was: step.gone } : 'put' in step ? { now: step.put } : { now: step.changed[1] }));
}

/** An entry of a list: as the list writes it, and known by itself where it is a string, else by its `id`, its `flow`, its `scenario` or its `name`. */
function listEntry(value: unknown): Entry {
  // Equal headings align in source order. A title never identifies a flow, call or step id.
  if (isStage(value)) return { text: yamlOf([value]), same: JSON.stringify(value), whole: true, heading: true };
  const by = typeof value === 'string' ? value : isMap(value) ? [value['id'], value['flow'], value['scenario'], value['name']].find((each): each is string => typeof each === 'string') : undefined;
  return { text: yamlOf([value]), same: JSON.stringify(value), ...(by !== undefined ? { by } : {}), whole: isMap(value) || Array.isArray(value) };
}

/**
 * The steps of two lists, with an entry gone and one put in made one that changed: where, between
 * the same two entries as before, both are known by one thing, or they are the one map gone and
 * the one map put in.
 */
function listSteps(before: readonly unknown[], after: readonly unknown[]): Step<Entry>[] {
  const steps = compare(before.map(listEntry), after.map(listEntry), (one, other) => one.same === other.same);
  const paired: Step<Entry>[] = [];
  for (let start = 0; start < steps.length; ) {
    if ('same' in (steps[start] as Step<Entry>)) {
      paired.push(steps[start++] as Step<Entry>);
      continue;
    }
    let end = start;
    while (end < steps.length && !('same' in (steps[end] as Step<Entry>))) end++;
    const run = steps.slice(start, end);
    const gone = run.flatMap((step) => ('gone' in step ? [step.gone] : []));
    const put = run.flatMap((step) => ('put' in step ? [step.put] : []));
    const partner = new Map<Entry, Entry>();
    for (const entry of gone) {
      const match = put.find((each) => each.by !== undefined && each.by === entry.by && ![...partner.values()].includes(each));
      if (match !== undefined) partner.set(entry, match);
    }
    const lone = gone.filter((entry) => !partner.has(entry));
    const free = put.filter((entry) => ![...partner.values()].includes(entry));
    if (lone.length === 1 && free.length === 1 && lone[0]?.whole === true && free[0]?.whole === true && lone[0].heading === free[0].heading) partner.set(lone[0], free[0]);
    const taken = new Set(partner.values());
    for (const step of run) {
      if ('gone' in step) {
        const now = partner.get(step.gone);
        paired.push(now !== undefined ? { changed: [step.gone, now] } : step);
      } else if (!('put' in step) || !taken.has(step.put)) paired.push(step);
    }
    start = end;
  }
  return paired;
}

/**
 * The steps of two maps, key by key, in the order of the map after. A key gone stands where it
 * stood before, after the keys that came before it then; between two keys of both, what is gone
 * comes before what is put in.
 */
function mapSteps(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>): Step<Entry>[] {
  const entry = (key: string, value: unknown): Entry => ({ text: yamlOf({ [key]: value }), same: JSON.stringify(value), whole: true });
  const keys = Object.keys(before);
  const steps: Step<Entry>[] = [];
  let put: Step<Entry>[] = [];
  let next = 0;
  /** The keys gone up to a place in the map before, then those put in since the last key of both. */
  const closeUpTo = (end: number) => {
    for (; next < end; next++) {
      const key = keys[next] as string;
      if (!Object.hasOwn(after, key)) steps.push({ gone: entry(key, before[key]) });
    }
    steps.push(...put);
    put = [];
  };
  for (const [key, value] of Object.entries(after)) {
    if (!Object.hasOwn(before, key)) {
      put.push({ put: entry(key, value) });
      continue;
    }
    closeUpTo(Math.max(next, keys.indexOf(key) + 1));
    const was = entry(key, before[key]);
    const now = entry(key, value);
    steps.push(was.same === now.same ? { same: now } : { changed: [was, now] });
  }
  closeUpTo(keys.length);
  return steps;
}

/** How a run of entries as before is said: "4 steps as before", in the name of the key where it is a plural, as `steps`; else "4 entries as before". */
export function asBeforeWords(count: number, key: string): string {
  const plural = /[^s]s$/.test(key);
  const word = plural ? (count === 1 ? key.slice(0, -1) : key) : count === 1 ? 'entry' : 'entries';
  return `${count} ${word} as before`;
}

/**
 * The entries of a key whose list or map the change writes anew, as the page shows them: each
 * that differs, with one entry as before at each side of it, and each other run of two or more
 * entries as before said in words. In a step list only executable steps count towards the two.
 * None where the two are not both lists or both maps.
 */
export function entriesBetween(key: string, before: unknown, after: unknown): Piece[] | undefined {
  const steps = Array.isArray(before) && Array.isArray(after) ? listSteps(before, after) : isMap(before) && isMap(after) ? mapSteps(before, after) : undefined;
  if (steps === undefined) return undefined;
  const differs = (at: number) => steps[at] !== undefined && !('same' in (steps[at] as Step<Entry>));
  const near = (at: number) => differs(at - 1) || differs(at) || differs(at + 1);
  const pieces: Piece[] = [];
  let quiet: Entry[] = [];
  const say = () => {
    const count = key === 'steps' ? quiet.filter((entry) => !entry.heading).length : quiet.length;
    if (count <= 1) quiet.forEach((entry) => pieces.push({ same: entry.text }));
    else pieces.push({ asBefore: asBeforeWords(count, key) });
    quiet = [];
  };
  steps.forEach((step, at) => {
    if ('same' in step && !near(at)) {
      quiet.push(step.same);
      return;
    }
    say();
    if ('same' in step) pieces.push({ same: step.same.text });
    else if ('changed' in step) pieces.push({ changed: linesBetween(step.changed[0].text, step.changed[1].text) });
    else if ('gone' in step) pieces.push({ gone: step.gone.text });
    else pieces.push({ put: step.put.text });
  });
  say();
  return pieces;
}

// ---- the model as it would be

/**
 * The answer as the model would be with an open change laid over it, for the pages under the
 * change: today's records without those it removes, with those it adds and updates as the check
 * read them there, in the order of their files; and what the check says of that model, its
 * problems, the walks of its scenarios and what each rule comes to. The changes and the reviews
 * stay as they are. None where the change is not laid: decided, or with an error of its own.
 */
export function asItWouldBe(answer: ModelAnswer, id: string): ModelAnswer | undefined;
export function asItWouldBe(answer: ModelRead, id: string): ModelRead | undefined;
export function asItWouldBe(answer: ModelRead, id: string): ModelRead | undefined {
  const laid = answer.laid?.find((each) => each.change === id);
  const change = answer.records.find((record) => record.kind === 'changes' && record.id === id);
  if (laid === undefined || change === undefined) return undefined;
  const written = new Set(writtenBy(change.fields).map((each) => `${each.path}.yaml`));
  const records = [...answer.records.filter((record) => !written.has(record.file)), ...laid.records].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { ...(answer.name !== undefined ? { name: answer.name } : {}), ...('folder' in answer ? { folder: answer.folder } : {}), records, problems: laid.problems, walks: laid.walks, ...(laid.walkSizes && { walkSizes: laid.walkSizes }), ...(laid.notWalked !== undefined ? { notWalked: laid.notWalked } : {}), rulings: laid.rulings };
}

/** What a change does to a record or a part of one: adds it, changes it or takes it out. */
export type Verb = 'add' | 'update' | 'remove';

/**
 * The scenarios a change touches, for its page: each it adds, updates or removes, in the order of
 * its body; then, by name, each with a step that runs a flow the change writes, and each that
 * enters a scenario so touched, straight or through others, which it changes with that flow or
 * that scenario though it does not write the scenario itself. `after` is the model as it would be.
 */
export function scenariosTouched(change: ModelRecord, after: Catalogue): { id: string; verb: Verb }[] {
  const written = writtenBy(change.fields);
  const own = written.filter((each) => each.folder === 'scenarios').map((each) => ({ id: each.id, verb: each.verb }));
  const runs = new Set([...own.map((each) => each.id), ...written.filter((each) => each.folder === 'flows').flatMap((each) => after.stepsOf(each.id).map((step) => step.scenario.id))]);
  // A scenario that enters a scenario the change touches is touched with it: its journeys walk the steps of that one.
  for (const id of runs) for (const step of after.stepsOf(id)) runs.add(step.scenario.id);
  const through = after.of('scenarios').filter((scenario) => runs.has(scenario.id) && !own.some((each) => each.id === scenario.id));
  return [...own, ...through.map((scenario) => ({ id: scenario.id, verb: 'update' as const }))];
}

/** The outcomes of a flow, as its page reads them: those its file writes, each by its id; where it writes none, one, `ok`, captioned by its name. */
export function outcomesOf(flow: Fields): [string, Record<string, unknown>][] {
  const outcomes = flow['outcomes'];
  if (!isMap(outcomes)) return [['ok', typeof flow['name'] === 'string' ? { name: flow['name'] } : {}]];
  return Object.entries(outcomes).map(([id, outcome]): [string, Record<string, unknown>] => [id, isMap(outcome) ? outcome : {}]);
}

/** An outcome of a flow as a change would make it: its id, what it holds, and what the change does to it; none where it is as before. */
export type OutcomeWritten = { id: string; fields: Record<string, unknown>; verb?: Verb };

/**
 * The outcomes of a flow as a change would make it, against the flow as it is: each it would have,
 * in its order, added where the flow has none of that id, changed where it holds anything else;
 * then each the change takes out, as it is. `before` is none for a flow the change adds, so each
 * of its outcomes is added.
 */
export function outcomesWritten(after: Fields, before: Fields | undefined): OutcomeWritten[] {
  const now = outcomesOf(after);
  const was = new Map(before === undefined ? [] : outcomesOf(before));
  const kept = new Set(now.map(([id]) => id));
  return [
    ...now.map(([id, fields]): OutcomeWritten => {
      const held = was.get(id);
      return { id, fields, ...(held === undefined ? { verb: 'add' as const } : canonical(held) !== canonical(fields) ? { verb: 'update' as const } : {}) };
    }),
    ...[...was].filter(([id]) => !kept.has(id)).map(([id, fields]): OutcomeWritten => ({ id, fields, verb: 'remove' })),
  ];
}
