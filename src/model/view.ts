import type { ModelRecord } from './answer.ts';
import { connectionsOf, VERBS } from './folders.ts';
import { fileSteps } from './steps.ts';

/** How far a view opens the model: the systems alone, their parts, or the parts of apps too. */
export type Depth = 'systems' | 'containers' | 'components';

/** The three depths, from the top. */
export const DEPTHS: readonly Depth[] = ['systems', 'containers', 'components'];

/** The depth an address names. None, or one that is not known, is Systems. */
export function depthOf(text: string | null | undefined): Depth {
  return DEPTHS.find((depth) => depth === text) ?? 'systems';
}

/**
 * Where a box at the top of a view stands at the Systems depth: with the people (a person, or an
 * external system that only calls ours), with our systems, or with the other external systems.
 */
export type Zone = 'people' | 'ours' | 'external';

/** One thing drawn: a box, or a frame that holds other boxes. */
export type Box = {
  /** Its own id in the view: its record's, but where the record has a box in each of several apps. */
  id: string;
  /** Its record, where that is not its id: a component in several apps is drawn in each, as `component-locks@app-server`. */
  record?: string;
  /** The app of this copy of a shared component, even inside a group or a scoped view. */
  host?: string;
  /** The folder of its record. */
  kind: string;
  name: string;
  /** A group with just this member visible, even when the member is an open app. */
  badge?: { id: string; name: string };
  /** The id of the frame it is drawn inside. */
  in?: string;
  /** Opened: it holds other boxes. */
  frame: boolean;
  /** A system that the people the model is kept for cannot change. */
  external?: true;
  /** The record's own `kind`: how an app runs, or what a store holds. */
  type?: string;
  /** Its zone, for a box at the top of the view: the same at every depth. */
  zone?: Zone;
  /** An external system in the people's zone, since it only calls ours. */
  caller?: true;
  /** The depth at which it can be the focus, in the views of the whole model and of a focus; not on the focus itself at its own depth. */
  opens?: Depth;
  /** On the page of a scenario, the rows a store's box holds: one for each item its flows act on there. */
  rows?: number;
};

/**
 * One arrow from a drawn box to another, for every connection whose ends fall there. When there
 * are connections the other way too, it is one arrow with a head at each end: `back` names them.
 * `reads` marks an arrow that only takes from a queue or a topic: one head, at such a store drawn
 * as a box, and every connection of it reads. What is taken flows the other way than it points.
 */
export type Arrow = { id: string; from: string; to: string; connections: string[]; back?: string[]; reads?: true };

/** What a view shows: its boxes, each frame before what it holds, and its arrows. */
export type View = { boxes: Box[]; arrows: Arrow[] };

/** What holds messages on their way, so that what is read from it flows on to its reader: a broker, and a queue, a topic or a stream in any store. */
const PASSING_STORES: readonly unknown[] = ['broker'];
const PASSING_RESOURCES: readonly unknown[] = ['queue', 'topic', 'stream'];

/** The folders whose records are drawn, in the order a view takes them. The others never are. */
const DRAWN: readonly string[] = ['people', 'systems', 'apps', 'stores', 'components', 'groups'];

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** The place of a folder in the order of a view: those not drawn after those that are. */
const order = (kind: string): number => (DRAWN.includes(kind) ? DRAWN.indexOf(kind) : DRAWN.length);

/** The record a box draws: its own id, or the record it is one of several boxes of. */
export const recordOf = (box: Box): string => box.record ?? box.id;

/**
 * One place a thing stands in: the id of its box, its record, and what it is in, upwards: the
 * records, and their boxes. A thing has one place; a component in several apps has one in each.
 */
export type Place = { box: string; record: string; chain: string[]; up: string[] };

/** The records in order of kind and id, the things a view can draw by id, the places of each by its id, and each place by its box. */
export type Things = { sorted: ModelRecord[]; things: Map<string, ModelRecord>; places: Map<string, Place[]>; at: Map<string, Place> };

/** The ids a value of `in` names: one, or each of a list. */
const holdersOf = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? [...new Set(value.filter((each): each is string => typeof each === 'string'))] : []);

