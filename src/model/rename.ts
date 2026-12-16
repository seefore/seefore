import { isMap, isScalar, isSeq } from 'yaml';
import type { Document, Scalar, YAMLMap } from 'yaml';
import { baseMark, baseTargets, baseValue } from './change.ts';
import { FOLDER_NAMES, PREFIX, folderOfId, ofModel } from './folders.ts';
import { idProblem } from './id.ts';
import { changeMark } from './mark.ts';
import { list, nearest, quote } from './problem.ts';
import { markerFault, recordsToMark } from './read.ts';
import type { SourceFile } from './read.ts';
import { referencesOf } from './references.ts';
import { parseText } from './yaml.ts';

/**
 * `seefore rename`: records renamed in the texts of a model's files. Each place that names a
 * record is found by `referencesOf`, which knows every key that holds an id, and
 * by the paths of changes and the addresses of reviews; there only the id's own characters
 * change. A file is never written anew from its parsed form, so its comments, quotes, order and
 * layout stay. A flow's id is the id of each step that runs it and has none of its own, and a
 * scenario's of each step that enters it, so a review's address of such a step follows the record. A review whose `read` was the mark of its
 * change takes the change's new mark. Pure: files in, files out.
 */

/** One line of a rename: `old` is an id or `folder/id`, `new` an id whose first word says its folder. `line` is its line in a list. */
export type Rename = { old: string; new: string; line?: number };

/** What a rename did. */
export type RenameAccount = {
  /** Each record renamed: by a line of the list, or with its end, which `follows` names. */
  renamed: { old: string; new: string; follows?: string }[];
  /** Each file moved or rewritten: its path before and after, and how many places in it were rewritten. */
  files: { from: string; to: string; places: number }[];
  /** Each connection that names a renamed end in its id and was left as it is, with what it would have been and why not. */
  left: { id: string; would: string; why: string }[];
  /** Each place left as it is because two records have its id and it cannot be told which it names. */
  unsure: { file: string; line: number; id: string }[];
  /** Each line where an old id stands in backticks, as prose does: left as it is. */
  prose: { file: string; line: number; text: string }[];
};

export type Renamed = { files: SourceFile[]; account: RenameAccount };
export type Refused = { refusals: string[] };

/** A record of the model: its folder and id, its own file, or none when only a change adds it. */
type Claim = { folder: string; id: string; file?: string; added: string[] };

/** A record to rename: who it is today, and its new id and folder. */
type Target = { old: string; new: string; folder: string; newFolder: string; file?: string; follows?: string };

/** One place to rewrite in a file: the characters from `start` to `end` become `text`. */
type Edit = { start: number; end: number; text: string };

const pathOf = (folder: string, id: string): string => `${folder}/${id}`;

/** Reads a list of renames: one `old new` on a line, blank lines left out. */
export function readRenames(text: string): Rename[] | Refused {
  const renames: Rename[] = [];
  const refusals: string[] = [];
  text.split(/\r?\n|\r/).forEach((written, index) => {
    const words = written.trim().split(/\s+/).filter((word) => word !== '');
    if (words.length === 0) return;
    if (words.length !== 2) refusals.push(`Line ${index + 1} of the list holds ${words.length === 1 ? 'one word' : `${words.length} words`}. A line holds the old id and the new, as \`app-api app-orders\`.`);
    else renames.push({ old: words[0] as string, new: words[1] as string, line: index + 1 });
  });
  if (refusals.length > 0) return { refusals };
  if (renames.length === 0) return { refusals: ['The list holds no line. A line holds the old id and the new, as `app-api app-orders`.'] };
  return renames;
}

/**
 * Renames records in a model's files. All lines are done as one, so `a b` with `b c` is no clash.
 * Gives the files as they would be, all of them, and an account of what was done; or the
 * refusals, and then nothing is done.
 */
