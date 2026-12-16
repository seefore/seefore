import { FOLDERS, FOLDER_NAMES, NOUN, PREFIX } from './folders.ts';
import { ID_MAX } from './id.ts';
import { nearest } from './problem.ts';
import { PickSchema, RESERVED, RULE_KINDS, RULE_SHAPES, SHAPES, SelectorSchema, TAG_MAX } from './records.ts';

/**
 * What `seefore guide` prints: the model language, for a folder or for a skill. What a
 * record is, each key and what it holds come from the shapes the check uses, a rule's from the
 * shape of each kind with its selector and its pick; the examples are written here, one small
 * shop, which a test reads as one model.
 */

/** The most characters of a line, where the shapes' own words allow. */
const WIDTH = 100;

/** The folders each skill writes, in the order its guide gives them. */
const SKILLS: Readonly<Record<string, readonly string[]>> = {
  model: ['people', 'systems', 'groups', 'apps', 'components', 'stores', 'resources', 'connections', 'technologies', 'repositories'],
  flows: ['features', 'data', 'flows', 'scenarios'],
  context: ['context', 'rules'],
  change: ['changes'],
  answer: ['changes', 'reviews'],
  review: ['reviews'],
};

/**
 * The recipes that show a folder in use: situations in which a record of that folder carries the
 * point. The guide of a folder ends with them. A test holds each name to a recipe that is there and
 * holds a record of the folder, and each recipe to a folder.
 */
export const RECIPES_OF: Readonly<Record<string, readonly string[]>> = {
  people: ['a-code-sent-back'],
  systems: ['a-change-on-their-side', 'a-batch-tried-again-whole'],
  groups: ['one-boundary-in-two-apps'],
  apps: ['the-client-is-an-app'],
  components: ['one-module-in-two-apps'],
  stores: ['work-handed-over-through-a-store', 'a-crash-after-taking-a-job', 'a-store-and-its-cache'],
  resources: ['two-tables-changed-together', 'a-store-and-its-cache'],
  connections: ['telling-the-caller', 'only-one-app-reaches-the-database'],
  data: ['many-of-one-kind', 'two-roles-of-one-kind', 'a-fork-by-kind', 'a-thing-that-expires', 'an-answer-that-comes-later', 'a-setting-that-switches-a-feature'],
  flows: ['a-lookup-that-finds-nothing', 'follow-a-download', 'a-lost-reply', 'work-done-and-the-answer-lost', 'work-that-nobody-waits-for', 'one-against-another', 'save-together-deliver-later'],
  scenarios: ['start-three-then-wait', 'a-retry-that-runs-out', 'a-job-that-runs-again-later', 'a-rollback-that-two-journeys-run', 'starting-in-the-middle', 'refused-and-nothing-changed', 'hold-across-an-outside-call', 'a-part-the-model-lacks'],
  rules: ['only-one-part-may-change-a-fact', 'only-one-app-reaches-the-database', 'one-boundary-in-two-apps', 'a-batch-tried-again-whole', 'a-fork-by-kind'],
};

/** The topics: the record folders, then the six skills. A skill shares its name with a folder twice, `flows` and `context`: its guide holds that folder's. */
export const TOPICS: readonly string[] = [...FOLDER_NAMES, ...Object.keys(SKILLS)];

