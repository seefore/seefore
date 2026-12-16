// The golden rows of spec/01-base.md, each a test: the marker, the files, and the base rules.
import { expect, test } from 'vitest';
import { changeMark } from '../src/model/mark.ts';
import { goldenModel, read, told, verdict } from './golden.ts';

const SHOP = { 'system-shop': { name: 'Shop' } };

test('`seefore.yaml` (`format: 3`, `name: Shop`) + plain YAML record: PASS', () => {
  expect(verdict(SHOP)).toEqual(['PASS']);
  expect(read(SHOP)).toMatchObject({ name: 'Shop', records: [{ kind: 'systems', id: 'system-shop', file: 'systems/system-shop.yaml', fields: { name: 'Shop' } }] });
});

test('a model folder with no `seefore.yaml`: marker-missing', () => {
  expect(verdict(SHOP, false, null)).toEqual(['ERROR: marker-missing']);
});

test('`format: "3"`, or `format: 4`: marker-format', () => {
  expect(verdict(SHOP, false, 'format: "3"\nname: Shop\n')).toEqual(['ERROR: marker-format']);
  expect(verdict(SHOP, false, 'format: 4\nname: Shop\n')).toEqual(['ERROR: marker-format']);
});

test('an earlier model needs explicit payloads, trigger inputs and responses before updating the marker', () => {
  for (const format of [1, 2]) {
    const { problems, records } = read(SHOP, `format: ${format}\nname: Shop\n`);
    expect(records).toEqual([]);
    expect(problems).toMatchObject([{ rule: 'marker-format', fix: expect.stringContaining('Changing the marker alone cannot convert the records') }]);
    expect(problems[0].fix).toContain('seefore guide flows');
  }
});

test.each([1, 2, 4, 12])('format %i takes priority over an unfamiliar key, a missing name and unreadable records', (format) => {
  const model = read({ 'app-shop': '[' }, `future: true\nformat: ${format}\n`);
  expect(model.records).toEqual([]);
  expect(model.walks).toBeUndefined();
  expect(model.problems).toMatchObject([{
    file: 'seefore.yaml', field: 'format', line: 2, column: 9, severity: 'error', rule: 'marker-format',
    message: `This model uses format ${format}. This Seefore reads format 3.`,
    fix: expect.stringContaining(format > 3 ? 'Upgrade Seefore' : 'Rewrite the earlier model'),
  }]);
});

test.each(['', '0', '-1', '4.5', '"3"'])('invalid format %s keeps the other marker diagnostics', (format) => {
  const marker = `${format ? 'format: ' + format + '\n' : ''}name: Shop\nextra: true\n`;
  expect(read(SHOP, marker).problems.map((p) => p.rule).sort()).toEqual(['marker-format', 'unknown-key']);
});

test('a marker of format 1, or one that does not read, beside records of that format: marker-format alone, and no record is read', () => {
  const old = { 'owners/owner-team.yaml': { name: 'Team' }, 'app-api': { name: 'API', in: 'system-shop', owner: 'owner-team' } };
  for (const marker of ['format: 1\nname: Shop\n', 'format: [\n']) {
    expect(verdict(old, true, marker)).toEqual(['ERROR: marker-format']);
    expect(read(old, marker).records).toEqual([]);
  }
});

test('a file with a comment, an anchor or a key twice: yaml-strict', () => {
  for (const text of ['name: Shop # a note\n', 'name: &shop Shop\n', 'name: Shop\nname: Shop\n']) expect(verdict({ 'systems/system-shop.yaml': text }), text).toEqual(['ERROR: yaml-strict']);
});

test('a key `1: x` or `true: x`, or a `%YAML 1.2` directive: yaml-strict', () => {
  for (const text of ['name: Shop\n1: x\n', 'name: Shop\ntrue: x\n', '%YAML 1.2\n---\nname: Shop\n']) expect(verdict({ 'systems/system-shop.yaml': text }), text).toEqual(['ERROR: yaml-strict']);
});

test('`flow/flow-pay.yaml`, or `notes/todo.yaml`: unknown-folder', () => {
  expect(verdict({ ...SHOP, 'flow/flow-pay.yaml': { name: 'Pay' } })).toEqual(['ERROR: unknown-folder']);
  expect(verdict({ ...SHOP, 'notes/todo.yaml': { name: 'Todo' } })).toEqual(['ERROR: unknown-folder']);
});

