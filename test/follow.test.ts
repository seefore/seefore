// Following one path through a scenario, as the page lets a reader do: what it says at each step
// is what the walk says. For every journey the walk returns, of every recipe and of the golden
// model of spec/02-run.md, following its starting case and its outcomes gives its moves, its
// ending and its breaks; and the rows here say what a path tells the page beside them.
import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Entered, Journey, Move, Path } from '../src/model/answer.ts';
import type { Course } from '../src/model/course.ts';
import { eventsOf, evidenceAt, storeHistory } from '../src/model/evidence.ts';
import { courseIn, factsOf, follow, itemsOf, looksOf, menuOrder } from '../src/model/follow.ts';
import { CANCEL, RECIPES, changed, displayPayment, enteringModel, goldenModel, read, recipe, st, steps, unroute } from './golden.ts';
import type { Files, Model } from './golden.ts';
import { payment } from './groups.ts';

const course = (files: Files, id = 'scenario-pay'): Course => courseIn(read(files), id);

test.each(['ok', 'rolled-back'])('all actions of one transaction share the %s result, with their own payloads and targets', (outcome) => {
  const c = course(recipe('two-tables-changed-together.md').records, 'scenario-change-and-hand-over');
  const path = follow(c, 0, [outcome]);
  const { latest } = evidenceAt(eventsOf(c, path), 2);
  const applied = outcome === 'ok';
  expect(latest?.operations).toEqual(expect.arrayContaining([
    { verb: 'update', target: 'resource-accounts', connection: 'connection-api-accounts', data: ['data-account'], applied },
    { verb: 'create', target: 'resource-outbox', connection: 'connection-api-outbox', data: ['data-notice'], applied },
  ]));
  expect(latest?.operations).toHaveLength(2);
  expect(latest?.before['data-notice']).toEqual(['app-api']);
  expect(latest?.after['data-notice']).toEqual(applied ? ['app-api', 'resource-outbox'] : ['app-api']);
});

test('a failed store operation can set a fact, a repeated tag keeps its source and exhaustion adds no operation', () => {
  const m = goldenModel();
  const outcomes = m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>;
  outcomes.timeout.set = { 'data-voucher': { status: 'released' } };
  steps(m).splice(2, 0, { id: 'release-first', flow: 'flow-restore' });
  const c = course(m);
  const path = follow(c, 0, ['ok', 'ok', 'ok', 'timeout', 'timeout', 'exhausted']);
  const events = eventsOf(c, path);
  const seen = evidenceAt(events, 7);
  expect(seen.latest).toMatchObject({ outcome: 'exhausted', operations: [], sets: [] });
  const store = storeHistory(c, seen, 'data-voucher', 'resource-vouchers');
  expect(store.latest?.result).toMatchObject({ at: 5, attempt: 2, outcome: 'timeout' });
  expect(store.success?.result).toMatchObject({ at: 3, outcome: 'ok' });
  expect(seen.sources.get('data-voucher.status')?.at).toBe(3);
  steps(m).splice(2, 1);
  const without = course(m);
  const failed = evidenceAt(eventsOf(without, follow(without, 0, ['ok', 'ok', 'timeout', 'timeout'])), 5);
  expect(failed.sources.get('data-voucher.status')).toMatchObject({ at: 3, outcome: 'timeout', operations: [{ applied: false }] });
});

test('rule comparisons use entry, read, delete and first satisfied after values, including facts used only by the rule', () => {
  const m = shelves();
  m['data-consent'] = { name: 'Consent', states: { status: ['unknown', 'given'] } };
  const must = { 'data-voucher': { status: 'locked' } };
  m['rule-entry'] = { name: 'Consent before sending', kind: 'place', at: 'connection-gateway-engine', must: { 'data-consent': { status: 'given' } } };
  m['rule-read'] = { name: 'Read locked', kind: 'place', at: 'resource-vouchers', by: 'read', must };
  m['rule-delete'] = { name: 'Remove locked', kind: 'place', at: 'store-db', by: 'delete', must };
  m['rule-end'] = { name: 'Stay locked', kind: 'end', after: must, must };
  (m['flow-drop']['outcomes'] as Record<string, Record<string, unknown>>).ok.set = { 'data-voucher': { status: 'released' } };
  const c = course(m);
  const path = follow(c, 0, Array(7).fill('ok'));
  expect(entered(path.stops[1]).checks).toMatchObject([{ id: 'rule-entry', moment: 'entry', verdict: 'broken', asks: [{ fact: 'data-consent.status', is: 'unset', wants: ['given'] }] }]);
  expect(entered(path.stops[4]).taken?.checks).toMatchObject([{ id: 'rule-read', moment: 'before', acts: [{ verb: 'read' }], asks: [{ is: 'locked' }] }]);
  expect(entered(path.stops[6]).taken?.checks).toMatchObject([{ id: 'rule-delete', moment: 'before', acts: [{ verb: 'delete' }], asks: [{ is: 'locked' }] }]);
  expect(path.end?.checks).toMatchObject([{ id: 'rule-end', moment: 'end', verdict: 'broken', after: [{ is: 'locked' }], asks: [{ is: 'released' }] }]);
});

