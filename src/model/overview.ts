import type { Left, Path, PathEnd, Walk } from './answer.ts';
import type { Catalogue } from './catalogue.ts';
import type { Course } from './course.ts';
import { isMet } from './course.ts';
import { eventsOf, evidenceAt } from './evidence.ts';
import type { Result } from './evidence.ts';
import { goesOn } from './judge.ts';
import { endingWords, enteredOf, outcomeWords, placeFrom, searchOf, settle, stepName, whyWords } from './reading.ts';
import type { Place, Stand, StepRow } from './reading.ts';

export const scenarioSearch = (place: Place, overview: boolean) => [searchOf(place), overview ? 'view=overview' : ''].filter(Boolean).join('&');

type Replay = { place: Place; path?: Path; stale?: { message: string; prefix?: Place } };

/** Validate explicit replay coordinates in either view before normalization.
 * The legacy journey and step bookmarks still use their original lookup. */
export function replayFrom(c: Course, walk: Walk, get: (name: string) => string | null): Replay {
  const { place, old } = placeFrom(get, walk.journeys, c.steps, walk.stepPaths);
  const empty = { taken: [] };
  const raw = get('took');
  if (!old && (get('case') !== null || raw !== null || get('at') !== null)) {
    if (!/^\d+$/.test(get('case') ?? '') || place.start === undefined || !c.starts[place.start]) {
      return { place: empty, stale: { message: get('case') === null ? 'The link has no starting case.' : `Case ${get('case')?.trim() || '(empty)'} is unavailable.` } };
    }
    // Even an empty choice between two dots has a position. Do not shift later choices up.
    if (raw) place.taken = raw.split('.');
  }
  const settled = settle(c, place);
  if (!settled.path) return settled;
  const last = enteredOf(settled.path).length + (settled.path.end ? 1 : 0);
  if (!old) {
    const prefix = { start: place.start, taken: settled.place.taken };
    const index = prefix.taken.length;
    if (index < place.taken.length) {
      return { place: empty, stale: { message: `Choice ${index + 1} (${place.taken[index] || 'empty'}) is unavailable on this path.`, prefix } };
    }
    const at = get('at');
    if (at !== null && (!/^\d+$/.test(at) || place.at === undefined || place.at < 0 || place.at > last)) {
      return { place: empty, stale: { message: `Position ${at.trim() || '(empty)'} is outside this journey (0–${last}).`, prefix } };
    }
  }
  // An explicit last position (including a pending choice) survives a view switch.
  if (!old && place.at === last && settled.place.taken.length === place.taken.length) settled.place.at = last;
  return settled;
}

/** Each authored heading, unmarked step or outer call owns a disjoint range of
 * executable steps. Its key is the opening index in the outer file, even inside calls. */
export function opening(c: Course, index: number): number {
  const step = c.steps[index];
  const root = step.inside.length ? c.steps[c.blocks[step.inside[0]].enter] : step;
  return root.stage?.at ?? root.at;
}

export type Section = { key: number; title: string };
export function outlineOf(c: Course, cat: Catalogue): Section[] {
  const sections: Section[] = [];
  c.steps.forEach((step, index) => {
    if (step.inside.length) return;
    const key = opening(c, index);
    if (sections.at(-1)?.key !== key) sections.push({ key, title: step.stage?.title ?? stepName(c, cat, index) });
  });
  return sections;
}

/** Check the selected replay itself, including entries without a result and endings of
 * hidden scenarios. A scenario-wide problem can belong to a different journey. */
export function issuesOf(c: Course, cat: Catalogue, path: Path): string[] {
  const issues = new Set<string>();
  const rules = (ids: string[]) => ids.forEach((id) => issues.add(`Breaks “${cat.nameOf(id)}”`));
  const ending = (end: PathEnd | Left) => {
    const name = 'step' in end ? `${c.steps[end.step].id} · ${outcomeWords(c, end.step, end.ending)}` : endingWords(c, end.ending);
    if (!isMet(end.require)) issues.add(`Unmet requirement · ${name}`);
    for (const item of end.unchanged) if (!item.holds) issues.add(`${cat.nameOf(item.data)} changed · ${name}`);
  };
  for (const stop of path.stops) {
    for (const data of stop.absent) issues.add(`Step ${stop.step + 1} needs ${cat.nameOf(data)} here`);
    if (!('choices' in stop)) continue;
    const taken = stop.taken;
    if (taken?.request) for (const data of taken.request.missing)
      issues.add(`Step ${stop.step + 1} · ${taken.outcome} · ${cat.nameOf(data)} missing at ${cat.nameOf(taken.request.responder)}`);
    if (stop.callFault) issues.add(`Step ${stop.step + 1} · ${stop.callFault === 'run-no-call' ? 'No pending call' : 'Conflicting pending calls'}`);
    if (!stop.choices.some((choice) => choice.offered)) issues.add(`Step ${stop.step + 1} has no available outcome`);
    rules(stop.taken?.broken ?? stop.broken);
    stop.taken?.left?.forEach(ending);
  }
  if (path.end) {
    rules(path.end.broken);
    ending(path.end);
    if (path.end.ending === 'review') issues.add(`Needs review · ${whyWords(c, cat, path.end.why)}`);
  }
  return [...issues];
}

