import type { DebtSite, Held, Problem, Ruling, Walk, WalkSizes } from './answer.ts';
import { addressForm, baseMark, baseTargets, baseValue, pathOf } from './change.ts';
import { componentHosts } from './containment.ts';
import { EXHAUSTED } from './course.ts';
import { CONTEXT_TARGETS, NOUN, idFits, ofModel } from './folders.ts';
import { canonical, changeMark } from './mark.ts';
import { START, capital, error, info, list, nearest, quote, some, warning } from './problem.ts';
import type { Position } from './problem.ts';
import type { ChangeBase } from './records.ts';
import { label } from './shape.ts';
import { fileSteps, isStage } from './steps.ts';
import { goesOn, judge, operations, pairs, seenInWholeWalk } from './judge.ts';
import type { Back, Judged, Noted } from './judge.ts';
import { recordsNaming, referencesOf } from './references.ts';
import { walk } from './walk.ts';
import type { Finding, Reach } from './walk.ts';

/**
 * One file of the model as the static rules see it: its id, its folder, its file, what it holds
 * and where each value is written. `read` is false for a file that did not read as YAML: it
 * still holds its id. `sound` is false for a file whose form has a fault: the ids it names are
 * not checked, so one fault does not bring another (`spec/01-base.md`).
 */
export type Entry = {
  id: string;
  folder: string;
  file: string;
  read: boolean;
  sound: boolean;
  fields: Record<string, unknown>;
  /** Where each value is written, by its dotted path, as `steps[2].flow`; a key with no value, where its key is. */
  at: Map<string, Position>;
  /** Where each key of a mapping is written, by the same paths: the line that names a record in a change. */
  keys: Map<string, Position>;
};

/** The rules whose fault is a warning, and those whose fault is said as information. */
const WARNINGS = new Set(['connection-via-end', 'connection-dup', 'flow-unused', 'flow-always-acts', 'ending-unused', 'hidden-unused', 'context-many', 'change-no-effect', 'change-same-key', 'change-behind', 'change-unmarked', 'review-many', 'review-thread', 'review-behind', 'ending-unreached', 'step-never-entered', 'rule-looks-at-nothing', 'rule-debt-paid']);
const INFOS = new Set(['record-unused', 'part-alone', 'run-unanswered', 'scenario-assumes', 'scenario-incomplete', 'scenario-not-walked', 'outcome-never-offered', 'rule-not-judged', 'ending-asks-nothing', 'flow-does-nothing', 'connection-accepts-any']);

/** The most context lines a model holds before the check warns. */
const CONTEXT_MOST = 12;
/** The most points of a review, and the most comments of a point, before the check warns. */
const POINTS_MOST = 12;
const COMMENTS_MOST = 4;