/** The things a view can draw, by id, in order of kind and id, and the places each stands in. */
export function thingsOf(records: readonly ModelRecord[]): Things {
  const sorted = [...records].sort((a, b) => order(a.kind) - order(b.kind) || compare(a.id, b.id));
  const things = new Map<string, ModelRecord>();
  for (const record of sorted) if (DRAWN.includes(record.kind) && !things.has(record.id)) things.set(record.id, record);

  // Where each thing stands: at the top, or in each thing its `in` names, in each place that one
  // stands in. None where `in` names nothing that is drawn, or comes round again. A resource is
  // never drawn, but has its place: a connection to it is drawn at its store.
  const resources = new Map(sorted.filter((record) => record.kind === 'resources').map((record) => [record.id, record]));
  const places = new Map<string, Place[]>();
  const placesOf = (id: string, below: readonly string[]): Place[] => {
    const known = places.get(id);
    if (known !== undefined) return known;
    const holder = (things.get(id) ?? resources.get(id))?.fields.in;
    const ups = holder === undefined ? [{ chain: [], up: [] }] : holdersOf(holder).flatMap((up) => (!things.has(up) || up === id || below.includes(up) ? [] : placesOf(up, [...below, id]).map((place) => ({ chain: [up, ...place.chain], up: [place.box, ...place.up] }))));
    // A group can change without changing the box of a shared component. Even while
    // fixing duplicate placements, give each host at most one box.
    const byHost = new Map(ups.map((each) => [parentOf(things, each.chain), each]));
    const found = [...byHost].map(([host, each]) => ({ box: byHost.size === 1 ? id : `${id}@${host}`, record: id, ...each }));
    places.set(id, found);
    return found;
  };
  for (const id of [...things.keys(), ...resources.keys()]) placesOf(id, []);
  const at = new Map([...places.values()].flat().map((place) => [place.box, place]));
  return { sorted, things, places, at };
}

/** Skip groups by folder so a misnamed or nested group still leaves the member under its owner. */
function parentOf(things: ReadonlyMap<string, ModelRecord>, chain: readonly string[] | undefined): string | undefined {
  return chain?.find((id) => things.get(id)?.kind !== 'groups');
}

/** Groups frame the members at their own depth. Apps open only at Components. */
function visibleAt({ things }: Things, place: Place, depth: Depth): boolean {
  return place.chain.filter((up) => things.get(up)?.kind !== 'groups').length <= DEPTHS.indexOf(depth);
}

/** What a thing is in, upwards, in its first place: a system or an app has one. */
const chainOf = ({ places }: Things, id: string): string[] | undefined => places.get(id)?.[0]?.chain;

/** The places of a thing; where a host is named and the thing stands in it, only those. */
function placesIn({ places }: Things, id: unknown, host?: string): Place[] {
  const all = typeof id === 'string' ? (places.get(id) ?? []) : [];
  const there = host === undefined ? [] : all.filter((place) => place.chain.includes(host));
  return there.length > 0 ? there : all;
}

/**
 * One choice of focus: a system or an app, by its id and its name. At Components an app is listed
 * under its system: `in` names it.
 */
export type Focus = { id: string; name: string; in?: string };

/**
 * What can be the focus at a depth, by id. At Containers and at Components, a system with
 * something in it; at Components also an app with a component in it. An app that holds only a
 * store is none: it is opened in the view of its system. None at Systems.
 */
function focusable({ things, at }: Things, depth: Depth): Set<string> {
  const found = new Set<string>();
  if (depth === 'systems') return found;
  for (const { record, chain } of at.values()) {
    if (things.get(record)?.kind === 'groups') continue;
    const holder = parentOf(things, chain);
    const kind = holder === undefined ? undefined : things.get(holder)?.kind;
    if (kind === 'systems' || (depth === 'components' && kind === 'apps' && things.get(record)?.kind === 'components')) found.add(holder as string);
  }
  return found;
}