type Occurrence = { at: number; step: number; result?: Result; pending?: boolean };
export type StageRow = Section & { summary: string[]; occurrences: Occurrence[]; waiting: boolean };

/** Keep decisions, failures and the final result in the short reading. Show a later
 * save separately from the step that set the fact. Captions are the author's, even
 * when two outcomes tell the caller the same thing. */
function summaryOf(c: Course, cat: Catalogue, points: Occurrence[]): string[] {
  const lines = new Set<string>();
  const results = points.flatMap((point) => point.result ?? []);
  // Use the last change within this stage. Later stages cannot erase it, and
  // a message sent here no longer appears to be waiting in the queue.
  const { sources } = evidenceAt(results, Infinity);
  const assigned = new Set<string>();
  for (const result of results) {
    const step = c.steps[result.step];
    const writes = result.operations.filter((op) => op.verb !== 'send' && op.verb !== 'reply' && op.verb !== 'read');
    const changed = result.sets.some(({ fact }) => sources.get(fact) === result);
    const failed = !goesOn(result.outcome);
    const external = result.operations.some((op) => op.verb === 'send' && cat.record(op.target)?.fields.external === true);
    const decision = step.outcomes.length > 1 && !step.acts.some((act) => act.verb === 'read');
    const saved = writes.some((op) => op.verb !== 'delete' && op.data.some((data) => assigned.has(data)));
    if (failed || changed || external || decision || saved || result === results.at(-1)) {
      lines.add(outcomeWords(c, result.step, result.outcome));
    }
    for (const { fact } of result.sets) assigned.add(fact.split('.')[0]);
    for (const op of writes) {
      if (!op.applied) lines.add(`${cat.nameOf(op.target)} · ${op.verb} not committed`);
    }
  }
  return [...lines];
}

/** Group only entered occurrences. The whole chosen path stays visible even when the
 * cursor points at an earlier attempt. The results are the same events as in Facts. */
export function stagesOf(c: Course, cat: Catalogue, path: Path): StageRow[] {
  const grouped = new Map<number, Occurrence[]>();
  const events = eventsOf(c, path);
  for (const event of events) {
    if (event.kind !== 'entry' && event.kind !== 'result') continue;
    const key = opening(c, event.step);
    const points = grouped.get(key) ?? [];
    if (event.kind === 'entry') {
      const pending = !event.tests.some((test) => test.kind === 'stuck');
      points.push({ at: event.at, step: event.step, pending });
    } else {
      points[points.length - 1] = { at: event.at, step: event.step, result: event };
    }
    grouped.set(key, points);
  }
  return outlineOf(c, cat).flatMap((section) => {
    const occurrences = grouped.get(section.key);
    if (!occurrences) return [];
    const summary = summaryOf(c, cat, occurrences).filter((line) => line !== section.title);
    return [{ ...section, occurrences, summary, waiting: occurrences.at(-1)?.pending === true }];
  });
}

/** The same sidebar as Full. While waiting, show upcoming sections without promising
 * they will run. Once the replay has passed a section, only entered ones remain. */
export function stageRows(c: Course, cat: Catalogue, path: Path | undefined, stand: Stand, stages: StageRow[]): StepRow[] {
  const reached = new Map(stages.map((stage) => [stage.key, stage]));
  const last = stages.at(-1)?.key ?? -1;
  const current = stand.kind === 'stop' ? opening(c, stand.stop.step) : undefined;
  const broken = new Set(enteredOf(path).filter((stop) => (stop.taken?.broken ?? stop.broken).length).map((stop) => opening(c, stop.step)));
  return outlineOf(c, cat)
    .filter(({ key }) => reached.has(key) || (!path?.end && key > last))
    .map(({ key, title }, step) => {
      const row = reached.get(key);
      const target = row?.waiting ? row.occurrences.at(-1) : row?.occurrences[0];
      return {
        step, name: title, state: key === current ? 'current' : row ? 'reached' : 'off',
        breaks: broken.has(key), k: key === current && stand.kind === 'stop' ? stand.k : target?.at,
        result: row?.summary.join(' · ') || undefined,
      };
    });
}