/** One example file of each folder: one small shop, whose files are true to one another. The review's `read` is the mark of the example change, which a test holds. */
export const EXAMPLES: Readonly<Record<string, { path: string; text: string }>> = {
  features: { path: 'features/feature-ordering.yaml', text: ['name: Ordering', 'description: A customer orders tea. The shop saves or refuses the order.'].join('\n') },
  systems: { path: 'systems/system-shop.yaml', text: ['name: Shop', 'description: Sells tea online and sends the orders out.'].join('\n') },
  people: { path: 'people/person-customer.yaml', text: ['name: Customer', 'description: Somebody who buys tea from the shop on its website.'].join('\n') },
  apps: {
    path: 'apps/app-order-api.yaml',
    text: ['name: Order API', 'in: system-shop', 'kind: service', 'repository: repo-shop', 'description: Takes the orders that customers place, and keeps them.'].join('\n'),
  },
  groups: { path: 'groups/group-ordering.yaml', text: ['name: Ordering', 'in: app-order-api', 'description: Checks and records orders.'].join('\n') },
  components: { path: 'components/component-checkout.yaml', text: ['name: Checkout', 'in: group-ordering', 'description: Checks an order, works out what it costs, and saves it.'].join('\n') },
  stores: { path: 'stores/store-orders.yaml', text: ['name: Orders', 'in: system-shop', 'kind: database', 'technology: [tech-postgres]', 'description: Every order, from the moment it is placed.'].join('\n') },
  resources: { path: 'resources/resource-order-table.yaml', text: ['name: Order table', 'in: store-orders', 'kind: table', 'description: One row for each order.'].join('\n') },
  connections: {
    path: 'connections/connection-checkout-orders.yaml',
    text: ['from: component-checkout', 'to: resource-order-table', 'access: write', 'data: [data-order]', 'name: Saves the order'].join('\n'),
  },
  technologies: { path: 'technologies/tech-postgres.yaml', text: ['name: PostgreSQL', 'description: The database server the orders are kept in.'].join('\n') },
  data: {
    path: 'data/data-order.yaml',
    text: ['name: Order', 'description: What a customer buys, and where it goes.', 'states:', '  status: [placed, refused]'].join('\n'),
  },
  flows: {
    path: 'flows/flow-save-order.yaml',
    text: [
      'name: Save the order',
      'at: component-checkout',
      'create: {connection-checkout-orders: [data-order]}',
      'outcomes:',
      '  ok:',
      '    name: The order is saved',
      '    set: {data-order: {status: placed}}',
      '  full:',
      '    name: The table takes no more orders',
      '    set: {data-order: {status: refused}}',
    ].join('\n'),
  },
  scenarios: {
    path: 'scenarios/scenario-place-an-order.yaml',
    text: [
      'name: A customer places an order',
      'feature: feature-ordering',
      'trigger:',
      '  name: The customer presses Buy',
      '  by: person-customer',
      'steps:',
      '  - stage: Place the order',
      '  - flow: flow-save-order',
      '    "on": {ok: placed, full: refused}',
      'ends:',
      '  placed:',
      '    name: The order was saved.',
      '    require: {data-order: {status: placed}}',
      '  refused:',
      '    name: The order was refused.',
      '    require: {data-order: {status: refused}}',
    ].join('\n'),
  },
  rules: {
    path: 'rules/rule-orders-saved-by-checkout.yaml',
    text: [
      'kind: shape',
      'name: Only the checkout writes the order table',
      'description: An order that another part writes has not been checked or priced.',
      'each:',
      '  to: {id: resource-order-table}',
      '  access: [write, read-write]',
      'must:',
      '  from: {id: component-checkout}',
    ].join('\n'),
  },
  context: {
    path: 'context/context-one-region.yaml',
    text: ['must: Every part of the shop runs in one region of one cloud.', 'why: The contract with the hosting company covers one region, until it is renewed in 2027.', 'about: [system-shop]'].join('\n'),
  },
  repositories: { path: 'repositories/repo-shop.yaml', text: ['name: shop', 'description: The code of every app of the shop.', 'url: https://example.org/tea/shop'].join('\n') },
  changes: {
    path: 'changes/change-api-on-node.yaml',
    text: [
      'name: Say what the Order API runs on',
      'prompt: The new people ask what the Order API is written in. Put it in the model.',
      'given:',
      '  - It runs on Node.js, as every service of the shop does.',
      'assumed:',
      '  - >-',
      '    The version is left out, since the model says what a part is built with,',
      '    not which release of it.',
      'base:',
      '  apps/app-order-api:',
      '    technology: "absent"',
      'add:',
      '  technologies/tech-node:',
      '    name: Node.js',
      '    description: The runtime the services of the shop run on.',
      'update:',
      '  apps/app-order-api:',
      '    technology: [tech-node]',
    ].join('\n'),
  },
  reviews: {
    path: 'reviews/review-api-on-node.yaml',
    text: [
      'read: "0c2350df"',
      'summary: "The runtime is recorded on the Order API."',
      'points:',
      '  checkout-unsaid:',
      '    name: The checkout runs on Node.js too, and does not say so',
      '    severity: note',
      '    about: [components/component-checkout, need]',
      '    finding: The checkout runs inside the Order API, and only the app names its runtime.',
      '    show:',
      '      kind: diagram',
      '      focus: [app-order-api, component-checkout]',
      '      highlight: [component-checkout]',
      '    status: declined',
      '    comments:',
      '      - by: author',
      '        say: A component runs on what its app runs on, so the model says it once.',
    ].join('\n'),
  },
};

