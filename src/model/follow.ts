import { emptyDelivery, enterOperation } from './delivery.ts';
import type { Arrival } from './delivery.ts';
import type { Asked, DataFacts, Entered, Into, Item, Journey, Lead, Left, Look, ModelRead, Path, PathEnd, RuleTest, Ruling, Skipped } from './answer.ts';
import { applied, askedOf, courseOf, endTests, factsAt, into, keptAt, keptTo, leaveTests, noteChange, noteEnd, noteEntry, noteStored, optionsOf, owes, passed, placesAt, recall, routed, sameShelf, storeOf, tested } from './course.ts';
import type { Block, Course, Kept, Memory, Note, Onward, Option, State, Step, Where } from './course.ts';
import { operationsOf } from './evidence.ts';
import { ofModel } from './folders.ts';
import { goesOn, isMap, prefix, targetOf } from './judge.ts';

/**
 * One path through a scenario, as a reader follows it on its page: a starting case, then an
 * outcome chosen at each step. Each move is made by the code the walk of `walk.ts` makes it with
 * (`course.ts`), so the path says what the walk would say along it. No walk of all paths is made:
 * only the path's own steps, and for each outcome offered on it the steps up to where it leads,
 * so a path can be followed again on each click. Here too is what the page draws beside it: the
 * items each store holds, what the path did to them, the facts the scenario uses, and the order of
 * the journeys the walk found, for a menu.
 */

/** Even a rule waiting for another scenario may have been judged on this path. */
export function walkedRule(ruling: Ruling): boolean {
  return ruling.state !== 'not-judged' || (ruling.waits !== undefined && ruling.waits.named !== true);
}

/**
 * The scenario of a model as the check walked it, from what `/api/model` answers: its records, and
 * the rules the walks noted, each the judging came to a state for, and each that waits for a
 * scenario or for a record it does not name; not those whose own file has an error, nor those
 * that name a record with an error, which no walk noted. Made once for a scenario, and followed
 * on each click.
 */
export function courseIn(model: ModelRead, scenarioId: string): Course {
  const records = new Map(model.records.filter((record) => ofModel(record.kind)).map((record) => [record.id, record.fields]));
  const rules = Object.entries(model.rulings ?? {})
    .filter(([, ruling]) => walkedRule(ruling))
    .map(([id]) => id);
  return courseOf(records, scenarioId, rules);
}

/** Keep the comparisons at the point the walk judges them. Entry breaks count for the move too. */
function keeping(met: ReadonlyMap<string, Asked[]>, entry: string[] = []) {
  const checks: RuleTest[] = [];
  const broken = new Set(entry);
  const note: Note = (id, rule, _who, breaks, key, moment, state, acts) => {
    const verdict = !breaks ? 'holds' : owes(rule, key) ? 'debt' : 'broken';
    const after = met.get(id);
    checks.push({
      id, moment, verdict, asks: askedOf(state, rule['must']),
      ...(after !== undefined ? { after } : {}),
      ...(acts !== undefined ? { acts: acts.map((act) => ({ verb: act.verb, connection: act.connection, data: act.data, target: targetOf(act) })) } : {}),
    });
    if (verdict === 'broken') broken.add(id);
    return verdict === 'broken';
  };
  return { note, result: () => ({ broken: [...broken].sort(), ...(checks.length ? { checks } : {}) }) };
}

/** The scenarios entered that a move leaves, as a lead and a move say them: the step that entered each, by its place, and the ending. */
const leftOf = (c: Course, onward: Onward): { left?: { step: number; ending: string }[] } =>
  onward.left === undefined ? {} : { left: onward.left.map((leave) => ({ step: (c.blocks[leave.block] as Block).enter, ending: leave.ending })) };

/** Where an outcome leads: what it routes to, past the steps whose `when` does not hold once it is applied; and the scenarios entered that it leaves. */
function leadOf(c: Course, index: number, option: Option, state: State, arrival: Arrival): Lead {
  const after = applied(c, index, option.id, option.outcome, state, arrival);
  const first = routed(c, index, option.id);
  const left = leftOf(c, first);
  let onward = first;
  while (!('ending' in onward) && !onward.again) {
    const test = tested(c.steps[onward.step] as Step, after.state, after.where, false, after.delivery);
    if (test.holds) return { step: onward.step, ...left };
    onward = passed(c, onward.step);
  }
  return 'ending' in onward ? { ending: onward.ending, why: onward.why, ...left } : { step: onward.step, again: true, ...left };
}

/** What an ending asks of the path that reaches it, and the rules of end the path breaks there; nothing at `review`. */
function endOf(c: Course, ending: string, why: string, state: State, now: Memory, start: State, met: ReadonlyMap<string, Asked[]>): PathEnd {
  if (ending === 'review') return { ending, why, require: [], unchanged: [], broken: [] };
  const end = keeping(met);
  noteEnd(c, ending, state, now, end.note);
  return { ending, why, ...endTests(c, ending, state, start), ...end.result() };
}

