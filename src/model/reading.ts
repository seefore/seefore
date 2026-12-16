import type { Asked, DataFacts, Entered, Facts, Item, Journey, Lead, Look, ModelRecord, Path, PathEnd, Problem, StartCase, StepPath } from './answer.ts';
import { problemsOf } from './catalogue.ts';
import type { Catalogue } from './catalogue.ts';
import { componentHosts } from './containment.ts';
import { EXHAUSTED, EXHAUSTED_NAME, isMet } from './course.ts';
import type { Course, Step } from './course.ts';
import { concerns, eventsOf, evidenceAt, operationsOf, storeHistory, touches, uses } from './evidence.ts';
import type { Comparison, Event, Evidence, Operation, Result } from './evidence.ts';
import { STORE_VERBS, VERBS } from './folders.ts';
import { factsOf, follow, looksOf, menuOrder } from './follow.ts';
import { isMap, strings, targetOf } from './judge.ts';
import { recordOf } from './view.ts';
import type { Things, View } from './view.ts';

/**
 * What the page of a scenario says where the reader stands on a path, and what its side panel
 * shows of a thing, a line, a Data or the facts, on that page and on the diagram of the model:
 * each sentence, list and row worked out from the records, the course and the path, so that the
 * page only draws them. And the path's address: what the page writes, and the older links it reads.
 */

/** A piece of what the page says: plain text, or the name of a record, which the page may make a button that opens its panel. */
export type Word = string | { id: string; name: string };
export type Words = Word[];

const named = (catalogue: Catalogue, id: string): Word => ({ id, name: catalogue.nameOf(id) });
/** Lists of words, one after another with `between` between each two. */
const joined = (lists: readonly Words[], between: string): Words => lists.flatMap((list, index) => (index === 0 ? list : [between, ...list]));
/** Words as plain text. */
export const textOf = (words: Words): string => words.map((word) => (typeof word === 'string' ? word : word.name)).join('');

/** The groups of a Data's states. */
const groupsOf = (catalogue: Catalogue, data: string): string[] => {
  const states = catalogue.record(data)?.fields.states;
  return isMap(states) ? Object.keys(states) : [];
};

/** A fact in words: the Data's name, and its group only where the Data has more than one: "Payment", "Card kind". */
export function factWords(catalogue: Catalogue, fact: string): string {
  const [data = '', group = ''] = fact.split('.');
  return groupsOf(catalogue, data).length > 1 ? `${catalogue.nameOf(data)} ${group}` : catalogue.nameOf(data);
}
const factWord = (catalogue: Catalogue, fact: string): Word => ({ id: fact.split('.')[0] ?? fact, name: factWords(catalogue, fact) });

/** A tag as it reads: `unset` is "not set". */
const tagWords = (tag: string): string => (tag === 'unset' ? 'not set' : tag);

/**
 * What a condition needs and what holds now, for each fact of it that does not hold: "Order link
 * to be created; it is existing". Of a list of state maps, any of which may hold, each map says
 * so for itself, with "or" between them: "Card to be expired; it is active, or Voucher to be
 * released; it is not set".
 */
export function needWords(catalogue: Catalogue, asks: readonly Asked[]): string {
  const ways = [...new Set(asks.map((each) => each.way))];
  return ways
    .map((way) =>
      asks
        .filter((each) => each.way === way && !each.holds)
        .map((each) => `${factWords(catalogue, each.fact)} to be ${each.wants.map(tagWords).join(' or ')}; it is ${tagWords(each.is)}`)
        .join('; '),
    )
    .filter((said) => said !== '')
    .join(', or ');
}

/** The sentence of an ending, as the scenario names it; `review`, the ending nobody wrote, is "Review". */
export function endingWords(c: Course, ending: string): string {
  if (ending === 'review') return 'Review';
  const declared = c.ends[ending];
  return isMap(declared) && typeof declared['name'] === 'string' ? declared['name'] : ending;
}

/** The name of an outcome of a step's flow; a flow that lists none has `ok`, under its own name; `exhausted` is "The tries are used up". At a step that enters a scenario, the sentence of that scenario's ending. */
export function outcomeWords(c: Course, index: number, outcome: string): string {
  if (outcome === EXHAUSTED) return EXHAUSTED_NAME;
  const step = c.steps[index];
  if (step?.enters !== undefined) return leftWords(c, index, outcome);
  const found = step?.outcomes.find(([id]) => id === outcome)?.[1];
  return typeof found?.['name'] === 'string' && found['name'] !== '' ? found['name'] : outcome;
}

/** The sentence of an ending of the scenario that the step at `index` enters, as that scenario names it. */
function leftWords(c: Course, index: number, ending: string): string {
  const block = c.steps[index]?.block;
  const declared = block === undefined ? undefined : c.blocks[block]?.ends[ending];
  return isMap(declared) && typeof declared['name'] === 'string' ? declared['name'] : ending;
}

/** The name of a step: its flow's, or, where it enters a scenario, that scenario's. */
export function stepName(c: Course, catalogue: Catalogue, index: number): string {
  const step = c.steps[index];
  return step === undefined ? '' : catalogue.nameOf(step.enters ?? step.flow);
}

const PAST = ', past the last step';

/** What led a journey to its ending, in words: "Verify the card: Card is expired", or that it ran past the last step; at a step that enters a scenario, the ending of it that the journey left at: "Roll an order back: The order stays held". */
export function whyWords(c: Course, catalogue: Catalogue, why: string): string {
  const past = why.endsWith(PAST);
  const head = past ? why.slice(0, -PAST.length) : why;
  const skipped = /^after skipping (.+)$/.exec(head);
  if (skipped !== null) {
    const step = c.steps.find((each) => each.id === skipped[1]);
    return `Past the last step, after skipping ${step !== undefined ? catalogue.nameOf(step.enters ?? step.flow) : skipped[1]}`;
  }
  const dot = head.lastIndexOf('.');
  const index = c.steps.findIndex((each) => each.id === head.slice(0, dot));
  const words = index >= 0 ? resultWords(c, catalogue, index, head.slice(dot + 1)) : head;
  return past ? `${words}${PAST}` : words;
}

/** A step's flow and the result it gave: "Pay: Declined"; the flow alone where the result is captioned by its name, as the one result of a flow that lists none. A step that enters a scenario is named by it, and its result is the ending left at. */
function resultWords(c: Course, catalogue: Catalogue, index: number, outcome: string): string {
  const flow = stepName(c, catalogue, index);
  // The sentence of an ending of a scenario entered stands inside a sentence here: its full stop goes.
  const result = c.steps[index]?.enters !== undefined ? outcomeWords(c, index, outcome).replace(/\.$/, '') : outcomeWords(c, index, outcome);
  return result === flow ? flow : `${flow}: ${result}`;
}

/** The steps of a path it entered, in order. */
export const enteredOf = (path: Path | undefined): Entered[] => (path?.stops ?? []).filter((stop): stop is Entered => 'choices' in stop);

/** What led a path to its end, as one sentence: "After step 13, Retrieve the order: The response selects the new order." */
export function afterWords(c: Course, catalogue: Catalogue, path: Path): string {
  const end = path.end;
  if (end === undefined) return '';
  const last = enteredOf(path).at(-1);
  const words = !end.why.endsWith(PAST) && last?.taken !== undefined
    ? `After step ${last.step + 1}, ${resultWords(c, catalogue, last.step, last.taken.outcome)}`
    : whyWords(c, catalogue, end.why);
  return /[.!?]$/.test(words) ? words : words + '.';
}

/** Judge the checks at this ending only. Completion alone is not a passed check. */
export function endingStatus(end: PathEnd) {
  if (end.broken.length) return end.broken.length === 1 ? 'rule' : 'rules';
  if (!isMet(end.require) || end.unchanged.some(item => !item.holds)) return 'unmet';
  if (end.ending === 'review') return 'review';
  if (end.checks?.some(check => check.verdict === 'debt')) return 'debt';
  return end.require.length || end.unchanged.length || end.checks?.length ? 'passed' : 'plain';
}

