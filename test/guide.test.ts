// `seefore guide`: the words of the model for a folder and for a skill, made from the shapes the
// check uses; the keys of each kind of rule; and one example of each folder, which read together
// as one model with no problem at all.
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import { FOLDER_NAMES } from '../src/model/folders.ts';
import { courseIn } from '../src/model/follow.ts';
import { EXAMPLES, TOPICS, guideText } from '../src/model/guide.ts';
import { changeMark } from '../src/model/mark.ts';
import { trace } from '../src/model/trace.ts';
import { readModel } from '../src/model/read.ts';
import { endingWords } from '../src/model/reading.ts';
import { SHAPES } from '../src/model/records.ts';

const text = (topic?: string): string => {
  const guide = guideText(topic);
  if ('error' in guide) throw new Error(guide.error);
  return guide.text;
};

/** Every key a shape has, at any depth, as its JSON Schema says: in a mapping, an item of a list, a value under ids, a form of a union. */
function keysOf(folder: string): Set<string> {
  const schema = z.toJSONSchema(SHAPES[folder] as z.ZodType, { target: 'draft-7', io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  const keys = new Set<string>();
  const seen = new Set<unknown>();
  const walk = (node: unknown): void => {
    if (typeof node !== 'object' || node === null || seen.has(node)) return;
    seen.add(node);
    const value = node as Record<string, unknown>;
    if (typeof value.$ref === 'string') walk((schema.definitions as Record<string, unknown>)[value.$ref.replace('#/definitions/', '')]);
    for (const [key, inner] of Object.entries((value.properties as Record<string, unknown> | undefined) ?? {})) {
      keys.add(key);
      walk(inner);
    }
    walk(value.items);
    walk(value.additionalProperties);
    for (const forms of [value.anyOf, value.oneOf, value.allOf]) if (Array.isArray(forms)) forms.forEach(walk);
  };
  walk(schema);
  return keys;
}

test('the topics are the record folders, then the six skills', () => {
  expect(TOPICS).toEqual([...FOLDER_NAMES, 'model', 'flows', 'context', 'change', 'answer', 'review']);
});

test('a folder: what a record is, the word of its ids, each key needed or not with what it holds, and an example', () => {
  const apps = text('apps');
  expect(apps.split('\n').slice(0, 7)).toEqual([
    '# apps: one app a file',
    '',
    'A unit that runs, deployed or scaled apart from the rest (C4 Container).',
    '',
    'Its id begins with `app-` and says what it is, as `app-order-api`: the name of its file,',
    "apps/app-order-api.yaml, in the model's folder, which is the one that holds `seefore.yaml`.",
    '',
  ]);
  expect(apps).toContain('\nKeys:\n  name (needed)\n    What people call it: one line of 1 to 100 characters.\n  in (needed)\n    The system it is in, directly or through a group of that system.\n  kind (needed)\n');
  expect(apps).toContain(`\nExample, apps/app-order-api.yaml:\n${EXAMPLES['apps']?.text.split('\n').map((line) => `  ${line}`).join('\n')}`);
  // A nested shape shows its keys under the key that holds it.
  expect(text('flows')).toMatch(/\n {2}outcomes \(may be left out\)\n {4}Each result by its tag\.[^\n]*\n {4}One result of a flow[^\n]*\n {6}name \(needed\)\n/);
  expect(text('scenarios')).toContain('\n      id (may be left out)\n        Its own id, needed where one flow is in two steps; left out, the id of its flow.\n');
  // A review is named as its change, with its own word.
  expect(text('changes')).toContain('Its id begins with `change-` and says what it is, as `change-api-on-node`');
  expect(text('reviews')).toContain('It is named as its change, with `review-` for `change-`: the review of\nchanges/change-api-on-node.yaml is reviews/review-api-on-node.yaml.');
});

test('the flow guide gives limits for nested fields and explains what a missing payload or result means', () => {
  const flows = text('flows').replace(/\s+/g, ' ');
  expect(flows).toContain('Only `ok` and `ok-*` go on by default');
  expect(flows).toContain('create: {connection-checkout-orders: [data-order]}');
  expect(flows).toContain('Use [] for a call without a body');
  expect(flows).toContain('reply: [data-file]');
  expect(flows).toContain('later for a separate reply');
  expect(flows).not.toContain('guide format-');
  expect(text('connections')).toContain('Omit for any, use [] for none');
  expect(flows).toContain('A distinct caption for this result, one line of 1 to 100 characters');
  for (const topic of ['flows', 'scenarios']) {
    const guide = text(topic).replace(/\s+/g, ' ');
    expect(guide.match(/Tags follow the same spelling as ids and have at most 40 characters/g)).toHaveLength(1);
    expect(guide).toContain('stage (may be left out) A heading on one line of 1 to 100 characters. Write it alone before a flow or a scenario call.');
    expect(guide).toContain('- stage: Collect the fare - flow-ask-charge');
    expect(guide).toContain('- stage: Place the order - flow: flow-save-order');
    expect(guide).toContain('The start as one sentence on one line of 1 to 200 characters');
    expect(guide).toContain('The ending as one sentence on one line of 1 to 200 characters');
    expect(guide).toContain('Omission brings nothing. A trigger never opens a call.');
    expect(guide).toContain('`next`, `retry`, `review` and `exhausted` are reserved');
  }
});

test('model and flow guides give the id limit once and distinguish an arrow label from a clone address', () => {
  for (const topic of ['model', 'flows', 'scenarios']) {
    expect(text(topic).match(/Record ids have at most 80 characters including the prefix/g)).toHaveLength(1);
  }
  const model = text('model').replace(/\s+/g, ' ');
  expect(model).toContain('The label of its arrow, verb first, one line of 1 to 100 characters');
  expect(model).toContain('The clone address, 1 to 200 characters without spaces');
});

test('the guide of rules gives the keys of each kind from the shape of that kind, then the keys of a selector and of a pick, each once', () => {
  const rules = text('rules');
  for (const kind of ['shape', 'way', 'place', 'state', 'end']) expect(rules).toMatch(new RegExp(`^ {2}${kind}: `, 'm'));
  for (const key of ['never', 'each', 'from', 'to', 'through', 'data', 'at', 'outside', 'by', 'must', 'change', 'after']) expect(rules, key).toMatch(new RegExp(`^ {4}${key} \\((needed|may be left out)\\)$`, 'm'));
  // What a key of a kind needs is what its shape needs: the fact of a rule of state, the demand of a rule of end.
  expect(rules).toMatch(/^ {2}state: [^\n]*\n {4}change \(needed\)$/m);
  expect(rules).toMatch(/^ {2}end: [^\n]*\n {4}after \(may be left out\)\n[^\n]*\n {4}must \(needed\)$/m);
  expect(rules.match(/^A selector: /gm)).toHaveLength(1);
  expect(rules.match(/^A pick: /gm)).toHaveLength(1);
  for (const key of ['id', 'kind', 'within', 'not', 'external', 'technology', 'access', 'from', 'to', 'via', 'data', 'connection']) expect(rules.split('\nA selector: ')[1], key).toMatch(new RegExp(`^ {2}${key} \\(may be left out\\)$`, 'm'));
  const pick = rules.split('\nA pick: ')[1]?.split('\nExample')[0];
  expect(pick?.match(/^ {2}[a-z]+ /gm)).toEqual(['  id ', '  kind ', '  within ', '  not ', '  external ']);
  const words = pick?.replace(/\s+/g, ' ');
  expect(words).toContain('It includes each selected thing and everything inside it, except what `not` excludes.');
  expect(words).toContain('`not: {id: system-shop}` excludes only the system.');
  expect(words).toContain('`not: {within: system-shop}` excludes the system and everything inside it.');
});

test('every key of every shape is in the guide of its folder, each with words, and every line of a guide has at most 100 characters', () => {
  for (const folder of FOLDER_NAMES) {
    const guide = text(folder);
    for (const key of keysOf(folder)) expect(guide, `${folder}: ${key}`).toMatch(new RegExp(`^ +${key} \\((needed|may be left out)\\)\\n +\\S`, 'm'));
  }
  for (const topic of ['', ...TOPICS]) for (const line of text(topic).split('\n')) expect(line.length, `${topic}: ${line}`).toBeLessThanOrEqual(100);
});

test('a skill: the guides of the folders it writes, one after another', () => {
  const heads = (topic: string) => text(topic).split('\n').filter((line) => line.startsWith('# ')).map((line) => line.slice(2, line.indexOf(':')));
  expect(heads('model')).toEqual(['people', 'systems', 'groups', 'apps', 'components', 'stores', 'resources', 'connections', 'technologies', 'repositories']);
  expect(heads('flows')).toEqual(['features', 'data', 'flows', 'scenarios']);
  expect(heads('context')).toEqual(['context', 'rules']);
  expect(heads('change')).toEqual(['changes']);
  expect(heads('answer')).toEqual(['changes', 'reviews']);
  expect(heads('review')).toEqual(['reviews']);
  // A key that an earlier folder of the skill told in the same words is told by that folder's name, and where the folders lie is said once, at the head.
  const model = text('model');
  expect(model).toContain('\n  name (needed): as in people.\n');
  expect(model).toContain('\n  technology (may be left out): as in apps.\n');
  expect(model.replace(/\s+/g, ' ').match(/the one that holds/g)).toHaveLength(1);
  // A folder's own guide tells every key in full.
  expect(text('stores')).not.toContain('as in');
  expect(text('change').split('\n').slice(0, 2)).toEqual(["The skill change writes the folder changes. The folders lie in the model's folder, the one that", 'holds `seefore.yaml`. Its guide follows.']);
});

test('no topic: the topics, a line each; a topic that is not there is an error that names the nearest one, a recipe among those it may be, and then the topics', () => {
  const index = text();
  expect(text('')).toBe(index);
  for (const folder of FOLDER_NAMES) expect(index).toMatch(new RegExp(`^  ${folder} +\\S`, 'm'));
  expect(index).toContain('\n  flows         features, data, flows and scenarios\n');
  expect(guideText('app')).toEqual({
    error:
      'There is no topic `app`. The nearest is `apps`. The topics are the folders `features`, `systems`, `people`, `groups`, `apps`, `components`, `stores`, `resources`, `connections`, `technologies`, `data`, `flows`, `scenarios`, `rules`, `context`, `repositories`, `changes` and `reviews`, and the skills `model`, `flows`, `context`, `change`, `answer` and `review`.',
  });
});

test('a mistyped topic gets the nearest named: a folder, a skill, `recipes` or a recipe; one that is near nothing gets the topics alone', () => {
  const said = (topic: string, recipes: string[] = []) => (guideText(topic, recipes) as { error: string }).error;
  expect(said('scenarois')).toMatch(/^There is no topic `scenarois`\. The nearest is `scenarios`\. The topics are the folders /);
  expect(said('modle')).toMatch(/^There is no topic `modle`\. The nearest is `model`\. /);
  // `recipes` and a recipe are named only where the command gives them: they are its words, not topics.
  expect(said('recipe', ['recipes'])).toMatch(/^There is no topic `recipe`\. The nearest is `recipes`\. /);
  expect(said('recipes')).toMatch(/^There is no topic `recipes`\. The topics are the folders /);
  expect(said('a-lost-repl', ['a-lost-reply', 'a-fork-by-kind'])).toMatch(/^There is no topic `a-lost-repl`\. The nearest is `a-lost-reply`\. /);
  expect(said('a-lost-repl')).toMatch(/^There is no topic `a-lost-repl`\. The topics are the folders /);
  expect(said('zzzzzz', ['a-lost-reply'])).toMatch(/^There is no topic `zzzzzz`\. The topics are the folders /);
});

test('the example review bears the mark of the example change in `read`, so that it read the change as it is', () => {
  expect(EXAMPLES['reviews']?.text.split('\n')[0]).toBe(`read: "${changeMark(parse(EXAMPLES['changes']?.text ?? ''))}"`);
});

test('every example is a file of its folder, and all examples read together as one model with no problem at all: its rule holds, its scenario reaches both endings, its change is laid', () => {
  expect(Object.keys(EXAMPLES).sort()).toEqual([...FOLDER_NAMES].sort());
  for (const [folder, example] of Object.entries(EXAMPLES)) expect(example.path).toMatch(new RegExp(`^${folder}/[a-z0-9-]+\\.yaml$`));
  const model = readModel([{ path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' }, ...Object.values(EXAMPLES).map((example) => ({ path: example.path, text: `${example.text}\n` }))]);
  expect(model.problems).toEqual([]);
  expect(model.records.map((record) => record.kind).sort()).toEqual([...FOLDER_NAMES].sort());
  expect(Object.entries(model.rulings ?? {}).map(([id, ruling]) => [id, ruling.state])).toEqual([['rule-orders-saved-by-checkout', 'holds']]);
  for (const topic of ['features', 'flows']) expect(text(topic), topic).toContain('description: A customer orders tea. The shop saves or refuses the order.');
  const order = model.walks?.['scenario-place-an-order'];
  expect(order?.endings).toEqual({ placed: 1, refused: 1 });
  const course = courseIn(model, 'scenario-place-an-order');
  const results = order?.journeys.map(({ moves, ending }) => {
    const save = moves.at(-1);
    const saved = save?.where['data-order']?.includes('resource-order-table');
    return [ending, { outcome: save?.outcome, status: save?.facts['data-order.status'], saved, words: endingWords(course, ending) }];
  });
  expect(Object.fromEntries(results ?? [])).toEqual({
    placed: { outcome: 'ok', status: 'placed', saved: true, words: 'The order was saved.' },
    refused: { outcome: 'full', status: 'refused', saved: false, words: 'The order was refused.' },
  });
  expect(model.laid?.map((laid) => laid.change)).toEqual(['change-api-on-node']);
});

test('the model guide puts Checkout in a named boundary without changing the reviewed app', () => {
  expect(text('groups')).toContain('Example, groups/group-ordering.yaml:\n  name: Ordering\n  in: app-order-api');
  expect(text('components')).toContain('name: Checkout\n  in: group-ordering');
  expect(text('rules').replace(/\s+/g, ' ')).toContain('A group ID alone or in a list picks its members. In a selector use `within` for a group.');
  expect(parse(EXAMPLES['changes']!.text).base).toEqual({ 'apps/app-order-api': { technology: 'absent' } });
  expect(parse(EXAMPLES['reviews']!.text).read).toBe('0c2350df');
});

test('migration starts with a delivery example and preserves the earlier baseline', () => {
  const guide = text('flows').replace(/\s+/g, ' ');
  for (const phrase of ['ok-empty', 'pinned older CLI', 'separate copy', 'multi-verb', 'trigger inputs', 'by lists missing reply', 'only between format 3 folders']) expect(guide).toContain(phrase);
});

test('folder guides stand alone and publish the same limits and subjects the checker accepts', () => {
  for (const folder of ['context', 'flows']) {
    expect(text(folder + '/').match(/^# .+/gm)).toHaveLength(1);
    expect(text(folder + '/')).toContain(EXAMPLES[folder].path);
    expect(text(folder + '/')).toContain('# ' + folder + ':');
  }
  expect(text('context/').replace(/\s+/g, ' ')).toContain('groups, people, systems, apps, components, stores, resources, connections, technologies, data');
  for (const [folder, key, limit] of [['context', 'must', 300], ['context', 'why', 300], ['changes', 'name', 100], ['reviews', 'summary', 300]] as const) {
    const record = parse(EXAMPLES[folder].text);
    expect(text(folder).replace(/\s+/g, ' ')).toContain(`1 to ${limit} characters`);
    expect(SHAPES[folder].safeParse({ ...record, [key]: 'a'.repeat(limit) }).success).toBe(true);
    expect(SHAPES[folder].safeParse({ ...record, [key]: 'a'.repeat(limit + 1) }).success).toBe(false);
  }
});

test('both arrivals in the guide replay with the stated payload and a quoted or bare route key', () => {
  const block = text('scenarios').split('in place of its trigger:\n')[1].split('\n').slice(0, 5).join('\n');
  const files = Object.values(EXAMPLES).map(e => ({ ...e }));
  files.push({ path: 'seefore.yaml', text: 'format: 3\nname: Shop\n' });
  const scenario = files.find(f => f.path === EXAMPLES.scenarios.path)!;
  scenario.text = scenario.text.replace(/trigger:[\s\S]*?steps:/, block.replace(/^  /gm, '') + '\nsteps:');
  const second = () => trace(readModel(files), 'scenario-place-an-order', { case: 2, took: [] });
  const quoted = second();
  expect(quoted).toMatchObject({ start: { trigger: { name: 'A saved order arrives', data: ['data-order'] } } });
  expect(trace(readModel(files), 'scenario-place-an-order', { case: 3, took: [] })).toHaveProperty('error');
  scenario.text = scenario.text.replace('"on":', 'on:');
  expect(second()).toEqual(quoted);
  scenario.text = scenario.text.replace('    on:', '    true:');
  expect(readModel(files).problems.some(p => p.severity === 'error')).toBe(true);
});
