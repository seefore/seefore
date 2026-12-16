import { OUTSIDE, appOf, finishOperation, missed } from './delivery.ts';
import type { Arrival, Delivery, Result } from './delivery.ts';
import { actsOf, arrival, factOf, goesOn, isMap, list, outcomesOf, outsider, pairs, strings, whereFits } from './judge.ts';
import type { Act, Records } from './judge.ts';
import type { Asked, Facts, Places, RequestResult, RuleTest, StartCase } from './answer.ts';
import { STORE_VERBS } from './folders.ts';
import { fileSteps } from './steps.ts';
import type { FileStep, Stage } from './steps.ts';

/**
 * A scenario made ready to walk, and each thing a move of `spec/02-run.md` does, once: test a
 * step's `when`, bring in what its flow uses, offer its outcomes, apply the one chosen, route it,
 * judge an ending, and note the rules of the team on the way. `walk.ts` walks every path with
 * these, and `follow.ts` one path that a reader chooses; neither does any of it itself.
 */

/** A rule of the team, by its id, with its fields. */
type Ruled = [string, Readonly<Record<string, unknown>>];

/**
 * A step of the course as a mapping: a step of the scenario, or of a scenario a step of it enters,
 * laid in after the step that enters it; its ids; and what its flow does there. A step that enters
 * a scenario has no flow: its part, and whether someone outside acts there, are those of the first
 * flow of the scenario it enters, where its `when` is tested.
 */
export type Step = {
  /** The flow it runs; `''` for a step that enters a scenario. */
  flow: string;
  /** The scenario it enters, in place of a flow, and the block of the course that scenario's steps make, by its place in `blocks`. */
  enters?: string;
  block?: number;
  /** Its id for a journey: its own, after the id of each step that entered a scenario it is inside, as `roll-back/release`. */
  id: string;
  /** Its own id in the scenario whose file it is written in: its `id`, else its flow's, or the scenario's it enters. */
  own: string;
  /** The source scenario, raw YAML index and index among its executable steps, both from 0. */
  home: string;
  at: number;
  fileIndex: number;
  /** The stage of the outer journey, including inside calls. */
  stage?: Stage;
  /** The blocks it is inside, by their places in `blocks`, the outermost first. */
  inside: number[];
  in?: string;
  /** Its condition: a state map, or a list of them, any of which may hold. */
  when?: unknown;
  on: Record<string, unknown>;
  /** The part that runs it: the app its `in` names, else its flow's part; a component's first app. */
  part: string;
  /**
   * Whether someone outside acts in it: a person, or a system marked `external: true`. As for what
   * starts a journey, where a thing is, is not asked of them; what they use that is nowhere yet is
   * at an outside system from then on, and with a person, who is no place, outside.
   */
  outside: boolean;
  /** The fields of its flow; none where it names no flow. */
  fields: Readonly<Record<string, unknown>>;
  /** Its flow's outcomes, in file order: its own, or one `ok`. */
  outcomes: [string, Record<string, unknown>][];
  /** Its flow's acts, and those of them on a store. */
  acts: Act[];
  stored: Act[];
  /** The Data that pass on a store verb. */
  touched: Set<string>;
};

/**
 * The steps of a scenario entered at a step, as the course lays them in after that step: the step
 * that enters it, the scenario, where the course goes on past its steps, its endings, and the
 * facts the walk keeps as they were at the entry, for the `unchanged` of those endings.
 */
export type Block = {
  /** The step that enters it, by its place in the steps. */
  enter: number;
  scenario: string;
  /** The place of the first step past its steps. */
  after: number;
  /** Its declared endings, by id. */
  ends: Record<string, unknown>;
  /** The facts of each Data its endings name in `unchanged`, as `data.group`: none where they name none. */
  kept: string[];
};

/**
 * A scenario made ready to walk: its steps, with those of each scenario a step enters laid in
 * after that step; its endings, the facts the walk tracks, its starting cases, and the rules of
 * place, of state and of end that it meets. `starts` is what a reader reads; the rest is for the walk.
 */