const list_ = (value: unknown): unknown[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const strings = (value: unknown): string[] => list_(value).filter((item): item is string => typeof item === 'string');
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const prefix = (id: string): string => id.split('-')[0] as string;
/** A sentence as two lines are compared: in lowercase, with one space between its words. */
const plain = (text: unknown): string => (typeof text === 'string' ? text.toLowerCase().replace(/\s+/g, ' ').trim() : '');

/** The model as the static rules ask about it. */
class Model {
  readonly entries: readonly Entry[];
  /** A missing value for a component means its group or its placement needs mending first. */
  readonly hosts = new Map<string, string[]>();
  private readonly byId = new Map<string, Entry[]>();
  readonly problems: Problem[] = [];

  constructor(entries: readonly Entry[]) {
    this.entries = entries;
    for (const entry of entries) this.byId.set(entry.id, [...(this.byId.get(entry.id) ?? []), entry]);
  }

  /** The one entry of an id of the model; none when no file holds it, or two do. */
  one(id: unknown): Entry | undefined {
    const found = typeof id === 'string' ? this.byId.get(id) : undefined;
    return found?.length === 1 && ofModel((found[0] as Entry).folder) ? found[0] : undefined;
  }
  /** Whether more than one file holds an id: what names it is not faulted until one goes. */
  twice(id: unknown): boolean {
    return typeof id === 'string' && (this.byId.get(id)?.length ?? 0) > 1;
  }
  /** The folder of an id of the model, by the file that holds it. */
  kindOf(id: unknown): string | undefined {
    return this.one(id)?.folder;
  }
  fields(id: unknown): Record<string, unknown> {
    return this.one(id)?.fields ?? {};
  }
  /**
   * Whether a record is there and has a fault of its own form: what another record asks of it is
   * not held then, so that one fault does not bring another.
   */
  faulty(id: unknown): boolean {
    return this.one(id)?.sound === false;
  }
  /** Each entry of a folder whose form is sound. */
  sound(folder: string): Entry[] {
    return this.entries.filter((entry) => entry.folder === folder && entry.sound);
  }
  /** The nearest id of the model to one that names nothing, for a message: none when none is near. */
  nearest(id: string): string | undefined {
    return nearest(id, [...this.byId.keys()]);
  }

  /** Reports a fault at a field of an entry. */
  fault(rule: string, entry: Entry, path: string | undefined, message: string, fix: string, second?: Entry, onKey = false): void {
    // At the value of the field; or, `onKey`, at the key that names it, as the path of a record in a change.
    const at = (path !== undefined ? ((onKey ? entry.keys.get(path) : undefined) ?? entry.at.get(path)) : undefined) ?? START;
    const make = INFOS.has(rule) ? info : WARNINGS.has(rule) ? warning : error;
    const problem: Problem = { ...make(entry.file, at, rule, message, fix), record: entry.id, ...(path !== undefined ? { field: path.split(/[.[]/)[0] as string } : {}) };
    if (second !== undefined) problem.second = { file: second.file, line: 1, column: 1, record: second.id };
    this.problems.push(problem);
  }

  /** What a field names when it is no record, in words: "names nothing", with the nearest id. */
  missing(id: string): string {
    const near = this.nearest(id);
    return `${quote(id)} names no record${near !== undefined ? `; the nearest id is ${quote(near)}` : ''}`;
  }
}

/** The kinds of record of folders, in words: "a person, a system or an app". */
function kinds(folders: readonly string[]): string {
  const nouns = folders.map((folder) => NOUN[folder] as string);
  return nouns.length <= 1 ? nouns.join('') : `${nouns.slice(0, -1).join(', ')} or ${nouns.at(-1) as string}`;
}

/** What a rule of each kind is called. */
const RULE_WORDS: Record<string, string> = { shape: 'a rule of shape', way: 'a rule of ways', place: 'a rule of place', state: 'a rule of state', end: 'a rule of end' };

/**
 * Holds every rule of `spec/` that a model breaks on its records alone, without the walk of a
 * scenario or the judging of a rule. `allRead` is whether every file read as YAML: only then is it
 * said which records nothing names, and how much of the model is held to something.
 */
export function checkModel(entries: readonly Entry[], allRead: boolean): { problems: Problem[]; held?: Held } {
  const model = new Model(entries);
  unique(model);
  placements(model);
  const opening = openingRequests(entries);
  for (const entry of entries) {
    if (!entry.sound) continue;
    switch (entry.folder) {
      case 'apps':
        refer(model, entry, 'repository', ['repositories'], 'app-repository', 'Name an existing repository, or leave the key out.');
        technology(model, entry);
        break;
      case 'components':
        technology(model, entry);
        break;
      case 'stores':
        refer(model, entry, 'in', ['systems', 'apps', 'groups'], 'store-in', 'Name a system, an app or a group of one.');
        technology(model, entry);
        break;
      case 'resources':
        refer(model, entry, 'in', ['stores'], 'resource-in', 'Set `in` to the id of a store.');
        if (entry.fields['kind'] === 'index' && model.kindOf(entry.fields['in']) === 'stores' && !model.faulty(entry.fields['in']) && model.fields(entry.fields['in'])['kind'] !== 'search')
          model.fault('resource-index', entry, 'kind', `${quote(entry.id)} is a search index, and its store ${quote(String(entry.fields['in']))} is no \`search\` store.`, 'Place a search index in a `search` store, or leave an index of SQL inside the `database` store.');
        break;
      case 'connections':
        connection(model, entry);
        technology(model, entry);
        break;
      case 'flows':
        flow(model, entry, opening.has(entry.id));
        break;
      case 'scenarios':
        scenario(model, entry);
        break;
      case 'rules':
        rule(model, entry);
        break;
      case 'context':
        context(model, entry);
        break;
      case 'changes':
        change(model, entry);
        break;
      case 'reviews':
        review(model, entry);
        break;
    }
  }
  twins(model);
  unusedFlows(model);
  unusedHidden(model);
  contextLines(model);
  sameKeys(model);
  if (allRead) unused(model);
  const held = allRead ? heldTo(model) : undefined;
  return { problems: model.problems, ...(held !== undefined ? { held } : {}) };
}

/** `id-unique`: two files of one id are each told, and nothing that names the id is faulted. */
function unique(model: Model): void {
  const seen = new Map<string, Entry[]>();
  for (const entry of model.entries) seen.set(entry.id, [...(seen.get(entry.id) ?? []), entry]);
  for (const [id, holders] of seen) {
    if (holders.length < 2) continue;
    for (const holder of holders) {
      const others = holders.filter((other) => other !== holder);
      model.fault('id-unique', holder, undefined, `The id ${quote(id)} is held by ${list(holders.map((each) => each.file))}. An id names one record in the whole model.`, 'Give each record an id of its own.', others[0]);
    }
  }
}

/** Where a field names a record of a kind that has a mend of its own, by the field's rule and that kind: what is said, and how it is mended. */
const TEACH: Readonly<Record<string, Readonly<Record<string, { says: string; fix: string }>>>> = {
  'app-in': {
    apps: { says: 'An app is in a system, not in another app.', fix: 'If it runs only inside the host, write it as a component of the host. If it runs on its own, put both apps in the system.' },
  },
  'store-in': {
    stores: { says: 'A store is never in a store.', fix: 'Put both stores in the system. Name the server, or the table that holds the queue, in the description.' },
  },
  'connection-via': {
    stores: { says: 'A store is not passed through.', fix: 'Write one connection to the store from each side, and take it out of `via`.' },
    resources: { says: 'A resource is not passed through.', fix: 'Write one connection to the resource from each side, and take it out of `via`.' },
  },
};

/**
 * That a field names records of the folders given: each id is a record of one of them. An id
 * that two files hold is let be, as `id-unique` says.
 */
function refer(model: Model, entry: Entry, key: string, folders: readonly string[], rule: string, fix: string, path = key): void {
  const value = entry.fields[key];
  if (value === undefined) return;
  list_(value).forEach((id, index) => {
    if (typeof id !== 'string' || model.twice(id)) return;
    const at = Array.isArray(value) ? `${path}[${index}]` : path;
    const kind = model.kindOf(id);
    const taught = kind === undefined ? undefined : TEACH[rule]?.[kind];
    if (kind === undefined) model.fault(rule, entry, at, `\`${path}\` names ${quote(id)}, but ${model.missing(id)}.`, fix);
    else if (!folders.includes(kind)) model.fault(rule, entry, at, `\`${path}\` names ${quote(id)}, which is ${NOUN[kind]}: it names ${kinds(folders)}.${taught !== undefined ? ` ${taught.says}` : ''}`, taught?.fix ?? fix);
  });
}

/** `tech-ref`: each technology a part or a connection names is a record of technologies/. */
function technology(model: Model, entry: Entry): void {
  refer(model, entry, 'technology', ['technologies'], 'tech-ref', 'Name existing technologies, or write `technologies/tech-<name>.yaml`.');
}

/** Resolve groups before looking at members or flows, independently of file order.
 * Only a sound group with an unambiguous owner can tell a child its level. */
function placements(model: Model): void {
  const owners = new Map<string, string>();
  for (const group of model.sound('groups')) {
    refer(model, group, 'in', ['systems', 'apps'], 'group-in', 'Name one existing system or app.');
    const parent = String(group.fields['in']);
    if (!model.twice(group.id) && idFits('groups', group.id) && ['systems', 'apps'].includes(model.kindOf(parent) ?? '')) owners.set(group.id, parent);
  }
  for (const app of model.sound('apps')) {
    refer(model, app, 'in', ['systems', 'groups'], 'app-in', 'Name a system or one of its groups.');
    const parent = owners.get(String(app.fields['in']));
    if (parent !== undefined && model.kindOf(parent) !== 'systems')
      model.fault('app-in', app, 'in', `This group belongs to the app ${quote(parent)}.`, 'Name a system or a group of that system.');
  }
  for (const part of model.sound('components')) {
    refer(model, part, 'in', ['apps', 'groups'], 'component-in', 'Name apps or groups of apps, once per host.');
    const parents = strings(part.fields['in']);
    const wrong = parents.find((id) => owners.has(id) && model.kindOf(owners.get(id)) !== 'apps');
    if (wrong !== undefined) {
      model.fault('component-in', part, 'in', `${quote(wrong)} belongs to a system.`, 'Name an app or one of its groups.');
      continue;
    }
    // A group with a bad filename may not even start with group-. Trust the folder first.
    if (parents.some((id) => model.kindOf(id) !== 'apps' && !owners.has(id))) continue;
    const hosts = componentHosts(parents, (id) => owners.get(id));
    if (hosts === undefined) continue;
    const duplicate = hosts.find((app, index) => hosts.indexOf(app) !== index);
    if (duplicate !== undefined) {
      model.fault('component-in', part, 'in', `This component is placed twice in ${quote(duplicate)}.`, 'Use one placement per app, directly or through one group.');
      continue;
    }
    model.hosts.set(part.id, hosts);
  }
}

/** An app is in itself. An unresolved component waits for its own placement error. */
function appsOf(model: Model, id: unknown): string[] | undefined {
  const kind = model.kindOf(id);
  if (kind === 'apps') return [id as string];
  return kind === 'components' ? model.hosts.get(String(id)) : [];
}

/** Whether an id names someone outside, who may act in a flow of their own: a person, or a system marked `external: true`. */
function outsider(model: Model, id: unknown): boolean {
  const kind = model.kindOf(id);
  return kind === 'people' || (kind === 'systems' && model.fields(id)['external'] === true);
}

/** Whether a connection's end is at a part: the part itself, an app it is in, or a component of such an app. `host` is the app a shared component runs in. */
function endAt(model: Model, end: unknown, part: unknown, host?: string): boolean {
  const mine = appsOf(model, part);
  const theirs = appsOf(model, end);
  // No secondary flow, step or trigger fault until the placements are known.
  return end === part || mine === undefined || theirs === undefined || theirs.some((app) => (host === undefined ? mine.includes(app) : app === host));
}

const ACTORS = ['people', 'systems', 'apps', 'stores', 'components'];
const TARGETS = [...ACTORS, 'resources'];
const HOPS = ['systems', 'apps', 'components'];

function connection(model: Model, entry: Entry): void {
  const { from, to } = entry.fields;
  const ends = 'Set `from` to the one that acts, and `to` to what it acts on.';
  refer(model, entry, 'from', ACTORS, 'connection-ends', ends);
  refer(model, entry, 'to', TARGETS, 'connection-ends', ends);
  refer(model, entry, 'via', HOPS, 'connection-via', 'Name in `via` the systems, apps or components it passes, never a store or a resource.');
  strings(entry.fields['via']).forEach((hop, index) => {
    if (hop === from || hop === to)
      model.fault('connection-via-end', entry, Array.isArray(entry.fields['via']) ? `via[${index}]` : 'via', `${quote(hop)} is in \`via\` and is an end of the connection too. A connection does not pass its own end.`, 'Take the end out of `via`.');
  });
  const kind = model.kindOf(to);
  if (entry.fields['access'] !== undefined && kind !== undefined && kind !== 'stores' && kind !== 'resources')
    model.fault('connection-access', entry, 'access', `\`access\` says what a connection does to a store or a resource, and \`to\` is ${NOUN[kind]}.`, 'Take `access` out, or end the connection at a store or a resource.');
  refer(model, entry, 'data', ['data'], 'connection-data', 'List existing Data, or leave `data` out.');
}

/** `connection-dup`: two connections alike in every field but their words are told, each at its file. */
function twins(model: Model): void {
  const set = (value: unknown) => [...strings(value)].sort();
  const keyOf = (fields: Record<string, unknown>) => JSON.stringify([fields['from'], fields['to'], fields['name'], fields['access'], strings(fields['via']), set(fields['technology']), fields.data === undefined ? null : set(fields.data)]);
  const groups = new Map<string, Entry[]>();
  for (const entry of model.sound('connections')) groups.set(keyOf(entry.fields), [...(groups.get(keyOf(entry.fields)) ?? []), entry]);
  for (const same of groups.values()) {
    if (same.length < 2) continue;
    for (const entry of same) {
      const other = same.find((each) => each !== entry) as Entry;
      model.fault('connection-dup', entry, undefined, `${quote(entry.id)} is the same as ${quote(other.id)}: the same ends, route, name, access, technology and Data.`, 'Remove one, or tell them apart by route, name, access, technology or Data.', other);
    }
  }
}

/**
 * `state-ref`: a state map names Data with states, their groups and their tags; an exact one names
 * one tag of each and never `unset`. `said` is how a message names the map: its path, or the step it is of.
 */
function stateRef(model: Model, entry: Entry, path: string, map: unknown, exact: boolean, said = `\`${path}\``): void {
  if (!isMap(map)) return;
  for (const [data, groups] of Object.entries(map)) {
    const where = `${path}.${data}`;
    const states = model.kindOf(data) === 'data' ? model.fields(data)['states'] : undefined;
    if (model.twice(data) || model.faulty(data)) continue;
    if (!isMap(states)) {
      const why = model.kindOf(data) === undefined ? model.missing(data) : model.kindOf(data) !== 'data' ? `it is ${NOUN[model.kindOf(data) as string]}` : 'that Data has no `states`';
      model.fault('state-ref', entry, where, `${capital(said)} names ${quote(data)}, but ${why}.`, 'Name a Data with `states` by its full id, one of its groups, and tags of that group.');
      continue;
    }
    if (!isMap(groups)) continue;
    for (const [group, tags] of Object.entries(groups)) {
      const known = states[group];
      if (!Array.isArray(known)) {
        model.fault('state-ref', entry, `${where}.${group}`, `${capital(said)}: ${quote(data)} has no group ${quote(group)}. Its groups are ${list(Object.keys(states))}.`, 'Use a group of that Data.');
        continue;
      }
      if (exact && (Array.isArray(tags) || tags === 'unset')) {
        model.fault('state-ref', entry, `${where}.${group}`, `${capital(said)} sets a state, so it names one tag of ${quote(group)}, never a list or \`unset\`.`, 'Name the one tag that the outcome sets.');
        continue;
      }
      for (const tag of list_(tags)) {
        if (tag === 'unset' || known.includes(tag)) continue;
        model.fault('state-ref', entry, `${where}.${group}`, `${capital(said)}: ${quote(String(tag))} is no tag of ${quote(group)} of ${quote(data)}. Its tags are ${list(known.map(String))}.`, 'Use a tag of that group.');
      }
    }
  }
}

/** `state-ref` of a `when` or a `require`: its one state map, or each map of a list, any of which may hold, held to the model by itself at its place there. */
function stateRefs(model: Model, entry: Entry, path: string, value: unknown, said?: string): void {
  if (Array.isArray(value)) value.forEach((map, index) => stateRef(model, entry, `${path}[${index}]`, map, false, said));
  else stateRef(model, entry, path, value, false, said);
}

function actsOf(model: Model, flow: Record<string, unknown>) {
  return operations(flow, (id) => model.kindOf(id) === 'connections' && !model.faulty(id) ? model.fields(id) : undefined);
}

function checkPayload(model: Model, entry: Entry, path: string, data: string[], connection: string, fields: Record<string, unknown> | undefined, rule: string): void {
  data.forEach((id, i) => {
    if (model.twice(id)) return;
    if (model.kindOf(id) !== 'data') model.fault(rule, entry, `${path}[${i}]`, `${quote(id)} does not name Data.`, 'List existing Data ids.');
    else if (fields?.data !== undefined && !strings(fields.data).includes(id))
      model.fault(rule, entry, `${path}[${i}]`, `${quote(connection)} does not accept ${quote(id)}.`, 'Use only Data accepted on this connection.');
  });
}

/** The store a connection's end is in: the store itself, or the store of a resource. */
function storeOf(model: Model, id: unknown): unknown {
  return model.kindOf(id) === 'resources' ? model.fields(id)['in'] : id;
}

/** Requests that start every journey using them. A called or unreadable scenario
 * cannot establish that the request is exclusively an outside entry point. */
function openingRequests(entries: readonly Entry[]) {
  const opening = new Set<string>();
  const other = new Set<string>();
  const scenarios = entries.filter(e => e.folder === 'scenarios');
  if (scenarios.some(e => !e.sound)) return opening;
  const uses = scenarios.map(e => ({ e, steps: fileSteps(e.fields.steps) }));
  const called = new Set(uses.flatMap(({steps}) => steps.map(({step}) => step.scenario)));
  for (const { e, steps } of uses) for (const {step, index} of steps) {
    if (typeof step.flow !== 'string') continue;
    const first = !e.fields.hidden && !called.has(e.id) && !index && !step.when;
    (first ? opening : other).add(step.flow);
  }
  for (const id of other) opening.delete(id);
  return opening;
}

const personReply = 'Omit the reply and describe the visible result in the ending, or model a client app that receives the reply.';

function flow(model: Model, entry: Entry, opening: boolean): void {
  const f = entry.fields;
  // The one who acts: an app or a component of ours, or someone outside, a person or a system marked `external: true`.
  const atFix = 'Name in `at` the app or the component of ours that acts, or the person or the outside system that acts in a flow of their own.';
  refer(model, entry, 'at', ['apps', 'components', 'people', 'systems'], 'flow-at', atFix);
  if (model.kindOf(f['at']) === 'systems' && !model.twice(f['at']) && !model.faulty(f['at']) && !outsider(model, f['at']))
    model.fault('flow-at', entry, 'at', `\`at\` names ${quote(String(f['at']))}, a system of ours: a flow of ours acts at the app or the component that does it, and only a system marked \`external: true\` acts as a whole.`, atFix);
  const outside = !model.twice(f['at']) && !model.faulty(f['at']) && outsider(model, f['at']);
  const acts = actsOf(model, f);
  for (const act of acts) {
    checkPayload(model, entry, `${act.verb}.${act.connection}`, act.data, act.connection, act.fields, 'flow-data');
  }
  const outsideFix = 'Give the flow one `send` on a connection from them, to an app or a component of ours or to another outside system.';
  const verbFix = outside ? outsideFix : 'Use one `send` from the caller, one `reply` from the receiver, or store operations in a single store with the access they need.';
  const stores = new Set(acts.filter((act) => act.fields !== undefined).map((act) => storeOf(model, act.fields?.['to'])));
  // Someone outside acts in a flow by a `send` alone: what they keep and what they decide inside is not seen.
  const kept = acts.find((act) => act.verb !== 'send');
  if (outside && (acts.length === 0 || kept !== undefined))
    model.fault(
      'flow-verb',
      entry,
      kept?.verb ?? 'at',
      `The flow is at ${quote(String(f['at']))}, someone outside, and ${kept === undefined ? 'has no verb' : `holds \`${kept.verb}\``}. Someone outside acts in a flow only by a \`send\`.`,
      outsideFix,
    );
  else if (acts.length > 1 && f.reply !== undefined) model.fault('flow-verb', entry, 'reply', 'A reply must name exactly one connection and be the only operation.', 'Keep one reply on the request connection.');
  else if (acts.length > 1 && acts.some((act) => act.verb === 'send')) model.fault('flow-verb', entry, 'send', 'A send must name exactly one connection and be the only operation.', verbFix);
  else if (acts.length > 1 && stores.size > 1) model.fault('flow-verb', entry, undefined, `The store verbs of the flow end in more than one store: ${list([...stores].map(String))}. Store verbs commit together in one store.`, verbFix);
  else {
    for (const act of acts) {
      if (model.twice(act.connection) || model.faulty(act.connection)) continue;
      const c = act.fields;
      // Where someone outside sends to a record with a fault of its own, that fault is told, and the send is not held against it.
      const unsure = outside && c !== undefined && (model.twice(c['to']) || model.faulty(c['to']));
      const targets = c !== undefined && model.kindOf(c['to']) === 'components' ? appsOf(model, c['to']) : undefined;
      if (act.verb === 'reply' && c !== undefined) {
        const sender = model.kindOf(c.from);
        const canSend = sender === 'apps' || sender === 'components' || (sender === 'systems' && outsider(model, c.from));
        if (sender === 'people')
          model.fault('flow-verb', entry, `reply.${act.connection}`, `A reply on ${quote(act.connection)} cannot go to the person ${quote(String(c.from))}.`, personReply, undefined, true);
        else if (!canSend || !['apps', 'components'].includes(model.kindOf(c.to) ?? '') || !endAt(model, c.to, f.at) || (targets && targets.length !== 1))
          model.fault('flow-verb', entry, `reply.${act.connection}`, `Only the receiving app can reply on ${quote(act.connection)} to an app, component or external system.`, 'Use the connection on which the request arrived.', undefined, true);
        continue;
      }
      const required = act.verb === 'read' ? 'read' : 'write';
      const access = c && ![required, 'read-write'].includes(String(c.access))
        ? `\`${act.verb}\` needs \`access\` ${quote(required)} or \`read-write\`, and the connection says ${c.access === undefined ? 'none' : quote(String(c.access))}`
        : undefined;
      const why =
        c === undefined
          ? model.kindOf(act.connection) === undefined
            ? model.missing(act.connection)
            : `it is ${NOUN[model.kindOf(act.connection) as string]}`
          : !endAt(model, c['from'], f['at'])
            ? `it starts at ${quote(String(c['from']))}, not at ${quote(String(f['at']))}${outside ? '' : ' or in its app'}`
            : act.verb === 'send'
              ? unsure
                ? undefined
                : !['apps', 'components', 'systems'].includes(model.kindOf(c['to']) ?? '')
                  ? `a \`send\` calls an app, a component or a system, and it ends at ${quote(String(c['to']))}`
                  : targets !== undefined && targets.length !== 1
                    ? `it ends at ${quote(String(c['to']))}, a component in more than one app`
                    : outside && model.kindOf(c['to']) === 'systems' && !outsider(model, c['to'])
                      ? `it ends at ${quote(String(c['to']))}, a system of ours: someone outside sends to the app or the component of ours that takes the call, or to another outside system`
                      : undefined
              : !['stores', 'resources'].includes(model.kindOf(c['to']) ?? '')
                ? `\`${act.verb}\` acts on a store or a resource, and it ends at ${quote(String(c['to']))}`
                : access;
      if (why !== undefined) {
        model.fault('flow-verb', entry, `${act.verb}.${act.connection}`, `\`${act.verb}\` names ${quote(act.connection)}, but ${why}.`, why === access
          ? `Use a connection with ${required} access. Correct \`access\` on ${quote(act.connection)} only if the real permission allows ${act.verb}.`
          : verbFix, undefined, true);
        break;
      }
    }
  }
  const outcomes = isMap(f['outcomes']) ? f['outcomes'] : {};
  const captions = new Map<string, string>();
  for (const [id, outcome] of Object.entries(outcomes)) {
    if (id === EXHAUSTED) model.fault('flow-outcomes', entry, `outcomes.${id}`, 'A result cannot be called `exhausted`: the word is the way out of a step whose tries are used up.', 'Give the result a name of its own.');
    if (!isMap(outcome)) continue;
    if (outcome.reply !== undefined) {
      const send = acts[0];
      const path = `outcomes.${id}.reply`;
      if (model.kindOf(f.at) === 'people' || model.kindOf(send?.fields?.from) === 'people')
        model.fault('flow-outcomes', entry, path, 'A request from a person cannot receive a reply.', personReply);
      else if (send?.verb !== 'send' || !goesOn(id))
        model.fault('flow-outcomes', entry, path, 'Only a successful send from an app, a component or an external system can request a reply.', 'Use reply on an ok or ok-* outcome of that send.');
      else if (Array.isArray(outcome.reply)) checkPayload(model, entry, path, strings(outcome.reply), send.connection, send.fields, 'flow-outcomes');
    }
    const caption = plain(outcome['name']);
    const first = captions.get(caption);
    if (first !== undefined) model.fault('outcome-name', entry, `outcomes.${id}.name`, `The outcomes ${quote(first)} and ${quote(id)} have one caption.`, 'Give each outcome its own caption.');
    else captions.set(caption, id);
    stateRefs(model, entry, `outcomes.${id}.when`, outcome['when']);
    stateRef(model, entry, `outcomes.${id}.set`, outcome['set'], true);
  }
  // `flow-always-acts`: someone outside may always not act, and a flow of theirs says what follows then.
  if (outside && outcomesOf(f).every(goesOn) && !(opening && acts.length === 1 && acts[0]?.verb === 'send'))
    model.fault(
      'flow-always-acts',
      entry,
      isMap(f['outcomes']) ? 'outcomes' : 'at',
      `Every result of the flow goes on, as if ${quote(String(f['at']))} always acted. Someone outside may always not act: not come back, not answer, or give up.`,
      'Add the result where they do not act, as `never`, and route it in each scenario that names the flow.',
    );
}

/** The outcomes of a flow: its own, or one `ok` when it lists none. */
function outcomesOf(flow: Record<string, unknown>): string[] {
  return isMap(flow['outcomes']) ? Object.keys(flow['outcomes']) : ['ok'];
}

/** The id of a step: its own, or its flow's, or the scenario's it enters. */
const stepId = (step: Record<string, unknown>): unknown => step['id'] ?? step['flow'] ?? step['scenario'];
/** The scenario a step enters: the one it names in place of a flow. */
const entersOf = (step: Record<string, unknown>): unknown => (step['flow'] === undefined ? step['scenario'] : undefined);

/**
 * The scenarios a journey passes from a scenario that a step enters back to the scenario `home`,
 * the shortest way, `home` last: none where it does not come back. Each scenario is looked into once.
 */
function circle(model: Model, entered: string, home: string): string[] | undefined {
  const came = new Map<string, string | undefined>([[entered, undefined]]);
  for (const queue = [entered]; queue.length > 0; ) {
    const at = queue.shift() as string;
    if (at === home) {
      const way: string[] = [];
      for (let each: string | undefined = at; each !== undefined; each = came.get(each)) way.unshift(each);
      return way;
    }
    if (model.kindOf(at) !== 'scenarios' || model.twice(at)) continue;
    for (const { step } of fileSteps(model.fields(at)['steps'])) {
      const next = entersOf(step);
      if (typeof next !== 'string' || came.has(next)) continue;
      came.set(next, at);
      queue.push(next);
    }
  }
  return undefined;
}

/** The scenarios each scenario's steps enter, but itself; and the scenarios walked: each that is not hidden, and each it enters, straight or through others. */
function walkedOf(model: Model): { enters: Map<string, string[]>; walked: Set<string> } {
  const scenarios = model.entries.filter((entry) => entry.folder === 'scenarios');
  const enters = new Map<string, string[]>();
  for (const entry of scenarios) enters.set(entry.id, [...(enters.get(entry.id) ?? []), ...fileSteps(entry.fields['steps']).flatMap(({ step }) => (typeof step['scenario'] === 'string' && step['scenario'] !== entry.id ? [step['scenario']] : []))]);
  // Each is looked into once.
  const walked = new Set(scenarios.filter((entry) => entry.fields['hidden'] !== true).map((entry) => entry.id));
  for (const id of walked) for (const entered of enters.get(id) ?? []) walked.add(entered);
  return { enters, walked };
}

/** `hidden-unused`: a hidden scenario that no scenario that is not hidden enters, straight or through others, is never walked. */
function unusedHidden(model: Model): void {
  const { enters, walked } = walkedOf(model);
  for (const entry of model.sound('scenarios')) {
    if (entry.fields['hidden'] !== true || walked.has(entry.id)) continue;
    // Each scenario that enters it is hidden, and walked by nothing.
    const by = [...enters].flatMap(([id, entered]) => (entered.includes(entry.id) ? [id] : [])).sort();
    const message = by.length === 0 ? `No scenario enters ${quote(entry.id)}, and it is hidden: nothing walks it.` : `${quote(entry.id)} is entered only from ${list(by)}, which nothing walks, and it is hidden: nothing walks it.`;
    model.fault('hidden-unused', entry, 'hidden', message, 'Enter it from a scenario, or remove it.');
  }
}

/**
 * Whether `step-form` faults a step: it names a flow and a scenario, or neither; or it enters a
 * scenario with `in` beside it, or names in `scenario` a record that is no scenario.
 */
function misformed(model: Model, step: Record<string, unknown>): boolean {
  if ((step['flow'] === undefined) === (step['scenario'] === undefined)) return true;
  if (step['flow'] !== undefined) return false;
  const entered = step['scenario'];
  return step['in'] !== undefined || (!model.twice(entered) && !model.faulty(entered) && model.kindOf(entered) !== 'scenarios');
}

/**
 * A step that enters a scenario: `step-form` of what stands beside it, the scenario it names, and
 * its routes, each from an ending of that scenario to an ending, `next` or `review`.
 */
function enterStep(model: Model, entry: Entry, step: Record<string, unknown>, at: string, theStep: string, ends: Record<string, unknown>): void {
  const entered = step['scenario'] as string;
  const form = 'Name one flow, or one scenario.';
  if (step['in'] !== undefined) model.fault('step-form', entry, `${at}.in`, `${capital(theStep)} enters a scenario, and names an app in \`in\`: the steps of that scenario say where their flows run.`, 'Take `in` out.');
  if (model.twice(entered) || model.faulty(entered)) return;
  if (model.kindOf(entered) !== 'scenarios') {
    model.fault('step-form', entry, `${at}.scenario`, `${capital(theStep)} enters ${quote(entered)}, but ${model.kindOf(entered) === undefined ? model.missing(entered) : `it is ${NOUN[model.kindOf(entered) as string]}`}.`, form);
    return;
  }
  stateRefs(model, entry, `${at}.when`, step['when'], `\`when\` of ${theStep}`);
  const endings = Object.keys(isMap(model.fields(entered)['ends']) ? (model.fields(entered)['ends'] as object) : {});
  const its = endings.length === 0 ? 'It declares none' : `Its endings are ${list(endings)}`;
  const outcomeFix = 'Name its endings. A step inside may be tried again.';
  const targetFix = 'Lead each ending to an ending, `next` or `review`.';
  for (const [ending, target] of Object.entries(isMap(step['on']) ? step['on'] : {})) {
    if (ending === EXHAUSTED) model.fault('route-outcome', entry, `${at}.on.${ending}`, `At ${theStep}, \`exhausted\` is no ending of ${quote(entered)}: a step that enters a scenario is not tried again.`, outcomeFix);
    else if (!endings.includes(ending)) model.fault('route-outcome', entry, `${at}.on.${ending}`, `At ${theStep}, ${quote(ending)} is no ending of ${quote(entered)}. ${its}.`, outcomeFix);
    else if (target === 'retry') model.fault('route-target', entry, `${at}.on.${ending}`, `At ${theStep}, ${quote(ending)} is routed to \`retry\`: a step that enters a scenario is not tried again.`, targetFix);
    else if (!(target === 'next' || target === 'review' || (typeof target === 'string' && Object.hasOwn(ends, target))))
      model.fault('route-target', entry, `${at}.on.${ending}`, `At ${theStep}, ${quote(String(target))} is no ending of the scenario, nor \`next\` or \`review\`.`, targetFix);
  }
}

function scenario(model: Model, entry: Entry): void {
  const s = entry.fields;
  // A hidden scenario is entered from others, and has no start of its own.
  if (s['hidden'] === true) {
    for (const key of ['feature', 'trigger', 'init'])
      if (s[key] !== undefined) model.fault('hidden-form', entry, key, `The scenario is hidden and holds \`${key}\`: it is entered from other scenarios, and has no start of its own.`, 'Leave it out: it is entered, not started.');
  } else refer(model, entry, 'feature', ['features'], 'scenario-feature', 'Name the feature the journey is for; write the feature first if it is not there.');
  const items = list_(s['steps']);
  items.forEach((item, at) => {
    if (!isStage(item)) return;
    if (s['hidden'] === true)
      model.fault('stage-form', entry, `steps[${at}].stage`, 'A hidden scenario has no stage headings of its own.', 'Put the heading before the call in the scenario that starts the journey.');
    else if (at + 1 === items.length || isStage(items[at + 1]))
      model.fault('stage-form', entry, `steps[${at}].stage`, 'This stage has no steps.', 'Follow the heading with a flow or call, or remove it.');
  });
  const steps = fileSteps(items);
  const ends = isMap(s['ends']) ? s['ends'] : {};
  const ids = new Map<unknown, number>();
  steps.forEach(({ step, index, at: raw }) => {
    const at = `steps[${raw}]`;
    const id = stepId(step);
    // A step whose form `step-form` faults takes no part in `step-id`: what it names wrongly stands in for its id.
    if (!misformed(model, step)) {
      if (id !== undefined && ids.has(id)) model.fault('step-id', entry, at, `The steps ${ids.get(id) as number + 1} and ${index + 1} have one id, ${quote(String(id))}.`, 'Give the second step of one flow an `id` of its own.');
      else ids.set(id, index);
      if (typeof id === 'string' && Object.hasOwn(ends, id)) model.fault('step-id', entry, at, `${quote(id)} is the id of a step and of an ending.`, 'Give the step another `id`.');
    }
    const flowId = step['flow'];
    // A fault at a step names the step by its id, so that one that moves to another step of the same flow is another fault.
    const theStep = `the step ${quote(String(id))}`;
    // A step runs one flow, or enters one scenario.
    if (flowId !== undefined && step['scenario'] !== undefined) {
      model.fault('step-form', entry, `${at}.scenario`, `${capital(theStep)} names a flow and a scenario. A step runs one flow, or enters one scenario.`, 'Name one flow, or one scenario.');
      return;
    }
    if (flowId === undefined && step['scenario'] === undefined) {
      model.fault('step-form', entry, at, `${capital(id === undefined ? label(['steps', index]) : theStep)} names neither a flow nor a scenario.`, 'Name one flow, or one scenario.');
      return;
    }
    if (flowId === undefined) return enterStep(model, entry, step, at, theStep, ends);
    if (model.twice(flowId) || model.faulty(flowId)) return;
    if (model.kindOf(flowId) !== 'flows') {
      model.fault('scenario-steps', entry, at, `${capital(theStep)} names ${quote(String(flowId))}, but ${model.kindOf(flowId) === undefined ? model.missing(String(flowId)) : `it is ${NOUN[model.kindOf(flowId) as string]}`}.`, 'Name an existing flow.');
      return;
    }
    const f = model.fields(flowId);
    const hosts = appsOf(model, f['at']);
    const shared = hosts !== undefined && hosts.length > 1;
    const host = step['in'];
    if (hosts !== undefined && (shared ? !hosts.includes(String(host)) : host !== undefined))
      model.fault(
        'step-host',
        entry,
        host !== undefined ? `${at}.in` : at,
        shared
          ? `At ${theStep}, the flow ${quote(String(flowId))} acts at a component of ${list(hosts)}, and the step names ${host === undefined ? 'no app in `in`' : `${quote(String(host))}, which is none of them`}.`
          : outsider(model, f['at'])
            ? `At ${theStep}, the flow ${quote(String(flowId))} is a flow of someone outside, who acts in no app of ours, so the step names none in \`in\`.`
            : `At ${theStep}, the flow ${quote(String(flowId))} acts in one app, so the step names none in \`in\`.`,
        shared ? 'Name the app that runs the shared component in this journey, and only there.' : 'Remove `in` from this step.',
      );
    else if (typeof host === 'string' && actsOf(model, f).some((act) => act.fields !== undefined && !endAt(model, act.fields[act.verb === 'reply' ? 'to' : 'from'], f['at'], host)))
      model.fault('step-host', entry, `${at}.in`, `At ${theStep}, a connection of ${quote(String(flowId))} does not start in ${quote(host)}.`, 'Name the app whose connection the flow uses there.');
    stateRefs(model, entry, `${at}.when`, step['when'], `\`when\` of ${theStep}`);
    const outcomes = outcomesOf(f);
    const on = isMap(step['on']) ? step['on'] : {};
    // `exhausted` is the way out of a step whose result is tried again, once the tries are used up.
    const retries = Object.entries(on).some(([outcome, target]) => outcome !== EXHAUSTED && target === 'retry');
    for (const [outcome, target] of Object.entries(on)) {
      if (outcome === EXHAUSTED && !retries) model.fault('route-outcome', entry, `${at}.on.${outcome}`, `At ${theStep}, \`exhausted\` can never be taken: no result of the step is routed to \`retry\`.`, 'Take `exhausted` out, or route the result that is tried again to `retry`.');
      else if (outcome === EXHAUSTED && target === 'retry') model.fault('route-target', entry, `${at}.on.${outcome}`, `At ${theStep}, \`exhausted\` is routed to \`retry\`: once the tries are used up, the step is not tried again.`, 'Route it to an ending, `next` or `review`.');
      else if (outcome !== EXHAUSTED && !outcomes.includes(outcome)) model.fault('route-outcome', entry, `${at}.on.${outcome}`, `At ${theStep}, ${quote(outcome)} is no outcome of ${quote(String(flowId))}. Its outcomes are ${list(outcomes)}.`, 'Use an outcome id of that flow.');
      else if (!(target === 'next' || target === 'retry' || target === 'review' || (typeof target === 'string' && Object.hasOwn(ends, target))))
        model.fault('route-target', entry, `${at}.on.${outcome}`, `At ${theStep}, ${quote(String(target))} is no ending of the scenario, nor \`next\`, \`retry\` or \`review\`.`, 'Name a declared ending.');
    }
  });
  const routed = new Set(steps.flatMap(({ step }) => Object.values(isMap(step['on']) ? step['on'] : {})));
  for (const [id, ending] of Object.entries(ends)) {
    if (id === 'review' || id === 'next' || id === 'retry') model.fault('ending-form', entry, `ends.${id}`, `An ending cannot be called ${quote(id)}: the word is a route of its own.`, 'Give the ending a name of its own.');
    if (id === EXHAUSTED) model.fault('ending-form', entry, `ends.${id}`, 'An ending cannot be called `exhausted`: the word is the way out of a step whose tries are used up.', 'Give the ending a name of its own.');
    if (isMap(ending)) {
      strings(ending['unchanged']).forEach((data) => {
        if (model.twice(data) || model.faulty(data)) return;
        if (model.kindOf(data) !== 'data' || !isMap(model.fields(data)['states']))
          model.fault('ending-form', entry, `ends.${id}.unchanged`, `\`unchanged\` names ${quote(data)}, which is no Data with \`states\`.`, 'Name Data with states that must be as they were at the start.');
      });
      stateRefs(model, entry, `ends.${id}.require`, ending['require']);
    }
    if (!routed.has(id)) model.fault('ending-unused', entry, `ends.${id}`, `No route names the ending ${quote(id)}.`, 'Route an outcome to it, or remove it.');
  }
  // A hidden scenario has no start: `hidden-form` alone tells of an `init` it holds.
  if (s['hidden'] !== true) for (const [index, init] of (Array.isArray(s['init']) ? s['init'] : [s['init']]).entries()) stateRef(model, entry, Array.isArray(s['init']) ? `init[${index}]` : 'init', init, false);
  // `step-circle`: no scenario reaches itself through the scenarios its steps enter.
  steps.forEach(({ step, at }) => {
    const entered = entersOf(step);
    if (typeof entered !== 'string' || model.twice(entered) || model.kindOf(entered) !== 'scenarios') return;
    const way = circle(model, entered, entry.id);
    if (way !== undefined)
      model.fault(
        'step-circle',
        entry,
        `steps[${at}].scenario`,
        `The step ${quote(String(stepId(step)))} makes a circle: ${quote(entry.id)} enters ${way.map(quote).join(', which enters ')}. No scenario may reach itself.`,
        'Take one of the steps out.',
      );
  });
  // A trigger: who or what starts it, over which connection to the first step, and with what. Where the first step enters a scenario, the first flow reached inside, through a first step that enters one in turn.
  let first: Record<string, unknown> | undefined = steps[0]?.step;
  const through: string[] = [];
  for (let entered = first === undefined ? undefined : entersOf(first); typeof entered === 'string'; entered = first === undefined ? undefined : entersOf(first)) {
    if (entered === entry.id || through.includes(entered) || model.kindOf(entered) !== 'scenarios' || model.twice(entered) || model.faulty(entered)) {
      first = undefined;
      break;
    }
    through.push(entered);
    first = fileSteps(model.fields(entered)['steps'])[0]?.step;
  }
  // How a message names that step: the first step, or the first flow reached, with the scenario it is in.
  const firstSaid = through.length === 0 ? 'the first step' : `the first flow reached, ${quote(String(first === undefined ? '' : stepId(first)))} of ${quote(through.at(-1) as string)}`;
  const firstAt = first !== undefined ? model.fields(first['flow'])['at'] : undefined;
  // Where the first step names no flow, or one with a fault of its own, its part is not known: that is told of the step, and the trigger is not held against it.
  const firstKnown = first !== undefined && model.kindOf(first['flow']) === 'flows' && !model.twice(first['flow']) && !model.faulty(first['flow']);
  // Where someone outside acts in the first step, that step says who acts and what they send: the trigger is its sentence alone.
  const firstOutside = firstKnown && outsider(model, firstAt);
  // A hidden scenario has no start: `hidden-form` alone tells of a trigger it holds.
  const triggers = s['trigger'] === undefined || s['hidden'] === true ? [] : Array.isArray(s['trigger']) ? s['trigger'] : [s['trigger']];
  triggers.forEach((trigger, index) => {
    if (!isMap(trigger)) return;
    const at = Array.isArray(s['trigger']) ? `trigger[${index}]` : 'trigger';
    const { by, over, data } = trigger;
    const named = (['by', 'over', 'data'] as const).filter((key) => trigger[key] !== undefined);
    if (firstOutside && named.length > 0)
      return model.fault(
        'trigger-form',
        entry,
        `${at}.${named[0] as string}`,
        `${through.length === 0 ? `The first step, ${quote(String(stepId(first as Record<string, unknown>)))},` : `${capital(firstSaid)},`} is a flow of someone outside, ${quote(String(firstAt))}: it says who acts and what they send. The trigger is then its sentence alone, and this one names ${list(named)} too.`,
        'Take `by`, `over` and `data` out of the trigger, and keep its sentence.',
      );
    if (model.faulty(over) || model.faulty(by)) return;
    const c = over !== undefined && model.kindOf(over) === 'connections' ? model.fields(over) : undefined;
    const fix = 'Keep the sentence; name only what is known: who starts it, over a connection to the part of the first step, with the Data it accepts.';
    if (by !== undefined && !model.twice(by) && !['people', 'apps', 'systems'].includes(model.kindOf(by) ?? '')) model.fault('trigger-form', entry, `${at}.by`, `\`by\` names ${quote(String(by))}, which is no person, app or system.`, fix);
    else if (over !== undefined && !model.twice(over)) {
      const starts = c !== undefined && (by === undefined ? ['people', 'apps', 'systems'].includes(model.kindOf(c['from']) ?? '') : c['from'] === by);
      const reaches = c !== undefined && endAt(model, c['to'], firstAt, typeof first?.['in'] === 'string' ? first['in'] : undefined);
      if (c === undefined) model.fault('trigger-form', entry, `${at}.over`, `\`over\` names ${quote(String(over))}, which is no connection.`, fix);
      else if (!starts) model.fault('trigger-form', entry, `${at}.over`, `${quote(String(over))} does not start at ${by === undefined ? 'a person, an app or a system' : quote(String(by))}.`, fix);
      else if (!reaches && firstKnown) model.fault('trigger-form', entry, `${at}.over`, `${quote(String(over))} ends away from the part of ${firstSaid}.`, fix);
    }
    strings(data).forEach((each) => {
      if (model.twice(each)) return;
      if (model.kindOf(each) !== 'data') model.fault('trigger-form', entry, `${at}.data`, `\`data\` names ${quote(each)}, which is no Data.`, fix);
      else if (c !== undefined && c['data'] !== undefined && !strings(c['data']).includes(each)) model.fault('trigger-form', entry, `${at}.data`, `${quote(String(over))} does not accept ${quote(each)}.`, fix);
    });
  });
}

/** `flow-unused`: a flow that no scenario names is never walked. */
function unusedFlows(model: Model): void {
  if (model.entries.some(entry => entry.folder === 'scenarios' && !entry.read)) return;
  const named = new Set(model.entries.filter((entry) => entry.folder === 'scenarios').flatMap((entry) => fileSteps(entry.fields['steps']).map(({ step }) => step['flow'])));
  for (const entry of model.sound('flows'))
    if (!named.has(entry.id)) model.fault('flow-unused', entry, undefined, `No scenario names ${quote(entry.id)}, so it is never walked.`, 'Name it in a scenario, or remove it: no rule with `must` judges it.');
}

/** What a selector of a rule of shape may name, and a pick of a rule of ways: the things, and for a selector's `id` the connections too. */
const THINGS = ['people', 'systems', 'apps', 'components', 'stores', 'resources'];
const DEBT_KINDS: Record<string, string[]> = { shape: [...THINGS, 'connections'], way: ['connections'], place: ['flows', 'connections'], state: ['flows'], end: ['scenarios'] };
/** The kind of place a record is to a rule of place: a connection is passed, a store or a resource keeps, the rest reach. */
const placeKind = (folder: string | undefined): string => (folder === 'connections' ? 'pass' : folder === 'stores' || folder === 'resources' ? 'store' : 'reach');
/** Whether an id begins with the word of a place: an app, a system, a group, a component, a store, a resource or a connection. */
const isPlace = (id: string): boolean => /^(app|system|component|group|store|resource|connection)-/.test(id);
/** Whether an id may say where a fact changes: a place, or a person, who acts in a flow of their own. Nothing is sent to a person, so a rule of place cannot look there. */
const changesAt = (id: string): boolean => isPlace(id) || id.startsWith('person-');

/**
 * `rule-shape`, `rule-ref` and `state-ref` of a rule, against the model and between its keys: one
 * demand, the ids it names, and its state maps, as `spec/types/rule*.md` say. The form of each key
 * is held by the shape of its kind, `RULE_SHAPES` of `records.ts`, before this; the judging of the
 * rule is not done here.
 */
function rule(model: Model, entry: Entry): void {
  const r = entry.fields;
  const kind = String(r['kind']);
  const shape = (why: string) => model.fault('rule-shape', entry, undefined, `${why}`, 'Name it, set its kind, keep only its keys and one demand.');
  const called = RULE_WORDS[kind] as string;
  const refs: string[] = [];
  const named: [string, string][] = [];
  /** What the `data` and the `technology` of a selector name, each with its key. */
  const carried: ['data' | 'technology', string][] = [];
  const selectorRefs = (s: unknown): void => {
    if (!isMap(s)) return;
    for (const [key, value] of Object.entries(s)) {
      if (key === 'id' || key === 'within') for (const id of strings(value)) (refs.push(id), named.push([key, id]));
      else if (key === 'data' || key === 'technology') for (const id of strings(value).filter((each) => each !== 'any' && each !== 'none')) (refs.push(id), carried.push([key, id]));
      else if (isMap(value)) selectorRefs(value);
    }
  };
  const pickRefs = (p: unknown): void => {
    if (typeof p === 'string' || Array.isArray(p)) for (const id of strings(p)) (refs.push(id), named.push(['pick', id]));
    else selectorRefs(p);
  };
  if (kind === 'shape') {
    if ((r['never'] !== undefined) === (r['each'] !== undefined || r['must'] !== undefined) || (r['each'] === undefined) !== (r['must'] === undefined))
      return shape('A rule of shape holds `never`, or `each` with `must`: one form.');
    for (const s of [r['never'], r['each'], r['must']]) selectorRefs(s);
  } else if (kind === 'way') {
    if ((r['never'] === undefined) === (r['through'] === undefined)) return shape('A rule of ways holds one demand: `through`, or `never: true`.');
    if (r['from'] === undefined && r['to'] === undefined) return shape('A rule of ways names one end at least: `from` or `to`.');
    for (const p of [r['from'], r['to'], r['through']]) pickRefs(p);
  } else if (kind === 'place' || kind === 'state') {
    if ((r['never'] === undefined) === (r['must'] === undefined)) return shape('The rule holds one demand: `must`, or `never: true`.');
  }
  if (kind === 'place') {
    const places = strings(r['at'] !== undefined ? r['at'] : r['outside']);
    if ((r['at'] === undefined) === (r['outside'] === undefined)) return shape('A rule of place names its place in `at` or in `outside`, one of them.');
    refs.push(...places, ...strings(r['data']));
    if (places.some((place) => place.startsWith('person-'))) return shape('A rule of place names no person: nothing is sent to a person, so the rule would look at nothing there.');
    if (!places.every(isPlace)) return shape('A place is an app, a system, a group, a component, a store, a resource or a connection.');
    if (new Set(places.map((place) => placeKind(model.kindOf(place) ?? (prefix(place) === 'connection' ? 'connections' : prefix(place) === 'store' || prefix(place) === 'resource' ? 'stores' : 'apps')))).size > 1)
      return shape('The places of a rule are of one kind: parts, stores, or connections.');
    if (strings(r['data']).some((data) => !data.startsWith('data-'))) return shape('`data` names Data.');
  }
  if (kind === 'state') {
    const change = r['change'];
    const data = isMap(change) && Object.keys(change).length === 1 ? (Object.keys(change)[0] as string) : undefined;
    if (data === undefined) return shape('`change` names one fact: `{<data id>: <group>}`.');
    if (r['at'] !== undefined && r['outside'] !== undefined) return shape('A rule of state holds `at` or `outside`, not both.');
    if (![...strings(r['at']), ...strings(r['outside'])].every(changesAt)) return shape('A fact changes at a person, an app, a system, a group, a component, a store, a resource or a connection.');
    if (model.kindOf(data) === undefined && !model.twice(data)) return model.fault('rule-ref', entry, 'change', `\`change\` names ${quote(data)}, but ${model.missing(data)}.`, 'Mend the id, or remove it.');
    if (model.twice(data) || model.faulty(data)) return;
    const states = model.fields(data)['states'];
    const tags = isMap(states) ? states[String((change as Record<string, unknown>)[data])] : undefined;
    if (!Array.isArray(tags) || strings(r['to']).some((tag) => !tags.includes(tag))) return shape('`change` names a group that its Data has, and `to` tags of that group.');
    refs.push(...strings(r['at']), ...strings(r['outside']));
  }
  refs.push(...strings(r['debt']));
  const dead = refs.find((id) => model.kindOf(id) === undefined && !model.twice(id));
  if (dead !== undefined) return model.fault('rule-ref', entry, undefined, `The rule names ${quote(dead)}, but ${model.missing(dead)}.`, 'Mend the id, or remove it.');
  const debtKinds = DEBT_KINDS[kind] as string[];
  const wrongDebt = strings(r['debt']).find((id) => !model.twice(id) && !debtKinds.includes(model.kindOf(id) ?? ''));
  if (wrongDebt !== undefined) return model.fault('rule-shape', entry, 'debt', `\`debt\` names ${quote(wrongDebt)}, which cannot break ${called}: \`debt\` names ${kinds(debtKinds)}.`, `Replace ${quote(wrongDebt)} with the ID of ${kinds(debtKinds)}, or remove that exception.`);
  // No journey ends in a hidden scenario: the journeys that enter it end in theirs.
  const hiddenDebt = kind === 'end' ? strings(r['debt']).find((id) => !model.twice(id) && model.kindOf(id) === 'scenarios' && model.fields(id)['hidden'] === true) : undefined;
  if (hiddenDebt !== undefined) return model.fault('rule-shape', entry, undefined, `\`debt\` names ${quote(hiddenDebt)}, a hidden scenario: no journey ends in it, so it can break no rule of end.`, 'Name the scenario whose journey ends there.');
  // Groups scope a selector or expand a bare pick. Only a shape selector can pick a connection by id.
  const wrongName = named.find(([key, id]) => {
    const folder = model.kindOf(id);
    if (model.twice(id) || THINGS.includes(folder ?? '')) return false;
    if (key === 'within' || key === 'pick') return folder !== 'groups';
    return kind !== 'shape' || folder !== 'connections';
  });
  if (wrongName !== undefined) return shape(`${quote(wrongName[1])} is ${NOUN[model.kindOf(wrongName[1]) as string]}: ${called} looks at no such record.`);
  // A selector's `data` names Data and its `technology` a technology: no record lists anything else there, so another id is in no listing it could match.
  const wrongCarried = carried.find(([key, id]) => !model.twice(id) && model.kindOf(id) !== (key === 'data' ? 'data' : 'technologies'));
  if (wrongCarried !== undefined) {
    const [key, id] = wrongCarried;
    const wanted = key === 'data' ? 'Data' : 'a technology';
    return model.fault('rule-shape', entry, undefined, `\`${key}\` names ${quote(id)}, which is ${NOUN[model.kindOf(id) as string]}: it names ${wanted}.`, `Name ${wanted} there, or take \`${key}\` out.`);
  }
  if (kind === 'place' || kind === 'state' || kind === 'end') {
    list_(r['must']).forEach((demand, index) => stateRef(model, entry, Array.isArray(r['must']) ? `must[${index}]` : 'must', demand, false));
    stateRef(model, entry, 'after', r['after'], false);
  }
}

function context(model: Model, entry: Entry): void {
  const { must, prefer } = entry.fields;
  if ((must === undefined) === (prefer === undefined))
    model.fault('context-line', entry, must !== undefined ? 'prefer' : undefined, must !== undefined ? 'The line has both `must` and `prefer`.' : 'The line has neither `must` nor `prefer`.', 'Keep the one that fits: it binds, or it decides.');
  refer(model, entry, 'about', CONTEXT_TARGETS, 'context-about', 'Name parts, groups, connections, technologies or Data.');
}

/** `context-twice` and `context-many`: one sentence once, and a dozen lines at most. */
function contextLines(model: Model): void {
  const lines = model.entries.filter((entry) => entry.folder === 'context');
  const said = new Map<string, Entry>();
  for (const entry of lines.filter((each) => each.sound)) {
    const sentence = plain(entry.fields['must'] ?? entry.fields['prefer']);
    const first = said.get(sentence);
    if (first !== undefined) model.fault('context-twice', entry, entry.fields['must'] !== undefined ? 'must' : 'prefer', `The line says what ${quote(first.id)} says.`, 'Keep one.', first);
    else if (sentence !== '') said.set(sentence, entry);
  }
  const last = [...lines].sort((a, b) => (a.id < b.id ? -1 : 1)).at(-1);
  if (lines.length > CONTEXT_MOST && last !== undefined)
    model.fault('context-many', last, undefined, `The model holds ${lines.length} context lines. Keep to ${CONTEXT_MOST}: a dozen sentences are read, a handbook is not.`, 'Turn a line into a rule where a rule can judge it; merge or drop the rest.');
}

/** Check the saved marks against the proposed edits even when the change is history. */
function baseCoverage(model: Model, entry: Entry, base: ChangeBase): void {
  const targets = baseTargets(entry.fields);
  const fault = (at: string, message: string, extra = false) =>
    model.fault('change-base', entry, at, message, extra ? `Remove the obsolete mark at ${quote(at)} and any empty parent maps.` : 'Keep a mark for each updated key and removed record. Check the edits against the originals before taking new marks from `seefore list changes --json`.', undefined, true);
  for (const { path, keys } of targets) {
    const saved = base[path];
    const at = `base.${path}`;
    if (!Object.hasOwn(base, path)) fault('base', `The marks for ${quote(path)} are missing.`);
    else if (keys === undefined) {
      if (typeof saved !== 'string') fault(at, `Removing ${quote(path)} needs one mark for the whole record.`);
    } else if (typeof saved === 'string') fault(at, `Updating ${quote(path)} needs one mark per key.`);
    else {
      for (const key of keys) if (!Object.hasOwn(saved, key)) fault(at, `The mark for ${quote(key)} of ${quote(path)} is missing.`);
      for (const key of Object.keys(saved)) if (!keys.includes(key)) fault(`${at}.${key}`, `This change does not update ${quote(key)} of ${quote(path)}.`, true);
    }
  }
  for (const path of Object.keys(base)) if (!targets.some((target) => target.path === path))
    fault(`base.${path}`, `This change neither updates nor removes ${quote(path)}.`, true);
}

function change(model: Model, entry: Entry): void {
  const c = entry.fields;
  const open = c['status'] === undefined;
  const base = c.base as ChangeBase | undefined;
  if (base) baseCoverage(model, entry, base);
  if (c['status'] === 'rejected' && c['why'] === undefined) model.fault('change-status', entry, 'status', "`status: rejected` needs `why`: the person's reason for the no, in one line.", 'Write `why` with the reason the person gave.');
  if (c['why'] !== undefined && c['status'] !== 'rejected') model.fault('change-status', entry, 'why', "`why` goes with `status: rejected` alone: it holds the person's reason for a no.", 'Take `why` out, or write `status: rejected`.');
  const named: [string, string, string][] = [
    ...Object.keys(isMap(c['add']) ? c['add'] : {}).map((path): [string, string, string] => ['add', path, `add.${path}`]),
    ...Object.keys(isMap(c['update']) ? c['update'] : {}).map((path): [string, string, string] => ['update', path, `update.${path}`]),
    ...strings(c['remove']).map((path, index): [string, string, string] => ['remove', path, `remove[${index}]`]),
  ];
  const seen = new Set<string>();
  for (const [verb, path, at] of named) {
    const record = pathOf(path);
    if (record === undefined) {
      model.fault('change-path', entry, at, `${quote(path)} is not the path of a record: a folder of the model, other than \`changes\` and \`reviews\`, and an id that fits it.`, 'Name the record by its folder and its id, as `apps/app-ledger`.', undefined, true);
      continue;
    }
    if (seen.has(record.id)) model.fault('change-twice', entry, at, `${quote(record.id)} is named twice in this change. A record is in a change once.`, 'Keep it in one place. A record replaced by another takes another id.', undefined, true);
    seen.add(record.id);
    if (!open) continue;
    const there = model.one(record.id);
    if (verb === 'add' && (there !== undefined || model.twice(record.id))) model.fault('change-add-exists', entry, at, `\`add\` holds ${quote(path)}, but ${quote(record.id)} is there already.`, 'Put the keys that change under `update`, or take another id.', undefined, true);
    if (verb !== 'add' && there === undefined && !model.twice(record.id)) model.fault('change-no-record', entry, at, `\`${verb}\` names ${quote(path)}, but ${model.missing(record.id)}.`, 'Mend the path, or put the record under `add`.', undefined, true);
    if (!there?.sound || there.folder !== record.folder) {
      // Keep the draft inspectable, including one that would repair a bad record.
      // No unique original means we cannot establish a no-op or trust a saved mark.
      if (verb !== 'add' && (there || model.twice(record.id)))
        model.fault('change-unmarked', entry, at, `Cannot verify the original ${quote(path)} for ${quote(entry.id)}.`,
          'Resolve duplicate IDs and repair the original record before checking its base mark.', undefined, true);
      continue;
    }
    const saved = base?.[path];
    const unmarked = (field: string, target: string) =>
      model.fault('change-unmarked', entry, field, `Cannot apply ${quote(entry.id)} without a base mark for ${quote(target)}.`, 'Check the original and copy the matching currentBase mark from `seefore list changes --json` into `base`.', undefined, true);
    if (verb === 'remove' && !base) unmarked(at, path);
    if (verb === 'remove' && typeof saved === 'string' && saved !== baseMark(there.fields))
      model.fault('change-behind', entry, at, `${quote(entry.id)} would remove ${quote(path)}, which changed since the proposal was written.`, 'Review the newer record before confirming its removal and refreshing the mark.', undefined, true);
    if (verb === 'update' && isMap(c['update'])) {
      const keys = (c['update'] as Record<string, unknown>)[path];
      for (const [key, value] of Object.entries(isMap(keys) ? keys : {})) {
        const now = baseValue(there.fields, key);
        if (value === null ? now === undefined : canonical(value) === canonical(now))
          model.fault('change-no-effect', entry, `${at}.${key}`, value === null ? `\`update\` takes ${quote(key)} out of ${quote(path)}, but the record has no ${quote(key)}.` : `${quote(key)} of ${quote(path)} under \`update\` is what the record says already.`, `Remove ${quote(`${at}.${key}`)}, its base mark if present and any empty parent maps.`);
        else if (!base) unmarked(`${at}.${key}`, `${path}.${key}`);
        else if (isMap(saved) && Object.hasOwn(saved, key) && saved[key] !== baseMark(now))
          model.fault('change-behind', entry, `${at}.${key}`, `${quote(entry.id)} would ${value === null ? 'clear' : 'replace'} ${quote(key)} on ${quote(path)}, which changed since the proposal was written.`, 'Reconcile the edit with the current value before refreshing its mark.', undefined, true);
      }
    }
  }
}

/** `change-same-key`: two open changes that update one key of one record to two values are each told. */
function sameKeys(model: Model): void {
  const open = model.sound('changes').filter((entry) => entry.fields['status'] === undefined);
  for (const entry of open) {
    const mine = isMap(entry.fields['update']) ? entry.fields['update'] : {};
    for (const [path, keys] of Object.entries(mine)) {
      for (const [key, value] of Object.entries(isMap(keys) ? keys : {})) {
        const others = open.filter((other) => {
          if (other === entry) return false;
          const theirs = isMap(other.fields['update']) ? (other.fields['update'] as Record<string, unknown>)[path] : undefined;
          return isMap(theirs) && Object.hasOwn(theirs, key) && canonical(theirs[key]) !== canonical(value);
        });
        if (others.length > 0)
          model.fault('change-same-key', entry, `update.${path}.${key}`, `${quote(key)} of ${quote(path)} is also written, otherwise, by ${list(others.map((other) => other.id))}. An update replaces a key whole, so the one applied second undoes the first.`, 'Apply one of them, then write this key anew in the other.', others[0]);
      }
    }
  }
}

/** The speaker on the last line records the action, including a direct answer to a question. */
const SPEAKER: Record<string, string> = { fixed: 'author', declined: 'author', closed: 'reviewer', reopened: 'reviewer', settled: 'person' };

function review(model: Model, entry: Entry): void {
  // A review whose id does not fit its folder names no change by it: its id is told, and the change it would read is not looked for.
  if (!idFits('reviews', entry.id)) return;
  const changeId = `change-${entry.id.slice('review-'.length)}`;
  const theChange = model.entries.find((each) => each.folder === 'changes' && each.id === changeId);
  if (theChange === undefined) {
    model.fault('review-no-change', entry, undefined, `This file reviews the change ${quote(changeId)}, and there is no \`changes/${changeId}.yaml\`.`, 'Name the file as its change is named, or take it out.');
    return;
  }
  const points = isMap(entry.fields['points']) ? entry.fields['points'] : {};
  for (const [id, point] of Object.entries(points)) {
    if (!isMap(point)) continue;
    const at = `points.${id}`;
    list_(point.about).forEach((address, index) => {
      if (typeof address === 'string' && !addressForm(address))
        model.fault('review-about', entry, `${at}.about[${index}]`, `${quote(address)} is not an address.`, 'Name a record path, a flow outcome, a scenario ending or step, or `need`.');
    });
    const question = point.severity === 'question';
    if ((question || point.severity === 'block') && point.recommendation === undefined)
      model.fault('review-status', entry, at, `The point ${quote(id)} has no ${quote('recommendation')}.`, question ? 'Ask the person what to decide.' : 'Say what has to be true for the point to close.');
    const status = String(point.status ?? 'open');
    const speaker = SPEAKER[status];
    if (question && status === 'closed') {
      model.fault('review-status', entry, `${at}.status`, 'Only the person can settle a question.', 'Leave it open or record the person’s decision as settled.');
      continue;
    }
    const comments = list_(point.comments).filter(isMap);
    const needed = status === 'reopened' || (status === 'settled' && !question) ? 2 : 1;
    if (speaker && comments.length < needed)
      model.fault('review-status', entry, `${at}.status`, `${quote(id)} needs ${needed === 2 ? 'two comments' : 'a comment'} for ${quote(status)}.`, `Keep earlier comments and add the ${speaker}’s words.`);
    else if (speaker && comments.at(-1)?.by !== speaker)
      model.fault('review-status', entry, `${at}.comments[${comments.length - 1}].by`, `The last comment on ${quote(id)} must be by ${quote(speaker)}.`, 'Record the decision of the person who set the status.');
  }
  // The review of a decided change is history: only its form and its statuses are held.
  if (!theChange.read || theChange.fields['status'] !== undefined) return;
  const ids = Object.keys(points);
  if (ids.length > POINTS_MOST) model.fault('review-many', entry, `points.${ids[POINTS_MOST] as string}`, `The review holds ${ids.length} points. Keep to ${POINTS_MOST}.`, 'Keep the points that must be answered, and join two that say one fault.');
  for (const [id, point] of Object.entries(points)) {
    if (!isMap(point) || point['status'] === 'settled') continue;
    if (list_(point['comments']).length > COMMENTS_MOST)
      model.fault('review-thread', entry, `points.${id}.comments`, `The point ${quote(id)} has ${list_(point['comments']).length} comments. After ${COMMENTS_MOST}, a point goes to the person.`, 'Ask the person to settle it, and write their word as its last comment.');
  }
  if (theChange.sound) {
    const mark = changeMark(theChange.fields);
    if (entry.fields['read'] !== mark)
      model.fault(
        'review-behind',
        entry,
        'read',
        `\`read\` is ${quote(String(entry.fields['read']))}, and the change is ${quote(mark)} now: it moved after this reading.`,
        `Read the amended proposal, check its fixes and decisions, then update \`read\` to ${quote(mark)}. Leave the mark alone while correcting the change.`,
      );
  }
}

/**
 * `record-unused` and `part-alone`, said as information: a technology or a Data that no other
 * record names; an app, a store or a component that no connection names, nor a component of
 * that app or a resource of that store.
 */
function unused(model: Model): void {
  const named = recordsNaming(model.entries.filter((entry) => ofModel(entry.folder)));
  for (const entry of model.entries.filter((each) => each.folder === 'technologies' || each.folder === 'data')) {
    if (named.has(entry.id)) continue;
    model.fault('record-unused', entry, undefined, `No other record names ${quote(entry.id)}.`, 'Name it where it is used, or remove it.');
  }
  const parents = new Set(model.entries.filter((entry) => ['apps', 'components', 'stores'].includes(entry.folder)).flatMap((entry) => strings(entry.fields['in'])));
  for (const group of model.sound('groups'))
    if (!parents.has(group.id)) model.fault('record-unused', group, undefined, `No member names ${quote(group.id)} in \`in\`.`, 'Put a member in the group, or remove it.');
  const reached = new Set<string>();
  for (const entry of model.entries.filter((each) => each.folder === 'connections')) for (const id of [entry.fields['from'], entry.fields['to'], ...strings(entry.fields['via'])]) if (typeof id === 'string') reached.add(id);
  // Each known placement counts for connectivity, even if another placement prevents a walk.
  const within = (entry: Entry, folder: string): boolean =>
    model.entries.some((inner) => {
      if (inner.folder !== folder || !reached.has(inner.id)) return false;
      if (folder === 'resources') return inner.fields['in'] === entry.id;
      return strings(inner.fields['in']).some((parent) => {
        if (parent === entry.id) return true;
        const group = model.one(parent);
        return group?.folder === 'groups' && group.fields['in'] === entry.id;
      });
    });
  for (const entry of model.entries.filter((each) => ['apps', 'stores', 'components'].includes(each.folder))) {
    if (reached.has(entry.id) || (entry.folder === 'apps' && within(entry, 'components')) || (entry.folder === 'stores' && within(entry, 'resources'))) continue;
    model.fault('part-alone', entry, undefined, `No connection names ${quote(entry.id)}${entry.folder === 'apps' ? ', nor a component of it' : entry.folder === 'stores' ? ', nor a resource of it' : ''}.`, 'Draw the connection it has, or remove it.');
  }
}

/**
 * Every fact a value names, as `data.group`: under a Data's id, the keys of a state map, or the
 * group or groups of a rule's `change`. A group the Data has not is no fact: `state-ref` tells it.
 */
function factsIn(model: Model, value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) for (const item of value) factsIn(model, item, into);
  else if (isMap(value))
    for (const [key, inner] of Object.entries(value)) {
      if (model.kindOf(key) !== 'data') factsIn(model, inner, into);
      else {
        const states = model.fields(key)['states'];
        for (const group of isMap(inner) ? Object.keys(inner) : strings(inner)) if (isMap(states) && Object.hasOwn(states, group)) into.add(`${key}.${group}`);
      }
    }
}