export function renameRecords(files: readonly SourceFile[], renames: readonly Rename[]): Renamed | Refused {
  if (renames.length === 0) return { refusals: ['Nothing is named to rename.'] };
  // A model whose marker does not say format 3 is not read: what names a record there is not known, and a rename would leave it naming the old id.
  const unread = markerFault(files, 'what names a record is not known');
  if (unread !== undefined) return { refusals: [`${unread.charAt(0).toUpperCase()}${unread.slice(1)}.`] };
  const refusals: string[] = [];
  const { known, docs, ruleKinds } = recordDocuments(files);

  // ---- the records of the model: each file of its folders, and each that a change adds
  const claims = new Map<string, Claim[]>();
  const claim = (folder: string, id: string, file: string | undefined, change: string | undefined) => {
    const all = claims.get(id) ?? [];
    let found = all.find((each) => each.folder === folder);
    if (found === undefined) all.push((found = { folder, id, added: [] }));
    if (file !== undefined) found.file = file;
    if (change !== undefined) found.added.push(change);
    claims.set(id, all);
  };
  const changeIds = new Set<string>();
  for (const file of known) {
    if (ofModel(file.folder) && idProblem(file.id) === undefined) claim(file.folder, file.id, file.path, undefined);
    if (file.folder !== 'changes') continue;
    changeIds.add(file.id);
    const add = docs.get(file.path)?.get('add', true);
    if (isMap(add))
      for (const pair of add.items) {
        const path = splitPath(isScalar(pair.key) ? String(pair.key.value) : '');
        if (path !== undefined && ofModel(path.folder) && FOLDER_NAMES.includes(path.folder) && idProblem(path.id) === undefined) claim(path.folder, path.id, undefined, file.path);
      }
  }
  const claimsOf = (id: string): Claim[] => claims.get(id) ?? [];
  const where = (each: Claim): string => (each.file !== undefined ? quote(each.file) : `${quote(pathOf(each.folder, each.id))}, which ${list(each.added)} ${each.added.length === 1 ? 'adds' : 'add'}`);
  const among = (claimed: readonly Claim[]): string => joined(claimed.map(where));

  // ---- each line: the record it names, and its new id
  const targets: Target[] = [];
  for (const rename of renames) {
    const at = rename.line !== undefined ? `Line ${rename.line} of the list: ` : '';
    const path = rename.old.includes('/') ? splitPath(rename.old) : undefined;
    const folder = path?.folder;
    const id = path?.id ?? rename.old;
    if (folder === 'changes' || folder === 'reviews' || (folder === undefined && claimsOf(id).length === 0 && (changeIds.has(id) || id.startsWith('review-')))) {
      refusals.push(`${at}${quote(rename.old)} names ${folder === 'reviews' || id.startsWith('review-') ? 'a review' : 'a change'}. \`rename\` renames records of the model; a change and its review keep their id.`);
      continue;
    }
    const found = claimsOf(id).filter((each) => folder === undefined || each.folder === folder);
    if (found.length === 0) {
      const close = nearest(id, [...claims.keys()]);
      refusals.push(`${at}${quote(rename.old)} names no record: no file of the model has that id, and no change adds it.${close !== undefined ? ` The nearest id is ${quote(close)}.` : ''}`);
      continue;
    }
    if (found.length > 1) {
      refusals.push(`${at}${quote(id)} is the id of ${found.length} records: ${among(found)}. Say which one, as ${quote(pathOf((found[0] as Claim).folder, id))}.`);
      continue;
    }
    const wrong = idProblem(rename.new);
    const newFolder = folderOfId(rename.new);
    const record = found[0] as Claim;
    if (wrong !== undefined) refusals.push(`${at}${wrong}`);
    else if (newFolder === undefined || !ofModel(newFolder))
      refusals.push(
        `${at}${quote(rename.new)} does not begin with the word of a folder of the model, so it does not say its kind. Begin it with ${list(
          FOLDER_NAMES.filter(ofModel).map((each) => `${PREFIX[each] as string}-`),
        )}, as ${quote(`${PREFIX[record.folder] ?? 'app'}-${rename.new}`)}.`,
      );
    else if (newFolder !== record.folder)
      refusals.push(`${at}${quote(id)} belongs to ${quote(record.folder)}, but ${quote(rename.new)} belongs to ${quote(newFolder)}. A rename must keep the record in its folder. Use an id starting with ${quote(PREFIX[record.folder] + '-')}.`);
    else if (rename.new === id) refusals.push(`${at}${quote(id)} is its id already, so there is nothing to rename.`);
    else targets.push({ old: id, new: rename.new, folder: record.folder, newFolder, ...(record.file !== undefined ? { file: record.file } : {}) });
  }
  const byPath = new Map<string, Target>();
  const byNew = new Map<string, Target>();
  for (const target of targets) {
    const path = pathOf(target.folder, target.old);
    const before = byPath.get(path);
    if (before !== undefined) refusals.push(`${quote(path)} is renamed twice in the list: to ${quote(before.new)} and to ${quote(target.new)}. Keep one.`);
    else byPath.set(path, target);
    const other = byNew.get(target.new);
    if (other !== undefined) refusals.push(`${quote(target.new)} is the new id of both ${quote(other.old)} and ${quote(target.old)}. Give each its own.`);
    else byNew.set(target.new, target);
  }
  // A new id is taken when a record keeps it: one that is renamed in the same list gives it up.
  for (const target of targets) {
    const keeps = claimsOf(target.new).filter((each) => !byPath.has(pathOf(each.folder, each.id)));
    if (keeps.length > 0) refusals.push(`${quote(target.new)} is taken: ${among(keeps)} has it. Give ${quote(target.old)} another id, or rename that one too in a list.`);
  }

  // ---- a connection that names a renamed end in its own id follows it, unless the list renames it
  const left: RenameAccount['left'] = [];
  if (refusals.length === 0) {
    const ids = new Set(claims.keys());
    // Every id that is left first, then every id that is taken: else `x b` with `b c` would free `b` again.
    for (const target of targets) if (claimsOf(target.old).length === 1) ids.delete(target.old);
    for (const target of targets) ids.add(target.new);
    const connections: { id: string; file?: string; ends: string[] }[] = [];
    const endsOf = (map: YAMLMap): string[] =>
      ['from', 'to'].flatMap((key) => {
        const node = map.get(key, true);
        return isScalar(node) && typeof node.value === 'string' ? [node.value] : [];
      });
    for (const file of known) {
      const doc = docs.get(file.path);
      if (doc !== undefined && file.folder === 'connections' && idProblem(file.id) === undefined) connections.push({ id: file.id, file: file.path, ends: endsOf(doc.contents as YAMLMap) });
    }
    for (const file of known) {
      const add = file.folder === 'changes' ? docs.get(file.path)?.get('add', true) : undefined;
      if (isMap(add))
        for (const pair of add.items) {
          const path = splitPath(isScalar(pair.key) ? String(pair.key.value) : '');
          if (path?.folder === 'connections' && isMap(pair.value) && !connections.some((each) => each.id === path.id)) connections.push({ id: path.id, ends: endsOf(pair.value) });
        }
    }
    connections.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const connection of connections) {
      if (byPath.has(pathOf('connections', connection.id)) || claimsOf(connection.id).length !== 1) continue;
      const moves = connection.ends.flatMap((end) => {
        const target = claimsOf(end).length === 1 ? byPath.get(pathOf((claimsOf(end)[0] as Claim).folder, end)) : undefined;
        if (target === undefined) return [];
        const from = tailOf(target.old, target.folder);
        const to = tailOf(target.new, target.newFolder);
        return from === to ? [] : [{ end: target.old, from: from.split('-'), to: to.split('-') }];
      });
      if (moves.length === 0) continue;
      const followed = follow(connection.id, moves);
      if (followed.id === connection.id) continue;
      const wrong = idProblem(followed.id);
      if (wrong !== undefined) left.push({ id: connection.id, would: followed.id, why: `it would have ${[...followed.id].length} characters, and an id has at most 80` });
      else if (ids.has(followed.id)) left.push({ id: connection.id, would: followed.id, why: `${quote(followed.id)} is taken` });
      else {
        ids.delete(connection.id);
        ids.add(followed.id);
        const target: Target = { old: connection.id, new: followed.id, folder: 'connections', newFolder: 'connections', follows: followed.ends.join(' and '), ...(connection.file !== undefined ? { file: connection.file } : {}) };
        targets.push(target);
        byPath.set(pathOf('connections', connection.id), target);
      }
    }
  }

  // ---- a file that names an old id and is no YAML cannot be rewritten
  const olds = targets.map((target) => target.old);
  for (const file of known) {
    if (docs.get(file.path) !== undefined) continue;
    const named = olds.filter((old) => new RegExp(`(?<![a-z0-9-])${escaped(old)}(?![a-z0-9-])`).test(file.text));
    if (named.length > 0) refusals.push(`${quote(file.path)} names ${list(named)}, and YAML cannot read it as a mapping, so it cannot be rewritten. Mend it as \`seefore check\` says, and rename again.`);
  }
  if (refusals.length > 0) return { refusals };

  // ---- the steps whose id is their flow's, or the scenario's they enter: by scenario, the flows its steps run and the scenarios they enter with no id of their own, today or as a change writes it
  const defaulted = new Map<string, Set<string>>();
  const stepsWithNoId = (scenario: string, steps: unknown) => {
    if (!isSeq(steps)) return;
    for (const step of steps.items) {
      const named = isScalar(step) ? step.value : isMap(step) && !step.has('id') ? (step.get('flow') ?? step.get('scenario')) : undefined;
      if (typeof named === 'string') defaulted.set(scenario, (defaulted.get(scenario) ?? new Set()).add(named));
    }
  };
  for (const file of known) {
    const doc = docs.get(file.path);
    if (doc === undefined) continue;
    if (file.folder === 'scenarios') stepsWithNoId(file.id, doc.get('steps', true));
    if (file.folder === 'changes')
      for (const verb of ['add', 'update']) {
        const map = doc.get(verb, true);
        if (isMap(map))
          for (const pair of map.items) {
            const path = splitPath(isScalar(pair.key) ? String(pair.key.value) : '');
            if (path?.folder === 'scenarios' && isMap(pair.value)) stepsWithNoId(path.id, pair.value.get('steps', true));
          }
      }
  }

  // ---- every place that names a renamed record, in every file
  /** The record a reference names, when it is renamed: by its id alone, or, when two records have it, by the kinds its place may name. */
  const unsure: RenameAccount['unsure'] = [];
  const renamedRef = (id: string, kinds: readonly string[]): Target | 'unsure' | undefined => {
    const all = claimsOf(id);
    if (all.length === 1) return byPath.get(pathOf((all[0] as Claim).folder, id));
    const fit = all.filter((each) => kinds.includes(each.folder));
    if (fit.length === 1) return byPath.get(pathOf((fit[0] as Claim).folder, id));
    return all.some((each) => byPath.has(pathOf(each.folder, id))) ? 'unsure' : undefined;
  };
  /** An address or a path with the record renamed, and a step whose id was its flow's, or its scenario's, with that record's new id; none where nothing changes. */
  const renamedPath = (path: string): string | undefined => {
    const [record, part] = path.split('#') as [string, string | undefined];
    const parts = splitPath(record);
    if (parts === undefined) return undefined;
    const target = byPath.get(pathOf(parts.folder, parts.id));
    const flow = parts.folder === 'scenarios' && part !== undefined && defaulted.get(parts.id)?.has(part) === true ? (byPath.get(pathOf('flows', part)) ?? byPath.get(pathOf('scenarios', part))) : undefined;
    if (target === undefined && flow === undefined) return undefined;
    const head = target !== undefined ? pathOf(target.newFolder, target.new) : record;
    return `${head}${part !== undefined ? `#${flow !== undefined ? flow.new : part}` : ''}`;
  };

  const out: SourceFile[] = [];
  const done: RenameAccount['files'] = [];
  const moved = new Map(targets.flatMap((target) => (target.file !== undefined ? [[target.file, `${pathOf(target.newFolder, target.new)}.yaml`]] : [])));
  for (const file of files) {
    const to = moved.get(file.path) ?? file.path;
    const doc = docs.get(file.path);
    const kind = known.find((each) => each.path === file.path)?.folder;
    const edits: Edit[] = [];
    const rewrite = (node: Scalar, value: string) => {
      const range = node.range as [number, number, number];
      const raw = file.text.slice(range[0], range[1]);
      const old = String(node.value);
      const text = raw === old ? value : raw === `"${old}"` ? `"${value}"` : raw === `'${old}'` ? `'${value}'` : undefined;
      if (text === undefined) refusals.push(`${quote(file.path)} names ${quote(old)} at line ${lineAt(file.text, range[0])} in a form that cannot be rewritten in place. Write it plainly, as ${quote(old)}, and rename again.`);
      else if (!edits.some((edit) => edit.start === range[0])) edits.push({ start: range[0], end: range[1], text });
    };
    const refer = (node: Scalar, kinds: readonly string[]) => {
      const target = renamedRef(String(node.value), kinds);
      if (target === 'unsure') unsure.push({ file: to, line: lineAt(file.text, (node.range as [number, number, number])[0]), id: String(node.value) });
      else if (target !== undefined) rewrite(node, target.new);
    };
    // Historical paths may outlive their records. Count an edit and its base mark as one
    // original path, and compare the final destinations so a batch can swap two names.
    const changePaths = new Map<string, Set<string>>();
    const referPath = (node: unknown) => {
      if (!isScalar(node) || typeof node.value !== 'string') return;
      const value = renamedPath(node.value);
      if (kind === 'changes') {
        const destination = value ?? node.value;
        const origins = changePaths.get(destination) ?? new Set<string>();
        changePaths.set(destination, origins.add(node.value));
      }
      if (value !== undefined) rewrite(node, value);
    };
    if (doc !== undefined && kind !== undefined) {
      visitRecord(doc, kind, ruleKinds, refer, referPath);
      for (const [destination, origins] of changePaths) {
        if (origins.size > 1) refusals.push(`In ${quote(file.path)}, ${list([...origins])} would both name ${quote(destination)}. Give each record its own id.`);
      }
    }
    // From the end of the file backwards, so that each place is where it was found.
    let text = file.text;
    for (const edit of [...edits].sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    out.push({ path: to, text });
    if (to !== file.path || edits.length > 0) done.push({ from: file.path, to, places: edits.length });
  }
  // Two files written to one path would leave one text: held here whatever led to it.
  for (const [index, file] of done.entries()) {
    const first = done.findIndex((each) => each.to === file.to);
    if (first !== index) refusals.push(`${quote((done[first] as { from: string }).from)} and ${quote(file.from)} would both be written to ${quote(file.to)}. Give each its own id.`);
  }
  // A step with no `id` of its own takes its flow's, or the scenario's it enters: a renamed record must not give it the id of another step of its scenario.
  for (const file of done) {
    const before = docs.get(file.from);
    const was = before === undefined ? [] : twiceIn(before, file.from);
    // A rename moves no scenario within its file, so the scenarios before and after stand in one order.
    twiceIn(parseText(out.find((each) => each.path === file.to)?.text ?? ''), file.to).forEach(({ said, ids }, index) => {
      for (const id of ids.filter((each) => !(was[index]?.ids ?? []).includes(each)))
        refusals.push(
          folderOfId(id) === 'scenarios'
            ? `${said} would have two steps with the id ${quote(id)}: a step with no \`id\` of its own takes the scenario's it enters. Give one of them an \`id\` of its own first, or give the scenario another new id.`
            : `${said} would have two steps with the id ${quote(id)}: a step with no \`id\` of its own takes its flow's. Give one of them an \`id\` of its own first, or give the flow another new id.`,
        );
    });
  }
  if (refusals.length > 0) return { refusals };

  // Rewrite only marks that were current before the rename. Use the new text's positions:
  // a path in the same file may already have changed length.
  const moveMarks = (path: string, marks: { keys: string[]; was: string; now: string }[]) => {
    const at = out.findIndex((each) => each.path === path);
    const file = out[at];
    if (!file || !marks.length) return;
    const doc = parseText(file.text);
    const edits: Edit[] = [];
    for (const { keys, was, now } of marks) {
      const node = doc.getIn(keys, true);
      if (was === now || !isScalar(node) || node.value !== was || !node.range) continue;
      const [start, end] = node.range;
      if (node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED') {
        // A block mark is one word. Leave its header, indentation and line ending intact.
        const offset = file.text.slice(start, end).lastIndexOf(was);
        if (offset < 0) refusals.push(`Cannot rewrite the mark at line ${lineAt(file.text, start)} of ${quote(path)}. Write it as "${was}" and rename again.`);
        else edits.push({ start: start + offset, end: start + offset + was.length, text: now });
      } else {
        // Quoted marks can contain escapes, and a bare replacement like 32e33733 would be a number.
        edits.push({ start, end, text: node.type === 'QUOTE_SINGLE' ? `'${now}'` : JSON.stringify(now) });
      }
    }
    if (!edits.length) return;
    let text = file.text;
    for (const edit of edits.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    out[at] = { path, text };
    const told = done.find((each) => each.to === path);
    if (told) told.places += edits.length;
    else done.push({ from: path, to: path, places: edits.length });
  };

  // A rename inside a marked value can be the only reason to edit a proposal.
  const marked = known.flatMap(({ folder, path }) => {
    const doc = docs.get(path);
    if (folder !== 'changes' || !doc?.has('base') || doc.has('status')) return [];
    const targets = fromChange(doc, baseTargets);
    return targets ? [{ path, targets }] : [];
  });
  if (marked.length) {
    const watched = new Set(marked.flatMap(({ targets }) => targets.map(({ path }) => `${path}.yaml`)));
    const changed = done.filter(({ from, places }) => places > 0 && watched.has(from));
    const before = recordsToMark(files, new Set(changed.map((file) => file.from)));
    const after = recordsToMark(out, new Set(changed.map((file) => file.to)));
    for (const file of marked) {
      const marks = [];
      for (const { path, keys } of file.targets) {
        const next = renamedPath(path) ?? path;
        const old = before.get(`${path}.yaml`);
        const current = after.get(`${next}.yaml`);
        if (!old || !current) continue;
        if (!keys) marks.push({ keys: ['base', next], was: baseMark(old), now: baseMark(current) });
        else for (const key of keys) marks.push({ keys: ['base', next, key], was: baseMark(baseValue(old, key)), now: baseMark(baseValue(current, key)) });
      }
      moveMarks(file.path, marks);
    }
  }

  // ---- a review that read its change as it was takes the change's new mark, since the rename moved only ids. One that was behind stays behind.
  for (const change of done.filter((each) => each.from.startsWith('changes/change-'))) {
    const path = `reviews/review-${change.from.slice('changes/change-'.length)}`;
    const before = docs.get(change.from);
    if (!docs.get(path) || !before) continue;
    const was = fromChange(before, changeMark);
    const now = fromChange(parseText(out.find((each) => each.path === change.to)?.text ?? ''), changeMark);
    if (was && now) moveMarks(path, [{ keys: ['read'], was, now }]);
  }
  if (refusals.length > 0) return { refusals };

  // ---- prose: each line where an old id stands in backticks, alone or in a path
  const prose: RenameAccount['prose'] = [];
  const ticked = new RegExp(`\`(?:[a-z]+/)?(?:${olds.map(escaped).join('|')})(?:#[a-z0-9-]*)?\``);
  for (const file of out)
    file.text.split('\n').forEach((line, index) => {
      if (ticked.test(line)) prose.push({ file: file.path, line: index + 1, text: line.trim() });
    });

  return {
    files: out,
    account: {
      renamed: targets.map((target) => ({ old: target.old, new: target.new, ...(target.follows !== undefined ? { follows: target.follows } : {}) })),
      files: done.sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0)),
      left,
      unsure,
      prose,
    },
  };
}