/**
 * Follows a path: the starting case `start`, by its place in `course.starts`, and the outcomes
 * `taken` in order, one at each step entered that runs a flow. Gives each step the path reaches,
 * what holds there and after each outcome, the rules each move breaks, each scenario entered that
 * it leaves, and where the reader stands: at the last step entered, to choose, or at the end. A
 * step that enters a scenario asks for no outcome: the path goes on into it. Where an outcome
 * cannot be taken, or more are taken than the path has room for, it stops there and says why.
 */
export function follow(c: Course, start: number, taken: readonly string[]): Path {
  const begin = c.starts[start];
  if (begin === undefined) return { stops: [], cannot: { why: 'no-case' } };
  if (c.missing !== undefined || c.steps.length === 0) return { start: begin, stops: [], cannot: { why: 'no-walk' } };
  const stops: (Skipped | Entered | Into)[] = [];
  let index = 0;
  let again = false;
  let state: State = begin.facts;
  let where: Where = begin.where;
  let delivery = emptyDelivery();
  const met = new Map<string, Asked[]>();
  const remember = (id: string, asks: Asked[]) => met.set(id, asks);
  let mem = recall(c, state, undefined, remember);
  let next = 0;
  /** What is kept where the path entered each scenario it is inside. */
  let kept: Kept = [];
  for (;;) {
    const step = c.steps[index] as Step;
    const test = tested(step, state, where, again, delivery);
    let onward: Onward;
    if (!test.holds) {
      stops.push({ step: index, skipped: test.asks, absent: test.absent, facts: factsAt(c, state), where: placesAt(where) });
      onward = passed(c, index);
    } else if (step.enters !== undefined) {
      stops.push({ step: index, into: step.enters, ...(test.asks.length ? { when: test.asks } : {}), absent: test.absent, facts: factsAt(c, state), where: placesAt(where) } satisfies Into);
      kept = [...kept, keptAt(c, index, state)];
      onward = into(index);
    } else {
      const arrival = enterOperation(c.records, step, where, delivery, test.absent);
      const entry = keeping(met);
      noteEntry(c, index, state, entry.note, arrival.reply);
      // Entered again by a retry, the step offers `exhausted` too, after the outcomes of its flow: it changes no fact.
      const options = optionsOf(c, index, state, again);
      const stop: Entered = {
        step: index,
        ...(again ? { again: true as const } : {}),
        absent: arrival.absent,
        ...(arrival.fault && { callFault: arrival.fault }),
        ...(arrival.reply && { receiver: arrival.reply.receiver }),
        facts: factsAt(c, state),
        where: placesAt(arrival.where),
        ...(test.asks.length ? { when: test.asks } : {}),
        ...entry.result(),
        choices: options.map((option) => ({ id: option.id, name: String(option.outcome['name'] ?? ''), offered: option.offered, asks: option.asks, ...(option.offered ? { leads: leadOf(c, index, option, state, arrival) } : {}) })),
      };
      stops.push(stop);
      if (next === taken.length) return { start: begin, stops };
      const outcome = taken[next] as string;
      const option = options.find((each) => each.id === outcome);
      if (option === undefined || !option.offered) return { start: begin, stops, cannot: { why: option === undefined ? 'unknown' : 'not-offered', index: next } };
      next++;
      // The move breaks what its entry broke, and what its outcome breaks.
      const moved = keeping(met, stop.broken);
      const after = applied(c, index, outcome, option.outcome, state, arrival);
      noteChange(c, index, outcome, option.outcome, state, after.state, mem, moved.note);
      if (after.fault) stop.callFault = after.fault;
      if (after.absent) stop.absent = [...new Set([...stop.absent, ...after.absent])];
      delivery = after.delivery;
      noteStored(c, index, outcome, state, after.state, moved.note, after.reply);
      onward = routed(c, index, outcome);
      // Each scenario entered that the outcome leaves: what its ending asks, against where the path entered it.
      const left = (onward.left ?? []).map((leave): Left => ({ step: (c.blocks[leave.block] as Block).enter, ending: leave.ending, ...leaveTests(c, index, leave, after.state, kept) }));
      stop.taken = {
        outcome, ...(after.request && { request: after.request }),
        ...(after.delivered && { delivered: after.delivered }),
        facts: factsAt(c, after.state), where: placesAt(after.where), ...moved.result(), ...(left.length > 0 ? { left } : {}),
      };
      state = after.state;
      where = after.where;
    }
    if ('ending' in onward) {
      const end = endOf(c, onward.ending, onward.why, state, recall(c, state, mem, remember), begin.facts, met);
      return { start: begin, stops, end, ...(next < taken.length ? { cannot: { why: 'ended' as const, index: next } } : {}) };
    }
    mem = recall(c, state, mem, remember);
    kept = keptTo(c, kept, onward.step);
    index = onward.step;
    again = onward.again;
  }
}