/** The depth at which a thing is first a focus of its own: a system at Containers, an app at Components. */
const OPENED: Partial<Record<string, Depth>> = { systems: 'containers', apps: 'components' };

/** The address of the diagram at a depth, with a focus or none. */
export function diagramAt(depth: Depth, focus?: string): string {
  if (depth === 'systems') return '/';
  return `/?depth=${depth}${focus === undefined ? '' : `&focus=${encodeURIComponent(focus)}`}`;
}

/**
 * What the whole model shows at a depth. A thing is drawn when it is no deeper than the depth:
 * a person and a system always; what is in a system from
 * Containers on; what is in an app at Components. A component in several apps is drawn in each.
 * Each end of a connection is drawn at the deepest drawn thing it is, or is in: at each of them,
 * for a thing that stands in several places.
 *
 * With a focus, only the focus is opened, with what it holds as the whole view draws it: at
 * Components a system has its apps opened too. Around it stand, closed, the things beside it and
 * beside each thing it is in, which are not drawn; of them only those with an arrow to the focus,
 * and only those arrows. A focus that cannot be one at this depth is ignored.
 *
 * A box that can be a focus of its own says at which depth it first is, in `opens`: a system
 * with something in it at Containers, an app with a component at Components. The focus itself
 * does not, at that depth: the view is its own.
 */
export function viewOf(records: readonly ModelRecord[], depth: Depth, focus?: string): View {
  const base = thingsOf(records);
  const { sorted, things, places, at } = base;

  const whole = [...things.keys()].flatMap((id) => (places.get(id) ?? []).filter((place) => visibleAt(base, place, depth)));

  // The focus, when it can be one at this depth. Within it is the focus and what it holds; with
  // no focus, everything is.
  const into = focus !== undefined && focusable(base, depth).has(focus) ? focus : undefined;
  const inside = (place: Place | undefined): boolean => into === undefined || place?.record === into || (place?.chain.includes(into) ?? false);
  const within = (box: string): boolean => inside(at.get(box));
  // Around a focus stand, closed, the things beside it and beside each thing it is in. The things
  // it is in are not drawn.
  const above = into === undefined ? [] : [into, ...(chainOf(base, into) ?? []).filter((up) => things.get(up)?.kind !== 'groups')];
  const beside = new Set(above.map((id) => parentOf(things, chainOf(base, id))));
  const drawn = whole.filter((place) => inside(place) || (!above.includes(place.record) && beside.has(parentOf(things, place.chain)))).map((place) => place.box);
  const view = drawingOf(base, drawn, sorted.filter((record) => record.kind === 'connections'), within);
  // The depth each box opens at, when it can be a focus there and this view is not that one.
  const opened = new Map(DEPTHS.map((each) => [each, focusable(base, each)]));
  const opens = (box: Box): Depth | undefined => {
    const deeper = OPENED[box.kind];
    return deeper !== undefined && opened.get(deeper)?.has(recordOf(box)) && !(recordOf(box) === into && deeper === depth) ? deeper : undefined;
  };
  return { ...view, boxes: view.boxes.map((box) => (opens(box) !== undefined ? { ...box, opens: opens(box) as Depth } : box)) };
}

/**
 * The boxes of the places drawn, each frame before what it holds, and the arrows of the
 * connections given. `drawn` names the boxes, in the order of `thingsOf`. A drawn box with a
 * drawn box in it is a frame. Each end of a connection is drawn at the nearest drawn box it is,
 * or is in, in each place it stands in; those that join a box to itself or to its own inside are
 * left out. One arrow joins a pair of boxes for each direction, and a pair with arrows both ways
 * is one arrow with `back`.
 *
 * `within` is the focus of `viewOf`: an arrow is drawn only when one of its ends is within, and
 * a box that is not within only when an arrow touches it. `hosts` are the apps a journey uses each
 * connection in: an end that stands in one of them is drawn there alone.
 */