/**
 * What an ending asks, as two lists: each fact of its `require` with the tags it asks, and each
 * Data of its `unchanged`; each with whether it holds. Of a `require` that is a list, each fact
 * says the map it stands in, `way`; and one that does not hold while another map holds whole is
 * `spare`: it breaks nothing. So too an ending of a scenario entered, `left`: what it keeps is as
 * it was where the path entered it, not at the start.
 */
export function endLists(catalogue: Catalogue, end: { require: readonly Asked[]; unchanged: readonly { data: string; holds: boolean }[] }, left = false): { require: EndRow[]; unchanged: EndRow[] } {
  const whole = isMet(end.require);
  return {
    require: end.require.map((each) => ({
      fact: each.fact,
      name: factWord(catalogue, each.fact),
      actual: tagWords(each.is),
      value: each.wants.map(tagWords).join(' or '),
      holds: each.holds,
      ...(each.way !== undefined ? { way: each.way } : {}),
      ...(each.way !== undefined && !each.holds && whole ? { spare: true as const } : {}),
    })),
    unchanged: end.unchanged.map((each) => ({
      fact: each.data, name: named(catalogue, each.data), actual: each.holds ? 'unchanged' : 'changed',
      value: left ? 'as when entered' : 'as at the start', holds: each.holds,
    })),
  };
}
export type EndRow = { fact: string; name: Word; actual: string; value: string; holds: boolean; way?: number; spare?: true };

/** A broken rule can be the only source of evidence. Its alternatives are
 * independent of the ending's own requirements and of other rules. */
export function endingGroups(catalogue: Catalogue, end: PathEnd) {
  const groups: { rule?: string; rows: EndRow[] }[] = end.broken.map(rule => {
    const check = end.checks?.find(item => item.id === rule && item.verdict === 'broken');
    return { rule, rows: endLists(catalogue, { require: check?.asks ?? [], unchanged: [] }).require };
  });
  const { require, unchanged } = endLists(catalogue, end);
  if (require.length) groups.push({ rows: require });
  if (unchanged.length) groups.push({ rows: unchanged });
  return groups;
}

/**
 * Step 0 in sentences: who starts it and over what, what it brings and to where, and what it
 * assumes; what does not apply is left out. "Shopper starts it over Submit cart completion. It
 * brings Cart ID to Medusa HTTP server. It assumes Local payment is absent."
 */
export function startWords(catalogue: Catalogue, start: StartCase): Words {
  const words: Words = [];
  const trigger = start.trigger;
  if (trigger?.by !== undefined && trigger.over !== undefined) words.push(named(catalogue, trigger.by), ' starts it over ', named(catalogue, trigger.over), '.');
  else if (trigger?.by !== undefined) words.push(named(catalogue, trigger.by), ' starts it.');
  else if (trigger?.over !== undefined) words.push('It comes over ', named(catalogue, trigger.over), '.');
  const gap = () => (words.length > 0 ? ' ' : '');
  // What it brings, by the part it brings it to.
  const to = new Map<string, string[]>();
  for (const [data, at] of Object.entries(start.where)) for (const part of at) to.set(part, [...(to.get(part) ?? []), data]);
  if (to.size > 0) words.push(`${gap()}It brings `, ...joined([...to].map(([part, data]) => [...joined(data.map((each) => [named(catalogue, each)]), ' and '), ' to ', named(catalogue, part)]), '; '), '.');
  const assumed = Object.entries(start.assumed);
  if (assumed.length > 0) words.push(`${gap()}It assumes `, ...joined(assumed.map(([fact, tag]) => [factWord(catalogue, fact), ` is ${tagWords(tag)}`]), ' and '), '.');
  return words;
}

/**
 * The caption of each starting case's button: "Start" for one; for several, what tells each from
 * the others: its trigger's name where the triggers differ, and the facts it assumes that the
 * others do not.
 */
export function caseWords(c: Course, catalogue: Catalogue): string[] {
  const starts = c.starts;
  if (starts.length <= 1) return starts.map(() => 'Start');
  const triggers = new Set(starts.map((start) => start.trigger?.index)).size > 1;
  const differs = (fact: string, tag: string) => starts.some((other) => other.assumed[fact] !== tag);
  return starts.map((start, index) => {
    const facts = Object.entries(start.assumed)
      .filter(([fact, tag]) => differs(fact, tag))
      .map(([fact, tag]) => `${factWords(catalogue, fact)} is ${tagWords(tag)}`);
    const parts = [...(triggers && start.trigger !== undefined ? [start.trigger.name] : []), ...(facts.length > 0 ? [facts.join(' and ')] : [])];
    return parts.length > 0 ? parts.join('; ') : `Start ${index + 1}`;
  });
}

/** The verb of each act, as a sentence says it. */
const VERB_WORDS: Record<string, string> = { send: 'sends to', reply: 'replies to', create: 'creates in', read: 'reads from', update: 'updates in', delete: 'deletes from' };

/** The part a step acts at: its `in`, else its flow's `at`; none, the empty text, for a step that enters a scenario. */
export const partOf = (step: Step): string => step.in ?? (step.enters !== undefined ? '' : String(step.fields['at']));

/** The destination of an act. A reply reverses its request. */
const toOf = (act: Step['acts'][number]): string => (typeof act.fields['to'] === 'string' ? targetOf(act) : act.connection);

/** What a step's flow does, verb by verb, by the far end of each connection: "reads from order_cart and updates in cart"; only the acts `only` keeps, where given. */
export function doingWords(c: Course, catalogue: Catalogue, index: number, only?: (act: Step['acts'][number]) => boolean): Words {
  const acts = (c.steps[index]?.acts ?? []).filter((act) => only === undefined || only(act));
  return joined(
    VERBS.filter((verb) => acts.some((act) => act.verb === verb)).map((verb) => [
      `${VERB_WORDS[verb] as string} `,
      ...joined(
        [...new Set(acts.filter((act) => act.verb === verb).map(toOf))].map((to) => [named(catalogue, to)]),
        ' and ',
      ),
    ]),
    ' and ',
  );
}

/** Where a step acts and what it does, as one sentence: "Medusa HTTP server reads from order_cart.", or "… decides." where its flow acts on nothing. */
export function stepWords(c: Course, catalogue: Catalogue, index: number): Words {
  const step = c.steps[index];
  if (step === undefined) return [];
  const does = doingWords(c, catalogue, index);
  return [named(catalogue, partOf(step)), ...(does.length > 0 ? [' ', ...does] : [' decides']), '.'];
}

/** Where an outcome leads, under its caption: the next step by its name alone, a step that enters a scenario by that scenario's; "Ends: " and the ending, or that the step is tried again. */
export function leadWords(c: Course, catalogue: Catalogue, lead: Lead | undefined): string {
  if (lead === undefined) return '';
  if ('ending' in lead) return `Ends: ${endingWords(c, lead.ending)}`;
  if (lead.again === true) return 'Tries this step again';
  return stepName(c, catalogue, lead.step);
}

/** A button of the bar: a starting case at step 0, or an outcome at a step; with where it leads, or why it cannot be taken, and whether the path took it. */
export type Button = { id: string; caption: string; offered: boolean; lead: string; why: string; taken: boolean };

/** The outcomes of an entered step, in file order. */
export function resultButtons(c: Course, catalogue: Catalogue, stop: Entered): Button[] {
  return stop.choices.map((choice) => ({
    id: choice.id,
    caption: choice.name !== '' ? choice.name : choice.id,
    offered: choice.offered,
    lead: choice.offered ? leadWords(c, catalogue, choice.leads) : '',
    why: choice.offered ? '' : `Needs ${needWords(catalogue, choice.asks)}.`,
    taken: stop.taken?.outcome === choice.id,
  }));
}

