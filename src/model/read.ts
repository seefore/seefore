import { isMap, isSeq, stringify } from 'yaml';
import type { DebtSite, Ruling, Laid, ModelRead, ModelRecord, Problem } from './answer.ts';
import { addressForm, layOver, names, partsOf, pathOf, writtenBy } from './change.ts';
import type { Written } from './change.ts';
import { compareModels } from './compare.ts';
import type { Difference } from './compare.ts';
import { asItWouldBe } from './diff.ts';
import { referencesOf } from './references.ts';
import { livePoint, reviewPoints } from './review.ts';
import { fileHasError, reviewDiagram, reviewTrace } from './review-evidence.ts';
import { changeMark } from './mark.ts';
import { checkModel, walkAndJudge } from './check.ts';
import type { Entry } from './check.ts';
import { connectionsOf, FOLDER_NAMES, NOUN, PREFIX, VERBS, folderOfId, idFits, ofModel } from './folders.ts';
import { idProblem } from './id.ts';
import { arrival, factOf, outcomesOf, pairs, placeKind, strings, whereFits } from './judge.ts';
import { START, capital, compareProblems, error, info, list, nearest, quote, some, warning } from './problem.ts';
import type { Position } from './problem.ts';
import { MarkerSchema, shapeFor } from './records.ts';
import { checkShape, dotted } from './shape.ts';
import { readYaml } from './yaml.ts';
import type { YamlFile } from './yaml.ts';

/** One YAML file of a model: its path from the model's folder, with `/`, and its text. */
export type SourceFile = { path: string; text: string };
export type Reference = { folder: string; files: readonly SourceFile[] };

/** The file at the top of a model's folder that marks it as one. */
export const MARKER_FILE = 'seefore.yaml';

/**
 * Reads a model from the texts of its files, holds it to every rule of `spec/`
 * that its records alone can break, walks each scenario and judges each rule of the team: a
 * record's error stops only the walks and the rules that need that record. Each open change is
 * laid over the model, and what the model would say with it, that it does not say today, is told
 * at the change. While the marker is missing or faulty no record is read, so a model of the
 * older format gets that one problem. A file that does not read still holds its id, and the
 * others are read all the same.
 */
export function readModel(files: readonly SourceFile[], against?: Reference): ModelRead {
  return readAll(files, against).model;
}

/**
 * What a model says, to be held against what it says after its files change: every problem of the
 * reading, and those that a record's error only withholds, the walk and the rules run all the same.
 */
export function problemsToCompare(files: readonly SourceFile[]): Problem[] {
  const { model, compared } = readAll(files);
  return [...model.problems, ...compared()];
}

/** A different version can define its own marker keys. Only its format is meaningful here. */
function otherFormat(format: unknown) {
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1 || format === 3) return undefined;
  const fix = format < 3
    ? 'Rewrite the earlier model for `format: 3`. List the Data on each operation, declare trigger inputs and make replies explicit. Changing the marker alone cannot convert the records. Save a report with the pinned older CLI and convert a copy for a format 3 baseline. See the migration checklist in `seefore guide flows`.'
    : `Upgrade Seefore to a version that reads format ${format}. Leave the model unchanged.`;
  return { message: `This model uses format ${format}. This Seefore reads format 3.`, fix };
}

/**
 * Why no record of a model can be read, where its marker is missing or unreadable: a
 * line for a command that writes, which refuses then; `so` says what the command cannot do. None
 * where the marker reads.
 */
export function markerFault(files: readonly SourceFile[], so: string): string | undefined {
  const marker = files.find((file) => file.path === MARKER_FILE);
  if (marker === undefined) return `there is no ${quote(MARKER_FILE)}, so this is no model`;
  const yaml = readYaml(MARKER_FILE, marker.text, 'The marker file', { notesIn: null });
  if (yaml.problems.length === 0) {
    const mismatch = otherFormat(yaml.map?.get('format'));
    if (mismatch) return `${mismatch.message} ${mismatch.fix} No record is read, so ${so}`;
    if (checkShape<unknown>(MARKER_FILE, yaml, MarkerSchema, 'the marker').problems.every((problem) => problem.rule !== 'marker-format')) return undefined;
  }
  return `${quote(MARKER_FILE)} does not read as format 3, so no record is read, and ${so}: mend it first`;
}

/** One file as it is read alone: its entry, none for a file where no record lies, and the problems of its own form. */
type FileRead = { entry?: Entry; problems: Problem[] };

/**
 * The files read so far, by path, each with the text it was read from and whether two files held
 * its id: a change laid over the model reads the files it does not write as they were read.
 */
type Cache = Map<string, { text: string; twice: boolean; read: FileRead }>;

