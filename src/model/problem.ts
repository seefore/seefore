import type { Problem } from './answer.ts';

export type { Problem };

/** A place in a file. Both numbers start at 1. */
export interface Position {
  line: number;
  column: number;
}

/** The start of a file: where a problem about the whole file is put. */
export const START: Position = { line: 1, column: 1 };

/**
 * How to mend a fault of YAML, for each of the reader's own words for it, when its place has
 * nothing more to add: every other problem carries its own mend. The message says what is wrong
 * and where; these say what to do about it.
 */
const FIXES: Record<string, string> = {
  'yaml-empty': 'Restore the record as a mapping of keys and values. Check the records that refer to it, including any calling scenarios.',
  'yaml-syntax': 'Correct the YAML at the line given, as the message says. When a text has a colon, a quote, a bracket or a # in it, put the whole text in double quotes.',
  'yaml-key-twice': 'Delete one of the two lines that write the key, or merge their values into one.',
  'yaml-directive': 'Delete the line that starts with %.',
  'yaml-anchor': 'Delete the anchor (the word that starts with &) and write the value out wherever it is used.',
  'yaml-alias': 'Replace the alias (the word that starts with *) by the value it stands for, written out.',
  'yaml-tag': 'Delete the tag (the word that starts with !), and write the plain value.',
  'yaml-comment': 'Delete the comment. If the # is part of a text value, put the whole value in double quotes. To keep a note, put it in the key `description`.',
  'yaml-many-documents': 'Keep the first document. Move the document starting at the indicated separator (---) into its own record file.',
  'yaml-not-mapping': 'Write the file as keys and values, one `key: value` to a line, not a list or a single value.',
  'yaml-key-not-text': 'Write each key as plain text, such as `name`.',
};

function make(severity: Problem['severity'], file: string, at: Position, rule: string, message: string, fix?: string): Problem {
  return { file, line: at.line, column: at.column, rule, severity, message, fix: fix ?? FIXES[rule] ?? 'Change the file as the message says.' };
}

export function error(file: string, at: Position, rule: string, message: string, fix?: string): Problem {
  return make('error', file, at, rule, message, fix);
}

export function warning(file: string, at: Position, rule: string, message: string, fix?: string): Problem {
  return make('warning', file, at, rule, message, fix);
}

export function info(file: string, at: Position, rule: string, message: string, fix?: string): Problem {
  return make('info', file, at, rule, message, fix);
}

/** Orders problems by file, line, column and rule, so a report reads top to bottom. */
export function compareProblems(a: Problem, b: Problem): number {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.line !== b.line) return a.line - b.line;
  if (a.column !== b.column) return a.column - b.column;
  return a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0;
}

/** Puts a name in backticks, the way every message quotes a key, an id or a file. */
export function quote(text: string): string {
  return '`' + text + '`';
}

/** Starts a text with a capital letter, so that it can start a sentence. A quoted name stays as it is. */
export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Joins quoted names into "`a`", "`a` and `b`" or "`a`, `b` and `c`". */
export function list(names: readonly string[]): string {
  const quoted = names.map(quote);
  if (quoted.length <= 1) return quoted.join('');
  return quoted.slice(0, -1).join(', ') + ' and ' + quoted[quoted.length - 1];
}

/** Quoted names as a message that may have many of them says them: the first three, and how many more there are. */
export function some(names: readonly string[]): string {
  const more = names.length - 3;
  return more > 0 ? `${names.slice(0, 3).map(quote).join(', ')} and ${more} more` : list(names);
}

/** How many letters must change to make one text the other. */
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0] as number;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const kept = row[j] as number;
      row[j] = Math.min((row[j] as number) + 1, (row[j - 1] as number) + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = kept;
    }
  }
  return row[b.length] as number;
}

/** The nearest of some ids to one that names none of them, for a message: none when none is near. */
export function nearest(id: string, ids: Iterable<string>): string | undefined {
  let best: string | undefined;
  let least = Math.max(2, Math.floor(id.length / 4)) + 1;
  for (const other of ids) {
    // Two texts are at least as far apart as their lengths differ: one that far is no nearer, and is not read.
    if (Math.abs(id.length - other.length) >= least) continue;
    const distance = editDistance(id, other);
    if (distance < least) [best, least] = [other, distance];
  }
  return best;
}
