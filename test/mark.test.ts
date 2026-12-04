import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { parse } from 'yaml';
import { changeMark, sha256 } from '../src/model/mark.ts';

/** A change that adds a post room and gives the scenario of placing an order a step of its own. */
const CHANGE = [
  'name: Orders by post',
  'prompt: Take orders by post.',
  'given:',
  '  - A posted order is placed as one made online is.',
  'add:',
  '  apps/app-post-room:',
  '    name: Post room',
  '    in: system-shop',
  '    kind: service',
  'update:',
  '  scenarios/scenario-placing:',
  '    steps:',
  '      - flow-take-the-order',
  '      - flow-check-the-stock',
  '',
].join('\n');
const mark = (text: string): string => changeMark(parse(text));
const MARK = mark(CHANGE);

test('the mark of a change does not move: `97bbc8c2` for this change, decided or not, since a review that was written holds the mark it read', () => {
  expect(MARK).toBe('97bbc8c2');
  expect(changeMark({ ...parse(CHANGE), status: 'rejected', why: 'No post.' })).toBe('97bbc8c2');
});

test('SHA-256 gives the published digests of the empty text and of `abc`, and the digests of Node for longer texts and others than ASCII', () => {
  expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const text of ['a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), 'Zażółć gęślą jaźń, 😀']) expect(sha256(text), text.slice(0, 10)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
});

test('the mark of a change is the same for another layout and another order of keys, and moves with a value, a record and a line of `given`', () => {
  expect(MARK).toMatch(/^[0-9a-f]{8}$/);
  const other = [
    'add: {apps/app-post-room: {kind: service, in: system-shop, name: Post room}}',
    'given: [A posted order is placed as one made online is.]',
    'prompt: >-',
    '  Take orders',
    '  by post.',
    'update:',
    '  scenarios/scenario-placing:',
    '    steps: [flow-take-the-order, flow-check-the-stock]',
    'name: "Orders by post"',
  ].join('\n');
  expect(mark(other)).toBe(MARK);
  expect(mark(CHANGE.replace('name: Post room', 'name: The post room'))).not.toBe(MARK);
  expect(mark(CHANGE.replace('add:\n', 'add:\n  stores/store-post:\n    name: Post\n    in: system-shop\n    kind: database\n'))).not.toBe(MARK);
  expect(mark(CHANGE.replace('given:\n', 'given:\n  - The clerk types it in.\n'))).not.toBe(MARK);
  // The order of a list is a value too.
  expect(mark(CHANGE.replace('      - flow-take-the-order\n      - flow-check-the-stock\n', '      - flow-check-the-stock\n      - flow-take-the-order\n'))).not.toBe(MARK);
});

test('deciding a change does not move its mark: `status` and `why` are left out', () => {
  expect(mark(`${CHANGE}status: applied\n`)).toBe(MARK);
  expect(mark(`${CHANGE}status: rejected\nwhy: Nobody sends an order by post.\n`)).toBe(MARK);
});
