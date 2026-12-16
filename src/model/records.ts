import { z } from 'zod';
import { CONTEXT_TARGETS, VERBS, STORE_VERBS } from './folders.ts';
import { ID, ID_MAX, idProblem } from './id.ts';
import { canonical } from './mark.ts';
import { capital, quote } from './problem.ts';
import { label } from './shape.ts';

/**
 * The model records, one shape for each folder, and the marker: the one definition
 * of what a file may hold, as `spec/` says it. The check holds each file against its shape, and
 * `npm run schema` writes the shapes as JSON Schema.
 *
 * Each field carries in its metadata the rule of the spec that a fault of it breaks: `rule` for a
 * key that is missing or a value of the wrong kind; `text` where a fault of the text itself is
 * `string-format`; `covers` where every fault at or under the field is that rule's, as a state
 * map's are `state-ref`; `own` where a list's own faults, empty or twice, are the field's rule
 * and not `list-unique`. A record's own key that is not known is `unknown-key`.
 */

export const NAME_MAX = 100;
export const DESCRIPTION_MAX = 2000;
export const SENTENCE_MAX = 200;
export const LINE_MAX = 300;
export const PROMPT_MAX = 4000;
export const FINDING_MAX = 500;
export const URL_MAX = 200;
export const TAG_MAX = 40;
/** The most lines of `given`, of `assumed`, and the most addresses of a point. */
export const GIVEN_MAX = 15;
export const ABOUT_MAX = 3;

export const APP_KINDS = ['service', 'worker', 'proxy', 'browser', 'mobile', 'desktop', 'cli', 'function', 'job'] as const;
export const STORE_KINDS = ['database', 'kv', 'broker', 'files', 'search'] as const;
export const RESOURCE_KINDS = ['table', 'topic', 'stream', 'queue', 'keyspace', 'lock', 'blob', 'index'] as const;
export const ACCESS = ['read', 'write', 'read-write'] as const;
export const RULE_KINDS = ['shape', 'way', 'place', 'state', 'end'] as const;

/** A tag: a word of the model, a group or a state, an outcome, an ending or a step. */
export const TAG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
/** Words that other YAML readers read as a boolean or as nothing, and `unset`, the state of a fact nothing has set. */
export const RESERVED: ReadonlySet<string> = new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off', 'y', 'n', 'unset']);
export const isTag = (value: unknown): value is string => typeof value === 'string' && value.length <= TAG_MAX && TAG.test(value) && !RESERVED.has(value);

/**
 * What the metadata of a field says of its rule, beside its words. `keys`, on a mapping, is the
 * rule that a key it does not know, or a needed key it lacks, breaks, where that is not `unknown-key`
 * and the key's own rule.
 */
export type FieldMeta = { rule?: string; text?: true; covers?: string; own?: true; keys?: string; description?: string; mend?: string };

const LINE_BREAK = /[\n\r\u0085\u2028\u2029]/;

/**
 * The value a message is about, in words that start a sentence: "`name`", or "`name` of the third
 * step". The key of a mapping has no path of its own: it is said by the word that was written,
 * and one written as `""` as an empty name.
 */
const subject = (path: readonly PropertyKey[] | undefined, field: string, written?: unknown): string =>
  capital(path !== undefined && path.length > 0 ? label(path) : typeof written !== 'string' ? quote(field) : written === '' ? 'an empty name' : quote(written));

/** The checker supplies the subject of a step's format error once it knows which items are headings. */
const formatFault = (path: readonly PropertyKey[] | undefined, field: string, says: string, written?: unknown): string =>
  path?.[0] === 'steps' ? says : `${subject(path, field, written)} ${says}`;

/** What a YAML reader may take each reserved word for; `unset` is seefore's own word, and no YAML reader's. */
const TAKEN_FOR: Readonly<Record<string, string>> = { true: 'true', yes: 'true', on: 'true', y: 'true', false: 'false', no: 'false', off: 'false', n: 'false', null: 'nothing' };

/** Why a reserved word is no name, by the word: "`off` is a word that a YAML reader may take for false, not for text: it cannot be a name." */
const reservedSays = (word: string): string =>
  word === 'unset'
    ? '`unset` is the state of a fact that nothing has set yet: it cannot be a name.'
    : `${quote(word)} is a word that a YAML reader may take for ${Object.hasOwn(TAKEN_FOR, word) ? (TAKEN_FOR[word] as string) : 'another value'}, not for text: it cannot be a name.`;

/** How a reserved word is mended, and a name of another form than a tag's: said with the fault, where a key or a value has it. */
const RESERVED_MEND = 'Pick another name. The word is refused in quotes too, so that the file reads the same with every YAML reader.';
const UNSET_MEND = 'Pick another name: `unset` is the word for a fact that nothing has set, in a condition.';
const TAG_MEND = 'Rename it: lowercase words of letters and digits joined by hyphens, a letter first.';

/**
 * Text with no space at either end and, where `oneLine`, no line break; 1 to `max` characters.
 * `check` adds what the field itself asks, as a custom fault with its code. The fault says what
 * is wrong after the field's label, which `checkShape` puts before it.
 */
function text(field: string, max: number, oneLine: boolean, check?: (value: string) => { says: string; code: string } | undefined) {
  return z
    .string()
    .min(1, { error: (issue) => `${subject(issue.path, field)} is empty.` })
    .max(max)
    .superRefine((value, context) => {
      const says = !/\S/.test(value)
        ? 'is empty.'
        : oneLine && LINE_BREAK.test(value)
          ? 'must be on one line. A text that is folded with `>-` is one line.'
          : value !== value.trim()
            ? 'starts or ends with a space. Take the space off.'
            : undefined;
      if (says !== undefined) context.addIssue({ code: 'custom', message: says, params: { code: 'string-format', says } });
      else {
        const own = check?.(value);
        if (own !== undefined) context.addIssue({ code: 'custom', message: own.says, params: { code: own.code, says: own.says } });
      }
    });
}

