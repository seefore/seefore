import type { Journey } from './answer.ts';
import type { Catalogue } from './catalogue.ts';
import { EXHAUSTED } from './course.ts';
import type { Course } from './course.ts';
import { follow } from './follow.ts';
import { goesOn } from './judge.ts';
import { issuesOf, opening, outlineOf } from './overview.ts';
import type { StageRow } from './overview.ts';
import { endingWords, journeyPlace, outcomeWords, searchOf } from './reading.ts';
import type { Button, Place } from './reading.ts';

type Choice = { id: string; step: number; attempt: number; outcome: string; section: number };
export type Example = { place: Place; ending: string; issues: string[]; choices: Choice[] };
export type Branch = { label: string; options: Example[]; direct?: Example };

const keyOf = (choice: Choice) => `${choice.id}#${choice.attempt}`;
const sequence = (choices: Choice[]) => choices.map((choice) => `${keyOf(choice)}=${choice.outcome}`).join(' ');

function caption(c: Course, choice: Choice) {
  const { step, outcome, id, attempt } = choice;
  const call = id.includes('/') ? ` · ${id.split('/').slice(0, -1).join('/')}` : '';
  return outcomeWords(c, step, outcome) + call + (attempt > 1 && outcome !== EXHAUSTED ? ` · Attempt ${attempt}` : '');
}

/** Split the whole group on a common decision, using the one that separates the
 * most options, then refine only the ties. Common prefixes and suffixes drop out.
 * Paths from the same case first diverge at the same occurrence. */
function distinguish(c: Course, paths: Choice[][]): string[] {
  const selected = paths.map(() => new Set<Choice>());
  const byKey = paths.map((path) => new Map(path.map((choice) => [keyOf(choice), choice])));
  const split = (indices: number[]) => {
    if (indices.length < 2) return;
    let best = '';
    let count = 1;
    for (const key of byKey[indices[0]].keys()) {
      const outcomes = new Set(indices.map((i) => byKey[i].get(key)?.outcome));
      if (!outcomes.has(undefined) && outcomes.size > count) {
        best = key;
        count = outcomes.size;
      }
    }
    if (!best) return;
    const groups = Map.groupBy(indices, (i) => byKey[i].get(best)!.outcome);
    for (const group of groups.values()) {
      for (const i of group) selected[i].add(byKey[i].get(best)!);
      split(group);
    }
  };
  split(paths.map((_, i) => i));

  // The most distinguishing choice may come last. Read in actual replay order,
  // with exhaustion immediately after the attempt that ran out of tries.
  return paths.map((path, i) => {
    const parts = selected[i];
    for (const [k, choice] of path.entries()) {
      if (choice.outcome !== EXHAUSTED) continue;
      if (path[k - 1]?.id === choice.id) parts.add(path[k - 1]);
      parts.add(choice);
    }
    if (!parts.size && path.length) parts.add(path.at(-1)!);
    return path.filter((choice) => parts.has(choice)).map((choice) => caption(c, choice)).join(' → ');
  });
}

/** Collect distinct paths for Overview's stage choices. Replay each path for issues the walk's abbreviated moves omit. */
export function savedExamples(c: Course, cat: Catalogue, journeys: readonly Journey[]): Example[] {
  const saved = new Map<string, Example>();
  for (const journey of journeys) {
    const place = journeyPlace(journey);
    const key = searchOf(place);
    if (saved.has(key)) continue;
    const choices: Choice[] = [];
    for (const { step, outcome, again } of journey.moves) {
      if (outcome === undefined) continue;
      choices.push({ step, id: c.steps[step].id, outcome, section: opening(c, step), attempt: again ? (choices.at(-1)?.attempt ?? 0) + 1 : 1 });
    }
    const issues = issuesOf(c, cat, follow(c, journey.case, place.taken));
    saved.set(key, { place, choices, issues, ending: journey.ending });
  }
  // Stage alternatives show successful paths first, longest first, then the
  // shortest exceptions. Equal ranks keep the walk's original order.
  const rank = ({ place: { taken } }: Example) => taken.every(goesOn) ? -taken.length : taken.length;
  return [...saved.values()].sort((a, b) => rank(a) - rank(b));
}

/** A decision is comparable only at the same invocation. The whole retry sequence
 * must agree. No shared decision means no evidence to prefer either continuation. */
