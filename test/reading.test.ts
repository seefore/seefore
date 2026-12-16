// What the page of a scenario says where the reader stands, and what its side panel shows: the
// sentences, the buttons and their leads, the rows of the sidebar and of the stores, Facts, the
// panels, and the address that keeps the place. On the golden model of
// spec/02-run.md and on recipes.
import { expect, test } from 'vitest';
import type { ModelRead, ModelRecord, Path } from '../src/model/answer.ts';
import { catalogueOf } from '../src/model/catalogue.ts';
import type { Catalogue } from '../src/model/catalogue.ts';
import type { Course } from '../src/model/course.ts';
import { eventsOf } from '../src/model/evidence.ts';
import { courseIn, factsOf, follow, itemsOf } from '../src/model/follow.ts';
import {
  afterWords,
  caseWords,
  dataPanel,
  endingGroups,
  endingStatus,
  endLists,
  enteredOf,
  factEntries,
  factsPanel,
  itemRows,
  journeyAddress,
  journeyPlace,
  leadWords,
  leftAt,
  linePanel,
  momentsOf,
  needWords,
  opens,
  partOf,
  pathFacts,
  placeFrom,
  problemsAt,
  resultButtons,
  searchOf,
  settle,
  standOf,
  startButtons,
  startWords,
  stepRows,
  stepWords,
  textOf,
  thingPanel,
  whyWords,
} from '../src/model/reading.ts';
import type { Panel, Place, Scene, Words } from '../src/model/reading.ts';
import { viewOf, litBy, scenarioView, stepLight, thingsOf, withRows } from '../src/model/view.ts';
import { DIRTY, changed, enteringModel, goldenModel, read, recipe, steps } from './golden.ts';
import type { Files } from './golden.ts';
import { SIGNING } from './groups.ts';

/** A model read, its catalogue and the course of one of its scenarios. */
function open(files: Files, scenario: string): { model: ModelRead; catalogue: Catalogue; c: Course } {
  const model = read(files);
  return { model, catalogue: catalogueOf(model.records), c: courseIn(model, scenario) };
}
const golden = (change?: Parameters<typeof changed>[0]) => open(change === undefined ? goldenModel() : changed(change), 'scenario-pay');
/** What a panel says, its words as text: its head, each fact as `label: value`, each step and connection. */
const said = (panel: Panel) => ({
  head: [panel.name, panel.kind].filter((each) => each !== undefined).join(', '),
  facts: panel.facts.map((fact) => `${fact.label}: ${textOf(fact.value)}`),
  ...(panel.steps !== undefined ? { steps: [panel.steps.title, ...panel.steps.rows.map((row) => `${row.step} ${row.name}: ${textOf(row.does)}${row.state === 'reached' ? '' : ` (${row.state})`}`)] } : {}),
  ...(panel.connections !== undefined ? { connections: panel.connections.map((link) => `${textOf([link.name])} ${textOf(link.far)}`) } : {}),
});
const kindWords = (record: ModelRecord) => (record.fields.external === true ? `External ${record.kind}` : record.kind);
/** Where the reader stands on a place of a scenario, as a panel reads it. */
function scene({ model, catalogue, c }: ReturnType<typeof open>, place: Place): Scene {
  const { path } = settle(c, place);
  const stand = standOf(path, place);
  const start = path?.start ?? c.starts[0];
  const { now, changed: set } = momentsOf(c, path, stand, start);
  const view = withRows(scenarioView(model.records, c.id), itemsOf(c));
  return { catalogue, view, things: thingsOf(model.records), kindWords, reading: { course: c, path, stand, now, changed: set, start } };
}

test('step 0 says who starts it and over what, what it brings to where, and what it assumes, leaving out what does not apply', () => {
  const { catalogue, c } = golden();
  expect(textOf(startWords(catalogue, c.starts[0] as NonNullable<(typeof c.starts)[0]>))).toBe('Shopper starts it over Shopper → Gateway. It brings Card and Voucher to Gateway.');
  const assumed = golden((m) => (m['scenario-pay']['init'] = { 'data-card': { status: 'active' }, 'data-voucher': { status: 'locked' } }));
  expect(textOf(startWords(assumed.catalogue, assumed.c.starts[0] as NonNullable<(typeof c.starts)[0]>))).toBe('Shopper starts it over Shopper → Gateway. It brings Card and Voucher to Gateway. It assumes Card is active and Voucher is locked.');
  // Its names are names of records, which the page may open.
  expect(startWords(catalogue, c.starts[0] as NonNullable<(typeof c.starts)[0]>)[0]).toEqual({ id: 'person-shopper', name: 'Shopper' });
  const bare = golden((m) => delete m['scenario-pay']['trigger']);
  expect(startWords(bare.catalogue, bare.c.starts[0] as NonNullable<(typeof c.starts)[0]>)).toEqual([]);
});

test('the same connection can start two journeys with different inputs, including none', () => {
  const { c, catalogue } = golden((m) => {
    m['scenario-pay'].trigger = [m['scenario-pay'].trigger, { name: 'A shopper opens the till', over: 'connection-shopper-gateway' }];
  });
  expect(caseWords(c, catalogue)).toEqual(['A shopper pays', 'A shopper opens the till']);
  expect(c.starts.map((start) => textOf(startWords(catalogue, start)))).toEqual([
    'Shopper starts it over Shopper → Gateway. It brings Card and Voucher to Gateway.',
    'Shopper starts it over Shopper → Gateway.',
  ]);
});

test('one starting case is "Start"; several each say what tells them apart: the trigger where the triggers differ, the facts assumed where those do; each leads to its first step', () => {
  const { catalogue, c } = golden();
  expect(startButtons(c, catalogue, undefined)).toEqual([{ id: '0', caption: 'Start', offered: true, lead: 'Verify the card', why: '', taken: false }]);
  expect(startButtons(c, catalogue, 0)[0]?.taken).toBe(true);
  const two = golden((m) => {
    m['scenario-pay']['trigger'] = [m['scenario-pay']['trigger'], { name: 'A shopper pays by card alone', over: 'connection-shopper-gateway', data: 'data-card' }];
    m['scenario-pay']['init'] = [{ 'data-card': { status: ['active', 'expired'] } }, { 'data-voucher': { status: 'locked' } }];
  });
  expect(caseWords(two.c, two.catalogue)).toEqual([
    'A shopper pays; Card is active',
    'A shopper pays; Card is expired',
    'A shopper pays; Voucher is locked',
    'A shopper pays by card alone; Card is active',
    'A shopper pays by card alone; Card is expired',
    'A shopper pays by card alone; Voucher is locked',
  ]);
});

test('a step says where it acts and what it does in one sentence, verbs joined with "and"; a flow with no verb decides; the part is the step\'s `in`, else its flow\'s', () => {
  const { catalogue, c } = golden((m) => {
    m['flow-pay']['update'] = { 'connection-engine-vouchers': ['data-voucher'] };
  });
  expect(c.steps.map((_, index) => textOf(stepWords(c, catalogue, index)))).toEqual([
    'Gateway decides.',
    'Gateway sends to Engine.',
    'Engine updates in Vouchers.',
    'Engine sends to Payment service and updates in Vouchers.',
    'Engine updates in Vouchers.',
    'Engine updates in Vouchers.',
  ]);
  const shared = open(recipe('one-module-in-two-apps.md').records, 'scenario-handle-payment-event');
  expect(textOf(stepWords(shared.c, shared.catalogue, 0))).toBe('Event worker creates in Cart locks.');
});