test('call markers consume no position and unchanged compares with this invocation, even when the same scenario runs twice', () => {
  const m = enteringModel();
  m['scenario-refund'].steps = ['flow-hold', ...['first', 'second'].map((id) => ({ id, scenario: 'scenario-roll-back', on: { undone: 'next', stuck: 'next' } })), { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  m['scenario-roll-back'].ends = { undone: { name: 'Done.', unchanged: 'data-order' }, stuck: { name: 'Stuck.' } };
  m['flow-release'].outcomes = { ok: { name: 'Release', set: { 'data-order': { status: 'released' } } } };
  const c = course(m, 'scenario-refund');
  const events = eventsOf(c, follow(c, 0, ['ok', 'ok', 'ok']));
  const results = events.filter((event) => event.kind === 'result');
  expect(results.slice(1)).toMatchObject([
    { id: 'first/flow-release', at: 2, tests: [{ kind: 'unchanged', asks: [{ wants: ['reserved'], is: 'released', holds: false }] }] },
    { id: 'second/flow-release', at: 3, tests: [{ kind: 'unchanged', asks: [{ wants: ['released'], is: 'released', holds: true }] }] },
  ]);
  expect(evidenceAt(events, 4).sources.get('data-order.status')?.id).toBe('first/flow-release');
});

test('a scenario with more starting cases than a walk takes has none to follow: no case is made, and a path says so', () => {
  const groups = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`flag-${index}`, ['raised', 'lowered']]));
  const c = course(changed((m) => { m['data-flags'] = { name: 'Flags', states: groups }; m['scenario-pay']['init'] = { 'data-flags': groups }; }));
  expect(c).toMatchObject({ starts: [], tooMany: true });
  expect(follow(c, 0, [])).toEqual({ stops: [], cannot: { why: 'no-case' } });
  expect(itemsOf(c).length).toBeGreaterThan(0);
  expect(factsOf(c).length).toBeGreaterThan(0);
});
/** The outcomes a journey takes, in order. */
const outcomes = (journey: Journey): string[] => journey.moves.flatMap((move) => (move.outcome !== undefined ? [move.outcome] : []));
const entered = (stop: Path['stops'][number] | undefined): Entered => {
  if (stop === undefined || !('choices' in stop)) throw new Error('not an entered step');
  return stop;
};
/** A path's moves, as a journey has them: a step skipped, entered with the outcome taken, or entered into the scenario it names; and what holds after it. A step's `again` is said, as by the walk, wherever a retry entered it; and each scenario entered that the outcome leaves. */
const movesOf = (c: Course, path: Path): Move[] =>
  path.stops.map((stop) =>
    'skipped' in stop
      ? { step: stop.step, facts: stop.facts, where: stop.where, broken: [] }
      : 'into' in stop
        ? { step: stop.step, entered: true as const, facts: stop.facts, where: stop.where, broken: [] }
        : {
            step: stop.step,
            ...(stop.taken !== undefined ? { outcome: stop.taken.outcome } : {}),
            ...(stop.again ? { again: true as const } : {}),
            ...(stop.taken?.left !== undefined ? { left: stop.taken.left.map(({ step, ending }) => ({ step, ending })) } : {}),
            facts: stop.taken?.facts ?? stop.facts,
            where: stop.taken?.where ?? stop.where,
            broken: stop.taken?.broken ?? stop.broken,
          },
  );

