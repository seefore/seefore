
import { VERBS } from './folders.ts';
import { RULE_KEYS, isRuleKind } from './records.ts';
import { isStage } from './steps.ts';

/**
 * Every place a record names another, by the record's folder: a value that is an
 * id, an item of a list of ids, or a key that is an id, as the Data of a state map. What `rename`
 * rewrites, what `remove` and `list --near` call naming, is this one table, as `spec/types/`
 * gives each key; the keys of a rule are those `RULE_KEYS` of `records.ts` gives its kind. A
 * change and a review name records by their paths, which `change.ts` reads.
 */

/** One place an id stands: the path to it from the top of the record, the id, and the folders of the records it may name. `key` marks an id that is a key of the mapping at `path`. */
export type Reference = { path: readonly (string | number)[]; id: string; kinds: readonly string[]; key?: true };

type Path = readonly (string | number)[];

const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const THINGS = ['people', 'systems', 'apps', 'components', 'stores', 'resources'] as const;
const ACTORS = ['people', 'systems', 'apps', 'stores', 'components'] as const;
/** What a rule of place or of state may look at, or past: a person only a rule of state, where they act in a flow of their own. */
const PLACES = ['groups', 'people', 'apps', 'systems', 'components', 'stores', 'resources', 'connections'] as const;
/** What the `debt` of a rule may name, of any kind: the check holds which of them fits the kind. */
const DEBT = [...THINGS, 'connections', 'flows', 'scenarios'] as const;
/** What a line of context may be about. */
const ABOUT = [...THINGS, 'groups', 'connections', 'technologies', 'data'] as const;
/** The words a selector holds in place of ids. */
const WORDS = new Set(['any', 'none']);