/** The starting cases at step 0, each with the step it leads to, or its ending where every step is passed. */
export function startButtons(c: Course, catalogue: Catalogue, chosen: number | undefined, byStage = false): Button[] {
  const captions = caseWords(c, catalogue);
  return c.starts.map((_, index) => {
    const path = follow(c, index, []);
    const first = enteredOf(path)[0];
    const stage = byStage && first ? c.steps[first.step].stage?.title : undefined;
    const lead = first ? stage ?? stepName(c, catalogue, first.step) : path.end ? `Ends: ${endingWords(c, path.end.ending)}` : '';
    return { id: String(index), caption: captions[index] as string, offered: path.cannot === undefined, lead, why: '', taken: chosen === index };
  });
}

/** A journey as the menu "Jump to" lists it: its place in the walk's list, its ending, how it gets there, and whether it breaks a rule. */
export type JourneyEntry = { index: number; ending: string; how: string; breaks: boolean };

/**
 * The journeys the check found, in the order of a menu: each by its ending and how it gets there.
 * Where two read the same, the result where they part is said: ", after Payment is declined"; or,
 * where they part at the start, its starting case.
 */
export function journeyEntries(c: Course, catalogue: Catalogue, journeys: readonly Journey[]): JourneyEntry[] {
  const said = journeys.map((journey) => ({ ending: endingWords(c, journey.ending), how: whyWords(c, catalogue, journey.why) }));
  const results = (journey: Journey) => journey.moves.flatMap((move) => (move.outcome !== undefined ? [{ step: move.step, outcome: move.outcome }] : []));
  const cases = caseWords(c, catalogue);
  return menuOrder(journeys).map((index) => {
    const journey = journeys[index] as Journey;
    const { ending, how } = said[index] as { ending: string; how: string };
    const same = journeys.findIndex((_, other) => other !== index && said[other]?.ending === ending && said[other]?.how === how);
    let parts = '';
    if (same >= 0) {
      const other = journeys[same] as Journey;
      const mine = results(journey);
      const theirs = results(other);
      const at = mine.findIndex((each, n) => each.step !== theirs[n]?.step || each.outcome !== theirs[n]?.outcome);
      if (journey.case !== other.case) parts = `, from ${cases[journey.case] ?? ''}`;
      else if (at >= 0) parts = `, after ${outcomeWords(c, (mine[at] as { step: number }).step, (mine[at] as { outcome: string }).outcome)}`;
    }
    return { index, ending, how: `${how}${parts}`, breaks: journey.broken.length > 0 || journey.moves.some((move) => move.broken.length > 0) };
  });
}

/**
 * Where a reader is on a scenario, as the address keeps it: the starting case, by its place among
 * the course's from 0, none before one is taken; the outcomes taken in order; and where the reader
 * stands, `at`: 0 at step 0, k at the k-th step entered, one past the last at the end. None stands
 * at the last place: the step to choose at, or the end.
 */
export type Place = { start?: number; taken: string[]; at?: number };

/** The place a journey of the walk takes the reader to: its path taken, standing where `at` of the older address says, which counts each move from 1, the step skipped among them; at its end where none is given. */
export function journeyPlace(journey: Journey, at?: number): Place {
  const taken = journey.moves.flatMap((move) => (move.outcome !== undefined ? [move.outcome] : []));
  if (at === undefined || !Number.isFinite(at) || at > journey.moves.length) return { start: journey.case, taken };
  if (at <= 0) return { start: journey.case, taken, at: 0 };
  const before = journey.moves.slice(0, at).filter((move) => move.outcome !== undefined).length;
  // A skip or an entered call stands at the next flow with a result, including inside nested calls.
  const k = journey.moves[at - 1]?.outcome !== undefined ? before : before + 1;
  return k > taken.length ? { start: journey.case, taken } : { start: journey.case, taken, at: k };
}

/**
 * The place an address names, and whether it is in an older form, which the page writes anew. The
 * address is `case=<n>&took=<outcome>.<outcome>&at=<k>`, the case counted from 1. The older forms:
 * `journey=<n>&at=<k>`, a journey of the walk at its k-th move; `step=<n>`, from a flow's page, the
 * first journey that enters that step, or a path up to it if no saved journey enters it.
 * That `n` counts the steps of the scenario's own file:
 * where `steps`, the course's, lay those of a scenario entered among them, it is found there.
 */
export function placeFrom(get: (name: string) => string | null, journeys: readonly Journey[], steps?: readonly Pick<Step, 'inside' | 'fileIndex'>[], stepPaths?: readonly StepPath[]): { place: Place; old: boolean } {
  const journey = get('journey');
  if (journey !== null) {
    const found = journeys[Math.min(Math.max(Number(journey) - 1, 0), journeys.length - 1)];
    const at = get('at');
    return { place: found === undefined ? { taken: [] } : journeyPlace(found, at === null ? undefined : Number(at)), old: true };
  }
  const step = get('step');
  if (step !== null) {
    const index = steps === undefined ? Number(step) - 1 : steps.findIndex((each) => each.inside.length === 0 && each.fileIndex === Number(step) - 1);
    for (const each of journeys) {
      const move = each.moves.findIndex((one) => one.step === index && (one.outcome !== undefined || one.entered));
      if (move >= 0) return { place: journeyPlace(each, move + 1), old: true };
    }
    for (const path of stepPaths ?? []) {
      const count = path.at[index];
      if (count !== undefined) return { place: { start: path.start, taken: path.taken.slice(0, count) }, old: true };
    }
    return { place: { taken: [] }, old: true };
  }
  const start = Number(get('case')) - 1;
  if (!(Number.isInteger(start) && start >= 0)) return { place: { taken: [] }, old: false };
  const taken = (get('took') ?? '').split('.').filter((each) => each !== '');
  const at = get('at');
  return { place: { start, taken, ...(at !== null && Number.isInteger(Number(at)) && at !== '' ? { at: Number(at) } : {}) }, old: false };
}

/** The address of a place, without its `?`; empty before a starting case is taken. */
export function searchOf(place: Place): string {
  if (place.start === undefined) return '';
  return [`case=${place.start + 1}`, ...(place.taken.length > 0 ? [`took=${place.taken.join('.')}`] : []), ...(place.at !== undefined ? [`at=${place.at}`] : [])].join('&');
}

/** Keep ordinary bookmarks unchanged. Put long replays in the fragment so
 * loading the page never sends thousands of choices to the HTTP server.
 * The coordinates are ASCII. Leave half of Node's 16 KiB for the path and headers. */
export function replaySuffix(search: string, anchor?: string): string {
  if (search.length > 8192) return '#' + search;
  return (search ? '?' + search : '') + (anchor ? '#' + anchor : '');
}

/** The address of a scenario's page at a journey of the walk, standing at its move `at` as counted from 1, or at its end. */
export const journeyAddress = (scenario: string, journey: Journey, at?: number): string => {
  const search = searchOf(journeyPlace(journey, at));
  return `/scenarios/${scenario}${replaySuffix(search)}`;
};

/**
 * Follows a place, and keeps it within the path: outcomes the path cannot take are dropped, from
 * the first, and where the reader stands is held on the path, none for its last place. A case the
 * scenario does not have is none.
 */
export function settle(c: Course, place: Place): { place: Place; path?: Path } {
  if (place.start === undefined) return { place: { taken: [] } };
  let path = follow(c, place.start, place.taken);
  if (path.cannot?.why === 'no-case') return { place: { taken: [] } };
  const taken = path.cannot?.index !== undefined ? place.taken.slice(0, path.cannot.index) : place.taken;
  if (taken.length < place.taken.length) path = follow(c, place.start, taken);
  const last = enteredOf(path).length + (path.end !== undefined ? 1 : 0);
  const at = place.at === undefined || place.at >= last ? undefined : Math.max(0, place.at);
  return { place: { start: place.start, taken, ...(at !== undefined ? { at } : {}) }, path };
}