/** The reading of a model, where its marker reads: the model, and what it says with nothing withheld, for a comparison. */
function readAll(files: readonly SourceFile[], against?: Reference): { model: ModelRead; compared: () => Problem[] } {
  const marker = files.find((file) => file.path === MARKER_FILE);
  if (marker === undefined) {
    const problems = [error(MARKER_FILE, START, 'marker-missing', `There is no ${quote(MARKER_FILE)} here, so this is not a seefore model.`, 'Add `seefore.yaml` with `format: 3` and `name`.')];
    return { model: { records: [], problems }, compared: () => [] };
  }
  const markerYaml = readYaml(MARKER_FILE, marker.text, 'The marker file', { notesIn: null });
  if (markerYaml.problems.length > 0) {
    const problems = markerYaml.problems.map(problem => ({
      ...problem, rule: 'marker-format',
      ...(problem.rule === 'yaml-empty' && { fix: 'Write `format: 3` and `name: Shop` on separate lines. Choose a name for your model.' }),
      ...(problem.rule === 'yaml-comment' && { fix: 'Remove the comment or quote the whole name if # belongs to it.' }),
    }));
    return { model: { records: [], problems }, compared: () => [] };
  }
  const marked = checkShape<unknown>(MARKER_FILE, markerYaml, MarkerSchema, 'the marker');
  const name: unknown = markerYaml.map?.get('name');
  const named = typeof name === 'string' && name.trim() !== '' ? { name } : {};
  const mismatch = otherFormat(markerYaml.map?.get('format'));
  const atFormat = marked.problems.find((problem) => problem.rule === 'marker-format' && problem.field === 'format');
  if (mismatch && atFormat) return { model: { ...named, records: [], problems: [{ ...atFormat, ...mismatch }] }, compared: () => [] };
  if (marked.problems.some((problem) => problem.rule === 'marker-format')) {
    const fix = 'Set `format: 3` and `name` of one line.';
    const problems = marked.problems.map(problem => problem.rule === 'marker-format' ? {
      ...problem, fix, ...(problem.field === 'format' && markerYaml.map?.has('format') && { message: 'The marker requires numeric `format: 3` without quotes.' }),
    } : problem);
    return { model: { ...named, records: [], problems }, compared: () => [] };
  }

  const cache: Cache = new Map();
  const { entries, problems, allRead } = readEntries(files, marked.problems, cache);
  const declared = declarations(entries, problems);
  const checked = checkModel(entries, allRead);
  problems.push(...checked.problems);
  // What the records alone say: the walk and the judging are held back by these, and by nothing they find themselves.
  const alone = [...problems];
  const walked = walkAndJudge(entries, alone);
  problems.push(...walked.problems);
  const before = [...problems];
  // What today's model says with nothing withheld: walked and judged again by force only where a record's error, or a cut walk, held something back.
  let forced: Problem[] | undefined;
  const compared = (): Problem[] => (forced ??= walked.withheld ? [...before, ...walkAndJudge(entries, alone, true).problems] : before);
  const changes = layChanges(files, entries, declared, alone, compared, cache, walked.rulings);
  problems.push(...changes.problems);
  if (against) problems.push(...againstFolder(against, declared, cache, walked.problems));
  const records: ModelRecord[] = entries.filter((entry) => entry.sound).map(({ folder, id, file, fields }) => ({ kind: folder, id, file, fields }));
  const model = { ...named, records, problems, ...walkResults(walked), laid: changes.laid, ...(checked.held !== undefined ? { held: checked.held } : {}) };
  checkEvidence(model, entries);
  problems.sort(compareProblems);
  return { model, compared };
}

/** Review evidence depends on the ordinary walks on each side. It cannot change which
 * records get walked, or be copied onto the proposal as an error against applying it. */