test('`technologies/tech-go.yaml` and `data/data-receipt.yaml`, which no other record names: record-unused, for each', () => {
  const problems = read({ ...SHOP, 'tech-go': { name: 'Go' }, 'data-receipt': { name: 'Receipt' } }).problems;
  expect(problems.map((problem) => `${problem.severity} ${problem.rule} ${problem.record}`)).toEqual(['info record-unused data-receipt', 'info record-unused tech-go']);
});

test('an app whose component alone a connection names, and a store whose table alone one names: PASS; then a second component of that app, which none names: part-alone', () => {
  const model = {
    ...SHOP,
    'person-shopper': { name: 'Shopper' },
    'app-web': { name: 'Web', in: 'system-shop', kind: 'service' },
    'component-cart': { name: 'Cart', in: 'app-web' },
    'store-db': { name: 'Database', in: 'system-shop', kind: 'database' },
    'resource-orders': { name: 'Orders', in: 'store-db', kind: 'table' },
    'connection-shopper-cart': { from: 'person-shopper', to: 'component-cart' },
    'connection-cart-orders': { from: 'component-cart', to: 'resource-orders', access: 'write' },
  };
  expect(verdict(model, true)).toEqual(['PASS']);
  const alone = read({ ...model, 'component-mailer': { name: 'Mailer', in: 'app-web' } }).problems;
  expect(alone.map((problem) => `${problem.severity} ${problem.rule} ${problem.record}`)).toEqual(['info part-alone component-mailer']);
});

test('a record with the key `color: red`: unknown-key', () => {
  expect(verdict({ 'system-shop': { name: 'Shop', color: 'red' } })).toEqual(['ERROR: unknown-key']);
});

test('`name: " Stripe "`, `name: "Line 1\\nLine 2"`, `description: "   "`: string-format', () => {
  for (const text of ['name: " Stripe "\n', 'name: "Line 1\\nLine 2"\n', 'name: Stripe\ndescription: "   "\n']) expect(verdict({ 'systems/system-stripe.yaml': text }), text).toEqual(['ERROR: string-format']);
});

test('`name: "Line 1\\u2028Line 2"` or `name: "Line 1\\u0085Line 2"`: string-format, each breaks a line', () => {
  for (const text of ['name: "Line 1\\u2028Line 2"\n', 'name: "Line 1\\u0085Line 2"\n']) expect(verdict({ 'systems/system-stripe.yaml': text }), text).toEqual(['ERROR: string-format']);
});

test('`add: {}` or `update: {apps/app-api: {}}` in a change; `points: {}` in a review: list-unique, an empty map', () => {
  const change = (body: Record<string, unknown>) => ({ name: 'A change', prompt: 'Make it so.', ...body });
  const app = { 'app-api': { name: 'API', in: 'system-shop', kind: 'service' } };
  expect(verdict({ ...SHOP, ...app, 'change-x': change({ add: {} }) })).toEqual(['ERROR: list-unique']);
  expect(verdict({ ...SHOP, ...app, 'change-x': change({ update: { 'apps/app-api': {} } }) })).toEqual(['ERROR: list-unique']);
  const input = change({});
  expect(verdict({ ...SHOP, 'change-x': input, 'review-x': { read: changeMark(input), points: {} } })).toEqual(['ERROR: list-unique']);
});

