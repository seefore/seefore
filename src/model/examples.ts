import type { Journey } from './answer.ts';
import type { Catalogue } from './catalogue.ts';
import { EXHAUSTED } from './course.ts';
import type { Course } from './course.ts';
import { follow, menuOrder } from './follow.ts';
import { goesOn } from './judge.ts';
import { issuesOf, opening } from './overview.ts';
import type { StageRow } from './overview.ts';
import { endingWords, journeyPlace, outcomeWords, searchOf, startWords, textOf, whyWords } from './reading.ts';
import type { Place } from './reading.ts';

type Choice = { id: string; step: number; attempt: number; outcome: string; section: number };
export type Example = { place: Place; ending: string; title: string; assumptions: string; issues: string[]; choices: Choice[]; label: string };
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
  const labels = paths.map(() => [] as string[]);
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
      for (const i of group) labels[i].push(caption(c, byKey[i].get(best)!));
      split(group);
    }
  };
  split(paths.map((_, i) => i));
  return labels.map((parts) => parts.join(' → '));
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
    saved.set(key, { place, choices, issues, ending: journey.ending, title: endingWords(c, journey.ending), assumptions: cases[journey.case], label: whyWords(c, cat, journey.why) });
  }
  const examples = [...saved.values()];
  for (const group of Map.groupBy(examples, (e) => `${e.place.start}.${e.ending}`).values()) {
    if (group.length < 2) continue;
    const labels = distinguish(c, group.map((e) => e.choices));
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

/** Never splice paths. Each button carries one saved example, fully qualified by
 * case and prefix, even if the current journey has never appeared on the menu. */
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
  return groups.map((group, i) => {
    const continuations = group.map((e) => after(e.choices));
    const differences = distinguish(c, continuations);
    const options = group.map((e, n) => {
      const failures = continuations[n].filter((choice) => !goesOn(choice.outcome)).map((choice) => caption(c, choice));
      const label = [differences[n], ...failures.filter((word) => !differences[n].includes(word))].filter(Boolean).join(' → ');
      return { ...e, label };
    });
    const kept = options.filter((_, n) => preserves(c, later, continuations[n]));
    const direct = options.length === 1 ? options[0] : kept.length === 1 ? kept[0] : undefined;
    const first = paths[i][during(here).length] ?? paths[i][0];
    const decision = labels[i] || caption(c, first);
    const exhausted = paths[i].find((choice) => choice.outcome === EXHAUSTED);
    const label = exhausted && !decision.includes(caption(c, exhausted)) ? `${decision} → ${caption(c, exhausted)}` : decision;
    return { label, options, direct };
  });
}
