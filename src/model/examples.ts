import type { Journey } from './answer.ts';
import type { Catalogue } from './catalogue.ts';
import { EXHAUSTED } from './course.ts';
import type { Course } from './course.ts';
import { follow, menuOrder } from './follow.ts';
import { goesOn } from './judge.ts';
import { issuesOf, opening, outlineOf } from './overview.ts';
import type { StageRow } from './overview.ts';
import { endingWords, journeyPlace, outcomeWords, searchOf, startWords, textOf, whyWords } from './reading.ts';
import type { Button, Place } from './reading.ts';

type Choice = { id: string; step: number; attempt: number; outcome: string; section: number };
export type Example = { index: number; place: Place; ending: string; title: string; assumptions: string; issues: string[]; choices: Choice[]; label: string };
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
function distinguish(c: Course, paths: Choice[][], forMenu = false): string[] {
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
  // Two outages can share an ending even though one happens after the other
  // service succeeded. Identify the operation that failed before splitting ties.
  const reason = paths.map((path) => {
    const last = path.at(-1);
    const cause = last?.outcome === EXHAUSTED ? path.at(-2) : last;
    return forMenu && cause && !goesOn(cause.outcome) ? cause : undefined;
  });
  const groups = Map.groupBy(paths.map((_, i) => i), (i) => {
    const cause = reason[i];
    return cause && caption(c, cause);
  });
  for (const group of groups.values()) {
    if (groups.size > 1) {
      for (const i of group) {
        const cause = reason[i];
        if (cause) selected[i].add(cause);
      }
    }
    split(group);
  }

  // The most distinguishing choice may come last. Read in actual replay order,
  // with exhaustion immediately after the attempt that ran out of tries.
  return paths.map((path, i) => {
    const parts = selected[i];
    for (const [k, choice] of path.entries()) {
      if (choice.outcome !== EXHAUSTED || (forMenu && !parts.has(choice))) continue;
      if (path[k - 1]?.id === choice.id) parts.add(path[k - 1]);
      parts.add(choice);
    }
    if (!parts.size && path.length) parts.add(path.at(-1)!);
    return path.filter((choice) => parts.has(choice)).map((choice) => caption(c, choice)).join(' → ');
  });
}

/** The menu is a sample. Deduplicate identical addresses, keep menu order within an
 * ending and use the exact replay for issues the walk's abbreviated moves omit. */
export function savedExamples(c: Course, cat: Catalogue, journeys: readonly Journey[]): Example[] {
  const saved = new Map<string, Example>();
  const cases = c.starts.map((start) => [start.trigger?.name, textOf(startWords(cat, start))].filter(Boolean).join(' · '));
  for (const index of menuOrder(journeys)) {
    const journey = journeys[index];
    const place = journeyPlace(journey);
    const key = searchOf(place);
    if (saved.has(key)) continue;
    const choices: Choice[] = [];
    for (const { step, outcome, again } of journey.moves) {
      if (outcome === undefined) continue;
      choices.push({ step, id: c.steps[step].id, outcome, section: opening(c, step), attempt: again ? (choices.at(-1)?.attempt ?? 0) + 1 : 1 });
    }
    const issues = issuesOf(c, cat, follow(c, journey.case, place.taken));
    saved.set(key, { index, place, choices, issues, ending: journey.ending, title: endingWords(c, journey.ending), assumptions: cases[journey.case], label: whyWords(c, cat, journey.why) });
  }
  const examples = [...saved.values()];
  for (const group of Map.groupBy(examples, (e) => `${e.place.start}.${e.ending}`).values()) {
    if (group.length < 2) continue;
    const labels = distinguish(c, group.map((e) => e.choices), true);
    group.forEach((example, i) => { example.label = labels[i]; });
  }
  return examples;
}

export function byEnding(c: Course, examples: Example[]) {
  const groups = Map.groupBy(examples, (e) => e.ending);
  return [...Object.keys(c.ends), 'review'].flatMap((key) => groups.get(key) ? [{ key, examples: groups.get(key)! }] : []);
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

/** Jump to stays the same control in both views. Keep ending groups in author order. */
export function stageMenu(c: Course, examples: Example[]) {
  return byEnding(c, examples).flatMap(({ examples }) => examples.map((example) => ({
    index: example.index,
    ending: example.title,
    how: [c.starts.length > 1 ? `Case ${example.place.start! + 1} · ${example.assumptions}` : '', example.label, ...example.issues].filter(Boolean).join(' · '),
    breaks: example.issues.length > 0,
  })));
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
    // Following the checked button must also work on a path missing from Jump to.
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
      add(example.place, branch.label, [`Ends · ${example.title}`, ...example.issues].join(' · '));
      continue;
    }
    // Every option agrees through this stage. Leave any new decision to the reader.
    const next = kept ? { ...kept.place, at: count + 1 } : { start: place.start, taken: example.place.taken.slice(0, count) };
    const issues = kept?.issues ?? issuesOf(c, cat, follow(c, place.start!, next.taken));
    add(next, branch.label, [names.get(example.choices[count].section), ...issues].join(' · '));
  }
  return buttons;
}
