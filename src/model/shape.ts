import { isMap, isSeq, isScalar } from 'yaml';
import type { Document, YAMLMap } from 'yaml';
import { z } from 'zod';
import { capital, error, list, quote } from './problem.ts';
import type { Position, Problem } from './problem.ts';
import { keyPosition } from './yaml.ts';
import type { YamlFile } from './yaml.ts';
import type { FieldMeta } from './records.ts';
import { fileSteps, isStage } from './steps.ts';

/** The outcome of holding a file against the shape it should have. */
export interface Checked<T> {
  /** The file's content, typed. Present only when nothing is wrong. */
  value?: T;
  problems: Problem[];
}

type Path = readonly PropertyKey[];

/**
 * Holds a sound YAML file against a schema and turns every mismatch into a problem with its
 * place in the file and a message in plain words.
 *
 * `what` names the kind of file for messages, as in "the marker file".
 */
export function checkShape<T>(file: string, yaml: YamlFile, schema: z.ZodType<T>, what: string): Checked<T> {
  const { doc, map } = yaml;
  if (!doc || !map) return { problems: [] };

  const input = doc.toJS();
  const problems: Problem[] = [];
  const items: unknown[] = shapeOf(schema)?.['steps'] !== undefined && Array.isArray(input.steps) ? input.steps : [];
  // A sibling of a heading is wrong even when it would be a valid step key. Do not validate
  // its contents as a flow or call and report unrelated faults about them.
  items.forEach((item, at) => {
    if (!isStage(item)) return;
    const sibling = Object.keys(item).find((key) => key !== 'stage');
    if (sibling === undefined) return;
    const parent = doc.getIn(['steps', at], true);
    const where = isMap(parent) ? keyPosition(yaml, parent, sibling) : yaml.at(parent);
    problems.push({ ...error(file, where, 'stage-form', `A stage heading holds only \`stage\`. It also holds ${quote(sibling)}.`, 'Put the flow or call on a separate line after the heading.'), field: 'steps' });
    items[at] = { stage: item.stage };
  });
  const result = schema.safeParse(input);
  if (result.success) return problems.length ? { problems } : { value: result.data, problems };

  const label = labelsFor(items);
  const issues = [...result.error.issues];
  for (let index = 0; index < issues.length; index++) {
    const issue = issues[index] as z.core.$ZodIssue;
    const path: Path = issue.path;
    const first = problems.length;
    // The title's minimum length and its whitespace check both reject the empty string.
    if (issue.code === 'custom' && path[0] === 'steps' && path[2] === 'stage' && doc.getIn(path) === '') continue;
    // A key that is not there, of a value of one kind or of a few: told as missing.
    const missing = path.length > 0 && (issue.code === 'invalid_type' || issue.code === 'invalid_union' || issue.code === 'invalid_value') && !doc.hasIn(path);
    const rule = ruleOf(schema, issue, missing);
    // A value of the wrong kind is one fault: its length or its size is not told as a second.
    const sameSpot = (other: z.core.$ZodIssue) => other !== issue && other.code === 'invalid_type' && other.path.length === path.length && other.path.every((part, at) => part === path[at]);
    if ((issue.code === 'too_big' || issue.code === 'too_small') && issues.some(sameSpot)) continue;
    // A value that may be a word or a mapping, and is a mapping: its own faults are told, at their places.
    if (issue.code === 'invalid_union' && isMap(nodeAt(doc, path))) {
      const inner = mappingIssues(schema, path, input);
      if (inner.length > 0) {
        issues.push(...inner);
        continue;
      }
    }
    // A value that may be a word or a list, and is a list: the faults of its items are told, at their places.
    if (issue.code === 'invalid_union' && !missing) {
      const deeper = issue.errors.find((branch) => branch.length > 0 && branch.every((each) => each.path.length > 0));
      if (deeper !== undefined) {
        issues.push(...deeper.map((each) => ({ ...each, path: [...path, ...each.path] }) as z.core.$ZodIssue));
        continue;
      }
    }
    if (missing) {
      const owner = path.length <= 1 ? what : label(path.slice(0, -1));
      const key = quote(String(path[path.length - 1]));
      const definition = definitionOf(schema, path);
      problems.push(error(file, parentPosition(yaml, doc, path), rule, `${key} is missing from ${owner}.`, `Add the key ${key}.${definition ? ` ${definition}` : ''}`));
      if (path.length > 0) for (const problem of problems.slice(first)) problem.field ??= String(path[0]);
      continue;
    }
    switch (issue.code) {
      case 'invalid_union': {
        // A value that is none of the forms it may take: each form is said.
        const forms = rule === 'review-show' ? 'either `trace` or `diagram`' : formsOf(issue);
        const value: unknown = doc.getIn(path);
        const found = typeof value === 'string' ? quote(value) : describe(value);
        problems.push(error(file, valuePosition(yaml, doc, path), rule, `${capital(label(path))} must be ${forms}, and this is ${found}.`, `Write ${forms}.`));
        break;
      }
      case 'unrecognized_keys': {
        const parent = nodeAt(doc, path);
        // A heading stands alone, so it is never a suggested key on a flow or call.
        const known = knownKeys(schema, path, doc.getIn([...path, 'kind'])).filter((key) => path[0] !== 'steps' || key !== 'stage');
        for (const key of issue.keys) {
          const where = isMap(parent) ? keyPosition(yaml, parent, key) : yaml.at(parent);
          const hint = known.length > 0 ? ` Its keys are ${list(known)}.` : '';
          const owner = path.length === 0 ? what : label(path);
          const nothing = path.length === 0 && key === 'in' && (what === 'a system' || what === 'a person');
          // Inside `{ }` a comma starts a new key, so the rest of a sentence with a comma in it
          // reads as a key with no value.
          const pair = isMap(parent) ? parent.items.find((each) => isScalar(each.key) && each.key.value === key) : undefined;
          const cut = isMap(parent) && parent.flow === true && pair !== undefined && (pair.value === null || (isScalar(pair.value) && pair.value.value === null));
          const fix = nothing
            ? `${capital(what)} is in nothing. Say what it belongs to in its description.`
            : cut
              ? `A comma inside \`{ }\` starts a new key. If ${quote(key)} is the rest of a sentence, put that text in quotes, as in \`description: "First, then the rest"\`, or write the mapping on lines of its own.`
              : `Delete the key ${quote(key)} from the file, or, if a known key was meant, rename it.${hint}`;
          problems.push({ ...error(file, where, rule, `${quote(key)} is not a key of ${owner}.${hint}`, fix), field: path.length === 0 ? key : String(path[0]) });
        }
        break;
      }
      case 'invalid_key': {
        // A key that is no name its mapping takes. Its own fault is said, the first where it has several, at the key and by the word written.
        const owner = path.slice(0, -1);
        const parent = nodeAt(doc, owner);
        const key = String(path[path.length - 1]);
        const where = isMap(parent) ? keyPosition(yaml, parent, key) : valuePosition(yaml, doc, path);
        const [own] = issue.issues;
        const mend = own?.code === 'custom' ? own.params?.['mend'] : own?.code === 'invalid_format' ? metaOf(keyOf(schemaAt(schema, owner)))?.mend : undefined;
        const message =
          own === undefined
            ? `${quote(key)} is no key that ${label(owner)} takes.`
            : own.code === 'too_big'
              ? `${quote(key)} has ${characters(key)} characters. A key of ${label(owner)} may have at most ${String(own.maximum)}.`
              : own.message;
        problems.push(error(file, where, rule, message, own?.code === 'too_big' ? 'Shorten it to the limit the message gives.' : typeof mend === 'string' ? mend : 'Change the key as the message says.'));
        break;
      }
      case 'invalid_value':
      case 'invalid_type': {
        if (issue.code === 'invalid_value' && doc.hasIn(path)) {
          const allowed = issue.values.map((value) => String(value));
          problems.push(error(file, valuePosition(yaml, doc, path), rule, notAllowed(path, allowed), allowed.length === 1 ? `Write ${list(allowed)}, or delete the key.` : `Write one of ${list(allowed)}.`));
        } else if (issue.code === 'invalid_type' && doc.hasIn(path)) {
          const found = describe(doc.getIn(path));
          problems.push(
            error(
              file,
              valuePosition(yaml, doc, path),
              rule,
              `${capital(label(path))} must be ${expected(issue.expected)}, but this is ${found}.`,
              rule === 'flow-verb' && path.length === 1
                ? `Map each connection to its exact Data list, as in \`${String(path[0])}: {connection-example: [data-order]}\`. Use [] only for a known empty payload.`
                : `Change the value of ${label(path)} to ${expected(issue.expected)}.`,
            ),
          );
        }
        break;
      }
      case 'too_small': {
        if (issue.origin === 'array') {
          if (path[0] === 'states' && issue.minimum === 2) {
            const tags = doc.getIn(path);
            const count = isSeq(tags) && tags.items.length ? 'one tag' : 'no tags';
            problems.push(error(file, valuePosition(yaml, doc, path), rule,
              `${quote(path.join('.'))} has ${count}. It needs at least two distinct tags.`, 'List two or more different tags for this fact.'));
            break;
          }
          const item = itemOf(path);
          const fix = `Give ${label(path)} at least one ${item}${optional(schema, path) ? ', or delete the key' : ''}.`;
          problems.push(error(file, valuePosition(yaml, doc, path), rule, `${capital(label(path))} is an empty list.`, fix));
          break;
        }
        const message =
          issue.origin === 'string'
            ? Number(issue.minimum) <= 1
              ? `${capital(label(path))} is empty.`
              : `${capital(label(path))} is too short: it needs at least ${issue.minimum} characters.`
            : `${capital(label(path))} must be at least ${issue.minimum}.`;
        problems.push(error(file, valuePosition(yaml, doc, path), rule, message, 'Give it a value, as the message says, or leave the key out if it may be.'));
        break;
      }
      case 'too_big': {
        const value: unknown = doc.getIn(path);
        if (issue.origin === 'array') {
          problems.push(error(file, valuePosition(yaml, doc, path), rule, `${capital(label(path))} is too long a list: it may have at most ${issue.maximum}.`, `Take ${itemOf(path)}s out of ${label(path)} until it has at most ${issue.maximum}.`));
          break;
        }
        const message =
          issue.origin === 'string' && typeof value === 'string'
            ? `${capital(label(path))} has ${characters(value)} characters. It may have at most ${issue.maximum}.`
            : `${capital(label(path))} must be at most ${issue.maximum}.`;
        problems.push(error(file, valuePosition(yaml, doc, path), rule, message, 'Shorten it to the limit the message gives.'));
        break;
      }
      default: {
        // A schema that adds its own rule writes the whole message in plain words. An id twice in
        // a list is said here, where the whole path is known: "`a` is in `data` of the first step twice."
        const params = issue.code === 'custom' ? issue.params : undefined;
        const twice = params?.['twice'];
        const says = issue.code === 'invalid_format' && path[0] === 'steps' ? issue.message : params?.['says'];
        const message = typeof twice === 'string' ? `${quote(twice)} is in ${label(path.slice(0, -1))} twice. Keep one.` : typeof says === 'string' ? `${capital(label(path))} ${says}` : issue.message;
        // A fault that has a mend of its own says it: a reserved word, by its fault; a name of another form than its field takes, by its field.
        const mend = typeof params?.['mend'] === 'string' ? params['mend'] : issue.code === 'invalid_format' ? mendOf(schemaAt(schema, path)) : undefined;
        const route = path.at(-1) === 'on' && rule === 'list-unique' && !twice;
        problems.push(error(file, valuePosition(yaml, doc, path), rule, message, mend ?? (route
          ? 'Omit `on` to use default routing, or route an outcome, for example `on: {ok: next}`.'
          : 'Change the value as the message says.')));
      }
    }
    // The field at fault is the first key of the path; a key that is not known names itself.
    if (path.length > 0) for (const problem of problems.slice(first)) problem.field ??= String(path[0]);
  }
  return { problems };
}

