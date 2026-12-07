// Every recipe of recipes/ reads as its `expect` block says: the faults of its records; for each
// scenario the journeys that reach each ending, why each journey that ends at `review` ends there,
// and what the walk finds, a rule a journey breaks as `rules/<id>`; and the state of each rule.
import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { RECIPES, WALK_RULES, judged, read, recipe } from './golden.ts';

const recipes = readdirSync(RECIPES).filter((name) => name.endsWith('.md') && name !== 'README.md').sort();

type Journeys = { ends: Record<string, number>; review: string[]; issues: string[] };

test('there are recipes to read', () => {
  expect(recipes.length).toBeGreaterThan(10);
});

test('the list of the recipes holds each recipe once, leads only to recipes that are there, and says what seefore leaves out', () => {
  const list = readFileSync(`${RECIPES}README.md`, 'utf8');
  // A row of the list is what `seefore guide recipes` and the website read: the recipe first, then what it shows.
  const rows = [...list.matchAll(/^\| \[([a-z0-9-]+\.md)\]\(\1\) \| .+? \|$/gm)].map((row) => row[1] as string);
  expect(rows.sort()).toEqual(recipes);
  for (const [, to] of list.matchAll(/\]\(([^)]+)\)/g)) expect(recipes, to).toContain(to);
  expect(list).toContain('**seefore never walks interleavings.**');
  expect(list).toContain('**A journey holds one of each Data.**');
});

test('every recipe that a recipe names is there', () => {
  for (const name of recipes) {
    for (const [, to] of readFileSync(RECIPES + name, 'utf8').matchAll(/`([a-z0-9-]+\.md)`/g)) expect(recipes, `${name} names ${to}`).toContain(to);
  }
});

test('the recipe many-of-one-kind holds the four ways to write several things of one kind, each with its recipe', () => {
  const text = readFileSync(`${RECIPES}many-of-one-kind.md`, 'utf8');
  for (const about of ['All of them together', 'Each one of them', 'Two that differ', 'One against another']) expect(text).toContain(`| ${about} |`);
  for (const to of ['a-batch-tried-again-whole.md', 'two-roles-of-one-kind.md', 'one-against-another.md']) expect(text).toContain(`\`${to}\``);
});

test('in the recipe a-batch-tried-again-whole a rule of state does not see the second post, and one place for all the endpoints breaks the rule of place where nothing is wrong', () => {
  const { records } = recipe('a-batch-tried-again-whole.md');
  const PLACE = 'rule-an-endpoint-takes-a-message-once';
  // Setting `delivered` again is no change, so a rule of state on that change holds where the whole task is tried again.
  const once = { kind: 'state', name: 'An endpoint takes a message only while its delivery is pending', change: { 'data-message': 'followed' }, to: 'delivered', must: { 'data-message': { followed: 'pending' } } };
  const byState = read({ ...records, 'rule-once-by-state': once });
  expect(byState.walks?.['scenario-try-the-whole-task-again']?.broken).toEqual([PLACE]);
  expect(byState.rulings?.['rule-once-by-state']?.state).toBe('holds');
  // With the other endpoints at the place of the followed one, a post to them looks like a second post to it.
  const onePlace = read({ ...records, 'connection-worker-others': { ...records['connection-worker-others'], to: 'system-endpoint' } });
  expect(onePlace.walks?.['scenario-deliver-a-message']?.broken).toEqual([PLACE]);
});

test('the rule of state that the recipe start-three-then-wait names holds in a row with a stop, and breaks where the three are started together', () => {
  const { records } = recipe('start-three-then-wait.md');
  const rule = { kind: 'state', name: 'A card is charged only once the stock is reserved', change: { 'data-order': 'payment' }, to: 'charged', must: { 'data-order': { stock: 'reserved' } } };
  const model = read({ ...records, 'rule-charge-only-reserved': rule });
  expect(model.walks?.['scenario-in-a-row-with-a-stop']?.broken).toEqual([]);
  expect(model.walks?.['scenario-place-order']?.broken).toEqual(['rule-charge-only-reserved']);
});

test.each(recipes)('the recipe %s reads with the faults it expects', (name) => {
  const { records, expected } = recipe(name);
  const said = [...new Set(read(records).problems.filter((problem) => problem.severity !== 'info' && !WALK_RULES.has(problem.rule) && !judged(problem.rule)).map((problem) => problem.rule))].sort();
  expect(said).toEqual([...expected.static].sort());
});

test.each(recipes)('the scenarios of the recipe %s walk as it expects', (name) => {
  const { records, expected } = recipe(name);
  const model = read(records);
  for (const [id, want] of Object.entries(expected).filter(([key]) => key.startsWith('scenario-')) as [string, Journeys][]) {
    const walked = model.walks?.[id];
    const { review: _review, ...ends } = walked?.endings ?? {};
    const found = model.problems.filter((problem) => problem.file === `scenarios/${id}.yaml` && WALK_RULES.has(problem.rule)).map((problem) => problem.rule);
    const issues = [...new Set([...found, ...(walked?.broken ?? []).map((rule) => `rules/${rule}`)])].sort();
    expect({ ends, review: walked?.review, issues }, `${name}: ${id}`).toEqual({ ends: want.ends, review: want.review, issues: [...want.issues].sort() });
  }
});

/** A rule's state as a recipe says it: `holds`, or `broken: <what breaks it>`, with what the judging warns of it in brackets. */
function stateOf(model: ReturnType<typeof read>, id: string): string {
  const ruling = model.rulings?.[id];
  const warned = model.problems.filter((problem) => problem.record === id && ['rule-looks-at-nothing', 'rule-debt-paid'].includes(problem.rule)).map((problem) => problem.rule);
  return `${ruling?.state}${ruling?.breaks.length ? `: ${ruling.breaks.join(', ')}` : ''}${warned.length > 0 ? ` (${warned.join(', ')})` : ''}`;
}

/** A state as a recipe writes it, with what breaks it in the order the judging gives. */
const sorted = (state: string) => state.replace(/^(\w[\w-]*): ([^(]+)/, (_, word: string, breaks: string) => `${word}: ${breaks.trim().split(', ').sort().join(', ')}`).trim();

test.each(recipes)('the rules of the recipe %s come to the states it expects', (name) => {
  const { records, expected } = recipe(name);
  const model = read(records);
  const want = Object.fromEntries(Object.entries(expected).filter(([key]) => key.startsWith('rule-')).map(([id, state]) => [id, sorted(String(state))]));
  const got = Object.fromEntries(Object.keys(model.rulings ?? {}).map((id) => [id, stateOf(model, id)]));
  expect(got).toEqual(want);
});