/**
 * How much of the model is held to something, `spec/04-held.md`, and what is not, said as
 * information: `ending-asks-nothing`, `flow-does-nothing` and `connection-accepts-any`. Each count
 * falls short by the lines told of it, so a person finds what a count names. A fact is no record,
 * and has no line: the count names the facts that nothing asks. What names, routes, uses and asks
 * is read from every file; what is told and counted is of the records whose form is sound. What
 * another rule tells to go takes no part: a hidden scenario that nothing enters, an ending that
 * no route names and a flow that no scenario names are in no journey.
 */
function heldTo(model: Model): Held {
  const held: Held = { endings: { held: 0, of: 0 }, flows: { held: 0, of: 0 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } };
  // The flows the steps name, and those of which a step routes a result elsewhere than on to the next step; the connections in use; and the facts that something asks.
  const named = new Set<unknown>();
  const routed = new Set<unknown>();
  const used = new Set<string>();
  const asked = new Set<string>();
  const { walked } = walkedOf(model);
  for (const entry of model.entries.filter((each) => each.folder === 'scenarios')) {
    // A hidden scenario that nothing enters is told so, `hidden-unused`: nothing walks it.
    if (!walked.has(entry.id)) continue;
    const s = entry.fields;
    const steps = fileSteps(s['steps']).map(({ step }) => step);
    for (const step of steps) {
      named.add(step['flow']);
      if (Object.values(isMap(step['on']) ? step['on'] : {}).some((target) => target !== 'next')) routed.add(step['flow']);
      factsIn(model, step['when'], asked);
    }
    if (s['hidden'] !== true) for (const trigger of list_(s['trigger'])) if (isMap(trigger) && typeof trigger['over'] === 'string') used.add(trigger['over']);
    const ends = isMap(s['ends']) ? s['ends'] : {};
    const reached = new Set(steps.flatMap((step) => Object.values(isMap(step['on']) ? step['on'] : {})));
    for (const [id, ending] of Object.entries(ends)) {
      // An ending that no route names is told so, `ending-unused`: no journey ends there, so what it requires asks nothing.
      if (!isMap(ending) || !reached.has(id)) continue;
      factsIn(model, ending['require'], asked);
      // `unchanged` asks every fact of the Data it names.
      for (const data of strings(ending['unchanged'])) for (const group of Object.keys(isMap(model.fields(data)['states']) ? (model.fields(data)['states'] as object) : {})) asked.add(`${data}.${group}`);
      if (!entry.sound) continue;
      held.endings.of++;
      if (ending['require'] !== undefined || ending['unchanged'] !== undefined) held.endings.held++;
      else
        model.fault(
          'ending-asks-nothing',
          entry,
          `ends.${id}`,
          `The ending ${quote(id)} asks nothing: it has neither \`require\` nor \`unchanged\`, so any journey may end there.`,
          'Say in `require` what must hold there, or in `unchanged` what must be as it was at the start: `seefore guide refused-and-nothing-changed` shows both. Where its sentence says "either of two", `require` is a list of state maps, any of which may hold.',
        );
    }
  }
  for (const entry of model.entries.filter((each) => each.folder === 'rules')) {
    const { name: _name, description: _description, ...rest } = entry.fields;
    factsIn(model, rest, asked);
  }
  const set = new Set<string>();
  for (const entry of model.entries.filter((each) => each.folder === 'flows')) {
    // A flow that no scenario names is told so, `flow-unused`: it is never walked.
    if (!named.has(entry.id)) continue;
    const f = entry.fields;
    const acts = actsOf(model, f);
    for (const act of acts) used.add(act.connection);
    const outcomes = isMap(f['outcomes']) ? Object.values(f['outcomes']).filter(isMap) : [];
    for (const outcome of outcomes) factsIn(model, outcome['when'], asked);
    if (!entry.sound) continue;
    for (const outcome of outcomes) factsIn(model, outcome['set'], set);
    // A flow of someone outside with no verb is an error of its own.
    if (outsider(model, f['at'])) continue;
    held.flows.of++;
    const idle = acts.length === 0 && outcomes.every((outcome) => outcome['when'] === undefined && outcome['set'] === undefined) && outcomesOf(f).every(goesOn) && !routed.has(entry.id);
    if (!idle) held.flows.held++;
    else
      model.fault(
        'flow-does-nothing',
        entry,
        undefined,
        `The flow ${quote(entry.id)} does nothing: it has no verb, no result of it sets or tests a fact, and each step that names it goes on. No journey differs for it.`,
        'Give it its verb, or the fact it sets. Where it is an answer, take the step out: an answer is the outcome of the call, and `seefore guide telling-the-caller` shows what a caller learns.',
      );
  }
  for (const id of [...used].sort()) {
    const entry = model.one(id);
    if (entry === undefined || entry.folder !== 'connections' || !entry.sound) continue;
    held.connections.of++;
    if (entry.fields['data'] !== undefined) held.connections.held++;
    else
      model.fault(
        'connection-accepts-any',
        entry,
        undefined,
        `${quote(id)} is in use and lists no \`data\`: it accepts any Data.`,
        'List in `data` what it carries. A flow or a trigger that names another Data on it is then refused, and a rule has a list to go by.',
      );
  }
  held.facts.of = set.size;
  held.facts.not = [...set].filter((fact) => !asked.has(fact)).sort();
  held.facts.held = set.size - held.facts.not.length;
  return held;
}