/** Keep the raw path for source positions. Only human step numbers skip headings. */
function labelsFor(items: unknown[]): typeof label {
  if (!items.some(isStage)) return label;
  const numbers = new Map(fileSteps(items).map(({ at, index }) => [at, index]));
  return (path) => {
    if (path[0] !== 'steps' || typeof path[1] !== 'number') return label(path);
    const index = numbers.get(path[1]);
    return index === undefined ? 'the stage title' : label(['steps', index, ...path.slice(2)]);
  };
}

/** The metadata of a schema, or of the schema inside its `optional`. */
function metaOf(schema: unknown): FieldMeta | undefined {
  for (let current = schema; current !== undefined; current = defOf(current)?.type === 'optional' ? defOf(current)?.innerType : undefined) {
    const meta = (current as { meta?: () => unknown }).meta?.();
    if (meta !== undefined && meta !== null) return meta as FieldMeta;
    if (defOf(current)?.type !== 'optional') return undefined;
  }
  return undefined;
}

/**
 * The rule of the spec that an issue breaks, from the metadata of the fields on its path: for a
 * key that is `missing` or not known, the `keys` rule of its mapping where it has one; a field
 * above it that covers all under it, but for an item twice in a list; else, for a key that is not
 * known, `unknown-key`; for a fault of text, `string-format`; for an empty list or an item twice,
 * `list-unique`, unless the field owns its list; and for the rest, the field's own rule. A custom
 * fault names its own.
 */