/**
 * The items of a scenario's stores: each Data a flow of a step creates, reads, updates or deletes
 * in a store or one of its resources. Use only the payload of each operation, in the order
 * of the first step that touches each item.
 */
export function itemsOf(c: Course): Item[] {
  const items = new Map<string, Item>();
  for (const step of c.steps)
    for (const act of step.stored) {
      const to = String(act.fields['to']);
      if (prefix(to) !== 'store' && prefix(to) !== 'resource') continue;
      for (const data of act.data) if (!items.has(`${to} ${data}`)) items.set(`${to} ${data}`, { store: storeOf(c.records, to), ...(prefix(to) === 'resource' ? { resource: to } : {}), data });
    }
  return [...items.values()];
}

/**
 * What a path did so far to each item of the scenario's stores, as the walk places it: after an
 * `ok`, what is taken out of a store, and of a resource and the store it is in, first; then what a
 * create or an update puts in. A read stores nothing. An item is `stored` exactly where the walk
 * has its Data at its resource, or its store.
 */
export function looksOf(c: Course, path: Path): Look[] {
  const looks: Look[] = itemsOf(c).map((item) => ({ ...item, look: 'untouched' }));
  const stored = new Set<Look>();
  for (const stop of path.stops) {
    if (!('choices' in stop) || stop.taken === undefined) continue;
    const step = c.steps[stop.step] as Step;
    if (!step.stored.length) continue;
    const actions = operationsOf(step, stop.taken.outcome, stop).filter((op) => op.applied);
    for (const look of looks) {
      const place = look.resource ?? look.store;
      const acts = actions.filter((act) => act.data.includes(look.data));
      const to = (verb: string) => acts.filter((act) => act.verb === verb).map((act) => act.target);
      let now: Look['look'] | undefined;
      if ([...to('create'), ...to('update')].includes(place)) now = 'stored';
      else if (to('delete').some((shelf) => sameShelf(c.records, shelf, place))) now = 'taken-out';
      else if (to('read').includes(place) && !stored.has(look)) now = 'read';
      if (now === undefined) continue;
      look.look = now;
      look.step = stop.step;
      if (now === 'stored') stored.add(look);
    }
  }
  return looks;
}

/**
 * The facts a scenario uses: each Data whose facts its `init`, a step's `when`, an outcome's
 * `when` or `set`, or an ending's `require` names, with the groups of it named, each in order of
 * first appearance.
 */
export function factsOf(c: Course): DataFacts[] {
  const found = new Map<string, string[]>();
  const add = (map: unknown) => {
    if (!isMap(map)) return;
    for (const [data, groups] of Object.entries(map)) {
      if (!isMap(groups)) continue;
      const known = found.get(data) ?? [];
      for (const group of Object.keys(groups)) if (!known.includes(group)) known.push(group);
      found.set(data, known);
    }
  };
  const init = c.scenario['init'];
  for (const each of Array.isArray(init) ? init : [init]) add(each);
  for (const step of c.steps) {
    for (const map of Array.isArray(step.when) ? step.when : [step.when]) add(map);
    for (const [, outcome] of step.outcomes) {
      for (const map of Array.isArray(outcome['when']) ? outcome['when'] : [outcome['when']]) add(map);
      add(outcome['set']);
    }
  }
  for (const ends of [c.ends, ...c.blocks.map((block) => block.ends)])
    for (const ending of Object.values(ends)) if (isMap(ending)) for (const map of Array.isArray(ending['require']) ? ending['require'] : [ending['require']]) add(map);
  return [...found].map(([data, groups]) => ({ data, groups }));
}

/**
 * The order of a scenario's journeys for a menu, by their places in the walk's list: those whose
 * every outcome is `ok` or begins with `ok-` first, the one that takes the most outcomes at the
 * top; then the others, the one that takes the fewest first; the walk's own order where they tie.
 */
export function menuOrder(journeys: readonly Journey[]): number[] {
  const taken = (index: number) => (journeys[index] as Journey).moves.flatMap((move) => (move.outcome !== undefined ? [move.outcome] : []));
  const smooth = (index: number) => taken(index).every(goesOn);
  const all = journeys.map((_, index) => index);
  return [...all.filter(smooth).sort((a, b) => taken(b).length - taken(a).length || a - b), ...all.filter((index) => !smooth(index)).sort((a, b) => taken(a).length - taken(b).length || a - b)];
}