/** The models to hold the guarantee on: each recipe, and the golden model with rules and faults that reach every part of a move. */
function models(): [string, Files][] {
  const recipes = readdirSync(RECIPES).filter((name) => name.endsWith('.md') && name !== 'README.md').sort();
  const BURN = { kind: 'state', name: 'A voucher is burned only while locked', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } };
  return [
    ...recipes.map((name): [string, Files] => [name, recipe(name).records]),
    ['golden', goldenModel()],
    ['a rule of state broken', changed((m) => { m['rule-burn'] = BURN; steps(m).splice(2, 1); })],
    ['a rule of end, and a rule of place on entry and after an ok', changed((m) => {
      m['rule-no-lock'] = { kind: 'end', name: 'No journey ends with the voucher locked', must: { 'data-voucher': { status: ['unset', 'burned', 'released'] } } };
      m['rule-card'] = { kind: 'place', name: 'The card reaches the payment service only active', data: 'data-card', at: 'system-payment', must: { 'data-card': { status: 'active' } } };
      m['rule-stored'] = { kind: 'place', name: 'A voucher is stored only locked', data: 'data-voucher', at: 'resource-vouchers', must: { 'data-voucher': { status: 'locked' } } };
      (st(m, 'flow-pay').on as Record<string, string>)['declined'] = 'stopped';
    })],
    ['a rule of end with `after`, met on one way only', changed((m) => {
      m['flow-retry'] = { name: 'Pay again', at: 'app-engine', outcomes: { ok: { name: 'Approved', set: { 'data-payment': { status: 'approved' } } } } };
      m['rule-burned'] = { kind: 'end', name: 'A declined payment ends with the voucher burned', after: { 'data-payment': { status: 'declined' } }, must: { 'data-voucher': { status: 'burned' } } };
      steps(m).splice(4, 2, { flow: 'flow-retry', when: { 'data-payment': { status: 'declined' } } }, { flow: 'flow-restore', on: { ok: 'stopped' } });
    })],
    // The journey through the break ends where the way that met no `after` ended first, with the same facts, and the payment sent to the gateway on its own way alone.
    ['a journey through a break that reaches an ending another way reached first, with other places', changed((m) => {
      m['connection-engine-gateway'] = { from: 'app-engine', to: 'app-gateway', data: 'data-payment' };
      m['flow-retry'] = { name: 'Pay again', at: 'app-engine', send: { 'connection-engine-gateway': ['data-payment'] }, outcomes: { ok: { name: 'Approved', set: { 'data-payment': { status: 'approved' } } } } };
      m['rule-after'] = { kind: 'state', name: 'The voucher does not change after a declined payment', change: { 'data-voucher': 'status' }, after: { 'data-payment': { status: 'declined' } }, never: true };
      steps(m).splice(4, 2, { flow: 'flow-retry', when: { 'data-payment': { status: 'declined' } } }, { flow: 'flow-restore', on: { ok: 'stopped' } });
    })],
    ['an `init` list, and a break on no first journey', changed((m) => {
      m['scenario-pay']['init'] = [{ 'data-card': { status: ['active', 'expired'] } }, { 'data-voucher': { status: 'locked' } }];
      m['rule-active'] = { kind: 'state', name: 'A card turns active only from nothing', change: { 'data-card': 'status' }, to: 'active', must: { 'data-card': { status: 'unset' } } };
    })],
    ['a trigger list, a retry under `when`, and an ending that fails', changed((m) => {
      const trigger = m['scenario-pay']['trigger'] as Record<string, unknown>;
      m['scenario-pay']['trigger'] = [trigger, { name: 'A shopper pays by card alone', over: 'connection-shopper-gateway', data: 'data-card' }];
      st(m, 'flow-pay').when = { 'data-payment': { status: 'unset' } };
      (st(m, 'flow-pay').on as Record<string, string>)['declined'] = 'retry';
      (st(m, 'flow-burn').on as Record<string, string>)['ok'] = 'stopped';
      (m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['stopped'] = { name: 'Stopped.', require: { 'data-voucher': { status: ['unset', 'locked', 'released'] } }, unchanged: 'data-voucher' };
    })],
    // Once the tries are used up the journey goes on; at `pay` the result tried again sets a fact, so the step entered again is not the one entered first.
    ['tries that end by going on, after a result that sets a fact', changed((m) => {
      (st(m, 'flow-lock').on as Record<string, string>)['exhausted'] = 'next';
      st(m, 'flow-pay').on = { declined: 'retry', exhausted: 'next' };
      m['rule-burn'] = { kind: 'state', name: 'A voucher is burned only while locked', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } };
    })],
    // Someone outside acts first, and the walk asks no place of them: the shopper sends the card and the voucher, and may not come back; a rule of state looks at the change they make.
    ['a first step of someone outside, under a trigger that is its sentence alone', changed((m) => {
      m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'Sent', set: { 'data-card': { status: 'active' } } }, never: { name: 'Not sent' } } };
      m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
      steps(m).unshift({ flow: 'flow-send', on: { never: 'stopped' } });
      m['rule-shopper'] = { kind: 'state', name: 'The card turns active at the shopper only from nothing', change: { 'data-card': 'status' }, at: 'person-shopper', must: { 'data-card': { status: 'unset' } } };
    })],
    // What only someone outside had, and did not send, is with them alone: on the way of `never` the gateway uses a card it never got.
    ['a first step of someone outside who may not act, and a journey that goes on all the same', changed((m) => {
      m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'Sent' }, never: { name: 'Not sent' } } };
      m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
      steps(m).unshift({ flow: 'flow-send', on: { never: 'next' } });
    })],
    // A hosted checkout: what the shopper sends to the payment service is at the service, which takes too what only the shopper had; a lost call back, and an ask that brings it back.
    ['a hosted checkout, a lost call back, and an ask', changed((m) => {
      m['connection-shopper-payment'] = { from: 'person-shopper', to: 'system-payment', data: ['data-voucher', 'data-payment'] };
      m['connection-payment-gateway'] = { from: 'system-payment', to: 'app-gateway', data: 'data-payment' };
      m['connection-gateway-status'] = { from: 'app-gateway', to: 'system-payment', data: ['data-card', 'data-payment'] };
      m['flow-pay-on-page'] = { name: 'Pay on the page', at: 'person-shopper', send: { 'connection-shopper-payment': ['data-voucher'] }, outcomes: { ok: { name: 'Paid', set: { 'data-payment': { status: 'approved' } } }, never: { name: 'Left' } } };
      m['flow-call-back'] = { name: 'Call back', at: 'system-payment', send: { 'connection-payment-gateway': ['data-payment'] }, outcomes: { ok: { name: 'Arrives' }, unheard: { name: 'Lost' } } };
      m['flow-ask-status'] = { name: 'Ask how it went', at: 'app-gateway', send: { 'connection-gateway-status': ['data-card'] }, outcomes: { ok: { name: 'Answered', reply: ['data-payment'] } } };
      m['flow-confirm'] = { name: 'Confirm', at: 'app-gateway', outcomes: { ok: { name: 'Confirmed', when: { 'data-payment': { status: 'approved' } } }, open: { name: 'Still open', when: { 'data-payment': { status: 'unset' } } } } };
      m['scenario-hosted'] = { name: 'Hosted', feature: 'feature-pay', steps: [{ flow: 'flow-pay-on-page', on: { never: 'next' } }, { flow: 'flow-call-back', on: { unheard: 'next' } }, 'flow-ask-status', { flow: 'flow-confirm', on: { ok: 'confirmed', open: 'left' } }], ends: { confirmed: { name: 'Confirmed.' }, left: { name: 'Left.' } } };
    })],
    // An outside system calls back, under a `when` on a Data it does not have; a lost call back is tried again, and the tries may run out.
    ['a step of an outside system that calls back, tried again when the call back is lost', changed((m) => {
      m['connection-payment-gateway'] = { from: 'system-payment', to: 'app-gateway', data: 'data-payment' };
      m['flow-charge'] = { name: 'Charge and call back', at: 'system-payment', send: { 'connection-payment-gateway': ['data-payment'] }, outcomes: { ok: { name: 'Called back' }, unheard: { name: 'Call back lost' } } };
      m['flow-note'] = { name: 'Note the payment', at: 'app-gateway' };
      steps(m).splice(4, 0, { flow: 'flow-charge', when: { 'data-card': { status: 'active' } }, on: { unheard: 'retry', exhausted: 'stopped' } }, { flow: 'flow-note', when: { 'data-payment': { status: 'approved' } } });
      m['rule-outside'] = { kind: 'state', name: 'The payment changes only at the engine', change: { 'data-payment': 'status' }, outside: 'app-engine', never: true };
    })],
    // A walk cut by `run-absent` keeps back a rule that found no break, and the walk still tracks the facts it names; a rule with a fault of its form is walked with none.
    ['a cut walk, a rule kept back, and a rule with a fault', changed((m) => {
      steps(m).splice(1, 1);
      (m['data-card']['states'] as Record<string, unknown>)['kind'] = ['corporate', 'personal'];
      m['rule-kind'] = { kind: 'end', name: 'A journey ends with the kind of card known or not', must: { 'data-card': { kind: ['unset', 'corporate', 'personal'] } } };
      m['rule-bad'] = { kind: 'end', name: 'A rule of end with a ban', never: true };
    })],
    // A record with an error keeps back the scenario that needs it. The other is walked with the rules that wait for that scenario, and with none that names the record, which no walk noted.
    ['a record with an error, a scenario kept back, a rule that waits for it and a rule that names the record', {
      ...changed((m) => {
        m['scenario-check'] = { name: 'Check a card', feature: 'feature-pay', steps: [{ flow: 'flow-verify', on: { ok: 'fine', expired: 'refused' } }], ends: { fine: { name: 'The card is fine.' }, refused: { name: 'The card is refused.' } } };
        (m['data-card']['states'] as Record<string, unknown>)['kind'] = ['corporate', 'personal'];
        m['rule-kind'] = { kind: 'end', name: 'A journey ends with the kind of card known or not', must: { 'data-card': { kind: ['unset', 'corporate', 'personal'] } } };
        m['rule-approved'] = { kind: 'end', name: 'A journey ends with the payment known or not', must: { 'data-payment': { status: ['unset', 'approved', 'declined'] } } };
      }),
      'data-payment': 'name: "Left open\n',
    }],
  ];
}