const line = (field: string, max: number, meta: FieldMeta, check?: Parameters<typeof text>[3]) => text(field, max, true, check).meta({ text: true, ...meta });
const prose = (field: string, max: number, meta: FieldMeta) => text(field, max, false).meta({ text: true, ...meta });

const Description = prose('description', DESCRIPTION_MAX, { description: 'What it is, in 1 to 2,000 characters. Its first sentence says what the thing is.' });

/** One id, held by `rule` when it is not one. */
function ref(rule: string, holds: string) {
  return z
    .string()
    .max(ID_MAX)
    .regex(ID, {
      error: (issue) => {
        const value = String(issue.input);
        const how = /\s/.test(value) ? 'An id has no spaces: it is the name of a file, without `.yaml`.' : idProblem(value);
        return formatFault(issue.path, 'id', `${holds} ${how ?? ''}`.trim());
      },
    })
    .meta({ rule, description: holds });
}

/**
 * The custom fault of an item that stands twice in a list, said where the whole path is known: a
 * word by itself, a mapping as the same as one before it.
 */
function unique(code?: string) {
  return (list: readonly unknown[], context: { addIssue: (issue: { code: 'custom'; path: number[]; message: string; params: Record<string, string> }) => void }): void => {
    const seen = new Set<string>();
    list.forEach((item, index) => {
      // With the keys of each mapping in order: two mappings that say the same are one item, whatever the order they say it in.
      const key = canonical(item);
      const word = typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean';
      if (seen.has(key))
        context.addIssue({
          code: 'custom',
          path: [index],
          message: word ? `${quote(String(item))} is in the list twice. Keep one.` : 'is the same as an item before it. Keep one.',
          params: { ...(word ? { twice: String(item) } : { says: 'is the same as an item before it. Keep one.' }), code: code ?? 'list-unique' },
        });
      seen.add(key);
    });
  };
}

/** One id, or a list of ids with none twice. */
function refs(rule: string, holds: string, own = false) {
  const one = ref(rule, holds);
  return z.union([one, z.array(one).min(1).superRefine(unique(own ? rule : undefined))]).meta({ rule, description: holds, ...(own ? { own: true as const } : {}) });
}

/** A tag, held by `rule`, or by `covers` of a field above it; `description` where it is a key of its own. */
function tag(rule: string, description?: string) {
  return z
    .string()
    .max(TAG_MAX)
    .regex(TAG, { error: (issue) => formatFault(issue.path, 'tag', 'is no tag: lowercase words of letters and digits joined by hyphens, a letter first.', issue.input) })
    .refine((value) => value !== 'unset', { error: (issue) => reservedSays(String(issue.input)), params: { mend: UNSET_MEND } })
    .refine((value) => value === 'unset' || !RESERVED.has(value), { error: (issue) => reservedSays(String(issue.input)), params: { mend: RESERVED_MEND } })
    .meta({ rule, mend: TAG_MEND, ...(description !== undefined ? { description } : {}) });
}

/** A mapping that holds one key at least. */
function nonEmpty<T extends z.ZodType>(schema: T, code: string): T {
  const says = 'is an empty mapping. Leave the key out, or give it one key at least.';
  // Held only on a mapping with no fault of its own: one whose every key is unknown is not told as empty too.
  return schema.refine((value) => typeof value !== 'object' || value === null || Object.keys(value).length > 0, { error: says, params: { code, says }, when: (payload) => payload.issues.length === 0 }) as unknown as T;
}

/**
 * A state map: `{<data id>: {<group>: <tag>}}`. A tag may be a list, any of them, or `unset`,
 * unless the map is `exact`. Its form is held here; whether its Data, groups and tags are there
 * is held by `state-ref` against the model.
 */
function stateMap(exact: boolean) {
  const value = exact ? z.string() : z.union([z.string(), z.array(z.string()).min(1).superRefine(unique())]);
  return nonEmpty(z.record(z.string(), nonEmpty(z.record(z.string(), value), 'state-ref')), 'state-ref').meta({
    covers: 'state-ref',
    description: exact ? 'An exact state map: Data id to group to one tag.' : 'A state map: Data id to group to a tag, a list of tags (any of them), or `unset`.',
  });
}

/** A state map, or a list of them with none twice: the faults of either are `state-ref`, but for one that stands twice. */
function stateMaps(description: string) {
  return z.union([stateMap(false), z.array(stateMap(false)).min(1).superRefine(unique())]).meta({ rule: 'state-ref', covers: 'state-ref', description });
}

const Name = (rule: string) => line('name', NAME_MAX, { rule, description: 'What people call it: one line of 1 to 100 characters.' });

/** The marker of a model: its format and its name. */
export const MarkerSchema = z
  .strictObject({
    format: z.literal(3).meta({ rule: 'marker-format', description: 'The model format. Use 3.' }),
    name: line('name', NAME_MAX, { rule: 'marker-format', description: 'The name of the model, one line of 1 to 100 characters.' }),
  })
  .meta({ description: 'The marker at the top of a model: `format: 3` and the name of the model.' });

export const FeatureSchema = z
  .strictObject({ name: Name('feature-name'), description: Description.optional() })
  .meta({ description: 'A thing the software does for somebody, under the name its own people use for it.' });

export const SystemSchema = z
  .strictObject({
    name: Name('system-name'),
    description: Description.optional(),
    external: z.literal(true).meta({ rule: 'system-external', description: '`true` if outside our control, and then it may act in a flow of its own, by one `send`; left out for a system of ours, which acts by its apps.' }).optional(),
  })
  .meta({ description: 'Software seen as one whole, ours or outside (C4 Software System). An outside one may act in a flow of its own.' });

export const PersonSchema = z
  .strictObject({ name: Name('person-name'), description: Description.optional() })
  .meta({ description: 'A role of person who uses or runs the software (C4 Person). A person may act in a flow of their own, by one `send`.' });

const Technology = refs('tech-ref', 'The ids of the records of technologies/ it is built with, or the protocol it carries.');

