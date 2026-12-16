// What `seefore export` puts into the page it writes, and how the page reads it back. The command
// and the page meet here: the command chooses the files and fills the slot, and the page reads the
// same files with the same reader, so both say the same of the model.
import type { ModelAnswer, Problem } from './answer.ts';
import { FOLDER_NAMES } from './folders.ts';
import { compareProblems } from './problem.ts';
import { MARKER_FILE, readModel } from './read.ts';
import type { Reference, SourceFile } from './read.ts';
import { blankComments } from './yaml.ts';

/** The id of the element of the page that holds the model. */
export const SLOT_ID = 'seefore-model';

/** The two tags of the slot. The page is no script to a browser: it holds text, and runs never. */
const SLOT_TAGS = [`<script type="application/json" id="${SLOT_ID}">`, '</script>'] as const;

/** The slot as the built page holds it, empty: the command writes the model between its tags. */
export const EMPTY_SLOT = SLOT_TAGS.join('');

/** The slot with a model in it. */
export const filledSlot = (exported: Exported): string => SLOT_TAGS.join(slotText(exported));

/**
 * When and from what a page was exported, so that an old copy is not taken for the model of
 * today: the time, the version of seefore, the commit the model's folder stood at where it lies
 * in a Git repository, whether a file the page holds differed from that commit, and whether the
 * changes and their reviews were left out.
 */
export type Snapshot = { at: string; version: string; commit?: string; edited?: true; withoutChanges?: true };

/**
 * What an exported page holds: the name of the model's folder, the files the reader is given, the
 * notes on what the command passed over as it listed them, and the snapshot.
 */
export type Exported = { folder: string; files: SourceFile[]; skipped: Problem[]; snapshot: Snapshot };

/** Whether a path is the folder of the changes or of the reviews, or lies in one, at any depth. */
const ofChanges = (path: string): boolean => ['changes', 'reviews'].some((folder) => path === folder || path.startsWith(`${folder}/`));

/** Whether the reader reads the text of a file: the marker, and a file that lies where a record does. */
export function isRead(path: string): boolean {
  if (path === MARKER_FILE) return true;
  const [folder = '', name = '', ...rest] = path.split('/');
  return rest.length === 0 && FOLDER_NAMES.includes(folder) && name.endsWith('.yaml');
}

/** Whether an export takes what stands at a path: not a change or a review where those are left out. */
export const isTaken = (path: string, withoutChanges: boolean): boolean => !(withoutChanges && ofChanges(path));

/**
 * The files an export holds, out of those of a model's folder. A change and a review are left out
 * where asked, before anything is read. A file the reader reports by its path alone, since no
 * record lies there, keeps its path and loses its text. Every other file loses the words of its
 * comments, which the reader refuses in any case.
 */
export function exportedFiles(files: readonly SourceFile[], withoutChanges: boolean): SourceFile[] {
  return files.filter((file) => isTaken(file.path, withoutChanges)).map(({ path, text }) => ({ path, text: isRead(path) ? blankComments(text) : '' }));
}

/** What the command answers for a folder: the model read from its files, with the notes on what was passed over. */
export function answerOf(folder: string, files: readonly SourceFile[], skipped: readonly Problem[] = [], against?: Reference): ModelAnswer {
  const model = readModel(files, against);
  return { folder, ...model, problems: [...model.problems, ...skipped].sort(compareProblems) };
}

/** The files an export holds that the reader gave no record for, though each lies where a record does. */
export function notRecords(files: readonly SourceFile[], answer: ModelAnswer): string[] {
  const read = new Set(answer.records.map((record) => record.file));
  return files.map((file) => file.path).filter((path) => path !== MARKER_FILE && isRead(path) && !read.has(path));
}

/**
 * The text that goes into the slot: JSON with every `<` written as its escape of six characters,
 * so that nothing in a model can close the element or open a comment in it. JSON reads it back
 * as the same text.
 */
export function slotText(exported: Exported): string {
  return JSON.stringify(exported).replaceAll('<', '\\u003c');
}

/** What a slot's text holds; it throws where the text is no export. */
export function readSlot(text: string): Exported {
  const held = JSON.parse(text) as Partial<Exported> | null;
  if (held === null || typeof held.folder !== 'string' || !Array.isArray(held.files) || !Array.isArray(held.skipped) || typeof held.snapshot?.at !== 'string') throw new Error('This page holds no model.');
  return held as Exported;
}