export function drawingOf(base: Things, selected: readonly string[], connections: readonly ModelRecord[], within: (box: string) => boolean = () => true, hosts: ReadonlyMap<string, readonly (string | undefined)[]> = new Map()): View {
  const { sorted, things, places, at } = base;
  // The zone of each thing at the top, worked out on the connections themselves, so that it is
  // the same at every depth. "Ours" is a system that is not external, or anything in one.
  const tops = (end: unknown): ModelRecord[] => (typeof end === 'string' ? (places.get(end) ?? []).flatMap((place) => things.get(place.chain.at(-1) ?? end) ?? []) : []);
  const ours = (thing: ModelRecord | undefined): boolean => thing?.kind === 'systems' && thing.fields.external !== true;
  const calls = new Set<string>();
  const called = new Set<string>();
  for (const record of sorted) {
    if (record.kind !== 'connections') continue;
    for (const from of tops(record.fields.from)) {
      for (const to of tops(record.fields.to)) {
        if (ours(to)) calls.add(from.id);
        if (ours(from)) called.add(to.id);
      }
    }
  }
  const zoneOf = ({ id, kind, fields }: ModelRecord): { zone: Zone; caller?: true } => {
    if (kind === 'people') return { zone: 'people' };
    if (kind !== 'systems' || fields.external !== true) return { zone: 'ours' };
    return calls.has(id) && !called.has(id) ? { zone: 'people', caller: true } : { zone: 'external' };
  };

  // Project endpoints and prune neighbours before adding any frames for groups.
  const drawn = selected.filter((id) => things.get(id)?.kind !== 'groups');
  const isDrawn = new Set(drawn);
  // A frame holds what is drawn: around a focus, a closed box has nothing drawn in it.
  const holders = new Set(drawn.map((box) => parentOf(things, at.get(box)?.up)));

  const boxes = drawn.map((id): Box => {
    const { record, up } = at.get(id) as Place;
    const thing = things.get(record) as ModelRecord;
    const { kind, fields } = thing;
    // A box around a focus may be in a thing that is not drawn: it stands at the top.
    const owner = parentOf(things, up);
    const parent = owner !== undefined && isDrawn.has(owner) ? owner : undefined;
    return {
      id,
      ...(record !== id ? { record, host: owner } : {}),
      kind,
      name: typeof fields.name === 'string' ? fields.name : record,
      ...(parent !== undefined ? { in: parent } : {}),
      frame: holders.has(id),
      ...(fields.external === true ? { external: true as const } : {}),
      ...(typeof fields.kind === 'string' ? { type: fields.kind } : {}),
      ...(parent === undefined ? zoneOf(thing) : {}),
    };
  });

  // An end is drawn in each place it stands in: at its own box when that is drawn, else at the
  // nearest drawn box it is in.
  const lift = (end: unknown, apps: readonly (string | undefined)[]): string[] => [...new Set(apps.flatMap((host) => placesIn(base, end, host)).flatMap((place) => [place.box, ...place.up].find((box) => isDrawn.has(box)) ?? []))];
  const arrows = new Map<string, Arrow>();
  for (const record of connections) {
    const apps = hosts.get(record.id) ?? [undefined];
    for (const from of lift(record.fields.from, apps)) {
      for (const to of lift(record.fields.to, apps)) {
        if (from === to) continue;
        // A frame and what it holds: the arrow would run from a box to its own inside.
        if (at.get(from)?.up.includes(to) || at.get(to)?.up.includes(from)) continue;
        // Around a focus, an arrow is drawn only when it touches the focus or what it holds.
        if (!within(from) && !within(to)) continue;
        const id = `${from}->${to}`;
        const arrow = arrows.get(id);
        if (arrow) arrow.connections.push(record.id);
        else arrows.set(id, { id, from, to, connections: [record.id] });
      }
    }
  }
  // An arrow only reads when it ends at a queue or a topic that is itself drawn, as a box, and
  // each of its connections reads. A pair with arrows both ways never does.
  const links = new Map(sorted.filter((record) => record.kind === 'connections').map((record) => [record.id, record.fields]));
  const resources = new Map(sorted.filter((record) => record.kind === 'resources').map((record) => [record.id, record.fields.kind]));
  const frames = new Set(boxes.filter((box) => box.frame).map((box) => box.id));
  // A connection to a resource is drawn at its store: it passes where the resource is a queue, a topic or a stream, or the store a broker.
  const passes = (store: ModelRecord, connection: string): boolean => PASSING_STORES.includes(store.fields.kind) || PASSING_RESOURCES.includes(resources.get(String(links.get(connection)?.to)));
  const reads = (arrow: Arrow): boolean => {
    const store = things.get(at.get(arrow.to)?.record ?? arrow.to);
    return store?.kind === 'stores' && !frames.has(arrow.to) && arrow.connections.every((id) => links.get(id)?.access === 'read' && passes(store, id));
  };
  const place = new Map(drawn.map((id, index) => [id, index]));
  const rank = (id: string): number => place.get(id) ?? 0;
  // A pair of boxes with arrows both ways is one arrow, from the box of the one that comes first.
  const both: Arrow[] = [];
  const taken = new Set<string>();
  for (const arrow of [...arrows.values()].sort((a, b) => rank(a.from) - rank(b.from) || rank(a.to) - rank(b.to))) {
    if (taken.has(arrow.id)) continue;
    const back = arrows.get(`${arrow.to}->${arrow.from}`);
    if (back !== undefined) taken.add(back.id);
    both.push(back !== undefined ? { ...arrow, back: back.connections } : reads(arrow) ? { ...arrow, reads: true } : arrow);
  }
  // A box around a focus is drawn only when an arrow touches it.
  const touched = new Set(both.flatMap((arrow) => [arrow.from, arrow.to]));
  const visible = boxes.filter((box) => within(box.id) || touched.has(box.id));
  return { boxes: grouped(base, visible), arrows: both };
}