export const AppSchema = z
  .strictObject({
    name: Name('app-name'),
    in: ref('app-in', 'The system it is in, directly or through a group of that system.'),
    kind: z.enum(APP_KINDS).meta({ rule: 'app-kind', description: `How it runs: ${APP_KINDS.join(', ')}.` }),
    technology: Technology.optional(),
    repository: ref('app-repository', 'The id of the record of repositories/ that holds its code.').optional(),
    description: Description.optional(),
  })
  .meta({ description: 'A unit that runs, deployed or scaled apart from the rest (C4 Container).' });

export const GroupSchema = z
  .strictObject({
    name: Name('group-name'),
    in: ref('group-in', 'One system or app. An app in a system group can have groups of its own.'),
    description: Description.optional(),
  })
  .meta({ description: 'A named boundary. Members name it in `in`. A system group holds apps and stores, an app group holds components and private stores. A group never acts or connects.' });

export const ComponentSchema = z
  .strictObject({
    name: Name('component-name'),
    in: refs('component-in', 'An app or a group of that app, or a list of these. Name each host app only once.'),
    technology: Technology.optional(),
    description: Description.optional(),
  })
  .meta({ description: 'A module or responsibility inside one or more apps (C4 Component).' });

export const StoreSchema = z
  .strictObject({
    name: Name('store-name'),
    in: ref('store-in', 'The system or app it is in, directly or through a group of that owner.'),
    kind: z.enum(STORE_KINDS).meta({ rule: 'store-kind', description: `What it keeps: ${STORE_KINDS.join(', ')}.` }),
    technology: Technology.optional(),
    description: Description.optional(),
  })
  .meta({ description: 'Data or messages kept, in a system or private to one app (C4 Container).' });

export const ResourceSchema = z
  .strictObject({
    name: Name('resource-name'),
    in: ref('resource-in', 'The id of the store it is in.'),
    kind: z.enum(RESOURCE_KINDS).meta({ rule: 'resource-kind', description: `What it is, by the interface its actor uses: ${RESOURCE_KINDS.join(', ')}.` }),
    description: Description.optional(),
  })
  .meta({ description: 'A table, topic, stream, queue, keyspace, lock, blob group or search index inside a store.' });

export const ConnectionSchema = z
  .strictObject({
    from: ref('connection-ends', 'The id of the one that acts: a person, a system, an app, a store or a component.'),
    to: ref('connection-ends', 'The id of the one acted on: a person, a system, an app, a store, a component or a resource.'),
    via: refs('connection-via', 'The ids of the systems, apps or components it passes, nearest to `from` first.', true).optional(),
    name: line('name', NAME_MAX, { description: `The label of its arrow, verb first, one line of 1 to ${NAME_MAX} characters.` }).optional(),
    access: z.enum(ACCESS).meta({ rule: 'connection-access', description: 'What it does to a store or a resource: read, write or read-write.' }).optional(),
    technology: Technology.optional(),
    data: z.union([ref('connection-data', 'A Data id.'), payload('connection-data')])
      .meta({ rule: 'connection-data', description: 'Allowed Data in either direction. Omit for any, use [] for none. This list never supplies a payload.' }).optional(),
    description: Description.optional(),
  })
  .meta({ description: 'One thing acting on another along one route (C4 Relationship).' });

export const TechnologySchema = z
  .strictObject({ name: Name('tech-name'), description: Description.optional() })
  .meta({ description: 'A language, runtime, framework, product, protocol or format.' });

export const DataSchema = z
  .strictObject({
    name: Name('data-name'),
    description: Description.optional(),
    states: nonEmpty(
      z.record(
        tag('data-states'),
        z
          .array(tag('data-states'))
          .min(2, { error: 'A group has two tags at least.' })
          .superRefine(unique('data-states')),
      ),
      'data-states',
    )
      .meta({ covers: 'data-states', description: 'The facts a scenario tracks: group to a list of two tags or more.' })
      .optional(),
  })
  .meta({ description: 'A thing a flow carries or changes, with the facts a scenario tracks about it.' });

const Outcome = z
  .strictObject({
    name: line('name', NAME_MAX, { rule: 'outcome-name', description: `A distinct caption for this result, one line of 1 to ${NAME_MAX} characters.` }),
    when: stateMaps('When the result is offered: a state map, or a list of them, any of which may hold.').optional(),
    set: stateMap(true).optional(),
    reply: z.union([z.literal('later'), payload('flow-outcomes')]).meta({
      covers: 'flow-outcomes', description: 'On a successful send, list only the returned Data or use later for a separate reply. Omission returns nothing.',
    }).optional(),
  })
  .meta({ description: 'One result of a flow: its caption, when it is offered, and what it sets.' });

// Only these positions allow an empty list. Elsewhere the ordinary nonempty list rule stands.
function payload(rule: string) {
  return z.array(ref(rule, 'A Data id.')).superRefine(unique(rule)).meta({ covers: rule, uniqueItems: true });
}

const operation = (description: string, single = false) => nonEmpty(z.record(ref('flow-verb', 'A connection id.'), payload('flow-data')), 'flow-verb')
  .meta({ rule: 'flow-verb', minProperties: 1, ...(single && { maxProperties: 1 }), description }).optional();

export const FlowSchema = z.strictObject({
  name: Name('flow-name'),
  description: Description.optional(),
  at: ref('flow-at', 'The app or component that acts, a person, or a system marked `external: true`. An outside actor must use `send` as its only verb.'),
  send: operation('One connection mapped to the request Data. Use [] for a call without a body.', true),
  reply: operation('One open connection mapped to the response Data. Use [] to close it without a body.', true),
  ...Object.fromEntries(STORE_VERBS.map((verb) => [verb, operation(`For each connection, list the Data to ${verb}. Store operations commit together on ok or ok-*.`)])),
  outcomes: nonEmpty(z.record(tag('flow-outcomes'), Outcome), 'flow-outcomes').meta({ rule: 'flow-outcomes', description: 'Each result by its tag. Omit for a single `ok`. Reserve `exhausted` for routing retries.' }).optional(),
}).meta({ description: 'One decision, send, reply or transaction. Each operation names its own payload. Only `ok` and `ok-*` go on by default. Every chosen result applies its `set`.' });

