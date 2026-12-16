// Every recipe of recipes/ reads as its `expect` block says: the faults of its records; for each
// scenario the journeys that reach each ending, why each journey that ends at `review` ends there,
// and what the walk finds, a rule a journey breaks as `rules/<id>`; and the state of each rule.
import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { PREFIX } from '../src/model/folders.ts';
import { courseIn, follow } from '../src/model/follow.ts';
import { RECIPES_OF, guideText } from '../src/model/guide.ts';
import { trace } from '../src/model/trace.ts';
import { readModel } from '../src/model/read.ts';
import { RECIPES, WALK_RULES, judged, read, recipe, sources } from './golden.ts';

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
  expect(list).toContain('**A journey has no clock, no number and one value of each fact.**');
  expect(list).toContain('## Said to be impossible, and how it is said');
});

test('the guide of a folder ends with the recipes that show it in use: each is there and holds a record of that folder, and every recipe stands under a folder', () => {
  const names = recipes.map((name) => name.slice(0, -'.md'.length));
  for (const [folder, shown] of Object.entries(RECIPES_OF)) {
    for (const name of shown) {
      expect(names, `${folder}: ${name}`).toContain(name);
      expect(Object.keys(recipe(`${name}.md`).records).some((id) => id.startsWith(`${PREFIX[folder]}-`)), `${name} holds no record of ${folder}`).toBe(true);
    }
    // The guide of the folder, or of the skill that shares its name and holds the folder's guide.
    const guide = guideText(folder);
    const text = ('text' in guide ? guide.text : '').replace(/\s+/g, ' ');
    const listed = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
    expect(text, folder).toContain(`Recipes that show it in use, each printed whole by \`seefore guide <its name>\`: ${listed}.`);
  }
  expect([...new Set(Object.values(RECIPES_OF).flat())].sort()).toEqual([...names].sort());
  // A folder that no recipe shows says nothing of recipes.
  const none = guideText('technologies');
  expect('text' in none && none.text).not.toContain('Recipes that show it in use');
});

test('a mend that names a recipe names one that is there, by the command that prints it', () => {
  const walk = readFileSync(new URL('../src/model/walk.ts', import.meta.url), 'utf8');
  const named = [...walk.matchAll(/recipe\('([a-z0-9-]+)'\)/g)].map((found) => found[1] as string);
  expect(named.length).toBeGreaterThan(4);
  for (const name of named) expect(recipes, name).toContain(`${name}.md`);
  // What a person reads: the recipe of starting in the middle is named where a journey assumes its start.
  const assumed = read(recipe('starting-in-the-middle.md').records).problems.find((problem) => problem.rule === 'scenario-assumes');
  expect(assumed?.fix).toBe("None, where the journey starts in the middle of a thing's life. `seefore guide starting-in-the-middle` shows it.");
  // And the recipe of work handed over through a store, where a thing is not where a step uses it.
  const absent = read(recipe('work-handed-over-through-a-store.md').records).problems.find((problem) => problem.rule === 'run-absent');
  expect(absent?.fix).toContain('`seefore guide work-handed-over-through-a-store` and `seefore guide telling-the-caller`.');
});

test('a charge request and a status lookup can share a connection. Only the lookup returns the payment', () => {
  const { records } = recipe('a-change-on-their-side.md');
  records['flow-ask-for-charge'].send = { 'connection-shop-status': ['data-order'] };
  delete records['connection-shop-charge'];
  const missing = () => read(records).problems.filter((p) => p.rule === 'run-absent').map((p) => p.record);
  expect(missing()).toEqual(['scenario-trust-a-lost-call-back']);
  const outcomes = records['flow-ask-how-it-went'].outcomes as Record<string, Record<string, unknown>>;
  delete outcomes.ok.reply;
  expect(missing()).toEqual(['scenario-pay-by-card', 'scenario-trust-a-lost-call-back']);
});