test('every journey the walk returns, followed from its starting case by its outcomes, gives its moves, its ending and its breaks; and an item is stored exactly where the walk has its Data', () => {
  let scenarios = 0;
  let journeys = 0;
  for (const [name, files] of models()) {
    const model = read(files);
    expect(model.walks, name).toBeDefined();
    for (const [id, walk] of Object.entries(model.walks ?? {})) {
      scenarios++;
      const c = courseIn(model, id);
      for (const journey of walk.journeys) {
        journeys++;
        const taken = outcomes(journey);
        const path = follow(c, journey.case, taken);
        const said = `${name}: ${id}, ${journey.ending} <- ${journey.why}`;
        expect(path.cannot, said).toBeUndefined();
        expect(path.start && { facts: path.start.facts, where: path.start.where }, said).toEqual(journey.start);
        expect(movesOf(c, path), said).toEqual(journey.moves);
        expect(path.end && { ending: path.end.ending, why: path.end.why, broken: path.end.broken }, said).toEqual({ ending: journey.ending, why: journey.why, broken: journey.broken });
        // At every move, an item is stored exactly where the walk has its Data at its resource, or its store.
        for (let k = 0; k <= taken.length; k++) {
          const part = follow(c, journey.case, taken.slice(0, k));
          const last = part.stops.at(-1);
          const where = last === undefined ? {} : 'skipped' in last || 'into' in last ? last.where : (last.taken?.where ?? last.where);
          for (const look of looksOf(c, part)) expect(look.look === 'stored', `${said}, after ${k}: ${look.data} at ${look.resource ?? look.store}`).toBe((where[look.data] ?? []).includes(look.resource ?? look.store));
        }
      }
    }
  }
  expect(scenarios).toBeGreaterThan(20);
  expect(journeys).toBeGreaterThan(80);
});