/** The folders whose errors leave the scenarios walked and the rules judged: a rule, a context line, a change and a review are no part of the walk. */
const APART = new Set(['rules', 'context', 'changes', 'reviews']);

/** Shape and way rules need sound containment even though they never select a group record. */
const PICTURE = new Set([...THINGS, 'connections', 'groups']);

/** The folders whose records no walk reads: what names one of them does not need it. */
const UNREAD = new Set(['features', 'technologies', 'repositories']);

/** What `make` gives, or nothing where it throws: a walk of a model read by force may find a step it cannot take. */
function attempt<T>(make: () => T): T | undefined {
  try {
    return make();
  } catch {
    return undefined;
  }
}

/** What is thrown where a walk asks for a record that has an error. */
export class Barred extends Error {
  readonly id: string;
  constructor(id: string) {
    super(`A walk asked for ${quote(id)}, which has an error.`);
    this.id = id;
  }
}

/**
 * The records a walk may read: those with no error, and no other. Asked for one that has an
 * error, it throws, so that no walk goes through such a record, whatever a walk comes to ask:
 * a record that is missing would read as an empty one, and the walk would say nothing of it.
 */
export class Guarded extends Map<string, Readonly<Record<string, unknown>>> {
  private readonly barred: ReadonlySet<string>;
  constructor(records: Iterable<readonly [string, Readonly<Record<string, unknown>>]>, barred: ReadonlySet<string>) {
    super(records);
    this.barred = barred;
  }
  override get(id: string): Readonly<Record<string, unknown>> | undefined {
    if (this.barred.has(id)) throw new Barred(id);
    return super.get(id);
  }
  override has(id: string): boolean {
    if (this.barred.has(id)) throw new Barred(id);
    return super.has(id);
  }
}