const Trigger = z
  .strictObject({
    name: line('name', SENTENCE_MAX, { rule: 'trigger-form', description: `The start as one sentence on one line of 1 to ${SENTENCE_MAX} characters.` }),
    by: ref('trigger-form', 'The id of the person, app or system that starts it; left out where the first step is a flow of someone outside.').optional(),
    over: ref('trigger-form', 'The id of the connection it comes over; left out where the first step is a flow of someone outside.').optional(),
    data: refs('trigger-form', 'Only these Data arrive. Omission brings nothing. A trigger never opens a call.').optional(),
  })
  .meta({ rule: 'trigger-form', keys: 'trigger-form', description: 'What starts a journey: who or what comes, and with what.' });

const Step = z
  .strictObject({
    stage: line('stage', NAME_MAX, {
      rule: 'stage-form',
      description: 'A heading on one line of 1 to 100 characters. Write it alone before a flow or a scenario call. It labels the steps up to the next heading or the end, even if the first is skipped. Leave it out of hidden scenarios.',
    }).optional(),
    flow: ref('scenario-steps', 'The id of the flow of the step. A step names one flow, or one scenario in its place.').optional(),
    scenario: ref(
      'step-form',
      "In place of `flow`: the id of a scenario the step enters. Its steps are walked here, with the facts as they are, and each of its endings comes back to this step, which routes it in `on`. A step with no `id` takes the scenario's.",
    ).optional(),
    id: tag('step-id', 'Its own id, needed where one flow is in two steps; left out, the id of its flow.').optional(),
    in: ref('step-host', 'Required only for a flow at a component in several apps. Name the app that runs it here. Omit in every other case.').optional(),
    when: stateMaps('The condition of the step: a state map, or a list of them, any of which may hold. The step is skipped unless it holds.').optional(),
    on: nonEmpty(z.record(tag('route-outcome'), z.string().meta({ rule: 'route-target' })), 'list-unique')
      .meta({
        rule: 'route-target',
        description:
          'Outcome to an ending, `next`, `retry` or `review`; and beside a `retry`, `exhausted`, where the step goes once the tries are used up: an ending, `next` or `review`. At a step that enters a scenario: each ending of that scenario to an ending, `next` or `review`.',
      })
      .optional(),
  })
  .meta({ description: 'A stage heading, or a step with its flow or scenario, condition and routes.' });

const Ending = z
  .strictObject({
    name: line('name', SENTENCE_MAX, { rule: 'ending-form', description: `The ending as one sentence on one line of 1 to ${SENTENCE_MAX} characters.` }),
    require: stateMaps('What must hold there: a state map, or a list of them, any of which may hold.').optional(),
    unchanged: refs('ending-form', 'The Data whose facts must all match their values at scenario entry. This compares the two states. A write in between can go undetected.').optional(),
  })
  .meta({ description: 'One ending of a scenario: its sentence, and what must hold there.' });

/** The keys of a scenario, in the order of its file. */
const SCENARIO_KEYS = {
  name: Name('scenario-name'),
  description: Description.optional(),
  hidden: z
    .literal(true)
    .meta({ rule: 'hidden-form', description: '`true` for a scenario that is only entered from other scenarios: it has no start of its own, so no `feature`, `trigger` or `init`, and is walked only inside the journeys that enter it.' })
    .optional(),
  feature: ref('scenario-feature', 'The id of the feature the journey is for.'),
  trigger: z.union([Trigger, z.array(Trigger).min(1).superRefine(unique())]).meta({ rule: 'trigger-form' }).optional(),
  init: stateMaps('Facts set at the start, or a list of such cases.').optional(),
  steps: z
    .array(z.union([ref('scenario-steps', 'The id of a flow.'), Step]).meta({ rule: 'scenario-steps' }))
    .min(1)
    .meta({ rule: 'scenario-steps', own: true, description: 'List flows by id or write out each flow or call. A stage heading groups steps without changing the walk.' }),
  ends: nonEmpty(z.record(tag('ending-form'), Ending), 'list-unique').meta({ rule: 'ending-form', description: 'Each ending by its tag. The names `next`, `retry`, `review` and `exhausted` are reserved.' }).optional(),
};
const SCENARIO_SAYS = 'One journey: what starts it, flows in order, each under a condition, and how it ends.';

/** A scenario, as the schema and the guide give it: `feature` is needed, but not with `hidden`. */
export const ScenarioSchema = z
  .strictObject({ ...SCENARIO_KEYS, feature: ref('scenario-feature', 'The id of the feature the journey is for; needed, but not with `hidden`.').optional() })
  .meta({ description: SCENARIO_SAYS });

/** A scenario that is not hidden, as the check holds it: it needs its `feature`. */
const StartedSchema = z.strictObject(SCENARIO_KEYS).meta({ description: SCENARIO_SAYS });

export const RepositorySchema = z
  .strictObject({
    name: line('name', NAME_MAX, { rule: 'repo-name', description: `The folder name of a plain clone, one line of 1 to ${NAME_MAX} characters. Avoid slashes, backslashes, colons, control characters and the names \`.\` and \`..\`.` }, (value) =>
      value === '.' || value === '..' || /[/\\:\u0000-\u001f]/.test(value)
        ? { code: 'repo-name', says: 'is no name of the folder a clone makes: it holds no `/`, `\\`, `:` or control character, and is not `.` or `..`.' }
        : undefined,
    ),
    description: Description.optional(),
    url: line('url', URL_MAX, { rule: 'repo-url', description: `The clone address, 1 to ${URL_MAX} characters without spaces. Start with \`https://\`, \`http://\`, \`ssh://\` or \`git://\`, or use \`user@host:path\`.` }, (value) =>
      /\s/.test(value) || !/^(?:https?:\/\/|ssh:\/\/|git:\/\/|[^\s:/\\@]+@[^\s:/\\@]+:)\S+$/.test(value)
        ? { code: 'repo-url', says: 'is no address a clone takes: it begins with `https://`, `http://`, `ssh://` or `git://`, or has the form `user@host:path`, with no space.' }
        : undefined,
    ).optional(),
  })
  .meta({ description: 'A repository that holds code or deploy files of the system.' });

