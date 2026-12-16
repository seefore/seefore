// What `/api/model` answers. The server makes it and the page reads it; this file is where
// they meet.

/** A place in the files: a file, a line in it, and the record and field where known. */
export type Place = {
  /** The file, relative to the folder, with `/`. */
  file: string;
  line: number;
  /** The column, from 1. */
  column: number;
  record?: string;
  field?: string;
};

/** Exact replay selectors for one observation, with positions counted from one. */
export type Replay = { kind: 'trace'; model: 'before' | 'after'; scenario: string; case: number; took: string[]; at: number; ending?: string; change?: string; step?: string };

/** Something wrong in the files, said so that a person and an agent can both act on it. */
export type Problem = Place & {
  /** The id of the rule that found it. */
  rule: string;
  /** An error stops the model; a warning asks for a look; info is said and asks nothing. */
  severity: 'error' | 'warning' | 'info';
} & Found;

/** What a rule found: its place, what is wrong and how to mend it. */
export type Found = Place & {
  /** What is wrong. */
  message: string;
  /** How to mend it, so that an agent can act on it without reading anything else. */
  fix: string;
  /** The second place, where two records clash. */
  second?: Place;
  /**
   * Of what a walk found in a scenario that another enters: the scenarios whose journeys show it,
   * sorted, that scenario among them where its own walk shows it. None where no walk found it, and
   * for a scenario that no other enters.
   */
  shownIn?: string[];
  examples?: Replay[];
  proposal?: Place;
  projected?: Place;
  comparisonOnly?: true;
};

/** One record: its kind (the folder it is in), its id (its file's name), its file and its fields. */
export type ModelRecord = {
  kind: string;
  id: string;
  file: string;
  /** What the file holds. The field `kind` of an app or a store is here, not above. */
  fields: Record<string, unknown>;
};

/** What is read from the files of a model. */
export type ModelRead = {
  /** The name in the marker, when the marker has a good one. */
  name?: string;
  records: ModelRecord[];
  problems: Problem[];
  /** What the walk of each scenario came to, by its id; left out where the marker does not read. A scenario that was not walked has none. */
  walks?: Record<string, Walk>;
  /** Search sizes by scenario, including searches refused at the limit. Those have no Walk. */
  walkSizes?: WalkSizes;
  /** The scenarios that were not walked because a record they need has an error, as `spec/05-reach.md` says, by id: those records, sorted, the scenario itself where the error is its own. Left out where none is. */
  notWalked?: Record<string, string[]>;
  /** What each rule of the team came to, by its id: every rule has a state, `not-judged` where its own file has an error, or where it waits for something. */
  rulings?: Record<string, Ruling>;
  /** Each open change laid over the model, with the records it adds and updates as the check read them there, and what the check says there; a change with an error of its own is not laid. */
  laid?: Laid[];
  /** How much of the model is held to something, as `spec/04-held.md` counts it; left out while a file does not read, since then it is not known what names what. */
  held?: Held;
};

/** Of some things of a model, how many are held to something. */
export type Count = { held: number; of: number };

/**
 * How much of a model is held to something: of the endings a route names, those that ask
 * something; of the flows a scenario names, those that do something; of the connections in use,
 * those that list their Data; and of the facts a flow sets, those that something asks, with the
 * others by name, each as `data.group`, sorted.
 */
export type Held = { endings: Count; flows: Count; connections: Count; facts: Count & { not: string[] } };

/**
 * One change laid over the model: its id; the records it adds and updates, as the check read them
 * in the model as it would be; and what the check says of that model: its problems, what the walk
 * of each scenario came to, the scenarios that were not walked, and what each rule comes to. That
 * model is walked and judged as the model itself is: a record's error stops what needs it.
 */
export type Laid = { change: string; records: ModelRecord[]; problems: Problem[]; walks: Record<string, Walk>; walkSizes?: WalkSizes; notWalked?: Record<string, string[]>; rulings: Record<string, Ruling> };

/** Counts configurations admitted to the search. An oversized start or course stops before the first one. */
export type WalkSizes = Record<string, { configs: number; truncated: boolean }>;

/**
 * What the walk of one scenario came to: how many journeys reach each ending, why each that ends
 * at `review` ends there, the rules a journey breaks, and the journeys to follow: one for each
 * way to each ending, the shortest, and one through each break of a rule that none of those passes.
 * Where a step of it enters another scenario, `steps` gives the steps its journeys take, those of
 * each scenario entered laid in after the step that enters it: a move names a step by its place there.
 */