function ruleOf(schema: z.ZodType, issue: z.core.$ZodIssue, missing = false): string {
  const path: Path = issue.path;
  // A needed key that a mapping lacks is the mapping's rule, where it says one: a rule lacks it as `rule-shape`.
  const owner = path.length > 0 ? metaOf(mappingOf(schemaAt(schema, path.slice(0, -1)))) : undefined;
  if (missing && owner?.keys !== undefined) return owner.keys;
  const params = issue.code === 'custom' ? issue.params : undefined;
  let covers: string | undefined;
  for (let length = 0; length <= path.length; length++) {
    const meta = metaOf(schemaAt(schema, path.slice(0, length)));
    if (meta?.covers !== undefined) covers = meta.covers;
  }
  // A rule that covers a field covers the item that stands twice in its list only where it says so itself, by its own code.
  if (covers !== undefined && params?.['code'] !== 'list-unique') return covers;
  const meta = metaOf(schemaAt(schema, path));
  const above = metaOf(schemaAt(schema, path.slice(0, -1)));
  if (typeof params?.['code'] === 'string') {
    const code = params['code'];
    // An item twice in a list that owns its faults is the list's rule.
    if (code === 'list-unique' && above?.own === true && above.rule !== undefined) return above.rule;
    return code;
  }
  switch (issue.code) {
    case 'unrecognized_keys':
      return metaOf(mappingOf(schemaAt(schema, path)))?.keys ?? 'unknown-key';
    case 'invalid_key':
      return metaOf(keyOf(schemaAt(schema, path.slice(0, -1))))?.rule ?? above?.rule ?? 'unknown-key';
    case 'too_small':
    case 'too_big':
      if (issue.origin === 'array') return meta?.own === true || issue.code === 'too_big' ? (meta?.rule ?? 'list-unique') : 'list-unique';
      return meta?.text === true ? 'string-format' : (meta?.rule ?? 'string-format');
    case 'invalid_format':
      return meta?.text === true ? 'string-format' : (meta?.rule ?? 'string-format');
    default:
      return meta?.rule ?? (meta?.text === true ? 'string-format' : undefined) ?? above?.rule ?? 'string-format';
  }
}