// ---- the rules: the five kinds, each with its keys, as `spec/types/rule*.md` say

export type RuleKind = (typeof RULE_KINDS)[number];

/** The folders of things, and the kinds a thing gives itself. */
const THING_FOLDERS = ['people', 'systems', 'apps', 'components', 'stores', 'resources'] as const;
const OWN_KINDS = [...APP_KINDS, ...STORE_KINDS, ...RESOURCE_KINDS] as const;
/** What a selector's `kind` names: a folder of things or of connections, or a record's own kind. */
export const SELECTOR_KINDS = [...THING_FOLDERS, 'connections', ...OWN_KINDS] as const;
/** What a pick's `kind` names: the same but `connections`, since a way starts, ends and passes at things alone. */
export const PICK_KINDS = [...THING_FOLDERS, ...OWN_KINDS] as const;

/**
 * What a key of a rule holds: a selector of `rule-shape.md`; a pick of `rule-way.md`; `true`; ids
 * of Data or of places; verbs; the fact of a rule of state; tags of its group; a state map; or a
 * state map or a list of them.
 */
export type Holds = 'selector' | 'pick' | 'true' | 'data' | 'places' | 'verbs' | 'fact' | 'tags' | 'state' | 'states';

/**
 * The keys of each kind of rule beside `kind`, `name`, `description` and `debt`, in the order a
 * rule's file gives them: what each holds, what it says, and whether it is needed. This table is
 * the one place that says them; the shapes below are made from it.
 */
export const RULE_KEYS: Readonly<Record<RuleKind, Readonly<Record<string, { holds: Holds; says: string; needed?: true }>>>> = {
  shape: {
    never: { holds: 'selector', says: 'Nothing it chooses may be in the model.' },
    each: { holds: 'selector', says: 'Each record it chooses must match `must`; with `must`, in place of `never`.' },
    must: { holds: 'selector', says: 'What each record `each` chooses must match.' },
  },
  way: {
    from: { holds: 'pick', says: 'Where a way starts; left out, any thing. One end at least is named.' },
    to: { holds: 'pick', says: 'Where a way ends; left out, any thing.' },
    through: { holds: 'pick', says: 'The demand: each such way passes one of these.' },
    never: { holds: 'true', says: 'Or the demand `true`: there is no such way.' },
  },
  place: {
    data: { holds: 'data', says: 'The ids of the Data it is about; left out, anything that arrives.' },
    at: { holds: 'places', says: 'Choose one kind of place. Groups are parts like apps, systems and components. For writes, name stores or resources. For transit, name connections.' },
    outside: { holds: 'places', says: 'Or: every place of that kind that is none of these, nor inside one.' },
    by: { holds: 'verbs', says: 'Restrict to send, reply, create, read, update or delete. A reply is judged separately from its request.' },
    must: { holds: 'states', says: 'The demand: a state map that must hold on arrival, or a list of them, any of which.' },
    never: { holds: 'true', says: 'Or the demand `true`: the thing may not be there at all.' },
  },
  state: {
    change: { holds: 'fact', says: 'The fact, as `{<data id>: <group>}`.', needed: true },
    to: { holds: 'tags', says: 'Only changes to these tags of the group.' },
    at: { holds: 'places', says: 'Only changes here, at people, apps, systems, components, groups, stores, resources or connections. In a store a fact changes only by a write that ends `ok`.' },
    outside: { holds: 'places', says: 'Or: only changes that happen nowhere here.' },
    after: { holds: 'state', says: 'Only once this state map has held.' },
    must: { holds: 'states', says: 'The demand: a state map that must hold just before the change, or a list of them.' },
    never: { holds: 'true', says: 'Or the demand `true`: such a change may not happen.' },
  },
  end: {
    after: { holds: 'state', says: 'Only journeys in which this state map has held.' },
    must: { holds: 'states', says: 'The demand: a state map that must hold at the ending, or a list of them.', needed: true },
  },
};

/** What each kind of rule is, in a sentence. */
const KIND_SAYS: Readonly<Record<RuleKind, string>> = {
  shape: 'Nothing a selector chooses is in the model, or each record one chooses matches a second.',
  way: 'No way leads from what `from` picks to what `to` picks, or each such way passes `through`.',
  place: 'A thing arrives at a place, or outside it, only in a state that `must` allows, or never.',
  state: 'A fact changes only while `must` holds, or never: to these tags, at that place, after that.',
  end: 'No journey ends at an ending its scenario declares unless `must` holds there.',
};

/** A key of a rule that the check holds against the model, as `rule-ref` and `rule-shape` say: here only its form. */
const anId = (description: string) => z.string().meta({ rule: 'rule-shape', description });
/** One id or a list of ids, none twice. */
const someIds = (description: string) => z.union([z.string(), z.array(z.string()).min(1).superRefine(unique())]).meta({ rule: 'rule-shape', description });
/** One of a few words, or a list of them, none twice. */
const someOf = <const V extends readonly [string, ...string[]]>(values: V, description: string) =>
  z.union([z.enum(values), z.array(z.enum(values)).min(1).superRefine(unique())]).meta({ rule: 'rule-shape', description });
/** `any` and `none` ask whether a record has the key at all. */
const ANY_NONE = ['any', 'none'] as const;
/** Each of the two words stands alone: in a list it would match nothing, so it is told at its place there. */
function alone(list: readonly unknown[], context: { addIssue: (issue: { code: 'custom'; path: number[]; message: string; params: Record<string, string> }) => void }): void {
  list.forEach((item, index) => {
    if (item !== 'any' && item !== 'none') return;
    const says = `is ${quote(item)}: \`any\` and \`none\` stand alone, never in a list.`;
    context.addIssue({ code: 'custom', path: [index], message: says, params: { says, code: 'rule-shape' } });
  });
}
/** One id or a list of ids, none twice; or `any` or `none`, alone. */
const someIdsOrWord = (description: string) => z.union([z.string(), z.array(z.string()).min(1).superRefine(unique()).superRefine(alone)]).meta({ rule: 'rule-shape', description });
/** One of a few words or a list of them, none twice; or `any` or `none`, alone. */
const someOfOrWord = <const V extends readonly [string, ...string[]]>(values: V, description: string) =>
  z.union([z.enum([...values, ...ANY_NONE]), z.array(z.enum(values)).min(1).superRefine(unique())]).meta({ rule: 'rule-shape', description });