export type Observation = { looked: number; breaks: string[]; debt: string[] };
export type Walk = { observations?: Record<string, Observation>; cut?: true; endings: Record<string, number>; review: string[]; broken: string[]; journeys: Journey[]; steps?: CourseStep[]; stepPaths?: StepPath[] };

/** A path to steps absent from saved journeys. Each course index maps to the number
 * of choices needed to arrive there, so nearby steps can share one prefix. */
export type StepPath = { start: number; taken: string[]; at: Record<number, number> };

/**
 * One step a scenario's journeys take, where a step of it enters another scenario: a step of its
 * own, or of a scenario entered. The steps of a scenario entered follow the step that enters it.
 */
export type CourseStep = {
  /** Its id for a journey: its own id, after the id of each step that entered a scenario it is inside, as `roll-back/release`. */
  id: string;
  /** The flow it runs; none where it enters a scenario. */
  flow?: string;
  /** The scenario it enters, in place of a flow. */
  scenario?: string;
  /** The scenario whose file it is written in, and its raw index in that file's `steps`, including headings. */
  home: string;
  at: number;
  /** The steps that entered the scenarios it is inside, by their places in these steps, the outermost first. */
  inside: number[];
};

/** The facts the walk tracks, each as `data.group`, with its tag: `unset` where nothing set it. */
export type Facts = Record<string, string>;

/** Where each Data is: the parts and the stores it has reached, by its id. */
export type Places = Record<string, string[]>;

/** One move of a journey: a step skipped, or entered with the result it gave; and what holds after it. */
export type Move = {
  /** The step, by its place in the scenario's steps, from 0; where a step enters another scenario, by its place in `Walk.steps`. */
  step: number;
  /** The outcome of the step's flow; none where the step's `when` did not hold and it was skipped, or where it enters a scenario. */
  outcome?: string;
  /** Whether a retry entered the step again. */
  again?: true;
  /** At a step that enters a scenario: its `when` held, and the journey goes on at that scenario's first step. */
  entered?: true;
  /** Each scenario entered that the move leaves, the innermost first: the step that entered it, by its place, and the ending of it reached. */
  left?: { step: number; ending: string }[];
  facts: Facts;
  where: Places;
  /** The rules of the team this move breaks, by id. */
  broken: string[];
};

/** One journey through a scenario, from a starting case to an ending: each its own way there, with its own facts at the end. */
export type Journey = {
  /** The starting case it begins from, by its place among the scenario's starting cases (`StartCase`), from 0. */
  case: number;
  start: { facts: Facts; where: Places };
  moves: Move[];
  /** The ending it reaches, `review` among them. */
  ending: string;
  /** The result that led there, as `pay.declined`, or why it ran out of steps. */
  why: string;
  /** The rules of end that the journey breaks at its ending. */
  broken: string[];
};

// A path the reader follows through a scenario, by choosing an outcome at each step: what
// `follow.ts` gives, said as the walk of `spec/02-run.md` would say it along that path.

/**
 * One fact a state map asks: the tags it wants, the tag the fact has now, and whether that is one
 * of them. `way`: of a `when` or a `require` that is a list of two maps or more, any of which may
 * hold, the map the fact stands in, by its place there from 0; none where it is one map, or a
 * list of one.
 */
export type Asked = { fact: string; wants: string[]; is: string; holds: boolean; way?: number };

/** One check actually made on a replay. A rule can see different values on the same step. */
export type RuleTest = {
  id: string;
  moment: 'entry' | 'change' | 'before' | 'ok' | 'end';
  verdict: 'holds' | 'broken' | 'debt';
  asks: Asked[];
  /** The first time its `after` held, even if those facts have since changed. */
  after?: Asked[];
  /** For a place check, only the operations that brought the Data to that place. */
  acts?: { verb: string; connection: string; data: string[]; target: string }[];
};

/**
 * One starting case of a scenario, as `spec/02-run.md` says them: each trigger of a trigger list,
 * each case of an `init` list, and each combination of the tags a case lists, in that order.
 */