function checkEvidence(model: ModelRead, entries: readonly Entry[]): void {
  const records = (side: ModelRead) => new Map(side.records.map((r) => [r.id, r.fields]));
  let today: ReturnType<typeof records> | undefined;
  for (const review of model.records.filter((r) => r.kind === 'reviews')) {
    const points = reviewPoints(review).filter((p) => livePoint(p.status));
    if (!points.length) continue;
    // A readable change can lack a required field. It still identifies an open reading
    // and its mark, so Before evidence can be checked without an After preview.
    const change = entries.find((e) => e.folder === 'changes' && e.id === review.id.replace(/^review-/, 'change-'));
    if (!change?.read || change.fields.status !== undefined) continue;
    const entry = entries.find((e) => e.file === review.file)!;
    const report = review.fields.read === changeMark(change.fields) ? error : warning;
    const after = asItWouldBe(model, change.id);
    today ??= records(model);
    const proposed = after && records(after);
    for (const { id, about, show } of points) {
      // If the change cannot be laid, a missing address may depend on its additions.
      if (after && proposed) for (const [index, address] of about.entries()) {
        if (!addressForm(address) || names(proposed, address) || names(today, address)) continue;
        const [path, part] = address.split('#');
        const record = pathOf(path)!;
        if ((!proposed.has(record.id) && fileHasError(after.problems, record.id)) || (!today.has(record.id) && fileHasError(model.problems, record.id))) continue;
        const fields = proposed.get(record.id) ?? today.get(record.id);
        const close = fields ? undefined : nearest(record.id, [...proposed.keys(), ...today.keys()]);
        const parts = fields && partsOf(fields);
        const hint = parts && part ? ` Choose from ${list([...parts.outcomes, ...parts.steps, ...parts.ends])}.`
          : close ? ` The nearest ID is ${quote(close)}.` : '';
        const at = position(entry, `points.${id}.about[${index}]`);
        model.problems.push({
          ...report(review.file, at, 'review-about', `${quote(id)} refers to ${quote(address)}, missing before and after the change.`, 'Check the record path and any outcome, ending or step.' + hint),
          record: review.id, field: 'points',
        });
      }
      const side = show?.model ?? 'after';
      const source = side === 'before' ? model : after;
      if (!show || !source) continue;
      const result = show.kind === 'trace' ? reviewTrace(source, show) : reviewDiagram(source.records, show.focus, source.problems);
      if (!('problem' in result) || result.unavailable) continue;
      const at = position(entry, `points.${id}.show.${result.field}`);
      model.problems.push({
        ...report(review.file, at, 'review-show', `${quote(id)} (${side}): ${result.problem}`, 'Check the evidence on the selected side of the change.'),
        record: review.id, field: 'points',
      });
    }
  }
}

/** Keep the same results for the base and each preview. Omit empty optional maps. */
function walkResults({ walks, walkSizes, notWalked, rulings }: ReturnType<typeof walkAndJudge>) {
  return { walks, ...(Object.keys(walkSizes).length > 0 && { walkSizes }), ...(Object.keys(notWalked).length > 0 && { notWalked }), rulings };
}

/**
 * The entries of a model's files, past its marker, and the problems of their own form, `first`
 * before them; `allRead` is whether every record's file read as YAML. A file the cache holds with
 * the same text is not read again.
 */
function readEntries(files: readonly SourceFile[], first: readonly Problem[], cache: Cache): { entries: Entry[]; problems: Problem[]; allRead: boolean } {
  const problems: Problem[] = [...first];
  const entries: Entry[] = [];
  const sorted = [...files].filter((file) => file.path !== MARKER_FILE).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  // How many files of the folders hold an id: the command that renames one of two names it by its path.
  const holders = holdersOf(sorted);
  let allRead = true;
  for (const file of sorted) {
    const twice = (holders.get(idOf(file.path) ?? '') ?? 0) > 1;
    const hit = cache.get(file.path);
    const one = hit !== undefined && hit.text === file.text && hit.twice === twice ? hit.read : readFile(file, twice);
    cache.set(file.path, { text: file.text, twice, read: one });
    problems.push(...one.problems);
    if (one.entry === undefined) continue;
    entries.push(one.entry);
    if (!one.entry.read) allRead = false;
  }
  return { entries, problems, allRead };
}

/** The id a file holds, where it lies directly in a folder of the model and is YAML: the name of the file. */
function idOf(path: string): string | undefined {
  const [folder = '', name = '', ...rest] = path.split('/');
  return rest.length === 0 && FOLDER_NAMES.includes(folder) && name.endsWith('.yaml') ? name.slice(0, -'.yaml'.length) : undefined;
}

/** Even an unreadable file holds its id. */
function holdersOf(files: readonly SourceFile[]): Map<string, number> {
  const holders = new Map<string, number>();
  for (const file of files) {
    const id = idOf(file.path);
    if (id !== undefined) holders.set(id, (holders.get(id) ?? 0) + 1);
  }
  return holders;
}

/** Check the form of records affected by a rename without walking the model. */
export function recordsToMark(files: readonly SourceFile[], paths: ReadonlySet<string>): Map<string, Entry['fields']> {
  const holders = holdersOf(files);
  const records = new Map<string, Entry['fields']>();
  for (const file of files) {
    if (!paths.has(file.path) || holders.get(idOf(file.path) ?? '') !== 1) continue;
    const entry = readFile(file, false).entry;
    if (entry?.sound && idFits(entry.folder, entry.id)) records.set(file.path, entry.fields);
  }
  return records;
}

/**
 * One file of the model, read alone: a file that lies where no record does is told so; a record's
 * file is read as YAML and held against its shape. A record whose id does not fit its folder is
 * read all the same, and what names it is not told as unknown; a file that does not read still
 * holds its id. `twice`: another file holds the id too.
 */