// ---- the shapes, as the guide reads them

type Def = { type?: string; innerType?: unknown; element?: unknown; valueType?: unknown; options?: readonly unknown[] };
const defOf = (schema: unknown): Def | undefined => (schema as { _zod?: { def?: Def } } | undefined)?._zod?.def;

/** A schema without the `optional` around it. */
function bare(schema: unknown): unknown {
  let current = schema;
  while (defOf(current)?.type === 'optional') current = defOf(current)?.innerType;
  return current;
}

/** The keys of a mapping, and the schema of each; none for what is no mapping. */
function shapeOf(schema: unknown): Record<string, unknown> | undefined {
  if (typeof schema !== 'object' || schema === null || !('shape' in schema)) return undefined;
  const shape = (schema as { shape: unknown }).shape;
  return typeof shape === 'object' && shape !== null ? (shape as Record<string, unknown>) : undefined;
}

/** The words a schema carries: its own, or those of what its `optional` wraps. */
function described(schema: unknown): string | undefined {
  for (let current = schema; current !== undefined; current = defOf(current)?.type === 'optional' ? defOf(current)?.innerType : undefined) {
    const description = (current as { description?: unknown }).description;
    if (typeof description === 'string' && description !== '') return description;
  }
  return undefined;
}

/** The mapping a key holds: itself, each item of its list, each value under its ids, or the one form of it that is a mapping. */
function mappingIn(schema: unknown): unknown {
  let current = bare(schema);
  if (defOf(current)?.type === 'union') current = defOf(current)?.options?.map(bare).find((option) => mappingIn(option) !== undefined) ?? current;
  const type = defOf(current)?.type;
  if (type === 'array') current = bare(defOf(current)?.element);
  else if (type === 'record') current = bare(defOf(current)?.valueType);
  if (defOf(current)?.type === 'union') current = defOf(current)?.options?.map(bare).find((option) => shapeOf(option) !== undefined);
  return shapeOf(current) !== undefined ? current : undefined;
}

/** Words broken into lines of at most `WIDTH` characters, each with `indent` spaces before it. A word longer than a line stands alone. */
function wrap(words: string, indent: number): string[] {
  const pad = ' '.repeat(indent);
  const lines: string[] = [];
  let line = '';
  for (const word of words.split(/\s+/).filter((each) => each !== '')) {
    if (line !== '' && pad.length + line.length + 1 + word.length > WIDTH) {
      lines.push(pad + line);
      line = word;
    } else line = line === '' ? word : `${line} ${word}`;
  }
  if (line !== '') lines.push(pad + line);
  return lines;
}

/** What a guide has told so far: where each mapping was told, by the keys that hold it, and in the guide of a skill the keys the folders before told. */
type Told = { mappings: Map<object, string>; shared?: { keys: Map<string, string>; folder: string } };

/**
 * The keys of a mapping, each with whether it is needed and what it holds, and the keys of a
 * mapping it holds under it. A mapping told already is named by where it was. `above` is the keys
 * that hold this mapping, the nearest last.
 */
function keyLines(shape: Record<string, unknown>, indent: number, told: Told, above: readonly string[] = []): string[] {
  const lines: string[] = [];
  for (const key of Object.keys(shape)) {
    const schema = shape[key];
    const head = `${' '.repeat(indent)}${key} (${defOf(schema)?.type === 'optional' ? 'may be left out' : 'needed'})`;
    const said = described(schema) ?? '';
    const inner = mappingIn(schema);
    // In the guide of a skill, a key that an earlier folder told in the same words is told by that folder's name.
    if (told.shared !== undefined && above.length === 0 && inner === undefined) {
      const before = told.shared.keys.get(`${key}\n${said}`);
      if (before !== undefined) {
        lines.push(`${head}: as in ${before}.`);
        continue;
      }
      told.shared.keys.set(`${key}\n${said}`, told.shared.folder);
    }
    lines.push(head);
    lines.push(...wrap(said, indent + 2));
    if (key === 'show' && above[0] === 'points') {
      for (const variant of defOf(bare(schema))?.options ?? []) {
        lines.push(...keyLines(shapeOf(variant) ?? {}, indent + 4, told, [key, ...above]));
      }
      continue;
    }
    const keys = shapeOf(inner);
    if (keys === undefined) continue;
    const before = told.mappings.get(keys);
    if (before !== undefined) {
      lines.push(...wrap(`Its keys are those of ${before}.`, indent + 2));
      continue;
    }
    told.mappings.set(keys, `${[key, ...above].map((each) => `\`${each}\``).join(' in ')}, above`);
    const own = described(inner);
    if (own !== undefined && own !== said) lines.push(...wrap(own, indent + 2));
    lines.push(...keyLines(keys, indent + 4, told, [key, ...above]));
  }
  return lines;
}

/** What the id of a record of a folder is. */
function idLine(folder: string, where = true): string {
  const example = EXAMPLES[folder]?.path ?? `${folder}/<id>.yaml`;
  const id = example.slice(folder.length + 1, -'.yaml'.length);
  if (folder === 'reviews') return `It is named as its change, with \`review-\` for \`change-\`: the review of ${EXAMPLES['changes']?.path ?? 'its change'} is ${example}.`;
  // A flow is named by its task, as a doing; every other record by what it is.
  const says = folder === 'flows' ? 'says the task as a doing' : 'says what it is';
  return `Its id begins with \`${PREFIX[folder] as string}-\` and ${says}, as \`${id}\`: the name of its file, ${example}${where ? ", in the model's folder, which is the one that holds `seefore.yaml`" : ''}.`;
}