/** A group can appear only in its open owner. In particular, neighbours outside
 * the focus do not bring back any of the frames above it. */
function grouped({ at, things }: Things, boxes: Box[]): Box[] {
  const members = new Map<string, Box[]>();
  for (const box of boxes) {
    if (box.in === undefined) continue;
    const direct = at.get(box.id)?.chain[0];
    if (direct === undefined || things.get(direct)?.kind !== 'groups') continue;
    const list = members.get(direct) ?? [];
    list.push(box);
    members.set(direct, list);
  }
  if (members.size === 0) return boxes;
  const before = new Map<string, Box>();
  for (const [id, list] of members) {
    const first = list[0] as Box;
    const label = things.get(id)?.fields.name;
    const name = typeof label === 'string' ? label : id;
    if (list.length === 1) first.badge = { id, name };
    else {
      before.set(first.id, { id, name, kind: 'groups', frame: true, in: first.in as string });
      for (const member of list) member.in = id;
    }
  }
  return boxes.flatMap((box) => (before.has(box.id) ? [before.get(box.id) as Box, box] : [box]));
}

/**
 * What can be chosen as a focus at a depth, by name without regard to capitals and then by id.
 * At Containers each system with something in it. At Components the same systems, and after each
 * its apps that hold a component, each with `in`. None at Systems.
 */
export function focusesOf(records: readonly ModelRecord[], depth: Depth): Focus[] {
  const base = thingsOf(records);
  const { things } = base;
  const named = [...focusable(base, depth)]
    .map((id) => {
      const fields = things.get(id)?.fields;
      return { id, name: typeof fields?.name === 'string' ? fields.name : id };
    })
    .sort((a, b) => compare(a.name.toLowerCase(), b.name.toLowerCase()) || compare(a.id, b.id));
  const systems = named.filter((choice) => things.get(choice.id)?.kind === 'systems');
  return systems.flatMap((system) => [system, ...named.filter((choice) => things.get(choice.id)?.kind === 'apps' && parentOf(things, chainOf(base, choice.id)) === system.id).map((app) => ({ ...app, in: system.id }))]);
}

/**
 * The focus an id in the address means at a depth, or none for everything: the id when it can be
 * chosen there, and else the nearest thing it is in that can be. So a system chosen at Containers
 * is kept at Components, an app chosen at Components means its system at Containers, and an app
 * with no component means its system at both.
 */