function readFile(file: SourceFile, twice: boolean): FileRead {
  const parts = file.path.split('/');
  const folder = parts[0] as string;
  const name = parts[1] ?? '';
  if (parts.length === 2 && FOLDER_NAMES.includes(folder) && name.endsWith('.yml'))
    return { problems: [error(file.path, START, 'unknown-folder', 'A record needs the `.yaml` extension.', `Rename it to ${quote(file.path.slice(0, -4) + '.yaml')}.`)] };
  if (parts.length !== 2 || !FOLDER_NAMES.includes(folder) || !name.endsWith('.yaml'))
    return { problems: [error(file.path, START, 'unknown-folder', `seefore reads no file here: a record is \`<folder>/<id>.yaml\`, in one of the folders ${list([...FOLDER_NAMES])}.`, 'Move the record to the folder of its type, or remove it.')] };
  const id = name.slice(0, -'.yaml'.length);
  const yaml = readYaml(file.path, file.text, 'A record');
  const entry: Entry = { id, folder, file: file.path, read: false, sound: false, fields: {}, at: new Map(), keys: new Map() };
  const problems: Problem[] = [];
  if (!idFits(folder, id)) problems.push({ ...idFault(folder, id, twice), record: id });
  problems.push(...yaml.problems.map((problem) => ({ ...problem, rule: 'yaml-strict', record: id })));
  if (!yaml.doc || !yaml.map) return { entry, problems };
  entry.read = true;
  entry.fields = yaml.doc.toJS() as Record<string, unknown>;
  Object.assign(entry, placesOf(yaml));
  const shape = checkShape(file.path, yaml, shapeFor(folder, entry.fields) as never, NOUN[folder] as string);
  for (const problem of shape.problems) {
    if (folder === 'flows' && problem.rule === 'unknown-key' && problem.field === 'data') {
      problems.push({ ...problem, record: id, rule: 'flow-data', fix: 'List the Data on each operation instead.' });
    } else problems.push({ ...problem, record: id });
  }
  entry.sound = yaml.problems.length === 0 && shape.problems.length === 0;
  return { entry, problems };
}

/**
 * `<type>-id`: an id that does not fit its folder, with the mend. An id of good form is renamed by
 * `seefore rename`, which gives it its folder's word; one that bears another folder's word may be
 * a file in the wrong folder. `twice`: two files hold the id, so the command names it by its path.
 * A change and a review keep their ids, and an id of bad form is no id the command takes: their
 * files are renamed by hand.
 */
function idFault(folder: string, id: string, twice: boolean): Problem {
  const word = PREFIX[folder] as string;
  const file = `${folder}/${id}.yaml`;
  const other = folderOfId(id);
  const by = (fix: string) => error(file, START, `${word}-id`, said, fix);
  const said =
    other !== undefined && other !== folder
      ? `The id ${quote(id)} begins with ${quote(`${PREFIX[other] as string}-`)}, the word of ${quote(`${other}/`)}, and the file is in ${quote(`${folder}/`)}: an id there is ${quote(`${word}-<name>`)}.`
      : `The id ${quote(id)} does not fit ${quote(`${folder}/`)}: an id there is ${quote(`${word}-<name>`)}, in lowercase words of letters and digits joined by hyphens, at most 80 characters.`;
  if (!ofModel(folder) || idProblem(id) !== undefined) return by(`Rename the file to \`${word}-<name>.yaml\`.`);
  const old = twice ? `${folder}/${id}` : id;
  if (id === word) return by(`Give it a name after the word: run \`seefore rename ${old} ${word}-<name>\`.`);
  if (other !== undefined && other !== folder) return by(`If it is ${NOUN[folder] as string}, run \`seefore rename ${old} ${word}-${id}\`. If it is ${NOUN[other] as string}, move the file to \`${other}/\`.`);
  return by(`Run \`seefore rename ${old} ${word}-${id}\`: it renames the file and every place that names it.`);
}

/** What makes two problems one: the check that found it, its file, and what it names, which its message says. */
const sameAs = (problem: Problem): string => `${problem.rule}\n${problem.file}\n${problem.message}`;

const OPERATIONS = VERBS;
const COMPARED: Record<string, readonly string[]> = { scenarios: ['ends', 'trigger', 'init', 'steps'], rules: ['debt'], connections: ['data', 'to', 'from'], flows: [...OPERATIONS, 'outcomes'] };

/** Take only file and form faults, before checking references. A bad actor or technology
 * does not prevent us from resolving an operation. Unreadable records still hold their IDs. */
function declarations(entries: readonly Entry[], problems: readonly Problem[]) {
  const byId = new Map(entries.filter((entry) => Object.hasOwn(COMPARED, entry.folder)).map((entry) => [entry.id, entry]));
  const faults = new Map<string, Problem>();
  for (const p of problems) {
    const [folder] = p.file.split('/');
    if (p.severity !== 'error' || !ofModel(folder)) continue;
    const id = p.record ?? p.file.split('/').pop()!.replace(/\.ya?ml$/, '');
    if (!Object.hasOwn(COMPARED, folder) && !Object.hasOwn(COMPARED, folderOfId(id) ?? '')) continue;
    // A second file holding this ID leaves even the identity of a removed rule ambiguous.
    if (byId.has(id) && byId.get(id)?.file !== p.file) byId.delete(id);
    if (!faults.has(id)) faults.set(id, p);
  }
  return { byId, faults };
}

