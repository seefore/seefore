import type { Asked, Entered, Facts, Left, Path, PathEnd, Places, RuleTest, Taken } from './answer.ts';
import { EXHAUSTED, assignments, sameShelf } from './course.ts';
import type { Course, Step } from './course.ts';
import { factOf, goesOn, repliesOf, targetOf } from './judge.ts';

export const ruleMoment = {
  change: 'Before changing', entry: 'On entry', ok: 'On success', before: 'Before the operation', end: 'At the ending',
};

/** Evidence on one replay. A position counts choices, not steps in the file. A skip or
 * call belongs to the position it leads to. Entry and a result chosen there stay separate. */
export type Comparison =
  | { kind: 'guard' | 'skip'; asks: Asked[] }
  | { kind: 'choice'; outcome: string; asks: Asked[] }
  | { kind: 'absent'; data: string; places: string[]; part?: string }
  | { kind: 'stuck' }
  | { kind: 'call-fault'; fault: string }
  | { kind: 'rule'; test: RuleTest; change?: Assignment }
  | { kind: 'require' | 'unchanged'; ending: string; call?: number; asks: Asked[] };

type Assignment = { fact: string; from: string; to: string };
export type Operation = { verb: string; connection: string; data: string[]; target: string; applied: boolean };
type Point = { at: number; step: number; id: string; attempt: number; retryable: boolean; actor: string; host: string };
export type Result = Point & {
  kind: 'result';
  outcome: string;
  sets: Assignment[];
  operations: Operation[];
  before: Places;
  after: Places;
  tests: Comparison[];
};
export type Event =
  | Result
  | (Point & { kind: 'entry'; tests: Comparison[] })
  | { kind: 'skip' | 'call'; at: number; step: number; tests: Comparison[] }
  | { kind: 'end'; at: number; ending: string; tests: Comparison[] };

/** Store writes commit together. Reads, requests and replies each have a delivery result.
 * Exhaustion is a route out of retry, never another operation. */
export function operationsOf(step: Step, outcome: string, stop: Entered): Operation[] {
  if (outcome === EXHAUSTED) return [];
  return step.acts.flatMap((act) => {
    const reply = repliesOf(step.fields, act).find((r) => r.outcome === outcome);
    const target = act.verb === 'reply' && stop.receiver ? stop.receiver : targetOf(act);
    const request = stop.taken?.request;
    const applied = act.verb === 'reply' || act.verb === 'read' ? stop.taken?.delivered?.[act.connection] === true
      : request?.sent ?? (goesOn(outcome) && !stop.callFault && !stop.absent.length);
    return [
      { verb: act.verb, connection: act.connection, target, data: act.data, applied },
      ...(reply ? [{ verb: 'reply', connection: act.connection, target: step.part, data: reply.data, applied: applied && !request?.missing.length }] : []),
    ];
  });
}

/** A read or reply can supply part of its list. Use the reported misses, since the
 * receiver may already have a copy. Inline replies report misses at the responder. */
export function partialDelivery(op: Operation, stop: Pick<Entered, 'absent' | 'callFault'>, taken: Pick<Taken, 'outcome' | 'request'>) {
  if (op.applied || op.data.length < 2 || (op.verb !== 'read' && op.verb !== 'reply')) return;
  if (stop.callFault || !goesOn(taken.outcome) || taken.request?.sent === false) return;
  const absent = new Set(taken.request?.missing ?? stop.absent);
  const received = op.data.filter((data) => !absent.has(data));
  if (!received.length || received.length === op.data.length) return;
  return { received, missing: op.data.filter((data) => absent.has(data)) };
}

/** A delete at a store also removes Data from its resources. */
export function touches(c: Course, op: Operation, data: string, shelf: string): boolean {
  return op.verb !== 'send' && op.verb !== 'reply' && op.data.includes(data) && (op.target === shelf || (op.verb === 'delete' && sameShelf(c.records, op.target, shelf)));
}

function rules(c: Course, checks: RuleTest[] = [], sets: Assignment[] = []): Comparison[] {
  return checks.map((test) => {
    const change = test.moment === 'change' ? sets.find(({ fact }) => fact === factOf(c.records.get(test.id)?.['change'])) : undefined;
    return { kind: 'rule', test, ...(change ? { change } : {}) };
  });
}

/** The start used by `unchanged` is the selected case, or the entry of this particular call. */
function endingTests(end: PathEnd | Left, start: Facts, now: Facts): Comparison[] {
  const at = { ending: end.ending, ...('step' in end ? { call: end.step } : {}) };
  const tests: Comparison[] = [];
  if (end.require.length) tests.push({ kind: 'require', ...at, asks: end.require });
  for (const { data } of end.unchanged) {
    const asks = Object.keys(start).filter((fact) => fact.startsWith(`${data}.`)).map((fact) => ({
      fact, wants: [start[fact]], is: now[fact], holds: start[fact] === now[fact],
    }));
    tests.push({ kind: 'unchanged', ...at, asks });
  }
  return tests;
}

function guards(stop: Entered): Comparison[] {
  const tests: Comparison[] = [];
  for (const choice of stop.choices) if (choice.asks.length) tests.push({ kind: 'choice', outcome: choice.id, asks: choice.asks });
  if (!stop.choices.some((choice) => choice.offered)) tests.push({ kind: 'stuck' });
  return tests;
}