export function focusFor(records: readonly ModelRecord[], depth: Depth, wanted: string | null | undefined): string | undefined {
  if (wanted === null || wanted === undefined) return undefined;
  const base = thingsOf(records);
  const choices = focusable(base, depth);
  return [wanted, ...(chainOf(base, wanted) ?? [])].find((id) => choices.has(id));
}

/**
 * What stays bright while a box, a record or an arrow of a view is in focus, and the rest fades.
 * For a box: the box, its arrows and the boxes at their other ends; for a record, the same for each
 * of its boxes, as a component in several apps has; for an arrow: the arrow and its two ends; and
 * for all, every frame those boxes are in. A frame, or an id the view does not have, fades
 * nothing. An end that is a frame is bright itself, and what it holds is not because of that.
 */
export function litBy(view: View, id: string): { boxes: string[]; arrows: string[] } | undefined {
  const boxes = new Map(view.boxes.map((box) => [box.id, box]));
  const own = view.boxes.filter((box) => box.id === id || box.record === id);
  const arrow = view.arrows.find((each) => each.id === id);
  if (own.some((box) => box.frame) || (own.length === 0 && arrow === undefined)) return undefined;
  const mine = new Set(own.map((box) => box.id));
  const arrows = own.length > 0 ? view.arrows.filter((each) => mine.has(each.from) || mine.has(each.to)) : arrow !== undefined ? [arrow] : [];
  const bright = new Set<string>();
  // A box, and the frames it is in, up to the top.
  const light = (box: string) => {
    for (let at: string | undefined = box; at !== undefined && !bright.has(at); at = boxes.get(at)?.in) bright.add(at);
  };
  for (const box of mine) light(box);
  for (const each of arrows) {
    light(each.from);
    light(each.to);
  }
  return { boxes: view.boxes.filter((each) => bright.has(each.id)).map((each) => each.id), arrows: arrows.map((each) => each.id) };
}

/**
 * What stays bright while a row of a store's box is picked: the store's box, and the arrows of the
 * connections that end at the row's shelf, the store or a resource in it, and carry its Data, with
 * their two ends; and every frame those boxes are in.
 */
export function litByItem(view: View, records: readonly ModelRecord[], store: string, shelf: string, data: string): { boxes: string[]; arrows: string[] } {
  const boxes = new Map(view.boxes.map((box) => [box.id, box]));
  const carries = new Set(
    records
      .filter((record) => record.kind === 'connections' && record.fields.to === shelf && (record.fields.data === undefined || listed(record.fields.data).includes(data)))
      .map((record) => record.id),
  );
  const arrows = view.arrows.filter((arrow) => arrow.connections.some((id) => carries.has(id)) || (arrow.back ?? []).some((id) => carries.has(id)));
  const bright = new Set<string>();
  const light = (box: string) => {
    for (let at: string | undefined = box; at !== undefined && !bright.has(at); at = boxes.get(at)?.in) bright.add(at);
  };
  for (const box of view.boxes) if (recordOf(box) === store) light(box.id);
  for (const arrow of arrows) {
    light(arrow.from);
    light(arrow.to);
  }
  return { boxes: view.boxes.filter((box) => bright.has(box.id)).map((box) => box.id), arrows: arrows.map((arrow) => arrow.id) };
}

/**
 * The steps of a scenario as the walk takes them: the flow each runs, and the app it runs in, where
 * it names one. A step that enters a scenario stands for that scenario's steps, laid in by the same
 * means, the first time it is entered: what is drawn is the same however often a scenario is
 * entered, and `seen` holds those laid in already, the scenario itself among them.
 */
function stepsOf(byId: ReadonlyMap<string, ModelRecord>, scenario: ModelRecord | undefined, seen = new Set(scenario === undefined ? [] : [scenario.id])): { flow: string; in?: string }[] {
  return fileSteps(scenario?.fields.steps).flatMap(({ step }) => {
    const { flow, in: host, scenario: entered } = step;
    if (typeof flow === 'string') return [{ flow, ...(typeof host === 'string' ? { in: host } : {}) }];
    const inner = flow === undefined && typeof entered === 'string' ? byId.get(entered) : undefined;
    if (inner?.kind !== 'scenarios' || seen.has(inner.id)) return [];
    seen.add(inner.id);
    return stepsOf(byId, inner, seen);
  });
}