type Declarations = ReturnType<typeof declarations>;

/** A rule's contents are immaterial when its file is gone. A faulty replacement still holds the ID. */
function removedRule(id: string, before: Declarations, after: Declarations): boolean {
  return before.byId.get(id)?.folder === 'rules' && idFits('rules', id) && !after.byId.has(id) && !after.faults.has(id);
}

function differences(before: Declarations, after: Declarations, findings: readonly Problem[]): Difference[] {
  const available = (side: Declarations) => {
    const records = new Map<string, Entry['fields']>();
    for (const [id, entry] of side.byId) {
      // Resolve connections only where the flow uses them. For other declarations,
      // keep an unreadable record out of both sides so it cannot look deleted.
      const blocked = entry.folder === 'connections' ? side.faults.has(id) : before.faults.has(id) || after.faults.has(id);
      if (blocked && !removedRule(id, before, after)) continue;
      records.set(id, entry.fields);
    }
    return records;
  };
  const older = available(before);
  const changes = compareModels(older, available(after));
  // Explain ID-based matches once per removed record, without inferring a rename.
  const explained = new Set<string>();
  for (const diff of changes) {
    if (after.byId.has(diff.id) || explained.has(diff.id)) continue;
    explained.add(diff.id);
    const added = [...after.byId.values()].filter(e => e.folder === before.byId.get(diff.id)?.folder && !before.byId.has(e.id));
    if (added.length) diff.message += ` Added ${some(added.map(e => e.id))}. Records match by ID, so a rename also reports a removal.`;
  }
  for (const p of findings) {
    if (p.rule !== 'rule-looks-at-nothing' || !p.record) continue;
    const rule = after.byId.get(p.record)?.fields;
    if (!rule?.must) continue;
    const removed = changes.filter(({ id, lost }) => {
      if (!lost) return false;
      const flow = older.get(id)!;
      if (rule.kind === 'place') return arrival(older, flow, rule, undefined, [lost]).size > 0;
      if (rule.kind !== 'state' || placeKind(strings(rule.at)[0]) === 'reach') return false;
      const fact = factOf(rule.change);
      if (!lost.data.includes(fact.split('.')[0])) return false;
      // Judge the removed operation alone so a sibling write cannot take the blame.
      const single = { at: flow.at, [lost.verb]: { [lost.connection]: lost.data } };
      return outcomesOf(flow).some(([outcome, result]) => whereFits(older, single, rule, undefined, outcome)
        && pairs(result.set).some(([key, tags]) => key === fact && (rule.to === undefined || strings(rule.to).includes(tags[0]))));
    });
    if (removed.length) p.fix += ` Compare the removed operations: ${removed.map(d => quote(d.id + '.' + d.lost!.verb + '.' + d.lost!.connection)).join(', ')}.`;
  }
  return changes;
}

const CONFIRM = 'Confirm this change was intended, or restore the previous declaration.';

/** An edited key, or the nearest surviving parent if the edit removed the key itself. */
function position(entry: Entry, field: string): Position {
  for (;;) {
    const at = entry.keys.get(field) ?? entry.at.get(field);
    if (at) return at;
    const dot = field.lastIndexOf('.');
    if (dot < 0) return START;
    field = field.slice(0, dot);
  }
}

/** A reference contributes declarations only. Its proposals, reviews and walk results do not enter today's check. */
function againstFolder(reference: Reference, after: Declarations, cache: Cache, findings: Problem[]): Problem[] {
  const source = `Against ${quote(reference.folder)}`;
  const broken = markerFault(reference.files, 'comparison is incomplete');
  if (broken) return [error(MARKER_FILE, START, 'change-incomplete', `Cannot compare with ${quote(reference.folder)}. ${capital(broken)}.`, 'Choose a readable model folder with a format 3 marker.')];
  const base = readEntries(reference.files.filter((file) => ofModel(file.path.split('/')[0])), [], cache);
  const before = declarations(base.entries, base.problems);
  const diffs = differences(before, after, findings);
  const affected = (id: string) => {
    const flows = diffs.filter((d) => d.rule === 'change-incomplete' && d.connection === id).map((d) => d.id);
    return flows.length ? `${quote(id)} used by ${some(flows)}` : quote(id);
  };
  const out: Problem[] = [];
  for (const [id, p] of before.faults) {
    if (removedRule(id, before, after)) continue;
    out.push(error(MARKER_FILE, START, 'change-incomplete', `${source}, comparison is incomplete for ${affected(id)} at ${p.file}:${p.line}:${p.column}. ${p.message}`, 'Mend the reference or choose a different model folder.'));
  }
  for (const [id, p] of after.faults) {
    out.push(info(p.file, p, 'change-incomplete', `${source}, comparison is incomplete for ${affected(id)}.`, 'Mend this declaration and check again.'));
  }
  for (const diff of diffs) {
    const id = diff.connection ?? diff.id;
    if (diff.rule === 'change-incomplete') {
      if ((diff.missing === 'before' ? before : after).faults.has(id)) continue;
      const current = after.byId.get(diff.id);
      const message = `${diff.message} (compared with ${quote(reference.folder)})`;
      if (current && diff.missing === 'after') out.push({ ...info(current.file, position(current, diff.field), diff.rule, message, 'Mend the connection reference.'), record: diff.id, field: diff.field });
      else out.push(error(MARKER_FILE, START, diff.rule, message, 'Mend the reference or choose a different model folder.'));
      continue;
    }
    const entry = after.byId.get(id);
    const file = entry?.file ?? MARKER_FILE;
    const at = entry ? position(entry, diff.field) : START;
    const path = entry ? '' : `The file ${quote(before.byId.get(id)!.file)} is gone. `;
    const message = `${path}${diff.message} (compared with ${quote(reference.folder)})`;
    out.push({ ...warning(file, at, diff.rule, message, CONFIRM), record: id, ...(entry ? { field: diff.field.split('.')[0] } : {}) });
  }
  return out;
}