/**
 * The ids two steps of one scenario share, for each scenario of a file in order: the scenario of a
 * file of `scenarios/`, and each a change adds or whose steps it updates, with how a message names
 * it. A step's id is its own `id`, else its flow's, or the scenario's it enters.
 */
function twiceIn(doc: Document, path: string): { said: string; ids: string[] }[] {
  const out: { said: string; ids: string[] }[] = [];
  const of = (said: string, steps: unknown) => {
    const seen = new Set<string>();
    const twice = new Set<string>();
    for (const step of Array.isArray(steps) ? steps : []) {
      const fields = typeof step === 'object' && step !== null ? (step as Record<string, unknown>) : undefined;
      const id: unknown = typeof step === 'string' ? step : fields !== undefined ? (fields['id'] ?? fields['flow'] ?? fields['scenario']) : undefined;
      if (typeof id !== 'string') continue;
      if (seen.has(id)) twice.add(id);
      seen.add(id);
    }
    out.push({ said, ids: [...twice] });
  };
  if (doc.errors.length > 0 || !isMap(doc.contents)) return out;
  let fields: Record<string, unknown>;
  try {
    fields = doc.toJS() as Record<string, unknown>;
  } catch {
    return out;
  }
  if (path.startsWith('scenarios/')) of(quote(path.replace(/\.yaml$/, '')), fields['steps']);
  if (path.startsWith('changes/'))
    for (const verb of ['add', 'update']) {
      const records = fields[verb];
      if (typeof records !== 'object' || records === null) continue;
      for (const [key, record] of Object.entries(records as Record<string, unknown>))
        if (key.startsWith('scenarios/') && typeof record === 'object' && record !== null) of(`${quote(key)}, as ${quote(path)} writes it,`, (record as Record<string, unknown>)['steps']);
    }
  return out;
}