/** The keys every rule has, beside those of its kind. */
const RULE_COMMON = ['kind', 'name', 'description', 'debt'];

/**
 * The keys of a rule: those every rule has, then those of each kind, then the keys of a selector
 * and of a pick, each told once, below the kinds whose keys hold them.
 */
function ruleLines(told: Told): string[] {
  const all = shapeOf(RULE_SHAPES.shape) ?? {};
  const common = Object.fromEntries(RULE_COMMON.map((key) => [key, all[key]]));
  const selector = shapeOf(SelectorSchema) ?? {};
  const pick = shapeOf(PickSchema) ?? {};
  told.mappings.set(selector, 'a selector, below');
  told.mappings.set(pick, 'a pick, below');
  const lines = ['Keys:', ...keyLines(common, 2, told), '', 'The keys of each kind, beside those:'];
  for (const kind of RULE_KINDS) {
    const shape = shapeOf(RULE_SHAPES[kind]) ?? {};
    lines.push(...wrap(`${kind}: ${described(RULE_SHAPES[kind]) ?? ''}`, 2));
    lines.push(...keyLines(Object.fromEntries(Object.entries(shape).filter(([key]) => !RULE_COMMON.includes(key))), 4, told));
  }
  // Inside a selector and a pick, their own keys are told as theirs.
  told.mappings.set(selector, 'a selector');
  told.mappings.set(pick, 'a pick');
  lines.push('', ...wrap(described(SelectorSchema) ?? '', 0), ...keyLines(selector, 2, told));
  lines.push('', ...wrap(described(PickSchema) ?? '', 0), ...keyLines(pick, 2, told));
  return lines;
}