/** A projection of the stops `follow` already produced. Never route, try another result,
 * or consult a saved journey. Each event is anchored to the exact occurrence on this path. */
export function eventsOf(c: Course, path: Path): Event[] {
  if (path.start === undefined) return [];
  const events: Event[] = [];
  const calls = new Map<number, Facts>();
  let at = 1;
  let attempt = 0;
  let now = path.start.facts;
  for (const stop of path.stops) {
    const step = c.steps[stop.step];
    if ('skipped' in stop) {
      events.push({ kind: 'skip', at, step: stop.step, tests: [{ kind: 'skip', asks: stop.skipped }] });
      continue;
    }
    const tests: Comparison[] = stop.absent.map((data) => ({ kind: 'absent', data, places: stop.where[data] ?? [] }));
    if (stop.when) tests.push({ kind: 'guard', asks: stop.when });
    if ('into' in stop) {
      calls.set(stop.step, stop.facts);
      events.push({ kind: 'call', at, step: stop.step, tests });
      continue;
    }
    if (stop.callFault) tests.push({ kind: 'call-fault', fault: stop.callFault });
    attempt = stop.again ? attempt + 1 : 1;
    const point = { at, step: stop.step, id: step.id, attempt, retryable: Object.values(step.on).includes('retry'), actor: String(step.fields['at']), host: step.part };
    tests.push(...rules(c, stop.checks), ...guards(stop));
    events.push({ kind: 'entry', ...point, tests });
    const taken = stop.taken;
    if (!taken) continue;
    now = taken.facts;
    const selected = step.outcomes.find(([id]) => id === taken.outcome)?.[1];
    const sets = assignments(selected?.['set'], stop.absent, taken.request)
      .map(([fact]) => ({ fact, from: stop.facts[fact], to: taken.facts[fact] }));
    const checked = rules(c, taken.checks, sets);
    if (taken.request) for (const data of taken.request.missing)
      checked.push({ kind: 'absent', data, part: taken.request.responder, places: taken.where[data] ?? [] });
    for (const left of taken.left ?? []) checked.push(...endingTests(left, calls.get(left.step) as Facts, now));
    events.push({
      kind: 'result', ...point, outcome: taken.outcome, sets, tests: checked,
      operations: operationsOf(step, taken.outcome, stop), before: stop.where, after: taken.where,
    });
    at++;
  }
  if (path.end) events.push({
    kind: 'end', at, ending: path.end.ending,
    tests: [...endingTests(path.end, path.start.facts, now), ...rules(c, path.end.checks)],
  });
  return events;
}

export function concerns(test: Comparison, data: string): boolean {
  const ofData = ({ fact }: { fact: string }) => fact.startsWith(`${data}.`);
  if (test.kind === 'absent') return test.data === data;
  if (test.kind === 'rule') return test.test.asks.some(ofData) || !!test.test.acts?.some((act) => act.data.includes(data)) || !!(test.change && ofData(test.change)) || !!test.test.after?.some(ofData);
  return test.kind !== 'stuck' && test.kind !== 'call-fault' && test.asks.some(ofData);
}

/** Which selected steps used this Data, including checks whose only mention is in a rule. */
export function uses(event: Event, data: string): boolean {
  return event.tests.some((test) => concerns(test, data)) || (event.kind === 'result' &&
    (event.sets.some(({ fact }) => fact.startsWith(`${data}.`)) || event.operations.some((op) => op.data.includes(data))));
}

/** At a choice the visible history ends on entry. Only next use and the separate chosen
 * result may look further, and only along the outcomes already selected. */
export function evidenceAt(events: readonly Event[], at: number) {
  const sources = new Map<string, Result>();
  const history: Event[] = [];
  let latest: Result | undefined;
  let selected: Result | undefined;
  for (const event of events) {
    if (event.at > at) break;
    if (event.kind === 'result') {
      if (event.at === at) {
        selected = event;
        break;
      }
      latest = event;
      for (const { fact, from, to } of event.sets) if (from !== to) sources.set(fact, event);
    }
    history.push(event);
  }
  const next = (data: string) => events.find((event) => event.at > at && uses(event, data));
  return { at, history, latest, selected, sources, next };
}
export type Evidence = ReturnType<typeof evidenceAt>;

/** Reads can follow a save, and a failed transaction can follow either. Keep each
 * distinct piece of evidence without inventing a separate value for a store. */
export function storeHistory(c: Course, evidence: Evidence, data: string, shelf: string) {
  type Transaction = { result: Result; operations: Operation[] };
  let latest: Transaction | undefined;
  let success: Transaction | undefined;
  let changed: Transaction | undefined;
  for (const result of evidence.history) {
    if (result.kind !== 'result') continue;
    const operations = result.operations.filter((op) => touches(c, op, data, shelf));
    if (!operations.length) continue;
    // A read can supply the item even when a write to the same shelf cannot commit.
    for (const applied of [true, false]) {
      const group = operations.filter((op) => op.applied === applied);
      if (!group.length) continue;
      latest = { result, operations: group };
      if (!applied) continue;
      success = latest;
      if (group.some((op) => op.verb !== 'read')) changed = latest;
    }
  }
  return { latest, success, changed };
}
