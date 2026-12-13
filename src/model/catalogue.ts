import type { ModelRecord, Problem } from './answer.ts';
import { VERBS } from './folders.ts';

/**
 * What the pages of the records ask of the model, worked out once from the records of
 * `/api/model`: where each record's page is, the order of each list, what each thing is in and
 * holds, and what each record is named by: the flows at a part and on a connection, the steps that
 * run a flow, the scenarios of a feature, the flows that set each tag of a Data.
 */

/** One row of the Software tab: a record, and how deep it stands in the tree. */
export type TreeRow = { record: ModelRecord; depth: number };

/** A step of a scenario that runs a flow, or enters a scenario: the scenario it is in, the step's place in its steps from 0, and its id. */
export type StepOf = { scenario: ModelRecord; index: number; id: string };

export type Catalogue = {
  /** The record of an id. */
  record: (id: string) => ModelRecord | undefined;
  /** The address of a record's page; none for an id that names no record. */
  address: (id: string) => string | undefined;
  /** The name of a record, or its id when it has none; a connection with none is known by its ends, as "Engine → Vouchers". */
  nameOf: (id: string) => string;
  /** The Software tab: each system with what is in it, a component in several apps under each, then each part whose `in` names nothing it can be in. */
  software: TreeRow[];
  /** The records of a folder, by name. */
  of: (folder: string) => ModelRecord[];
  /** What is directly inside a thing, apps first, then components, stores and resources. */
  inside: (id: string) => ModelRecord[];
  /** The connections that start at a thing, and those that end at it. */
  from: (id: string) => ModelRecord[];
  to: (id: string) => ModelRecord[];
  /** The flows that act at a part. */
  flowsAt: (id: string) => ModelRecord[];
  /** The flows that act on a connection, by any verb. */
  flowsOn: (id: string) => ModelRecord[];
  /** The steps that run a flow, or that enter a scenario, scenario by scenario. */
  stepsOf: (id: string) => StepOf[];
  /** The scenarios of a feature. */
  scenariosOf: (id: string) => ModelRecord[];
  /** For each group of a Data and each of its tags, the flows whose outcomes set it. */
  setters: (id: string) => Map<string, Map<string, ModelRecord[]>>;
  /** The records that name an id anywhere in their fields, but itself, in the order of the folders, then by name. */
  namedBy: (id: string) => ModelRecord[];
};

/** The folders in the order their records are listed and grouped. */
export const FOLDER_ORDER: readonly string[] = [
  'features',
  'systems',
  'groups',
  'people',
  'apps',
  'components',
  'stores',
  'resources',
  'connections',
  'technologies',
  'repositories',
  'data',
  'flows',
  'scenarios',
  'rules',
  'context',
  'changes',
  'reviews',
];

/** The records that can appear in the Software tree or contain its rows. */
const THINGS: readonly string[] = ['people', 'systems', 'groups', 'apps', 'components', 'stores', 'resources'];
/** The order of what is inside a thing. */
const INSIDE: readonly string[] = ['groups', 'apps', 'components', 'stores', 'resources'];

/** The first part of the address of each folder's pages. A review is read on its change's page. */
const PAGES: Record<string, string> = {
  people: 'actors',
  systems: 'models',
  groups: 'models',
  apps: 'models',
  components: 'models',
  stores: 'models',
  resources: 'models',
  connections: 'connections',
  technologies: 'technologies',
  repositories: 'repositories',
  data: 'data',
  flows: 'flows',
  features: 'features',
  scenarios: 'scenarios',
  rules: 'rules',
  context: 'context',
  changes: 'changes',
};

const collator = new Intl.Collator('en', { sensitivity: 'accent', numeric: true });
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const ids = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []);
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const idOrder = (a: ModelRecord, b: ModelRecord): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** By name, without regard to capitals; a record with no name after those with one; then by id. */
export const byName = (a: ModelRecord, b: ModelRecord): number => {
  const first = text(a.fields.name);
  const second = text(b.fields.name);
  if (first !== undefined && second !== undefined) return collator.compare(first, second) || idOrder(a, b);
  return Number(first === undefined) - Number(second === undefined) || idOrder(a, b);
};