/** The rules of the walk whose fault cuts a walk short, so that a rule that needs a journey is not judged where it found no break. */
const CUTS = new Set(['run-absent', 'run-no-call', 'run-open-call', 'run-no-outcome', 'run-no-exit', 'run-too-large']);

/** The scenarios a scenario's steps enter, straight or through others, by the fields of each as given; each once, and none past a circle. */
function enteredBy(records: ReadonlyMap<string, Readonly<Record<string, unknown>>>, id: string): Set<string> {
  const found = new Set<string>();
  const from = (scenario: string): void => {
    for (const { step } of fileSteps(records.get(scenario)?.['steps'])) {
      const entered = entersOf(step);
      if (typeof entered !== 'string' || found.has(entered)) continue;
      found.add(entered);
      from(entered);
    }
  };
  from(id);
  return found;
}

/**
 * The records a record needs, as `spec/05-reach.md` says: itself, those it names, and those the
 * records it names name in turn, as `references.ts` lists what a record names. `records` holds
 * each record as its file writes it, by id. A record in `atFault` is not read for what it names:
 * nothing is needed past a record that has an error. What no walk reads is left out: a feature,
 * a technology and a repository, and of a rule its `debt`, which is held against ids alone.
 */
export function neededBy(records: ReadonlyMap<string, { folder: string; fields: Readonly<Record<string, unknown>> }>, start: string, atFault: ReadonlySet<string> = new Set()): Set<string> {
  const needed = new Set<string>();
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.pop() as string;
    if (needed.has(id)) continue;
    const record = records.get(id);
    if (record !== undefined && UNREAD.has(record.folder)) continue;
    needed.add(id);
    if (record === undefined || atFault.has(id)) continue;
    for (const named of referencesOf(record.folder, record.fields)) if (record.folder !== 'rules' || named.path[0] !== 'debt') queue.push(named.id);
  }
  return needed;
}