/**
 * How a fault of form is mended at a field: by the field's own word; or, where it takes one value
 * or a list of them, by that of the one value, so that `to: Not OK` is mended as `to: [Not OK]` is.
 */
function mendOf(schema: unknown): string | undefined {
  const own = metaOf(schema)?.mend;
  if (own !== undefined) return own;
  const def = defOf(unwrapped(schema)) as (Def & { options?: readonly unknown[] }) | undefined;
  return def?.type === 'union' ? def.options?.map((option) => metaOf(option)?.mend).find((mend) => mend !== undefined) : undefined;
}

/** The schema of the keys of a record. */
function keyOf(schema: unknown): unknown {
  const def = defOf(unwrapped(schema)) as (Def & { keyType?: unknown }) | undefined;
  return def?.type === 'record' ? def.keyType : undefined;
}

function nodeAt(doc: Document, path: Path): unknown {
  return path.length === 0 ? doc.contents : doc.getIn(path, true);
}

/** The place of the value at a path, or of the nearest thing above it that exists. */
function valuePosition(yaml: YamlFile, doc: Document, path: Path): Position {
  for (let length = path.length; length >= 0; length--) {
    const node = nodeAt(doc, path.slice(0, length));
    if (node !== undefined && node !== null) return yaml.at(node);
  }
  return yaml.at(undefined);
}

/** The place of the mapping a missing key should be in. */
function parentPosition(yaml: YamlFile, doc: Document, path: Path): Position {
  return valuePosition(yaml, doc, path.slice(0, -1));
}

/** The words for the first ten places in a list. */
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/** The lists whose items are mappings, and what one item is called. */
/** What an item of a list is called, by the key that holds the list: an id, unless the key holds something else. */
const itemOf = (path: Path): string => {
  const key = path[path.length - 1];
  return (typeof key === 'string' ? (ITEMS[key] ?? (STATE_MAPS.has(key) ? 'state map' : undefined)) : undefined) ?? 'id';
};

