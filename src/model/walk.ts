import { deliveryKey, emptyDelivery, enterOperation, sameShelf } from './delivery.ts';
import type { Delivery } from './delivery.ts';
import type { Asked, Replay, CourseStep, Journey, Move, StepPath } from './answer.ts';
import { EXHAUSTED, MOST_CONFIGURATIONS, OUTSIDE, applied, courseOf, endTests, factsAt, holds, into, isMet, keptAt, keptTo, leaveTests, noteChange, noteEnd, noteEntry, noteStored, optionsOf, owes, passed, placesAt, recall, routed, tested } from './course.ts';
import type { Block, Course, Kept, Memory, Note, Onward, State, Step, Where } from './course.ts';
import { goesOn, pairs, strings } from './judge.ts';
import type { Noted, Records } from './judge.ts';

/**
 * The walk of a scenario, as `spec/02-run.md` says it. A configuration is one step with the tag
 * of every fact the scenario or a rule it meets names, where each Data is, the delivery state
 * (open calls and missed deliveries), the starting case, whether the step is entered again by a
 * retry, so that `exhausted` is offered there, and for a rule with `after` whether that has
 * held. Each configuration is walked once, so the walk ends; a scenario of more configurations than `MOST_CONFIGURATIONS` is not walked. What it finds is said as findings, each at a step or an ending of the
 * scenario, or of a scenario a step of it enters, inside which a configuration also holds what was
 * kept at the entry; what each journey came to as its endings; which steps and endings of each
 * such scenario it reached; and what it noted of each rule of place, of state and of end, for
 * `judge.ts` to judge. What each move does is `course.ts`'s, which `follow.ts` takes along one
 * path too.
 */

/**
 * What the walk found that a rule of `02-run.md` says, at a place of the file of its `home`: the
 * scenario walked, or one a step of it enters, in whose own words it is said.
 */
export type Finding = { examples?: Replay[]; rule: string; home: string; path: string; message: string; fix: string };

/** How a mend names the recipe that shows it: by the command that prints the recipe. A test holds each name to a recipe that is there. */
const recipe = (name: string): string => `\`seefore guide ${name}\``;

/** What a walk reached of each scenario it laid in, its own among them, by id: whether it entered each of its steps, by their places, and whether it reached each of its declared endings. */
export type Reach = Record<string, { steps: { own: string; at: number; entered: boolean }[]; ends: Record<string, boolean> }>;

/** What the walk of one scenario came to. */
export type Walked = {
  /** For each ending, the review among them, how many journeys reach it: each its own way there, with its own facts at the end. */
  endings: Record<string, number>;
  /** Why each journey that ends at `review` ends there: an outcome of a step, `exhausted` among them, or a step past which the steps ran out. */
  review: string[];
  findings: Finding[];
  /** How many configurations the walk visited. */
  configurations: number;
  /** Whether the scenario has more configurations than a walk takes: then it is not walked, and its one finding says so. */
  tooLarge?: true;
  /** What the walk noted of each rule of place, of state and of end that it met. */
  noted: Record<string, Noted>;
  /** The rules that a journey of this scenario breaks. */
  broken: string[];
  /** What it reached of itself and of each scenario it enters; none where it is not walked. */
  reach: Reach;
  /** Declared outcomes offered at an entered flow, including choices absent from the saved journeys. */
  offers: Map<string, Set<string>>;
  /** Where a step of it enters a scenario, the steps its journeys take, by whose places a move names its step. */
  steps?: CourseStep[];
  /**
   * The journeys to follow: one for each way to each ending that `endings` counts, the shortest,
   * and one through each break of a rule that none of those passes. Those to a declared ending
   * first, in the order of `ends`, then those to `review`; the shorter first.
   */
  journeys: Journey[];
  /** Paths for step links only, kept separate from the examples and ending counts. */
  stepPaths?: StepPath[];
};

const quote = (text: string): string => `\`${text}\``;
/** A count as a message says it, its thousands set apart: `10 000`. */
export const counted = (count: number): string => String(count).replace(/\B(?=(\d{3})+$)/g, ' ');

/** One configuration as the queue holds it. */
type Configuration = { delivery: Delivery; step: number; state: State; from: number; where: Where; key: string; again: boolean; memory: Memory; kept: Kept };

/**
 * Walks one scenario whose records, all it needs, have no error, and notes on the way each rule of
 * place, of state and of end among `rules`, each sound in its form.
 */
export function walk(records: Records, scenarioId: string, rules: readonly string[] = []): Walked {
  return walkCourse(courseOf(records, scenarioId, rules));
}

type Query = { via?: ReadonlySet<number>; rule?: string; ending?: string };
type Route = { start: number; taken: string[] };

