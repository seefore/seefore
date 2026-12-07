// The golden rows of `spec/04-held.md`: what the check tells of a model that is held to little,
// an ending that asks nothing, a flow that does nothing and a connection that accepts any Data;
// what it counts; and the last line it prints of the counts that fall short.
import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Held } from '../src/model/answer.ts';
import { heldLine } from '../src/server/command.ts';
import { HELD_RULES, RECIPES, changed, goldenModel, heldLines, read, recipe, steps, verdict } from './golden.ts';
import type { Files, Model } from './golden.ts';

const held = (files: Files): Held => read(files).held as Held;
const ends = (m: Model) => m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>;
/** A step put after `pass`, the second step of the golden scenario. */
const after = (m: Model, step: unknown) => void (m['scenario-pay']['steps'] as unknown[]).splice(2, 0, step);
/** A flow at the engine with no verb: with no `outcomes`, it has one result, `ok`, that sets and tests nothing. */
const NOTE = { name: 'Note the sale', at: 'app-engine' };
/** `stopped` asking what holds on each way to it: the voucher is not locked. */
const ASKED = { 'data-voucher': { status: ['unset', 'released'] } };

test('the model as it is: `stopped` asks nothing, every flow does something, every connection in use lists its Data, and nothing asks the status of the card', () => {
  expect(heldLines(goldenModel())).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  expect(held(goldenModel())).toEqual({ endings: { held: 1, of: 2 }, flows: { held: 6, of: 6 }, connections: { held: 4, of: 4 }, facts: { held: 2, of: 3, not: ['data-card.status'] } });
  const [told] = read(goldenModel()).problems.filter((problem) => HELD_RULES.has(problem.rule));
  expect(told).toMatchObject({ severity: 'info', file: 'scenarios/scenario-pay.yaml', record: 'scenario-pay', field: 'ends', message: 'The ending `stopped` asks nothing: it has neither `require` nor `unchanged`, so any journey may end there.' });
});

test('its last line says the counts that fall short, and no other', () => {
  expect(heldLine(read(goldenModel()))).toBe('Endings that ask something: 1 of 2. Facts that something asks: 2 of 3; nothing asks `data-card.status`.');
});

test('`stopped` with a `require`, or with `unchanged`: nothing is told of it', () => {
  for (const asks of [{ require: ASKED }, { unchanged: 'data-payment' }]) {
    const m = changed((m) => Object.assign(ends(m)['stopped'] as object, asks));
    expect(heldLines(m), JSON.stringify(asks)).toEqual([]);
    expect(held(m).endings).toEqual({ held: 2, of: 2 });
  }
});