/** Apply a function to the parsed change when the document can be read. */
function fromChange<T>(doc: Document, take: (fields: Record<string, unknown>) => T): T | undefined {
  try {
    return take(doc.toJS() as Record<string, unknown>);
  } catch {
    return undefined;
  }
}

/** Words joined as people join them: "a", "a and b", "a, b and c". */
const joined = (words: readonly string[]): string => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** Text to be found as it is written, in a regular expression. */
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** A path as `folder/id`, or nothing when it is not one. */
function splitPath(path: string): { folder: string; id: string } | undefined {
  const at = path.indexOf('/');
  return at > 0 && at < path.length - 1 ? { folder: path.slice(0, at), id: path.slice(at + 1) } : undefined;
}

/** The part of an id after the word of its folder, as `puma` of `app-puma`. An id without the word is all its own part. */
function tailOf(id: string, folder: string): string {
  const word = PREFIX[folder];
  return word !== undefined && id.startsWith(`${word}-`) ? id.slice(word.length + 1) : id;
}

/** The id of a connection with each end's part put in place of the old one, group by group, as `connection-puma-caches` to `connection-webservice-caches`. */
function follow(id: string, moves: readonly { end: string; from: string[]; to: string[] }[]): { id: string; ends: string[] } {
  const head = id.startsWith(`${PREFIX['connections'] as string}-`) ? `${PREFIX['connections'] as string}-` : '';
  const groups = id.slice(head.length).split('-');
  const longest = [...moves].sort((a, b) => b.from.length - a.from.length);
  const out: string[] = [];
  const ends: string[] = [];
  for (let at = 0; at < groups.length; ) {
    const hit = longest.find((move) => move.from.every((group, index) => groups[at + index] === group));
    if (hit === undefined) {
      out.push(groups[at] as string);
      at++;
      continue;
    }
    out.push(...hit.to);
    if (!ends.includes(hit.end)) ends.push(hit.end);
    at += hit.from.length;
  }
  return { id: head + out.join('-'), ends };
}

