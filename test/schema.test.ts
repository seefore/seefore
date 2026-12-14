import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ajv } from 'ajv';
import { expect, test } from 'vitest';
import { FOLDER_NAMES } from '../src/model/folders.ts';
import { schemas } from '../src/model/schema.ts';
import { goldenModel } from './golden.ts';

const SCHEMA = fileURLToPath(new URL('../schema/', import.meta.url));

test('the files in schema/ are what the shapes write now', () => {
  const names = [...FOLDER_NAMES, 'seefore'].map((name) => `${name}.schema.json`).sort();
  expect(Object.keys(schemas()).sort()).toEqual(names);
  expect(readdirSync(SCHEMA).filter((name) => name.endsWith('.json')).sort()).toEqual(names);
  for (const [name, text] of Object.entries(schemas())) expect(readFileSync(SCHEMA + name, 'utf8'), `${name}: run "npm run schema"`).toBe(text);
});

test('how the check mends a fault is its own word, and no keyword of JSON Schema: no schema holds it', () => {
  for (const [name, text] of Object.entries(schemas())) expect(text, name).not.toContain('"mend"');
});

/** Whether the schema of a folder passes a record. The other schemas are at hand by their file names, as the schema of a change refers to them. */
const passes = (folder: string, record: unknown): boolean => {
  const ajv = new Ajv({ strict: false });
  const all = schemas();
  for (const [name, text] of Object.entries(all)) if (name !== `${folder}.schema.json`) ajv.addSchema(JSON.parse(text) as object, name);
  return ajv.compile(JSON.parse(all[`${folder}.schema.json`] as string))(record) as boolean;
};

test('the review schema distinguishes decisions, comments and the two evidence forms', () => {
  const question = { name: 'Window', finding: 'No limit.', severity: 'question', about: ['need'] };
  const settled = { ...question, recommendation: 'What limit?', status: 'settled', comments: [{ by: 'person', say: 'A week.' }] };
  const accepts = (point: unknown) => passes('reviews', { read: '0123cafe', points: { window: point } });
  expect(accepts(question)).toBe(false);
  expect(accepts({ ...settled, show: { kind: 'trace', scenario: 'scenario-return', took: ['ok', 'ok'] } })).toBe(true);
  expect(accepts({ ...settled, show: { kind: 'diagram', focus: ['app-shop'] } })).toBe(true);
  expect(accepts({ ...settled, show: { kind: 'diagram', focus: ['app'] } })).toBe(false);
  expect(accepts({ ...settled, show: { kind: 'diagram', focus: ['app-shop'], highlight: ['unknown-shop'] } })).toBe(false);
  expect(accepts({ ...settled, severity: 'block' })).toBe(false);
  expect(accepts({ ...settled, status: 'closed' })).toBe(false);
  expect(accepts({ ...settled, comments: ['Yes.'] })).toBe(false);
  expect(accepts({ ...settled, show: { kind: 'diagram', focus: ['app-shop', 'app-shop'] } })).toBe(false);
  expect(accepts({ ...settled, show: { kind: 'trace', scenario: 'scenario-return', took: [], focus: ['app-shop'] } })).toBe(false);
});

test('every record of the golden model passes the schema of its folder', () => {
  const folders: Record<string, string> = { feature: 'features', system: 'systems', person: 'people', app: 'apps', store: 'stores', resource: 'resources', connection: 'connections', data: 'data', flow: 'flows', scenario: 'scenarios' };
  for (const [id, record] of Object.entries(goldenModel())) expect(passes(folders[id.split('-')[0] as string] as string, record), id).toBe(true);
});

test('the schemas refuse a key not known, a kind not known and a missing key', () => {
  expect(passes('apps', { name: 'API', in: 'system-shop', kind: 'service', colour: 'red' })).toBe(false);
  expect(passes('apps', { name: 'API', in: 'system-shop', kind: 'command' })).toBe(false);
  expect(passes('stores', { name: 'Orders', kind: 'database' })).toBe(false);
  expect(passes('seefore', { format: 3, name: 'Shop' })).toBe(true);
  expect(passes('seefore', { format: 1, name: 'Shop' })).toBe(false);
});

test('the schema of a change holds a record under `add` by the schema of its folder, the keys under `update` by its folder, and the paths', () => {
  const input = { name: 'A change', prompt: 'Make it so.' };
  expect(passes('changes', { ...input, add: { 'apps/app-worker': { name: 'Worker', in: 'system-shop', kind: 'worker' } }, update: { 'apps/app-api': { name: 'Orders API' } }, remove: ['stores/store-old'] })).toBe(true);
  expect(passes('changes', { ...input, add: { 'apps/app-worker': { name: 'Worker', in: 'system-shop' } } })).toBe(false);
  expect(passes('changes', { ...input, update: { 'apps/app-api': { colour: 'red' } } })).toBe(false);
  expect(passes('changes', { ...input, remove: ['reviews/review-x'] })).toBe(false);
  const marks = { 'apps/app-api': { name: 'abcd1234', description: 'absent' }, 'stores/store-old': '12345678' };
  expect(passes('changes', { ...input, base: marks })).toBe(true);
  for (const mark of [{}, { name: 'BADMARK!' }, { name: 12345678 }, 'absent']) expect(passes('changes', { ...input, base: { 'apps/app-api': mark } })).toBe(false);
  expect(passes('changes', { ...input, base: {} })).toBe(false);
});