/** The references of one record, by its folder: every id it names, where, and what it may name. */
export function referencesOf(folder: string, fields: Readonly<Record<string, unknown>>): Reference[] {
  const out: Reference[] = [];
  /** An id, or each id of a list. */
  const ids = (path: Path, value: unknown, kinds: readonly string[]) => {
    if (typeof value === 'string') out.push({ path, id: value, kinds });
    else if (Array.isArray(value)) value.forEach((item, index) => typeof item === 'string' && out.push({ path: [...path, index], id: item, kinds }));
  };
  const at = (key: string, kinds: readonly string[]) => ids([key], fields[key], kinds);
  /** The Data of a state map, each a key. */
  const stateMap = (path: Path, value: unknown) => {
    if (isMap(value)) for (const data of Object.keys(value)) out.push({ path, id: data, kinds: ['data'], key: true });
  };
  /** A state map, or a list of them. */
  const stateMaps = (path: Path, value: unknown) => {
    if (Array.isArray(value)) value.forEach((each, index) => stateMap([...path, index], each));
    else stateMap(path, value);
  };
  /** A selector of `spec/types/rule-shape.md`: ids under `id`, `within`, `data` and `technology`; selectors under `not`, `from`, `to`, `via` and `connection`. */
  const selector = (path: Path, value: unknown) => {
    if (!isMap(value)) return;
    for (const [key, inner] of Object.entries(value)) {
      const here = [...path, key];
      if (key === 'id') ids(here, inner, [...THINGS, 'connections']);
      else if (key === 'within') ids(here, inner, [...THINGS, 'groups']);
      else if (key === 'data' && !WORDS.has(String(inner))) ids(here, inner, ['data']);
      else if (key === 'technology' && !WORDS.has(String(inner))) ids(here, inner, ['technologies']);
      else if (['not', 'from', 'to', 'via', 'connection'].includes(key)) selector(here, inner);
    }
  };
  /** A pick of `spec/types/rule-way.md`: an id, a list of ids, or a selector. */
  const pick = (key: string) => {
    const value = fields[key];
    if (isMap(value)) selector([key], value);
    else ids([key], value, [...THINGS, 'groups']);
  };

  switch (folder) {
    case 'groups':
      at('in', ['systems', 'apps']);
      break;
    case 'apps':
      at('in', ['systems', 'groups']);
      at('technology', ['technologies']);
      at('repository', ['repositories']);
      break;
    case 'components':
      at('in', ['apps', 'groups']);
      at('technology', ['technologies']);
      break;
    case 'stores':
      at('in', ['systems', 'apps', 'groups']);
      at('technology', ['technologies']);
      break;
    case 'resources':
      at('in', ['stores']);
      break;
    case 'connections':
      at('from', ACTORS);
      at('to', THINGS);
      at('via', ['systems', 'apps', 'components']);
      at('technology', ['technologies']);
      at('data', ['data']);
      break;
    case 'flows': {
      at('at', ['apps', 'components', 'people', 'systems']);
      for (const verb of VERBS) {
        const operation = fields[verb];
        if (!isMap(operation)) at(verb, ['connections']);
        else for (const [connection, data] of Object.entries(operation)) {
          out.push({ path: [verb], id: connection, kinds: ['connections'], key: true });
          ids([verb, connection], data, ['data']);
        }
      }
      at('data', ['data']);
      if (isMap(fields.outcomes))
        for (const [outcome, value] of Object.entries(fields.outcomes)) {
          if (!isMap(value)) continue;
          if (Array.isArray(value.reply)) ids(['outcomes', outcome, 'reply'], value.reply, ['data']);
          stateMaps(['outcomes', outcome, 'when'], value.when);
          stateMap(['outcomes', outcome, 'set'], value.set);
        }
      break;
    }
    case 'scenarios': {
      at('feature', ['features']);
      const triggers = Array.isArray(fields.trigger) ? fields.trigger.map((each, index): [Path, unknown] => [['trigger', index], each]) : [[['trigger'], fields.trigger] as [Path, unknown]];
      for (const [path, trigger] of triggers) {
        if (!isMap(trigger)) continue;
        ids([...path, 'by'], trigger.by, ['people', 'apps', 'systems']);
        ids([...path, 'over'], trigger.over, ['connections']);
        ids([...path, 'data'], trigger.data, ['data']);
      }
      stateMaps(['init'], fields.init);
      if (Array.isArray(fields.steps))
        fields.steps.forEach((step, index) => {
          if (isStage(step)) return;
          if (typeof step === 'string') out.push({ path: ['steps', index], id: step, kinds: ['flows'] });
          else if (isMap(step)) {
            ids(['steps', index, 'flow'], step.flow, ['flows']);
            ids(['steps', index, 'scenario'], step.scenario, ['scenarios']);
            ids(['steps', index, 'in'], step.in, ['apps']);
            stateMaps(['steps', index, 'when'], step.when);
          }
        });
      if (isMap(fields.ends))
        for (const [ending, value] of Object.entries(fields.ends)) {
          if (!isMap(value)) continue;
          stateMaps(['ends', ending, 'require'], value.require);
          ids(['ends', ending, 'unchanged'], value.unchanged, ['data']);
        }
      break;
    }
    case 'rules': {
      at('debt', DEBT);
      // The keys of its kind, by what each holds; a rule whose kind is none of the five names nothing more.
      const own = isRuleKind(fields.kind) ? RULE_KEYS[fields.kind] : {};
      for (const [key, { holds }] of Object.entries(own)) {
        if (holds === 'selector') selector([key], fields[key]);
        else if (holds === 'pick') pick(key);
        else if (holds === 'data') at(key, ['data']);
        else if (holds === 'places') at(key, PLACES);
        else if (holds === 'fact' && isMap(fields[key])) for (const data of Object.keys(fields[key])) out.push({ path: [key], id: data, kinds: ['data'], key: true });
        else if (holds === 'state') stateMap([key], fields[key]);
        else if (holds === 'states') stateMaps([key], fields[key]);
      }
      break;
    }
    case 'context':
      at('about', ABOUT);
      break;
  }
  return out;
}

/** The ids a record names, each once. */
export const namesOf = (folder: string, fields: Readonly<Record<string, unknown>>): Set<string> => new Set(referencesOf(folder, fields).map((each) => each.id));

/**
 * The catalogue and unused-record check count mentions in text and keys as well as references.
 * Skip headings only as items of `steps`. A state group or outcome may itself be named `stage`.
 */
export function recordsNaming(records: readonly { id: string; fields: Readonly<Record<string, unknown>> }[]): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  const visit = (value: unknown, by: string, key?: string): void => {
    if (typeof value === 'string') {
      if (value !== by) names.set(value, (names.get(value) ?? new Set()).add(by));
    } else if (Array.isArray(value)) {
      for (const item of value) if (key !== 'steps' || !isStage(item)) visit(item, by);
    } else if (isMap(value)) {
      for (const [field, inner] of Object.entries(value)) {
        visit(field, by);
        visit(inner, by, field);
      }
    }
  };
  for (const record of records) visit(record.fields, record.id);
  return names;
}