export type Course = {
  replyRules: Ruled[];
  records: Records;
  /** The scenario's id, and its fields. */
  id: string;
  scenario: Readonly<Record<string, unknown>>;
  steps: Step[];
  /** The scenarios its steps enter, by the steps that enter them. */
  blocks: Block[];
  /** The declared endings, by id. */
  ends: Record<string, unknown>;
  /** The facts the walk tracks, each as `data.group`, sorted. */
  names: string[];
  /** Each starting case, in the walk's order: each trigger, each case of `init`, each combination of the tags a case lists. */
  starts: StartCase[];
  /** Whether it has more starting cases than a walk has configurations: then none is made, and the scenario is not walked. */
  tooMany?: true;
  /** Whether its steps, with those of the scenarios it enters laid in, are more than a walk has configurations: then no more are laid, no starting case is made, and the scenario is not walked. */
  tooLong?: true;
  /** The first step that names no flow, or enters no scenario, one with no step, or one that is being laid in already, by its id: then the scenario cannot be walked. */
  missing?: string;
  /** For each step, the rules of place its flow brings a thing to, with the moments it does. */
  placed: [string, Readonly<Record<string, unknown>>, ReturnType<typeof arrival>][][];
  /** The rules of state of a fact a step sets. */
  stated: Ruled[];
  /** The rules of end. */
  ended: Ruled[];
  /** The rules of state with `never` and `after` whose fact no step sets: whether a journey meets `after` is noted all the same. */
  watched: Ruled[];
  /** The rules with `after`, which remember in each configuration whether it has held; and those of them of end. */
  memory: Ruled[];
  afterEnds: Ruled[];
};

/**
 * Where each Data is, at the parts and in the stores it has reached. `~outside` marks a
 * Data that a person used while it was nowhere: a person is no place, and no part of ours has it
 * until a send of theirs that goes on brings it. What an outside system used so is at that system.
 */
export type Where = Readonly<Record<string, readonly string[]>>;

/** The facts as the walk holds them: each tracked fact, as `data.group`, with its tag. */
export type State = Record<string, string>;

/** What the walk remembers of each rule with `after`: whether it has held. */
export type Memory = Record<string, boolean>;

/**
 * Notes that a rule looked at something, and whether it breaks there: `who` is what breaks it,
 * `key` what its `debt` names. The replay also receives the exact evaluation point and values.
 * Gives whether that is a break that does not stand in debt.
 */
export type Note = (id: string, rule: Readonly<Record<string, unknown>>, who: string, breaks: boolean, key: string, moment: RuleTest['moment'], state: State, acts?: Act[]) => boolean;

/**
 * The way out of a step that a retry entered again, as its `on` names it: the tries are used up.
 * A reserved word: no result of a flow, and no ending, is called so. Nothing counts the tries.
 */
export const EXHAUSTED = 'exhausted';
/** The caption of `exhausted`, where the page offers it beside the outcomes of the step's flow. */
export const EXHAUSTED_NAME = 'The tries are used up';

/**
 * A scenario entered that a journey leaves at one of its endings: its block, by its place in
 * `blocks`; the ending; and the result that led there, as that scenario's own steps name it.
 */
export type Leave = { block: number; ending: string; why: string };

/**
 * Where a journey goes after a move: to a step, entered again where a retry routes it; or to an
 * ending, `review` among them, with the result that led there. `left` holds each scenario entered
 * that the move leaves on the way, the innermost first. At `review`, `cause` is the step that
 * says why, by its place in the steps, and why in the words of that step's own scenario.
 */
export type Onward = ({ step: number; again: boolean } | { ending: string; why: string; cause?: { step: number; said: string } }) & { left?: Leave[] };

export { OUTSIDE, sameShelf, storeOf } from './delivery.ts';

/** Whether a fact has one of the tags a state map asks of it. */
const meets = (state: State, fact: string, tags: readonly string[]): boolean => tags.includes(state[fact] as string);
/** Whether a state map holds. */
export const holds = (state: State, map: unknown): boolean => pairs(map).every(([fact, tags]) => meets(state, fact, tags));
/** Each fact a state map asks, with the tags it wants, the tag it has, and whether that is one of them. */
const asked = (state: State, map: unknown): Asked[] => pairs(map).map(([fact, tags]) => ({ fact, wants: tags, is: state[fact] ?? 'unset', holds: meets(state, fact, tags) }));