/** Where the reader stands: at step 0, at the k-th step entered, or at the end. */
export type Stand = { kind: 'zero' } | { kind: 'stop'; k: number; stop: Entered } | { kind: 'end'; end: PathEnd };

/** Where a place stands on its path. */
export function standOf(path: Path | undefined, place: Place): Stand {
  if (path?.start === undefined) return { kind: 'zero' };
  const entered = enteredOf(path);
  const last = entered.length + (path.end !== undefined ? 1 : 0);
  const at = place.at === undefined ? last : Math.max(0, Math.min(place.at, last));
  if (at === 0) return { kind: 'zero' };
  if (path.end !== undefined && at === entered.length + 1) return { kind: 'end', end: path.end };
  return { kind: 'stop', k: at, stop: entered[at - 1] as Entered };
}

/** The place of a stand counted as `at` is: 0, k, or one past the last step entered. */
export const placeIndex = (path: Path | undefined, stand: Stand): number => (stand.kind === 'zero' ? 0 : stand.kind === 'stop' ? stand.k : enteredOf(path).length + 1);

/** What holds at one place of a path: the facts, and what the path did to each item so far. */
export type Moment = { facts: Facts; looks: Look[] };

/** The facts and the looks at the place `p` of a path, counted as `at` is; at 0 those of the starting case. */
function momentAt(c: Course, path: Path | undefined, start: StartCase | undefined, p: number): Moment {
  const entered = enteredOf(path);
  const begin = start?.facts ?? {};
  if (path === undefined || p <= 0) return { facts: begin, looks: looksOf(c, { stops: [] }) };
  if (p > entered.length) return { facts: entered.at(-1)?.taken?.facts ?? begin, looks: looksOf(c, path) };
  const stop = entered[p - 1] as Entered;
  const { taken: _taken, ...fresh } = stop;
  const cut = path.stops.indexOf(stop);
  return { facts: stop.facts, looks: looksOf(c, { stops: [...path.stops.slice(0, cut), fresh] }) };
}

/**
 * The last result can change a tag without touching a store, or update an item whose tag
 * and location stayed the same. Highlight the operations that actually took effect.
 */
export function momentsOf(c: Course, path: Path | undefined, stand: Stand, start: StartCase | undefined): { now: Moment; changed: Set<string>; moved: Set<string> } {
  const p = placeIndex(path, stand);
  const now = momentAt(c, path, start, p);
  const before = enteredOf(path)[p - 2];
  const changed = new Set(before === undefined ? [] : Object.keys(now.facts).filter((fact) => now.facts[fact] !== before.facts[fact] && now.facts[fact] !== 'unset'));
  const actions = before?.taken ? operationsOf(c.steps[before.step], before.taken.outcome, before) : [];
  const moved = new Set(now.looks.filter((look) => actions.some((op) => op.applied && touches(c, op, look.data, shelfOf(look)))).map(itemKey));
  return { now, changed, moved };
}

/** Where an item is kept: its resource, else its store. */
export const shelfOf = (item: Item): string => item.resource ?? item.store;
/** An item by its shelf and its Data, as a row of a store's box names it. */
export const itemKey = (item: Item): string => `${shelfOf(item)}|${item.data}`;

/** What a path did to an item, in words: as Facts says it after the place it is kept, and as a row of a store's box says it to a reader of the screen. */
const LOOK_WORDS: Record<Look['look'], string> = { untouched: 'not touched yet', stored: 'stored', read: 'only read', 'taken-out': 'taken out' };

/** A row of a store's box: its item, the Data's name, its look, the look in words, and whether the current step acts on it and the last result changed it. */
export type ItemRow = Item & { key: string; name: string; look: Look['look']; did: string; lit: boolean; changed: boolean };

/** The rows of the stores' boxes where the reader stands: each item, in order, with its look; those the step at `step` acts on lit. */
export function itemRows(c: Course, catalogue: Catalogue, looks: readonly Look[], moved: ReadonlySet<string>, step: number | undefined): ItemRow[] {
  const acted = new Set((step === undefined ? [] : (c.steps[step]?.stored ?? [])).flatMap((act) => act.data.map((data) => `${toOf(act)}|${data}`)));
  return looks.map(({ look, step: _step, ...item }) => ({ ...item, key: itemKey(item), name: catalogue.nameOf(item.data), look, did: LOOK_WORDS[look], lit: acted.has(itemKey(item)), changed: moved.has(itemKey(item)) }));
}

/** One line of a Data in Facts or its panel: a group, where the Data has several, and its tag; none where it is not set; and whether the last result set it. */
export type FactLine = { group?: string; value?: string; changed: boolean; source?: string };
/** A place where an item of a Data is kept in the scenario, as Facts has it: the name of its store, the name of its resource where it is in one, and what this path did to it there, in words: "stored", "only read". */
export type FactPlace = { store: string; resource?: string; did: string };
/** An entry of Facts: a Data, a line for each group the scenario uses, and each place an item of it is kept, in the order of the scenario's stores; none where no store of the scenario keeps it. */
export type FactEntry = { data: string; name: string; lines: FactLine[]; kept: FactPlace[] };

/** The lines of a Data's groups with their tags now. */
function linesOf(catalogue: Catalogue, data: string, groups: readonly string[], facts: Facts, changed: ReadonlySet<string>): FactLine[] {
  const many = groupsOf(catalogue, data).length > 1;
  return groups.map((group) => {
    const tag = facts[`${data}.${group}`];
    const set = tag !== undefined && tag !== 'unset';
    return { ...(many ? { group } : {}), ...(set ? { value: tag } : {}), changed: set && changed.has(`${data}.${group}`) };
  });
}

/** Each place an item of a Data is kept, and what the path did to it there, in the order of `stores`, then of the items; none where no store keeps it here. */
function placesOf(catalogue: Catalogue, data: string, looks: readonly Look[], stores: readonly string[], did: (look: Look) => string): FactPlace[] {
  return looks
    .filter((look) => look.data === data)
    .sort((a, b) => stores.indexOf(a.store) - stores.indexOf(b.store))
    .map((look) => ({ store: catalogue.nameOf(look.store), ...(look.resource !== undefined ? { resource: catalogue.nameOf(look.resource) } : {}), did: did(look) }));
}

/**
 * Facts: each Data whose facts the scenario uses, with its tags where the reader stands and each
 * place it is kept, in the order Facts sets them under its heads: by the first store that keeps
 * each, in the order of the scenario's stores, which is that of the first step that touches each;
 * those no store keeps last; and among those of one store, in the order the scenario uses them.
 */
export function factEntries(catalogue: Catalogue, facts: readonly DataFacts[], now: Moment, changed: ReadonlySet<string>, did = (look: Look) => LOOK_WORDS[look.look]): FactEntry[] {
  const stores = [...new Set(now.looks.map((look) => look.store))];
  // The rank of a Data is that of the first store that keeps it; one kept nowhere comes after them all.
  const rank = (data: string) => Math.min(stores.length, ...now.looks.filter((look) => look.data === data).map((look) => stores.indexOf(look.store)));
  return [...facts]
    .sort((a, b) => rank(a.data) - rank(b.data))
    .map(({ data, groups }) => ({ data, name: catalogue.nameOf(data), lines: linesOf(catalogue, data, groups, now.facts, changed), kept: placesOf(catalogue, data, now.looks, stores, did) }));
}

/**
 * A step as the sidebar lists it: where the path is at it, the last result taken there where its
 * flow has more than one or its tries are used up, why it was skipped, and whether its move breaks
 * a rule. A step inside a scenario entered is set in, `depth`, once for each scenario it is inside.
 * A step that enters a scenario is named by it, leads to its page, `to`, and has for its result
 * the ending of it that the path left at.
 */