/** A query reuses the walk's transient graph. Only the choices on one path escape it. */
export function walkCourse(c: Course, query: Query): Route | undefined;
export function walkCourse(c: Course): Walked;
export function walkCourse(c: Course, query?: Query): Walked | Route | undefined {
  const scenarioId = c.id;
  // A walk asks that the records its scenario needs have no error. Read by force, a model may have a step that names no flow, or enters no scenario or one it is inside already, which no walk can take.
  if (c.missing !== undefined) throw new Error(`The step ${quote(c.missing)} names no flow it can run, nor a scenario it can enter, so the scenario ${quote(scenarioId)} cannot be walked.`);
  if (c.steps.length === 0) throw new Error(`The scenario ${quote(scenarioId)} has no executable steps.`);
  const { steps, blocks, ends, names, starts } = c;
  /** What is said of a scenario that is not walked, at the field that makes it so large; `laid`, where the steps of the scenarios it enters, laid in, are already more than a walk takes. */
  const tooLarge = (path: string, configurations: number, laid = false): Walked | undefined => query ? undefined : ({
    endings: {},
    review: [],
    findings: [
      {
        rule: 'run-too-large',
        home: scenarioId,
        path,
        message: laid
          ? `With the steps of the scenarios it enters laid in, the scenario has more than ${counted(MOST_CONFIGURATIONS)} steps: more than a walk takes. It is not walked.`
          : `The scenario has more than ${counted(MOST_CONFIGURATIONS)} configurations${path === 'init' ? ' in its starting cases alone: each combination of the tags `init` lists is one' : ': each starting case at each step, with each combination of facts it can have there'}. It is not walked.`,
        fix: laid ? 'Enter fewer scenarios, or split the scenario in two.' : path === 'steps' ? `Simplify independent branches in ${quote(scenarioId)} or split this scenario.${starts.length > 1 ? ' Also check the ' + starts.length + ' starting cases.' : ''}` : `Let \`init\` list fewer tags for a fact, or split the scenario in two. ${recipe('starting-in-the-middle')} lists whole cases.`,
      },
    ],
    configurations,
    noted: {},
    broken: [],
    reach: {},
    offers: new Map(),
    journeys: [],
    tooLarge: true,
  });
  if (c.tooLong) return tooLarge('steps', 0, true);
  if (c.tooMany) return tooLarge('init', 0);
  const findings = new Map<string, Finding>();
  const captured = new Set<string>();
  let reachedEnd: string | undefined;
  // The graph already holds the first path to each configuration. Capture only
  // a new observation, before equal messages or terminal states are merged.
  function rememberExample(id: string, examples: Replay[]) {
    if (!here) return;
    const node = seen.get(here)!;
    const step = steps[node.step]!.id;
    const key = JSON.stringify([id, node.from, step, reachedEnd]);
    if (captured.has(key)) return;
    captured.add(key);
    const took = pathTo(here).flatMap(({edge}) => edge.outcome ? [edge.outcome] : []);
    const at = took.length + 1;
    if (moving?.outcome) took.push(moving.outcome);
    examples.push({ kind: 'trace', model: 'before', scenario: scenarioId, case: node.from + 1, took,
      at: reachedEnd ? took.length + 1 : at, ...(reachedEnd ? { ending: reachedEnd } : { step }) });
  }
  const misses = (asks: Asked[]) => asks.filter(t => !t.holds).map(t => `${t.fact}=${t.is} (needs ${t.wants.join(' or ')})`).join(', ');
  /** A finding at a place of the file of `home`: the scenario walked, unless a step of it entered another. */
  const find = (rule: string, path: string, message: string, fix: string | (() => string), home = scenarioId) => {
    const key = `${rule} ${home} ${path} ${message}`;
    if (!findings.has(key)) findings.set(key, { rule, home, path, message, fix: typeof fix === 'string' ? fix : fix() });
    if (here) rememberExample(key, findings.get(key)!.examples ??= []);
  };
  /** A finding at a step, at its place in the file of its own scenario. */
  const findAt = (rule: string, index: number, message: string, fix: string | (() => string)) => {
    const step = steps[index] as Step;
    find(rule, `steps[${step.at}]`, message, fix, step.home);
  };

  const noted: Record<string, Noted> = {};
  const broken = new Set<string>();
  /** Notes that a rule looked at something; where it breaks, that it breaks, or that the record it names stands in debt. */
  const note: Note = (id, rule, who, breaks, key = who, _moment, _state, acts) => {
    const seen = (noted[id] ??= { looked: 0, breaks: new Set(), owed: new Set(), met: false });
    seen.looked++;
    for (const act of acts ?? []) for (const target of act.targets ?? []) (seen.targets ??= new Set()).add(target);
    if (!breaks) return false;
    const samples = seen.examples ??= new Map<string, Replay[]>();
    const examples = samples.get(who) ?? [];
    rememberExample(`${id} ${who}`, examples);
    samples.set(who, examples);
    if (owes(rule, key)) {
      seen.owed.add(key);
      return false;
    }
    seen.breaks.add(who);
    broken.add(id);
    if (noting !== '') breaksAt.set(noting, (breaksAt.get(noting) ?? new Set()).add(id));
    return true;
  };
  const met = (id: string) => {
    (noted[id] ??= { looked: 0, breaks: new Set(), owed: new Set(), met: false }).met = true;
  };
  /** What has held of each rule with `after`, noting for each that a journey met it. */
  const remember = (state: State, before?: Memory): Memory => {
    for (const [id, rule] of c.watched) if (noted[id]?.met !== true && holds(state, rule['after'])) met(id);
    const mem = recall(c, state, before);
    for (const [id] of c.memory) if (mem[id] === true) met(id);
    return mem;
  };

  const whereKey = (where: Where) =>
    Object.keys(where)
      .sort()
      .map((data) => `${data}@${[...(where[data] as string[])].sort().join('+')}`)
      .join(';');
  /**
   * How the walk left a configuration: the step it took or skipped, and where it went, a configuration
   * or an ending; and, as it left, what held after the move on this way: a configuration and an
   * ending keep what held on the first way that reached them, and another way may have its places
   * in another order, or others at an ending.
   */
  type Edge = { missed?: string[]; opened?: string; step: number; outcome?: string; again?: true; entered?: true; left?: { step: number; ending: string }[]; to?: string; end?: string; state?: State; where?: Where };
  const seen = new Map<string, { step: number; edges: string[]; dead: boolean; state: State; where: Where; from: number; parent?: { key: string; edge: Edge }; out: Edge[] }>();
  /** The move being made: set before a configuration is visited or an ending reached from it. */
  let moving: Edge | undefined;
  /** Where the walk notes a break: a move of a configuration, as `key#outcome`, its entry, as `key#`, or an ending, as `end#…`. */
  let noting = '';
  const breaksAt = new Map<string, Set<string>>();
  /**
   * Each move made, and each entry, by what makes it: the step, the facts, the starting case, where
   * each Data is once the flow's Data came, the memory, and the outcome; with how many entries
   * afresh made it, whether a step a retry entered again made it, and where the walk first noted
   * it. A step a retry entered again with the facts it had makes the moves it made before: the move
   * is noted once for all such entries, and as often as entries afresh make it, so that the count
   * is one whichever comes first; a move noted fewer times shares the breaks of the first.
   */
  const made = new Map<string, { afresh: number; again: boolean; at: string }>();
  /** Whether a move is noted: a step a retry entered `again` notes it only where no entry made it before; an entry afresh, always, but the first after one entered again noted it. */
  const first = (making: string, again: boolean): boolean => {
    const was = made.get(making);
    if (was === undefined) {
      made.set(making, { afresh: again ? 0 : 1, again, at: noting });
      return true;
    }
    const noted = !again && !(was.again && was.afresh === 0);
    if (!again) was.afresh++;
    else was.again = true;
    if (noted) return true;
    const broke = breaksAt.get(was.at);
    if (broke !== undefined) breaksAt.set(noting, broke);
    return false;
  };
  /** The first way the walk found to each ending with each result and facts, by those three. */
  const witnesses = new Map<string, { ending: string; why: string; key: string; edge: Edge; state: State; where: Where; broken: Set<string> }>();
  /** First configuration that entered each step, in breadth-first order. */
  const entered = new Map<number, string>();
  const offers = new Map<string, Set<string>>();
  const queue: Configuration[] = [];
  // By the ending's id, in a map of its own: a plain object answers `constructor` though no journey ended there.
  const endings = new Map<string, Set<string>>();
  const review: string[] = [];
  /** The endings of the scenarios entered that a journey left at, as `block|ending`. */
  const leftAt = new Set<string>();
  let here: string | undefined;
  /** Whether the walk met one configuration more than it takes. */
  let over = false;

  /** What is kept at the entry of each block a configuration is inside: nothing where no ending of them names a Data in `unchanged`. */
  const keptKey = (kept: Kept): string => (kept.every((each) => Object.keys(each).length === 0) ? '' : `|${kept.map((each) => Object.keys(each).map((name) => each[name]).join(',')).join(';')}`);
  const visit = (step: number, state: State, from: number, where: Where, before: Memory | undefined, delivery: Delivery, again = false, kept: Kept = []) => {
    if (over) return;
    // A step a retry entered again is not the step entered afresh: its `when` is not tested, and `exhausted` is offered there.
    const mem = remember(state, before);
    const key = `${again ? 'again' : ''}${step}|${names.map((name) => state[name]).join(',')}|${from}|${whereKey(where)}${deliveryKey(delivery)}|${c.memory.map(([id]) => (mem[id] ? 1 : 0)).join('')}${keptKey(kept)}`;
    if (!seen.has(key)) {
      if (seen.size >= MOST_CONFIGURATIONS) {
        over = true;
        return;
      }
      seen.set(key, { step, edges: [], dead: false, state, where, from, out: [], ...(here !== undefined && moving !== undefined ? { parent: { key: here, edge: moving } } : {}) });
      queue.push({ delivery, step, state, from, where, key, again, memory: mem, kept });
    }
    if (here !== undefined) {
      seen.get(here)?.edges.push(key);
      if (moving !== undefined) seen.get(here)?.out.push({ ...moving, to: key, state, where });
    }
  };
  /** Ends a journey; `exit` false where the way there decides nothing, which `run-no-exit` does not take for an exit, and `anew` false after a move made before. */
  const openedAt = (pair: string) => {
    if (!here) return;
    const edge = moving?.opened === pair ? moving : pathTo(here).findLast(item => item.edge.opened === pair)?.edge;
    return edge && steps[edge.step]?.id;
  };
  const end = (ending: string, state: State, from: number, why: string, mem: Memory, where: Where, delivery: Delivery, exit = true, anew = true, cause?: { step: number; said: string }) => {
    const way = `${why}|${names.map((name) => state[name]).join(',')}`;
    // What has held by the end of the journey, at `review` too, where no rule of end binds it.
    const now = remember(state, mem);
    // A journey that met the `after` of a rule of end and one that did not are two witnesses, so that neither lends the other a break.
    const witness = `${ending}|${way}|${c.afterEnds.map(([id]) => (now[id] === true ? 1 : 0)).join('')}`;
    if (here !== undefined) {
      seen.get(here)?.edges.push(exit ? 'end' : 'undecided');
      if (moving !== undefined) {
        seen.get(here)?.out.push({ ...moving, end: witness, state, where });
        if (!witnesses.has(witness)) witnesses.set(witness, { ending, why, key: here, edge: moving, state, where, broken: new Set() });
      }
    }
    reachedEnd = ending;
    endings.set(ending, (endings.get(ending) ?? new Set<string>()).add(way));
    if (ending === 'review') {
      review.push(why);
      if (cause) incomplete(cause.step, cause.said);
      return;
    }
    for (const pair of delivery.open) {
      const [connection, host] = pair.split(':');
      find('run-unanswered', `ends.${ending}`, `At ${quote(ending)}, ${quote(host)} still awaits a reply on ${quote(connection)}.`, () => {
        const opener = openedAt(pair);
        return `${opener ? 'Opened by ' + quote(opener) + ' in the first example. ' : ''}Model its delivery or loss. Omit \`reply: later\` for a one-way send.`;
      });
    }
    noting = `end#${witness}`;
    if (anew) noteEnd(c, ending, state, now, note);
    const asks = endTests(c, ending, state, starts[from]?.facts ?? {});
    if (!isMet(asks.require)) find('run-ending', `ends.${ending}`, `A journey reaches the ending ${quote(ending)} after ${quote(why)}, and its \`require\` does not hold there. ${misses(asks.require)}.`, 'Route that outcome elsewhere, or add the missing step.');
    for (const { data, holds: same } of asks.unchanged)
      if (!same) find('run-changed', `ends.${ending}`, `A journey reaches the ending ${quote(ending)} after ${quote(why)} with ${quote(data)} changed from the start.`, `Route that outcome to another ending, or undo the change first. ${recipe('refused-and-nothing-changed')} shows it.`);
  };
  /**
   * Goes on where a move made at the step `at` leads: into a configuration, or to an ending; and on
   * the way judges each ending of a scenario entered that it leaves at: its `require`, and its
   * `unchanged` against what was kept where the journey entered it. No rule of end binds a journey
   * there: it has not ended.
   */
  const toward = (onward: Onward, at: number, state: State, from: number, where: Where, mem: Memory, kept: Kept, delivery: Delivery, exit = true, anew = true) => {
    for (const leave of onward.left ?? []) {
      leftAt.add(`${leave.block}|${leave.ending}`);
      const scenario = (blocks[leave.block] as Block).scenario;
      const asks = leaveTests(c, at, leave, state, kept);
      const path = `ends.${leave.ending}`;
      if (!isMet(asks.require)) find('run-ending', path, `A journey reaches the ending ${quote(leave.ending)} after ${quote(leave.why)}, and its \`require\` does not hold there. ${misses(asks.require)}.`, 'Route that outcome elsewhere, or add the missing step.', scenario);
      for (const { data, holds: same } of asks.unchanged)
        if (!same) find('run-changed', path, `A journey reaches the ending ${quote(leave.ending)} after ${quote(leave.why)} with ${quote(data)} changed from the start.`, `Route that outcome to another ending, or undo the change first. ${recipe('refused-and-nothing-changed')} shows it.`, scenario);
    }
    if ('ending' in onward) end(onward.ending, state, from, onward.why, mem, where, delivery, exit, anew, onward.cause);
    else visit(onward.step, state, from, where, mem, delivery, onward.again, keptTo(c, kept, onward.step));
  };
  /** The scenarios a move leaves, as a move of a journey says them: the step that entered each, by its place, and the ending. */
  const leaving = (onward: Onward): { left?: { step: number; ending: string }[] } => (onward.left === undefined ? {} : { left: onward.left.map((leave) => ({ step: (blocks[leave.block] as Block).enter, ending: leave.ending })) });

  starts.forEach((start, index) => {
    here = undefined;
    moving = undefined;
    visit(0, start.facts, index, start.where, undefined, emptyDelivery());
  });
  // Breadth first, by a cursor into the queue, which only grows.
  for (let head = 0; head < queue.length && !over; head++) {
    const { step: index, state, from, where, delivery, key, again, memory: mem, kept } = queue[head] as Configuration;
    const step = steps[index] as Step;
    here = key;
    moving = undefined;
    reachedEnd = undefined;
    const absent = (data: string, w: Where, response?: { part: string; outcome: string }) => {
      // A Data that only a person outside has is at no place: no send of theirs that goes on brought it.
      const places = (w[data] ?? []).filter((place) => place !== OUTSIDE);
      const said = places.length > 0 ? `at ${places.map(quote).join(', ')}` : (w[data] ?? []).includes(OUTSIDE) ? 'only with someone outside, who has not sent it here' : 'nowhere';
      findAt(
        'run-absent',
        index,
        response
          ? `At step ${quote(step.own)}, outcome ${quote(response.outcome)} requires ${quote(response.part)} to reply with ${quote(data)}, but it is ${said}.`
          : `The step ${quote(step.own)} uses ${quote(data)} at ${quote(step.part)}, but it is ${said}.`,
        () => {
          if (response) return `Make ${quote(data)} available at ${quote(response.part)} before it replies to ${quote(step.part)}. Check the request and response payloads.`;
          if (step.acts.some(a => a.verb === 'reply' && a.data.includes(data)))
            return `The reply needs ${quote(data)} on entry. Produce it in an earlier step. Setting it on the reply is too late.`;
          const path = pathTo(key);
          const missed = path.findLast(({edge}) => edge.missed?.includes(`${step.part}:${data}`));
          if (missed) {
            const prior = steps[missed.edge.step]!;
            const op = prior.acts.find(a => a.verb === 'send' || a.data.includes(data));
            const outcome = missed.edge.outcome!;
            if (op?.verb === 'reply' && goesOn(outcome))
              return `${quote(prior.id)} at ${quote(prior.part)} needs ${quote(data)} on entry to reply on ${quote(op.connection)} to ${quote(step.part)}. Produce it before the reply.`;
            if (op?.verb === 'send' && goesOn(outcome)) {
              const reply = prior.outcomes.find(([id]) => id === outcome)?.[1].reply;
              return strings(reply).includes(data)
                ? `Check that the responder on ${quote(op.connection)} has ${quote(data)} before replying to ${quote(step.part)} at ${quote(prior.id)}.`
                : `${quote(prior.id)} declares no inline reply with ${quote(data)} on ${quote(outcome)}. Deliver it to ${quote(step.part)} before use or route this result away from the consumer.`;
            }
            const example = op?.verb === 'read' ? 'a-lookup-that-finds-nothing' : 'telling-the-caller';
            return `${quote(prior.id)} returned ${quote(outcome)}${op ? ' on ' + quote(op.connection) : ''} without delivering ${quote(data)} to ${quote(step.part)}. Retry or route this result away from the consumer. See ${recipe(example)}.`;
          }
          const act = step.acts.find(a => a.verb === 'read' && !a.data.includes(data)
            && (a.fields.data === undefined || strings(a.fields.data).includes(data))
            && places.some(place => sameShelf(c.records, String(a.fields.to), place)));
          if (act) return `The read on ${quote(act.connection)} lists [${act.data.join(', ')}]. Include ${quote(data)} if this read should deliver it.`;
          for (const {edge} of path) {
            const producer = steps[edge.step]!;
            const result = producer.outcomes.find(([id]) => id === edge.outcome)?.[1];
            if (pairs(result?.set).some(([fact]) => fact.startsWith(data + '.')))
              return `Inspect the assignment in ${quote(producer.id)} at ${quote(producer.part)}. Check the selected host, request and reply payloads before ${quote(step.id)} at ${quote(step.part)}. See ${recipe('work-handed-over-through-a-store')} and ${recipe('telling-the-caller')}.`;
          }
          return `Deliver it before use, or route a failed delivery away from the consumer. See ${recipe('work-handed-over-through-a-store')} and ${recipe('telling-the-caller')}.`;
        },
      );
    };
    const reportCall = (fault: 'run-no-call' | 'run-open-call') => {
      const connection = quote(step.acts[0]!.connection);
      const opener = fault === 'run-open-call' && openedAt(`${step.acts[0]!.connection}:${step.part}`);
      const why = fault === 'run-no-call' ? 'has no pending call' : 'would have more than one matching call';
      findAt(fault, index, `The step ${quote(step.own)} ${why} on ${connection}.`,
        fault === 'run-no-call' ? 'Open the call with reply: later on a successful send.' : `Finish the previous call${opener ? ' opened by ' + quote(opener) : ''} before reusing the connection.`);
    };
    const test = tested(step, state, where, again, delivery);
    for (const data of test.absent) absent(data, where);
    if (!test.holds) {
      moving = { step: index };
      toward(passed(c, index), index, state, from, where, mem, kept, delivery);
      continue;
    }
    if (!entered.has(index)) entered.set(index, key);
    // A step that enters a scenario runs no flow: the journey goes on at that scenario's first step, and keeps what its endings ask to be unchanged.
    if (step.enters !== undefined) {
      moving = { step: index, entered: true };
      toward(into(index), index, state, from, where, mem, [...kept, keptAt(c, index, state)], delivery);
      continue;
    }
    const arrival = enterOperation(c.records, step, where, delivery, test.absent);
    if (arrival.fault) reportCall(arrival.fault);
    for (const data of arrival.absent) if (!test.absent.includes(data)) absent(data, arrival.where);
    // A retry skips the step guard. Even with identical facts and places, an
    // input missing at that guard can now be usable, changing which sets apply.
    const missing = arrival.absent.toSorted().join(',');
    const making = `${index}|${names.map((name) => state[name]).join(',')}|${from}|${whereKey(arrival.where)}${deliveryKey(delivery)}|${missing}|${c.memory.map(([id]) => (mem[id] ? 1 : 0)).join('')}#`;
    noting = `${key}#`;
    if (first(making, again)) noteEntry(c, index, state, note, arrival.reply);
    // No outcome of the flow can happen: the step is stuck, and `exhausted` is not offered.
    const offered = optionsOf(c, index, state, again).filter((each) => each.offered);
    // Record offers before any routes merge. Neither the implicit ok nor exhausted is a declaration.
    if (step.fields['outcomes'] !== undefined) {
      const ids = offers.get(step.flow) ?? new Set<string>();
      for (const { id } of offered) if (id !== EXHAUSTED) ids.add(id);
      offers.set(step.flow, ids);
    }
    if (offered.length === 0) {
      findAt('run-no-outcome', index, `At the step ${quote(step.own)} no outcome of ${quote(step.flow)} can happen: the \`when\` of each fails.`, 'Add the outcome for that case, or put a `when` on the step.');
      (seen.get(key) as { dead: boolean }).dead = true;
      continue;
    }
    for (const { id: outcome, outcome: chosen } of offered) {
      // Only end() can attribute an ending to evidence on this branch.
      reachedEnd = undefined;
      noting = `${key}#${outcome}`;
      const onward = routed(c, index, outcome);
      moving = { step: index, outcome, ...(again ? { again: true as const } : {}), ...leaving(onward) };
      const anew = first(`${making}${outcome}`, again);
      const after = applied(c, index, outcome, chosen, state, arrival);
      if (anew) noteChange(c, index, outcome, chosen, state, after.state, mem, note);
      if (after.delivery.failed.size > 0) {
        const newMisses = [...after.delivery.failed].filter(pair => !delivery.failed.has(pair));
        if (newMisses.length) moving.missed = newMisses;
      }
      if (after.delivery.open.size > delivery.open.size) moving.opened = [...after.delivery.open].find(pair => !delivery.open.has(pair));
      if (after.fault) reportCall(after.fault);
      if (after.request) for (const data of after.request.missing) absent(data, after.where, { part: after.request.responder, outcome });
      for (const data of after.absent ?? []) if (!arrival.absent.includes(data)) absent(data, after.where);
      if (anew) noteStored(c, index, outcome, state, after.state, note, after.reply);
      // Used-up tries are an exit of the step for `run-no-exit` only where `on` sends them to an ending of its scenario or `next`: with no route, or to `review`, nothing is decided.
      const way = Object.hasOwn(step.on, EXHAUSTED) ? step.on[EXHAUSTED] : undefined;
      const own = step.inside.length === 0 ? ends : (blocks[step.inside.at(-1) as number] as Block).ends;
      const exit = outcome !== EXHAUSTED || way === 'next' || (typeof way === 'string' && Object.hasOwn(own, way));
      toward(onward, index, after.state, from, after.where, mem, kept, after.delivery, exit, anew);
    }
  }
  here = undefined;
  noting = '';
  if (over) return tooLarge('steps', seen.size);
  if (query) return matchingPath(query);

  // A configuration from which no ending can be reached, but by used-up tries that `on` decides nothing of.
  const canEnd = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const [key, node] of seen)
      if (!canEnd.has(key) && node.edges.some((edge) => edge === 'end' || canEnd.has(edge))) {
        canEnd.add(key);
        grew = true;
      }
  }
  /**
   * Where the journeys from a step that enters a scenario reach no ending: the nearest step where
   * one is stuck, as no result is possible there or none leads to another step; and whether a way
   * gets past the scenario it enters, out at one of its endings or by passing the step by.
   */
  const stuckAfter = (index: number, from: string): { stuck: number; past: boolean } => {
    const block = (steps[index] as Step).block;
    const after = block === undefined ? steps.length : (blocks[block] as Block).after;
    const queue = [from];
    const done = new Set(queue);
    let stuck: number | undefined;
    let past = false;
    for (let head = 0; head < queue.length; head++) {
      const node = seen.get(queue[head] as string) as NonNullable<ReturnType<typeof seen.get>>;
      if (node.step >= after) past = true;
      if (stuck === undefined && (node.dead || node.edges.every((edge) => (seen.get(edge)?.step ?? node.step) === node.step))) stuck = node.step;
      for (const edge of node.edges)
        if (seen.has(edge) && !done.has(edge)) {
          done.add(edge);
          queue.push(edge);
        }
    }
    return { stuck: stuck ?? index, past };
  };
  for (const [key, node] of seen) {
    if (canEnd.has(key) || node.dead) continue;
    here = key;
    moving = undefined;
    reachedEnd = undefined;
    const step = steps[node.step] as Step;
    // A step that enters a scenario has no result, no `retry` and no `exhausted` of its own: the step where the journey is stuck is named.
    const retries = node.edges.some(edge => seen.get(edge)?.step === node.step);
    if (step.enters !== undefined || !retries) {
      const { stuck, past } = stuckAfter(node.step, key);
      const at = steps[stuck] as Step;
      findAt(
        'run-no-exit',
        node.step,
        !step.enters ? `From the step ${quote(step.own)} a journey can reach no ending. It gets stuck at ${quote(at.id)}.` : past ? `From the step ${quote(step.own)} a journey can reach no ending: past ${quote(step.enters)}, each way comes to a step where it is stuck.` : `From the step ${quote(step.own)} a journey can reach no ending: no way through ${quote(step.enters)} reaches one of its endings.`,
        `Mend the step ${quote(at.own)} of ${quote(at.home)}, where the journey is stuck: give it a result that is possible there and goes on or ends.`,
      );
      continue;
    }
    findAt('run-no-exit', node.step, `From the step ${quote(step.own)} a journey can reach no ending: what is possible there comes back to it.`, 'Route the step\'s `exhausted` to an ending or `next`, or give it a result that is possible there and goes on or ends.');
  }
  function incomplete(at: number, said: string) {
    const step = steps[at] as Step;
    // The tries at a step are used up, and its `on` names no `exhausted`.
    if (said === `${step.own}.${EXHAUSTED}` && !Object.hasOwn(step.on, EXHAUSTED))
      findAt('scenario-incomplete', at, `A journey ends at \`review\`: the tries at the step ${quote(step.own)} are used up, and nothing says what follows.`, `Give the step an \`exhausted\`: an ending, or \`next\`. ${recipe('a-retry-that-runs-out')} shows it.`);
    else if (said.startsWith('after skipping ')) findAt('scenario-incomplete', at,
      `A journey ends at \`review\`: ${said}.`, 'Add a reachable fallback step or route the preceding decision to an ending. A skipped step has no outcome to route.');
    else findAt('scenario-incomplete', at, `A journey ends at \`review\`: ${said}.`, 'Decide what happens there: an ending, or `next`.');
  }
  here = undefined;
  if (c.scenario['init'] !== undefined) find('scenario-assumes', 'init', 'The journey starts with facts that `init` sets: they are assumed, not confirmed by a flow.', `None, where the journey starts in the middle of a thing's life. ${recipe('starting-in-the-middle')} shows it.`);
  // What the walk reached of each scenario it laid in: a step of one that is entered twice is reached where either is entered.
  const reach: Reach = { [scenarioId]: { steps: [], ends: Object.fromEntries(Object.keys(ends).map((ending) => [ending, endings.has(ending)])) } };
  blocks.forEach((block, index) => {
    const ends = (reach[block.scenario] ??= { steps: [], ends: {} }).ends;
    for (const ending of Object.keys(block.ends)) ends[ending] = ends[ending] === true || leftAt.has(`${index}|${ending}`);
  });
  steps.forEach((step, index) => {
    const own = (reach[step.home] as Reach[string]).steps;
    own[step.fileIndex] = { own: step.own, at: step.at, entered: own[step.fileIndex]?.entered === true || entered.has(index) };
  });
  const journeys = journeysOf();
  const stepPaths = pathsForLinks(journeys);
  return {
    endings: Object.fromEntries([...endings].map(([ending, journeys]) => [ending, journeys.size])),
    review: [...new Set(review)],
    findings: [...findings.values()],
    configurations: seen.size,
    noted,
    broken: [...broken].sort(),
    reach,
    offers,
    ...(blocks.length > 0 ? { steps: steps.map((step): CourseStep => ({ id: step.id, ...(step.enters !== undefined ? { scenario: step.enters } : { flow: step.flow }), home: step.home, at: step.at, inside: step.inside.map((block) => (blocks[block] as Block).enter) })) } : {}),
    journeys,
    ...(stepPaths.length ? { stepPaths } : {}),
  };

  /** Once two routes merge, the first route alone cannot tell whether the other
   * passed through a step or broke a rule. Keep at most four visits per configuration. */
  function matchingPath({ via, rule, ending }: Query): Route | undefined {
    type Visit = { key: string; hitVia: boolean; hitRule: boolean; previous?: Visit; outcome?: string };
    const pending: Visit[] = [];
    const visited = new Set<string>();
    const enqueue = (visit: Visit) => {
      const id = `${visit.hitVia}|${visit.hitRule}|${visit.key}`;
      if (visited.has(id)) return;
      visited.add(id);
      pending.push(visit);
    };
    const route = (visit: Visit): Route => {
      const taken: string[] = [];
      for (let at: Visit | undefined = visit; at; at = at.previous)
        if (at.outcome !== undefined) taken.push(at.outcome);
      return { start: seen.get(visit.key)!.from, taken: taken.reverse() };
    };
    const breaks = (at: string) => rule !== undefined && breaksAt.get(at)?.has(rule) === true;
    const allowPrefix = ending === undefined && (via !== undefined || rule !== undefined);
    let prefix: Visit | undefined;
    // The walk queued all starting cases before expanding any of them.
    for (const { key } of queue.slice(0, starts.length)) enqueue({ key, hitVia: !via, hitRule: !rule });
    for (let head = 0; head < pending.length; head++) {
      const here = pending[head];
      const { key } = here;
      const node = seen.get(key)!;
      // The walk queued this configuration before testing the guard. A
      // dead flow passed it and ran entry checks, but has no outgoing edge.
      if (node.dead && allowPrefix && (here.hitVia || via?.has(node.step)) && (here.hitRule || breaks(`${key}#`))) prefix ??= here;
      for (const edge of node.out) {
        const entered = edge.entered === true || edge.outcome !== undefined;
        const hitVia = here.hitVia || (entered && via?.has(node.step) === true);
        const onEntry = here.hitRule || (entered && breaks(`${key}#`));
        if (allowPrefix && hitVia && onEntry) prefix ??= here;
        const hitRule = onEntry || (edge.outcome !== undefined && breaks(`${key}#${edge.outcome}`));
        const next = { key: edge.to ?? key, hitVia, hitRule, previous: here, outcome: edge.outcome };
        if (edge.end !== undefined) {
          if (ending !== undefined && witnesses.get(edge.end)?.ending !== ending) continue;
          if (hitVia && (hitRule || breaks(`end#${edge.end}`))) return route(next);
        } else {
          // A result break needs this outcome on the replay, even when
          // the successor was already visited or has no way to an ending.
          if (allowPrefix && hitVia && hitRule) prefix ??= next;
          enqueue(next);
        }
      }
    }
    return prefix && route(prefix);
  }

  /** The edges from a starting case to a configuration, by the way the walk first found it. */
  function pathTo(key: string): { key: string; edge: Edge }[] {
    const path: { key: string; edge: Edge }[] = [];
    for (let child = key, at = seen.get(key)?.parent; at !== undefined; child = at.key, at = seen.get(at.key)?.parent) path.push({ key: at.key, edge: { ...at.edge, to: child } });
    return path.reverse();
  }

  /** Two branches can reach the same ending with the same facts. Keep just the choices
   * up to each missing root step, longest paths first so one path covers its earlier steps. */
  function pathsForLinks(journeys: Journey[]): StepPath[] {
    const missing = new Map([...entered].filter(([index]) => steps[index]!.inside.length === 0));
    for (const journey of journeys) {
      for (const move of journey.moves) if (move.outcome !== undefined || move.entered) missing.delete(move.step);
    }
    const paths: StepPath[] = [];
    for (const [index, key] of [...missing].reverse()) {
      if (!missing.has(index)) continue;
      const taken: string[] = [];
      const at: Record<number, number> = {};
      for (const { key: before, edge } of pathTo(key)) {
        if (missing.get(edge.step) === before) {
          at[edge.step] = taken.length;
          missing.delete(edge.step);
        }
        if (edge.outcome !== undefined) taken.push(edge.outcome);
      }
      at[index] = taken.length;
      paths.push({ start: seen.get(key)!.from, taken, at });
    }
    return paths;
  }

  /** The journeys to follow, from the ways the walk took: see `Walked`. */
  function journeysOf(): Journey[] {
    const brokenAt = (key: string, edge: Edge): string[] => (edge.outcome === undefined ? [] : [...new Set([...(breaksAt.get(`${key}#`) ?? []), ...(breaksAt.get(`${key}#${edge.outcome}`) ?? [])])].sort());
    /** The move an edge makes: what holds after it is what holds in the configuration it reaches, or at the ending. */
    const moveOf = (key: string, edge: Edge, state: State, where: Where): Move => ({
      step: edge.step,
      ...(edge.outcome !== undefined ? { outcome: edge.outcome } : {}),
      ...(edge.again ? { again: true as const } : {}),
      ...(edge.entered ? { entered: true as const } : {}),
      ...(edge.left !== undefined ? { left: edge.left } : {}),
      facts: factsAt(c, state),
      where: placesAt(where),
      broken: brokenAt(key, edge),
    });
    const after = (edge: Edge): { state: State; where: Where } => {
      if (edge.state !== undefined && edge.where !== undefined) return { state: edge.state, where: edge.where };
      const reached = edge.to !== undefined ? seen.get(edge.to) : undefined;
      const witness = edge.end !== undefined ? witnesses.get(edge.end) : undefined;
      return reached ?? witness ?? { state: {}, where: {} };
    };
    const journey = (path: { key: string; edge: Edge }[], id: string, witness: NonNullable<ReturnType<typeof witnesses.get>>): Journey => {
      const first = seen.get(path[0]?.key ?? witness.key);
      const from = first?.from ?? 0;
      const start = starts[from] ?? { facts: {}, where: {} };
      return {
        case: from,
        start: { facts: factsAt(c, first?.state ?? start.facts), where: placesAt(first?.where ?? start.where) },
        moves: path.map(({ key, edge }) => {
          const { state, where } = after(edge);
          return moveOf(key, edge, state, where);
        }),
        ending: witness.ending,
        why: witness.why,
        broken: [...(breaksAt.get(`end#${id}`) ?? [])].sort(),
      };
    };
    const order = (ending: string) => (ending === 'review' ? Number.MAX_SAFE_INTEGER : Object.keys(ends).indexOf(ending));
    const found: Journey[] = [...witnesses].map(([id, witness]) => journey([...pathTo(witness.key), { key: witness.key, edge: { ...witness.edge, end: id } }], id, witness));
    // A break no journey passes: the way to it, then the shortest way on from it to an ending.
    const passed = new Set(found.flatMap((each) => [...each.moves.flatMap((move) => move.broken), ...each.broken]));
    for (const [at, rules] of breaksAt) {
      if ([...rules].every((rule) => passed.has(rule)) || at.startsWith('end#')) continue;
      const [key = '', outcome] = at.split('#');
      const edge = seen.get(key)?.out.find((each) => outcome === '' ? each.outcome !== undefined : each.outcome === outcome);
      if (edge === undefined) continue;
      const path = [...pathTo(key), { key, edge }];
      // Onwards, breadth first, to the nearest ending.
      const came = new Map<string, { key: string; edge: Edge }>();
      let last: { key: string; edge: Edge } | undefined = edge.end !== undefined ? { key, edge } : undefined;
      const queue = edge.to !== undefined ? [edge.to] : [];
      const done = new Set(queue);
      for (let head = 0; last === undefined && head < queue.length; head++) {
        const current = queue[head] as string;
        for (const next of seen.get(current)?.out ?? []) {
          if (next.end !== undefined) {
            last = { key: current, edge: next };
            break;
          }
          if (next.to === undefined || done.has(next.to)) continue;
          done.add(next.to);
          came.set(next.to, { key: current, edge: next });
          queue.push(next.to);
        }
      }
      if (last === undefined) continue;
      const onwards: { key: string; edge: Edge }[] = [];
      if (last.key !== key || last.edge !== edge) {
        onwards.unshift(last);
        for (let at = came.get(last.key); at !== undefined; at = came.get(at.key)) onwards.unshift(at);
      }
      const witness = witnesses.get(last.edge.end as string);
      if (witness === undefined) continue;
      const added = journey([...path, ...onwards], last.edge.end as string, witness);
      found.push(added);
      for (const rule of [...added.moves.flatMap((move) => move.broken), ...added.broken]) passed.add(rule);
    }
    return found.sort((a, b) => order(a.ending) - order(b.ending) || a.moves.length - b.moves.length);
  }
}