test('the recipe of a job taken off a queue shows both ways: a delete that takes it at once, and a read with the delete after the work', () => {
  const { records } = recipe('a-crash-after-taking-a-job.md');
  const verbs = (id: string) => ((records[id]?.['steps'] ?? []) as (string | { flow: string })[]).map((step) => (typeof step === 'string' ? step : step.flow)).map((flow) => ['read', 'delete'].find((verb) => records[flow]?.[verb] !== undefined) ?? 'work');
  expect(verbs('scenario-take-then-work')).toEqual(['delete', 'work']);
  expect(verbs('scenario-work-then-take')).toEqual(['read', 'work', 'delete']);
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

const BILLING = 'one-boundary-in-two-apps.md';
const API_BILLING = 'rule-outside-callers-in-api-billing';
const WORKER_BILLING = 'rule-outside-callers-in-worker-billing';
const SHOP_GATE = 'rule-shop-through-billing';

test('a shared caller needs both billing memberships even without a flow, but the state rule follows the running app', () => {
  const { records } = recipe(BILLING);
  const state = 'rule-only-billing-records-the-answer';
  const moved = (id: string, into: string[]) => read({ ...records, [id]: { ...records[id], in: into } }).rulings;

  const outsideWorker = ['group-api-billing', 'app-worker'];
  expect(moved('component-charges', outsideWorker)).toMatchObject({
    [WORKER_BILLING]: { state: 'broken', breaks: ['connection-charges-processor'] },
    [API_BILLING]: { state: 'holds' },
    [state]: { state: 'broken', breaks: ['flow-submit-charge'] },
    [SHOP_GATE]: { state: 'holds' },
  });
  expect(moved('component-charges', ['app-api', 'group-worker-billing'])).toMatchObject({
    [WORKER_BILLING]: { state: 'holds' },
    [API_BILLING]: { state: 'broken', breaks: ['connection-charges-processor'] },
    [state]: { state: 'holds' },
  });
  expect(moved('component-refunds', outsideWorker)).toMatchObject({
    [WORKER_BILLING]: { state: 'broken', breaks: ['connection-refunds-processor'] },
    [API_BILLING]: { state: 'holds' },
    [state]: { state: 'holds' },
  });
});

test.each(['api', 'worker'])('only the %s membership rule selects a caller in that app alone', (host) => {
  const { records } = recipe(BILLING);
  records['component-checkout'] = { name: 'Checkout', in: `group-${host}-billing` };
  records['connection-checkout-processor'] = { from: 'component-checkout', to: 'system-processor', data: 'data-payment' };
  expect(read(records).rulings).toMatchObject({
    [API_BILLING]: { state: 'holds', looked: host === 'api' ? 3 : 2 },
    [WORKER_BILLING]: { state: 'holds', looked: host === 'worker' ? 3 : 2 },
    [SHOP_GATE]: { state: 'holds' },
  });
});

test('only the shop-wide rule catches a third app bypassing Billing', () => {
  const { records } = recipe(BILLING);
  records['app-admin'] = { name: 'Admin', kind: 'service', in: 'system-shop' };
  const admin = (to: string) => read({ ...records, 'connection-admin-charge': { from: 'app-admin', to, data: 'data-payment' } });
  expect(admin('system-processor').rulings).toMatchObject({
    [API_BILLING]: { state: 'holds', looked: 2 },
    [WORKER_BILLING]: { state: 'holds', looked: 2 },
    [SHOP_GATE]: { state: 'broken', breaks: expect.arrayContaining(['app-admin -> system-processor']) },
  });
  expect(admin('component-charges').rulings?.[SHOP_GATE]?.state).toBe('holds');
  delete records[SHOP_GATE];
  expect(admin('system-processor').problems).toEqual([]);
});

test('a direct call from a customer starts outside the shop and changes no billing ruling', () => {
  const { records } = recipe(BILLING);
  const direct = read({
    ...records,
    'person-customer': { name: 'Customer' },
    'connection-customer-processor': { from: 'person-customer', to: 'system-processor', data: 'data-payment' },
  });
  expect(direct.problems).toEqual([]);
  expect(direct.rulings).toEqual(read(records).rulings);
});

test('a third placement of Refunds is invisible to the two membership checks and still passes the gate', () => {
  const { records } = recipe(BILLING);
  records['app-admin'] = { name: 'Admin', kind: 'service', in: 'system-shop' };
  records['component-refunds']['in'] = ['group-api-billing', 'group-worker-billing', 'app-admin'];
  expect(read(records).problems).toEqual([]);
});

test('the billing rules miss a direct call to a service with no external mark', () => {
  const { records } = recipe(BILLING);
  records['connection-mail'] = { from: 'app-api', to: 'system-mail', data: 'data-payment' };
  const unmarked = read({ ...records, 'system-mail': { name: 'Mail' } });
  const marked = read({ ...records, 'system-mail': { name: 'Mail', external: true } });
  expect(unmarked.rulings).toMatchObject({
    [API_BILLING]: { state: 'holds', looked: 2 },
    [WORKER_BILLING]: { state: 'holds', looked: 2 },
    [SHOP_GATE]: { state: 'holds' },
  });
  expect(marked.rulings).toMatchObject({
    [API_BILLING]: { state: 'broken', looked: 3, breaks: ['connection-mail'] },
    [WORKER_BILLING]: { state: 'holds', looked: 2 },
    [SHOP_GATE]: { state: 'broken' },
  });
});

const LOST_REPLY = 'work-done-and-the-answer-lost.md';

test('Orders knows an explicit refusal, but the same silence can hide two different effects', () => {
  const model = read(recipe(LOST_REPLY).records);
  for (const id of ['scenario-charge-for-an-order', 'scenario-charge-again-without-asking']) {
    const refused = follow(courseIn(model, id), 0, ['ok-refused']);
    expect(refused.cannot).toBeUndefined();
    expect(refused.end?.ending).toBe('refused');
    expect(refused.stops[0]).toMatchObject({ taken: { facts: { 'data-payment.charge': 'refused', 'data-payment.known': 'refused' } } });
  }

  const ask = courseIn(model, 'scenario-charge-for-an-order');
  for (const [result, charge] of [['unanswered', 'made'], ['unheard', 'unset']] as const) {
    const path = follow(ask, 0, [result, 'silent', 'exhausted']);
    expect(path.cannot).toBeUndefined();
    expect(path.end?.ending).toBe('by-hand');
    expect(path.stops).toHaveLength(3);
    for (const stop of path.stops) expect(stop).toMatchObject({ taken: { facts: { 'data-payment.charge': charge, 'data-payment.known': 'unset' } } });
  }
});

test('a second send with unchanged facts breaks the place rule only if the first charge went through', () => {
  const c = courseIn(read(recipe(LOST_REPLY).records), 'scenario-charge-again-without-asking');
  for (const result of ['unanswered', 'unheard']) {
    const path = follow(c, 0, [result, result, 'exhausted']);
    expect(path.cannot).toBeUndefined();
    const second = path.stops[1];
    if (!second || !('choices' in second)) throw new Error('Expected a second charge attempt');
    expect(second.again).toBe(true);
    expect(c.steps[second.step]?.acts).toMatchObject([{ verb: 'send', data: ['data-card'] }]);
    expect(second.taken?.outcome).toBe(result);
    expect(second.taken?.facts).toEqual(second.facts);
    expect(second.broken).toEqual(result === 'unanswered' ? ['rule-charge-a-card-once'] : []);
  }
});

/** Use just the upload block, as a reader copying it from the guide would. */
function upload() {
  const { records } = recipe(LOST_REPLY, 'scenario-upload');
  const steps = records['scenario-upload']['steps'] as { on: Record<string, string> }[];
  const ends = records['scenario-upload']['ends'] as Record<string, { require: Record<string, Record<string, string>> }>;
  return { records, steps, ends };
}

test('the bucket holds the file exactly after a committed put and before a successful delete', () => {
  const { records } = upload();
  expect(Object.keys(records)).toHaveLength(11);
  const model = read(records);
  expect(model.problems).toEqual([]);
  expect(model.walks?.['scenario-upload']?.review).toEqual([]);
  expect(model.rulings?.['rule-stored-in-bucket']).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
  const c = courseIn(model, 'scenario-upload');
  expect(c.steps[0]?.on['ok-answer-lost']).toBe('next');
  expect(c.steps.map((step) => step.acts)).toMatchObject([
    [{ verb: 'create', connection: 'connection-api-bucket', data: ['data-object'] }],
    [{ verb: 'delete', connection: 'connection-api-bucket', data: ['data-object'] }],
  ]);
  // Both successful deletes reach the same ending with the same facts. Replay each way there.
  const paths = [
    [['ok'], 'uploaded', ['stored'], 'confirmed', 'unset'],
    [['ok-answer-lost', 'ok'], 'cleaned', ['stored', 'absent'], 'failed', 'confirmed'],
    [['ok-answer-lost', 'failed-stored'], 'stored-though-failed', ['stored', 'stored'], 'failed', 'failed'],
    [['failed', 'ok'], 'cleaned', ['absent', 'absent'], 'failed', 'confirmed'],
    [['failed', 'failed-empty'], 'cleanup-failed-empty', ['absent', 'absent'], 'failed', 'failed'],
  ] as const;
  for (const [choices, ending, states, put, cleanup] of paths) {
    const path = follow(c, 0, choices);
    expect(path.cannot).toBeUndefined();
    expect(path.end?.ending).toBe(ending);
    const moves = path.stops.map((stop) => ('taken' in stop ? stop.taken : undefined));
    expect(moves.map((move) => move?.outcome)).toEqual(choices);
    expect(moves.map((move) => move?.facts['data-object.status'])).toEqual(states);
    expect(moves.map((move) => move?.where['data-object'])).toEqual(states.map((state) => (state === 'stored' ? ['app-api', 'store-bucket'] : ['app-api'])));
    expect(moves.at(-1)?.facts).toMatchObject({ 'data-upload.put': put, 'data-upload.cleanup': cleanup });
  }
});

test('a lost upload reply cannot go straight to the ending that promises cleanup failed', () => {
  const { records, steps, ends } = upload();
  steps[0].on['ok-answer-lost'] = 'stored-though-failed';
  const unused = { severity: 'info', rule: 'outcome-never-offered', record: 'flow-delete-object', message: expect.stringContaining('`failed-stored`') };
  expect(read(records).problems).toMatchObject([
    unused,
    { severity: 'error', rule: 'run-ending', record: 'scenario-upload', message: expect.stringContaining('`stored-though-failed`') },
  ]);
  delete ends['stored-though-failed'].require['data-upload']['cleanup'];
  expect(read(records).problems).toMatchObject([unused]);
});

test.each([
  { fact: 'put', data: 'data-upload', step: 0, first: 'ok', second: 'failed-stored' },
  { fact: 'status', data: 'data-object', step: 1, first: 'failed-empty', second: 'failed-stored' },
  { fact: 'cleanup', data: 'data-upload', step: 1, first: 'ok', second: 'failed-empty' },
])('swapping two upload routes fails at both endings until their $data.$fact checks are removed', ({ fact, data, step, first, second }) => {
  const { records, steps, ends } = upload();
  const left = steps[step].on;
  const right = steps[1].on;
  [left[first], right[second]] = [right[second], left[first]];
  const { problems } = read(records);
  expect(problems).toHaveLength(2);
  if (fact === 'put') {
    // A confirmed put also skips cleanup. The put result alone must still catch both wrong routes.
    delete ends['stored-though-failed'].require['data-upload']['cleanup'];
    const remaining = read(records).problems;
    expect(remaining.map(p => p.examples)).toEqual(problems.map(p => p.examples));
    expect(remaining.map(p => p.message)).toEqual([expect.stringContaining('data-upload.put'), expect.stringContaining('data-upload.put')]);
  }
  for (const ending of [left[first], right[second]]) {
    expect(problems).toContainEqual(expect.objectContaining({ rule: 'run-ending', record: 'scenario-upload', message: expect.stringContaining(`\`${ending}\``) }));
    const required = ends[ending].require;
    delete required[data][fact];
    if (Object.keys(required[data]).length === 0) delete required[data];
  }
  expect(read(records).problems).toEqual([]);
});

test.each(['ok prefix', 'create verb'])('leaving out the %s sets stored without a write and breaks the bucket rule', (missing) => {
  const { records, steps } = upload();
  const put = records['flow-put-object'];
  const lost = missing === 'ok prefix' ? 'answer-lost' : 'ok-answer-lost';
  if (missing === 'ok prefix') {
    const outcomes = put['outcomes'] as Record<string, unknown>;
    outcomes[lost] = outcomes['ok-answer-lost'];
    delete outcomes['ok-answer-lost'];
    steps[0].on[lost] = 'next';
    delete steps[0].on['ok-answer-lost'];
  } else {
    delete put['create'];
  }
  const model = read(records);
  expect(model.problems.map((problem) => problem.rule)).toEqual(['rules/rule-stored-in-bucket']);
  expect(model.rulings?.['rule-stored-in-bucket']).toMatchObject({ state: 'broken', breaks: ['flow-put-object'], debt: [] });
  expect(model.walks?.['scenario-upload']?.review).toEqual([]);
  const path = follow(courseIn(model, 'scenario-upload'), 0, [lost, 'failed-stored']);
  expect(path.end?.ending).toBe('stored-though-failed');
  expect(path.stops[0]).toMatchObject({ taken: { facts: { 'data-object.status': 'stored' }, where: { 'data-object': ['app-api'] }, broken: ['rule-stored-in-bucket'] } });
});

test('the state rule alone cannot prove a put or a cleanup', () => {
  const deleteInstead = upload().records;
  deleteInstead['flow-put-object']['delete'] = deleteInstead['flow-put-object']['create'];
  delete deleteInstead['flow-put-object']['create'];
  const noDelete = upload().records;
  delete noDelete['flow-delete-object']['delete'];
  const cases = [
    [deleteInstead, 'failed-stored', 'stored', ['app-api']],
    [noDelete, 'ok', 'absent', ['app-api', 'store-bucket']],
  ] as const;
  for (const [records, result, status, places] of cases) {
    const model = read(records);
    expect(model.problems).toEqual([]);
    expect(model.rulings?.['rule-stored-in-bucket']?.state).toBe('holds');
    const path = follow(courseIn(model, 'scenario-upload'), 0, ['ok-answer-lost', result]);
    expect(path.stops[1]).toMatchObject({ taken: { facts: { 'data-object.status': status }, where: { 'data-object': places } } });
  }
});

const RACE = 'one-against-another.md';
const register = () => recipe(RACE, 'scenario-redeem').records;

test('a decline is an answer from the payment service and releases the checkout lock', () => {
  const c = courseIn(read(recipe(RACE).records), 'scenario-pay-with-a-voucher');
  const path = follow(c, 0, ['ok', 'ok-declined', 'ok']);
  expect(c.steps[1]?.acts).toMatchObject([{ verb: 'send', connection: 'connection-checkout-payment', data: ['data-card'] }]);
  expect(path.stops[1]).toMatchObject({ taken: { outcome: 'ok-declined', facts: { 'data-payment.status': 'declined' } } });
  expect(path.stops.at(-1)).toMatchObject({ taken: { facts: { 'data-voucher.status': 'released' } } });
  expect(path.end?.ending).toBe('not-paid');
});

test('only the winning register writes the voucher, and the loser learns its value only by reading it', () => {
  const model = read(register());
  expect(model.problems.map((problem) => problem.rule)).toEqual(['scenario-assumes']);
  const c = courseIn(model, 'scenario-redeem');
  expect(c.starts[0]?.facts['data-code.status']).toBe('available');
  // A decision with the same set would still satisfy the endings. Check the actual operations.
  const codes = { connection: 'connection-register-codes', fields: { from: 'app-register', to: 'store-codes' }, data: ['data-code'] };
  expect(c.steps.map((step) => step.acts)).toMatchObject([[{ ...codes, verb: 'update' }], [{ ...codes, verb: 'read' }]]);
  const won = follow(c, 0, ['ok']);
  expect(won.end?.ending).toBe('redeemed');
  expect(won.stops).toHaveLength(1);
  expect(won.stops[0]).toMatchObject({
    taken: {
      outcome: 'ok',
      facts: { 'data-code.status': 'used', 'data-attempt.reply': 'accepted', 'data-attempt.reread': 'unset' },
      where: { 'data-code': ['app-register', 'store-codes'] },
    },
  });
  for (const [result, ending, reread] of [['ok', 'observed', 'used'], ['failed', 'unconfirmed', 'failed']] as const) {
    const lost = follow(c, 0, ['conflict', result]);
    expect(lost.cannot).toBeUndefined();
    expect(lost.stops[0]).toMatchObject({
      taken: {
        outcome: 'conflict',
        facts: { 'data-code.status': 'used', 'data-attempt.reply': 'refused', 'data-attempt.reread': 'unset' },
        where: { 'data-code': ['app-register'] },
      },
    });
    expect(lost.stops[1]).toMatchObject({ taken: { outcome: result, facts: { 'data-attempt.reread': reread } } });
    expect(lost.end).toMatchObject({
      ending,
      require: [
        { fact: 'data-attempt.reply', is: 'refused', holds: true },
        { fact: 'data-attempt.reread', is: reread, holds: true },
      ],
    });
  }
});

test('the other register changing the voucher proves neither the refusal nor the later observation', () => {
  const withoutReply = register();
  const outcomes = withoutReply['flow-redeem']['outcomes'] as Record<string, { set: Record<string, unknown> }>;
  delete outcomes.conflict.set['data-attempt'];
  const failures = read(withoutReply).problems.filter((problem) => problem.rule === 'run-ending');
  expect(failures).toHaveLength(2);
  for (const ending of ['observed', 'unconfirmed']) {
    expect(failures).toContainEqual(expect.objectContaining({ record: 'scenario-redeem', message: expect.stringContaining(`\`${ending}\``) }));
  }

  const shortcut = register();
  const steps = shortcut['scenario-redeem']['steps'] as { on: Record<string, string> }[];
  steps[0].on.conflict = 'observed';
  expect(read(shortcut).problems.filter((problem) => problem.severity === 'error')).toMatchObject([
    { rule: 'run-ending', record: 'scenario-redeem', message: expect.stringContaining('`observed`') },
  ]);
});

test('requiring an unchanged voucher on refusal would also forbid the other register’s write', () => {
  const records = register();
  const ends = records['scenario-redeem']['ends'] as Record<string, Record<string, unknown>>;
  ends.observed.unchanged = 'data-code';
  expect(read(records).problems.filter((problem) => problem.severity === 'error')).toMatchObject([
    { rule: 'run-changed', record: 'scenario-redeem', message: expect.stringContaining('`observed`') },
  ]);
});

test('retrying the mail call can confirm acceptance, while exhaustion leaves the first failure unchanged', () => {
  const model = read(recipe('a-retry-that-runs-out.md').records);
  for (const id of ['scenario-ship-a-paid-order', 'scenario-no-way-out']) {
    const c = courseIn(model, id);
    for (const [result, ending, mail] of [['ok', 'shipping', 'accepted'], ['exhausted', 'untold', 'unconfirmed']] as const) {
      const path = follow(c, 0, ['ok', 'ok', 'failed', result]);
      expect(path.cannot).toBeUndefined();
      const failed = path.stops.at(-2);
      const retry = path.stops.at(-1);
      expect(failed).toMatchObject({ taken: { outcome: 'failed', facts: { 'data-order.mail': 'unconfirmed' } } });
      expect(retry).toMatchObject({ step: failed?.step, again: true, taken: { outcome: result, facts: { 'data-order.mail': mail } } });
      if (result === 'exhausted') expect(retry).toMatchObject({ taken: { facts: retry?.facts, where: retry?.where } });
      expect(path.end).toMatchObject({ ending, require: expect.arrayContaining([expect.objectContaining({ fact: 'data-order.mail', is: mail, holds: true })]) });
    }
  }
});

const FACT = 'only-one-part-may-change-a-fact.md';
const BOOK = 'scenario-book-a-visit';
const SAVED = 'rule-booking-saved-only-in-its-table';
const booking = () => recipe(FACT, BOOK).records;
const bookingAct = (verb: string) => ({ verb, connection: 'connection-api-bookings', fields: { to: 'resource-bookings' }, data: ['data-booking'] });
const inApi = ['app-booking-api'];
const inTable = [...inApi, 'resource-bookings'];

test('only the successful insert puts the booking in the table', () => {
  const model = read(booking());
  expect(model.records).toHaveLength(11);
  expect(model.problems).toEqual([]);
  expect(model.rulings).toEqual({ [SAVED]: { state: 'holds', looked: 1, breaks: [], debt: [] } });
  const c = courseIn(model, BOOK);
  expect(c.steps).toMatchObject([
    { part: 'app-booking-api', flow: 'flow-check-slot', acts: [bookingAct('read')] },
    { part: 'app-booking-api', flow: 'flow-save-booking', acts: [bookingAct('create')] },
  ]);
  for (const [choices, ending, status, places] of [
    [['ok-free', 'ok'], 'booked', 'saved', inTable],
    [['ok-free', 'failed'], 'not-saved', 'failed', inApi],
    [['ok-taken'], 'slot-taken', 'unset', inApi],
  ] as const) {
    const path = follow(c, 0, choices);
    expect(path.cannot).toBeUndefined();
    expect(path.stops).toHaveLength(choices.length);
    expect(path.stops.at(-1)).toMatchObject({ taken: { outcome: choices.at(-1), facts: { 'data-booking.status': status }, where: { 'data-booking': places } } });
    expect(path.end?.ending).toBe(ending);
  }
});

test.each([true, false])('dropping the insert preserves the saved tag, with a table rule: %s', (guarded) => {
  const records = booking();
  if (!guarded) delete records[SAVED];
  const before = sources(records);
  const save = records['flow-save-booking'];
  delete save['create'];
  // A stray payload invalidates the flow before the state rule can judge it.
  save['data'] = 'data-booking';
  const invalid = readModel(sources(records), { folder: 'original', files: before });
  expect(invalid.problems.filter((p) => p.severity === 'error').map((p) => p.rule)).toEqual(['flow-data']);
  expect(invalid.problems.map((p) => p.rule)).toContain('change-incomplete');
  if (guarded) expect(invalid.rulings?.[SAVED]?.state).toBe('not-judged');
  delete save['data'];
  const model = read(records);
  expect(model.problems.map((p) => p.rule)).toEqual(guarded ? [`rules/${SAVED}`] : []);
  if (guarded) expect(model.rulings?.[SAVED]).toMatchObject({ state: 'broken', breaks: ['flow-save-booking'] });
  const c = courseIn(model, BOOK);
  expect(c.steps[1].acts).toEqual([]);
  const path = follow(c, 0, ['ok-free', 'ok']);
  expect(path.end?.ending).toBe('booked');
  expect(path.stops[1]).toMatchObject({ taken: { outcome: 'ok', facts: { 'data-booking.status': 'saved' }, where: { 'data-booking': inApi }, broken: guarded ? [SAVED] : [] } });
  const compared = readModel(sources(records), { folder: 'original', files: before });
  expect(compared.problems.filter((p) => p.severity === 'error')).toEqual(model.problems);
  expect(compared.problems.filter((p) => p.severity === 'warning')).toMatchObject([
    { rule: 'change-operation', message: expect.stringMatching(/flow-save-booking.*create.*resource-bookings.*data-booking/) },
  ]);
});

test('a delete passes the same booking rule but leaves the table without the booking', () => {
  const records = booking();
  const save = records['flow-save-booking'];
  save['delete'] = save['create'];
  delete save['create'];
  const model = read(records);
  expect(model.problems).toEqual([]);
  expect(model.rulings?.[SAVED]?.state).toBe('holds');
  const c = courseIn(model, BOOK);
  expect(c.steps[1].acts).toMatchObject([bookingAct('delete')]);
  const path = follow(c, 0, ['ok-free', 'ok']);
  expect(path.end?.ending).toBe('booked');
  expect(path.stops[1]).toMatchObject({ taken: { outcome: 'ok', facts: { 'data-booking.status': 'saved' }, where: { 'data-booking': inApi } } });
  const compared = readModel(sources(records), { folder: 'original', files: sources(booking()) });
  expect(compared.problems).toMatchObject([{ severity: 'warning', rule: 'change-operation', message: expect.stringMatching(/create.*delete/) }]);
});

test('dropping just the saved clause keeps the insert and passes until compared with the original ending', () => {
  const records = booking();
  const ends = records[BOOK]['ends'] as { booked: { require: { 'data-booking': Record<string, string> } } };
  delete ends.booked.require['data-booking']['status'];
  const model = read(records);
  expect(model.problems).toEqual([]);
  expect(model.rulings?.[SAVED]?.state).toBe('holds');
  const c = courseIn(model, BOOK);
  expect(c.steps[1].acts).toMatchObject([bookingAct('create')]);
  expect(follow(c, 0, ['ok-free', 'ok']).end?.require).toMatchObject([{ fact: 'data-booking.slot', is: 'free', holds: true }]);
  const compared = readModel(sources(records), { folder: 'original', files: sources(booking()) });
  expect(compared.problems).toMatchObject([{ severity: 'warning', rule: 'change-ending', message: expect.stringMatching(/#booked.*data-booking.status: saved/) }]);
});

const APPROVE = 'scenario-approve-a-booking';
const withApproval = () => ({ ...booking(), ...recipe(FACT, APPROVE).records });

test('approval happens locally even when the update fails, so a table rule on the decision would reject the deciding flow', () => {
  const records = withApproval();
  const model = read(records);
  expect(model.problems).toEqual([]);
  expect(model.rulings?.[SAVED]?.state).toBe('holds');
  const c = courseIn(model, APPROVE);
  expect(c.steps).toMatchObject([
    { part: 'app-booking-api', flow: 'flow-decide-booking', acts: [] },
    { part: 'app-booking-api', flow: 'flow-save-approval', acts: [bookingAct('update')] },
  ]);
  for (const [outcome, ending, status, places] of [['ok', 'recorded', 'saved', inTable], ['failed', 'unsaved', 'failed', inApi]] as const) {
    const path = follow(c, 0, ['approved', outcome]);
    expect(path.stops[0]).toMatchObject({ taken: { outcome: 'approved', facts: { 'data-booking.decision': 'approved', 'data-booking.status': 'unset' }, where: { 'data-booking': inApi } } });
    expect(path.stops[1]).toMatchObject({ taken: { outcome, facts: { 'data-booking.decision': 'approved', 'data-booking.status': status }, where: { 'data-booking': places } } });
    expect(path.end?.ending).toBe(ending);
  }
  const wrong = { ...records[SAVED], name: 'Approve only at the table', change: { 'data-booking': 'decision' }, to: 'approved' };
  const forced = read({ ...records, 'rule-approve-at-table': wrong });
  expect(forced.problems).toMatchObject([{ rule: 'rules/rule-approve-at-table', record: 'flow-decide-booking' }]);
  expect(forced.rulings?.['rule-approve-at-table']).toMatchObject({ state: 'broken', breaks: ['flow-decide-booking'] });
});

test('dropping the approval update still reaches recorded but breaks the table rule only at that flow', () => {
  const records = withApproval();
  const before = sources(records);
  delete records['flow-save-approval']['update'];
  const model = read(records);
  expect(model.problems).toMatchObject([{ severity: 'error', rule: `rules/${SAVED}`, record: 'flow-save-approval' }]);
  expect(model.rulings?.[SAVED]).toMatchObject({ state: 'broken', breaks: ['flow-save-approval'] });
  expect(model.walks?.[BOOK]?.broken).toEqual([]);
  const c = courseIn(model, APPROVE);
  expect(c.steps[1].acts).toEqual([]);
  const path = follow(c, 0, ['approved', 'ok']);
  expect(path.end?.ending).toBe('recorded');
  expect(path.stops[1]).toMatchObject({
    taken: {
      outcome: 'ok',
      facts: { 'data-booking.decision': 'approved', 'data-booking.status': 'saved' },
      where: { 'data-booking': inApi },
      broken: [SAVED],
    },
  });
  const compared = readModel(sources(records), { folder: 'original', files: before });
  expect(compared.problems.filter((p) => p.severity === 'error')).toEqual(model.problems);
  expect(compared.problems.filter((p) => p.severity === 'warning')).toMatchObject([
    { rule: 'change-operation', record: 'flow-save-approval', message: expect.stringMatching(/update.*resource-bookings.*data-booking/) },
  ]);
});

const WORKER = 'a-job-that-runs-again-later.md';
const runs = [
  { scenario: 'scenario-first-run', start: 0, status: 'queued', tries: 'left' },
  { scenario: 'scenario-later-run', start: 0, status: 'due', tries: 'left' },
  { scenario: 'scenario-later-run', start: 1, status: 'due', tries: 'last' },
] as const;

test('only the two callers report starting assumptions and all recovery rules hold without debt', () => {
  const model = read(recipe(WORKER).records);
  expect(model.problems).toMatchObject([
    { severity: 'info', rule: 'scenario-assumes', record: 'scenario-first-run' },
    { severity: 'info', rule: 'scenario-assumes', record: 'scenario-later-run' },
  ]);
  const holds = { state: 'holds', looked: 1, breaks: [], debt: [] };
  expect(model.rulings).toEqual({
    'rule-reschedule-with-tries-left': { ...holds, looked: 2 },
    'rule-manual-on-last-try': holds,
    'rule-recovery-in-jobs': holds,
  });
});

test.each(runs)('$scenario with tries $tries claims the job, submits once and records recovery only after a timeout', ({ scenario, start, status, tries }) => {
  const model = read(recipe(WORKER).records);
  const c = courseIn(model, scenario);
  expect(c.starts[start]?.facts).toEqual({ 'data-job.status': status, 'data-job.tries': tries, 'data-job.reply': 'unset' });
  const update = [{ verb: 'update', connection: 'connection-worker-jobs', data: ['data-job'] }];
  expect(c.steps.map((step) => step.acts)).toMatchObject([update, [], [{ verb: 'send', connection: 'connection-worker-provider', data: ['data-job'] }], update]);

  const paths = [
    { choices: ['ok', 'ok'], ending: 'accepted', reply: 'accepted', saved: 'claimed' },
    { choices: ['ok', 'timeout', 'failed'], ending: 'stranded', reply: 'unknown', saved: 'claimed' },
    tries === 'left'
      ? { choices: ['ok', 'timeout', 'ok-scheduled'], ending: 'rescheduled', reply: 'unknown', saved: 'due' }
      : { choices: ['ok', 'timeout', 'ok-manual'], ending: 'manual', reply: 'unknown', saved: 'manual' },
  ];
  const walked = model.walks?.[scenario]?.journeys.filter((journey) => journey.case === start);
  expect(walked?.map((journey) => journey.ending).sort()).toEqual(paths.map((path) => path.ending).sort());
  for (const { choices, ending, reply, saved } of paths) {
    const path = follow(c, start, choices);
    expect(path.cannot).toBeUndefined();
    expect(path.stops[0]).toMatchObject({ taken: { facts: { 'data-job.status': 'claimed', 'data-job.reply': 'unset' }, where: { 'data-job': ['app-worker', 'store-jobs'] } } });
    const required = [{ fact: 'data-job.reply', is: reply, holds: true }];
    if (ending !== 'accepted') required.push({ fact: 'data-job.status', is: saved, holds: true });
    expect(path.stops.at(-1)).toMatchObject({ taken: { facts: { 'data-job.status': saved, 'data-job.reply': reply }, left: [{ ending, require: required }] } });
    expect(path.end).toMatchObject({ ending, require: required });
  }
});

test('a later run cannot use the old due mark to claim it rescheduled after a failed write', () => {
  const { records } = recipe(WORKER);
  const steps = records['scenario-later-run']['steps'] as { on: Record<string, string> }[];
  steps[1].on['stranded'] = 'rescheduled';
  const errors = read(records).problems.filter((problem) => problem.severity === 'error');
  expect(errors).toMatchObject([{ rule: 'run-ending', record: 'scenario-later-run', message: expect.stringContaining('`rescheduled`') }]);
});

test('a wrong requirement inside dispatch is reported once at the hidden file for both callers', () => {
  const { records } = recipe(WORKER);
  const ends = records['scenario-dispatch-job']['ends'] as Record<string, { require: Record<string, Record<string, string>> }>;
  ends['rescheduled'].require['data-job']['status'] = 'manual';
  const errors = read(records).problems.filter((problem) => problem.severity === 'error');
  expect(errors).toMatchObject([
    { rule: 'run-ending', file: 'scenarios/scenario-dispatch-job.yaml', message: expect.stringContaining('`rescheduled`'), shownIn: ['scenario-first-run', 'scenario-later-run'] },
  ]);
});

test.each([
  { outcome: 'ok-scheduled', allowed: 'left', rule: 'rule-reschedule-with-tries-left' },
  { outcome: 'ok-manual', allowed: 'last', rule: 'rule-manual-on-last-try' },
])('without the guard on $outcome, $rule still requires tries to be $allowed', ({ outcome, allowed, rule }) => {
  const { records } = recipe(WORKER);
  const outcomes = records['flow-save-recovery']['outcomes'] as Record<string, Record<string, unknown>>;
  delete outcomes[outcome]['when'];
  const model = read(records);
  expect(model.problems.filter((problem) => problem.severity === 'error')).toMatchObject([{ rule: `rules/${rule}`, record: 'flow-save-recovery' }]);
  expect(model.rulings?.[rule]).toEqual({ state: 'broken', looked: 3, breaks: ['flow-save-recovery'], debt: [] });
  for (const { scenario, start, tries } of runs) {
    const path = follow(courseIn(model, scenario), start, ['ok', 'timeout', outcome]);
    expect(path.cannot).toBeUndefined();
    expect(path.stops.at(-1)).toMatchObject({ taken: { broken: tries === allowed ? [] : [rule] } });
  }
});

test('a worker on its last try cannot grant itself another try in the scheduling write', () => {
  const { records } = recipe(WORKER);
  const outcomes = records['flow-save-recovery']['outcomes'] as Record<string, Record<string, unknown>>;
  delete outcomes['ok-scheduled']['when'];
  outcomes['ok-scheduled']['set'] = { 'data-job': { status: 'due', tries: 'left' } };
  const model = read(records);
  expect(model.rulings?.['rule-reschedule-with-tries-left']).toMatchObject({ state: 'broken', breaks: ['flow-save-recovery'] });
  const path = follow(courseIn(model, 'scenario-later-run'), 1, ['ok', 'timeout', 'ok-scheduled']);
  expect(path.end?.ending).toBe('rescheduled');
  expect(path.stops.at(-1)).toMatchObject({
    facts: { 'data-job.tries': 'last' },
    taken: { facts: { 'data-job.status': 'due', 'data-job.tries': 'left' }, broken: ['rule-reschedule-with-tries-left'] },
  });
});

test.each(runs)('$scenario with tries $tries distinguishes the recovery update from the earlier claim and a delete', ({ scenario, start, tries }) => {
  const [outcome, status, ending] = tries === 'left' ? ['ok-scheduled', 'due', 'rescheduled'] : ['ok-manual', 'manual', 'manual'];
  const rule = 'rule-recovery-in-jobs';
  for (const verb of ['update', 'omitted', 'delete']) {
    const { records } = recipe(WORKER);
    const save = records['flow-save-recovery'];
    if (verb === 'delete') save['delete'] = save['update'];
    if (verb !== 'update') delete save['update'];
    const model = read(records);
    const missing = verb === 'omitted';
    expect(model.problems.filter((p) => p.rule !== 'scenario-assumes').map((p) => p.rule)).toEqual(missing ? [`rules/${rule}`] : []);
    expect(model.rulings?.[rule]).toMatchObject({ state: missing ? 'broken' : 'holds', breaks: missing ? ['flow-save-recovery'] : [], debt: [] });
    const c = courseIn(model, scenario);
    const acts = missing ? [] : [{ verb, connection: 'connection-worker-jobs', fields: { to: 'store-jobs' }, data: ['data-job'] }];
    expect(c.steps.at(-1)).toMatchObject({ flow: 'flow-save-recovery', part: 'app-worker', acts });
    const path = follow(c, start, ['ok', 'timeout', outcome]);
    const stored = ['app-worker', 'store-jobs'];
    expect(path.stops[0]).toMatchObject({ taken: { facts: { 'data-job.status': 'claimed' }, where: { 'data-job': stored } } });
    expect(path.stops.at(-1)).toMatchObject({ taken: {
      outcome, facts: { 'data-job.status': status }, where: { 'data-job': verb === 'delete' ? ['app-worker'] : stored }, broken: missing ? [rule] : [],
    } });
    expect(path.end?.ending).toBe(ending);
  }
});

test('an end rule sees stranded jobs in both callers unless they send the return to review', () => {
  const { records } = recipe(WORKER);
  const rule = 'rule-recover-job';
  records[rule] = { kind: 'end', name: 'Save a next action after a timeout', after: { 'data-job': { reply: 'unknown' } }, must: { 'data-job': { status: ['due', 'manual'] } } };
  const callers = ['scenario-first-run', 'scenario-later-run'];
  expect(read(records).rulings?.[rule]).toEqual({ state: 'broken', looked: 6, breaks: callers.map((id) => `${id} at stranded`), debt: [] });
  for (const id of callers) {
    const steps = records[id]['steps'] as { on: Record<string, string> }[];
    steps[1].on['stranded'] = 'review';
    delete (records[id]['ends'] as Record<string, unknown>)['stranded'];
  }
  const unfinished = read(records);
  expect(unfinished.rulings?.[rule]).toEqual({ state: 'holds', looked: 3, breaks: [], debt: [] });
  for (const id of callers) expect(unfinished.walks?.[id]?.review).toEqual(['scenario-dispatch-job.stranded']);
});

test('the rule of state that the recipe start-three-then-wait names holds in a row with a stop, and breaks where the three are started together', () => {
  const { records } = recipe('start-three-then-wait.md');
  const rule = { kind: 'state', name: 'A card is charged only once the stock is reserved', change: { 'data-order': 'payment' }, to: 'charged', must: { 'data-order': { stock: 'reserved' } } };
  const model = read({ ...records, 'rule-charge-only-reserved': rule });
  expect(model.walks?.['scenario-in-a-row-with-a-stop']?.broken).toEqual(['rule-all-three-tried-when-one-fails']);
  expect(model.walks?.['scenario-place-order']?.broken).toEqual(['rule-charge-only-reserved']);
});

function readRecipe(name: string) {
  const { records, expected } = recipe(name);
  const model = read(records);
  return { model, expected };
}

test.each(recipes)('the recipe %s reads with the faults it expects', (name) => {
  const { model, expected } = readRecipe(name);
  const said = [...new Set(model.problems.filter((problem) => problem.severity !== 'info' && !WALK_RULES.has(problem.rule) && !judged(problem.rule)).map((problem) => problem.rule))].sort();
  expect(said).toEqual([...expected.static].sort());
});

test.each(recipes)('the scenarios of the recipe %s walk as it expects', (name) => {
  const { model, expected } = readRecipe(name);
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
  const { model, expected } = readRecipe(name);
  const want = Object.fromEntries(Object.entries(expected).filter(([key]) => key.startsWith('rule-')).map(([id, state]) => [id, sorted(String(state))]));
  const got = Object.fromEntries(Object.keys(model.rulings ?? {}).map((id) => [id, stateOf(model, id)]));
  expect(got).toEqual(want);
});

test('lookup distinguishes an empty answer from a timeout and keeps the earlier result on a failed refresh', () => {
  const { records } = recipe('a-lookup-that-finds-nothing.md');
  const model = read(records);
  for (const [id, paths] of [
    ['scenario-choose-name', ['ok-found.ok-taken', 'ok-empty.ok-free', 'timeout']],
    ['scenario-refresh-name', ['timeout', 'ok-found.timeout', 'ok-empty.timeout', 'ok-found.ok-empty', 'ok-empty.ok-found', 'ok-found.ok-found', 'ok-empty.ok-empty']],
  ] as const) {
    for (const path of paths) {
      const run = follow(courseIn(model, id), 0, path.split('.'));
      expect(run.end?.require.every(test => test.holds), path).toBe(true);
      const stop = run.stops.at(-1)!;
      if (!('taken' in stop) || !stop.taken) throw new Error(path);
      expect(Boolean(stop.taken.where['data-lookup'])).toBe(path !== 'timeout');
      if (path.endsWith('.timeout')) {
        expect(run.end?.ending).toBe('stale');
        expect(stop.taken.facts).toMatchObject({ 'data-lookup.match': path.split('.')[0].slice(3), 'data-attempt.status': 'failed' });
      }
    }
  }
});

test.each(['rename', 'timeout', 'unchosen'])('lookup fails at the consumer after %s', edit => {
  const { records } = recipe('a-lookup-that-finds-nothing.md');
  delete records['scenario-refresh-name'];
  const steps = records['scenario-choose-name'].steps as { on: Record<string, string> }[];
  const on = steps[0].on;
  if (edit === 'rename') {
    for (const map of [on, records['flow-look-up-name'].outcomes as Record<string, unknown>]) {
      map.empty = map['ok-empty'];
      delete map['ok-empty'];
    }
  } else {
    on.timeout = 'next';
    if (edit === 'unchosen') {
      (records['flow-use-answer'].outcomes as Record<string, unknown>)['ok-error'] = { name: 'Report the timeout', when: { 'data-attempt': { status: 'failed' } } };
      steps[1].on['ok-error'] = 'unavailable';
    }
  }
  expect(read(records).problems).toContainEqual(expect.objectContaining({ rule: 'run-absent', message: expect.stringContaining('flow-use-answer') }));
});

test('only an unreplaced committed delete on this shelf is reported by the selected read', () => {
  const { records } = recipe('starting-in-the-middle.md');
  const model = read(records);
  const observed = trace(model, 'scenario-forget', { ending: 'forgotten' });
  if (!('show' in observed)) throw new Error(JSON.stringify(observed));
  expect(observed.steps.at(-1)).toMatchObject({ taken: { afterDelete: [{ data: 'data-mark', target: 'store-db', step: 'flow-remove-mark' }] } });
  for (const edit of ['first', 'rolled-back', 'rewrite', 'replace', 'other']) {
    const copy = structuredClone(records);
    const remove = copy['flow-remove-mark'];
    const steps = ['flow-put-mark', 'flow-remove-mark', 'flow-read-mark'];
    if (edit === 'first') steps.splice(0, 2);
    if (edit === 'rolled-back') remove.outcomes = { failed: { name: 'Failed' } };
    if (edit === 'replace') remove.create = remove.delete;
    if (edit === 'rewrite') {
      copy['flow-rewrite'] = { ...copy['flow-put-mark'], name: 'Restore' };
      steps.splice(2, 0, 'flow-rewrite');
    }
    if (edit === 'other') {
      copy['resource-history'] = { name: 'History', kind: 'table', in: 'store-db' };
      copy['connection-history'] = { ...copy['connection-marks'], to: 'resource-history' };
      copy['flow-read-mark'].read = { 'connection-history': ['data-mark'] };
    }
    delete copy['flow-read-mark'].outcomes;
    copy['scenario-forget'].steps = steps.map(flow => ({ flow, on: flow === 'flow-read-mark' ? { ok: 'forgotten' } : flow === 'flow-remove-mark' && edit === 'rolled-back' ? { failed: 'next' } : undefined }));
    const result = trace(read(copy), 'scenario-forget', { ending: 'forgotten' });
    if (!('show' in result)) throw new Error(edit + JSON.stringify(result));
    expect(result.steps.at(-1), edit).toMatchObject({ taken: { outcome: 'ok' } });
    expect(result.steps.at(-1), edit).not.toHaveProperty('taken.afterDelete');
  }
});

test('unchanged compares final facts even after a committed update', () => {
  const { records } = recipe('starting-in-the-middle.md');
  records['flow-put-mark'].update = records['flow-put-mark'].create;
  delete records['flow-put-mark'].create;
  const root = records['scenario-forget'];
  root.steps = [{ flow: 'flow-put-mark', on: { ok: 'checked' } }];
  root.ends = { checked: { name: 'Checked', unchanged: 'data-mark' } };
  for (const age of ['fresh', 'removed']) {
    root.init = { 'data-mark': { age } };
    const model = read(records);
    const result = trace(model, 'scenario-forget', { ending: 'checked' });
    if (!('show' in result)) throw new Error(JSON.stringify(result));
    expect(result.steps[0]).toMatchObject({ taken: { operations: [{ verb: 'update', applied: true }] } });
    expect(model.problems.some(p => p.rule === 'run-changed')).toBe(age === 'removed');
  }
});

test('operation controls distinguish deletion, a missing write and a second destination', () => {
  const { records } = recipe('only-one-part-may-change-a-fact.md');
  const capture = records['flow-capture'];
  const altered = read({ ...records, 'flow-capture': { ...capture, create: undefined, delete: capture.create } });
  expect(altered.rulings?.['rule-keep-captures'].breaks).toEqual(['flow-capture']);
  const { delete: removed, ...local } = records['flow-remove-batch'];
  expect(read({ ...records, 'flow-remove-batch': local }).rulings?.['rule-remove-from-stream'].breaks).toEqual(['flow-remove-batch']);
  const extra = read({ ...records, 'resource-audit': { name: 'Audit', kind: 'table', in: 'store-db' },
    'connection-audit': { ...records['connection-engine-orders'], to: 'resource-audit' },
    'flow-save-order': { ...records['flow-save-order'], create: { 'connection-engine-orders': ['data-order'], 'connection-audit': ['data-order'] } } });
  expect(extra.rulings?.['rule-order-changes-only-in-its-table'].state).toBe('holds');
  expect(extra.rulings?.['rule-no-order-copy'].breaks).toContain('flow-save-order');
});

test('shared lock flows take their host from each flow step, never a scenario call', () => {
  const { records } = recipe('one-module-in-two-apps.md');
  const model = read(records);
  for (const [id, host] of [['scenario-check-out', 'app-server'], ['scenario-handle-payment-event', 'app-worker']]) {
    const t = trace(model, id, { ending: 'done' });
    if (!('show' in t)) throw new Error(JSON.stringify(t));
    expect(t.steps.flatMap(s => s.kind === 'flow' && s.actor === 'component-locks' ? [s.host] : [])).toEqual([host, host]);
  }
  records['scenario-lock'] = { name: 'Lock', hidden: true, steps: [{ flow: 'flow-take-cart-lock', in: 'app-worker', on: { ok: 'held', busy: 'busy' } }], ends: { held: { name: 'Held.' }, busy: { name: 'Busy.' } } };
  (records['scenario-check-out'].steps as unknown[])[0] = { scenario: 'scenario-lock', in: 'app-server', on: { held: 'next', busy: 'refused' } };
  expect(read(records).problems.some(p => p.rule === 'step-form' && p.message.includes('enters a scenario'))).toBe(true);
});

test('moving the same cancellation between the two shared steps changes the outcome', () => {
  const model = read(recipe('a-rollback-that-two-journeys-run.md').records);
  for (const [when, ending, state] of [['after', 'too-late', 'placed'], ['before', 'cancelled', 'cancelled']]) {
    const t = trace(model, `scenario-cancel-${when}-release`, { ending });
    if (!('show' in t)) throw new Error(JSON.stringify(t));
    expect(t.steps.flatMap(s => s.kind === 'call' && 'scenario' in s ? [s.scenario] : [])).toEqual(['scenario-open-return', 'scenario-give-back-stock']);
    expect(t.steps.at(-1)).toMatchObject({ taken: { facts: { 'data-order.status': state, 'data-stock.status': 'free' } } });
    expect(t.steps.findIndex(s => s.id === 'flow-take-late-cancel')).toBe(when === 'before' ? 2 : 4);
  }
});

test('retrying a check keeps one submission while a fresh send/check pair records two', () => {
  const model = read(recipe('a-code-sent-back.md').records);
  for (const [id, path, sends, ending] of [
    ['scenario-sign-in-with-a-code', 'ok.ok.ok.wrong.ok', 1, 'signed-in'],
    ['scenario-submit-again', 'ok.ok.ok.wrong.ok.ok', 2, 'signed-in'],
    ['scenario-submit-again', 'ok.ok.ok.wrong.ok.wrong', 2, 'refused'],
  ] as const) {
    const t = trace(model, id, { case: 1, took: path.split('.') });
    if (!('show' in t)) throw new Error(JSON.stringify(t));
    expect(t.steps.filter(s => 'flow' in s && s.flow === 'flow-send-code')).toHaveLength(sends);
    expect(t.show.ending).toBe(ending);
  }
});

test('warehouse exhaustion is offered on every retry, while two explicit calls give a fixed bound', () => {
  const name = 'a-retry-that-runs-out.md';
  const { records } = recipe(name);
  const id = 'scenario-ship-a-paid-order';
  const model = read(records);
  const run = (took: string[]) => trace(model, id, { case: 1, took });
  expect(run(['ok', 'exhausted'])).toHaveProperty('error');
  for (const failed of [['failed'], ['failed', 'failed']]) {
    const t = run(['ok', ...failed]);
    if (!('show' in t)) throw new Error(JSON.stringify(t));
    expect(t.steps.at(-1)).toMatchObject({ facts: { 'data-order.status': 'paid' }, choices: expect.arrayContaining([expect.objectContaining({ id: 'exhausted', offered: true })]) });
    expect(run(['ok', ...failed, 'exhausted', 'ok'])).toMatchObject({ show: { ending: 'given-up' } });
  }
  const snippet = readFileSync(RECIPES + name, 'utf8').split('```text\n')[1].split('```')[0];
  (records[id].steps as unknown[]).splice(1, 1, ...parse(snippet));
  const two = read(records);
  for (const [took, ending] of [['ok.ok.ok', 'shipping'], ['ok.failed.ok.ok', 'shipping'], ['ok.failed.failed.ok', 'given-up']])
    expect(trace(two, id, { case: 1, took: took.split('.') })).toMatchObject({ show: { ending } });
  expect(trace(two, id, { case: 1, took: ['ok', 'failed', 'failed', 'failed'] })).toHaveProperty('error');
});

test('both booking and release can observe expiry without a clock', () => {
  const model = read(recipe('a-thing-that-expires.md').records);
  for (const [took, ending] of [['expired', 'too-late'], ['no-answer.exhausted.expired', 'not-booked']])
    expect(trace(model, 'scenario-book-a-held-seat', { case: 1, took: took.split('.') })).toMatchObject({ show: { ending } });
});

test('a refusal with an untried sibling breaks the end rule in both early-stop scenarios', () => {
  const { model } = readRecipe('start-three-then-wait.md');
  const id = 'rule-all-three-tried-when-one-fails';
  expect(model.rulings?.[id]).toMatchObject({ state: 'broken', looked: 16, breaks: [
    'scenario-in-a-row-with-a-stop at undone', 'scenario-stop-at-the-first-failure at undone',
  ] });
  expect(model.walks?.['scenario-place-order']?.broken).toEqual([]);
});

test('the batch records the current failed post even when the previous delivery was successful', () => {
  const { records } = recipe('a-batch-tried-again-whole.md');
  const id = 'scenario-task-handed-out-again';
  const attempt = () => follow(courseIn(read(records), id), 0, ['failed', 'ok']);
  expect(attempt().end?.ending).toBe('failed');
  expect(attempt().stops[0]).toMatchObject({ taken: { facts: { 'data-message.followed': 'delivered', 'data-attempt.post': 'failed' } } });
  const steps = records[id].steps as { when: unknown }[];
  steps[1].when = { 'data-message': { followed: 'delivered' } };
  expect(attempt().end?.ending).toBe('delivered');
  expect(attempt().end?.require.some(test => !test.holds)).toBe(true);
});

test('a stale cache hit and an expired read both refuse a quote, removing the gate exposes the stale write', () => {
  const { records } = recipe('a-store-and-its-cache.md');
  const id = 'scenario-quote-price';
  const reader = courseIn(read(records), id);
  expect(follow(reader, 0, ['ok', 'ok']).end?.ending).toBe('refused');
  expect(follow(reader, 0, ['expired']).end?.ending).toBe('refused');
  expect(follow(reader, 1, ['ok', 'ok']).end?.ending).toBe('quoted');
  delete (records[id].steps as { when?: unknown }[])[1].when;
  expect(read(records).rulings?.['rule-quote-current-price']?.state).toBe('broken');
});

test('the charge status can change on an empty send, and a failed put changes no stored fact', () => {
  const { records } = recipe(LOST_REPLY);
  records['flow-charge-card'].send = { 'connection-orders-charge': [] };
  const draft = read(records);
  const charge = follow(courseIn(draft, 'scenario-charge-for-an-order'), 0, ['unanswered', 'silent', 'exhausted']);
  expect(charge.stops[0]).toMatchObject({ taken: { request: { sent: false }, facts: { 'data-payment.charge': 'made' } } });
  expect(draft.rulings?.['rule-charge-observed']?.state).toBe('holds');
  const rule = 'rule-empty-after-failure';
  expect(draft.rulings?.[rule]?.state).toBe('holds');
  records[rule].at = 'connection-api-bucket';
  expect(read(records).rulings?.[rule]).toMatchObject({ state: 'broken', breaks: ['flow-put-object'] });
});

test('an update can commit without changing the ending tag', () => {
  const { records } = recipe('starting-in-the-middle.md');
  const id = 'scenario-refresh-mark';
  const path = trace(read(records), id, { case: 1, took: ['ok'] });
  if (!('show' in path)) throw new Error(JSON.stringify(path));
  expect(path.steps[0]).toMatchObject({ taken: { operations: [{ verb: 'update', applied: true }] } });
  const outcomes = records['flow-refresh-mark'].outcomes as Record<string, { set: unknown }>;
  outcomes.ok.set = { 'data-mark': { age: 'removed' } };
  expect(read(records).problems).toContainEqual(expect.objectContaining({ rule: 'run-changed', record: id }));
});