/**
 * Each fact a `when` or a `require` asks: of one state map, its facts; of a list of two maps or
 * more, any of which may hold, the facts of each with the map they stand in, `way`. A list of one
 * map is that map.
 */
export function askedOf(state: State, value: unknown): Asked[] {
  const maps = list(value);
  return maps.length > 1 ? maps.flatMap((map, way) => asked(state, map).map((each) => ({ ...each, way }))) : asked(state, maps[0]);
}

/**
 * Whether what a `when` or a `require` asks is met: every fact of its one state map; or, of a
 * list, every fact of one of its maps. What asks nothing is met.
 */
export function isMet(asks: readonly Asked[]): boolean {
  const ways = [...new Set(asks.map((each) => each.way))];
  return ways.length === 0 || ways.some((way) => asks.filter((each) => each.way === way).every((each) => each.holds));
}

/** The Data that a state map names, or the maps of a list, each once: whichever map holds, the part that tests them looks at each. */
const dataOf = (value: unknown): string[] => [...new Set(list(value).flatMap((map) => Object.keys(isMap(map) ? map : {})))];

/** The demands of a rule: a state map, or a list of them, any of which may hold. */
const demands = (rule: Readonly<Record<string, unknown>>): unknown[] => list(rule['must']);
/** Whether a state breaks a rule: it bans the thing, or no state map of its `must` holds. */
const breaksRule = (rule: Readonly<Record<string, unknown>>, state: State): boolean => rule['never'] === true || !demands(rule).some((demand) => holds(state, demand));
/** Whether the record a break names stands in the rule's `debt`. */
export const owes = (rule: Readonly<Record<string, unknown>>, key: string): boolean => strings(rule['debt']).includes(key);

/**
 * The most configurations a walk takes, the starting cases among them: `run-too-large` of
 * `spec/02-run.md`. Each fact that `init` gives two tags doubles the starting cases, so that
 * twenty of them are a million; a scenario past this is not walked, and is told so.
 */
export const MOST_CONFIGURATIONS = 10_000;

/** Expand one init map within the same budget for walks and comparisons. */
export function initialStates(given: ReadonlyMap<string, string[]>, names: readonly string[], remaining: number): State[] | undefined {
  if (remaining < 1) return;
  let states: State[] = [{}];
  for (const name of names) {
    const tags = given.get(name) ?? ['unset'];
    if (states.length * tags.length > remaining) return;
    states = states.flatMap((state) => tags.map((tag) => ({ ...state, [name]: tag })));
  }
  return states;
}