test('a step of someone outside says who acts and what they send; the sidebar names it; the drawing lights its line, with the person or the outside system bright at its end; and an outside system that acts in a step has steps that act there', () => {
  const outside = open(
    changed((m) => {
      m['connection-payment-engine'] = { from: 'system-payment', to: 'app-engine', data: 'data-payment' };
      m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'Sent' }, never: { name: 'Not sent' } } };
      m['flow-charge'] = { name: 'Call the engine back', at: 'system-payment', send: { 'connection-payment-engine': ['data-payment'] }, outcomes: { ok: { name: 'Called back' }, never: { name: 'No call back' } } };
      m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
      steps(m).unshift({ flow: 'flow-send', on: { never: 'stopped' } });
      steps(m).splice(5, 0, { flow: 'flow-charge', on: { never: 'stopped' } });
    }),
    'scenario-pay',
  );
  const { model, catalogue, c } = outside;
  expect(model.problems.filter((problem) => problem.severity !== 'info')).toEqual([]);
  expect(textOf(stepWords(c, catalogue, 0))).toBe('Shopper sends to Gateway.');
  expect(textOf(stepWords(c, catalogue, 5))).toBe('Payment service sends to Engine.');
  expect(startWords(catalogue, c.starts[0] as NonNullable<(typeof c.starts)[0]>)).toEqual([]);
  const { path } = settle(c, { start: 0, taken: ['ok'] });
  expect(stepRows(c, catalogue, path, standOf(path, { start: 0, taken: ['ok'] })).slice(0, 2)).toMatchObject([
    { step: 0, name: 'Send the card and the voucher', state: 'reached', result: 'Sent' },
    { step: 1, name: 'Verify the card', state: 'current' },
  ]);
  // On the drawing, at every step of someone outside: the line they send on, and its two ends.
  const view = scenarioView(model.records, 'scenario-pay');
  expect(view.boxes.map((box) => box.id)).toEqual(expect.arrayContaining(['person-shopper', 'system-payment']));
  for (const [flow, who, arrow] of [
    ['flow-send', 'person-shopper', 'person-shopper->app-gateway'],
    ['flow-charge', 'system-payment', 'system-payment->app-engine'],
  ] as const) {
    expect(stepLight(view, model.records, flow), flow).toBe(arrow);
    expect(litBy(view, arrow)?.boxes, flow).toContain(who);
  }
  // A step at the payment service acts there; the shopper's panel lists the step they act in.
  const here = scene(outside, { start: 0, taken: ['ok', 'ok', 'ok', 'ok', 'ok'] });
  expect(said(thingPanel(here, 'system-payment')).steps).toEqual(['Steps that act here', '5 Pay: sends to Payment service', '6 Call the engine back: sends to Engine (current)']);
  expect(said(thingPanel(here, 'person-shopper')).steps).toEqual(['Steps that act here', '1 Send the card and the voucher: sends to Gateway']);
});

test('each outcome is a button in file order: its caption, and where it leads, the next step entered, the ending, or the step again; one not offered says what it needs', () => {
  const { catalogue, c } = golden();
  const at = (taken: string[]) => resultButtons(c, catalogue, enteredOf(follow(c, 0, taken)).at(-1) as NonNullable<ReturnType<typeof enteredOf>[0]>);
  expect(at(['ok', 'ok']).map((each) => `${each.caption} -> ${each.lead}`)).toEqual(['Locked -> Pay', 'Already locked -> Ends: Stopped.', 'No answer -> Tries this step again']);
  // Tried again, the step offers its way out last, and a journey that takes it says so in words.
  expect(at(['ok', 'ok', 'timeout']).map((each) => `${each.caption} -> ${each.lead}`).at(-1)).toBe('The tries are used up -> Ends: Stopped.');
  expect(whyWords(c, catalogue, 'flow-lock.exhausted')).toBe('Lock the voucher: The tries are used up');
  // A declined payment leads past `burn`, which its `when` passes, to `restore`.
  expect(at(['ok', 'ok', 'ok']).map((each) => `${each.caption} -> ${each.lead}`)).toEqual(['Approved -> Burn the voucher', 'Declined -> Put the voucher back']);
  // Where the reader went back to a step taken, the result taken is marked.
  const back = resultButtons(c, catalogue, enteredOf(follow(c, 0, ['ok', 'ok', 'ok', 'declined']))[3] as NonNullable<ReturnType<typeof enteredOf>[0]>);
  expect(back.map((each) => each.taken)).toEqual([false, true]);
  const later = open(recipe('an-answer-that-comes-later.md').records, 'scenario-ask-and-ask-again');
  const fetch = resultButtons(later.c, later.catalogue, enteredOf(follow(later.c, 0, ['ok', 'ok', 'ok'])).at(-1) as NonNullable<ReturnType<typeof enteredOf>[0]>);
  expect(fetch[1]).toEqual({ id: 'not-ready', caption: 'The server is still building', offered: false, lead: '', why: 'Needs Configuration build to be started; it is done.', taken: false });
  expect(needWords(catalogue, [{ fact: 'data-payment.status', wants: ['approved', 'unset'], is: 'unset', holds: false }])).toBe('Payment to be approved or not set; it is not set');
  // Of a list of state maps, any of which may hold, each map says what it needs, with "or" between them; a fact that holds is not said.
  expect(
    needWords(catalogue, [
      { fact: 'data-payment.status', wants: ['approved'], is: 'declined', holds: false, way: 0 },
      { fact: 'data-card.status', wants: ['expired'], is: 'active', holds: false, way: 1 },
      { fact: 'data-voucher.status', wants: ['released'], is: 'locked', holds: false, way: 1 },
      { fact: 'data-payment.status', wants: ['declined'], is: 'declined', holds: true, way: 1 },
    ]),
  ).toBe('Payment to be approved; it is declined, or Card to be expired; it is active; Voucher to be released; it is locked');
});