/** The address of a record's page, by its folder and its id: a review's is its change's. */
export function addressOf(kind: string, id: string): string | undefined {
  if (kind === 'reviews') return `/changes/change-${id.slice('review-'.length)}`;
  return PAGES[kind] !== undefined ? `/${PAGES[kind]}/${id}` : undefined;
}

/** Each id a value names: a text, and each text and key inside a list or a mapping. */
function named(value: unknown, into: Set<string>): void {
  if (typeof value === 'string') into.add(value);
  else if (Array.isArray(value)) for (const item of value) named(item, into);
  else if (isMap(value))
    for (const [key, inner] of Object.entries(value)) {
      into.add(key);
      named(inner, into);
    }
}

export function catalogueOf(records: readonly ModelRecord[]): Catalogue {
  // An id names the first record that has it; a second one is a problem of `seefore check`.
  const byId = new Map<string, ModelRecord>();
  for (const record of records) if (!byId.has(record.id)) byId.set(record.id, record);
  const kept = [...byId.values()];
  const folders = new Map<string, ModelRecord[]>();
  for (const record of [...kept].sort(byName)) folders.set(record.kind, [...(folders.get(record.kind) ?? []), record]);
  const of = (folder: string) => folders.get(folder) ?? [];
  const thing = (id: unknown) => {
    const record = typeof id === 'string' ? byId.get(id) : undefined;
    return record !== undefined && THINGS.includes(record.kind) ? record : undefined;
  };

  const parts = kept.filter((record) => THINGS.includes(record.kind) && record.kind !== 'people');
  const children = new Map<string, ModelRecord[]>();
  for (const record of [...parts].sort((a, b) => INSIDE.indexOf(a.kind) - INSIDE.indexOf(b.kind) || byName(a, b)))
    for (const up of [...new Set(ids(record.fields.in))].map(thing)) {
      if (up === undefined || up.id === record.id) continue;
      children.set(up.id, [...(children.get(up.id) ?? []), record]);
    }
  const inside = (id: string) => children.get(id) ?? [];

  // The tree: each system and what is in it, then any part whose `in` names nothing it can be in, so that every part has a row.
  // A part in several things stands under each; one that comes round again, under none of its own.
  const software: TreeRow[] = [];
  const placed = new Set<string>();
  const place = (record: ModelRecord, depth: number, above: readonly string[]) => {
    if (above.includes(record.id)) return;
    placed.add(record.id);
    software.push({ record, depth });
    for (const child of inside(record.id)) place(child, depth + 1, [...above, record.id]);
  };
  for (const system of of('systems')) if (!placed.has(system.id)) place(system, 0, []);
  for (const part of [...parts].sort(byName)) if (!placed.has(part.id)) place(part, 0, []);

  const connections = of('connections');
  const flows = of('flows');
  const scenarios = of('scenarios');
  const verbsOf = (flow: ModelRecord) => VERBS.flatMap((verb) => ids(flow.fields[verb]));

  const names = new Map<string, Set<string>>();
  for (const record of kept) {
    const found = new Set<string>();
    named(record.fields, found);
    found.delete(record.id);
    for (const id of found) names.set(id, (names.get(id) ?? new Set()).add(record.id));
  }
  const folderOrder = (record: ModelRecord) => FOLDER_ORDER.indexOf(record.kind);

  return {
    record: (id) => byId.get(id),
    address: (id) => {
      const record = byId.get(id);
      return record === undefined ? undefined : addressOf(record.kind, record.id);
    },
    nameOf: (id) => {
      const record = byId.get(id);
      const name = text(record?.fields.name);
      // A connection with no name is known by its two ends.
      if (name === undefined && record?.kind === 'connections') return `${text(byId.get(String(record.fields.from))?.fields.name) ?? String(record.fields.from)} → ${text(byId.get(String(record.fields.to))?.fields.name) ?? String(record.fields.to)}`;
      return name ?? id;
    },
    software,
    of,
    inside,
    from: (id) => connections.filter((connection) => connection.fields.from === id),
    to: (id) => connections.filter((connection) => connection.fields.to === id),
    flowsAt: (id) => flows.filter((flow) => flow.fields.at === id),
    flowsOn: (id) => flows.filter((flow) => verbsOf(flow).includes(id)),
    stepsOf: (id) =>
      scenarios.flatMap((scenario) =>
        (Array.isArray(scenario.fields.steps) ? scenario.fields.steps : []).flatMap((step, index): StepOf[] => {
          const flow = typeof step === 'string' ? step : isMap(step) ? (step.flow ?? step.scenario) : undefined;
          if (flow !== id) return [];
          const own = isMap(step) && typeof step.id === 'string' ? step.id : id;
          return [{ scenario, index, id: own }];
        }),
      ),
    scenariosOf: (id) => scenarios.filter((scenario) => scenario.fields.feature === id),
    setters: (id) => {
      const states = isMap(byId.get(id)?.fields.states) ? (byId.get(id)?.fields.states as Record<string, unknown>) : {};
      const out = new Map<string, Map<string, ModelRecord[]>>(Object.entries(states).map(([group, tags]) => [group, new Map(ids(tags).map((tag) => [tag, [] as ModelRecord[]]))]));
      for (const flow of flows) {
        const outcomes = isMap(flow.fields.outcomes) ? Object.values(flow.fields.outcomes) : [];
        for (const outcome of outcomes) {
          const set = isMap(outcome) && isMap(outcome.set) ? outcome.set[id] : undefined;
          if (!isMap(set)) continue;
          for (const [group, tag] of Object.entries(set)) {
            const setters = typeof tag === 'string' ? out.get(group)?.get(tag) : undefined;
            if (setters !== undefined && !setters.includes(flow)) setters.push(flow);
          }
        }
      }
      return out;
    },
    namedBy: (id) => [...(names.get(id) ?? [])].map((each) => byId.get(each) as ModelRecord).sort((a, b) => folderOrder(a) - folderOrder(b) || byName(a, b)),
  };
}