/** Makes a scenario of a model ready to walk, with each rule of place, of state and of end among `rules`, each sound in its form. */
export function courseOf(records: Records, scenarioId: string, rules: readonly string[] = []): Course {
  const scenario = records.get(scenarioId) ?? {};
  const fields = (id: unknown): Readonly<Record<string, unknown>> => (typeof id === 'string' ? (records.get(id) ?? {}) : {});
  const steps: Step[] = [];
  const blocks: Block[] = [];
  let missing: string | undefined;
  // Where a step of it enters a scenario, the course holds no more steps than a walk has configurations: a scenario of more cannot be walked whole, and no more are laid.
  const root = fileSteps(scenario['steps']);
  const entering = root.some(({ step }) => typeof step['scenario'] === 'string' && step['flow'] === undefined);
  let tooLong = false;
  /**
   * Lays the steps of a scenario into the course: a step that runs a flow as it is, and a step that
   * enters a scenario as itself, then the steps of that scenario, laid in by the same means. `path`
   * holds the ids of the steps that entered the scenarios it is inside, `inside` their blocks, and
   * `laying` the scenarios being laid in: one that is among them is not laid in again.
   */
  const lay = (home: string, written: FileStep[], path: readonly string[], inside: readonly number[], laying: readonly string[], callerStage?: Stage) => {
    written.forEach(({ step, at, index: fileIndex, stage: heading }) => {
      if (tooLong) return;
      if (entering && steps.length >= MOST_CONFIGURATIONS) {
        tooLong = true;
        return;
      }
      const stage = inside.length === 0 ? heading : callerStage;
      const placed = {
        home, at, fileIndex, inside: [...inside],
        ...(stage !== undefined ? { stage } : {}),
        ...(isMap(step['when']) || Array.isArray(step['when']) ? { when: step['when'] } : {}),
        on: isMap(step['on']) ? step['on'] : {},
      };
      // A step that names a scenario and no flow enters it.
      if (typeof step['scenario'] === 'string' && step['flow'] === undefined) {
        const entered = step['scenario'];
        const own = String(step['id'] ?? entered);
        const index = steps.length;
        const enter: Step = { ...placed, flow: '', enters: entered, own, id: [...path, own].join('/'), part: '', outside: false, fields: {}, outcomes: [], acts: [], stored: [], touched: new Set() };
        steps.push(enter);
        // A scenario that is no record, that has no step, or that is being laid in already, cannot be walked: the course stops at it.
        const inner = fileSteps(records.get(entered)?.['steps']);
        if (inner.length === 0 || laying.includes(entered)) {
          missing ??= enter.id;
          return;
        }
        const block = blocks.length;
        const ends = isMap(records.get(entered)?.['ends']) ? (records.get(entered)?.['ends'] as Record<string, unknown>) : {};
        blocks.push({ enter: index, scenario: entered, after: index + 1, ends, kept: [] });
        enter.block = block;
        lay(entered, inner, [...path, own], [...inside, block], [...laying, entered], stage);
        (blocks[block] as Block).after = steps.length;
        // Its `when` is tested where the first flow of the scenario it enters is, looked for through a first step that enters one in turn.
        const first = steps.slice(index + 1, steps.length).find((each) => each.enters === undefined);
        if (first !== undefined) Object.assign(enter, { part: first.part, outside: first.outside });
        return;
      }
      const flow = String(step['flow']);
      const own = fields(flow);
      const acts = actsOf(records, own);
      const stored = acts.filter((each) => (STORE_VERBS as readonly string[]).includes(each.verb));
      const outcomes = outcomesOf(own);
      const id = String(step['id'] ?? step['flow']);
      if (!records.has(flow)) missing ??= [...path, id].join('/');
      steps.push({
        ...placed,
        flow,
        own: id,
        id: [...path, id].join('/'),
        ...(typeof step['in'] === 'string' ? { in: step['in'] } : {}),
        part: typeof step['in'] === 'string' ? step['in'] : appOf(records, own['at']),
        outside: outsider(records, own['at']),
        fields: own,
        outcomes,
        acts,
        stored,
        touched: new Set(stored.flatMap((each) => each.data)),
      });
    });
  };
  lay(scenarioId, root, [], [], [scenarioId]);
  const ends = isMap(scenario['ends']) ? scenario['ends'] : {};

  // The facts the walk tracks: those the steps test and set, the endings ask, the rules it meets name, and the starting cases give.
  const tracked = new Set<string>();
  const scan = (map: unknown) => pairs(map).forEach(([fact]) => tracked.add(fact));
  for (const step of steps) {
    for (const map of list(step.when)) scan(map);
    for (const [, outcome] of step.outcomes) {
      for (const map of list(outcome['when'])) scan(map);
      scan(outcome['set']);
    }
  }
  /** The facts of each Data that the endings name in `unchanged`, as `data.group`. */
  const unchangedOf = (endings: Record<string, unknown>): string[] =>
    Object.values(endings).flatMap((ending) => (isMap(ending) ? strings(ending['unchanged']).flatMap((data) => Object.keys(isMap(fields(data)['states']) ? (fields(data)['states'] as object) : {}).map((group) => `${data}.${group}`)) : []));
  for (const endings of [ends, ...blocks.map((block) => block.ends)]) {
    for (const ending of Object.values(endings)) if (isMap(ending)) for (const map of list(ending['require'])) scan(map);
    for (const fact of unchangedOf(endings)) tracked.add(fact);
  }
  for (const block of blocks) block.kept = [...new Set(unchangedOf(block.ends))].sort();
  // The rules the walk meets: each rule of end; each rule of place where a step's flow brings its thing there; each rule of state of a fact a step sets.
  const ruled = rules.map((id): Ruled => [id, fields(id)]);
  const ended = ruled.filter(([, rule]) => rule['kind'] === 'end');
  const replyRules = steps.some((step) => step.fields.reply || step.outcomes.some(([, o]) => Array.isArray(o.reply)))
    ? ruled.filter(([, rule]) => rule.kind === 'place' && (rule.by === undefined || strings(rule.by).includes('reply')))
    : [];
  const placed = steps.map((step) =>
    // A step that enters a scenario brings nothing in: its flows do, each at its own step.
    (step.enters !== undefined ? [] : ruled)
      .filter(([, rule]) => rule['kind'] === 'place')
      .map(([id, rule]): Course['placed'][number][number] => [id, rule, arrival(records, step.fields, rule, step.part, step.acts.filter((act) => act.verb !== 'reply'))])
      .filter(([, , moments]) => moments.size > 0),
  );
  const set = new Set(steps.flatMap((step) => step.outcomes.flatMap(([, outcome]) => pairs(outcome['set']).map(([fact]) => fact))));
  const stated = ruled.filter(([, rule]) => rule['kind'] === 'state' && set.has(factOf(rule['change'])));
  // A rule of state with `never` and `after` whose fact no step sets: this scenario cannot break it, but whether a journey meets its `after` is noted all the same, outside the configurations.
  const watched = ruled.filter(([, rule]) => rule['kind'] === 'state' && rule['never'] === true && rule['after'] !== undefined && !set.has(factOf(rule['change'])));
  for (const [, rule] of replyRules) for (const demand of demands(rule)) scan(demand);
  for (const each of placed) for (const [, rule] of each) for (const demand of demands(rule)) scan(demand);
  for (const [, rule] of [...stated, ...ended]) {
    scan(rule['after']);
    for (const demand of demands(rule)) scan(demand);
  }
  // The facts of such an `after` that no step sets keep the tag they start with: tracking them adds no configuration.
  for (const [, rule] of watched) scan(rule['after']);
  const cases = Array.isArray(scenario['init']) ? scenario['init'] : [scenario['init'] ?? {}];
  for (const each of cases) scan(each);
  const names = [...tracked].sort();

  // Each starting case: each trigger, each case of `init`, and each combination of the tags a case lists. What a trigger brings is at the part of the first step; nowhere where someone outside acts in it.
  const triggers = scenario['trigger'] === undefined ? [undefined] : Array.isArray(scenario['trigger']) ? scenario['trigger'] : [scenario['trigger']];
  const first = steps[0];
  const starts: StartCase[] = [];
  let tooMany = false;
  triggers.forEach((trigger: unknown, index) => {
    const data = isMap(trigger) ? strings(trigger.data) : [];
    const where: Places = first === undefined || first.outside ? {} : Object.fromEntries(data.map((each) => [each, [first.part]]));
    // Who or what starts it: its `by`, else the one its `over` starts at.
    const over = isMap(trigger) && typeof trigger['over'] === 'string' ? trigger['over'] : undefined;
    const by = isMap(trigger) && typeof trigger['by'] === 'string' ? trigger['by'] : over !== undefined && typeof fields(over)['from'] === 'string' ? (fields(over)['from'] as string) : undefined;
    const said = isMap(trigger) ? { trigger: { index, name: String(trigger['name'] ?? ''), ...(by !== undefined ? { by } : {}), ...(over !== undefined ? { over } : {}), data } } : {};
    cases.forEach((each: unknown, init) => {
      if (tooMany || tooLong) return;
      const given = new Map(pairs(each));
      const states = initialStates(given, names, MOST_CONFIGURATIONS - starts.length);
      if (!states) {
        tooMany = true;
        return;
      }
      for (const state of states) starts.push({ ...said, init, assumed: Object.fromEntries([...given.keys()].map((name) => [name, state[name] as string])), facts: state, where: Object.fromEntries(Object.entries(where).map(([key, at]) => [key, [...at]])) });
    });
  });
  // The rules with `after` remember, in each configuration, whether it has held.
  const memory = [...stated, ...ended].filter(([, rule]) => rule['after'] !== undefined);
  const afterEnds = ended.filter(([, rule]) => rule['after'] !== undefined);
  return { records, replyRules, id: scenarioId, scenario, steps, blocks, ends, names, starts: tooMany ? [] : starts, ...(tooMany ? { tooMany } : {}), ...(tooLong ? { tooLong } : {}), ...(missing !== undefined ? { missing } : {}), placed, stated, ended, watched, memory, afterEnds };
}