export type StartCase = {
  /**
   * The trigger it begins with: its place in the scenario's list of triggers from 0 (0 for one
   * trigger), its sentence, who or what starts it (its `by`, else where its `over` starts), the
   * connection it comes over, and the Data it brings. None where the scenario has no trigger.
   */
  trigger?: { index: number; name: string; by?: string; over?: string; data: string[] };
  /** The case of `init` it takes, by its place in the list from 0; 0 where `init` is one map, or none. */
  init: number;
  /** The facts `init` sets in this case, each with the one tag this case gives it: assumed, not set by a flow. */
  assumed: Facts;
  /** Every fact the walk tracks, with its tag at the start: `unset` where `init` sets none. */
  facts: Facts;
  /** Where each Data is at the start: what the trigger brings is at the part of the first step. */
  where: Places;
};

/**
 * Where an outcome leads: the next step entered, those skipped passed over, or the same step again
 * by a retry; or an ending, `review` among them, with the result that led there as a journey's
 * `why` says it. `left` is each scenario entered that the outcome leaves, as `Move.left`.
 */
export type Lead = ({ step: number; again?: true } | { ending: string; why: string }) & { left?: { step: number; ending: string }[] };

/** One outcome of an entered step's flow, or `exhausted` where a retry entered it again, as the reader meets it there. */
export type Choice = {
  /** The outcome's id, and its caption: a flow with no outcomes has one, `ok`, captioned by its own name; `exhausted` is "The tries are used up". */
  id: string;
  name: string;
  /** Whether its `when` holds, so that it can happen here. */
  offered: boolean;
  /** Each fact its `when` asks: where it is not offered, those that do not hold say why. None where it has no `when`. */
  asks: Asked[];
  /** Where it leads, for an outcome that is offered. */
  leads?: Lead;
};

/** A step the path passes, since its `when` does not hold. */
export type Skipped = {
  /** The step, by its place in the scenario's steps, from 0. */
  step: number;
  /** Each fact its `when` asks: those that do not hold say why it is skipped. */
  skipped: Asked[];
  /** Always empty. A skipped step requires no Data at its part. */
  absent: string[];
  /** Facts and locations stay as they were before the skip. */
  facts: Facts;
  where: Places;
};

/** A step that enters a scenario, where its `when` holds: the path goes on at that scenario's first step, with what holds as it was. */
export type Into = {
  /** The step, by its place in the course's steps, from 0. */
  step: number;
  /** The scenario it enters. */
  into: string;
  when?: Asked[];
  /** Each Data its `when` names while it is at another part or store, and not at the part of the first flow of that scenario: `run-absent` on this path. */
  absent: string[];
  facts: Facts;
  where: Places;
};

/** A step the path enters: what holds there, its flow's outcomes, and the one taken, where the reader took one. */
export type Entered = {
  callFault?: 'run-open-call' | 'run-no-call';
  /** Actual receiving host of a deferred reply, resolved on this path. */
  receiver?: string;
  /** The step, by its place in the scenario's steps, from 0. */
  step: number;
  /** Whether a retry entered it again: its `when` is not tested a second time. */
  again?: true;
  when?: Asked[];
  checks?: RuleTest[];
  /** Each Data it uses, or names in its `when`, while it is at another part or store, and neither at its own part nor in the store of its verb: `run-absent` on this path. */
  absent: string[];
  /** The facts on entry, and where each Data is once what the flow uses has come to its part. */
  facts: Facts;
  where: Places;
  /** The rules of the team broken as it is entered, by id: a rule of place where the step brings a thing in. */
  broken: string[];
  /** Its flow's outcomes, in file order, and `exhausted` after them where a retry entered it again. None offered: no outcome can happen here (`run-no-outcome`), and the path is stuck. */
  choices: Choice[];
  /** The outcome taken here, and what holds after it. None where the reader stands here, to choose. */
  taken?: Taken;
};

/** A successful request may reach its destination even when the responder lacks the inline reply. */
export type RequestResult = { sent: boolean; responder: string; missing: string[] };

/**
 * An outcome taken at a step: what holds after it, and the rules of the team the move breaks, as
 * `Move.broken` has them (those broken on entry among them); and each scenario entered that it
 * leaves, the innermost first. For a read or explicit reply, `delivered` records whether
 * the whole list arrived on each connection, independently of any writes.
 */
export type Taken = { delivery?: ReturnType<typeof import('./delivery.ts').deliveryChanges>; outcome: string; request?: RequestResult; delivered?: Record<string, boolean>; facts: Facts; where: Places; broken: string[]; left?: Left[]; checks?: RuleTest[] };