function preserves(c: Course, current: Choice[], later: Choice[]): boolean {
  const other = Map.groupBy(later, (choice) => choice.id);
  let matched = false;
  for (const [id, choices] of Map.groupBy(current, (choice) => choice.id)) {
    const step = c.steps[choices[0].step];
    const theirs = other.get(id);
    if (!theirs || (step.outcomes.length < 2 && !Object.values(step.on).includes('retry'))) continue;
    if (sequence(choices) !== sequence(theirs)) return false;
    matched = true;
  }
  return matched;
}

/** Each branch is one decision in this stage. Only one compatible replay of
 * the reader's later decisions can carry them forward. */
export function alternatives(c: Course, examples: Example[], start: number, stages: StageRow[], row: StageRow): Branch[] {
  const here = stages.flatMap(({ key, occurrences }) => occurrences.flatMap(({ result }) => result ? [{
    section: key, step: result.step, id: result.id, outcome: result.outcome, attempt: result.attempt,
  }] : []));
  const before = (path: Choice[]) => path.filter((choice) => choice.section < row.key);
  const during = (path: Choice[]) => path.filter((choice) => choice.section === row.key);
  const after = (path: Choice[]) => path.filter((choice) => choice.section > row.key);
  const prefix = sequence(before(here));
  const active = sequence(during(here));
  const candidates = examples.filter((e) => {
    if (e.place.start !== start || sequence(before(e.choices)) !== prefix) return false;
    const branch = sequence(during(e.choices));
    if (!branch || branch === active) return false;
    return !row.waiting || !active || branch.startsWith(active + ' ');
  });
  const groups = [...Map.groupBy(candidates, (e) => sequence(during(e.choices))).values()];
  const paths = groups.map((group) => during(group[0].choices));
  if (!row.waiting) paths.push(during(here));
  const labels = distinguish(c, paths);
  const later = after(here);
  return groups.map((options, i) => {
    const kept = options.filter((option) => preserves(c, later, after(option.choices)));
    return { label: labels[i], options, direct: kept.length === 1 ? kept[0] : undefined };
  });
}

export type StageButton = Button & { next: Place };

/** Choose just the current stage. When revisiting a completed journey,
 * keep a unique matching continuation and advance by one stage. */
export function stageButtons(c: Course, cat: Catalogue, examples: Example[], place: Place, stages: StageRow[], row: StageRow): StageButton[] {
  const names = new Map(outlineOf(c, cat).map(({ key, title }) => [key, title]));
  const buttons: StageButton[] = [];
  const add = (next: Place, caption: string, lead: string, taken = false) => {
    buttons.push({ id: searchOf(next), caption, lead, taken, offered: true, why: '', next });
  };
  const last = row.occurrences.at(-1)!;
  if (last.result) {
    // A checked result can belong to a path outside the saved examples.
    const later = stages[stages.indexOf(row) + 1];
    const at = last.at + 1;
    const next = { start: place.start, taken: place.taken, ...(at <= place.taken.length ? { at } : {}) };
    const caption = row.summary.join(' · ') || outcomeWords(c, last.step, last.result.outcome);
    const end = later ? undefined : follow(c, place.start!, place.taken).end;
    add(next, caption, later?.title ?? (end ? `Ends · ${endingWords(c, end.ending)}` : ''), true);
  }
  // Changing an earlier stage on an unfinished walk must still stop at the next stage.
  const editing = last.result && !stages.at(-1)?.waiting && place.taken.length > last.at;
  for (const branch of alternatives(c, examples, place.start!, stages, row)) {
    const kept = editing ? branch.direct : undefined;
    const example = kept ?? branch.options[0];
    const count = example.choices.findIndex((choice) => choice.section > row.key);
    if (count < 0) {
      add(example.place, branch.label, [`Ends · ${endingWords(c, example.ending)}`, ...example.issues].join(' · '));
      continue;
    }
    // Every option agrees through this stage. Leave any new decision to the reader.
    const next = kept ? { ...kept.place, at: count + 1 } : { start: place.start, taken: example.place.taken.slice(0, count) };
    const issues = kept?.issues ?? issuesOf(c, cat, follow(c, place.start!, next.taken));
    add(next, branch.label, [names.get(example.choices[count].section), ...issues].join(' · '));
  }
  return buttons;
}