/**
 * The scalars of a record that name records, by `referencesOf`: each value, and each key that is
 * an id, with the folders it may name. `map` is the record: a file's top, or what a change adds or
 * updates; `known` what is known of it beside, as the kind of a rule whose update holds none. A
 * record the check could not read may hold anything: what cannot be walked names nothing.
 */
function spotsOf(doc: Document, folder: string, map: YAMLMap, known: Record<string, unknown> = {}): { node: Scalar; kinds: readonly string[] }[] {
  const spots: { node: Scalar; kinds: readonly string[] }[] = [];
  let fields: unknown;
  try {
    fields = map.toJS(doc);
  } catch {
    return spots;
  }
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return spots;
  // What the record says of itself elsewhere, as the kind of a rule an update names, stands where the map is silent.
  for (const reference of referencesOf(folder, { ...known, ...(fields as Record<string, unknown>) })) {
    const node = reference.path.length === 0 ? map : map.getIn(reference.path, true);
    if (reference.key === true) {
      const pair = isMap(node) ? node.items.find((each) => isScalar(each.key) && each.key.value === reference.id) : undefined;
      if (pair !== undefined && isScalar(pair.key)) spots.push({ node: pair.key, kinds: reference.kinds });
    } else if (isScalar(node) && typeof node.value === 'string') spots.push({ node, kinds: reference.kinds });
  }
  return spots;
}