/** The connections a flow acts on, by any verb, in the order of the verbs. */
const actsOn = (flow: ModelRecord | undefined): string[] => VERBS.flatMap((verb) => connectionsOf(flow?.fields[verb]));
const listed = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []);

/** Where a step acts: the part its flow is at; or the app the step names, where that part does not stand in it. */
const partOf = (all: Things, at: unknown, host?: string): unknown => (host !== undefined && !(all.places.get(String(at)) ?? []).some((place) => place.record === host || place.chain.includes(host)) ? host : at);

/** The app a step runs in: the one it names, else its part where that is an app, or the app its part stands in; none for a part in several. */
function appOf(all: Things, at: unknown, host?: string): string | undefined {
  if (host !== undefined) return host;
  const places = typeof at === 'string' ? (all.places.get(at) ?? []) : [];
  return places.length === 1 ? [at as string, ...(places[0]?.chain ?? [])].find((id) => all.things.get(id)?.kind === 'apps') : undefined;
}

/**
 * What the page of a scenario draws: the part each step's flow acts at, or the app the step names;
 * the ends of each connection its flows act on, and of the one its trigger comes over, with who
 * starts it; each with what it is in, as frames; and those connections alone. A resource is drawn
 * at its store, as in every view. A component in several apps is drawn in the app each step that
 * uses it runs in, and only there; and where the trigger comes over a connection to it, in the app
 * of the first step. The steps of a scenario a step enters are drawn as its own, and the first
 * flow reached inside stands for the first step.
 */
export function scenarioView(records: readonly ModelRecord[], scenarioId: string, depth: 'containers' | 'components' = 'components'): View {
  const all = thingsOf(records);
  const byId = new Map(records.map((record) => [record.id, record]));
  const scenario = byId.get(scenarioId);
  const touched = new Set<string>();
  const used = new Map<string, ModelRecord>();
  // The apps each connection is used in: those its steps run in.
  const hosts = new Map<string, (string | undefined)[]>();
  // A thing is drawn as itself, a resource as its store.
  const touch = (id: unknown, host?: string) => {
    for (const place of placesIn(all, id, host)) {
      const drawn = [place.box, ...place.up].find((box) => all.things.has(all.at.get(box)?.record ?? ''));
      if (drawn !== undefined) touched.add(drawn);
    }
  };
  const use = (id: string, host?: string) => {
    const connection = byId.get(id);
    if (connection?.kind !== 'connections') return;
    used.set(id, connection);
    hosts.set(id, [...(hosts.get(id) ?? []), host]);
    touch(connection.fields.from, host);
    touch(connection.fields.to, host);
  };
  const steps = stepsOf(byId, scenario);
  for (const step of steps) {
    const flow = byId.get(step.flow);
    const app = appOf(all, flow?.fields.at, step.in);
    touch(partOf(all, flow?.fields.at, step.in), app);
    // A reply uses the existing arrow. Its caller may be shared across apps.
    for (const connection of actsOn(flow)) if (!flow?.fields.reply || !used.has(connection)) use(connection, app);
  }
  const triggers = scenario?.fields.trigger === undefined ? [] : Array.isArray(scenario.fields.trigger) ? scenario.fields.trigger : [scenario.fields.trigger];
  for (const trigger of triggers) {
    if (typeof trigger !== 'object' || trigger === null) continue;
    const { by, over } = trigger as { by?: unknown; over?: unknown };
    touch(by);
    if (typeof over === 'string') use(over, appOf(all, byId.get(steps[0]?.flow ?? '')?.fields.at, steps[0]?.in));
  }
  // What each touched thing is in stands round it, as a frame.
  const drawn = new Set<string>();
  for (const box of touched) for (const each of [box, ...(all.at.get(box)?.up ?? [])]) drawn.add(each);
  const ordered = all.sorted.flatMap((record) => (all.things.get(record.id) === record ? (all.places.get(record.id) ?? []).map((place) => place.box).filter((box) => drawn.has(box)) : []));
  // A thing that stands in several places is drawn in those the journey uses, and connected there alone.
  const places = new Map(
    [...all.places].map(([id, list]) => {
      const here = list.filter((place) => drawn.has(place.box));
      return [id, here.length > 0 ? here : list];
    }),
  );
  // Resolve shared placements before lifting components and app-private stores to their host.
  const selected = depth === 'components' ? ordered : ordered.filter((box) => visibleAt(all, all.at.get(box)!, depth));
  return drawingOf({ ...all, places }, selected, [...used.values()], () => true, hosts);
}