test('the schema of a rule holds each kind by its own keys, a selector by its keys and words, and a pick by its few', () => {
  const rule = (kind: string, rest: Record<string, unknown>) => ({ kind, name: 'A rule', ...rest });
  expect(passes('rules', rule('shape', { never: { via: 'any', not: { kind: 'apps' }, connection: { from: { kind: 'people' } } } }))).toBe(true);
  expect(passes('rules', rule('way', { from: { kind: 'people', not: { within: 'app-gateway' } }, to: 'app-engine', through: ['app-gateway'] }))).toBe(true);
  expect(passes('rules', rule('end', { must: [{ 'data-voucher': { status: ['unset', 'burned'] } }] }))).toBe(true);
  for (const bad of [
    rule('shape', { never: { via: 'potato' } }),
    rule('shape', { never: { not: 'none' } }),
    rule('shape', { never: { kind: [] } }),
    rule('way', { from: { access: 'write' }, to: 'app-engine', never: true }),
    rule('way', { from: { not: { access: 'write' } }, to: 'app-engine', never: true }),
    rule('state', { change: { 'data-voucher': 'status' }, through: 'app-gateway', never: true }),
    rule('end', {}),
  ])
    expect(passes('rules', bad), JSON.stringify(bad)).toBe(false);
});

test('the schema of a change lets an update write any key a kind of rule has, as the kind is in the rule', () => {
  const input = { name: 'A change', prompt: 'Make it so.' };
  for (const key of ['from', 'through', 'never', 'each', 'must', 'at', 'outside', 'by', 'data', 'change', 'to', 'after'])
    expect(passes('changes', { ...input, update: { 'rules/rule-a': { [key]: 'x' } } }), key).toBe(true);
  expect(passes('changes', { ...input, update: { 'rules/rule-a': { colour: 'red' } } })).toBe(false);
});

test('a group has one parent, and a change can add it and move a member into it', () => {
  const group = { name: 'Ordering', in: 'app-api' };
  expect(passes('groups', group)).toBe(true);
  expect(passes('groups', { ...group, in: ['app-api'] })).toBe(false);
  expect(passes('groups', { ...group, members: ['component-checkout'] })).toBe(false);
  expect(passes('changes', {
    name: 'Group checkout', prompt: 'Show the ordering boundary.',
    add: { 'groups/group-ordering': group },
    update: { 'components/component-checkout': { in: 'group-ordering' } },
  })).toBe(true);
});

test('a heading stands alone before a flow or call and is unavailable in hidden scenarios', () => {
  const heading = { stage: 'Place the order' };
  const step = { flow: 'flow-save' };
  const call = { scenario: 'scenario-save' };
  const accepts = (...steps: unknown[]) => passes('scenarios', { name: 'Order', feature: 'feature-orders', steps });
  expect(accepts(heading, 'flow-check', heading, call, step)).toBe(true);
  for (const bad of [{ stage: true }, { stage: '' }, { stage: 'X'.repeat(101) }, { ...heading, ...step }, { ...heading, ...call }, { ...heading, id: 'buy' }, { ...call, in: 'app-api' }, { ...step, ...call }, { ...step, ...call, in: 'app-api' }, {}])
    expect(accepts(bad, step), JSON.stringify(bad)).toBe(false);
  expect(passes('scenarios', { name: 'Save', hidden: true, steps: ['flow-check', step] })).toBe(true);
  expect(passes('scenarios', { name: 'Save', hidden: true, steps: [heading, step] })).toBe(false);
});

test('the default schemas require explicit payloads in records and proposed changes', () => {
  const request = { name: 'Ask', at: 'app-api', send: { 'connection-get': [] }, outcomes: { ok: { name: 'Accepted', reply: 'later' } } };
  const reply = { name: 'Return', at: 'app-worker', reply: { 'connection-get': ['data-file'] } };
  const rule = { kind: 'place', name: 'No return', at: 'connection-get', by: 'reply', never: true };
  const change = { name: 'Add the response', prompt: 'Return a file.', add: { 'flows/flow-return': reply }, update: { 'flows/flow-ask': { outcomes: request.outcomes } } };
  for (const [folder, value] of Object.entries({
    seefore: { format: 3, name: 'Files' }, flows: request, rules: rule, changes: change,
    connections: { from: 'app-client', to: 'app-api', data: [] },
  })) {
    expect(passes(folder, value), folder).toBe(true);
  }
  expect(passes('seefore', { format: 2, name: 'Files' })).toBe(false);
  expect(passes('changes', { ...change, add: { 'flows/flow-return': { ...reply, reply: 'connection-get' } } })).toBe(false);
  expect(passes('changes', { ...change, update: { 'flows/flow-ask': { data: 'data-file' } } })).toBe(false);
  expect(passes('flows', reply)).toBe(true);
  for (const bad of [
    { ...request, data: 'data-file' }, { ...request, send: 'connection-get' }, { ...request, send: {} },
    { ...request, send: { 'connection-get': [], 'connection-other': [] } }, { ...request, ...reply },
    { ...reply, read: { 'connection-store': [] } }, { ...reply, reply: { 'connection-get': ['data-file', 'data-file'] } },
  ]) expect(passes('flows', bad), JSON.stringify(bad)).toBe(false);
});