export type StepRow = { step: number; stage?: string; name: string; state: 'current' | 'reached' | 'skipped' | 'off'; k?: number; result?: string; why?: string; breaks: boolean; depth?: number; enters?: true; to?: string };

/** Where a path is at a step: the reader stands there, the path entered it, passed it, or has not come to it. */
function stateOf(path: Path | undefined, stand: Stand, step: number): StepRow['state'] {
  if (stand.kind === 'stop' && stand.stop.step === step) return 'current';
  const stops = path?.stops ?? [];
  if (stops.some((stop) => stop.step === step && ('choices' in stop || 'into' in stop))) return 'reached';
  if (stops.some((stop) => stop.step === step && 'skipped' in stop)) return 'skipped';
  return 'off';
}

/** The steps of the sidebar. */
export function stepRows(c: Course, catalogue: Catalogue, path: Path | undefined, stand: Stand): StepRow[] {
  const entered = enteredOf(path);
  return c.steps.map((step, index) => {
    const mine = entered.filter((stop) => stop.step === index);
    // At a step that enters a scenario, the ending of it that the path left at.
    const left = step.enters === undefined ? undefined : entered.flatMap((stop) => stop.taken?.left ?? []).find((each) => each.step === index)?.ending;
    const result = left ?? mine.filter((stop) => stop.taken !== undefined).at(-1)?.taken?.outcome;
    const skipped = (path?.stops ?? []).filter((stop) => stop.step === index && 'skipped' in stop).at(-1);
    const state = stateOf(path, stand, index);
    const first = mine[0];
    const to = step.enters === undefined ? undefined : catalogue.address(step.enters);
    return {
      step: index,
      name: stepName(c, catalogue, index),
      ...(step.stage !== undefined && step.stage.at !== c.steps[index - 1]?.stage?.at ? { stage: step.stage.title } : {}),
      state,
      ...(first !== undefined ? { k: entered.indexOf(first) + 1 } : {}),
      // A flow of one result is named by it, unless its tries were used up.
      ...(result !== undefined && (step.outcomes.length > 1 || result === EXHAUSTED || left !== undefined) ? { result: outcomeWords(c, index, result) } : {}),
      ...(state === 'skipped' && skipped !== undefined && 'skipped' in skipped ? { why: `Skipped: needs ${needWords(catalogue, skipped.skipped)}.` } : {}),
      breaks: mine.some((stop) => (stop.taken?.broken ?? stop.broken).length > 0),
      ...(step.inside.length > 0 ? { depth: step.inside.length } : {}),
      ...(step.enters !== undefined ? { enters: true as const, ...(to !== undefined ? { to } : {}) } : {}),
    };
  });
}

/**
 * Each scenario entered that the result before a place left, the innermost first: in words, as
 * "Roll an order back ends: The order is released.", and what its ending asks there, as `endLists`
 * says it. None at step 0, nor where that result left none.
 */
export function leftAt(c: Course, catalogue: Catalogue, path: Path | undefined, stand: Stand): { words: string; require: EndRow[]; unchanged: EndRow[] }[] {
  const entered = enteredOf(path);
  const before = stand.kind === 'stop' ? entered[stand.k - 2] : stand.kind === 'end' ? entered.at(-1) : undefined;
  return (before?.taken?.left ?? []).map((left) => ({ words: `${stepName(c, catalogue, left.step)} ends: ${leftWords(c, left.step, left.ending)}`, ...endLists(catalogue, left, true) }));
}

/** The rules the move where the reader stands breaks: those broken on entry, and where the reader went back to a step taken, those of the result taken. */
export const brokenAt = (stand: Stand): string[] => (stand.kind === 'stop' ? (stand.stop.taken?.broken ?? stand.stop.broken) : stand.kind === 'end' ? stand.end.broken : []);

/**
 * The problems the bar shows at a step the reader stands on, on the page of `scenario`: each of
 * the file of the step's own scenario, at its steps, whose message names the step by its own id
 * there. At a step inside a scenario entered, one that a walk found is shown only where the
 * journeys of `scenario` show it.
 */
export function problemsAt(problems: readonly Problem[], catalogue: Catalogue, scenario: string, step: Pick<Step, 'home' | 'own'>): Problem[] {
  return problemsOf(problems, catalogue.record(step.home)?.file ?? '').filter(
    (problem) => problem.field === 'steps' && problem.message.includes(`\`${step.own}\``) && (step.home === scenario || problem.shownIn === undefined || problem.shownIn.includes(scenario)),
  );
}

// The side panel.

/** A step of the scenario in a panel: its number, its flow's name, what it does there, and where the path is at it. Step 0 is the trigger. */
export type PanelStep = { step: number; name: string; does: Words; state: StepRow['state'] };
/** A connection in a panel: its name, and its far end as seen from what the panel is of. */
export type PanelLink = { name: Word; far: Words };

/** An optional jump always names a replay position, never a step number or a saved journey. */
export type EvidenceRow = { title: string; details: string[]; at?: number; rule?: string; broken?: boolean };
export type EvidenceSection = { title: string; rows: EvidenceRow[] };

/** What the side panel shows of one thing: its head, its facts as label and value, and its sections. `open` is the record whose page it leads to. */
export type Panel = {
  icon: string;
  name: string;
  kind?: string;
  description?: string;
  /** A Data opened from Facts, which leads back there. */
  back?: true;
  facts: { label: string; value: Words }[];
  /** The tags of a Data where the reader stands. */
  state?: FactLine[];
  steps?: { title: string; rows: PanelStep[] };
  connections?: PanelLink[];
  group?: { members: Words; visible: number; total: number; context: { id: string; strength: 'Must' | 'Prefer'; text: string; why: string }[] };
  entries?: FactEntry[];
  scope?: string;
  summary?: EvidenceSection[];
  evidence?: EvidenceSection[];
  open?: string;
};

/** Where the reader is on a scenario, as a panel needs it. */
export type Reading = { course: Course; path: Path | undefined; stand: Stand; now: Moment; changed: ReadonlySet<string>; start: StartCase | undefined };

/** What a panel reads: the catalogue, the drawing, where each thing stands, the words of a thing's kind; and on the page of a scenario, where the reader is. */
export type Scene = { catalogue: Catalogue; view: View; things: Things; kindWords: (record: ModelRecord) => string; reading?: Reading };

/** Whether a thing is another, or stands in it, in any place. */
function within(scene: Scene, id: unknown, holder: string): boolean {
  if (typeof id !== 'string') return false;
  return id === holder || (scene.things.places.get(id) ?? []).some((place) => place.chain.includes(holder));
}

/** The connections a scenario uses: those its triggers come over and those its flows act on. */
function usedBy(c: Course): string[] {
  const triggers = c.starts.flatMap((start) => (start.trigger?.over !== undefined ? [start.trigger.over] : []));
  return [...new Set([...triggers, ...c.steps.flatMap((step) => step.acts.map((act) => act.connection))])];
}

/** The far end of a connection in words: a resource with its store, "order_cart in Commerce database". */
function farWords(scene: Scene, id: unknown): Words {
  if (typeof id !== 'string') return [];
  const record = scene.catalogue.record(id);
  if (record?.kind === 'resources' && typeof record.fields.in === 'string') return [named(scene.catalogue, id), ' in ', named(scene.catalogue, record.fields.in)];
  return [named(scene.catalogue, id)];
}

/** The steps of the scenario that `acts` picks, each with what it does there in words. */
function panelSteps(scene: Scene, involves: (step: Step, index: number) => boolean, does: (index: number) => Words): PanelStep[] {
  const reading = scene.reading;
  if (reading === undefined) return [];
  return reading.course.steps.flatMap((step, index) => (involves(step, index) ? [{ step: index + 1, name: stepName(reading.course, scene.catalogue, index), does: does(index), state: stateOf(reading.path, reading.stand, index) }] : []));
}