/**
 * A selector of `spec/types/rule-shape.md`: every key given must hold. `not`, `from` and `to` hold
 * a selector; `via` and `connection` a selector, `any` or `none`.
 */
export const SelectorSchema: z.ZodType = nonEmpty(
  z.strictObject({
    id: someIds('This record, or one of these.').optional(),
    kind: someOf(SELECTOR_KINDS, "A folder, as `apps` or `people`, or a record's own kind, as `service` or `table`.").optional(),
    within: anId('This thing and its contents, or the members of a group at any depth. Use `within` for a group.').optional(),
    get not(): z.ZodType {
      return SelectorSchema.meta({ rule: 'rule-shape', description: 'What the selector given here does not choose.' }).optional();
    },
    external: z.boolean().meta({ rule: 'rule-shape', description: '`true`: an outside system, or a thing in one; `false`: a thing of ours.' }).optional(),
    technology: someIdsOrWord('A thing or a connection with one of these technologies; or `any`, `none`.').optional(),
    access: someOfOrWord(ACCESS, 'A connection with this access; or `any`, `none`.').optional(),
    get from(): z.ZodType {
      return SelectorSchema.meta({ rule: 'rule-shape', description: 'A connection whose `from` it chooses.' }).optional();
    },
    get to(): z.ZodType {
      return SelectorSchema.meta({ rule: 'rule-shape', description: 'A connection whose `to` it chooses.' }).optional();
    },
    get via(): z.ZodType {
      return z.union([z.enum(ANY_NONE), SelectorSchema]).meta({ rule: 'rule-shape', description: 'A connection with such a hop; or `any`, `none`.' }).optional();
    },
    data: someIdsOrWord('A connection that can carry this Data: it lists it, or lists none; or `any`, `none`.').optional(),
    get connection(): z.ZodType {
      return z.union([z.enum(ANY_NONE), SelectorSchema]).meta({ rule: 'rule-shape', description: 'A thing at the open end of a connection it chooses; or `any`, `none`: a thing with a connection at it, or with none.' }).optional();
    },
  }),
  'list-unique',
).meta({ keys: 'rule-shape', description: 'A selector: every key given must hold; a list means any of its items.' });

/** The selector a pick of `spec/types/rule-way.md` may be: `id`, `kind`, `within`, `not` and `external` alone. */
export const PickSchema: z.ZodType = nonEmpty(
  z.strictObject({
    id: someIds('This thing, or one of these.').optional(),
    kind: someOf(PICK_KINDS, "A folder of things, as `apps` or `people`, or a thing's own kind, as `service` or `table`.").optional(),
    within: anId('This thing and its contents, or the members of a group at any depth. Use `within` for a group.').optional(),
    get not(): z.ZodType {
      return PickSchema.meta({
        rule: 'rule-shape',
        description: 'Excludes what the nested selector matches. `not: {id: system-shop}` excludes only the system. `not: {within: system-shop}` excludes the system and everything inside it.',
      }).optional();
    },
    external: z.boolean().meta({ rule: 'rule-shape', description: '`true`: an outside system, or a thing in one; `false`: a thing of ours.' }).optional(),
  }),
  'list-unique',
).meta({
  keys: 'rule-shape',
  description: 'A pick: an id, a list of ids, or a selector of `id`, `kind`, `within`, `not` and `external` alone. It includes each selected thing and everything inside it, except what `not` excludes. A group ID alone or in a list picks its members. In a selector use `within` for a group.',
});

/** The shape of a key of a rule, by what it holds. */
function ruleKey(holds: Holds, says: string): z.ZodType {
  switch (holds) {
    case 'selector':
      return SelectorSchema.meta({ rule: 'rule-shape', description: says });
    case 'pick':
      return z.union([z.string(), z.array(z.string()).min(1).superRefine(unique()), PickSchema]).meta({ rule: 'rule-shape', description: says });
    case 'true':
      return z.literal(true).meta({ rule: 'rule-shape', description: says });
    case 'data':
    case 'places':
      return someIds(says);
    case 'verbs':
      return someOf(VERBS, says);
    case 'fact':
      return z.record(z.string(), z.string()).meta({ covers: 'rule-shape', description: says });
    case 'tags':
      return z.union([tag('rule-shape'), z.array(tag('rule-shape')).min(1).superRefine(unique())]).meta({ rule: 'rule-shape', description: says });
    case 'state':
      return stateMap(false).meta({ description: says });
    case 'states':
      return stateMaps(says);
  }
}

/** The keys every rule has, beside those of its kind. */
const RULE_NAME = line('name', SENTENCE_MAX, { rule: 'rule-shape', description: 'The rule as one sentence.' });
const RULE_DEBT = refs('rule-ref', 'The ids of the records that break the rule and stand for now: of the kind its kind names.').optional();
const RULE_KIND = z.enum(RULE_KINDS).meta({ rule: 'rule-shape', description: `The kind of rule: ${RULE_KINDS.join(', ')}. Its other keys are those of its kind.` });

/** The shape of a rule of each kind: the keys all rules have, then those of its kind; a key of another kind is `rule-shape`. */
export const RULE_SHAPES: Readonly<Record<RuleKind, z.ZodObject>> = Object.fromEntries(
  RULE_KINDS.map((kind) => [
    kind,
    z
      .strictObject({
        kind: z.literal(kind).meta({ rule: 'rule-shape', description: RULE_KIND.description as string }),
        name: RULE_NAME,
        description: Description.optional(),
        ...Object.fromEntries(Object.entries(RULE_KEYS[kind]).map(([key, { holds, says, needed }]) => [key, needed === true ? ruleKey(holds, says) : ruleKey(holds, says).optional()])),
        debt: RULE_DEBT,
      })
      .meta({ keys: 'rule-shape', description: KIND_SAYS[kind] }),
  ]),
) as unknown as Record<RuleKind, z.ZodObject>;