test('a third ending with neither, that no route names: ending-unused alone, and it is not counted', () => {
  const m = changed((m) => (ends(m)['refunded'] = { name: 'Refunded.' }));
  expect(verdict(m)).toEqual(['WARN: ending-unused']);
  expect(heldLines(m)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  expect(held(m).endings).toEqual({ held: 1, of: 2 });
});

test('a step whose flow has no verb, sets and tests nothing and goes on: flow-does-nothing, with one result or two, under a `when`, or routed to `next`', () => {
  const cases: [string, (m: Model) => void][] = [
    ['one result', (m) => after(m, 'flow-note')],
    ['two results that go on', (m) => ((m['flow-note'] = { ...NOTE, outcomes: { 'ok-a': { name: 'One way' }, 'ok-b': { name: 'Another way' } } }), after(m, 'flow-note'))],
    ['under a `when`', (m) => after(m, { flow: 'flow-note', when: { 'data-voucher': { status: 'unset' } } })],
    ['routed to `next`', (m) => after(m, { flow: 'flow-note', on: { ok: 'next' } })],
  ];
  for (const [name, change] of cases) {
    const m = changed((m) => ((m['flow-note'] = { ...NOTE }), change(m)));
    expect(heldLines(m), name).toEqual(['ending-asks-nothing scenario-pay#stopped', 'flow-does-nothing flow-note']);
    expect(held(m).flows, name).toEqual({ held: 6, of: 7 });
  }
  const told = read(changed((m) => ((m['flow-note'] = { ...NOTE }), after(m, 'flow-note')))).problems.find((problem) => problem.rule === 'flow-does-nothing');
  expect(told).toMatchObject({ severity: 'info', file: 'flows/flow-note.yaml', message: 'The flow `flow-note` does nothing: it has no verb, no result of it sets or tests a fact, and each step that names it goes on. No journey differs for it.' });
});

test('a mend of this file that names a recipe names one that is there, by the command that prints it', () => {
  const m = changed((m) => ((m['flow-note'] = { ...NOTE }), after(m, 'flow-note')));
  const mends = read(m).problems.filter((problem) => HELD_RULES.has(problem.rule)).map((problem) => `${problem.rule}: ${/`seefore guide ([a-z0-9-]+)`/.exec(problem.fix)?.[1]}`);
  expect(mends).toEqual(['flow-does-nothing: telling-the-caller', 'ending-asks-nothing: refused-and-nothing-changed']);
  for (const mend of mends) expect(readdirSync(RECIPES)).toContain(`${mend.split(': ')[1]}.md`);
});

test('the same step routed to an ending, or its flow with a result that does not go on, that sets a fact, or that tests one: it does something', () => {
  const cases: [string, (m: Model) => void][] = [
    ['routed to an ending', (m) => after(m, { flow: 'flow-note', on: { ok: 'stopped' } })],
    ['a result that does not go on', (m) => ((m['flow-note'] = { ...NOTE, outcomes: { ok: { name: 'Noted' }, failed: { name: 'Not noted' } } }), after(m, 'flow-note'))],
    ['a result that sets a fact', (m) => ((m['flow-note'] = { ...NOTE, outcomes: { ok: { name: 'Noted', set: { 'data-payment': { status: 'declined' } } } } }), after(m, 'flow-note'))],
    ['a result that tests a fact', (m) => ((m['flow-note'] = { ...NOTE, outcomes: { ok: { name: 'Noted', when: { 'data-voucher': { status: 'unset' } } } } }), after(m, 'flow-note'))],
  ];
  for (const [name, change] of cases) {
    const m = changed((m) => ((m['flow-note'] = { ...NOTE }), change(m)));
    expect(heldLines(m), name).toEqual(['ending-asks-nothing scenario-pay#stopped']);
    expect(held(m).flows, name).toEqual({ held: 7, of: 7 });
  }
});

test('a flow with no verb that no step names: flow-unused alone, and it is not counted', () => {
  const m = changed((m) => (m['flow-note'] = { ...NOTE }));
  expect(verdict(m)).toEqual(['WARN: flow-unused']);
  expect(heldLines(m)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  expect(held(m).flows).toEqual({ held: 6, of: 6 });
});

test('a connection that a flow uses, or that only the trigger names, with no `data`: connection-accepts-any', () => {
  for (const id of ['connection-gateway-engine', 'connection-shopper-gateway']) {
    const m = changed((m) => delete m[id]?.['data']);
    expect(heldLines(m), id).toEqual([`connection-accepts-any ${id}`, 'ending-asks-nothing scenario-pay#stopped']);
    expect(held(m).connections, id).toEqual({ held: 3, of: 4 });
    expect(read(m).problems.find((problem) => problem.rule === 'connection-accepts-any')).toMatchObject({ severity: 'info', file: `connections/${id}.yaml`, message: `\`${id}\` is in use and lists no \`data\`: it accepts any Data.` });
  }
});

test('a connection with no `data` that no flow and no trigger names: nothing is told of it, and it is not counted', () => {
  const m = changed((m) => (m['connection-gateway-payment'] = { from: 'app-gateway', to: 'system-payment' }));
  expect(heldLines(m)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  expect(held(m).connections).toEqual({ held: 4, of: 4 });
});

test('the status of the card is asked by a `when` of a step, by a `require`, by `unchanged` of its Data, or by a rule: every fact is asked', () => {
  const cases: [string, (m: Model) => void][] = [
    ['a `when` of a step', (m) => (steps(m)[1] = { flow: 'flow-pass', when: { 'data-card': { status: 'active' } } })],
    ['a `require`', (m) => (ends(m)['paid'] = { name: 'Paid.', require: { 'data-voucher': { status: 'burned' }, 'data-card': { status: 'active' } } })],
    ['`unchanged`', (m) => Object.assign(ends(m)['stopped'] as object, { unchanged: 'data-card' })],
    ['a rule of state', (m) => (m['rule-card-checked-once'] = { kind: 'state', name: 'A card is checked once', change: { 'data-card': 'status' }, must: { 'data-card': { status: 'unset' } } })],
  ];
  for (const [name, change] of cases) expect(held(changed(change)).facts, name).toEqual({ held: 3, of: 3, not: [] });
});

test('`init` sets a fact, and asks nothing', () => {
  expect(held(changed((m) => (m['scenario-pay']['init'] = { 'data-card': { status: 'active' } }))).facts).toEqual({ held: 2, of: 3, not: ['data-card.status'] });
});

test('four facts more that a flow sets and nothing asks: the last line names three of the five, and `not` holds them all', () => {
  const m = changed((m) => {
    m['data-note'] = { name: 'Note', states: { a: ['x'], b: ['x'], c: ['x'], d: ['x'] } };
    m['flow-note'] = { ...NOTE, outcomes: { ok: { name: 'Noted', set: { 'data-note': { a: 'x', b: 'x', c: 'x', d: 'x' } } } } };
    after(m, 'flow-note');
  });
  expect(held(m).facts).toEqual({ held: 2, of: 7, not: ['data-card.status', 'data-note.a', 'data-note.b', 'data-note.c', 'data-note.d'] });
  expect(heldLine(read(m))).toBe('Endings that ask something: 1 of 2. Facts that something asks: 2 of 7; nothing asks `data-card.status`, `data-note.a`, `data-note.b` and 2 more.');
});

test('every ending asks and the status of the card is asked: no line of this file, and no last line; the walk says what it said', () => {
  const m = changed((m) => {
    Object.assign(ends(m)['stopped'] as object, { require: ASKED });
    steps(m)[1] = { flow: 'flow-pass', when: { 'data-card': { status: 'active' } } };
  });
  expect(heldLines(m)).toEqual([]);
  expect(heldLine(read(m))).toBeUndefined();
  expect(read(m).problems).toEqual([]);
  expect(read(m).walks?.['scenario-pay']?.endings).toEqual(read(goldenModel()).walks?.['scenario-pay']?.endings);
});

test('one file that does not read: none of the three is told, and nothing is counted', () => {
  const m: Files = { ...changed((m) => delete m['connection-gateway-engine']?.['data']), 'apps/app-broken.yaml': 'name: "Broken\n' };
  expect(heldLines(m)).toEqual([]);
  expect(read(m).held).toBeUndefined();
  expect(heldLine(read(m))).toBeUndefined();
});

test('each count falls short by the lines told of it, in the example and in every recipe', () => {
  const models: [string, Files][] = readdirSync(RECIPES).filter((name) => name.endsWith('.md') && name !== 'README.md').map((name) => [name, recipe(name).records]);
  for (const [name, files] of [['the golden model', goldenModel()] as [string, Files], ...models]) {
    const model = read(files);
    const lines = (rule: string) => model.problems.filter((problem) => problem.rule === rule).length;
    const short = (count: { held: number; of: number }) => count.of - count.held;
    const counted = model.held as Held;
    expect({ endings: lines('ending-asks-nothing'), flows: lines('flow-does-nothing'), connections: lines('connection-accepts-any'), facts: counted.facts.not.length }, name).toEqual({ endings: short(counted.endings), flows: short(counted.flows), connections: short(counted.connections), facts: short(counted.facts) });
  }
});

test('the recipes say of themselves only what cannot be mended there: an ending that says "either of two", the endings of a mistake shown on purpose, and a result that nothing reads', () => {
  const said: Record<string, string[]> = {};
  for (const name of readdirSync(RECIPES).filter((each) => each.endsWith('.md') && each !== 'README.md')) {
    const model = read(recipe(name).records);
    const lines = [...heldLines(recipe(name).records), ...(model.held?.facts.not ?? []).map((fact) => `nothing asks ${fact}`)];
    if (lines.length > 0) said[name] = lines;
  }
  expect(said).toEqual({
    'a-batch-tried-again-whole.md': ['ending-asks-nothing scenario-deliver-a-message#gave-up', 'ending-asks-nothing scenario-try-the-whole-task-again#gave-up'],
    'a-fork-by-kind.md': ['ending-asks-nothing scenario-check-out-a-cart#part-refused'],
    'a-setting-that-switches-a-feature.md': ['nothing asks data-receipt.mail'],
    'hold-across-an-outside-call.md': ['ending-asks-nothing scenario-forget-the-restore#paid', 'ending-asks-nothing scenario-forget-the-restore#stopped'],
  });
});