/** A malformed flow can still tell us which connection edit it cannot be checked against. */
function skippedCallers(connection: string, before: Declarations, after: Declarations): string[] {
  const faulty = new Set([...before.faults.keys(), ...after.faults.keys()]);
  const uses = (flow: Entry | undefined) => flow?.folder === 'flows' && OPERATIONS.some((verb) => connectionsOf(flow.fields[verb]).includes(connection));
  return [...faulty].filter((id) => uses(before.byId.get(id)) || uses(after.byId.get(id)));
}

/** Point at the edit that caused the loss, even when it was a connection used by an untouched flow. */
function proposalProblems(change: Entry, writes: Written[], before: Declarations, after?: Declarations, findings: Problem[] = []): Problem[] {
  const out: Problem[] = [];
  const diffs = after ? differences(before, after, findings) : [];
  const edits = new Map(writes.map((write) => [write.id, write]));
  const keyOf = ({ verb, path }: Written) => verb === 'remove' && Array.isArray(change.fields.remove) ? `remove[${change.fields.remove.indexOf(path)}]` : `${verb}.${path}`;
  const editedKey = (edit: Written, fields: readonly string[]) => {
    const key = keyOf(edit);
    if (edit.verb === 'remove') return key;
    return fields.map((name) => `${key}.${name}`).find((path) => change.keys.has(path));
  };
  const reported = new Set<string>();
  for (const edit of edits.values()) {
    const { id, folder, verb } = edit;
    const key = keyOf(edit);
    // Keep the existing warning for any rule edit, unless the comparison already explains it.
    if (folder === 'rules' && verb !== 'add' && (!after || after.faults.has(id)) && !diffs.some((diff) => diff.id === id)) {
      const message = `The change ${verb === 'update' ? 'updates' : 'removes'} the rule ${quote(id)}.`;
      out.push({ ...warning(change.file, position(change, key), 'change-rule', message, CONFIRM), record: change.id, field: verb });
    }
    if (!after || (folder === 'rules' && verb === 'remove') || (verb === 'add' && folder !== 'rules')) continue;
    const field = editedKey(edit, COMPARED[folder] ?? []);
    if (!field) continue;
    const callers = folder === 'connections' ? skippedCallers(id, before, after) : [];
    if (!before.faults.has(id) && !after.faults.has(id) && !callers.length) continue;
    reported.add(id);
    const affected = callers.length ? `${some(callers)} on ${quote(id)}` : quote(id);
    out.push({ ...info(change.file, position(change, field), 'change-incomplete', `Comparison is incomplete for ${affected}.`, 'Check the declaration in the model and in this change.'), record: change.id, field: verb });
  }
  for (const diff of diffs) {
    if (diff.rule === 'change-incomplete') {
      if (reported.has(diff.connection)) continue;
      const flow = edits.get(diff.id);
      const connection = edits.get(diff.connection);
      const via = connection && editedKey(connection, COMPARED.connections);
      const field = via ?? (flow && editedKey(flow, [diff.field, 'outcomes']));
      if (field) out.push({ ...info(change.file, position(change, field), diff.rule, diff.message, 'Mend the connection reference.'), record: change.id, field: via ? connection?.verb : flow?.verb });
      continue;
    }
    const edit = edits.get(diff.connection ?? diff.id) ?? edits.get(diff.id);
    const at = edit ? position(change, `${keyOf(edit)}.${diff.field}`) : START;
    out.push({ ...warning(change.file, at, diff.rule, diff.message, CONFIRM), record: change.id, field: edit?.verb });
  }
  return out;
}