/** The keys every rule has: a rule whose kind is none of the five is held to these, and its kind is told. */
const RuleBaseSchema = z.looseObject({ kind: RULE_KIND, name: RULE_NAME, description: Description.optional(), debt: RULE_DEBT });

/** A rule: one of the five kinds, by its `kind`. */
export const RuleSchema = z
  .discriminatedUnion(
    'kind',
    RULE_KINDS.map((kind) => RULE_SHAPES[kind]) as unknown as [z.ZodObject, ...z.ZodObject[]],
  )
  .meta({ description: 'One sentence a team holds the model to, with what the check needs to judge it.' });

/** Whether a word is one of the five kinds of rule. */
export const isRuleKind = (kind: unknown): kind is RuleKind => typeof kind === 'string' && (RULE_KINDS as readonly string[]).includes(kind);

/** The keys of a rule of a kind, in the order of its file; for a kind that is none of the five, every key any rule may have. */
export function ruleKeys(kind: unknown): string[] {
  if (isRuleKind(kind)) return Object.keys(RULE_SHAPES[kind].shape);
  return [...new Set(RULE_KINDS.flatMap((each) => Object.keys(RULE_SHAPES[each].shape)))];
}

export const ContextSchema = z
  .strictObject({
    must: line('must', LINE_MAX, { description: `One line of 1 to ${LINE_MAX} characters that binds a design.` }).optional(),
    prefer: line('prefer', LINE_MAX, { description: `One line of 1 to ${LINE_MAX} characters that decides between permitted designs.` }).optional(),
    why: line('why', LINE_MAX, { rule: 'context-why', description: `Reason and source, one line of 1 to ${LINE_MAX} characters. For prefer, say when it yields.` }),
    about: refs('context-about', `IDs from these folders only: ${CONTEXT_TARGETS.join(', ')}.`).optional(),
  })
  .meta({ description: 'One sentence a design must obey or should prefer, that no rule can judge, with its reason.' });

const Lines = (field: string) =>
  z
    .array(line(field, LINE_MAX, {}))
    .min(1)
    .max(GIVEN_MAX)
    .superRefine(unique())
    .meta({ rule: 'change-input', description: `1 to ${GIVEN_MAX} lines of 1 to ${LINE_MAX} characters.` });

const Mark = z.string().regex(/^[0-9a-f]{8}$/, { error: 'A mark is eight lowercase hex digits in quotes.' });
const KeyMarks = nonEmpty(z.record(z.string(), z.union([Mark, z.literal('absent')])), 'change-base').meta({ minProperties: 1 });
// Coverage belongs to the checker so a draft with an edit still to mark stays in `list changes`.
const ChangeBase = nonEmpty(z.record(z.string(), z.union([Mark, KeyMarks])), 'change-base').meta({
  minProperties: 1, rule: 'change-base', covers: 'change-base',
  description: 'Required to apply effective updates and removals. The original mark of each key updated ("absent" for a missing key) and each whole record removed. Get currentBase from `seefore list changes --json`. Reconcile newer edits before refreshing marks.',
});
export type ChangeBase = z.infer<typeof ChangeBase>;

export const ChangeSchema = z
  .strictObject({
    name: line('name', NAME_MAX, { rule: 'change-input', description: `Write last. One line of 1 to ${NAME_MAX} characters.` }),
    prompt: prose('prompt', PROMPT_MAX, { rule: 'change-input', description: `What the person asked for, 1 to ${PROMPT_MAX} characters.` }),
    given: Lines('given').optional(),
    assumed: Lines('assumed').optional(),
    base: ChangeBase.optional(),
    add: nonEmpty(z.record(z.string(), z.record(z.string(), z.unknown())), 'list-unique')
      .meta({ rule: 'change-path', description: 'The path of a record to the record, whole.' })
      .optional(),
    update: nonEmpty(z.record(z.string(), nonEmpty(z.record(z.string(), z.unknown()), 'list-unique')), 'list-unique')
      .meta({ rule: 'change-path', description: 'The path of a record to the keys that change; `null` takes a key out.' })
      .optional(),
    remove: z.array(z.string().meta({ rule: 'change-path' })).min(1).meta({ rule: 'change-path', description: 'The paths of the records that go.' }).optional(),
    status: z.enum(['applied', 'rejected']).meta({ rule: 'change-status', description: 'Only once decided: applied or rejected.' }).optional(),
    why: line('why', LINE_MAX, { rule: 'change-status', description: `The person's reason for a no, one line of 1 to ${LINE_MAX} characters.` }).optional(),
  })
  .meta({ description: 'A proposal: what a person asked for, what they answered, what was assumed, and the records it adds, updates and removes.' });