/** An unreadable step can hide a call. A known target with a bad route or guard
 * still tells us exactly which flows the caller could have entered. */
function callsKnown(entry: Entry, scenarios: ReadonlyMap<string, unknown>, flows: ReadonlySet<string>): boolean {
  const items = entry.fields['steps'];
  if (!Array.isArray(items) || items.some((item) => isStage(item) && Object.keys(item).length !== 1)) return false;
  return fileSteps(items).every(({ step }) => {
    const { flow, scenario } = step;
    if (flow !== undefined) return scenario === undefined && typeof flow === 'string' && flows.has(flow);
    return typeof scenario === 'string' && scenarios.has(scenario);
  });
}

/** A flow has a single declaration even when many steps, hosts or starting cases reach it. */
function unoffered(model: Model, offers: ReadonlyMap<string, Set<string>>) {
  const guards = new Map<string, string>();
  for (const [flow, ids] of offers) {
    const entry = model.one(flow);
    const outcomes = entry?.fields['outcomes'];
    if (!entry || !isMap(outcomes)) continue;
    for (const [id, outcome] of Object.entries(outcomes)) {
      if (ids.has(id) || !isMap(outcome) || outcome['when'] === undefined) continue;
      const condition = list_(outcome['when']).map((map) => quote(pairs(map).map(([fact, tags]) => `${fact}: ${tags.join(' | ')}`).join(', '))).join(' or ');
      guards.set(`${flow}.${id}`, `${quote(flow + '.' + id)} was never offered. Check ${condition} against the starts and preceding assignments.`);
      model.fault(
        'outcome-never-offered', entry, `outcomes.${id}`,
        `No journey that enters ${quote(flow)} offers ${quote(id)}. Its \`when\` requires ${condition}.`,
        `Check ${condition} against the starting cases and what earlier steps set.`,
        undefined, true,
      );
    }
  }
  return guards;
}