/**
 * Each open change with no error of its own, laid over the model: the files the model would have
 * with it are read whole, checked, walked and judged, and what that reading says that today's
 * model does not is told at the change, at the line of the record in it, as "With this change,
 * `path`: …". A forced walk of today's model keeps a change that mends an error from being
 * blamed for what the walk it frees finds. On the proposed side, readLaid keeps findings
 * about unoffered outcomes only when the ordinary walk establishes them.
 * That a rule is not judged, or a scenario not walked, is not told again: what keeps it back is
 * told itself. A change is held alone, so two open changes may add one record. Each change laid
 * keeps the records it adds and updates as read there, and the problems, the walks and the
 * rulings of that model as the check reads it, with nothing forced. `today` gives what the model
 * says today with nothing withheld; `cache` the files read so far.
 */
function layChanges(files: readonly SourceFile[], entries: readonly Entry[], before: Declarations, problems: readonly Problem[], today: () => readonly Problem[], cache: Cache, baseline: Record<string, Ruling>): { problems: Problem[]; laid: Laid[] } {
  const faulty = new Set(problems.filter((problem) => problem.severity === 'error').map((problem) => problem.file));
  const open = entries.filter((entry) => entry.folder === 'changes' && entry.sound && entry.fields['status'] === undefined);
  if (open.length === 0) return { problems: [], laid: [] };
  const said = new Set(today().map(sameAs));
  const records = new Map(entries.filter((entry) => entry.read && ofModel(entry.folder)).map((entry) => [entry.id, entry.fields]));
  // A record whose file does not read has no fields to update: its file stays as it is.
  const unread = new Set(entries.filter((entry) => !entry.read).map((entry) => entry.file));
  const model = files.filter((file) => !file.path.startsWith('changes/') && !file.path.startsWith('reviews/'));
  // A change cannot edit the marker. Keep its diagnostics when reading each proposed model.
  const markerProblems = problems.filter((problem) => problem.file === MARKER_FILE);
  const told: Problem[] = [];
  const laid: Laid[] = [];
  for (const change of open) {
    const writesOfChange = writtenBy(change.fields);
    if (faulty.has(change.file)) {
      told.push(...proposalProblems(change, writesOfChange, before));
      continue;
    }
    const written = writesOfChange.filter((each) => !(each.verb === 'update' && unread.has(`${each.path}.yaml`)));
    const after = layOver(records, change.fields);
    const gone = new Set(written.map((each) => `${each.path}.yaml`));
    const kept = written.filter((each) => each.verb !== 'remove');
    const read = readLaid([
      ...model.filter((file) => !gone.has(file.path)),
      ...kept.map((each) => ({ path: `${each.path}.yaml`, text: stringify(after.get(each.id), { lineWidth: 0, aliasDuplicateObjects: false }) })),
    ], markerProblems, cache);
    told.push(...proposalProblems(change, writesOfChange, before, read.declarations, [...new Set([...read.problems, ...read.compared])]));
    for (const problem of new Set([...read.problems, ...read.compared])) {
      if (problem.examples) problem.examples = problem.examples.map(e => ({ ...e, model: 'after', change: change.id }));
    }
    // Compare observed sites only on the two ordinary walks already made for this proposal.
    const siteKey = (site: DebtSite) => JSON.stringify([site.id, site.from, site.to, site.example?.scenario, site.example?.step, site.example?.ending]);
    for (const [id, ruling] of Object.entries(read.results.rulings)) {
      if (!ruling.debtSites) continue;
      const previous = new Set(baseline[id]?.debtSites?.map(siteKey));
      for (const site of ruling.debtSites) {
        if (!previous.has(siteKey(site))) site.added = true;
        if (site.example) site.example = { ...site.example, model: 'after', change: change.id };
      }
    }
    const ordinary = new Set(read.problems.map(sameAs));
    for (const p of read.problems) {
      const edit = kept.find(item => p.file === item.path + '.yaml');
      if (!edit) continue;
      const key = `${edit.verb}.${edit.path}`;
      const exact = p.field && change.keys.get(`${key}.${p.field}`);
      // Leave faults on untouched fields of an existing record at their source.
      if (edit.verb === 'update' && p.field && !exact) {
        const original = entries.find(entry => entry.file === p.file);
        Object.assign(p, original?.keys.get(p.field) ?? original?.at.get(p.field));
        continue;
      }
      p.proposal = { file: change.file, ...(exact || change.keys.get(key) || START), field: edit.verb, record: change.id };
    }
    const reported = new Set<string>();
    for (const found of read.compared) {
      if (found.rule === 'rule-not-judged' || found.rule === 'scenario-not-walked' || said.has(sameAs(found))) continue;
      if (found.severity === 'error') reported.add(found.file);
      // At the key at fault where the change writes it, else at the line that names the record in the change; what the change does not write is told at what it takes away, or at its body.
      const record = kept.find((each) => `${each.path}.yaml` === found.file);
      const key = record === undefined ? undefined : `${record.verb}.${record.path}`;
      const place = key !== undefined ? ((found.field !== undefined ? change.keys.get(`${key}.${found.field}`) : undefined) ?? change.keys.get(key)) : ['remove', 'update', 'add'].map((verb) => change.keys.get(verb)).find((at) => at !== undefined);
      const make = found.severity === 'error' ? error : found.severity === 'warning' ? warning : info;
      const field = record?.verb ?? ['remove', 'update', 'add'].find((verb) => change.fields[verb] !== undefined);
      const forced = !ordinary.has(sameAs(found));
      told.push({ ...make(change.file, place ?? START, found.rule, `${forced ? 'Comparison only (forced walk). ' : ''}With this change, ${quote(found.file.replace(/\.yaml$/, ''))}: ${found.message}`, found.fix), ...(forced ? { comparisonOnly: true as const } : found.examples && { examples: found.examples }), record: change.id, ...(field !== undefined ? { field } : {}) });
    }
    // A surviving host or other typed reference can be invalid both before
    // and after removal. Check the projection, without other drafts or reviews.
    const removed = new Map(written.filter(edit => edit.verb === 'remove').map(edit => [edit.id, edit]));
    if (removed.size) for (const record of read.entries) {
      if (!record.read || reported.has(record.file)) continue;
      for (const ref of referencesOf(record.folder, record.fields)) {
        const target = removed.get(ref.id);
        if (!target || !ref.kinds.includes(target.folder)) continue;
        const index = strings(change.fields.remove).indexOf(target.path);
        const at = position(change, `remove[${index}]`);
        told.push({ ...error(change.file, at, 'change-no-record',
          `Cannot remove ${quote(target.path)}. ${quote(record.file)} still names it at ${quote(dotted(ref.path))}.`,
          'Update or remove the referring record in this proposal.'), record: change.id, field: 'remove' });
      }
    }
    // What the change writes, as the check read it there, and what the check says of the model as it would be, for the pages under the change.
    const writes = new Set(kept.map((each) => `${each.path}.yaml`));
    laid.push({ change: change.id, records: read.records.filter((each) => writes.has(each.file)), problems: read.problems, ...read.results });
  }
  return { problems: told, laid };
}