const side = z.enum(['before', 'after']).meta({ description: 'Use before for the baseline or after (default) for this proposal alone.' }).optional();
const focusId = z.string().max(ID_MAX)
  .regex(/^(?:person|system|group|app|component|store|resource)-[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Use an architecture record ID such as app-api.' })
  .meta({ description: 'An architecture record ID.' });
const focusIds = z.array(focusId).min(1).max(6).superRefine(unique('review-show'));
const Trace = z.strictObject({
  kind: z.literal('trace').meta({ description: 'trace' }),
  model: side,
  scenario: z.string().max(ID_MAX).regex(/^scenario-[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Use a scenario ID such as scenario-refund.' }).meta({ description: 'A visible scenario with a walk. Start at the caller to show a hidden scenario.' }),
  case: z.int().min(1).meta({ description: 'Starting case, from 1. Defaults to 1.' }).optional(),
  took: z.array(tag('review-show')).meta({ description: 'Outcome IDs in order, including retries and entered scenarios. A partial path is enough without an ending.' }),
  at: z.int().nonnegative().meta({ description: 'Position on the replay. Zero is the start, 1 the first entered step. Defaults to the last position.' }).optional(),
  ending: tag('review-show', 'The ending the choices must reach, even when at points earlier.').optional(),
});
const FocusedDiagram = z.strictObject({
  kind: z.literal('diagram').meta({ description: 'diagram' }),
  model: side,
  focus: focusIds.meta({ uniqueItems: true, description: 'One to six distinct IDs to draw with their parents and connecting arrows.' }),
  highlight: focusIds.meta({ uniqueItems: true, description: 'IDs from focus to emphasise.' }).optional(),
}).superRefine(({ focus, highlight }, ctx) => {
  highlight?.forEach((id, index) => {
    if (!focus.includes(id)) ctx.addIssue({ code: 'custom', path: ['highlight', index], message: `${quote(id)} is outside the focus.`, params: { mend: 'Highlight only records listed in focus.' } });
  });
});
const Show = z.discriminatedUnion('kind', [Trace, FocusedDiagram]).meta({ covers: 'review-show', rule: 'review-show', description: 'One checked trace or focused diagram.' });
export type ReviewShow = z.infer<typeof Show>;

const Point = z
  .strictObject({
    name: line('name', NAME_MAX, { rule: 'review-point', description: `The fault or question in one sentence of 1 to ${NAME_MAX} characters.` }),
    severity: z.enum(['block', 'question', 'note']).meta({ rule: 'review-point', description: 'block for a defect, question for a human decision, note for advice.' }),
    about: z
      .array(z.string().meta({ rule: 'review-point' }))
      .min(1)
      .max(ABOUT_MAX)
      .superRefine(unique('review-point'))
      .meta({ rule: 'review-point', own: true, uniqueItems: true, description: 'One to three distinct addresses, nearest first. Use need, folder/id, flows/id#outcome or scenarios/id#step or #ending.' }),
    finding: prose('finding', FINDING_MAX, { rule: 'review-point', description: `What happens and who it affects, 1 to ${FINDING_MAX} characters.` }),
    recommendation: prose('recommendation', LINE_MAX, { description: `Required on a block (what closes it) or a question (ask it directly). Up to ${LINE_MAX} characters.` }).optional(),
    show: Show.optional(),
    status: z.enum(['open', 'fixed', 'declined', 'closed', 'reopened', 'settled']).meta({ rule: 'review-status', description: 'Defaults to open. Only a person can settle a question. A reviewer can close a block or note.' }).optional(),
    comments: z.array(z.strictObject({
      by: z.enum(['author', 'reviewer', 'person']).meta({ description: 'author for fixed or declined, reviewer for closed or reopened, person for settled.' }),
      say: line('say', LINE_MAX, { description: `What they said, one line of 1 to ${LINE_MAX} characters.` }),
    })).min(1).meta({ rule: 'review-status', covers: 'review-status', description: 'Append one comment per change of status. Reopened and settled need two, except a person can answer a question directly.' }).optional(),
  })
  .meta({ description: 'One point of a review.' });

export type ReviewPoint = z.infer<typeof Point>;

export const ReviewSchema = z
  .strictObject({
    read: z
      .string()
      .regex(/^[0-9a-f]{8}$/, { error: '`read` is not eight characters of 0-9 and a-f.' })
      .meta({ rule: 'review-read', description: 'The mark of the change as it was read: eight characters 0-9 a-f, in quotes.' }),
    summary: line('summary', LINE_MAX, { description: `Business takeaway in one line of 1 to ${LINE_MAX} characters. The viewer supplies counts and progress.` }).optional(),
    points: nonEmpty(
      z.record(
        z
          .string()
          .max(ID_MAX)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: (issue) => `${subject(issue.path, 'point', issue.input)} is no id of a point: lowercase words of letters and digits joined by hyphens.` })
          .meta({ rule: 'review-point', mend: 'Rename it: lowercase words of letters and digits joined by hyphens.' }),
        Point,
      ),
      'list-unique',
    )
      .meta({ rule: 'review-point', description: 'Point id to point, the weightiest first.' })
      .optional(),
  })
  .meta({ description: 'The reading of one change: the mark of the change as it was read, and the points the reader found.' });

/** The shape of the records of each folder. */
export const SHAPES: Readonly<Record<string, z.ZodType>> = {
  features: FeatureSchema,
  systems: SystemSchema,
  people: PersonSchema,
  groups: GroupSchema,
  apps: AppSchema,
  components: ComponentSchema,
  stores: StoreSchema,
  resources: ResourceSchema,
  connections: ConnectionSchema,
  technologies: TechnologySchema,
  data: DataSchema,
  flows: FlowSchema,
  scenarios: ScenarioSchema,
  rules: RuleSchema,
  context: ContextSchema,
  repositories: RepositorySchema,
  changes: ChangeSchema,
  reviews: ReviewSchema,
};

/**
 * The shape a record is held to: that of its folder; for a rule, that of its kind, or the keys
 * every rule has where its kind is none of the five, so that the kind is what is told; for a
 * scenario that is not hidden, one that needs its `feature`.
 */
export function shapeFor(folder: string, fields: unknown): z.ZodType | undefined {
  const own = (key: string): unknown => (typeof fields === 'object' && fields !== null ? (fields as Record<string, unknown>)[key] : undefined);
  if (folder === 'scenarios') return own('hidden') === true ? ScenarioSchema : StartedSchema;
  if (folder !== 'rules') return SHAPES[folder];
  const kind = own('kind');
  return isRuleKind(kind) ? RULE_SHAPES[kind] : RuleBaseSchema;
}

/** The keys a record of a folder may have, in the order of its shape; of a rule, those of its kind. */
export function keysOf(folder: string, kind?: unknown): string[] {
  if (folder === 'rules') return ruleKeys(kind);
  const shape = (SHAPES[folder] as { shape?: Record<string, unknown> } | undefined)?.shape;
  return shape !== undefined ? Object.keys(shape) : [];
}