/** Every fact the walk tracks, with its tag: `unset` where nothing set it. */
export const factsAt = (c: Course, state: State): Facts => Object.fromEntries(c.names.map((name) => [name, state[name] ?? 'unset']));
/** Show parts and stores. Omit Data held only by a person outside. */
export const placesAt = (where: Where): Places =>
  Object.fromEntries(
    Object.entries(where)
      .filter(([, at]) => !(at.length === 1 && at[0] === OUTSIDE))
      .map(([data, at]) => [data, at.filter((place) => place !== OUTSIDE)]),
  );

/** What has held of each rule with `after`, once the facts are `state`: what held `before`, or its `after` now. */
export const recall = (c: Course, state: State, before?: Memory, first?: (id: string, asks: Asked[]) => void): Memory =>
  Object.fromEntries(c.memory.map(([id, rule]) => {
    if (before?.[id]) return [id, true];
    const met = holds(state, rule['after']);
    if (met) first?.(id, askedOf(state, rule['after']));
    return [id, met];
  }));

/**
 * A retry bypasses the step's `when`. A skipped step keeps the comparisons that explain the
 * skip and leaves each Data where it was. On entry, check every Data named in any map, even
 * a map that did not match. Testing a guard never delivers Data.
 */
export function tested(step: Step, state: State, where: Where, again: boolean, delivery: Delivery): { absent: string[]; asks: Asked[]; holds: boolean } {
  if (step.when === undefined || again) return { absent: [], asks: [], holds: true };
  const asks = askedOf(state, step.when);
  if (!isMet(asks)) return { absent: [], asks, holds: false };
  const absent: string[] = [];
  for (const data of step.outside ? [] : dataOf(step.when)) {
    const at = where[data] ?? [];
    if (missed(delivery, step.part, data) || (at.length > 0 && !at.includes(step.part))) absent.push(data);
  }
  return { absent, asks, holds: true };
}