/** The line of an offset in a text, from 1. */
function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let at = text.indexOf('\n'); at >= 0 && at < offset; at = text.indexOf('\n', at + 1)) line++;
  return line;
}

/** Rename and remove must resolve the same typed references, including partial rule updates. */
export function recordDocuments(files: readonly SourceFile[]) {
  const known = files.flatMap((file) => {
    const match = /^([a-z]+)\/([^/]+)\.yaml$/.exec(file.path);
    return match && FOLDER_NAMES.includes(match[1] as string) ? [{ ...file, folder: match[1] as string, id: match[2] as string }] : [];
  });
  // Each file of a known folder as YAML, or nothing when it cannot be read as a mapping.
  const docs = new Map<string, Document.Parsed | undefined>();
  for (const file of known) {
    const doc = parseText(file.text);
    docs.set(file.path, doc.errors.length === 0 && isMap(doc.contents) ? doc : undefined);
  }

  // ---- the kind of each rule, by its file or by the change that adds it: an update of a rule writes only the keys that change, its kind among them only when that changes
  const ruleKinds = new Map<string, unknown>();
  for (const file of known) {
    const doc = docs.get(file.path);
    if (doc === undefined) continue;
    if (file.folder === 'rules') ruleKinds.set(file.id, doc.get('kind'));
    const add = file.folder === 'changes' ? doc.get('add', true) : undefined;
    if (isMap(add))
      for (const pair of add.items) {
        const path = splitPath(isScalar(pair.key) ? String(pair.key.value) : '');
        if (path?.folder === 'rules' && isMap(pair.value) && !ruleKinds.has(path.id)) ruleKinds.set(path.id, pair.value.get('kind'));
      }
  }
  return { known, docs, ruleKinds };
}