/**
 * A box or a frame: its name and kind, its description, what it is in as a chain, the apps a
 * component in several runs in, its technology; on the page of a scenario the steps that act there
 * (that reach an outside system, that write or read a store), and the connections the scenario uses
 * at it, each with its far end; on the diagram of the model, all its connections.
 */
export function thingPanel(scene: Scene, id: string): Panel {
  const { catalogue, view, things } = scene;
  const record = catalogue.record(id);
  const fields = record?.fields ?? {};
  const facts: Panel['facts'] = [];
  // What it is in: in the place drawn, from the top.
  const drawn = new Set(view.boxes.map((box) => box.id));
  const places = things.places.get(id) ?? [];
  const place = places.find((each) => drawn.has(each.box)) ?? places[0];
  if (place !== undefined && place.chain.length > 0)
    facts.push({
      label: 'In',
      value: joined(
        [...place.chain].reverse().map((each) => [named(catalogue, each)]),
        ' › ',
      ),
    });
  // A boundary has members and context of its own. It never inherits its members' actions.
  if (record?.kind === 'groups') {
    const direct = catalogue.inside(id);
    const shown = new Set(view.boxes.filter((box) => box.in === id || box.badge?.id === id).map(recordOf));
    const visible = direct.filter((child) => shown.has(child.id));
    const members = joined(visible.map((child) => [named(catalogue, child.id)]), ', ');
    const context = catalogue.of('context')
      .filter((line) => strings(line.fields.about).includes(id))
      .map(({ id, fields }) => ({
        id,
        strength: fields.must === undefined ? 'Prefer' as const : 'Must' as const,
        text: String(fields.must ?? fields.prefer ?? id),
        why: String(fields.why ?? ''),
      }));
    return {
      icon: record.kind, name: catalogue.nameOf(id), kind: scene.kindWords(record), facts, open: id,
      ...(typeof fields.description === 'string' ? { description: fields.description } : {}),
      group: { members, visible: visible.length, total: direct.length, context },
    };
  }
  // A component in several apps: those it is drawn in here, and the others.
  const apps = componentHosts(strings(fields.in), (group) => catalogue.record(group)?.fields.in) ?? [];
  if (record?.kind === 'components' && apps.length > 1) {
    const here = apps.filter((app) => places.some((each) => each.chain.includes(app) && drawn.has(each.box)));
    const others = apps.filter((app) => !here.includes(app));
    const list = (ids: string[]) => joined(ids.map((each) => [named(catalogue, each)]), ' and ');
    facts.push({ label: 'Runs in', value: here.length === 0 ? list(apps) : [...list(here), ' here', ...(others.length > 0 ? ['; also in ', ...list(others)] : [])] });
  }
  if (fields.technology !== undefined) facts.push({ label: 'Technology', value: joined(strings(fields.technology).map((each) => [named(catalogue, each)]), ', ') });

  const at = (thing: unknown) => within(scene, thing, id);
  const touches = (act: Step['acts'][number]) => at(act.fields['from']) || at(act.fields['to']) || strings(act.fields['via']).some(at);
  const reading = scene.reading;
  const rows = panelSteps(
    scene,
    (step) => at(partOf(step)) || step.acts.some(touches),
    (index) => {
      const step = reading?.course.steps[index] as Step;
      const own = step.acts.some(touches) ? doingWords(reading?.course as Course, catalogue, index, touches) : doingWords(reading?.course as Course, catalogue, index);
      return own.length > 0 ? own : ['at ', named(catalogue, partOf(step))];
    },
  );
  // An outside system that acts in a step of its own has steps that act there; else they only reach it.
  const acts = reading?.course.steps.some((step) => partOf(step) === id) === true;
  const title = record?.kind === 'stores' ? 'Steps that write or read it' : record?.kind === 'systems' && fields.external === true && !acts ? 'Steps that reach it' : 'Steps that act here';

  // The connections at it: those that cross its edge, or pass through it.
  const source = reading !== undefined ? usedBy(reading.course).flatMap((each) => catalogue.record(each) ?? []) : catalogue.of('connections');
  const connections = source.flatMap((connection): PanelLink[] => {
    const { from, to, via } = connection.fields;
    const out = at(from);
    const into = at(to);
    if (out === into && !(!out && strings(via).some(at))) return [];
    const far: Words = out && !into ? ['to ', ...farWords(scene, to)] : into && !out ? ['from ', ...farWords(scene, from)] : ['through here, from ', ...farWords(scene, from), ' to ', ...farWords(scene, to)];
    return [{ name: named(catalogue, connection.id), far }];
  });
  return {
    icon: record?.kind ?? 'components',
    name: catalogue.nameOf(id),
    ...(record !== undefined ? { kind: scene.kindWords(record) } : {}),
    ...(typeof fields.description === 'string' ? { description: fields.description } : {}),
    facts,
    ...(rows.length > 0 ? { steps: { title, rows } } : {}),
    ...(connections.length > 0 ? { connections } : {}),
    ...(record !== undefined ? { open: id } : {}),
  };
}

const ACCESS: Record<string, string> = { read: 'Reads', write: 'Writes', 'read-write': 'Reads and writes' };

/** A line: its connections, each with its name, its two ends, its access and the Data it carries; and the steps that act on it. */
export function linePanel(scene: Scene, id: string): Panel {
  const { catalogue, view } = scene;
  const arrow = view.arrows.find((each) => each.id === id);
  const ids = arrow === undefined ? [] : [...arrow.connections, ...(arrow.back ?? [])];
  const one = ids.length === 1 ? catalogue.record(ids[0] as string) : undefined;
  const boxName = (box: string) => view.boxes.find((each) => each.id === box)?.name ?? box;
  const facts: Panel['facts'] = [];
  for (const each of ids) {
    const fields = catalogue.record(each)?.fields ?? {};
    if (one === undefined) facts.push({ label: 'Connection', value: [named(catalogue, each)] });
    facts.push({ label: 'From', value: farWords(scene, fields.from) }, { label: 'To', value: farWords(scene, fields.to) });
    if (fields.via !== undefined) facts.push({ label: 'Via', value: joined(strings(fields.via).map((via) => [named(catalogue, via)]), ', ') });
    if (typeof fields.access === 'string') facts.push({ label: 'Access', value: [ACCESS[fields.access] ?? fields.access] });
    if (fields.data !== undefined) facts.push({ label: 'Data', value: !strings(fields.data).length ? ['No Data allowed'] : joined(strings(fields.data).map((data) => [named(catalogue, data)]), ', ') });
  }
  const on = (act: Step['acts'][number]) => ids.includes(act.connection);
  const rows = panelSteps(
    scene,
    (step) => step.acts.some(on),
    (index) => doingWords(scene.reading?.course as Course, catalogue, index, on),
  );
  const first = ids[0];
  return {
    icon: 'connections',
    name: one !== undefined ? catalogue.nameOf(one.id) : arrow !== undefined ? `${boxName(arrow.from)} → ${boxName(arrow.to)}` : id,
    kind: one !== undefined ? 'Connection' : `${ids.length} connections`,
    ...(one !== undefined && typeof one.fields.description === 'string' ? { description: one.fields.description } : {}),
    facts,
    ...(rows.length > 0 ? { steps: { title: 'Steps on it', rows } } : {}),
    ...(first !== undefined ? { open: first } : {}),
  };
}

// Facts and Data on the chosen path. The diagram's lists of possible steps are separate.