/** The guide of one folder: what a record is, its id, its keys, one example file, and the recipes that show it in use. In the guide of a skill `shared` holds the keys the folders before it told, each told once. */
function folderGuide(folder: string, shared?: Map<string, string>): string {
  const shape = SHAPES[folder];
  const example = EXAMPLES[folder];
  const first = shared === undefined || shared.size === 0;
  const told: Told = { mappings: new Map(), ...(shared !== undefined ? { shared: { keys: shared, folder } } : {}) };
  const keys = folder === 'rules' ? ruleLines(told) : ['Keys:', ...keyLines(shapeOf(shape) ?? {}, 2, told)];
  const one = (NOUN[folder] ?? folder).replace(/^an? /, '');
  const lines = [`# ${folder}: one ${one} a file`, '', ...wrap(described(shape) ?? '', 0), '', ...wrap(idLine(folder, shared === undefined), 0), '', ...keys];
  if (first) lines.push('', ...wrap(`Record ids have at most ${ID_MAX} characters including the prefix. Use lowercase letters and digits in groups joined by single hyphens, starting with a letter.`, 0));
  if (folder === 'data' || (folder === 'scenarios' && first)) {
    lines.push('', ...wrap(`Tags follow the same spelling as ids and have at most ${TAG_MAX} characters. Reserved tags include ${joined([...RESERVED])}. A condition can test for \`unset\`, but no result may set it.`, 0));
  }
  if (folder === 'rules') lines.push('',
    ...wrap('A way follows declared connections. Siblings share Data inside an app, but sharing adds no graph edge and gives a second app no copy. A shared component can satisfy through by either membership. This cannot prove which app ran the step.', 0),
    ...wrap('For polling, producer → queue and worker → queue are separate paths. Model the read in a journey. Add queue → worker only for a real push. A via hop alone receives no copy.', 0),
    'Shape ban on transit: never: {via: {id: app-api}, data: data-photo}',
    'Access matches exactly. Use access: [read, read-write] to include both kinds.',
    ...wrap('A place rule with never and without by checks connection permissions even when no flow uses the connection. For parts it checks both non-person ends, including a store. A permitted route can therefore break never without any arrival for must to judge.', 0),
    ...wrap('With outside: app-client, a must rule checks arrivals at other parts. To judge a write, select a store or resource. At a store, omitting by selects create and update. Use by: delete to check the value before a successful delete.', 0),
    ...wrap('Place checks at a connection use entry, even for a failed send. An inline reply uses the successful result after set. A store receives a committed write after its own set. A rolled-back write never arrives. To check a prerequisite, ask about a separate fact or use a state rule before a change.', 0),
    ...wrap('A static state prohibition checks every flow. Only an outcome whose own when fixes that fact to the assigned tag in every alternative proves that assignment cannot change it.', 0));
  if (folder === 'flows') lines.push('',
    ...wrap('Name one action per flow. Set at to the actor and use in on the step for a shared component. Map each verb to connections and exact lists. Use [] for none. A trigger brings only declared Data. Before an outside actor use prose alone.', 0),
    ...wrap('Omit outcomes only for one unconditional ok without a guard, assignment or reply. Only ok and ok-* continue by default. An explicit refusal (ok-refused) can be an answer. Even a failed outcome can set facts. Keep a miss on separate Data. Use ok-answer-lost for a successful store operation whose answer is lost.', 0),
    ...wrap('Route exhausted as well as retry. A retry limit belongs in the implementation. For a queue, compare an immediate delete with a read and a later delete in seefore guide a-crash-after-taking-a-job.', 0),
    ...wrap('Only ok and ok-* commit a transaction or deliver a read. Use ok-empty for a successful negative answer. Renaming it empty turns it into a failed read even if the scenario routes it to next. Test a separate local observation on timeout, or use the route alone. A false step guard skips access. Even an unchosen outcome can need its input on entry. See seefore guide a-lookup-that-finds-nothing.', 0),
    ...wrap('An empty init: {} is invalid. Use init: {data-lookup: {match: unset}} to start without an answer. Testing unset does not deliver a missing copy.', 0),
    '', 'Migrating an earlier model to format 3',
    ...wrap('1. Run the pinned older CLI on the original. Save its check report and leave that folder unchanged. Work in a separate copy.', 0),
    ...wrap('2. With one operation and explicit data, bind that payload to its connection. For example, send: {connection-bank: [data-order]}. Inspect multi-verb flows and missing payloads by hand. Use [] only for a known empty body.', 0),
    ...wrap('3. List trigger inputs and trace both directions. A bank approval can reach its ending while the buyer input and reply are missing. Check that the caller actually receives the answer.', 0),
    ...wrap('4. Check every renamed outcome and its on routes. Audit reply direction, by lists missing reply, skipped calls and unused responses. Recheck blocked roots after each repair.', 0),
    ...wrap('5. Save the first readable format 3 copy. Compare endings, coverage, debt and representative deliveries with the pinned report. Use --against only between format 3 folders and keep a separate reviewed checkpoint for later edits.', 0),
    ...wrap('A first read or delete can assume a pre-existing row. init gives facts without placing Data. Add a real setup flow when provenance matters. A transaction uses the same operations on every successful result. Split only independent commits. Test conditional atomic writes in code.', 0),
    '', 'A call and its immediate reply:', '  send: {connection-files: [data-query]}', '  outcomes:', '    ok: {name: File received, reply: [data-file]}', '    timeout: {name: No answer}',
    ...wrap('A person cannot receive a reply. Describe what they see in an ending, or make the client app the caller.', 0),
    ...wrap('Omit reply for a one-way request. Use reply: [] to confirm an empty answer. For later work use reply: later.', 0),
    ...wrap('A reply stands alone. A combined update and reply is invalid. In the receiving app use two flows in order:', 0),
    '  update: {connection-files-store: [data-file]}',
    '  reply: {connection-files: [data-file]}',
    ...wrap('The response body must exist before the reply. Branch around the whole exchange if the request can be skipped. Use separate response steps for distinct payloads.', 0));
  if (folder === 'scenarios') lines.push('', 'A heading before a flow written by id:', '  - stage: Collect the fare', '  - flow-ask-charge',
    '', 'Two possible arrivals for the example below, in place of its trigger:',
    '  trigger:', '    - name: A new order arrives', '    - name: A saved order arrives',
    '      by: person-customer', '      data: [data-order]',
    ...wrap('Without init, --case=2 selects the saved order and its payload. Each trigger gets every init case. Quote "on" for YAML 1.1 tools that treat it as true. Seefore reads YAML 1.2 and accepts both spellings of the key on.', 0));
  if (folder === 'context') lines.push('', 'For example, about: [component-checkout] is valid. A flow ID such as flow-save-order fails.');
  if (example !== undefined) lines.push('', `Example, ${example.path}:`, ...example.text.split('\n').map((line) => `  ${line}`));
  const recipes = RECIPES_OF[folder];
  if (recipes !== undefined) lines.push('', ...wrap(`Recipes that show it in use, each printed whole by \`seefore guide <its name>\`: ${joined(recipes)}.`, 0));
  return lines.join('\n');
}