/** Models whose scenarios enter others: the entering model, with a second scenario; a scenario entered inside an entered one, its endings left open; and an ending that keeps a fact unchanged. */
function enteringModels(): [string, Files][] {
  const m = enteringModel();
  const nested = enteringModel();
  nested['scenario-middle'] = { name: 'Roll back, then tell', hidden: true, steps: ['flow-hold', { scenario: 'scenario-roll-back', id: 'inner', on: { undone: 'told' } }], ends: { told: { name: 'Told.' } } };
  nested['scenario-refund']['steps'] = [{ scenario: 'scenario-middle', id: 'outer', on: { told: 'next' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  delete (nested['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
  const kept = enteringModel();
  (kept['scenario-roll-back']['ends'] as Record<string, Record<string, unknown>>)['undone'] = { name: 'The order is released.', unchanged: 'data-order' };
  return [
    ['a scenario entered by two', { ...m, ...CANCEL }],
    ['a scenario entered inside an entered one, an ending left with no route', nested],
    ['an ending of a scenario entered that keeps a fact unchanged', kept],
  ];
}

test('every journey through a scenario entered, followed by its outcomes, gives its moves, the scenarios it enters and leaves, its ending and its breaks; and a leave says what its ending asks', () => {
  for (const [name, files] of enteringModels()) {
    const model = read(files);
    for (const [id, walk] of Object.entries(model.walks ?? {})) {
      const c = courseIn(model, id);
      for (const journey of walk.journeys) {
        const path = follow(c, journey.case, outcomes(journey));
        const said = `${name}: ${id}, ${journey.ending} <- ${journey.why}`;
        expect(path.cannot, said).toBeUndefined();
        expect(movesOf(c, path), said).toEqual(journey.moves);
        expect(path.end && { ending: path.end.ending, why: path.end.why, broken: path.end.broken }, said).toEqual({ ending: journey.ending, why: journey.why, broken: journey.broken });
      }
    }
  }
  // At a step that enters a scenario the path asks for no outcome: it goes on into it. The outcome that leaves it says what the ending asks, against where the path entered.
  const [, kept] = enteringModels()[2] as [string, Files];
  const c = course(kept, 'scenario-refund');
  const path = follow(c, 0, ['ok', 'ok']);
  expect(path.stops.map((stop) => ('into' in stop ? `${stop.step} into ${stop.into}` : `${stop.step}`))).toEqual(['0', '1 into scenario-roll-back', '2', '3']);
  expect(entered(path.stops[2]).taken?.left).toEqual([{ step: 1, ending: 'undone', require: [], unchanged: [{ data: 'data-order', holds: false }] }]);
  expect(entered(follow(c, 0, ['ok']).stops.at(-1)).choices.map((choice) => [choice.id, choice.leads])).toEqual([
    ['ok', { step: 3, left: [{ step: 1, ending: 'undone' }] }],
    ['failed', { ending: 'refund-stuck', why: 'scenario-roll-back.stuck', left: [{ step: 1, ending: 'stuck' }] }],
  ]);
});

test('the starting cases: each trigger of a list, each case of an `init` list, and each combination of the tags a case lists; a trigger with no `by` is by where its `over` starts', () => {
  const c = course(
    changed((m) => {
      const trigger = m['scenario-pay']['trigger'] as Record<string, unknown>;
      m['scenario-pay']['trigger'] = [trigger, { name: 'A shopper pays by card alone', over: 'connection-shopper-gateway', data: 'data-card' }];
      m['scenario-pay']['init'] = [{ 'data-card': { status: ['active', 'expired'] } }, { 'data-voucher': { status: 'locked' } }];
    }),
  );
  expect(c.starts.map((start) => `${start.trigger?.index} ${start.init} ${JSON.stringify(start.assumed)}`)).toEqual([
    '0 0 {"data-card.status":"active"}',
    '0 0 {"data-card.status":"expired"}',
    '0 1 {"data-voucher.status":"locked"}',
    '1 0 {"data-card.status":"active"}',
    '1 0 {"data-card.status":"expired"}',
    '1 1 {"data-voucher.status":"locked"}',
  ]);
  expect(c.starts[3]).toEqual({
    trigger: { index: 1, name: 'A shopper pays by card alone', by: 'person-shopper', over: 'connection-shopper-gateway', data: ['data-card'] },
    init: 0,
    assumed: { 'data-card.status': 'active' },
    facts: { 'data-card.status': 'active', 'data-payment.status': 'unset', 'data-voucher.status': 'unset' },
    where: { 'data-card': ['app-gateway'] },
  });
  // A journey says its starting case: the one it starts with.
  const model = read(changed((m) => (m['scenario-pay']['init'] = { 'data-card': { status: ['active', 'expired'] } })));
  for (const journey of model.walks?.['scenario-pay']?.journeys ?? []) expect(courseIn(model, 'scenario-pay').starts[journey.case]?.facts).toEqual(journey.start.facts);
  // A scenario with no trigger starts with nothing brought.
  expect(course(changed((m) => delete m['scenario-pay']['trigger'])).starts).toEqual([{ init: 0, assumed: {}, facts: { 'data-card.status': 'unset', 'data-payment.status': 'unset', 'data-voucher.status': 'unset' }, where: {} }]);
});

test('a step whose `when` does not hold is skipped, with each fact it asks: after a declined payment `burn` is passed, and `restore` entered', () => {
  const path = follow(course(goldenModel()), 0, ['ok', 'ok', 'ok', 'declined']);
  expect(path.stops.map((stop) => `${stop.step}${'skipped' in stop ? ' skipped' : ''}`)).toEqual(['0', '1', '2', '3', '4 skipped', '5']);
  expect(path.stops[4]).toEqual({ step: 4, skipped: [{ fact: 'data-payment.status', wants: ['approved'], is: 'declined', holds: false }], absent: [], facts: path.stops[3] && entered(path.stops[3]).taken?.facts, where: path.stops[3] && entered(path.stops[3]).taken?.where });
  // The reader stands at `restore`, to choose.
  expect(entered(path.stops[5]).taken).toBeUndefined();
  expect(path.end).toBeUndefined();
});

test.each(['flow', 'scenario'])('preview and replay skip the gateway %s without fetching or requiring a reply', (kind) => {
  const when = [{ 'data-payment': { status: 'declined' } }, { 'data-card': { status: 'expired' } }];
  for (const returned of [true, false]) {
    const c = course(displayPayment(when, returned, kind === 'scenario'));
    const burn = c.steps.findIndex((step) => step.flow === 'flow-burn');
    const display = returned ? 6 : 5;
    const path = follow(c, 0, Array(returned ? 6 : 5).fill('ok'));
    const previous = entered(path.stops[returned ? 5 : 3]);
    expect(previous.choices.find((choice) => choice.id === 'ok')?.leads).toEqual({ step: burn });
    expect(path.stops[display]).toEqual({
      step: display,
      absent: [],
      facts: previous.taken?.facts,
      where: previous.taken?.where,
      skipped: [
        { fact: 'data-payment.status', wants: ['declined'], is: 'approved', holds: false, way: 0 },
        { fact: 'data-card.status', wants: ['expired'], is: 'active', holds: false, way: 1 },
      ],
    });
    expect(path.stops[display + 1]?.step).toBe(burn);
    expect(path.end?.ending).toBe('paid');
  }
});

test('an entered step says what holds on entry, its outcomes in file order, and where each offered one leads: on to the next step entered, to an ending, into the step again, or past skipped steps', () => {
  const c = course(goldenModel());
  const at = (taken: string[]) => entered(follow(c, 0, taken).stops.at(-1));
  const leads = (taken: string[]) => Object.fromEntries(at(taken).choices.map((choice) => [choice.id, choice.leads]));
  expect(at([])).toMatchObject({ step: 0, absent: [], facts: { 'data-card.status': 'unset' }, where: { 'data-card': ['app-gateway'], 'data-voucher': ['app-gateway'] }, broken: [] });
  expect(at([]).choices.map((choice) => `${choice.id}: ${choice.name}`)).toEqual(['ok: Card is active', 'expired: Card is expired']);
  expect(leads([])).toEqual({ ok: { step: 1 }, expired: { ending: 'stopped', why: 'flow-verify.expired' } });
  // A flow with no outcomes has one, `ok`, captioned by its own name.
  expect(at(['ok']).choices).toEqual([{ id: 'ok', name: 'Pass both to the engine', offered: true, asks: [], leads: { step: 2 } }]);
  expect(leads(['ok', 'ok'])).toEqual({ ok: { step: 3 }, duplicate: { ending: 'stopped', why: 'flow-lock.duplicate' }, timeout: { step: 2, again: true } });
  // A declined payment goes on past `burn`, whose `when` does not hold once it is applied.
  expect(leads(['ok', 'ok', 'ok'])).toEqual({ ok: { step: 4 }, declined: { step: 5 } });
  // A retry enters the step again.
  expect(follow(c, 0, ['ok', 'ok', 'timeout']).stops.at(-1)).toMatchObject({ step: 2, again: true });
  // With no route, a result that is not `ok` ends at `review`; and past the last step, after skipping `restore`.
  expect(entered(follow(course(changed((m) => unroute(st(m, 'flow-lock'), 'duplicate'))), 0, ['ok', 'ok']).stops.at(-1)).choices[1]?.leads).toEqual({ ending: 'review', why: 'flow-lock.duplicate' });
  expect(entered(follow(course(changed((m) => unroute(st(m, 'flow-burn'), 'ok'))), 0, ['ok', 'ok', 'ok', 'ok']).stops.at(-1)).choices[0]?.leads).toEqual({ ending: 'review', why: 'after skipping flow-restore, past the last step' });
});

test('a step a retry entered again offers `exhausted` after its outcomes, as "The tries are used up", and leads where `on` routes it, or to `review`; it changes no fact; a step entered afresh does not offer it', () => {
  const c = course(goldenModel());
  const at = (model: Course, taken: string[]) => entered(follow(model, 0, taken).stops.at(-1));
  expect(at(c, ['ok', 'ok']).choices.map((choice) => choice.id)).toEqual(['ok', 'duplicate', 'timeout']);
  expect(at(c, ['ok', 'ok', 'timeout']).choices.map((choice) => choice.id)).toEqual(['ok', 'duplicate', 'timeout', 'exhausted']);
  expect(at(c, ['ok', 'ok', 'timeout']).choices[3]).toEqual({ id: 'exhausted', name: 'The tries are used up', offered: true, asks: [], leads: { ending: 'stopped', why: 'flow-lock.exhausted' } });
  // Tried again once more, it is offered still: nothing counts the tries.
  expect(at(c, ['ok', 'ok', 'timeout', 'timeout']).choices.map((choice) => choice.id)).toEqual(['ok', 'duplicate', 'timeout', 'exhausted']);
  const path = follow(c, 0, ['ok', 'ok', 'timeout', 'exhausted']);
  const last = entered(path.stops.at(-1));
  expect(last.taken).toEqual({ outcome: 'exhausted', facts: last.facts, where: last.where, broken: [] });
  expect(path.end).toEqual({ ending: 'stopped', why: 'flow-lock.exhausted', require: [], unchanged: [], broken: [] });
  // Before a retry it is no choice of the step.
  expect(follow(c, 0, ['ok', 'ok', 'exhausted'])).toMatchObject({ cannot: { why: 'unknown', index: 2 } });
  // With no `exhausted` in `on` it ends at `review`; routed to `next`, it goes on to `pay`.
  expect(at(course(changed((m) => unroute(st(m, 'flow-lock'), 'exhausted'))), ['ok', 'ok', 'timeout']).choices[3]?.leads).toEqual({ ending: 'review', why: 'flow-lock.exhausted' });
  expect(at(course(changed((m) => ((st(m, 'flow-lock').on as Record<string, string>)['exhausted'] = 'next'))), ['ok', 'ok', 'timeout']).choices[3]?.leads).toEqual({ step: 3 });
});

test('a step a retry entered again where no outcome of its flow can happen is stuck: `exhausted` is not offered either', () => {
  const c = course(
    changed((m) => {
      const outcomes = m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>;
      for (const outcome of Object.values(outcomes)) outcome['when'] = { 'data-voucher': { status: 'unset' } };
      (outcomes['timeout'] as Record<string, unknown>)['set'] = { 'data-voucher': { status: 'released' } };
    }),
  );
  expect(entered(follow(c, 0, ['ok', 'ok', 'timeout']).stops.at(-1)).choices.map((choice) => `${choice.id} ${choice.offered}`)).toEqual(['ok false', 'duplicate false', 'timeout false']);
});

test('an outcome whose `when` does not hold is not offered, with each fact it asks; one with none offered leaves the path stuck', () => {
  const c = course(changed((m) => ((m['flow-verify']['outcomes'] as Record<string, Record<string, unknown>>)['expired'] = { name: 'Card is expired', when: { 'data-card': { status: 'expired' } }, set: { 'data-card': { status: 'expired' } } })));
  expect(entered(follow(c, 0, []).stops[0]).choices[1]).toEqual({ id: 'expired', name: 'Card is expired', offered: false, asks: [{ fact: 'data-card.status', wants: ['expired'], is: 'unset', holds: false }] });
  const stuck = course(changed((m) => (m['flow-verify']['outcomes'] = { expired: { name: 'Card is expired', when: { 'data-card': { status: 'expired' } } } })));
  expect(entered(follow(stuck, 0, []).stops[0]).choices.some((choice) => choice.offered)).toBe(false);
});

test('at an ending: what led there, each fact of its `require` and each Data of its `unchanged`, whether each holds, and the rules of end it breaks', () => {
  const c = course(
    changed((m) => {
      (st(m, 'flow-burn').on as Record<string, string>)['ok'] = 'stopped';
      (m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['stopped'] = { name: 'Stopped.', require: { 'data-voucher': { status: ['unset', 'locked', 'released'] } }, unchanged: 'data-voucher' };
      m['rule-no-burn'] = { kind: 'end', name: 'No journey stops with the voucher burned', must: { 'data-voucher': { status: ['unset', 'locked', 'released'] } } };
    }),
  );
  expect(follow(c, 0, ['ok', 'ok', 'ok', 'ok', 'ok']).end).toEqual({
    ending: 'stopped',
    why: 'flow-burn.ok',
    require: [{ fact: 'data-voucher.status', wants: ['unset', 'locked', 'released'], is: 'burned', holds: false }],
    unchanged: [{ data: 'data-voucher', holds: false }],
    broken: ['rule-no-burn'],
    checks: [{ id: 'rule-no-burn', moment: 'end', verdict: 'broken', asks: [{ fact: 'data-voucher.status', wants: ['unset', 'locked', 'released'], is: 'burned', holds: false }] }],
  });
  const asks = [{ fact: 'data-voucher.status', wants: ['unset', 'locked', 'released'], is: 'unset', holds: true }];
  expect(follow(c, 0, ['expired']).end).toEqual({
    ending: 'stopped', why: 'flow-verify.expired', require: asks, unchanged: [{ data: 'data-voucher', holds: true }], broken: [],
    checks: [{ id: 'rule-no-burn', moment: 'end', verdict: 'holds', asks }],
  });
  expect(follow(course(changed((m) => unroute(st(m, 'flow-lock'), 'duplicate'))), 0, ['ok', 'ok', 'duplicate']).end).toEqual({ ending: 'review', why: 'flow-lock.duplicate', require: [], unchanged: [], broken: [] });
});

test('a path that cannot be says why and goes as far as it can: an outcome its flow has not, one not offered, outcomes past the end, a starting case that is none', () => {
  const c = course(changed((m) => ((m['flow-verify']['outcomes'] as Record<string, Record<string, unknown>>)['expired'] = { name: 'Card is expired', when: { 'data-card': { status: 'expired' } } })));
  expect(follow(c, 0, ['ok', 'nope'])).toMatchObject({ cannot: { why: 'unknown', index: 1 } });
  expect(follow(c, 0, ['ok', 'nope']).stops.length).toBe(2);
  expect(follow(c, 0, ['expired'])).toMatchObject({ cannot: { why: 'not-offered', index: 0 } });
  const ended = follow(course(goldenModel()), 0, ['expired', 'ok']);
  expect(ended).toMatchObject({ end: { ending: 'stopped' }, cannot: { why: 'ended', index: 1 } });
  expect(follow(c, 9, [])).toEqual({ stops: [], cannot: { why: 'no-case' } });
  expect(follow(course(goldenModel(), 'scenario-none'), 0, [])).toMatchObject({ stops: [], cannot: { why: 'no-walk' } });
});

/** The golden model, with a table of cards the engine reads, a read of the voucher, and a delete from the whole database, which takes the voucher out of its table too. */
const shelves = (): Model =>
  changed((m) => {
    m['resource-cards'] = { name: 'Cards', in: 'store-db', kind: 'table' };
    m['connection-engine-cards'] = { from: 'app-engine', to: 'resource-cards', access: 'read', data: 'data-card' };
    m['connection-engine-db'] = { from: 'app-engine', to: 'store-db', access: 'read-write', data: ['data-voucher', 'data-payment'] };
    m['flow-peek'] = { name: 'Look the card up', at: 'app-engine', read: { 'connection-engine-cards': ['data-card'] } };
    m['flow-recheck'] = { name: 'Read the voucher again', at: 'app-engine', read: { 'connection-engine-vouchers': ['data-voucher'] } };
    m['flow-note'] = { name: 'Note the payment', at: 'app-engine', create: { 'connection-engine-db': ['data-payment'] } };
    m['flow-drop'] = { name: 'Drop the voucher', at: 'app-engine', delete: { 'connection-engine-db': ['data-voucher'] }, outcomes: { ok: { name: 'Dropped' }, failed: { name: 'Not dropped' } } };
    m['scenario-pay']['steps'] = ['flow-verify', 'flow-pass', 'flow-peek', { flow: 'flow-lock', on: { duplicate: 'stopped', timeout: 'retry' } }, 'flow-recheck', 'flow-note', { flow: 'flow-drop', on: { ok: 'stopped', failed: 'stopped' } }];
  });

test('the items of the stores: each Data a flow of the scenario creates, reads, updates or deletes there, with its table where there is one, in the order of the first step that touches it', () => {
  expect(itemsOf(course(goldenModel()))).toEqual([{ store: 'store-db', resource: 'resource-vouchers', data: 'data-voucher' }]);
  expect(itemsOf(course(shelves()))).toEqual([
    { store: 'store-db', resource: 'resource-cards', data: 'data-card' },
    { store: 'store-db', resource: 'resource-vouchers', data: 'data-voucher' },
    { store: 'store-db', data: 'data-payment' },
    { store: 'store-db', data: 'data-voucher' },
  ]);
});

test('what a path did to each item: untouched, only read, stored, and taken out, the latest counting with the step that made it so; a read of what the path stored leaves it stored', () => {
  const c = course(shelves());
  const looks = (taken: string[]) => looksOf(c, follow(c, 0, taken)).map((look) => `${look.data}@${look.resource ?? look.store} ${look.look}${look.step !== undefined ? ` ${look.step}` : ''}`);
  expect(looks(['ok', 'ok'])).toEqual(['data-card@resource-cards untouched', 'data-voucher@resource-vouchers untouched', 'data-payment@store-db untouched', 'data-voucher@store-db untouched']);
  expect(looks(['ok', 'ok', 'ok'])).toEqual(['data-card@resource-cards read 2', 'data-voucher@resource-vouchers untouched', 'data-payment@store-db untouched', 'data-voucher@store-db untouched']);
  // A result that is not `ok` stores nothing.
  expect(looks(['ok', 'ok', 'ok', 'timeout'])[1]).toBe('data-voucher@resource-vouchers untouched');
  expect(looks(['ok', 'ok', 'ok', 'ok', 'ok', 'ok'])).toEqual(['data-card@resource-cards read 2', 'data-voucher@resource-vouchers stored 3', 'data-payment@store-db stored 5', 'data-voucher@store-db untouched']);
  expect(looks(['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'failed'])[1]).toBe('data-voucher@resource-vouchers stored 3');
  expect(looks(['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'])).toEqual(['data-card@resource-cards read 2', 'data-voucher@resource-vouchers taken-out 6', 'data-payment@store-db stored 5', 'data-voucher@store-db taken-out 6']);
});

test('the facts of a scenario: each Data whose facts its `init`, a step or an outcome, or an ending names, with the groups named, in order of first appearance', () => {
  expect(factsOf(course(goldenModel()))).toEqual([
    { data: 'data-card', groups: ['status'] },
    { data: 'data-voucher', groups: ['status'] },
    { data: 'data-payment', groups: ['status'] },
  ]);
  const c = course(
    changed((m) => {
      (m['data-card']['states'] as Record<string, unknown>)['kind'] = ['corporate', 'personal'];
      m['scenario-pay']['init'] = { 'data-payment': { status: 'approved' } };
      st(m, 'flow-burn').when = { 'data-payment': { status: 'approved' }, 'data-card': { kind: 'personal' } };
    }),
  );
  expect(factsOf(c)).toEqual([
    { data: 'data-payment', groups: ['status'] },
    { data: 'data-card', groups: ['status', 'kind'] },
    { data: 'data-voucher', groups: ['status'] },
  ]);
});

test('the order of the journeys for a menu: those whose every outcome goes on first, the longest at the top; then the others, the shortest first; ties in the walk’s order', () => {
  const journey = (...taken: (string | undefined)[]): Journey => ({ case: 0, start: { facts: {}, where: {} }, moves: taken.map((outcome, step) => ({ step, ...(outcome !== undefined ? { outcome } : {}), facts: {}, where: {}, broken: [] })), ending: 'review', why: '', broken: [] });
  expect(menuOrder([journey('ok', 'ok', 'expired'), journey('ok', 'ok'), journey('ok', 'ok-corporate', 'ok'), journey('expired'), journey('ok', undefined, 'ok', 'ok'), journey(undefined), journey('ok-corporate', 'declined')])).toEqual([2, 4, 1, 5, 3, 6, 0]);
  expect(menuOrder(read(goldenModel()).walks?.['scenario-pay']?.journeys ?? [])).toEqual([0, 1, 2, 3, 4]);
});

test('regrouping preserves every choice, fact, action, location and ending in replay', () => {
  const a = read(payment(false));
  const b = read(payment(true));
  expect(b.problems.filter((p) => p.severity === 'error')).toEqual([]);
  expect(b.walks).toEqual(a.walks);
  expect(b.rulings).toEqual(a.rulings);
  const journeys = a.walks!['scenario-pay']!.journeys;
  expect(journeys.length).toBeGreaterThan(1);
  for (const journey of journeys) {
    const replay = (model: typeof a) => follow(courseIn(model, 'scenario-pay'), journey.case, outcomes(journey));
    expect(replay(b)).toEqual(replay(a));
  }
});