/** One outcome of a step's flow, in file order, or `exhausted` after them: its id, its fields, each fact its `when` asks, and whether it is offered. */
export type Option = { id: string; outcome: Record<string, unknown>; asks: Asked[]; offered: boolean };

/**
 * Every outcome of the step's flow, each offered while its own `when` holds. Where a retry entered
 * the step `again` and one of them is offered, `exhausted` is offered after them: it has no `when`
 * and no `set`. Where none is, the step is stuck, and `exhausted` is not offered either.
 */
export function optionsOf(c: Course, index: number, state: State, again = false): Option[] {
  const own = (c.steps[index] as Step).outcomes.map(([id, outcome]) => {
    const asks = askedOf(state, outcome['when']);
    return { id, outcome, asks, offered: isMet(asks) };
  });
  return again && own.some((each) => each.offered) ? [...own, { id: EXHAUSTED, outcome: { name: EXHAUSTED_NAME }, asks: [], offered: true }] : own;
}

/** Only assignments to accessible Data take effect, including when a tag would stay the same. */
export function assignments(set: unknown, absent?: string[], request?: RequestResult) {
  const all = pairs(set);
  if (!absent?.length && !request?.missing.length) return all;
  return all.filter(([fact]) => {
    const data = fact.split('.')[0]!;
    return !absent?.includes(data) && !request?.missing.includes(data);
  });
}

/** Resolve delivery before applying the chosen assignments. */
export function applied(c: Course, index: number, outcome: string, chosen: Record<string, unknown>, state: State, entry: Arrival): Result {
  if (outcome === EXHAUSTED) return { state, where: entry.where, delivery: entry.delivery };
  const effects = finishOperation(c.records, c.steps[index] as Step, entry, outcome, chosen);
  const next = { ...state };
  for (const [fact, tags] of assignments(chosen['set'], effects.absent, effects.request)) next[fact] = tags[0] as string;
  return { state: next, ...effects };
}