/**
 * Walks every scenario of a model, as `spec/02-run.md` says, and judges every rule of the team,
 * as `spec/types/rule*.md` say. A record's error stops only what needs that record, as
 * `spec/05-reach.md` says: a scenario that needs a record with an error is not walked, and is
 * told which; a rule that names one is not judged, nor is a rule of the whole picture while a
 * part or a connection has an error; and a rule that needs a journey says neither `holds` nor
 * `nothing` while a scenario was not walked whole. A fault of a rule, a context line, a change
 * or a review stops nothing but that rule. A hidden scenario is not walked by itself: it is
 * walked inside each scenario that enters it. What a walk finds is told once, at the file of the
 * scenario it is in, with the scenarios whose journeys show it where another than that
 * scenario's own does; and a step or an ending is unreached where no walk reaches it, but where
 * a walk that would have was not whole. Gives the problems found, what each walk came to, the
 * scenarios that were not walked with the records they wait for, and each rule's state.
 * `problems`: what the records alone say, before any walk. `force`: walk and judge with nothing
 * withheld, though a record has an error or a walk is cut, for what today's model would say all
 * along, to be held against what a change makes. `withheld` says whether anything was held
 * back, so that a reading by force would say more.
 */
export function walkAndJudge(entries: readonly Entry[], problems: readonly Problem[], force = false): { problems: Problem[]; walks: Record<string, Walk>; walkSizes: WalkSizes; notWalked: Record<string, string[]>; rulings: Record<string, Ruling>; withheld: boolean } {
  const model = new Model(entries);
  const sound = entries.filter((entry) => entry.sound && ofModel(entry.folder));
  const records = new Map(sound.map((entry) => [entry.id, entry.fields]));
  // A rule is judged when its own file has no error: a fault of its form, its id or its text leaves it unjudged, and was told.
  const faulty = new Set(problems.filter((problem) => problem.severity === 'error').map((problem) => problem.file));
  const own = entries.filter((entry) => entry.folder === 'rules' && entry.sound && !faulty.has(entry.file) && model.one(entry.id) !== undefined).map((entry) => entry.id);
  // The records with an error, by id: a file whose form has a fault, one a rule of the records faults, and an id that two files hold. An error of a feature, a technology or a repository stops nothing: no walk reads them. By force, none is held back.
  const atFault = new Set(force ? [] : entries.filter((entry) => !APART.has(entry.folder) && !UNREAD.has(entry.folder) && (!entry.sound || faulty.has(entry.file) || model.twice(entry.id))).map((entry) => entry.id));
  // Each record as its file writes it, by id, one whose form has a fault among them: what a record needs is read from what it names. Where two files hold an id, the one a walk reads is kept, so that a file no walk reads does not hide it.
  const written = new Map<string, Entry>();
  for (const entry of entries) if (ofModel(entry.folder) && (!written.has(entry.id) || (!UNREAD.has(entry.folder) && !APART.has(entry.folder)))) written.set(entry.id, entry);
  // A record as a mend names it: by its file; a file that lies where no record does is its own path.
  const fileOf = (id: string): string => written.get(id)?.file ?? id;
  /** The records with an error that a record needs, sorted: itself among them, where the error is its own. */
  const waitsFor = (start: string): string[] => [...neededBy(written, start, atFault)].filter((id) => atFault.has(id)).sort();
  // A rule that names a record with an error is not judged, and no walk notes it.
  const waiting = new Map(own.map((id): [string, string[]] => [id, atFault.size > 0 ? waitsFor(id) : []]).filter(([, lacking]) => lacking.length > 0));
  const rules = own.filter((id) => !waiting.has(id));
  const guarded = new Guarded([...records].filter(([id]) => !atFault.has(id)), atFault);
  const walks: Record<string, Walk> = {};
  const walkSizes: WalkSizes = {};
  const notWalked: Record<string, string[]> = {};
  const noted: Record<string, Noted>[] = [];
  // The scenarios whose walk an error of their own cut short.
  const cut = new Set<string>();
  // Each finding once, by its rule, the scenario it is in, its place there and what it says, with the scenarios whose walks show it.
  const found = new Map<string, { finding: Finding; shown: Set<string> }>();
  // What every walk reached of each scenario it laid in; and the scenarios a walk that was not whole would have laid in.
  const reached = new Map<string, Reach[string]>();
  const offers = new Map<string, Set<string>>();
  const unsure = new Set<string>();
  const join = (reach: Reach) => {
    for (const [home, { steps, ends }] of Object.entries(reach)) {
      const all = reached.get(home) ?? { steps: [], ends: {} };
      steps.forEach((step, index) => (all.steps[index] = { ...step, entered: all.steps[index]?.entered === true || step.entered }));
      for (const [ending, is] of Object.entries(ends)) all.ends[ending] = all.ends[ending] === true || is;
      reached.set(home, all);
    }
  };
  // What the scenarios enter is read from their fields as their files write them, those of a scenario whose form has a fault among them.
  const scenarios = entries.filter((entry) => entry.folder === 'scenarios');
  const steps = new Map(scenarios.map((entry) => [entry.id, entry.fields]));
  // A hidden scenario has no start of its own: it is walked only inside the scenarios that enter it.
  const starting = scenarios.filter((each) => each.fields['hidden'] !== true);
  for (const entry of starting) {
    // By force, one whose form has a fault is not walked, as a walk that is not whole: nothing is told of the reach of what it enters.
    if (force && !entry.sound) {
      for (const id of enteredBy(steps, entry.id)) unsure.add(id);
      continue;
    }
    // One that needs a record with an error is not walked, and is told which; the guard stops a walk that asks for one all the same.
    const lacking = atFault.size > 0 ? waitsFor(entry.id) : [];
    let walked: ReturnType<typeof walk> | undefined;
    if (force) walked = attempt(() => walk(records, entry.id, rules));
    else if (lacking.length === 0)
      try {
        walked = walk(guarded, entry.id, rules);
      } catch (thrown) {
        if (!(thrown instanceof Barred)) throw thrown;
        lacking.push(thrown.id);
      }
    if (lacking.length > 0) {
      notWalked[entry.id] = lacking;
      for (const id of [entry.id, ...enteredBy(steps, entry.id)]) unsure.add(id);
      // One whose error is its own is told that already, as a rule whose own file has an error: what is said here is the record it waits for.
      const others = lacking.filter((id) => id !== entry.id);
      if (others.length > 0) model.fault('scenario-not-walked', entry, undefined, `The scenario ${quote(entry.id)} is not walked: it needs ${some(others)}, which ${others.length === 1 ? 'has' : 'have'} an error.`, `Mend ${some(others.map(fileOf))} first.`, written.get(others[0] as string));
      continue;
    }
    const whole = walked !== undefined && walked.tooLarge !== true;
    if (!whole) for (const id of [entry.id, ...enteredBy(steps, entry.id)]) unsure.add(id);
    if (walked === undefined) continue;
    if (!force) walkSizes[entry.id] = { configs: walked.configurations, truncated: walked.tooLarge === true };
    if (walked.findings.some(f => CUTS.has(f.rule))) cut.add(entry.id);
    for (const finding of walked.findings) {
      if (finding.rule === 'run-unanswered' && cut.has(entry.id)) continue;
      const key = `${finding.rule}\n${finding.home}\n${finding.path}\n${finding.message}`;
      const existing = found.get(key);
      if (existing) {
        existing.shown.add(entry.id);
        if (finding.examples) (existing.finding.examples ??= []).push(...finding.examples);
      } else found.set(key, { finding, shown: new Set([entry.id]) });
    }
    // A scenario too large to walk has no walk: it is told so, and no rule noted a thing in it.
    if (walked.tooLarge) continue;
    join(walked.reach);
    for (const [flow, ids] of walked.offers) {
      const all = offers.get(flow);
      if (all) for (const id of ids) all.add(id);
      else offers.set(flow, ids);
    }
    const { endings, review, broken, journeys, steps: course, stepPaths } = walked;
    const observations = Object.fromEntries(Object.entries(walked.noted).map(([id, n]) =>
      [id, { looked: n.looked, breaks: [...n.breaks].sort(), debt: [...n.owed].sort() }]));
    walks[entry.id] = { ...(cut.has(entry.id) && { cut: true as const }), observations, endings, review, broken, journeys, ...(course && { steps: course }), ...(stepPaths && { stepPaths }) };
    noted.push(walked.noted);
  }
  // The scenarios that a step of another enters.
  const entered = new Set(scenarios.flatMap((entry) => fileSteps(entry.fields['steps']).map(({ step }) => entersOf(step)).filter((id): id is string => typeof id === 'string' && id !== entry.id)));
  for (const { finding, shown } of found.values()) {
    const at = model.one(finding.home);
    if (at === undefined) continue;
    // Where a walk other than the scenario's own shows it, the scenarios whose journeys show it are said.
    const others = [...shown].filter((id) => id !== finding.home);
    const whose = others.length > 0 ? ` It shows in the journeys of ${list([...shown].sort())}.` : '';
    model.fault(finding.rule, at, finding.path, `${finding.message}${whose}`, finding.fix);
    // In a scenario that another enters, they are named beside the message too, its own walk among them, so that a page that walks through it from one of them shows only what its journeys show.
    if (finding.examples?.length) model.problems.at(-1)!.examples = finding.examples;
    if (entered.has(finding.home)) (model.problems.at(-1) as Problem).shownIn = [...shown].sort();
  }
  // A scenario whose file does not read enters nobody knows what: nothing is told then of what no walk reaches.
  const blind = scenarios.some((entry) => !entry.read);
  // Resolve calls by folder. A duplicate id in another folder can hide the
  // scenario in written, even when the caller has no error of its own.
  const flows = new Set(entries.filter((entry) => entry.folder === 'flows').map((entry) => entry.id));
  let guards = new Map<string, string>();
  if (!blind && offers.size > 0 && scenarios.every((entry) => callsKnown(entry, steps, flows))) {
    for (const { id } of starting) {
      if (Object.hasOwn(walks, id) && !cut.has(id)) continue;
      // The walk may have stopped before a call, including one through a hidden scenario.
      for (const home of [id, ...enteredBy(steps, id)]) {
        for (const { step } of fileSteps(steps.get(home)?.['steps'])) if (typeof step.flow === 'string') offers.delete(step.flow);
      }
    }
    guards = unoffered(model, offers);
  }
  for (const [home, { steps: taken, ends }] of reached) {
    const at = model.one(home);
    if (!at || unsure.has(home) || blind) continue;
    const source = fileSteps(at.fields.steps);
    const routes = new Map<string, string[]>();
    const hints = new Map<number, string>();
    for (const { step, index } of source) {
      const on = isMap(step.on) ? step.on : {};
      const id = taken[index]?.own;
      for (const [result, target] of Object.entries(on)) {
        const name = String(target);
        routes.set(name, [...(routes.get(name) ?? []), `${id}.${result}`]);
      }
      if (!taken[index]?.entered) {
        const guard = list_(step.when).map(map => pairs(map).map(([fact, tags]) => `${fact}: ${tags.join(' | ')}`).join(', ')).join(' or ');
        const fix = hints.get(index) ?? (guard ? `Check the step's guard ${quote(guard)} against earlier assignments.` : 'Check the preceding steps and their routes.');
        if (taken[index]) model.fault('step-never-entered', at, `steps[${taken[index].at}]`,
          `The step ${quote(id)} is skipped in every journey that reaches it, or none reaches it.`, fix);
        continue;
      }
      if (typeof step.flow !== 'string') continue;
      for (const result of Object.keys(model.fields(step.flow).outcomes ?? {})) {
        const why = guards.get(`${step.flow}.${result}`);
        if (why && (on[result] === 'next' || (on[result] === undefined && goesOn(result)))) hints.set(index + 1, why);
      }
    }
    for (const [ending, is] of Object.entries(ends)) {
      const from = routes.get(ending);
      if (is || !from) continue; // An unrouted ending already has ending-unused.
      model.fault('ending-unreached', at, `ends.${ending}`, `No journey reaches the ending ${quote(ending)}.`,
        `Check the conditions leading to ${list(from)}. If retiring this ending, change its routes too.`);
    }
  }
  // What keeps the judging back: the parts and connections with an error, and the files that lie where no record does and may be one of them; the flows and scenarios with an error; and the scenarios not walked whole.
  const faultIn = (folders: ReadonlySet<string>): string[] => [...new Set(entries.filter((entry) => atFault.has(entry.id) && folders.has(entry.folder)).map((entry) => entry.id))];
  const stray = force ? [] : [...new Set(problems.filter((problem) => problem.rule === 'unknown-folder').map((problem) => problem.file))];
  const short = force ? [] : [...new Set([...Object.keys(notWalked), ...cut])].sort();
  const back: Back = { picture: [...faultIn(PICTURE), ...stray].sort(), acts: faultIn(new Set(['flows', 'scenarios'])).sort(), scenarios: short };
  // How many scenarios were walked whole, and of how many: what a rule that waits for a scenario was judged in.
  const count = { walked: Object.keys(walks).filter((id) => !cut.has(id)).length, of: starting.length };
  // Every rule has a state, in the order of the files: one whose own file has an error is not judged, and its error says why.
  const rulings: Record<string, Ruling> = {};
  for (const entry of entries) if (entry.folder === 'rules') rulings[entry.id] = { state: 'not-judged', breaks: [], debt: [] };
  const saidOf = (entry: Entry): string => `the rule ${quote(entry.id)}, “${String(entry.fields['name'])}”`;
  for (const [id, lacking] of waiting) {
    const entry = model.one(id) as Entry;
    rulings[id] = { state: 'not-judged', breaks: [], debt: [], waits: { records: lacking, named: true, scenarios: [] } };
    model.fault('rule-not-judged', entry, undefined, `${capital(saidOf(entry))} is not judged: it needs ${some(lacking)}, which ${lacking.length === 1 ? 'has' : 'have'} an error.`, `Mend ${some(lacking.map(fileOf))} first.`);
  }
  // Each rule is judged by itself, on the records with no error: one that asks for a record with an error all the same waits for it.
  const judged: Record<string, Judged> = {};
  for (const id of rules)
    try {
      Object.assign(judged, judge(guarded, [id], noted, back));
    } catch (thrown) {
      if (!(thrown instanceof Barred)) throw thrown;
      judged[id] = { state: 'not-judged', breaks: [], owed: [], paid: [], waits: { records: [thrown.id], scenarios: [] } };
    }
  for (const [id, ruling] of Object.entries(judged)) {
    const entry = model.one(id) as Entry;
    const said = saidOf(entry);
    const sentence = /[.!?]”$/.test(said) ? said : said + '.';
    const waits = ruling.waits === undefined ? undefined : { ...ruling.waits, ...(ruling.waits.scenarios.length > 0 ? count : {}) };
    rulings[id] = { state: ruling.state, ...(ruling.looked !== undefined ? { looked: ruling.looked } : {}), breaks: ruling.breaks, debt: ruling.owed, ...(waits !== undefined ? { waits } : {}) };
    if (ruling.owed.length) {
      const sites: DebtSite[] = [];
      for (const debt of ruling.owed) {
        const connection = model.one(debt);
        if (connection?.folder === 'connections') {
          const { from, to } = connection.fields;
          sites.push({ id: debt, ...(entry.fields.kind === 'way' && { allRoutes: true as const }), from: String(from), to: String(to) });
          continue;
        }
        const unique = new Set<string>();
        for (const root of noted) for (const [who, examples] of root[id]?.examples ?? []) {
          if (who.split(' at ')[0] !== debt) continue;
          for (const example of examples) {
            const key = JSON.stringify([example.scenario, example.step, example.ending]);
            if (unique.has(key)) continue;
            unique.add(key);
            sites.push({ id: debt, example });
          }
        }
        if (!unique.size) sites.push({ id: debt });
      }
      rulings[id]!.debtSites = sites;
    }
    if (ruling.memberships) rulings[id]!.memberships = ruling.memberships;
    const unseen = !short.length && ruling.state !== 'not-judged' && entry.fields.kind === 'place' && entry.fields.must
      ? strings(entry.fields.at).filter(target => !noted.some(root => root[id]?.targets?.has(target))) : [];
    if (unseen.length) rulings[id]!.unseenTargets = unseen;
    if (ruling.state === 'not-judged' && waits !== undefined) {
      const seen = seenInWholeWalk(walks, id, entry.fields.never === true);
      const whys: string[] = [];
      const unwalked = waits.scenarios.filter((each) => notWalked[each] !== undefined);
      const shortened = waits.scenarios.filter((each) => notWalked[each] === undefined);
      // A walk that was cut, and no scenario kept back: said as it was.
      if (unwalked.length === 0 && shortened.length > 0) {
        const observed = count.walked === 0 ? 'no scenario was walked whole'
          : !seen ? 'there was no matching observation in the scenarios walked whole'
          : 'the rule found no break in the scenarios walked whole';
        whys.push(`a scenario has an error that cuts its walk short, and ${observed}`);
      } else if (unwalked.length > 0) {
        const sofar = count.walked === 0 ? 'it needs a journey' : `${seen ? 'it found no break' : 'it looked at nothing'} in the ${count.walked} of ${count.of} scenarios that were walked${shortened.length > 0 ? ' whole' : ''}`;
        const also = shortened.length > 0 ? `, and the walk of ${some(shortened)} was cut short` : '';
        whys.push(`${sofar}, and ${some(unwalked)} ${unwalked.length === 1 ? 'was' : 'were'} not walked${also}`);
      }
      if (waits.records.length > 0) {
        const reads = ['shape', 'way'].includes(String(entry.fields['kind'])) ? 'looks at every part and connection' : 'reads every part, connection, flow and scenario';
        whys.push(`it ${reads}, and ${some(waits.records)} ${waits.records.length === 1 ? 'has' : 'have'} an error`);
      }
      const first = [...waits.records, ...unwalked.flatMap((each) => notWalked[each] ?? [])];
      model.fault('rule-not-judged', entry, undefined, `${capital(said)} is not judged: ${whys.join('; ')}.`, first.length > 0 ? `Mend ${some([...new Set(first.map(fileOf))])} first.` : 'Mend the model first.');
      continue;
    }
    for (const who of ruling.breaks) {
      const [scenario, ending] = who.split(' at ');
      if (who.includes(' -> ')) continue;
      if (ending !== undefined) model.fault(`rules/${id}`, model.one(scenario as string) ?? entry, `ends.${ending}`, `A journey of ${quote(scenario)} that ends at ${quote(ending)} breaks ${sentence}`, `Mend the journey, or list ${quote(scenario)} in \`debt\` for now. This covers all its endings.`, entry);
      else {
        // A record that breaks `must` says which of its lines it does not match.
        const misses = ruling.misses?.[who] ?? [];
        const which = misses.length > 0 ? ` It does not match ${list(misses)} of \`must\`.` : '';
        model.fault(`rules/${id}`, model.one(who) ?? entry, undefined, `${quote(who)} breaks ${sentence}${which}`, `Mend the model, or list ${quote(who)} in \`debt\` for now. This covers every matching use of that record.`, entry);
      }
      const examples = noted.flatMap(root => root[id]?.examples?.get(who) ?? []);
      if (examples.length) model.problems.at(-1)!.examples = examples;
    }
    // A way's break is told at the rule, once for each start: its nearest end, the connections of the shortest way there, and how many more ends ways from it reach.
    const ways = ruling.ways ?? {};
    const starts = new Map<string, string[]>();
    for (const who of ruling.breaks.filter((each) => each.includes(' -> '))) starts.set(who.split(' -> ')[0] as string, [...(starts.get(who.split(' -> ')[0] as string) ?? []), who]);
    for (const [from, broken] of starts) {
      const [first = ''] = [...broken].sort((a, b) => (ways[a]?.length ?? 0) - (ways[b]?.length ?? 0) || (a < b ? -1 : 1));
      const more = broken.length - 1;
      const rest = more === 0 ? '' : ` Ways from ${quote(from)} break it at ${more} more ${more === 1 ? 'end' : 'ends'}.`;
      model.fault(
        `rules/${id}`,
        entry,
        entry.fields['through'] !== undefined ? 'through' : 'never',
        `A way from ${quote(from)} to ${quote(first.split(' -> ')[1] as string)} breaks ${sentence} It goes by ${list(ways[first] ?? [])}.${rest}`,
        'Change a connection or the rule. A connection in `debt` exempts every route through it. Choose the narrowest applicable connection.',
      );
    }
    if (ruling.state === 'nothing') {
      const targets = entry.fields.kind === 'state' ? strings(entry.fields.at) : [];
      const outside = entry.fields.kind === 'place' && entry.fields.must ? strings(entry.fields.outside) : [];
      const fix = outside.some(id => id.startsWith('app-'))
        ? `With ${quote('outside')} ${list(outside)}, ${quote('must')} checks arrivals at other parts. Select a store or resource to check a write.`
        : unseen.length ? `No matching operation reached ${list(unseen)}. Check the target, operation and payload.`
        : targets.length ? `No matching state change at ${list(targets)}. Check the operation, assignment and selected tag.`
        : 'Mend what it chooses, or drop the rule.';
      model.fault('rule-looks-at-nothing', entry, undefined, `${capital(said)} looks at nothing: as written it cannot break.`, fix);
    }
    for (const paid of ruling.paid) model.fault('rule-debt-paid', entry, 'debt', `${quote(paid)} is in \`debt\` of ${said}, and breaks it no more.`, 'Take it out of `debt`.');
  }
  // What the force would have run that was held back: the scenarios that wait for a record, the rules that wait for one, and the rules a walk that is not whole keeps back.
  const withheld = !force && (atFault.size > 0 || stray.length > 0 || cut.size > 0);
  return { problems: model.problems, walks, walkSizes, notWalked, rulings, withheld };
}