/** Names joined as people join them: "a", "a and b", "a, b and c". */
const joined = (words: readonly string[]): string => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** The first sentence of a text: up to the first full stop that ends a word. */
const firstSentence = (words: string): string => /^.*?[.!?](?=\s|$)/s.exec(words)?.[0] ?? words;

/** The topics, a line each: the folders and then the skills. What does not fit on a line goes on under its column. */
function index(): string {
  const width = Math.max(...TOPICS.map((topic) => topic.length)) + 2;
  const row = (topic: string, words: string) => {
    const [first = '', ...rest] = wrap(words, width + 2);
    return [`  ${topic.padEnd(width)}${first.trimStart()}`, ...rest].join('\n');
  };
  return [
    'seefore guide <topic>: the words of the format, for a folder or for a skill.',
    '',
    'Add a slash for only that folder, as in seefore guide flows/ or seefore guide context/.',
    'Folders, one record a file:',
    ...FOLDERS.map(({ folder }) => row(folder, firstSentence(described(SHAPES[folder]) ?? ''))),
    '',
    'Skills, the guides of the folders each writes:',
    ...Object.entries(SKILLS).map(([skill, folders]) => row(skill, joined(folders))),
    '',
    'Recipes, common situations written in the format: `seefore guide recipes`.',
  ].join('\n');
}

/**
 * What `seefore guide` prints for a topic: a folder, a skill, or with none the topics. A skill that
 * shares its name with a folder is the skill, whose guide holds the folder's. A topic that is not
 * there is an error that names the nearest one, then the topics. `others` are the words the
 * command takes beside the topics, `recipes` and the name of each recipe: one of them may be the
 * nearest.
 */
export function guideText(topic?: string, others: readonly string[] = []): { text: string } | { error: string } {
  if (topic === undefined || topic === '') return { text: index() };
  const folder = topic.slice(0, -1);
  if (topic.endsWith('/') && FOLDER_NAMES.includes(folder)) return { text: folderGuide(folder) };
  const skill = Object.hasOwn(SKILLS, topic) ? SKILLS[topic] : undefined;
  if (skill !== undefined) {
    const where = "The folders lie in the model's folder, the one that holds `seefore.yaml`.";
    const head = wrap(skill.length === 1 ? `The skill ${topic} writes the folder ${skill[0]}. ${where} Its guide follows.` : `The skill ${topic} writes the folders ${joined(skill)}. ${where} The guide of each follows.`, 0);
    const shared = new Map<string, string>();
    return { text: [...head, ...skill.map((folder) => `\n${folderGuide(folder, shared)}`)].join('\n') };
  }
  if (FOLDER_NAMES.includes(topic)) return { text: folderGuide(topic) };
  const quoted = (words: readonly string[]) => joined(words.map((each) => `\`${each}\``));
  const close = nearest(topic, [...TOPICS, ...others]);
  return { error: `There is no topic \`${topic}\`.${close !== undefined ? ` The nearest is \`${close}\`.` : ''} The topics are the folders ${quoted(FOLDER_NAMES)}, and the skills ${quoted(Object.keys(SKILLS))}.` };
}