/** The place past the last step of a step's own scenario: past its block where it is inside one, else past the last step. */
const scopeEnd = (c: Course, index: number): number => {
  const block = (c.steps[index] as Step).inside.at(-1);
  return block === undefined ? c.steps.length : (c.blocks[block] as Block).after;
};

/** The place of the step after a step in its own scenario: past the steps of the scenario it enters, where it enters one. */
const nextOf = (c: Course, index: number): number => {
  const block = (c.steps[index] as Step).block;
  return block === undefined ? index + 1 : (c.blocks[block] as Block).after;
};

/** Where the journey goes on after the step `from`, at a step of the same scenario, by its place: there, or past the last step of that scenario to `review`. */
const goTo = (c: Course, from: number, index: number, why: string, said: string): Onward =>
  index < scopeEnd(c, from) ? { step: index, again: false } : { ending: 'review', why: `${why}, past the last step`, cause: { step: from, said: `${said}, past the last step` } };

/** Where the journey goes past a step whose `when` does not hold: on at the next, past the steps of the scenario it would enter. */
export const passed = (c: Course, index: number): Onward => {
  const step = c.steps[index] as Step;
  return goTo(c, index, nextOf(c, index), `after skipping ${step.id}`, `after skipping ${step.own}`);
};

/** Where the journey goes at a step that enters a scenario, once its `when` holds: on at the first step of that scenario. */
export const into = (index: number): Onward => ({ step: index + 1, again: false });

/**
 * Where an outcome routes: with a route in `on`, to that ending, on for `next`, or into the same
 * step again for `retry`; with none, an `ok` goes on, and any other ends at `review`, `exhausted`
 * among them. Inside a scenario entered, an ending of that scenario leaves it, and the step that
 * entered it routes that ending as it routes a result, but that none goes on by itself.
 */
export function routed(c: Course, index: number, outcome: string): Onward {
  const step = c.steps[index] as Step;
  // Its own route: a mapping read from a file answers `constructor` though the file gave it none.
  const route = Object.hasOwn(step.on, outcome) ? step.on[outcome] : undefined;
  if (route === 'retry') return { step: index, again: true };
  return onward(c, index, outcome, route === undefined && goesOn(outcome) ? 'next' : route, []);
}

/**
 * Where a step leads with a result, by its route: on at the next step of its scenario for `next`;
 * to an ending of its scenario; or, for `review` or none, to `review`, told at this step. An ending
 * of a scenario entered is left at, and the step that entered it routes that ending in turn.
 * `left` holds the scenarios left so far, the innermost first.
 */
function onward(c: Course, index: number, result: string, route: unknown, left: readonly Leave[]): Onward {
  const step = c.steps[index] as Step;
  const why = `${step.id}.${result}`;
  const said = `${step.own}.${result}`;
  const out = (to: Onward): Onward => (left.length > 0 ? { ...to, left: [...left] } : to);
  if (route === 'next') return out(goTo(c, index, nextOf(c, index), why, said));
  if (typeof route !== 'string' || route === 'review' || route === 'retry') return out({ ending: 'review', why, cause: { step: index, said } });
  const block = step.inside.at(-1);
  if (block === undefined) return out({ ending: route, why });
  const caller = (c.blocks[block] as Block).enter;
  const on = (c.steps[caller] as Step).on;
  return onward(c, caller, route, Object.hasOwn(on, route) ? on[route] : undefined, [...left, { block, ending: route, why: said }]);
}

// The caller of a deferred reply is only known on entry. An immediate reply exists
// only on the chosen outcome, with the facts after that outcome.
function noteReply(c: Course, step: Step, state: State, note: Note, reply: Act): void {
  for (const [id, rule] of c.replyRules) {
    for (const [moment, acts] of arrival(c.records, step.fields, rule, step.part, [reply]))
      note(id, rule, step.flow, breaksRule(rule, state), step.flow, moment, state, acts);
  }
}

/** A rule of place judges what a step brings in as the step is entered. */
export function noteEntry(c: Course, index: number, state: State, note: Note, reply?: Act): void {
  const step = c.steps[index] as Step;
  if (reply) noteReply(c, step, state, note, reply);
  for (const [id, rule, moments] of c.placed[index] ?? []) if (moments.has('entry')) note(id, rule, step.flow, breaksRule(rule, state), step.flow, 'entry', state, moments.get('entry'));
}

