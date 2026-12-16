import type { Replay, Walk } from './answer.ts';
import { componentHosts } from './containment.ts';
import { VERBS } from './folders.ts';

/**
 * The judging of the rules of a team, as `spec/types/rule*.md` say it: a rule of shape and a rule
 * of ways on the records alone; a rule of place, of state and of end on what the walk of each
 * scenario noted, and a rule of place or of state with `never` on every flow alone. Here too are
 * the helpers the walk asks: where a thing is, where a flow brings a Data, where a change happens.
 */

/** Cut walks still supply local evidence. A waiting rule can claim a clean
 * observation only in a whole walk. For a conditional ban, meeting after counts. */
export function seenInWholeWalk(walks: Record<string, Walk>, id: string, ban: boolean): boolean {
  return Object.values(walks).some(walk => {
    const seen = walk.observations?.[id];
    return !walk.cut && seen && (seen.looked > 0 || ban);
  });
}

/** The records of the model, by id. */
export type Records = ReadonlyMap<string, Readonly<Record<string, unknown>>>;

/** What the walk of one scenario noted of one rule: how many times it looked, what broke it, what stood in debt, and whether its `after` was met. */
export type Noted = { targets?: Set<string>; examples?: Map<string, Replay[]>; looked: number; breaks: Set<string>; owed: Set<string>; met: boolean };

/** What one rule came to, as the judge gives it: `answer.ts` says it to the reader as a `Ruling`. */
export type Judged = {
  state: 'holds' | 'broken' | 'nothing' | 'not-judged';
  /** How many things it looked at; none for a rule that is not judged. */
  looked?: number;
  /** What breaks it and is not in debt: records, ways as `a -> b`, or scenarios at an ending. */
  breaks: string[];
  /** What breaks it and stands in debt. */
  owed: string[];
  /** What `debt` names and breaks it no more; none while something it would look at is kept back. */
  paid: string[];
  /** Why it is not judged: the records with an error that it waits for, and the scenarios that were not walked whole. */
  waits?: { records: string[]; scenarios: string[] };
  /** Of a rule of ways, each break with the connections of its shortest way, in order. */
  ways?: Record<string, string[]>;
  memberships?: Record<string, string[]>;
  /** Of a rule of shape with `must`, each record that breaks it with the keys of `must` it does not match. */
  misses?: Record<string, string[]>;
};