/**
 * What a flow that only decides is about: the Data its results test, in a `when`, and the Data
 * they set, each once, in the order of its file. None for a flow with a verb: its `data` says
 * what passes on its connection. It is worked out from the results and written nowhere, so the
 * page of the flow and its line of `seefore list` cannot say otherwise than the file.
 */
export function decidesOn(flow: Readonly<Record<string, unknown>>): { tests: string[]; sets: string[] } | undefined {
  if (VERBS.some((verb) => flow[verb] !== undefined)) return undefined;
  const map = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const tests = new Set<string>();
  const sets = new Set<string>();
  for (const outcome of Object.values(map(flow['outcomes']) ? flow['outcomes'] : {})) {
    if (!map(outcome)) continue;
    // A `when` is one state map, or a list of them, any of which may hold.
    for (const each of Array.isArray(outcome['when']) ? outcome['when'] : [outcome['when']]) for (const data of Object.keys(map(each) ? each : {})) tests.add(data);
    for (const data of Object.keys(map(outcome['set']) ? outcome['set'] : {})) sets.add(data);
  }
  return { tests: [...tests], sets: [...sets] };
}

/**
 * The trigger a journey of a scenario starts with: of a list, each a starting case of its own, the
 * one that brings the Data the journey starts with, the first where several bring the same; none
 * where the scenario has no trigger. What a trigger brings is its `data`, else all that its `over`
 * lists.
 */
export function triggerOf(catalogue: Catalogue, scenario: ModelRecord, brought: readonly string[]): Record<string, unknown> | undefined {
  const triggers = (Array.isArray(scenario.fields.trigger) ? scenario.fields.trigger : [scenario.fields.trigger]).filter(isMap);
  const key = (data: readonly string[]) => [...new Set(data)].sort().join(' ');
  const brings = (trigger: Record<string, unknown>) => (trigger.data !== undefined ? ids(trigger.data) : typeof trigger.over === 'string' ? ids(catalogue.record(trigger.over)?.fields.data) : []);
  return triggers.find((trigger) => key(brings(trigger)) === key(brought)) ?? triggers[0];
}

/** The problems of a record: those told at its file, the most severe first, then in the order of the file. */
export function problemsOf(problems: readonly Problem[], file: string): Problem[] {
  const weight = { error: 0, warning: 1, info: 2 } as const;
  return problems.filter((problem) => problem.file === file).sort((a, b) => weight[a.severity] - weight[b.severity] || a.line - b.line || a.column - b.column);
}