test('the end says what led there in a sentence, and what its ending requires and keeps unchanged, each with whether it holds', () => {
  const { catalogue, c } = golden();
  const paid = follow(c, 0, ['ok', 'ok', 'ok', 'ok', 'ok']);
  expect(afterWords(c, catalogue, paid)).toBe('After step 5, Burn the voucher: Burned.');
  expect(endLists(catalogue, paid.end as NonNullable<typeof paid.end>)).toEqual({ require: [{ fact: 'data-voucher.status', name: { id: 'data-voucher', name: 'Voucher' }, actual: 'burned', value: 'burned', holds: true }], unchanged: [] });
  const shared = open(recipe('one-module-in-two-apps.md').records, 'scenario-check-out');
  const refused = follow(shared.c, 0, ['busy']);
  expect(endLists(shared.catalogue, refused.end as NonNullable<typeof refused.end>).unchanged.map((row) => `${row.name.toString() === row.name ? row.name : (row.name as { name: string }).name} ${row.value} ${row.holds}`)).toEqual(['Cart as at the start true', 'Lock on a cart as at the start true']);
  // A `require` that is a list: each fact says the map it stands in; one that does not hold is spare where another map holds whole, and breaks the ending where none does.
  const either = (first: string) => golden((m) => ((m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['stopped'] = { name: 'Stopped.', require: [{ 'data-voucher': { status: first } }, { 'data-voucher': { status: 'released' } }] }));
  const voucher = { id: 'data-voucher', name: 'Voucher' };
  const held = either('unset');
  expect(endLists(held.catalogue, follow(held.c, 0, ['expired']).end as NonNullable<Path['end']>).require).toEqual([
    { fact: 'data-voucher.status', name: voucher, actual: 'not set', value: 'not set', holds: true, way: 0 },
    { fact: 'data-voucher.status', name: voucher, actual: 'not set', value: 'released', holds: false, way: 1, spare: true },
  ]);
  const broken = either('locked');
  expect(endLists(broken.catalogue, follow(broken.c, 0, ['expired']).end as NonNullable<Path['end']>).require).toEqual([
    { fact: 'data-voucher.status', name: voucher, actual: 'not set', value: 'locked', holds: false, way: 0 },
    { fact: 'data-voucher.status', name: voucher, actual: 'not set', value: 'released', holds: false, way: 1 },
  ]);
  // Past the last step the journey's own words say why.
  const unrouted = golden((m) => {
    const burn = (m['scenario-pay']['steps'] as Record<string, unknown>[])[4] as { on?: unknown };
    delete burn.on;
  });
  const past = follow(unrouted.c, 0, ['ok', 'ok', 'ok', 'ok', 'ok']);
  expect(afterWords(unrouted.c, unrouted.catalogue, past)).toBe('Past the last step, after skipping Put the voucher back.');
  // A flow that lists no outcome is said by its name alone.
  const later = open(recipe('an-answer-that-comes-later.md').records, 'scenario-ask-and-ask-again');
  expect(afterWords(later.c, later.catalogue, follow(later.c, 0, ['ok', 'ok', 'ok', 'ok', 'ok']))).toBe('After step 5, Apply the configuration.');
});

test('the sidebar: each step entered, with the result taken where its flow has more than one, or where its tries are used up; one passed says why; the current one; those not reached; a move that breaks a rule', () => {
  const { catalogue, c } = golden();
  const path = follow(c, 0, ['ok', 'ok', 'ok', 'declined']);
  const rows = stepRows(c, catalogue, path, standOf(path, { start: 0, taken: ['ok', 'ok', 'ok', 'declined'] }));
  expect(rows.map((row) => [row.step + 1, row.name, row.state, row.k, row.result ?? row.why ?? ''].join(' | '))).toEqual([
    '1 | Verify the card | reached | 1 | Card is active',
    '2 | Pass both to the engine | reached | 2 | ',
    '3 | Lock the voucher | reached | 3 | Locked',
    '4 | Pay | reached | 4 | Declined',
    '5 | Burn the voucher | skipped |  | Skipped: needs Payment to be approved; it is declined.',
    '6 | Put the voucher back | current | 5 | ',
  ]);
  // A flow of one result, tried again until the tries are used up, says so.
  const once = golden((m) => (m['scenario-pay']['steps'] as unknown[]).splice(1, 1, { flow: 'flow-pass', on: { ok: 'retry', exhausted: 'next' } }));
  const tried = follow(once.c, 0, ['ok', 'ok', 'exhausted']);
  expect(stepRows(once.c, once.catalogue, tried, standOf(tried, { start: 0, taken: ['ok', 'ok', 'exhausted'] }))[1]).toMatchObject({ name: 'Pass both to the engine', state: 'reached', k: 2, result: 'The tries are used up' });
  // Back at the lock, what follows is still on the path; nothing past the path is reached.
  const back = stepRows(c, catalogue, follow(c, 0, ['ok']), standOf(follow(c, 0, ['ok']), { start: 0, taken: ['ok'], at: 1 }));
  expect(back.map((row) => row.state)).toEqual(['current', 'reached', 'off', 'off', 'off', 'off']);
  const hold = open(recipe('hold-across-an-outside-call.md').records, 'scenario-forget-the-restore');
  const declined = follow(hold.c, 0, ['ok', 'declined']);
  expect(stepRows(hold.c, hold.catalogue, declined, standOf(declined, { start: 0, taken: ['ok', 'declined'] })).map((row) => row.breaks)).toEqual([false, false, false]);
  expect(declined.end?.broken).toEqual(['rule-no-voucher-left-locked']);
});

test('the address keeps the starting case, the results taken and where the reader stands, and reads the older links: a journey at a move, and a step', () => {
  const { model, c } = golden();
  const journeys = model.walks?.['scenario-pay']?.journeys ?? [];
  const params = (search: string) => {
    const read = new URLSearchParams(search);
    return (name: string) => read.get(name);
  };
  expect(placeFrom(params(''), journeys)).toEqual({ place: { taken: [] }, old: false });
  expect(placeFrom(params('case=1&took=ok.ok.timeout&at=2'), journeys)).toEqual({ place: { start: 0, taken: ['ok', 'ok', 'timeout'], at: 2 }, old: false });
  expect(searchOf({ start: 0, taken: ['ok', 'ok', 'timeout'], at: 2 })).toBe('case=1&took=ok.ok.timeout&at=2');
  expect(searchOf({ start: 1, taken: [] })).toBe('case=2');
  expect(searchOf({ taken: [] })).toBe('');
  // The journey through `restore` takes its outcomes; its fifth move skips `burn`, so the place is the next step entered, the fifth.
  const restore = journeys.findIndex((journey) => journey.why === 'flow-restore.ok');
  expect(placeFrom(params(`journey=${restore + 1}&at=5`), journeys)).toEqual({ place: { start: 0, taken: ['ok', 'ok', 'ok', 'declined', 'ok'], at: 5 }, old: true });
  expect(placeFrom(params(`journey=${restore + 1}&at=2`), journeys).place.at).toBe(2);
  expect(placeFrom(params(`journey=${restore + 1}&at=7`), journeys).place).toEqual({ start: 0, taken: ['ok', 'ok', 'ok', 'declined', 'ok'] });
  expect(placeFrom(params(`journey=${restore + 1}&at=0`), journeys).place.at).toBe(0);
  // A step from a flow's page: the first journey that enters it, at it.
  expect(placeFrom(params('step=6'), journeys)).toEqual({ place: { start: 0, taken: ['ok', 'ok', 'ok', 'declined', 'ok'], at: 5 }, old: true });
  expect(journeyAddress('scenario-pay', journeys[restore] as NonNullable<(typeof journeys)[0]>, 4)).toBe('/scenarios/scenario-pay?case=1&took=ok.ok.ok.declined.ok&at=4');
  expect(journeyPlace(journeys[restore] as NonNullable<(typeof journeys)[0]>)).toEqual({ start: 0, taken: ['ok', 'ok', 'ok', 'declined', 'ok'] });
  // A place is held on its path: outcomes it cannot take are dropped, and `at` past the last place is none.
  expect(settle(c, { start: 0, taken: ['ok', 'nonsense', 'ok'] }).place).toEqual({ start: 0, taken: ['ok'] });
  expect(settle(c, { start: 0, taken: ['expired', 'ok'] }).place).toEqual({ start: 0, taken: ['expired'] });
  expect(settle(c, { start: 0, taken: ['ok'], at: 9 }).place).toEqual({ start: 0, taken: ['ok'] });
  expect(settle(c, { start: 4, taken: ['ok'] }).place).toEqual({ taken: [] });
  // Where the reader stands: step 0, a step entered, or the end.
  const { path } = settle(c, { start: 0, taken: ['expired'] });
  expect(standOf(path, { start: 0, taken: ['expired'] }).kind).toBe('end');
  expect(standOf(path, { start: 0, taken: ['expired'], at: 1 })).toMatchObject({ kind: 'stop', k: 1 });
  expect(standOf(path, { start: 0, taken: ['expired'], at: 0 }).kind).toBe('zero');
  expect(standOf(undefined, { taken: [] }).kind).toBe('zero');
});

test('a journey ending identifies the flow and the chosen outcome', () => {
  const forget = open(recipe('hold-across-an-outside-call.md').records, 'scenario-forget-the-restore');
  expect(whyWords(forget.c, forget.catalogue, 'flow-pay.declined')).toBe('Ask the payment service: Payment is declined');
});

test('what the last result changed: the facts it gave another tag, and the items whose look it changed; the rows of the stores, the one the current step acts on lit', () => {
  const { catalogue, c } = golden();
  const at = (taken: string[], place?: number) => {
    const path = follow(c, 0, taken);
    const stand = standOf(path, { start: 0, taken, ...(place !== undefined ? { at: place } : {}) });
    const moments = momentsOf(c, path, stand, path.start);
    return { ...moments, rows: itemRows(c, catalogue, moments.now.looks, moments.moved, stand.kind === 'stop' ? stand.stop.step : undefined) };
  };
  // At the lock, the voucher is not touched yet, and the lock acts on it.
  expect(at(['ok', 'ok']).rows).toEqual([{ store: 'store-db', resource: 'resource-vouchers', data: 'data-voucher', key: 'resource-vouchers|data-voucher', name: 'Voucher', look: 'untouched', did: 'not touched yet', lit: true, changed: false }]);
  // Once locked, it is stored, and the last result changed it and its fact.
  const locked = at(['ok', 'ok', 'ok']);
  expect(locked.rows[0]).toMatchObject({ look: 'stored', did: 'stored', lit: false, changed: true });
  expect([...locked.changed]).toEqual(['data-voucher.status']);
  // Back at step 0 nothing changed.
  expect(at(['ok', 'ok', 'ok'], 0).changed.size).toBe(0);
  // A delete takes it out.
  const shared = open(recipe('one-module-in-two-apps.md').records, 'scenario-check-out');
  const path = follow(shared.c, 0, ['ok', 'ok', 'ok']);
  const end = momentsOf(shared.c, path, standOf(path, { start: 0, taken: ['ok', 'ok', 'ok'] }), path.start);
  expect(itemRows(shared.c, shared.catalogue, end.now.looks, end.moved, undefined).map((row) => `${row.name} ${row.look} ${row.changed}`)).toEqual(['Lock on a cart taken-out true']);
});

test('Facts: each Data the scenario uses, its tag now, the one the last result set bright, one not set none; each place it is kept and what the path did to it there; by the first store that keeps it, those kept nowhere last', () => {
  const { catalogue, c } = golden();
  const path = follow(c, 0, ['ok', 'ok', 'ok']);
  const stand = standOf(path, { start: 0, taken: ['ok', 'ok', 'ok'] });
  const { now, changed: set } = momentsOf(c, path, stand, path.start);
  const entries = factEntries(catalogue, factsOf(c), now, set);
  expect(entries).toEqual([
    { data: 'data-voucher', name: 'Voucher', lines: [{ group: 'status', value: 'locked', changed: true }], kept: [{ store: 'Database', resource: 'Vouchers', did: 'stored' }] },
    { data: 'data-card', name: 'Card', lines: [{ group: 'status', value: 'active', changed: false }], kept: [] },
    { data: 'data-payment', name: 'Payment', lines: [{ group: 'status', changed: false }], kept: [] },
  ]);
  // A Data kept in two stores comes by the first, in the order of the scenario's stores, and names
  // each place in that order; those of one store come in the order the scenario uses them; a place
  // in a store with no resource names none.
  const looks = [
    { store: 'store-cache', data: 'data-payment', look: 'read' as const, step: 1 },
    { store: 'store-db', resource: 'resource-vouchers', data: 'data-card', look: 'untouched' as const },
    { store: 'store-cache', data: 'data-card', look: 'taken-out' as const, step: 2 },
  ];
  expect(factEntries(catalogue, factsOf(c), { facts: now.facts, looks }, set).map((entry) => [entry.name, entry.kept])).toEqual([
    ['Card', [{ store: 'store-cache', did: 'taken out' }, { store: 'Database', resource: 'Vouchers', did: 'not touched yet' }]],
    ['Payment', [{ store: 'store-cache', did: 'only read' }]],
    ['Voucher', []],
  ]);
  // A Data kept in two resources of one store names both.
  const two = open(recipe('two-tables-changed-together.md').records, 'scenario-read-the-wrong-table');
  const begun = follow(two.c, 0, []);
  const zero = momentsOf(two.c, begun, standOf(begun, { start: 0, taken: [] }), begun.start);
  expect(factEntries(two.catalogue, factsOf(two.c), zero.now, zero.changed).map((entry) => [entry.name, entry.kept.map((place) => `${place.store} › ${place.resource} · ${place.did}`)])).toEqual([
    ['Account', ['Accounts database › Accounts · not touched yet']],
    ['Notice of the change', ['Accounts database › Outbox · not touched yet', 'Accounts database › Accounts · not touched yet']],
  ]);
  expect(factsPanel(entries)).toEqual({ icon: 'facts', name: 'Fact', facts: [], entries });
  // A Data with several groups has a line for each, its group named.
  const later = open(recipe('an-answer-that-comes-later.md').records, 'scenario-ask-and-ask-again');
  const built = follow(later.c, 0, ['ok', 'ok', 'ok']);
  const moments = momentsOf(later.c, built, standOf(built, { start: 0, taken: ['ok', 'ok', 'ok'] }), built.start);
  expect(factEntries(later.catalogue, factsOf(later.c), moments.now, moments.changed)[0]?.lines).toEqual([
    { group: 'answer', value: 'pending', changed: false },
    { group: 'build', value: 'done', changed: true },
  ]);
});

test("a box's panel: its kind, what it is in, its technology, the steps that act there, write or read a store, or reach an outside system, and the connections the scenario uses at it", () => {
  const golden_ = golden();
  const here = scene(golden_, { start: 0, taken: ['ok', 'ok', 'ok', 'declined'] });
  expect(said(thingPanel(here, 'store-db'))).toEqual({
    head: 'Database, stores',
    facts: ['In: Shop'],
    steps: ['Steps that write or read it', '3 Lock the voucher: updates in Vouchers', '5 Burn the voucher: updates in Vouchers (skipped)', '6 Put the voucher back: updates in Vouchers (current)'],
    connections: ['Engine → Vouchers from Engine'],
  });
  expect(said(thingPanel(here, 'system-payment'))).toMatchObject({ head: 'Payment service, External systems', steps: ['Steps that reach it', '4 Pay: sends to Payment service'] });
  expect(said(thingPanel(here, 'app-gateway')).steps).toEqual(['Steps that act here', '1 Verify the card: at Gateway', '2 Pass both to the engine: sends to Engine']);
  // A frame: what crosses its edge.
  expect(said(thingPanel(here, 'system-shop')).connections).toEqual(['Shopper → Gateway from Shopper', 'Engine → Payment service to Payment service']);
  // A component in two apps runs in the one drawn here, and also in the other.
  const shared = open(recipe('one-module-in-two-apps.md').records, 'scenario-check-out');
  expect(said(thingPanel(scene(shared, { taken: [] }), 'component-locks')).facts).toEqual(['In: Shop › Server', 'Runs in: Server here; also in Event worker']);
});

test("a line's panel: each connection with its ends, its access and its Data, and the steps on it; on the diagram of the model, no steps", () => {
  const golden_ = golden();
  const here = scene(golden_, { start: 0, taken: ['ok', 'ok'] });
  const arrow = here.view.arrows.find((each) => each.connections.includes('connection-engine-vouchers'))?.id as string;
  expect(said(linePanel(here, arrow))).toEqual({
    head: 'Engine → Vouchers, Connection',
    facts: ['From: Engine', 'To: Vouchers in Database', 'Access: Reads and writes', 'Data: Voucher'],
    steps: ['Steps on it', '3 Lock the voucher: updates in Vouchers (current)', '5 Burn the voucher: updates in Vouchers (off)', '6 Put the voucher back: updates in Vouchers (off)'],
  });
  expect(linePanel({ ...here, reading: undefined }, arrow).steps).toBeUndefined();
  expect(linePanel(here, arrow).open).toBe('connection-engine-vouchers');
});

test('a store row lists possible steps, while Data from Facts shows only this case and its actual history', () => {
  const golden_ = golden((m) => (m['scenario-pay']['init'] = { 'data-voucher': { status: ['unset', 'released'] } }));
  const here = scene(golden_, { start: 0, taken: ['ok', 'ok', 'ok'] });
  const row = dataPanel(here, 'data-voucher', 'resource-vouchers');
  expect(said(row)).toEqual({
    head: 'Voucher, Data',
    facts: ['In: Database › Vouchers', 'This path: updated · Step 3 · Attempt 1'],
    steps: ['Steps that act on it here', '3 Lock the voucher: updates in Vouchers', '5 Burn the voucher: updates in Vouchers (off)', '6 Put the voucher back: updates in Vouchers (off)'],
  });
  expect(row.state).toEqual([{ value: 'locked', changed: true }]);
  expect(row.back).toBeUndefined();
  const fromFacts = dataPanel(here, 'data-voucher', undefined, true);
  expect(fromFacts.back).toBe(true);
  expect(fromFacts.steps).toBeUndefined();
  expect(fromFacts.evidence).toMatchObject([{ title: 'History on this path', rows: [
    { title: 'Assumed · Case 1', at: 0, details: ['Voucher · not set'] },
    { title: 'Step 2 · Gateway · ok', at: 2 },
    { title: 'Source · Step 3 · Attempt 1 · Engine · ok', at: 3 },
  ] }]);
  expect(said(dataPanel(here, 'data-card')).facts).toEqual(['In: No store in this scenario']);
  expect(said(dataPanel(scene(golden_, { taken: [] }), 'data-voucher', 'resource-vouchers')).facts).toEqual(['In: Database › Vouchers', 'This path: Not touched on this path yet']);
});

const factsHere = (here: Scene) => {
  const reading = here.reading!;
  return pathFacts(here.catalogue, reading, factsOf(reading.course));
};

const historyOf = (here: Scene, data: string) =>
  dataPanel(here, data).evidence?.find(section => section.title === 'History on this path')?.rows ?? [];

test.each([
  ['two-tables-changed-together.md', 'scenario-change-and-hand-over', 'rolled-back', 'data-account', 'resource-accounts', 'update not committed · Step 1'],
  ['a-job-that-runs-again-later.md', 'scenario-later-run', 'ok.timeout.failed', 'data-job', 'store-jobs', 'updated · Step 1 · update not committed · Step 4'],
])('Facts, Data and the store row agree on the failed operation in %s', (file, scenario, outcomes, data, shelf, expected) => {
  const here = scene(open(recipe(file).records, scenario), { start: 0, taken: outcomes.split('.') });
  const entry = factsHere(here).entries?.find((entry) => entry.data === data);
  expect(entry?.kept[0].did).toBe(expected);
  expect(said(dataPanel(here, data, undefined, true)).facts).toContain(`This path: ${expected}`);
  expect(said(dataPanel(here, data, shelf)).facts).toContain(`This path: ${expected}`);
});

/** Saving the same delivery twice leaves the locations unchanged. The second save may
 * carry the decision made locally, or be the step that makes it. */
function delivery(verb: 'update' | 'delete' | 'local' | 'replace', separate = false) {
  const delivered = { 'data-delivery': { status: 'delivered' } };
  const set = { ok: { name: 'Delivered', set: delivered } };
  const act = verb === 'local' ? {} : verb === 'replace' ? { delete: { 'connection-outbox': ['data-delivery'] }, create: { 'connection-outbox': ['data-delivery'] } } : { [verb]: { 'connection-outbox': ['data-delivery'] } };
  return open({
    'system-shop': { name: 'Shop' },
    'app-worker': { name: 'Worker', kind: 'service', in: 'system-shop' },
    'store-db': { name: 'Outbox', kind: 'database', in: 'system-shop' },
    'feature-mail': { name: 'Mail' },
    'data-delivery': { name: 'Delivery', states: { status: ['queued', 'delivered'] } },
    'connection-outbox': { from: 'app-worker', to: 'store-db', access: 'read-write', data: 'data-delivery' },
    'flow-queue': { name: 'Queue', at: 'app-worker', create: { 'connection-outbox': ['data-delivery'] }, outcomes: { ok: { name: 'Queued', set: { 'data-delivery': { status: 'queued' } } } } },
    ...(separate ? { 'flow-decide': { name: 'Mark delivered', at: 'app-worker', outcomes: set } } : {}),
    'flow-save': { name: 'Save', at: 'app-worker', ...act, ...(separate ? {} : { outcomes: set }) },
    'scenario-deliver': { name: 'Deliver', feature: 'feature-mail', steps: ['flow-queue', ...(separate ? ['flow-decide'] : []), { flow: 'flow-save', on: { ok: 'done' } }], ends: { done: { name: 'Done.', require: delivered } } },
    'rule-stored': { name: 'Only in store', kind: 'state', change: { 'data-delivery': 'status' }, to: 'delivered', outside: 'store-db', never: true },
    'rule-before': { name: 'Before transition', kind: 'state', change: { 'data-delivery': 'status' }, to: 'delivered', must: delivered },
    'rule-write': { name: 'When written', kind: 'place', at: 'store-db', by: 'update', must: delivered },
  }, 'scenario-deliver');
}

test.each(['update', 'delete', 'local'] as const)('a delivery marked by %s has its own source, location, operation and comparisons', (verb) => {
  const model = delivery(verb);
  const here = scene(model, { start: 0, taken: ['ok', 'ok'] });
  const panel = factsHere(here);
  expect(model.model.rulings?.['rule-stored'].state).toBe(verb === 'local' ? 'broken' : 'holds');
  expect(panel.entries?.[0]).toMatchObject({
    lines: [{ value: 'delivered', source: 'Set by Worker · Step 2 · ok' }],
    kept: [{ did: verb === 'update' ? 'updated · Step 2' : verb === 'delete' ? 'deleted · Step 2' : 'created · Step 1' }],
  });
  const last = here.reading?.path?.stops.at(-1);
  expect(last).toMatchObject({ taken: { where: { 'data-delivery': verb === 'delete' ? ['app-worker'] : ['app-worker', 'store-db'] } } });
  expect(panel.evidence).toBeUndefined();
  const checks = historyOf(here, 'data-delivery');
  expect(checks.find((row) => row.rule === 'rule-before')).toMatchObject({ broken: true, details: expect.arrayContaining(['Delivery expected delivered, saw queued']) });
  if (verb === 'update') expect(checks.find((row) => row.rule === 'rule-write')).toMatchObject({ broken: false, details: expect.arrayContaining(['Delivery expected delivered, saw delivered']) });
  if (verb === 'local') expect(checks.find((row) => row.rule === 'rule-stored')?.details).toEqual(['Prohibited change of Delivery from queued to delivered']);
});

test('taking out and replacing the same item in one transaction leaves it in the store', () => {
  const here = scene(delivery('replace'), { start: 0, taken: ['ok', 'ok'] });
  expect(factsHere(here).entries?.[0].kept[0].did).toBe('deleted + created · Step 2');
  expect(here.reading?.path?.stops.at(-1)).toMatchObject({ taken: { where: { 'data-delivery': ['app-worker', 'store-db'] } } });
});

test('only the final save lights the store, even with no change in facts or locations', () => {
  const taken = ['ok', 'ok', 'ok'];
  const saved = delivery('update', true);
  const local = delivery('local', true);
  const run = (model: ReturnType<typeof delivery>, at?: number) => {
    const here = scene(model, { start: 0, taken, at });
    const { course, path, stand } = here.reading!;
    return { point: path?.stops.at(-1), entry: factsHere(here).entries?.[0], ...momentsOf(course, path, stand, path?.start) };
  };
  const original = run(saved);
  const removed = run(local);
  for (const result of [original, removed]) {
    expect(result.point).toMatchObject({ taken: { where: { 'data-delivery': ['app-worker', 'store-db'] } } });
    expect(result.changed.size).toBe(0);
    expect(result.entry?.lines).toEqual([{ group: 'status', value: 'delivered', changed: false, source: 'Set by Worker · Step 2 · ok' }]);
  }
  expect(run(saved, 3).moved.size).toBe(0);
  expect([...original.moved]).toEqual(['store-db|data-delivery']);
  expect(removed.moved.size).toBe(0);
  expect(original.entry?.kept[0].did).toBe('updated · Step 3');
  expect(removed.entry?.kept[0].did).toBe('created · Step 1');
});

test('a source follows the third attempt on a path outside the saved journeys, only a chosen result can be the next use', () => {
  const model = golden();
  const taken = 'ok.ok.timeout.timeout.ok.ok.ok'.split('.');
  expect(model.model.walks?.['scenario-pay']?.journeys.map((j) => journeyPlace(j).taken)).not.toContainEqual(taken);
  const panel = dataPanel(scene(model, { start: 0, taken, at: 6 }), 'data-voucher', undefined, true);
  const source = panel.evidence?.[0].rows.find((row) => row.title.startsWith('Source'));
  expect(source).toMatchObject({ at: 5, title: 'Source · Step 3 · Attempt 3 · Engine · ok' });
  expect(searchOf({ start: 0, taken, at: source?.at })).toBe('case=1&took=ok.ok.timeout.timeout.ok.ok.ok&at=5');
  expect(panel.evidence?.[1]).toMatchObject({ title: 'Next use on this path', rows: [{ at: 7 }] });
  const revisited = dataPanel(scene(model, { start: 0, taken, at: 5 }), 'data-voucher', undefined, true);
  expect(revisited.evidence?.slice(1)).toMatchObject([
    { title: 'Chosen here · after entry', rows: [{ at: 5 }] },
    { title: 'Next use on this path', rows: [{ at: 7 }] },
  ]);
  const open = scene(model, { start: 0, taken: taken.slice(0, 4) });
  expect(dataPanel(open, 'data-voucher', undefined, true).evidence?.map((e) => e.title)).toEqual(['History on this path']);
  expect(factsHere(open).entries?.[0].lines).toEqual([{ group: 'status', changed: false }]);
});

test('the preview is labelled and each worker invocation keeps the selected assumptions, guard and outcome', () => {
  const model = open(recipe('a-job-that-runs-again-later.md').records, 'scenario-later-run');
  const preview = factsHere(scene(model, { taken: [] }));
  expect(preview.scope).toBe('Preview · Case 1');
  expect(preview.entries?.[0].lines).toContainEqual(expect.objectContaining({ group: 'tries', value: 'left', source: 'Preview · Case 1' }));
  for (const [start, tries, offer] of [[0, 'left', 'ok-scheduled'], [1, 'last', 'ok-manual']] as const) {
    const here = scene(model, { start, taken: ['ok', 'timeout', offer], at: 3 });
    const panel = factsHere(here);
    expect(panel.entries?.[0].lines).toContainEqual(expect.objectContaining({ group: 'tries', value: tries, source: `Assumed · Case ${start + 1}` }));
    expect(panel.entries?.[0].lines).toContainEqual(expect.objectContaining({
      group: 'reply', value: 'unknown', source: 'Set by Dispatch worker · Step 3 · timeout · scenario-dispatch-job/flow-submit-job',
    }));
    const history = historyOf(here, 'data-job');
    expect(history.some((row) => row.title.includes('unavailable') && row.details[0].endsWith(`saw ${tries}`))).toBe(true);
    expect(history.flatMap(row => row.details)).toContain('scenario-dispatch-job/flow-submit-job');
    expect(panel.evidence?.map(section => section.title)).toEqual(['Chosen here · after entry']);
    expect(panel.evidence?.[0].rows[0].title).toContain(offer);
  }
});

test('a repeated tag keeps the first invocation as its source even when the latest result is the second call', () => {
  const m = enteringModel();
  const call = (id: string) => ({ id, scenario: 'scenario-roll-back', on: { undone: 'next', stuck: 'refund-stuck' } });
  m['scenario-refund'].steps = ['flow-hold', call('first'), call('second'), { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  m['flow-release'].outcomes = { ok: { name: 'Release', set: { 'data-order': { status: 'released' } } }, failed: { name: 'Release failed' } };
  const here = scene(open(m, 'scenario-refund'), { start: 0, taken: ['ok', 'ok', 'ok'] });
  const panel = factsHere(here);
  expect(historyOf(here, 'data-order').flatMap(row => row.details)).toContain('second/flow-release');
  expect(panel.entries?.find(({ data }) => data === 'data-order')?.lines[0].source).toBe('Set by Shop · Step 3 · ok · first/flow-release');
});

test('a shared module names its active host, and only the failing path reports the missing handoff', () => {
  const { records } = recipe('one-module-in-two-apps.md');
  for (const [scenario, host] of [['scenario-check-out', 'Server'], ['scenario-handle-payment-event', 'Event worker'], ['scenario-use-a-lock-the-other-app-took', 'Server']]) {
    const here = scene(open(records, scenario), { start: 0, taken: ['ok'] });
    const panel = factsHere(here);
    const lock = panel.entries?.find(({ data }) => data === 'data-cart-lock');
    expect(lock?.lines[0].source).toBe(`Set by Locking module in ${host} · Step 1 · ok`);
    const broken = historyOf(here, 'data-cart-lock').filter(row => row.broken);
    if (scenario === 'scenario-use-a-lock-the-other-app-took') expect(broken).toMatchObject([{ title: 'Step 2 · Lock on a cart missing at Event worker', details: ['At Server, Cart locks'] }]);
    else expect(broken).toEqual([]);
  }
});

test('a prohibited send and a complete alternative show what this entry tested, including a rule-only fact', () => {
  const model = golden((m) => {
    m['data-limit'] = { name: 'Limit', states: { status: ['absent', 'unknown'] } };
    m['rule-no-pass'] = { name: 'Never forward the card', kind: 'place', at: 'connection-gateway-engine', data: 'data-card', never: true };
    m['rule-can-pass'] = { name: 'May forward', kind: 'place', at: 'connection-gateway-engine', must: [
      { 'data-limit': { status: 'absent' }, 'data-card': { status: 'active' } },
      { 'data-limit': { status: 'unset' }, 'data-voucher': { status: 'unset' } },
    ] };
  });
  const here = scene(model, { start: 0, taken: ['ok'] });
  const panel = factsHere(here);
  const checks = historyOf(here, 'data-card');
  expect(panel.entries?.find((entry) => entry.data === 'data-limit')?.lines).toEqual([{ group: 'status', changed: false }]);
  expect(checks.find((row) => row.rule === 'rule-no-pass')).toMatchObject({ broken: true, details: ['Prohibited send Card at Engine via connection-gateway-engine'] });
  const after = scene(model, { start: 0, taken: ['ok', 'ok'] });
  expect(historyOf(after, 'data-card').find((row) => row.rule === 'rule-no-pass')).toEqual(checks.find((row) => row.rule === 'rule-no-pass'));
  expect(checks.find((row) => row.rule === 'rule-can-pass')).toMatchObject({ broken: false, details: [
    'On entry · send Card, Voucher at Engine via connection-gateway-engine',
    'Option 1 doesn’t match · Limit expected absent, saw not set and Card expected active, saw active',
    'Option 2 matches · Limit expected not set, saw not set and Voucher expected not set, saw not set',
  ] });
});

test('a prohibited send without Data retains its action and target in the replay', () => {
  const model = golden((m) => {
    m['connection-empty'] = { from: 'app-gateway', to: 'app-engine' };
    m['flow-pass'].send = { 'connection-empty': [] };
    m['rule-no-empty'] = { name: 'Do not call', kind: 'place', at: 'connection-empty', never: true };
  });
  const checks = eventsOf(model.c, follow(model.c, 0, ['ok'])).flatMap(event => event.tests);
  expect(checks).toMatchObject([{ kind: 'rule', test: {
    id: 'rule-no-empty', verdict: 'broken', acts: [{ verb: 'send', target: 'app-engine', connection: 'connection-empty', data: [] }],
  } }]);
});

test('unchanged uses the selected start, and a waived violation is distinct from a break on this path', () => {
  const model = golden((m) => {
    m['scenario-pay'].init = { 'data-voucher': { status: ['unset', 'released'] } };
    m['scenario-pay'].ends = { stopped: { name: 'Stopped.', unchanged: 'data-voucher' }, paid: { name: 'Paid.' } };
    m['rule-release'] = { name: 'Release the voucher', kind: 'end', must: { 'data-voucher': { status: 'unset' } }, debt: 'scenario-pay' };
  });
  const ending = scene(model, { start: 1, taken: ['expired'] });
  expect(historyOf(ending, 'data-voucher').filter(row => row.title.startsWith('Ending'))).toMatchObject([
    { title: 'Ending · stopped · Unchanged from start · holds', details: ['Voucher expected released, saw released'], broken: false },
    { title: 'Ending · stopped · Waived', rule: 'rule-release', broken: false },
  ]);
});

test('a name opens a panel where it has one on this drawing: a thing or a connection drawn, a table by its store, a Data on the page of a scenario', () => {
  const golden_ = golden();
  const { view } = scene(golden_, { taken: [] });
  const on = (id: string, data = true) => opens({ catalogue: golden_.catalogue, view, data }, id);
  expect(on('app-engine')).toBe('app-engine');
  expect(on('connection-engine-vouchers')).toBe('app-engine->store-db');
  expect(on('resource-vouchers')).toBe('store-db');
  expect(on('data-card')).toBe('data:data-card');
  expect(on('data-card', false)).toBeUndefined();
  expect(on('flow-pay')).toBeUndefined();
  expect(on('nothing')).toBeUndefined();
  // Words that are no names are text.
  const words: Words = ['Engine ', { id: 'app-engine', name: 'Engine' }];
  expect(textOf(words)).toBe('Engine Engine');
});

/** The recipe of a rollback that two journeys run, at the scenario that pays for an order. */
const ROLLBACK = 'a-rollback-that-two-journeys-run.md';
const paying = () => open(recipe(ROLLBACK).records, 'scenario-pay-for-an-order');

test('the sidebar names a step that enters a scenario by that scenario, a link to its page, with its steps set in under it, and under it the ending the path left at; it is no place to stand', () => {
  const { catalogue, c } = paying();
  const path = follow(c, 0, ['ok', 'declined', 'failed']);
  const rows = stepRows(c, catalogue, path, standOf(path, { start: 0, taken: ['ok', 'declined', 'failed'] }));
  expect(rows.map((row) => [row.step + 1, row.name, row.state, row.k, row.result, row.depth, row.to])).toEqual([
    [1, 'Hold the stock for the order', 'reached', 1, undefined, undefined, undefined],
    [2, 'Take the payment', 'reached', 2, 'The payment is declined', undefined, undefined],
    [3, 'Mark the order paid', 'skipped', undefined, undefined, undefined, undefined],
    [4, 'Give back the stock an order holds', 'reached', undefined, 'The stock is still held.', undefined, '/scenarios/scenario-give-back-stock'],
    [5, 'Release the stock', 'reached', 3, 'The stock table does not answer', 1, undefined],
    [6, 'Hand the stock to a person', 'current', 4, undefined, undefined, undefined],
  ]);
  expect(rows[3]?.enters).toBe(true);
  // Before the path comes to it, the step is off, and so are the steps inside it.
  const early = follow(c, 0, ['ok']);
  expect(stepRows(c, catalogue, early, standOf(early, { start: 0, taken: ['ok'] })).map((row) => row.state)).toEqual(['reached', 'current', 'off', 'off', 'off', 'off']);
  // Passed by its `when`, it says why, and nothing inside it is reached.
  const passed = open(
    {
      ...recipe(ROLLBACK).records,
      'scenario-pay-for-an-order': { ...recipe(ROLLBACK).records['scenario-pay-for-an-order'], steps: ['flow-hold-stock', { flow: 'flow-take-payment', on: { declined: 'next' } }, { flow: 'flow-mark-paid', when: { 'data-payment': { status: 'approved' } }, on: { ok: 'next' } }, { scenario: 'scenario-give-back-stock', when: { 'data-payment': { status: 'declined' } }, on: { undone: 'refused', stuck: 'next' } }, { flow: 'flow-hand-to-a-person', when: { 'data-stock': { status: 'held' } }, on: { ok: 'by-hand' } }] },
    },
    'scenario-pay-for-an-order',
  );
  const paid = follow(passed.c, 0, ['ok', 'ok', 'ok', 'ok']);
  expect(stepRows(passed.c, passed.catalogue, paid, standOf(paid, { start: 0, taken: ['ok', 'ok', 'ok', 'ok'] })).slice(3, 5).map((row) => [row.state, row.why])).toEqual([
    ['skipped', 'Skipped: needs Payment to be declined; it is approved.'],
    ['off', undefined],
  ]);
});

test('a scenario entered inside an entered one is set in once more', () => {
  const m = enteringModel();
  m['scenario-middle'] = { name: 'Roll back, then tell', hidden: true, steps: ['flow-hold', { scenario: 'scenario-roll-back', id: 'inner', on: { undone: 'told', stuck: 'told' } }], ends: { told: { name: 'Told.' } } };
  m['scenario-refund']['steps'] = [{ scenario: 'scenario-middle', id: 'outer', on: { told: 'next' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
  const { catalogue, c } = open(m, 'scenario-refund');
  const path = follow(c, 0, ['ok', 'ok', 'ok']);
  expect(stepRows(c, catalogue, path, standOf(path, { start: 0, taken: ['ok', 'ok', 'ok'] })).map((row) => `${row.step + 1} ${'  '.repeat(row.depth ?? 0)}${row.name}${row.result !== undefined ? ` / ${row.result}` : ''}`)).toEqual([
    '1 Roll back, then tell / Told.',
    '2   Hold the order',
    '3   Roll an order back / The order is released.',
    '4     Release the order / The order is released',
    '5 Pay the money back',
  ]);
});

test('a result inside a scenario entered leads where the step that entered it routes its ending; a result that leads to a step that enters a scenario names that scenario', () => {
  const { catalogue, c } = open(enteringModel(), 'scenario-refund');
  expect(resultButtons(c, catalogue, enteredOf(follow(c, 0, []))[0] as NonNullable<ReturnType<typeof enteredOf>[0]>).map((button) => `${button.caption} / ${button.lead}`)).toEqual(['The order is held / Roll an order back']);
  expect(resultButtons(c, catalogue, enteredOf(follow(c, 0, ['ok']))[1] as NonNullable<ReturnType<typeof enteredOf>[0]>).map((button) => `${button.caption} / ${button.lead}`)).toEqual([
    'The order is released / Pay the money back',
    'The release fails / Ends: The refund waits for the order.',
  ]);
  expect(leadWords(c, catalogue, { step: 1 })).toBe('Roll an order back');
});

test('what led a journey to its end reads right where it left a scenario entered, and inside one', () => {
  const { catalogue, c } = open(enteringModel(), 'scenario-refund');
  expect(whyWords(c, catalogue, 'scenario-roll-back.stuck')).toBe('Roll an order back: The order stays held');
  expect(whyWords(c, catalogue, 'scenario-roll-back/flow-release.failed')).toBe('Release the order: The release fails');
  expect(whyWords(c, catalogue, 'after skipping scenario-roll-back, past the last step')).toBe('Past the last step, after skipping Roll an order back');
  expect(whyWords(c, catalogue, 'scenario-roll-back.undone, past the last step')).toBe('Roll an order back: The order is released, past the last step');
  expect(afterWords(c, catalogue, follow(c, 0, ['ok', 'failed']))).toBe('After step 3, Release the order: The release fails.');
});

test('where the path comes out of a scenario entered, the bar says at which ending, and what that ending asks, its `unchanged` against where the path entered; at the end too; nowhere else', () => {
  const m = enteringModel();
  (m['scenario-roll-back']['ends'] as Record<string, Record<string, unknown>>)['undone'] = { name: 'The order is released.', require: { 'data-hold': { status: 'freed' } }, unchanged: 'data-order' };
  const { catalogue, c } = open(m, 'scenario-refund');
  const said = (taken: string[], at?: number) => {
    const path = follow(c, 0, taken);
    return leftAt(c, catalogue, path, standOf(path, { start: 0, taken, ...(at !== undefined ? { at } : {}) })).map((left) => ({ words: left.words, require: left.require.map((row) => `${textOf([row.name])} ${row.value} ${row.holds}`), unchanged: left.unchanged.map((row) => `${textOf([row.name])} ${row.value} ${row.holds}`) }));
  };
  expect(said(['ok', 'ok'])).toEqual([{ words: 'Roll an order back ends: The order is released.', require: ['Hold freed true'], unchanged: ['Order as when entered false'] }]);
  expect(said(['ok', 'failed'])).toEqual([{ words: 'Roll an order back ends: The order stays held.', require: [], unchanged: [] }]);
  // At step 0, at a step before the path comes out, and back at the step whose result left it, nothing is said of it.
  expect([said([], 0), said(['ok']), said(['ok', 'ok'], 2)]).toEqual([[], [], []]);
});

test('ending evidence uses observed values and keeps independent alternatives and rules separate', () => {
  const { catalogue } = golden();
  const rule = 'rule-no-voucher-left-locked';
  const asks = [
    { fact: 'data-voucher.status', is: 'locked', wants: ['released', 'burned'], way: 0, holds: false },
    { fact: 'data-payment.status', is: 'declined', wants: ['approved'], way: 1, holds: false },
  ];
  const end = { ending: 'stopped', why: 'declined', require: [], unchanged: [], broken: [] };
  const failure: NonNullable<Path['end']> = { ...end, broken: [rule], checks: [{ id: rule, moment: 'end', verdict: 'broken', asks }] };
  expect(endingStatus(failure)).toBe('rule');
  expect(endingGroups(catalogue, failure)).toMatchObject([{ rule, rows: [
    { actual: 'locked', value: 'released or burned', way: 0 }, { actual: 'declined', value: 'approved', way: 1 },
  ] }]);
  expect(endingGroups(catalogue, { ...failure, checks: [] })).toEqual([{ rule, rows: [] }]);
  expect(endingStatus(end)).toBe('plain');
  expect(endingStatus({ ...end, ending: 'review' })).toBe('review');
  expect(endingStatus({ ...end, require: asks })).toBe('unmet');
  expect(endingStatus({ ...end, require: [{ ...asks[0], holds: true, is: 'released' }, asks[1]] })).toBe('passed');
  expect(endingStatus({ ...end, unchanged: [{ data: 'data-voucher', holds: false }] })).toBe('unmet');
  expect(endingStatus({ ...end, checks: [{ id: rule, moment: 'end', verdict: 'debt', asks }] })).toBe('debt');
});

test('a step from a flow\'s page is found by its place in its scenario\'s own file, past the steps of a scenario entered', () => {
  const records = enteringModel();
  const written = records['scenario-refund']['steps'] as unknown[];
  written.splice(2, 0, { stage: 'Finish' });
  written.unshift({ stage: 'Return' });
  const { model, c } = open(records, 'scenario-refund');
  const journeys = model.walks?.['scenario-refund']?.journeys ?? [];
  const params = (search: string) => (name: string) => new URLSearchParams(search).get(name);
  // `pay-back` is the third step of the file, and the fourth the journey takes.
  // A call has no outcome of its own. Its first entered child holds the second choice.
  expect(placeFrom(params('step=2'), journeys, c.steps)).toEqual({ place: { start: 0, taken: ['ok', 'ok', 'ok'], at: 2 }, old: true });
  expect(placeFrom(params('step=3'), journeys, c.steps)).toEqual({ place: { start: 0, taken: ['ok', 'ok', 'ok'], at: 3 }, old: true });
  expect(placeFrom(params('step=1'), journeys, c.steps)).toEqual({ place: { start: 0, taken: ['ok', 'ok', 'ok'], at: 1 }, old: true });
});

test('a panel names a step that enters a scenario by it; a hidden scenario lists its steps, none of them reached', () => {
  const m = enteringModel();
  (m['scenario-refund']['steps'] as unknown[])[1] = { scenario: 'scenario-roll-back', when: { 'data-order': { status: 'reserved' } }, on: { undone: 'next', stuck: 'refund-stuck' } };
  const refund = open(m, 'scenario-refund');
  const history = dataPanel(scene(refund, { start: 0, taken: ['ok', 'ok'] }), 'data-order').evidence?.[0].rows;
  expect(history).toContainEqual({ at: 2, title: 'Step 2 · Roll an order back · Condition met', details: ['Order expected reserved, saw reserved'] });
  expect(history?.at(-1)).toMatchObject({ at: 2, title: 'Source · Step 3 · Shop · ok', details: expect.arrayContaining(['scenario-roll-back/flow-release', 'Order · reserved → released']) });
  const hidden = open(m, 'scenario-roll-back');
  expect(stepRows(hidden.c, hidden.catalogue, undefined, { kind: 'zero' }).map((row) => `${row.step + 1} ${row.name} ${row.state}`)).toEqual(['1 Release the order off']);
});

test('at a step inside a scenario entered, the bar shows a problem a walk found there only where the journeys of the scenario of the page show it; at a step of its own, each', () => {
  const m = { ...enteringModel(), ...DIRTY };
  /** The rules of the problems the bar shows on the page of a scenario, at the step of an id there. */
  const at = (scenario: string, id: string) => {
    const { model, catalogue, c } = open(m, scenario);
    return problemsAt(model.problems, catalogue, scenario, c.steps.find((step) => step.id === id) as Course['steps'][number]).map((problem) => problem.rule);
  };
  expect(at('scenario-refund', 'scenario-roll-back/flow-release')).toEqual([]);
  expect(at('scenario-dirty', 'scenario-roll-back/flow-release')).toEqual(['run-no-outcome']);
  expect(at('scenario-dirty', 'flow-ship')).toEqual(['run-no-exit']);
});

test('a step that enters a scenario acts at no part of its own: its part is the empty text', () => {
  expect(open(enteringModel(), 'scenario-refund').c.steps.map(partOf)).toEqual(['app-shop', '', 'app-shop', 'app-shop']);
});

test('a badge opens the group, with context, visible direct members and the total, while Runs in resolves hosts', () => {
  const { records } = read({
    ...SIGNING,
    'context-reason': { must: 'Keep one owner.', why: 'The service contract requires it.', about: 'group-person-crypto' },
  });
  const catalogue = catalogueOf(records);
  const things = thingsOf(records);
  const view = viewOf(records, 'components', 'app-person');
  const scene = { catalogue, things, view, kindWords: (r: ModelRecord) => r.kind };
  expect(thingPanel(scene, 'group-person-crypto')).toMatchObject({
    open: 'group-person-crypto',
    description: 'Handles personal signatures.',
    group: { total: 2, visible: 2, context: [{ id: 'context-reason', strength: 'Must', text: 'Keep one owner.', why: 'The service contract requires it.' }] },
  });
  const runs = thingPanel(scene, 'component-kms').facts.find((line) => line.label === 'Runs in');
  expect(textOf(runs!.value)).toBe('Person here; also in Corporate');
  const single = viewOf(records.filter((r) => r.id !== 'component-person-signer'), 'components', 'app-person');
  expect(opens({ catalogue, view: single, data: false }, 'group-person-crypto')).toBe('group-person-crypto');
  expect(thingPanel({ ...scene, view: single }, 'group-person-crypto').group).toMatchObject({ visible: 1, total: 2, members: [{ id: 'component-kms', name: 'Keys' }] });
});

test('only the outer headings appear in Full, once per opening, across two calls of the same visible scenario', () => {
  const m = enteringModel();
  m['scenario-note'] = {
    name: 'Note', feature: 'feature-refund',
    steps: [{ stage: 'Inner' }, { flow: 'flow-pay-back', on: { ok: 'done' } }], ends: { done: { name: 'Done.' } },
  };
  m['scenario-refund']['steps'] = [
    'flow-hold', { stage: 'Check' }, { scenario: 'scenario-note', id: 'first', on: { done: 'next' } },
    { stage: 'Check' }, { scenario: 'scenario-note', id: 'second', on: { done: 'refunded' } },
  ];
  const { c, catalogue } = open(m, 'scenario-refund');
  const rows = stepRows(c, catalogue, undefined, { kind: 'zero' });
  expect(rows.map((row) => row.stage)).toEqual([undefined, 'Check', undefined, 'Check', undefined]);
  expect(c.steps.map((s) => [s.id, s.stage?.at])).toEqual([
    ['flow-hold', undefined], ['first', 1], ['first/flow-pay-back', 1], ['second', 3], ['second/flow-pay-back', 3],
  ]);
  const inner = open(m, 'scenario-note');
  expect(stepRows(inner.c, inner.catalogue, undefined, { kind: 'zero' })[0].stage).toBe('Inner');
});

test('a skipped opener still groups the reached steps and a wholly skipped stage keeps its label in Full', () => {
  const { c, catalogue } = golden((m) => {
    const written = m['scenario-pay']['steps'] as unknown[];
    written.splice(4, 0, { stage: 'Settle' });
    written.push({ stage: 'Later' }, { flow: 'flow-pass', id: 'again' });
  });
  const place = { start: 0, taken: ['ok', 'ok', 'ok', 'declined', 'ok'] };
  const path = follow(c, place.start, place.taken);
  const rows = stepRows(c, catalogue, path, standOf(path, place));
  expect(rows.slice(4).map((row) => [row.state, row.stage])).toEqual([['skipped', 'Settle'], ['reached', undefined], ['off', 'Later']]);
  expect(c.steps[5].stage).toBe(c.steps[4].stage);
});