const ITEMS: Record<string, string> = { steps: 'step', comments: 'line', given: 'line', assumed: 'line', about: 'address', trigger: 'trigger', init: 'case' };

/**
 * The lists of state maps, any of which may hold: the `when` of a step and of an outcome, the
 * `require` of an ending and the `must` of a rule. An item of one is a state map, and is named in
 * its list, "the second state map in `ends.stopped.require`", so that the ending it is of stays
 * said.
 */
const STATE_MAPS: ReadonlySet<string> = new Set(['when', 'require', 'must']);

/** An item of a list in words: "the third step", or "step 12" past the tenth. */
function nth(index: number, item: string): string {
  const ordinal = ORDINALS[index];
  return ordinal === undefined ? `${item} ${index + 1}` : `the ${ordinal} ${item}`;
}

/**
 * How a path is shown in a message: `name`, or "the second id in `technology`" for an item of a
 * list, a state map in a list of them. Past the tenth an item is named by its number, as in "id 11 in `technology`". Inside an
 * item of such a list, the value is named as people say it: "`flow` of the third step", "the
 * second line of `comments` of the first point". It starts in lowercase; `capital` makes it start a sentence.
 */
export function label(path: Path): string {
  const at = path.findIndex((part, index) => typeof part === 'string' && ITEMS[part] !== undefined && typeof path[index + 1] === 'number');
  if (at >= 0) {
    const item = nth(path[at + 1] as number, ITEMS[path[at] as string] as string);
    const rest = path.slice(at + 2);
    return rest.length === 0 ? item : `${label(rest)} of ${item}`;
  }
  const last = path[path.length - 1];
  if (typeof last !== 'number') return quote(dotted(path));
  const list = quote(dotted(path.slice(0, -1)));
  return `${nth(last, itemOf(path.slice(0, -1)))} in ${list}`;
}

/** A path as a program writes it, and as the rules name a field: `trigger.by`, `via[2]`, `steps[2].flow`. */
export function dotted(path: Path): string {
  let text = '';
  for (const part of path) {
    if (typeof part === 'number') text += `[${part}]`;
    else text += (text === '' ? '' : '.') + String(part);
  }
  return text;
}

/** That the value at a path is not one of the few it may be, and which those are. */
export function notAllowed(path: Path, allowed: readonly string[]): string {
  // A key that takes one value is there or not: "one of" a single word misleads.
  if (allowed.length === 1) return `${capital(label(path))} may only be ${list(allowed)}. Otherwise take the key out.`;
  return `${capital(label(path))} must be one of ${list(allowed)}.`;
}

/** How many characters a text has, counted as the limits on text count them: one for each code point. */
function characters(text: string): number {
  return [...text].length;
}

/** The forms a value of a few may take, in words: "`any` or `none`, or a mapping". */
function formsOf(issue: z.core.$ZodIssue): string {
  const errors = issue.code === 'invalid_union' ? issue.errors : [];
  const forms = errors.flatMap((branch) => {
    const own = branch.find((each) => each.path.length === 0);
    if (own?.code === 'invalid_value') return [own.values.length === 1 ? list(own.values.map(String)) : `one of ${list(own.values.map(String))}`];
    if (own?.code === 'invalid_type') return [expected(own.expected)];
    return [];
  });
  const said = [...new Set(forms)];
  return said.length === 0 ? 'of another form' : said.length === 1 ? (said[0] as string) : `${said.slice(0, -1).join(', ')}, or ${said.at(-1) as string}`;
}

function expected(kind: string): string {
  switch (kind) {
    case 'string':
      return 'text';
    case 'int':
      return 'a whole number';
    case 'number':
      return 'a number';
    case 'boolean':
      return '`true` or `false`';
    case 'array':
      return 'a list';
    case 'object':
    case 'record':
      return 'a mapping';
    default:
      return kind;
  }
}

function describe(value: unknown): string {
  if (value === null || value === undefined) return 'empty';
  if (typeof value === 'string') return 'text';
  if (typeof value === 'number') return Number.isInteger(value) ? 'a whole number' : 'a number that is not whole';
  if (typeof value === 'boolean') return '`true` or `false`';
  // A list comes out of the document as a node of its own, not as an array.
  if (Array.isArray(value) || isSeq(value)) return 'a list';
  return 'a mapping';
}