function replay(reading: Reading) {
  const { course, path, stand, start } = reading;
  const seen = evidenceAt(path ? eventsOf(course, path) : [], placeIndex(path, stand));
  const number = start ? course.starts.indexOf(start) + 1 : 0;
  const entry = seen.history.at(-1);
  const retry = entry?.kind === 'entry' && entry.retryable ? ` · Attempt ${entry.attempt}` : '';
  const here = stand.kind === 'stop' ? `Before step ${stand.stop.step + 1}${retry}` : stand.kind === 'end' ? 'At the ending' : 'At the start';
  const chosen = seen.selected ? ` · Chosen ${seen.selected.outcome}` : '';
  const scope = !number ? 'No starting case' : !path ? `Preview · Case ${number}` : `Case ${number} · ${here}${chosen}`;
  return { ...reading, seen, scope, number };
}

const position = (event: Event): string => {
  if (event.kind === 'end') return `Ending · ${event.ending}`;
  const exhausted = event.kind === 'result' && event.outcome === EXHAUSTED;
  const attempt = !exhausted && 'attempt' in event && event.retryable ? ` · Attempt ${event.attempt}` : '';
  return `Step ${event.step + 1}${attempt}`;
};

const actor = (catalogue: Catalogue, event: Result): string =>
  catalogue.nameOf(event.actor) + (event.host === event.actor ? '' : ` in ${catalogue.nameOf(event.host)}`);

const operationWords: Record<string, string> = { send: 'Sent to', reply: 'Returned to', read: 'Read from', create: 'Created in', update: 'Updated in', delete: 'Deleted from' };

/** Before and after refer to the transaction as a whole, including a rollback. */
function operationLines(cat: Catalogue, event: Result, op: Operation): string[] {
  const places = (ids: string[] = []) => ids.map(cat.nameOf).join(', ') || 'no known location';
  const action = op.applied ? operationWords[op.verb] : `Attempted ${op.verb} at`;
  const failed = op.applied ? '' : op.verb === 'send' ? ' · no confirmed send' : op.verb === 'reply' ? ' · no confirmed receipt' : ' · not committed';
  return [
    `${action} ${cat.nameOf(op.target)}${failed}`,
    op.connection,
    ...op.data.map((data) => `${cat.nameOf(data)} · ${places(event.before[data])} → ${places(event.after[data])}`),
    ...(op.data.length ? [] : ['No Data carried']),
  ];
}

function resultRow(c: Course, cat: Catalogue, result: Result, data?: string): EvidenceRow {
  const details = [outcomeWords(c, result.step, result.outcome)];
  if (result.id.includes('/')) details.push(result.id);
  for (const { fact, from, to } of result.sets) {
    if (data && !fact.startsWith(`${data}.`)) continue;
    details.push(`${factWords(cat, fact)} · ${from === to ? `still ${tagWords(to)}` : `${tagWords(from)} → ${tagWords(to)}`}`);
  }
  if (result.outcome === EXHAUSTED) details.push('No further operation');
  for (const op of result.operations) if (!data || op.data.includes(data)) details.push(...operationLines(cat, result, op));
  return { title: `${position(result)} · ${actor(cat, result)} · ${result.outcome}`, details, ...(data ? { at: result.at } : {}) };
}

/** Show whole alternatives, including their matching clauses. A failed alternative
 * is not a violation if another one holds in full. */
function comparisonLines(cat: Catalogue, asks: Asked[]): string[] {
  return [...new Set(asks.map((ask) => ask.way))].map((way) => {
    const group = asks.filter((ask) => ask.way === way);
    const label = way === undefined ? '' : `Option ${way + 1} ${group.every((ask) => ask.holds) ? 'matches' : 'doesn’t match'} · `;
    return label + group.map((ask) => `${factWords(cat, ask.fact)} expected ${ask.wants.map(tagWords).join(' or ')}, saw ${tagWords(ask.is)}`).join(' and ');
  });
}

function testRow(c: Course, cat: Catalogue, event: Event, check: Comparison): EvidenceRow {
  const at = event.at;
  const where = position(event);
  if (check.kind === 'absent') {
    const part = event.kind === 'end' ? '' : cat.nameOf(check.part ?? c.steps[event.step].part);
    const point = event.kind === 'result' ? `${where} · ${event.outcome}` : where;
    return { at, title: `${point} · ${cat.nameOf(check.data)} missing at ${part}`, details: [`At ${check.places.map(cat.nameOf).join(', ') || 'no known location'}`], broken: true };
  }
  if (check.kind === 'call-fault') return { at, title: `${where} · ${check.fault === 'run-no-call' ? 'No pending call' : 'Conflicting pending calls'}`, details: [check.fault], broken: true };
  if (check.kind === 'stuck') return { at, title: `${where} · No available outcome`, details: [], broken: true };
  if (check.kind === 'rule') {
    const { test, change } = check;
    const details: string[] = [];
    if (test.after) details.push(...comparisonLines(cat, test.after).map((line) => `Earlier condition met · ${line}`));
    const when = { change: 'Before changing', entry: 'On entry', ok: 'On success', before: 'Before the operation', end: 'At the ending' }[test.moment];
    const prohibited = c.records.get(test.id)?.['never'] === true;
    const what = change ? `${factWords(cat, change.fact)} from ${tagWords(change.from)} to ${tagWords(change.to)}`
      : (test.acts ?? []).map((op) => {
          const payload = op.data.length ? ` ${op.data.map(cat.nameOf).join(', ')}` : '';
          return `${op.verb}${payload} at ${cat.nameOf(op.target)} via ${op.connection}`;
        }).join(' and ');
    details.push(prohibited ? `Prohibited ${change ? 'change of ' : ''}${what}` : [when, what].filter(Boolean).join(change ? ' ' : ' · '), ...comparisonLines(cat, test.asks));
    const verdict = test.verdict === 'debt' ? 'Waived' : test.verdict === 'broken' ? 'Breaks' : 'Holds';
    return { at, title: `${where} · ${verdict}`, details, rule: test.id, broken: test.verdict === 'broken' };
  }
  const holds = isMet(check.asks);
  const details = comparisonLines(cat, check.asks);
  if ('ending' in check) {
    const home = check.call === undefined ? where : `${c.steps[check.call].id} · ${check.ending}`;
    const condition = check.kind === 'require' ? 'Requires' : check.call === undefined ? 'Unchanged from start' : 'Unchanged from call entry';
    return { at, title: `${home} · ${condition} · ${holds ? 'holds' : 'failed'}`, details, broken: !holds };
  }
  const condition = check.kind === 'choice' ? `${check.outcome} ${holds ? 'available' : 'unavailable'}` : check.kind === 'skip' ? 'Skipped' : 'Condition met';
  const step = event.kind === 'call' || event.kind === 'skip' ? `${where} · ${stepName(c, cat, event.step)}` : where;
  return { at, title: `${step} · ${condition}`, details };
}

/** Both panels report attempts, even if none committed and the store still looks untouched. */
function storedWords(course: Course, seen: Evidence, look: Look, untouched = LOOK_WORDS.untouched): string {
  const { latest, success, changed } = storeHistory(course, seen, look.data, shelfOf(look));
  const actions = [...new Set([changed, success, latest])].flatMap((item) => {
    if (!item) return [];
    const { operations, result } = item;
    const verbs = new Set(operations.map((op) => op.verb));
    const labels = { read: changed ? 'read' : 'only read', delete: 'deleted', create: 'created', update: 'updated' };
    const action = operations[0].applied ? Object.entries(labels).filter(([verb]) => verbs.has(verb)).map(([, label]) => label).join(' + ')
      : `${[...verbs].join(' + ')} not committed`;
    return [`${action} · ${position(result)}`];
  });
  return actions.length ? actions.join(' · ') : untouched;
}