/**
 * A scenario entered that a path leaves: the step that entered it, by its place in the course's
 * steps; the ending of it reached; and what that ending asks there, as `PathEnd` says it, its
 * `unchanged` against where the path entered it. No rule of end binds the path there.
 */
export type Left = { step: number; ending: string; require: Asked[]; unchanged: { data: string; holds: boolean }[] };

/** Where a path ends: the ending, `review` among them, and what the ending asks there. */
export type PathEnd = {
  ending: string;
  checks?: RuleTest[];
  /** The result that led there, as a journey's `why`: `pay.declined`, or `after skipping restore, past the last step`. */
  why: string;
  /** Each fact of the ending's `require`; none at `review`. One that does not hold is `run-ending` on this path; of a list, where no map of it holds whole. */
  require: Asked[];
  /** Each Data of the ending's `unchanged`, and whether each fact of it is as it was at the start; none at `review`. One that does not hold is `run-changed` on this path. */
  unchanged: { data: string; holds: boolean }[];
  /** The rules of end the journey breaks there, as `Journey.broken`. */
  broken: string[];
};

/**
 * Why a path cannot be followed as far as it asks: `no-case`, the starting case is none of the
 * scenario's; `no-walk`, the scenario has no step, or a step names no flow; `unknown`, an outcome
 * its step's flow does not have; `not-offered`, an outcome whose `when` does not hold there;
 * `ended`, outcomes past the end. `index` is the place of that outcome among those taken, from 0.
 */
export type Cannot = { why: 'no-case' | 'no-walk' | 'unknown' | 'not-offered' | 'ended'; index?: number };

/**
 * A path through a scenario: a starting case, and the outcomes the reader took in order. Each step
 * it reaches, in order, skipped or entered; then where the reader stands: at the last step, which
 * has no `taken`, to choose; or at `end`. Where the outcomes taken cannot be, `cannot` says why, and
 * the stops say how far they go.
 */
export type Path = {
  /** The starting case; none where the case asked is none of the scenario's. */
  start?: StartCase;
  stops: (Skipped | Entered | Into)[];
  end?: PathEnd;
  cannot?: Cannot;
};

/** A thing a store holds in a scenario: a Data a flow of it creates, reads, updates or deletes in a store, in a resource of it where there is one. */
export type Item = { store: string; resource?: string; data: string };

/**
 * What a path did to an item so far: `untouched`; `stored`, by a create or an update that ended
 * `ok`; `read`, by a read that ended `ok`, never stored by this path; `taken-out`, by a delete that
 * ended `ok`. The latest counts, and `step` says the step that made it so.
 */
export type Look = Item & { look: 'untouched' | 'stored' | 'read' | 'taken-out'; step?: number };

/** A Data whose facts a scenario uses, with the groups of it that the scenario uses, each in order of first appearance. */
export type DataFacts = { data: string; groups: string[] };


/**
 * What one rule of the team came to: its state, how many things it looked at, what breaks it, and
 * what stands in debt. `waits`: of a rule that is not judged though its own file has no error,
 * what it waits for. A rule that waits for a scenario has `looked` where it looked at something
 * in the scenarios that were walked.
 */
export type DebtSite = { id: string; allRoutes?: true; from?: string; to?: string; example?: Replay; added?: true };
export type Ruling = { debtSites?: DebtSite[]; memberships?: Record<string, string[]>; unseenTargets?: string[]; state: 'holds' | 'broken' | 'nothing' | 'not-judged'; looked?: number; breaks: string[]; debt: string[]; waits?: Waits };

/**
 * What keeps a rule from being judged, as `spec/05-reach.md` says it. `records`: the records
 * with an error that it needs, by id, sorted: those it names, or, where it looks at the whole
 * picture, each part and connection with an error, and for what a rule with `never` reads of
 * every flow, each flow and scenario too; a file that lies where no record does is named by its
 * path. `named`: the rule itself names those records, straight or through what they name, so
 * no walk noted it. `scenarios`: the scenarios that were not walked whole, sorted, where it needs
 * a journey and found no break. With one of those, `walked` is how many scenarios were walked
 * whole, and `of` how many there are.
 */
export type Waits = { records: string[]; named?: true; scenarios: string[]; walked?: number; of?: number };

/** The answer of `/api/model`. */
export type ModelAnswer = ModelRead & {
  /** The name of the folder that was read. */
  folder: string;
};