type Def = { type?: string; innerType?: unknown; element?: unknown };

function defOf(schema: unknown): Def | undefined {
  return (schema as { _zod?: { def?: Def } } | undefined)?._zod?.def;
}

/** A schema without the `optional` around it. */
function unwrapped(schema: unknown): unknown {
  let current = schema;
  while (defOf(current)?.type === 'optional') current = defOf(current)?.innerType;
  return current;
}

/**
 * The faults inside a mapping that stands where a word may stand too, as `via` of a selector:
 * the mapping is held against its own shape, at its place in the file, so that each message
 * names the whole path. None when the shape there is not known.
 */
function mappingIssues(schema: z.ZodType, path: Path, value: unknown): z.core.$ZodIssue[] {
  const mapping = mappingOf(schemaAt(schema, path));
  if (mapping === undefined || path.some((part) => typeof part !== 'string')) return [];
  let wrapped = mapping as z.ZodType;
  for (const part of [...path].reverse()) wrapped = z.object({ [part as string]: wrapped });
  const result = wrapped.safeParse(value);
  return result.success ? [] : result.error.issues;
}

/** The mapping a schema stands for: itself, or the one form of a union that is a mapping. */
function mappingOf(schema: unknown): unknown {
  const plain = unwrapped(schema);
  const def = defOf(plain) as (Def & { options?: unknown[] }) | undefined;
  if (def?.type === 'union') return def.options?.find((option) => shapeOf(unwrapped(option)) !== undefined);
  return shapeOf(plain) !== undefined ? plain : undefined;
}

/** The schema of the value at a path, into mappings, records and lists, with the `optional` around it kept. */
function schemaAt(schema: z.ZodType, path: Path): unknown {
  let current: unknown = schema;
  for (const part of path) {
    current = unwrapped(current);
    if (defOf(current)?.type === 'union') current = typeof part === 'number' ? arrayOf(current) : (mappingOf(current) ?? recordOf(current));
    if (typeof part === 'number') {
      const def = defOf(current);
      if (def?.type !== 'array') return undefined;
      current = def.element;
      continue;
    }
    const def = defOf(current) as (Def & { valueType?: unknown }) | undefined;
    if (def?.type === 'record') {
      current = def.valueType;
      continue;
    }
    const shape = shapeOf(current);
    if (!shape || typeof part !== 'string' || !Object.hasOwn(shape, part)) return undefined;
    current = shape[part];
  }
  return current;
}

/** The one form of a union that is a list. */
function arrayOf(schema: unknown): unknown {
  return (defOf(schema) as (Def & { options?: unknown[] }) | undefined)?.options?.find((option) => defOf(unwrapped(option))?.type === 'array');
}

/** The one form of a union that is a record. */
function recordOf(schema: unknown): unknown {
  return (defOf(schema) as (Def & { options?: unknown[] }) | undefined)?.options?.find((option) => defOf(unwrapped(option))?.type === 'record');
}

/** The keys a mapping may have, when the schema at that path is a plain object. */
export function knownKeys(schema: z.ZodType, path: Path, kind?: unknown): string[] {
  const branch = unwrapped(schemaAt(schema, path));
  const options = (defOf(branch) as { options?: unknown[] } | undefined)?.options;
  const selected = typeof kind === 'string' && options?.find((option) => (shapeOf(option)?.kind as { value?: string } | undefined)?.value === kind);
  const shape = shapeOf(selected || mappingOf(branch));
  return shape ? Object.keys(shape) : [];
}

/** The definition, in words, that the schema gives the key at a path; none when it gives none. */
function definitionOf(schema: z.ZodType, path: Path): string | undefined {
  const description = (schemaAt(schema, path) as { description?: unknown } | undefined)?.description;
  return typeof description === 'string' && description !== '' ? description : undefined;
}

/** True when the key at a path may be left out. */
function optional(schema: z.ZodType, path: Path): boolean {
  return defOf(schemaAt(schema, path))?.type === 'optional';
}

function shapeOf(schema: unknown): Record<string, unknown> | undefined {
  if (typeof schema !== 'object' || schema === null || !('shape' in schema)) return undefined;
  const shape = (schema as { shape: unknown }).shape;
  return typeof shape === 'object' && shape !== null ? (shape as Record<string, unknown>) : undefined;
}

export type { YAMLMap };