export function visitRecord(doc: Document, kind: string, ruleKinds: ReadonlyMap<string, unknown>,
  refer: (node: Scalar, kinds: readonly string[]) => void, referPath: (node: unknown) => void) {
  const top = doc.contents as YAMLMap;
  if (ofModel(kind)) for (const spot of spotsOf(doc, kind, top)) refer(spot.node, spot.kinds);
  if (kind === 'changes') {
    const base = top.get('base', true);
    if (isMap(base)) for (const pair of base.items) referPath(pair.key);
    for (const verb of ['add', 'update']) {
      const map = top.get(verb, true);
      if (!isMap(map)) continue;
      for (const pair of map.items) {
        referPath(pair.key);
        const path = splitPath(isScalar(pair.key) ? String(pair.key.value) : '');
        if (path === undefined || !FOLDER_NAMES.includes(path.folder) || !ofModel(path.folder) || !isMap(pair.value)) continue;
        const beside = verb === 'update' && path.folder === 'rules' ? { kind: ruleKinds.get(path.id) } : {};
        for (const spot of spotsOf(doc, path.folder, pair.value, beside)) refer(spot.node, spot.kinds);
      }
    }
    const removed = top.get('remove', true);
    if (isSeq(removed)) removed.items.forEach(referPath);
  }
  if (kind === 'reviews') {
    const points = top.get('points', true);
    if (isMap(points))
      for (const pair of points.items) {
        const about = isMap(pair.value) ? pair.value.get('about', true) : undefined;
        if (isSeq(about)) about.items.forEach(referPath);
        const show = isMap(pair.value) ? pair.value.get('show', true) : undefined;
        if (!isMap(show)) continue;
        const scenario = show.get('scenario', true);
        if (isScalar(scenario)) refer(scenario, ['scenarios']);
        for (const key of ['focus', 'highlight']) {
          const ids = show.get(key, true);
          if (isSeq(ids)) for (const id of ids.items) if (isScalar(id)) refer(id, ['people', 'systems', 'groups', 'apps', 'stores', 'resources', 'components']);
        }
      }
  }
}