/** Include a payload with no tags and any facts used only by the checks already reached. */
function visibleFacts(facts: readonly DataFacts[], seen: Evidence): DataFacts[] {
  const groups = new Map(facts.map((each) => [each.data, new Set(each.groups)]));
  const add = (data: string) => {
    if (!groups.has(data)) groups.set(data, new Set());
    return groups.get(data) as Set<string>;
  };
  for (const event of seen.history) {
    if (event.kind === 'result') for (const op of event.operations) op.data.forEach(add);
    for (const check of event.tests) {
      const asks = check.kind === 'rule' ? [...check.test.asks, ...(check.test.after ?? [])] : 'asks' in check ? check.asks : [];
      for (const { fact } of asks) {
        const [data, group] = fact.split('.');
        add(data).add(group);
      }
    }
  }
  return [...groups].map(([data, set]) => ({ data, groups: [...set] }));
}

/** The heading and latest effects remain visible without opening any Data. */
export function pathFacts(catalogue: Catalogue, reading: Reading, facts: readonly DataFacts[]): Panel {
  const { course, now, changed, start, path, seen, scope, number } = replay(reading);
  const { latest, selected, history } = seen;
  const summary: EvidenceSection[] = [];
  if (latest) summary.push({ title: 'Latest result', rows: [resultRow(course, catalogue, latest)] });
  const checks = history.flatMap((event) => {
    const current = event === latest || event.at === seen.at;
    const priorEntry = event.kind === 'entry' && event.at === latest?.at;
    if (!current && !priorEntry) return [];
    return event.tests.filter((test) => current || test.kind === 'rule' || test.kind === 'absent' || test.kind === 'call-fault')
      .map((test) => testRow(course, catalogue, event, test));
  });
  const evidence = checks.length ? [{ title: 'Checks on this path', rows: checks }] : [];
  if (selected) evidence.push({
    title: 'Chosen here · after entry',
    rows: [resultRow(course, catalogue, selected), ...selected.tests.map((test) => testRow(course, catalogue, selected, test))],
  });
  const visible = visibleFacts(facts, seen);
  const entries = factEntries(catalogue, visible, now, changed, (look) => storedWords(course, seen, look));
  for (const entry of entries) {
    const groups = visible.find(({ data }) => data === entry.data)?.groups ?? [];
    entry.lines.forEach((line, i) => {
      const fact = `${entry.data}.${groups[i]}`;
      const source = seen.sources.get(fact);
      if (source) {
        const invocation = source.id.includes('/') ? ` · ${source.id}` : '';
        line.source = `Set by ${actor(catalogue, source)} · ${position(source)} · ${source.outcome}${invocation}`;
      } else if (start?.assumed[fact] !== undefined) line.source = `${path ? 'Assumed' : 'Preview'} · Case ${number}`;
    });
  }
  return { ...factsPanel(entries), scope, summary, evidence };
}

function dataHistory(cat: Catalogue, reading: ReturnType<typeof replay>, data: string): Pick<Panel, 'evidence' | 'scope'> {
  const { course, path, start, seen, scope, number } = reading;
  const history: EvidenceRow[] = [];
  const assumed = Object.entries(start?.assumed ?? {}).flatMap(([fact, tag]) => fact.startsWith(`${data}.`) ? [`${factWords(cat, fact)} · ${tagWords(tag)}`] : []);
  if (assumed.length) history.push({ title: `${path ? 'Assumed' : 'Preview'} · Case ${number}`, details: assumed, ...(path ? { at: 0 } : {}) });
  const rows = (event: Event): EvidenceRow[] => {
    const checks = event.tests.filter((test) => concerns(test, data)).map((test) => testRow(course, cat, event, test));
    if (event.kind !== 'result') return checks;
    const row = resultRow(course, cat, event, data);
    if (event.sets.some(({ fact }) => fact.startsWith(`${data}.`) && seen.sources.get(fact) === event)) row.title = `Source · ${row.title}`;
    return [row, ...checks];
  };
  for (const event of seen.history) if (uses(event, data)) history.push(...rows(event));
  const next = seen.next(data);
  const evidence: EvidenceSection[] = [];
  if (history.length) evidence.push({ title: 'History on this path', rows: history });
  if (seen.selected && uses(seen.selected, data)) evidence.push({ title: 'Chosen here · after entry', rows: rows(seen.selected) });
  if (next) evidence.push({ title: 'Next use on this path', rows: rows(next) });
  return { scope, evidence };
}

/**
 * A Data: its name, its description; where this scenario keeps it, one line for each table, and
 * what this path did to it there; its tags where the reader stands; and the steps that act on it
 * in that table for a store row, or else the selected path's history and next known use.
 */
export function dataPanel(scene: Scene, data: string, shelf?: string, back?: boolean): Panel {
  const { catalogue } = scene;
  const record = catalogue.record(data);
  const reading = scene.reading && replay(scene.reading);
  const facts: Panel['facts'] = [];
  if (reading) {
    const looks = reading.now.looks.filter((look) => look.data === data && (shelf === undefined || shelfOf(look) === shelf));
    for (const look of looks) {
      facts.push({ label: 'In', value: [named(catalogue, look.store), ...(look.resource !== undefined ? [' › ', named(catalogue, look.resource)] : [])] });
      facts.push({ label: 'This path', value: [storedWords(reading.course, reading.seen, look, 'Not touched on this path yet')] });
    }
    if (!looks.length) facts.push({ label: 'In', value: ['No store in this scenario'] });
  }
  // Its groups as Facts has them, those the scenario uses first.
  const used = reading === undefined ? [] : (factsOf(reading.course).find((each) => each.data === data)?.groups ?? []);
  const groups = [...new Set([...used, ...groupsOf(catalogue, data)])];
  const state = reading !== undefined && groups.length > 0 ? linesOf(catalogue, data, groups, reading.now.facts, reading.changed) : undefined;
  let steps: Panel['steps'];
  if (reading !== undefined && shelf !== undefined) {
    const c = reading.course;
    const here = (act: Step['acts'][number]) => (STORE_VERBS as readonly string[]).includes(act.verb) && toOf(act) === shelf && act.data.includes(data);
    const rows = panelSteps(scene, (step) => step.acts.some(here), (index) => doingWords(c, catalogue, index, here));
    if (rows.length > 0) steps = { title: 'Steps that act on it here', rows };
  }
  return {
    icon: 'data',
    name: catalogue.nameOf(data),
    kind: 'Data',
    ...(typeof record?.fields.description === 'string' ? { description: record.fields.description } : {}),
    ...(back === true ? { back: true as const } : {}),
    ...(reading && shelf === undefined ? dataHistory(catalogue, reading, data) : {}),
    facts,
    ...(state !== undefined ? { state } : {}),
    ...(steps !== undefined ? { steps } : {}),
    ...(record !== undefined ? { open: data } : {}),
  };
}

/** Facts: each Data whose facts the scenario uses, with its tags where the reader stands, and each place it is kept, as factEntries orders them. */
export function factsPanel(entries: FactEntry[]): Panel {
  return { icon: 'facts', name: 'Facts', facts: [], entries };
}

/** Whether a name in a panel or the bar can open a panel of its own on this drawing: a thing drawn, a connection drawn, a resource whose store is drawn, or, on the page of a scenario, a Data. */
export function opens(scene: Pick<Scene, 'catalogue' | 'view'> & { data: boolean }, id: string): string | undefined {
  const record = scene.catalogue.record(id);
  if (record === undefined) return undefined;
  if (record.kind === 'connections') return scene.view.arrows.find((arrow) => arrow.connections.includes(id) || arrow.back?.includes(id) === true)?.id;
  if (record.kind === 'resources') return typeof record.fields.in === 'string' && scene.view.boxes.some((box) => recordOf(box) === record.fields.in) ? record.fields.in : undefined;
  if (record.kind === 'data') return scene.data ? `data:${id}` : undefined;
  return scene.view.boxes.some((box) => recordOf(box) === id || box.badge?.id === id) ? id : undefined;
}