export const list = (value: unknown): unknown[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
export const strings = (value: unknown): string[] => list(value).filter((item): item is string => typeof item === 'string');
export const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const prefix = (id: unknown): string => String(id).split('-')[0] as string;

const THING_WORDS = ['person', 'system', 'app', 'component', 'store', 'resource'];
/** The kinds of record that may name a technology. */
const TECHNICAL = ['app', 'component', 'store', 'connection'];
const FOLDER: Record<string, string> = { person: 'people', system: 'systems', app: 'apps', component: 'components', store: 'stores', resource: 'resources', connection: 'connections' };

/** The facts of a state map, each as `data.group`, with the tags it allows. */
export function pairs(map: unknown): [string, string[]][] {
  if (!isMap(map)) return [];
  return Object.entries(map).flatMap(([data, groups]) => (isMap(groups) ? Object.entries(groups).map(([group, tags]): [string, string[]] => [`${data}.${group}`, strings(tags)]) : []));
}

/** The fact a rule of state is about, as `data.group`. */
export const factOf = (change: unknown): string => (isMap(change) ? Object.entries(change).map(([data, group]) => `${data}.${String(group)}`)[0] : undefined) ?? '';

/** The outcomes of a flow: its own, or one `ok` when it lists none. */
export function outcomesOf(flow: Readonly<Record<string, unknown>>): [string, Record<string, unknown>][] {
  return isMap(flow['outcomes']) ? Object.entries(flow['outcomes']).map(([id, outcome]): [string, Record<string, unknown>] => [id, isMap(outcome) ? outcome : {}]) : [['ok', { name: flow['name'] }]];
}

/** One act of a flow: its verb, its connection and the Data that pass on it. */
export type Act = { targets?: string[]; verb: string; connection: string; fields: Readonly<Record<string, unknown>>; data: string[]; outcome?: string; receiver?: string };

/** Each operation names the exact Data it carries on each connection. */
export function operations<T extends Act['fields'] | undefined>(flow: Act['fields'], lookup: (connection: string) => T) {
  return VERBS.flatMap((verb) => {
    const operation = flow[verb];
    if (!isMap(operation)) return [];
    return Object.entries(operation).map(([connection, data]) => ({ verb, connection, fields: lookup(connection), data: strings(data) }));
  });
}

export function actsOf(m: Records, flow: Act['fields']): Act[] {
  return operations(flow, (connection) => m.get(connection) ?? {});
}

/** An inline response belongs to exactly one outcome, even when it carries no Data. */
export function repliesOf(flow: Act['fields'], send: Act): Act[] {
  if (send.verb !== 'send') return [];
  return outcomesOf(flow).flatMap(([outcome, result]) => Array.isArray(result.reply)
    ? [{ ...send, verb: 'reply', outcome, data: strings(result.reply) }]
    : []);
}

export const targetOf = (act: Act): string => act.receiver ?? String(act.fields[act.verb === 'reply' ? 'from' : 'to']);

/** Whether a thing is the place, or is in it at any depth. */
export function inside(m: Records, id: unknown, place: string): boolean {
  let current = [String(id)];
  for (let depth = 0; current.length > 0 && depth < 8; depth++) {
    if (current.includes(place)) return true;
    current = current.flatMap((each) => strings(m.get(each)?.['in']));
  }
  return false;
}

/** Whether an id names someone outside, who may act in a flow of their own: a person, or a system marked `external: true`. */
export const outsider = (m: Records, id: unknown): boolean => prefix(id) === 'person' || (prefix(id) === 'system' && m.get(String(id))?.['external'] === true);

/** Where a flow at a part acts: an app in itself, a component in each of its apps, someone outside as they are. */
export function actsIn(m: Records, id: unknown): string[] {
  if (prefix(id) === 'app' || outsider(m, id)) return [String(id)];
  if (prefix(id) !== 'component') return [];
  return componentHosts(strings(m.get(String(id))?.['in']), (group) => m.get(group)?.['in']) ?? [];
}

/** A system group contains the host. An app group must be on the path from the acting component to this particular host. */
function flowIn(m: Records, flow: Readonly<Record<string, unknown>>, host: string | undefined, place: string): boolean {
  if (flow['at'] === place) return true;
  if (host === undefined) return false;
  return inside(m, host, place) || (prefix(place) === 'group' && m.get(place)?.['in'] === host && strings(m.get(String(flow['at']))?.['in']).includes(place));
}

/** The kind of place a record is to a rule: a connection is passed, a store or a resource keeps, the rest are reached. */
export const placeKind = (id: unknown): 'pass' | 'store' | 'reach' => (prefix(id) === 'connection' ? 'pass' : prefix(id) === 'store' || prefix(id) === 'resource' ? 'store' : 'reach');

type Arrival = 'entry' | 'ok' | 'before';

/**
 * Where a flow brings Data, for one kind of place: the place, the moment of the walk, and the act.
 * With `by`, each act is judged by its own verb: a flow that reads one Data and updates another in
 * one transaction brings the first by `read` alone.
 */
function targets(acts: Act[], kind: string, by: readonly string[]): [string, Arrival, Act][] {
  const out: [string, Arrival, Act][] = [];
  for (const act of acts) {
    const { verb, connection, fields: c } = act;
    if (c['to'] === undefined || (by.length > 0 && !by.includes(verb))) continue;
    const moment = act.outcome === undefined ? 'entry' : 'ok';
    if (kind === 'pass') out.push([connection, moment, act]);
    else if (kind === 'store') {
      if ((by.length > 0 ? by : ['create', 'update']).includes(verb) && ['store', 'resource'].includes(prefix(c['to']))) out.push([String(c['to']), verb === 'read' || verb === 'delete' ? 'before' : 'ok', act]);
    } else if (verb === 'send') out.push([String(c['to']), 'entry', act]);
    else if (verb === 'reply') out.push(['~caller', moment, act]);
    else if (verb === 'read') out.push(['~flow', 'ok', act]);
  }
  return out;
}

/** The moments a rule judges, with just the actions and Data that matched it.
 * A prohibition on one Data must not implicate the rest of the payload. */
export function arrival(m: Records, flow: Readonly<Record<string, unknown>>, rule: Readonly<Record<string, unknown>>, host?: string, actual?: Act[]): Map<Arrival, Act[]> {
  const places = strings(rule['at'] !== undefined ? rule['at'] : rule['outside']);
  const moments = new Map<Arrival, Act[]>();
  const datas = strings(rule['data']);
  if (places.length === 0) return moments;
  const kind = placeKind(places[0]);
  // A static prohibition sees every declared response. Dynamic checks pass the exact attempt.
  const acts = actual ?? actsOf(m, flow).flatMap((a) => [a, ...repliesOf(flow, a)]);
  for (const [where, moment, act] of targets(acts, kind, strings(rule['by']))) {
    const data = datas.length ? act.data.filter((id) => datas.includes(id)) : act.data;
    if (datas.length && !data.length) continue;
    const caller = where === '~caller';
    const actor = caller ? { at: act.fields.from } : flow;
    // A deferred reply targets the recorded sender, never the app running the responder.
    const active = caller ? act.receiver ?? (act.outcome ? host : undefined) : host;
    for (const h of active !== undefined ? [active] : actsIn(m, actor.at)) {
      const matched = places.filter((place) => (kind === 'pass' ? where === place : where === '~flow' || caller ? flowIn(m, actor, h, place) : inside(m, where, place)));
      if (rule['at'] !== undefined ? matched.length : !matched.length) {
        const matches = moments.get(moment) ?? [];
        matches.push({ ...act, data, targets: matched });
        moments.set(moment, matches);
        break;
      }
    }
  }
  return moments;
}

/** A step guard or an assumed start does not constrain a standalone flow. */
function pinned(when: unknown, fact: string, value: string) {
  const cases = list(when);
  return cases.length > 0 && cases.every(choice => pairs(choice).some(([key, tags]) => key === fact && tags.length === 1 && tags[0] === value));
}

/** An outcome that lets the journey go on: `ok`, or one that begins with `ok-`. */
export const goesOn = (outcome: string): boolean => outcome === 'ok' || outcome.startsWith('ok-');

/**
 * Whether a change a flow makes to a fact of `data` happens at a place: on a connection where the
 * Data passes, or where the call that answers is made; in a store only by a write that carries
 * the Data, and only where it is `kept`: a result that is not `ok` stores nothing (`flow.md`), so
 * what it sets changes at the flow's part and on its connection, and in no store; at a part where
 * the flow acts.
 */
function happensAt(m: Records, flow: Readonly<Record<string, unknown>>, place: string, host: string | undefined, data: string | undefined, kept: boolean): boolean {
  const every = actsOf(m, flow);
  const carry = data === undefined ? every : every.filter((act) => act.data.includes(data));
  if (prefix(place) === 'connection') return (carry.length > 0 ? carry : every).some((act) => act.connection === place);
  if (placeKind(place) === 'store') return kept && carry.some((act) => ['create', 'update', 'delete'].includes(act.verb) && inside(m, act.fields['to'], place));
  return flowIn(m, flow, host, place);
}

/**
 * Whether a change of a rule of state, set by `outcome` of a flow run in `host`, happens where the
 * rule looks: `at` its places, or `outside` all of them.
 */
export function whereFits(m: Records, flow: Readonly<Record<string, unknown>>, rule: Readonly<Record<string, unknown>>, host: string | undefined, outcome: string): boolean {
  const data = isMap(rule['change']) ? Object.keys(rule['change'])[0] : undefined;
  const kept = goesOn(outcome);
  return (host !== undefined ? [host] : actsIn(m, flow['at'])).some((h) =>
    rule['at'] !== undefined ? strings(rule['at']).some((place) => happensAt(m, flow, place, h, data, kept)) : rule['outside'] !== undefined ? !strings(rule['outside']).some((place) => happensAt(m, flow, place, h, data, kept)) : true,
  );
}

/** The things of the model: people, systems, apps, components, stores and resources. */
const things = (m: Records): string[] => [...m.keys()].filter((id) => THING_WORDS.includes(prefix(id)));

/** Whether a thing is an outside system, or in one. */
function external(m: Records, id: unknown): boolean {
  let current = [String(id)];
  for (let depth = 0; current.length > 0 && depth < 8; depth++) {
    if (current.some((each) => m.get(each)?.['external'] === true)) return true;
    current = current.flatMap((each) => strings(m.get(each)?.['in']));
  }
  return false;
}

/** What a thing is in, at any depth, and what is in it. */
function above(m: Records, id: string): string[] {
  const out = new Set<string>();
  let current = strings(m.get(id)?.['in']);
  for (let depth = 0; current.length > 0 && depth < 8; depth++) {
    for (const each of current) out.add(each);
    current = current.flatMap((each) => strings(m.get(each)?.['in']));
  }
  return [...out];
}
const below = (m: Records, id: string): string[] => things(m).filter((each) => each !== id && inside(m, each, id));

/** Whether a selector of `spec/types/rule-shape.md` chooses a record. */
function chooses(m: Records, id: unknown, selector: unknown): boolean {
  if (!isMap(selector)) return false;
  const r = m.get(String(id)) ?? {};
  const kind = prefix(id);
  for (const [key, value] of Object.entries(selector)) {
    if (key === 'id') {
      if (!strings(value).includes(String(id))) return false;
    } else if (key === 'kind') {
      if (!strings(value).some((each) => FOLDER[kind] === each || r['kind'] === each)) return false;
    } else if (key === 'within') {
      if (kind === 'connection' || !inside(m, id, String(value))) return false;
    } else if (key === 'not') {
      if (chooses(m, id, value)) return false;
    } else if (key === 'external') {
      if (kind === 'connection' || external(m, id) !== value) return false;
    } else if (key === 'access') {
      if (kind !== 'connection' || (value === 'any' ? r['access'] === undefined : value === 'none' ? r['access'] !== undefined : !strings(value).includes(String(r['access'])))) return false;
    } else if (key === 'from' || key === 'to') {
      if (kind !== 'connection' || !chooses(m, r[key], value)) return false;
    } else if (key === 'via') {
      if (kind !== 'connection' || (value === 'any' ? strings(r['via']).length === 0 : value === 'none' ? strings(r['via']).length > 0 : !strings(r['via']).some((hop) => chooses(m, hop, value)))) return false;
    } else if (key === 'data') {
      if (kind !== 'connection' || (value === 'any' ? r['data'] === undefined : value === 'none' ? r['data'] !== undefined : r['data'] !== undefined && !strings(value).some((each) => strings(r['data']).includes(each)))) return false;
    } else if (key === 'technology') {
      // A person, a system and a resource have no technology: the key is not of their kind.
      if (!TECHNICAL.includes(kind)) return false;
      const technology = strings(r['technology']);
      if (value === 'any' ? technology.length === 0 : value === 'none' ? technology.length > 0 : !strings(value).some((each) => technology.includes(each))) return false;
    } else if (key === 'connection') {
      // A connection has no connection at its ends: the key is not of its kind.
      if (kind === 'connection') return false;
      // `any` and `none` ask whether a connection starts or ends at the thing at all.
      if (value === 'any' || value === 'none') {
        const has = [...m.keys()].some((c) => prefix(c) === 'connection' && (m.get(c)?.['from'] === id || m.get(c)?.['to'] === id));
        if (has !== (value === 'any')) return false;
        continue;
      }
      // A thing at the end its own `from` or `to` leaves open; either end where it names both or neither.
      const open = isMap(value) ? value : {};
      const found = [...m.keys()].some((c) => {
        if (prefix(c) !== 'connection' || !chooses(m, c, value)) return false;
        const fields = m.get(c) ?? {};
        return open['to'] !== undefined && open['from'] === undefined ? fields['from'] === id : open['from'] !== undefined && open['to'] === undefined ? fields['to'] === id : fields['from'] === id || fields['to'] === id;
      });
      if (!found) return false;
    }
  }
  return true;
}

/** What a pick of a rule of ways chooses: the things it names or selects, with everything in them, but what its own `not` chooses. */
function picked(m: Records, pick: unknown): string[] {
  const own = typeof pick === 'string' ? [pick] : Array.isArray(pick) ? strings(pick) : things(m).filter((id) => chooses(m, id, pick));
  const all = [...new Set(own.flatMap((id) => (prefix(id) === 'group' ? below(m, id) : [id, ...below(m, id)])))];
  return isMap(pick) && isMap(pick['not']) ? all.filter((id) => !chooses(m, id, pick['not'])) : all;
}

/**
 * What keeps a judging back, as `spec/05-reach.md` says it. `picture`: the parts and the
 * connections with an error, and the files that lie where no record does. `acts`: the flows and
 * the scenarios with an error. `scenarios`: the scenarios that were not walked whole.
 */
export type Back = { picture: readonly string[]; acts: readonly string[]; scenarios: readonly string[] };

/** Nothing kept back: every record is read and every scenario walked whole. */
export const ALL: Back = { picture: [], acts: [], scenarios: [] };

/**
 * Judges every rule given, each sound in its form, on the records and on what the walks of the
 * scenarios noted. `m` holds no record that has an error, and `back` says what that keeps back.
 * A rule of shape or of ways looks at the whole picture, so it is not judged while a part or a
 * connection has an error: left out, such a record can hide a break, or make one. What a rule of
 * place or of state with `never` reads of every flow waits for the flows and the scenarios too,
 * whose steps say where a flow at a shared component runs. A rule that needs a journey and found
 * no break is not judged while a scenario was not walked whole: neither `holds` nor `nothing`
 * would be safe to say. A break that was found is told all the same.
 */
export function judge(m: Records, rules: readonly string[], noted: readonly Record<string, Noted>[], back: Back = ALL): Record<string, Judged> {
  const out: Record<string, Judged> = {};
  const flows = [...m.entries()].filter(([id]) => prefix(id) === 'flow');
  // The apps a flow at a shared component is run in, by the scenarios' steps; none said, any of them.
  const named = new Map<string, Set<string>>();
  for (const [id, scenario] of m) {
    if (prefix(id) !== 'scenario') continue;
    for (const step of list(scenario['steps'])) if (isMap(step) && typeof step['in'] === 'string') named.set(String(step['flow']), (named.get(String(step['flow'])) ?? new Set()).add(step['in']));
  }
  const hosts = (flow: string): (string | undefined)[] => (named.has(flow) ? [...(named.get(flow) as Set<string>)] : [undefined]);
  for (const id of rules) {
    const r = m.get(id) ?? {};
    const kind = String(r['kind']);
    const debt = new Set(strings(r['debt']));
    if ((kind === 'shape' || kind === 'way') && back.picture.length > 0) {
      out[id] = { state: 'not-judged', breaks: [], owed: [], paid: [], waits: { records: [...back.picture], scenarios: [] } };
      continue;
    }
    const walked = kind === 'end' || ((kind === 'place' || kind === 'state') && (r['never'] !== true || r['after'] !== undefined));
    // What it reads of every flow, connection and step is read whole, or not at all.
    const unread = [...back.picture, ...back.acts].sort();
    let unsaid = false;
    let looked = 0;
    const breaks = new Set<string>();
    /** Of a rule of ways, the connections of the shortest way of each break; of a rule of shape with `must`, the lines of `must` each record that breaks it misses. */
    const ways: Record<string, string[]> = {};
    const memberships: Record<string, string[]> = {};
    const misses: Record<string, string[]> = {};
    const owed = new Set<string>();
    const broke = (who: string) => (debt.has(who) ? owed : breaks).add(who);
    if (kind === 'shape') {
      const records = [...things(m), ...[...m.keys()].filter((each) => prefix(each) === 'connection')];
      // A ban whose `from`, `to`, `via` or `connection`, outside a `not`, chooses no record cannot break: it looks at nothing.
      const empty = (selector: unknown): boolean =>
        isMap(selector) &&
        Object.entries(selector).some(
          ([key, value]) =>
            key !== 'not' &&
            isMap(value) &&
            ((['from', 'to', 'via'].includes(key) && !things(m).some((each) => chooses(m, each, value))) || (key === 'connection' && ![...m.keys()].some((c) => prefix(c) === 'connection' && chooses(m, c, value))) || empty(value)),
        );
      if (r['never'] !== undefined) {
        looked = empty(r['never']) ? 0 : records.length;
        for (const each of records) if (chooses(m, each, r['never'])) broke(each);
      } else {
        const chosen = records.filter((each) => chooses(m, each, r['each']));
        looked = chosen.length;
        // A selector holds when each of its keys holds, so the keys that do not hold say which lines of `must` a record misses.
        const must = isMap(r['must']) ? r['must'] : {};
        for (const each of chosen) {
          if (chooses(m, each, must)) continue;
          broke(each);
          misses[each] = Object.keys(must).filter((key) => !chooses(m, each, { [key]: must[key] }));
        }
      }
    } else if (kind === 'way') {
      // A way is connection after connection, joined at their ends. The hops of a connection are passed and reached; a way neither starts at a hop nor leaves the connection there.
      type Edge = { id: string; from: string; hops: string[]; to: string };
      const edge = (c: string): Edge => ({ id: c, from: String(m.get(c)?.['from']), hops: strings(m.get(c)?.['via']), to: String(m.get(c)?.['to']) });
      const all = [...m.keys()].filter((c) => prefix(c) === 'connection').map(edge);
      // A way that goes by a connection in debt is let be: the ways that break the rule go by none.
      const edges = all.filter((c) => !debt.has(c.id));
      // The connections by where they start, in the order of the records: a way finds its next ones there, and reads not all of them at each place.
      const byStart = (list: readonly Edge[]): Map<string, Edge[]> => {
        const out = new Map<string, Edge[]>();
        for (const c of list) {
          const same = out.get(c.from);
          if (same === undefined) out.set(c.from, [c]);
          else same.push(c);
        }
        return out;
      };
      const allFrom = byStart(all);
      const edgesFrom = byStart(edges);
      /** Keeps what a question of a thing answers: the model does not change while a rule is judged, and a way asks it of the same thing over and over. */
      const kept = <T>(ask: (each: string) => T): ((each: string) => T) => {
        const known = new Map<string, T>();
        return (each) => {
          if (!known.has(each)) known.set(each, ask(each));
          return known.get(each) as T;
        };
      };
      // A store or a resource is passive: reaching it does not make what holds it act.
      const acts = (each: string) => ['system', 'app', 'component'].includes(prefix(each));
      const sources = kept((each) => [each, ...(acts(each) ? [...above(m, each), ...below(m, each)].filter(acts) : [])]);
      // A person or an outside system: a way may start or end there, and does not go on from there.
      const opaque = kept((each) => prefix(each) === 'person' || external(m, each));
      /**
       * What a way from a start reaches over the connections given, each thing with the connections
       * of the shortest way to it, stopping at what `stop` holds: the hops before a stop on a
       * connection are reached, and nothing after it. `at` holds the places a way goes on from.
       */
      const reach = (start: string, stop: ReadonlySet<string> | undefined, using: ReadonlyMap<string, readonly Edge[]>): { seen: Map<string, string[]>; at: Set<string> } => {
        const seen = new Map<string, string[]>();
        const at = new Set<string>();
        const queue: [string, string[]][] = [[start, []]];
        for (let head = 0; head < queue.length; head++) {
          const [here, way] = queue[head] as [string, string[]];
          if (at.has(here)) continue;
          at.add(here);
          for (const from of sources(here)) {
            if (stop?.has(from)) continue;
            for (const c of using.get(from) ?? []) {
              const by = [...way, c.id];
              let passed = true;
              for (const hop of c.hops) {
                if (stop?.has(hop)) {
                  passed = false;
                  break;
                }
                if (!seen.has(hop)) seen.set(hop, by);
              }
              if (!passed || stop?.has(c.to)) continue;
              if (!seen.has(c.to)) seen.set(c.to, by);
              if (!opaque(c.to)) queue.push([c.to, by]);
            }
          }
        }
        return { seen, at };
      };
      const froms = r['from'] !== undefined ? picked(m, r['from']) : things(m);
      const tos = new Set(r['to'] !== undefined ? picked(m, r['to']) : things(m));
      const gate = r['through'] !== undefined ? new Set(picked(m, r['through'])) : undefined;
      // A pair it could break on: a start and an end that are not themselves in `through`.
      const live = (each: string) => !gate?.has(each);
      const vacuous = !froms.some(live) || ![...tos].some(live);
      // What it looks at: the pairs a way joins, by any connection, those in debt among them.
      for (const a of froms) if (live(a)) for (const [b, path] of reach(a, undefined, allFrom).seen) {
        if (!tos.has(b) || !live(b)) continue;
        looked++;
        if (gate) for (const edge of path) {
          const connection = m.get(edge)!;
          for (const node of [connection.from, connection.to]) {
            if (typeof node !== 'string' || !node.startsWith('component-') || !gate.has(node)) continue;
            const hosts = actsIn(m, node);
            if (hosts.length > 1) memberships[node] = hosts;
          }
        }
      }
      for (const a of froms) {
        if (!live(a)) continue;
        for (const [b, by] of reach(a, gate, edgesFrom).seen) {
          if (!tos.has(b)) continue;
          broke(`${a} -> ${b}`);
          ways[`${a} -> ${b}`] = by;
        }
      }
      if (r['never'] === true && !vacuous) looked = Math.max(looked, 1);
      // A connection in debt stands while a way that would break the rule goes by it: from a place a way from a start reaches, over it, to an end.
      const goneOn = new Map<string, Set<string>>();
      const ends = (c: Edge): boolean => {
        for (const hop of c.hops) {
          if (gate?.has(hop)) return false;
          if (tos.has(hop)) return true;
        }
        if (gate?.has(c.to)) return false;
        return tos.has(c.to) || (!opaque(c.to) && [...reach(c.to, gate, allFrom).seen.keys()].some((b) => tos.has(b)));
      };
      for (const d of debt) {
        const c = all.find((each) => each.id === d);
        if (c === undefined || gate?.has(c.from)) continue;
        const goesBy = froms.some((a) => {
          if (!live(a)) return false;
          if (!goneOn.has(a)) goneOn.set(a, reach(a, gate, allFrom).at);
          return [...(goneOn.get(a) as Set<string>)].some((place) => sources(place).includes(c.from)) && ends(c);
        });
        if (goesBy) owed.add(d);
      }
    } else {
      for (const walk of noted) {
        const seen = walk[id];
        if (seen === undefined) continue;
        looked += seen.looked;
        for (const each of seen.breaks) breaks.add(each);
        for (const each of seen.owed) owed.add(each);
      }
      if (kind === 'place' && r['never'] === true && unread.length > 0) unsaid = true;
      else if (kind === 'place' && r['never'] === true) {
        looked = Math.max(looked, 1);
        for (const [flowId, flow] of flows) if (hosts(flowId).some((host) => arrival(m, flow, r, host).size > 0)) broke(flowId);
        // The connections say what they accept, with no flow needed; with `by`, only flows are judged.
        if (r['by'] === undefined) {
          const places = strings(r['at'] !== undefined ? r['at'] : r['outside']);
          const placeOf = placeKind(places[0]);
          for (const [c, fields] of m) {
            if (prefix(c) !== 'connection') continue;
            // A connection lets a thing in where it ends; for a part, also where it starts, since a thing can come back.
            const ends = placeOf === 'pass' ? [c] : placeOf === 'store' ? (['write', 'read-write'].includes(String(fields['access'])) ? [String(fields['to'])] : []) : [String(fields['to']), String(fields['from'])].filter((each) => prefix(each) !== 'person');
            if (ends.length === 0) continue;
            const hit = (each: string) => places.some((place) => (placeOf === 'pass' ? each === place : inside(m, each, place)));
            const within = r['at'] !== undefined ? ends.some(hit) : ends.every(hit);
            if (r['at'] !== undefined ? !within : within) continue;
            if (fields['data'] === undefined || strings(r['data']).length === 0 || strings(r['data']).some((each) => strings(fields['data']).includes(each))) broke(c);
          }
        }
      }
      if (kind === 'state' && r['never'] === true && r['after'] === undefined && unread.length > 0) unsaid = true;
      else if (kind === 'state' && r['never'] === true) {
        if (r['after'] === undefined || noted.some((walk) => walk[id]?.met === true)) looked = Math.max(looked, 1);
        if (r['after'] === undefined)
          for (const [flowId, flow] of flows)
            // Each result is asked for itself: one that is not `ok` changes the fact in no store.
            if (outcomesOf(flow).some(([name, outcome]) => pairs(outcome['set']).some(([fact, tags]) => fact === factOf(r['change']) && !pinned(outcome.when, fact, tags[0]!) && (r['to'] === undefined || strings(r['to']).includes(tags[0] as string))) && hosts(flowId).some((host) => whereFits(m, flow, r, host, name))))
              broke(flowId);
      }
    }
    // What it waits for: the records it could not read every flow by, and the scenarios it needs a journey of.
    const waits = { records: unsaid ? unread : [], scenarios: walked ? [...back.scenarios] : [] };
    const whole = waits.records.length === 0 && waits.scenarios.length === 0;
    // Something it would look at is kept back, and nothing broke: neither `holds` nor `nothing` would be safe to say.
    if (breaks.size === 0 && !whole) {
      out[id] = { state: 'not-judged', ...(looked > 0 ? { looked } : {}), breaks: [], owed: [...owed].sort(), paid: [], waits };
      continue;
    }
    // What stands in debt may break it only in what is kept back: it is told as paid only where all was looked at.
    const paid = whole ? [...debt].filter((each) => !owed.has(each) && !breaks.has(each)) : [];
    out[id] = { state: breaks.size > 0 ? 'broken' : looked === 0 ? 'nothing' : 'holds', looked, breaks: [...breaks].sort(), owed: [...owed].sort(), paid, ...(kind === 'way' ? { ways } : {}), ...(Object.keys(memberships).length && { memberships }), ...(kind === 'shape' && r['must'] !== undefined ? { misses } : {}) };
  }
  return out;
}