/**
 * A view whose store boxes each hold a row for every item given in that store: how many there are,
 * so that the box is laid out as tall as its rows need from the start, and the diagram does not
 * move as they change their look.
 */
export function withRows(view: View, items: readonly { store: string }[]): View {
  const count = new Map<string, number>();
  for (const item of items) count.set(item.store, (count.get(item.store) ?? 0) + 1);
  return { ...view, boxes: view.boxes.map((box) => (box.kind === 'stores' && !box.frame && count.has(recordOf(box)) ? { ...box, rows: count.get(recordOf(box)) as number } : box)) };
}

/** Whether a box of a view is the box of an app, or stands in it. */
function standsIn(view: View, box: string, host: string): boolean {
  const boxes = new Map(view.boxes.map((each) => [each.id, each]));
  for (let at = boxes.get(box); at !== undefined; at = at.in === undefined ? undefined : boxes.get(at.in)) if (recordOf(at) === host) return true;
  return false;
}

/**
 * The arrow a connection is drawn in, either way; none where it is not drawn. Where it is drawn
 * at each box of a component in several apps, the one in the app `host` names.
 */
export function arrowOf(view: View, connection: string, host?: string): string | undefined {
  const arrows = view.arrows.filter((each) => each.connections.includes(connection) || each.back?.includes(connection) === true);
  const there = host === undefined ? undefined : arrows.find((each) => standsIn(view, each.from, host) || standsIn(view, each.to, host));
  return (there ?? arrows[0])?.id;
}

/**
 * What to light on a scenario's drawing at one of its steps: the arrow of the first connection its
 * flow acts on, else the box of the part it acts at; none where neither is drawn. A component in
 * several apps is lit in the app the step runs in.
 */
export function stepLight(view: View, records: readonly ModelRecord[], flowId: string, host?: string, receiver?: string): string | undefined {
  const flow = records.find((record) => record.id === flowId && record.kind === 'flows');
  const all = thingsOf(records);
  for (const connection of actsOn(flow)) {
    const arrow = arrowOf(view, connection, receiver ?? appOf(all, flow?.fields.at, host));
    if (arrow !== undefined) return arrow;
  }
  const boxes = new Set(view.boxes.map((box) => box.id));
  for (const place of placesIn(all, partOf(all, flow?.fields.at, host), host)) {
    const found = [place.box, ...place.up].find((box) => boxes.has(box));
    if (found !== undefined) return found;
  }
  return undefined;
}

/** At app depth light only the operations on the selected path. An internal
 * connection can collapse into its host, just like work with no connection. */
export function pathLight(view: View, work: { host: string; connections: string[] }[]) {
  const parents = new Map(view.boxes.map((box) => [box.id, box.in]));
  const boxes = new Set<string>();
  const arrows = new Set<string>();
  const light = (id: string) => {
    for (let at: string | undefined = id; at && parents.has(at) && !boxes.has(at); at = parents.get(at)) boxes.add(at);
  };
  for (const { host, connections } of work) {
    light(host);
    for (const connection of connections) {
      const id = arrowOf(view, connection, host);
      if (id) arrows.add(id);
    }
  }
  for (const arrow of view.arrows) if (arrows.has(arrow.id)) {
    light(arrow.from);
    light(arrow.to);
  }
  return boxes.size ? { boxes: [...boxes], arrows: [...arrows] } : undefined;
}