test('`to: [burned, burned]` or `by: [read, read]` in a rule; a `trigger`, an `init`, a `when` or a `require` list with one item twice; a state map with a tag twice: list-unique, an item twice; an empty list of tags: state-ref', () => {
  const rule = (body: Record<string, unknown>) => verdict({ ...goldenModel(), 'rule-a': { name: 'A rule', ...body } });
  expect(rule({ kind: 'state', change: { 'data-voucher': 'status' }, to: ['burned', 'burned'], must: { 'data-voucher': { status: 'locked' } } })).toEqual(['ERROR: list-unique']);
  expect(rule({ kind: 'place', data: 'data-voucher', at: 'resource-vouchers', by: ['read', 'read'], never: true })).toEqual(['ERROR: list-unique']);
  const scenario = (change: (s: Record<string, unknown>, steps: unknown[]) => void) => {
    const m = goldenModel();
    change(m['scenario-pay'], m['scenario-pay']['steps'] as unknown[]);
    return m;
  };
  // Two state maps that say the same with their Data in another order are one item.
  const both = { 'data-voucher': { status: 'locked' }, 'data-card': { status: 'active' } };
  const turned = { 'data-card': { status: 'active' }, 'data-voucher': { status: 'locked' } };
  expect(rule({ kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned', must: [both, turned] })).toEqual(['ERROR: list-unique']);
  // It is called what it is, a state map, as in the `require` of an ending.
  const twice = read({ ...goldenModel(), 'rule-a': { name: 'A rule', kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned', must: [both, turned] } }).problems.find((problem) => problem.rule === 'list-unique');
  expect(twice?.message).toBe('The second state map in `must` is the same as an item before it. Keep one.');
  const trigger = scenario((s) => (s['trigger'] = [s['trigger'], s['trigger']]));
  expect(verdict(trigger)).toEqual(['ERROR: list-unique']);
  // So too a `when`, of a step and of a result, and the `require` of an ending: each a list of state maps.
  const stepWhen = scenario((_s, steps) => (steps[1] = { flow: 'flow-pass', when: [both, turned] }));
  expect(verdict(stepWhen)).toEqual(['ERROR: list-unique']);
  const required = scenario((s) => ((s['ends'] as Record<string, Record<string, unknown>>)['stopped'] = { name: 'Stopped.', require: [both, turned] }));
  expect(verdict(required)).toEqual(['ERROR: list-unique']);
  // A mapping twice is said as the same as one before it, at its place.
  expect(read(trigger).problems.find((problem) => problem.rule === 'list-unique')?.message).toBe('The second trigger is the same as an item before it. Keep one.');
  expect(verdict(scenario((s) => (s['init'] = [{ 'data-card': { status: 'active' } }, { 'data-card': { status: 'active' } }])))).toEqual(['ERROR: list-unique']);
  const when = (status: unknown) => scenario((_, steps) => (steps[4] = { flow: 'flow-burn', when: { 'data-payment': { status } }, on: { ok: 'paid' } }));
  expect(verdict(when(['approved', 'approved']))).toEqual(['ERROR: list-unique']);
  expect(verdict(when([]))).toEqual(['ERROR: state-ref']);
});

test('two files of one id: id-unique', () => {
  expect(verdict({ ...SHOP, 'apps/app-api.yaml': { name: 'API', in: 'system-shop', kind: 'service' }, 'stores/app-api.yaml': { name: 'API', in: 'system-shop', kind: 'database' } })).toContain('ERROR: id-unique');
});

test('`apps/app-api.yaml` beside `rules/app-api.yaml`, and a connection to `app-api`: id-unique at both files, and rule-id; the connection is not faulted, and every rule is not-judged', () => {
  const model = {
    ...SHOP,
    'person-shopper': { name: 'Shopper' },
    'apps/app-api.yaml': { name: 'API', in: 'system-shop', kind: 'service' },
    'rules/app-api.yaml': { kind: 'shape', name: 'Named as the app is', never: { kind: 'topic' } },
    'connection-shopper-api': { from: 'person-shopper', to: 'app-api' },
  };
  expect(told(model).sort()).toEqual(['id-unique apps/app-api.yaml', 'id-unique rules/app-api.yaml', 'rule-id rules/app-api.yaml']);
  expect(read(model).rulings).toEqual({ 'app-api': { state: 'not-judged', breaks: [], debt: [] } });
});

test('`stores/store-bad.yaml` that does not read, and a connection to `store-bad`: yaml-strict alone, the file still holds its id', () => {
  const model = { ...SHOP, 'app-api': { name: 'API', in: 'system-shop', kind: 'service' }, 'stores/store-bad.yaml': 'name: [\n', 'connection-api-bad': { from: 'app-api', to: 'store-bad', access: 'write' } };
  expect(told(model)).toEqual(['yaml-strict stores/store-bad.yaml']);
});

test('`people/shopper.yaml`, and a connection from `shopper`: person-id alone, the record is read', () => {
  const model = { ...SHOP, 'app-api': { name: 'API', in: 'system-shop', kind: 'service' }, 'people/shopper.yaml': { name: 'Shopper' }, 'connection-shopper-api': { from: 'shopper', to: 'app-api' } };
  expect(told(model)).toEqual(['person-id people/shopper.yaml']);
});

test('`apps/app-api.yaml` with `colour: red` and `in: system-shopp`: unknown-key alone; app-in once the key is mended', () => {
  expect(verdict({ ...SHOP, 'app-api': { name: 'API', in: 'system-shopp', kind: 'service', colour: 'red' } })).toEqual(['ERROR: unknown-key']);
  expect(verdict({ ...SHOP, 'app-api': { name: 'API', in: 'system-shopp', kind: 'service' } })).toEqual(['ERROR: app-in']);
});

test('a record with a fault of its own form brings no fault to what names it: a Data with a tag twice leaves the flows that set it alone', () => {
  const model = {
    ...SHOP,
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'data-order': { name: 'Order', states: { status: ['saved', 'saved'] } },
    'flow-save': { name: 'Save', at: 'app-api', outcomes: { ok: { name: 'Saved', set: { 'data-order': { status: 'saved' } } } } },
    'feature-ordering': { name: 'Ordering' },
    'scenario-order': { name: 'Order', feature: 'feature-ordering', steps: ['flow-save'] },
  };
  expect(told(model)).toEqual(['data-states data/data-order.yaml']);
});

test('a value of the wrong kind is told under the rule of its field: `in` of an app, a description, the endings, the outcomes', () => {
  const app = { 'app-api': { name: 'API', in: 'system-shop', kind: 'service' } };
  expect(verdict({ ...SHOP, 'app-api': { name: 'API', in: 5, kind: 'service' } })).toEqual(['ERROR: app-in']);
  expect(verdict({ ...SHOP, 'system-stock': { name: 'Stock', description: 5 } })).toEqual(['ERROR: string-format']);
  expect(verdict({ ...SHOP, ...app, 'flow-x': { name: 'X', at: 'app-api', outcomes: ['ok'] } })).toEqual(['ERROR: flow-outcomes']);
  expect(verdict({ ...SHOP, ...app, 'feature-f': { name: 'F' }, 'flow-x': { name: 'X', at: 'app-api' }, 'scenario-x': { name: 'X', feature: 'feature-f', steps: ['flow-x'], ends: ['done'] } })).toEqual(['ERROR: ending-form']);
});

// ---- carried from the release before v1: the fixes that teach, which no row of spec/ says, since they hold no meaning of the model

test('the fix of an id that does not fit its folder is the command that renames it; one with another folder’s word may be a file to move', () => {
  const fixOf = (files: Record<string, string | Record<string, unknown>>, rule: string) => read({ ...SHOP, ...files }).problems.find((problem) => problem.rule === rule);
  expect(fixOf({ 'apps/monitoring.yaml': { name: 'Monitoring', in: 'system-shop', kind: 'service' } }, 'app-id')?.fix).toBe('Run `seefore rename monitoring app-monitoring`: it renames the file and every place that names it.');
  expect(fixOf({ 'apps/store-front.yaml': { name: 'Store front', in: 'system-shop', kind: 'service' } }, 'app-id')).toMatchObject({
    message: 'The id `store-front` begins with `store-`, the word of `stores/`, and the file is in `apps/`: an id there is `app-<name>`.',
    fix: 'If it is an app, run `seefore rename store-front app-store-front`. If it is a store, move the file to `stores/`.',
  });
  expect(fixOf({ 'technologies/tech.yaml': { name: 'Tech' } }, 'tech-id')?.fix).toBe('Give it a name after the word: run `seefore rename tech tech-<name>`.');
  // Two files hold the id: the command names it by its path. An id of bad form, and a change, are renamed by hand.
  expect(fixOf({ 'people/clerk.yaml': { name: 'Clerk' }, 'technologies/clerk.yaml': { name: 'Clerk' } }, 'person-id')?.fix).toBe('Run `seefore rename people/clerk person-clerk`: it renames the file and every place that names it.');
  expect(fixOf({ 'apps/App-Api.yaml': { name: 'API', in: 'system-shop', kind: 'service' } }, 'app-id')?.fix).toBe('Rename the file to `app-<name>.yaml`.');
  expect(fixOf({ 'changes/refund.yaml': { name: 'Refund', prompt: 'Refund it.' } }, 'change-id')?.fix).toBe('Rename the file to `change-<name>.yaml`.');
});

test('fixes that teach: an app in an app becomes a component of its host; a store in `via` becomes one connection to it from each side; a store in a store puts both in the system', () => {
  const model = read({
    ...SHOP,
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'app-web': { name: 'Web', in: 'app-api', kind: 'browser' },
    'store-orders': { name: 'Orders', in: 'system-shop', kind: 'database' },
    'store-jobs': { name: 'Jobs', in: 'store-orders', kind: 'kv' },
    'connection-web-api': { from: 'app-web', to: 'app-api', via: ['store-orders'] },
  });
  const said = (rule: string) => model.problems.find((problem) => problem.rule === rule);
  expect(said('app-in')).toMatchObject({ message: '`in` names `app-api`, which is an app: it names a system or a group. An app is in a system, not in another app.', fix: 'If it runs only inside the host, write it as a component of the host. If it runs on its own, put both apps in the system.' });
  expect(said('store-in')).toMatchObject({ message: '`in` names `store-orders`, which is a store: it names a system, an app or a group. A store is never in a store.' });
  expect(said('store-in')?.fix).toContain('Put both stores in the system.');
  expect(said('connection-via')?.fix).toBe('Write one connection to the store from each side, and take it out of `via`.');
});

// ---- A word that is no name, where a name is wanted: said by the word, with why, at its own place.

/** A flow of the golden model's gateway with one result more, its key written as given, quotes and all. */
const withResult = (key: string) => ({ ...goldenModel(), 'flows/flow-switch.yaml': `name: Switch it\nat: app-gateway\noutcomes:\n  ok:\n    name: It is on\n  ${key}:\n    name: It is off\n` });
/** The errors of a model, each as its rule, its place, what it says and how it is mended. */
const faults = (files: Parameters<typeof read>[0]) =>
  read(files)
    .problems.filter((problem) => problem.severity === 'error')
    .map((problem) => ({ rule: problem.rule, at: `${problem.file}:${problem.line}:${problem.column}`, message: problem.message, fix: problem.fix }));
const OTHER_NAME = 'Pick another name. The word is refused in quotes too, so that the file reads the same with every YAML reader.';
const AS_A_TAG = 'Rename it: lowercase words of letters and digits joined by hyphens, a letter first.';

test('a result of a flow named `off`, in quotes or not: flow-outcomes, at the key, naming the word and what a YAML reader may take it for; so for each word, and `unset` says its own', () => {
  const off = { rule: 'flow-outcomes', at: 'flows/flow-switch.yaml:6:3', message: '`off` is a word that a YAML reader may take for false, not for text: it cannot be a name.', fix: OTHER_NAME };
  expect(faults(withResult('off'))).toEqual([off]);
  // Quotes make it text for every reader, and it is refused all the same: unquoted somewhere else, it would be read as another value.
  expect(faults(withResult('"off"'))).toEqual([off]);
  const taken = (word: string) => /may take for (\w+),/.exec(faults(withResult(`"${word}"`))[0]?.message ?? '')?.[1];
  expect(Object.fromEntries(['true', 'yes', 'on', 'y', 'false', 'no', 'off', 'n', 'null'].map((word) => [word, taken(word)]))).toEqual({ true: 'true', yes: 'true', on: 'true', y: 'true', false: 'false', no: 'false', off: 'false', n: 'false', null: 'nothing' });
  expect(faults(withResult('unset'))).toEqual([{ rule: 'flow-outcomes', at: 'flows/flow-switch.yaml:6:3', message: '`unset` is the state of a fact that nothing has set yet: it cannot be a name.', fix: 'Pick another name: `unset` is the word for a fact that nothing has set, in a condition.' }]);
});

test('the same of an ending, a group of states and a route: the rule of its type, naming the word', () => {
  const said = (change: (m: ReturnType<typeof goldenModel>) => void) => {
    const m = goldenModel();
    change(m);
    return faults(m).map(({ rule, message, fix }) => `${rule}: ${message} / ${fix}`);
  };
  expect(said((m) => ((m['scenario-pay']['ends'] as Record<string, unknown>)['no'] = { name: 'Not paid.' }))).toEqual([`ending-form: \`no\` is a word that a YAML reader may take for false, not for text: it cannot be a name. / ${OTHER_NAME}`]);
  expect(said((m) => (m['data-card']['states'] = { on: ['active', 'expired'] }))).toEqual([`data-states: \`on\` is a word that a YAML reader may take for true, not for text: it cannot be a name. / ${OTHER_NAME}`]);
  expect(said((m) => ((m['scenario-pay']['steps'] as unknown[])[0] = { flow: 'flow-verify', on: { yes: 'stopped' } }))).toEqual([`route-outcome: \`yes\` is a word that a YAML reader may take for true, not for text: it cannot be a name. / ${OTHER_NAME}`]);
});

test('a key of another form than its mapping takes: said by the word written, with its own fault, the first where it has several; a point of a review has its own form', () => {
  expect(faults(withResult('Not OK'))).toEqual([{ rule: 'flow-outcomes', at: 'flows/flow-switch.yaml:6:3', message: '`Not OK` is no tag: lowercase words of letters and digits joined by hyphens, a letter first.', fix: AS_A_TAG }]);
  // Too long and of the wrong form: its length is said, once.
  const long = `A${'a'.repeat(40)}`;
  expect(faults(withResult(long))).toEqual([{ rule: 'flow-outcomes', at: 'flows/flow-switch.yaml:6:3', message: `\`${long}\` has 41 characters. A key of \`outcomes\` may have at most 40.`, fix: 'Shorten it to the limit the message gives.' }]);
  // A key written as `""` is said as an empty name, not as a pair of marks with nothing between them.
  expect(faults(withResult('""')).map(({ message }) => message)).toEqual(['An empty name is no tag: lowercase words of letters and digits joined by hyphens, a letter first.']);
  // A point's id may begin with a digit, so it is not held to the form of a tag.
  const input = { name: 'A change', prompt: 'Change it.' };
  const review = (id: string) => ({ ...goldenModel(), 'change-x': input, 'review-x': { read: changeMark(input), points: { [id]: { name: 'A point', severity: 'note', about: ['need'], finding: 'Something is not right.' } } } });
  expect(faults(review('Not OK')).map(({ rule, message, fix }) => `${rule}: ${message} / ${fix}`)).toEqual(['review-point: `Not OK` is no id of a point: lowercase words of letters and digits joined by hyphens. / Rename it: lowercase words of letters and digits joined by hyphens.']);
  expect(faults(review('2-of-them'))).toEqual([]);
});

test('a reserved word and a name of another form as a value, a tag of a fact or the id of a step: the same words, and a mend that fits', () => {
  const said = (change: (m: ReturnType<typeof goldenModel>) => void) => {
    const m = goldenModel();
    change(m);
    return faults(m).map(({ rule, message, fix }) => `${rule}: ${message} / ${fix}`);
  };
  expect(said((m) => (m['data-card']['states'] = { status: ['active', 'off'] }))).toEqual([`data-states: \`off\` is a word that a YAML reader may take for false, not for text: it cannot be a name. / ${OTHER_NAME}`]);
  expect(said((m) => ((m['scenario-pay']['steps'] as unknown[])[1] = { flow: 'flow-pass', id: 'null' }))).toEqual([`step-id: \`null\` is a word that a YAML reader may take for nothing, not for text: it cannot be a name. / ${OTHER_NAME}`]);
  expect(said((m) => (m['data-card']['states'] = { status: ['active', 'Not OK'] }))).toEqual([`data-states: The second id in \`states.status\` is no tag: lowercase words of letters and digits joined by hyphens, a letter first. / ${AS_A_TAG}`]);
  // A field that takes one tag or a list of them mends the one as it mends an item of the list.
  const to = (value: unknown) => said((m) => (m['rule-a'] = { kind: 'state', name: 'A rule', change: { 'data-voucher': 'status' }, to: value, must: { 'data-voucher': { status: 'locked' } } }));
  expect(to('Not OK')).toEqual([`rule-shape: \`to\` is no tag: lowercase words of letters and digits joined by hyphens, a letter first. / ${AS_A_TAG}`]);
  expect(to(['Not OK'])).toEqual([`rule-shape: The first id in \`to\` is no tag: lowercase words of letters and digits joined by hyphens, a letter first. / ${AS_A_TAG}`]);
});

test('a key `true` or `null` with no quotes, which YAML reads as a value before any name is asked for: yaml-strict, naming the word and what it is read as; a number says so too', () => {
  const key = (written: string) => faults(withResult(written)).map(({ rule, at, message, fix }) => `${rule} ${at}: ${message} / ${fix}`);
  const other = 'Pick another name for the key. Where a name is wanted, the word is refused in quotes too.';
  expect(key('true')).toEqual([`yaml-strict flows/flow-switch.yaml:6:3: YAML reads the key \`true\` as true, not as text. A key must be plain text. / ${other}`]);
  expect(key('null')).toEqual([`yaml-strict flows/flow-switch.yaml:6:3: YAML reads the key \`null\` as nothing, not as text. A key must be plain text. / ${other}`]);
  expect(key('False')).toEqual([`yaml-strict flows/flow-switch.yaml:6:3: YAML reads the key \`False\` as false, not as text. A key must be plain text. / ${other}`]);
  expect(key('12')).toEqual(['yaml-strict flows/flow-switch.yaml:6:3: YAML reads the key `12` as a number, not as text. A key must be plain text. / Write each key as plain text, such as `name`.']);
  // `~` is nothing too, and no word that quotes would make a name of. A colon with no key before it names no word at all: none is made up for it.
  expect(key('~')).toEqual(['yaml-strict flows/flow-switch.yaml:6:3: YAML reads the key `~` as nothing, not as text. A key must be plain text. / Pick a name for the key.']);
  expect(key('')).toEqual(['yaml-strict flows/flow-switch.yaml:6:1: This key is empty. A key must be plain text. / Write each key as plain text, such as `name`.']);
});

test('stage titles that look like record ids leave unused technologies and Data unused', () => {
  const m = goldenModel();
  m['tech-unused'] = { name: 'Unused technology' };
  m['data-unused'] = { name: 'Unused data' };
  const written = m['scenario-pay']['steps'] as unknown[];
  written.splice(1, 0, { stage: 'tech-unused' });
  written.unshift({ stage: 'data-unused' });
  const result = read(m);
  expect(result.problems.filter((p) => p.rule === 'record-unused').map((p) => p.record)).toEqual(['data-unused', 'tech-unused']);
  expect(result.walks?.['scenario-pay']).toBeDefined();
});

test('marker repairs preserve both required keys and keep notes out of the marker', () => {
  const marker = (text: string) => read({}, text).problems[0];
  expect(marker('').fix).toMatch(/format: 3.*name: Shop/);
  expect(marker('format: 3\nname: Shop # sale').fix).not.toContain('description');
  expect(marker('format: "3"\nname: Shop').message).toContain('numeric `format: 3`');
  expect(read({}, 'format: 3\nname: "Shop # sale"').problems).toEqual([]);
});

test('restore needed records, distinguish short lists and avoid secondary YAML errors', () => {
  const errors = (text: string) => read({ 'data-job': text }).problems.filter(p => p.severity === 'error');
  expect(errors('')[0].fix).toContain('Restore the record');
  expect(errors('name: Job\nstates: {status: [held]}')[0].message).toContain('one tag');
  expect(errors('name: Job\nstates: {status: [held, free]}')).toEqual([]);
  expect(errors('name: Job\nstates:\n  status:\n\tname: [held, free]')).toMatchObject([{ line: 4, message: expect.stringMatching(/tab/i) }]);
  expect(errors('name: Job\nname: Work')).toMatchObject([{ message: expect.stringContaining('twice') }]);
  for (const prefix of ['', '---\n'])
    expect(errors(prefix + 'name: Job\n---\nname: Work')).toMatchObject([{ line: prefix ? 3 : 2, fix: expect.stringContaining('Keep the first document') }]);
  const m = goldenModel();
  m['scenario-pay'].steps = [{ flow: 'flow-verify', on: {} }];
  expect(read(m).problems.find(p => p.rule === 'list-unique')?.fix).toContain('Omit `on`');
});

test('postpone unchanged checks on unreadable Data and point to the source instead', () => {
  const m = goldenModel();
  m['scenario-pay'].ends = { paid: { name: 'Paid.', unchanged: 'data-payment' }, stopped: { name: 'Stopped.' } };
  const broken = read({ ...m, 'data-payment': 'name: [' });
  expect(broken.problems.some(p => p.rule === 'ending-form')).toBe(false);
  expect(broken.notWalked?.['scenario-pay']).toContain('data-payment');
  expect(read(m).problems.some(p => p.rule === 'ending-form')).toBe(false);
  expect(read({ ...m, 'data-payment': { name: 'Payment' } }).problems.some(p => p.rule === 'ending-form')).toBe(true);
});
