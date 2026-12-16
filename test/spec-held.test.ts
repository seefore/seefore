// The golden rows of `spec/04-held.md`: what the check tells of a model that is held to little,
// an ending that asks nothing, a flow that does nothing and a connection that accepts any Data;
// what it counts; and the last line it prints of the counts that fall short.
import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Held, ModelRead } from '../src/model/answer.ts';
import { EXAMPLE } from '../scripts/example.ts';
import { heldLine } from '../src/server/command.ts';
import { readFolder } from '../src/server/files.ts';
import { HELD_RULES, RECIPES, marked, changed, goldenModel, heldLines, read, recipe, steps, verdict } from './golden.ts';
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

test('a third ending with neither, that no route names: ending-unused alone, and it is not counted; what it requires asks nothing, since no journey ends there', () => {
  const m = changed((m) => (ends(m)['refunded'] = { name: 'Refunded.' }));
  expect(verdict(m)).toEqual(['WARN: ending-unused']);
  expect(heldLines(m)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  expect(held(m).endings).toEqual({ held: 1, of: 2 });
  for (const asks of [{ require: { 'data-card': { status: 'active' } } }, { unchanged: 'data-card' }]) {
    const dead = changed((m) => (ends(m)['refunded'] = { name: 'Refunded.', ...asks }));
    expect(verdict(dead), JSON.stringify(asks)).toEqual(['WARN: ending-unused']);
    expect(held(dead), JSON.stringify(asks)).toEqual(held(goldenModel()));
  }
});

test('a hidden scenario that nothing enters, with an ending that asks nothing: hidden-unused alone, and nothing of it is counted', () => {
  const spare = { name: 'Spare', hidden: true, steps: [{ flow: 'flow-verify', when: { 'data-card': { status: 'unset' } }, on: { ok: 'over', expired: 'over' } }], ends: { over: { name: 'Over.' } } };
  const m = changed((m) => (m['scenario-spare'] = spare));
  expect(verdict(m)).toEqual(['WARN: hidden-unused']);
  expect(heldLines(m)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  // Neither its ending, nor the `when` of its step, which would ask the status of the card.
  expect(held(m)).toEqual(held(goldenModel()));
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
  // An ending that says "either of two" has its mend too: a list.
  expect(read(m).problems.find((problem) => problem.rule === 'ending-asks-nothing')?.fix).toContain('Where its sentence says "either of two", `require` is a list of state maps, any of which may hold.');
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

test('a flow with no verb that no step names: flow-unused alone, and it is not counted; the fact it sets and the connection it sends on are as if it were not there', () => {
  const m = changed((m) => (m['flow-note'] = { ...NOTE }));
  expect(verdict(m)).toEqual(['WARN: flow-unused']);
  expect(heldLines(m)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  expect(held(m).flows).toEqual({ held: 6, of: 6 });
  const orphan = changed((m) => {
    m['connection-engine-gateway'] = { from: 'app-engine', to: 'app-gateway' };
    m['data-note'] = { name: 'Note', states: { kept: ['once', 'twice'] } };
    m['flow-note'] = { ...NOTE, send: { 'connection-engine-gateway': ['data-payment'] }, outcomes: { ok: { name: 'Noted', when: { 'data-card': { status: 'active' } }, set: { 'data-note': { kept: 'once' } } } } };
  });
  expect(verdict(orphan)).toEqual(['WARN: flow-unused']);
  expect(heldLines(orphan)).toEqual(['ending-asks-nothing scenario-pay#stopped']);
  // Its `when` does not ask the status of the card either.
  expect(held(orphan)).toEqual(held(goldenModel()));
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

test('a flow whose form has a fault still uses its connection, and a rule whose form has a fault still asks: neither is told of or counted itself', () => {
  const flow = changed((m) => {
    m['flow-pass'] = { ...m['flow-pass'], colour: 'red' };
    delete m['connection-gateway-engine']?.['data'];
  });
  expect(verdict(flow)).toEqual(['ERROR: unknown-key']);
  expect(heldLines(flow)).toEqual(['connection-accepts-any connection-gateway-engine', 'ending-asks-nothing scenario-pay#stopped']);
  expect(held(flow)).toMatchObject({ flows: { held: 5, of: 5 }, connections: { held: 3, of: 4 } });
  const rule = changed((m) => (m['rule-card-checked-once'] = { kind: 'state', name: 'A card is checked once', change: { 'data-card': 'status' }, must: { 'data-card': { status: 'unset' } }, colour: 'red' }));
  expect(read(rule).problems.filter((problem) => problem.severity === 'error').map((problem) => problem.file)).toEqual(['rules/rule-card-checked-once.yaml']);
  expect(held(rule).facts).toEqual({ held: 3, of: 3, not: [] });
});

test('a `set` that names a group its Data has not is state-ref, and no fact: nothing is said of it among the facts', () => {
  const m = changed((m) => ((m['flow-verify']['outcomes'] as Record<string, Record<string, unknown>>)['ok'] = { name: 'Card is active', set: { 'data-card': { level: 'active' } } }));
  expect(verdict(m)).toEqual(['ERROR: state-ref']);
  // `expired` still sets the status of the card.
  expect(held(m).facts).toEqual({ held: 2, of: 3, not: ['data-card.status'] });
});

test('the status of the card is asked by a `when` of a step, by a `require`, by `unchanged` of its Data, or by a rule: every fact is asked', () => {
  const cases: [string, (m: Model) => void][] = [
    ['a `when` of a step', (m) => (steps(m)[1] = { flow: 'flow-pass', when: { 'data-card': { status: 'active' } } })],
    ['a `when` of a step that is a list, in one of its maps', (m) => (steps(m)[1] = { flow: 'flow-pass', when: [{ 'data-voucher': { status: 'unset' } }, { 'data-card': { status: 'active' } }] })],
    ['a `when` of a result that is a list', (m) => (((m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>)['ok'] as Record<string, unknown>)['when'] = [{ 'data-voucher': { status: 'unset' } }, { 'data-card': { status: 'active' } }])],
    ['a `require`', (m) => (ends(m)['paid'] = { name: 'Paid.', require: { 'data-voucher': { status: 'burned' }, 'data-card': { status: 'active' } } })],
    ['a `require` that is a list, in one of its maps', (m) => Object.assign(ends(m)['stopped'] as object, { require: [{ 'data-card': { status: 'expired' } }, ASKED] })],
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

test('an open change that brings an ending that asks nothing is told so at the change, as every problem a change brings', () => {
  const late = changed((m) => {
    const scenario = m['scenario-pay'];
    m['change-late'] = marked(m, {
      name: 'A late ending',
      prompt: 'End an expired card apart.',
      update: { 'scenarios/scenario-pay': { steps: [{ flow: 'flow-verify', on: { expired: 'late' } }, ...(scenario['steps'] as unknown[]).slice(1)], ends: { ...(scenario['ends'] as object), late: { name: 'The card is expired.' } } } },
    });
  });
  const told = read(late).problems.filter((problem) => problem.file === 'changes/change-late.yaml');
  expect(told.map((problem) => `${problem.severity} ${problem.rule}: ${problem.message}`)).toEqual(['info ending-asks-nothing: With this change, `scenarios/scenario-pay`: The ending `late` asks nothing: it has neither `require` nor `unchanged`, so any journey may end there.']);
  // What the model holds today is counted, not what it would hold.
  expect(held(late)).toEqual(held(goldenModel()));
});

test('each count falls short by the lines told of it, in the golden model, in the example and in every recipe; and in the example every count is whole', async () => {
  const example = await readFolder(EXAMPLE);
  expect(example.held).toEqual({ endings: { held: 14, of: 14 }, flows: { held: 33, of: 33 }, connections: { held: 15, of: 15 }, facts: { held: 5, of: 5, not: [] } });
  expect(heldLine(example)).toBeUndefined();
  const models: [string, Pick<ModelRead, 'problems' | 'held'>][] = readdirSync(RECIPES).filter((name) => name.endsWith('.md') && name !== 'README.md').map((name) => [name, read(recipe(name).records)]);
  for (const [name, model] of [['the golden model', read(goldenModel())] as [string, Pick<ModelRead, 'problems' | 'held'>], ['the example', example] as [string, Pick<ModelRead, 'problems' | 'held'>], ...models]) {
    const lines = (rule: string) => model.problems.filter((problem) => problem.rule === rule).length;
    const short = (count: { held: number; of: number }) => count.of - count.held;
    const counted = model.held as Held;
    expect({ endings: lines('ending-asks-nothing'), flows: lines('flow-does-nothing'), connections: lines('connection-accepts-any'), facts: counted.facts.not.length }, name).toEqual({ endings: short(counted.endings), flows: short(counted.flows), connections: short(counted.connections), facts: short(counted.facts) });
  }
});

test('the recipes say of themselves only what cannot be mended there: the endings of a mistake shown on purpose, and a result that nothing reads', () => {
  const said: Record<string, string[]> = {};
  for (const name of readdirSync(RECIPES).filter((each) => each.endsWith('.md') && each !== 'README.md')) {
    const model = read(recipe(name).records);
    const lines = [...heldLines(recipe(name).records), ...(model.held?.facts.not ?? []).map((fact) => `nothing asks ${fact}`)];
    if (lines.length > 0) said[name] = lines;
  }
  expect(said).toEqual({
    'a-setting-that-switches-a-feature.md': ['nothing asks data-receipt.mail'],
    'hold-across-an-outside-call.md': ['ending-asks-nothing scenario-forget-the-restore#paid', 'ending-asks-nothing scenario-forget-the-restore#stopped'],
  });
});