/** A rule of state judges a change just before it: an outcome that gives a fact a tag it has not, where the rule looks, once its `after` has held. */
export function noteChange(c: Course, index: number, outcome: string, chosen: Record<string, unknown>, state: State, next: State, mem: Memory, note: Note): void {
  const step = c.steps[index] as Step;
  for (const [fact, tags] of pairs(chosen['set'])) {
    if (state[fact] === next[fact]) continue;
    for (const [id, rule] of c.stated) {
      if (factOf(rule['change']) !== fact || !whereFits(c.records, step.fields, rule, step.part, outcome)) continue;
      if (rule['to'] !== undefined && !strings(rule['to']).includes(tags[0] as string)) continue;
      if (rule['after'] !== undefined && mem[id] !== true) continue;
      note(id, rule, step.flow, breaksRule(rule, state), step.flow, 'change', state);
    }
  }
}

/** A rule of place judges what is stored after an `ok`, with the facts after it, and what is read or deleted at it, with those before. */
export function noteStored(c: Course, index: number, outcome: string, state: State, next: State, note: Note, reply?: Act): void {
  if (!goesOn(outcome)) return;
  const step = c.steps[index] as Step;
  if (reply) noteReply(c, step, next, note, reply);
  for (const [id, rule, moments] of c.placed[index] ?? []) {
    const brokeOk = moments.has('ok') && note(id, rule, step.flow, breaksRule(rule, next), step.flow, 'ok', next, moments.get('ok'));
    if (!brokeOk && moments.has('before')) note(id, rule, step.flow, breaksRule(rule, state), step.flow, 'before', state, moments.get('before'));
  }
}

/** At a declared ending each rule of end binds the journey, once its `after` has held (`now`); its `debt` names the scenario. */
export function noteEnd(c: Course, ending: string, state: State, now: Memory, note: Note): void {
  for (const [id, rule] of c.ended) if (rule['after'] === undefined || now[id] === true) note(id, rule, `${c.id} at ${ending}`, breaksRule(rule, state), c.id, 'end', state);
}

/**
 * What an ending asks of a journey that reaches it: each fact of its `require`, of a list of two
 * maps or more each with the map it stands in, and for each Data of its `unchanged` whether every
 * fact of it is as it was at the start. A list of one map is that map. `ends` are the endings it
 * is among: of a scenario entered, whose start is where the journey entered it.
 */
export function endTests(c: Course, ending: string, state: State, start: State, ends: Record<string, unknown> = c.ends): { require: Asked[]; unchanged: { data: string; holds: boolean }[] } {
  const declared = isMap(ends[ending]) ? ends[ending] : {};
  return {
    require: askedOf(state, declared['require']),
    unchanged: strings(declared['unchanged']).map((data) => ({ data, holds: !c.names.some((name) => name.split('.')[0] === data && state[name] !== start[name]) })),
  };
}

/** What a journey inside scenarios entered keeps of where it entered each, the outermost first: the facts of `kept` of each block, with their tags then. */
export type Kept = readonly State[];

/** The facts kept as a journey enters the block of a step that enters a scenario: those of its `kept`, with their tags now. */
export const keptAt = (c: Course, index: number, state: State): State => {
  const block = (c.steps[index] as Step).block;
  return Object.fromEntries((block === undefined ? [] : (c.blocks[block] as Block).kept).map((name) => [name, state[name] ?? 'unset']));
};

/** What a journey keeps at a step it goes on to: of each block that step is inside, what was kept at its entry; the rest is left with the blocks it left. */
export const keptTo = (c: Course, kept: Kept, index: number): Kept => kept.slice(0, (c.steps[index] as Step).inside.length);

/** What a leave asks of the journey: the ending's `require`, and its `unchanged` against the facts kept where the journey entered that scenario, at the step `from` the move is made at. */
export function leaveTests(c: Course, from: number, leave: Leave, state: State, kept: Kept): ReturnType<typeof endTests> {
  const depth = (c.steps[from] as Step).inside.indexOf(leave.block);
  return endTests(c, leave.ending, state, kept[depth] ?? {}, (c.blocks[leave.block] as Block).ends);
}