/**
 * The files of the model with a change laid over them, read, checked, walked and judged, with no
 * change and no review among them: its records, every problem it has, what the walk of each
 * scenario came to, the scenarios not walked, and what each rule comes to, as the check reads a
 * model. For `compared`, repeat a withheld walk or judging by force. Only the ordinary walk
 * can establish that no caller offers an outcome in the proposed model.
 */
function readLaid(files: readonly SourceFile[], markerProblems: readonly Problem[], cache: Cache): { entries: Entry[]; declarations: Declarations; records: ModelRecord[]; problems: Problem[]; compared: Problem[]; results: ReturnType<typeof walkResults> } {
  const { entries, problems, allRead } = readEntries(files, markerProblems, cache);
  const declared = declarations(entries, problems);
  problems.push(...checkModel(entries, allRead).problems);
  const walked = walkAndJudge(entries, problems);
  const findings = walked.withheld
    ? [
        ...walkAndJudge(entries, problems, true).problems.filter((p) => p.rule !== 'outcome-never-offered'),
        ...walked.problems.filter((p) => p.rule === 'outcome-never-offered'),
      ]
    : walked.problems;
  const compared = [...problems, ...findings].sort(compareProblems);
  problems.push(...walked.problems);
  return { entries, declarations: declared, records: entries.filter((entry) => entry.sound).map(({ folder, id, file, fields }) => ({ kind: folder, id, file, fields })), problems: problems.sort(compareProblems), compared, results: walkResults(walked) };
}

/**
 * Where each field of a file is written, each item of a list, as `via[1]`, and each value inside
 * a mapping, as `steps[2].flow` and `outcomes.ok.set`; and, apart, where each key is written.
 */
function placesOf(yaml: YamlFile): { at: Map<string, Position>; keys: Map<string, Position> } {
  const at = new Map<string, Position>();
  const keys = new Map<string, Position>();
  const walk = (node: unknown, path: (string | number)[]): void => {
    // A key with no value keeps the place of its key.
    if (path.length > 0 && node !== null && node !== undefined) at.set(dotted(path), yaml.at(node));
    if (isMap(node)) {
      for (const pair of node.items) {
        const key = String((pair.key as { value?: unknown }).value);
        at.set(dotted([...path, key]), yaml.at(pair.key));
        keys.set(dotted([...path, key]), yaml.at(pair.key));
        walk(pair.value, [...path, key]);
      }
    } else if (isSeq(node)) node.items.forEach((item, index) => walk(item, [...path, index]));
  };
  if (yaml.map) walk(yaml.map, []);
  return { at, keys };
}
