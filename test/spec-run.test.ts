// The golden rows of spec/02-run.md, each a test, on the model its "Given" line describes: the
// walk of `scenario-pay`. Where a row takes a step out, its flow stays in the model, and
// flow-unused is raised as well.
import { expect, test } from 'vitest';
import { courseIn, follow } from '../src/model/follow.ts';
import { changed, goldenModel, read, st, steps, unroute, walkVerdict } from './golden.ts';
import type { Model, Step } from './golden.ts';

const outcomes = (m: Model, flow: string) => m[flow]['outcomes'] as Record<string, Record<string, unknown>>;
const trigger = (m: Model) => m['scenario-pay']['trigger'] as Record<string, unknown>;
const ends = (m: Model) => m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>;
const walked = (m: Model) => read(m).walks?.['scenario-pay'];

test('every route given, `exhausted → stopped` among them: PASS, complete', () => {
  expect(walkVerdict(goldenModel())).toEqual(['PASS']);
  expect(walked(goldenModel())).toMatchObject({ review: [], broken: [] });
});

test('its journeys: one to `paid`, a `timeout` before `ok` setting nothing; four to `stopped`, one by `timeout`, then `exhausted`', () => {
  expect(walked(goldenModel())?.endings).toEqual({ paid: 1, stopped: 4 });
  const ways = (walked(goldenModel())?.journeys ?? []).filter((journey) => journey.ending === 'stopped').map((journey) => journey.why);
  expect(ways).toEqual(['flow-verify.expired', 'flow-lock.duplicate', 'flow-lock.exhausted', 'flow-restore.ok']);
});

test('no route for `duplicate`: scenario-incomplete, `lock.duplicate` ends at review', () => {
  const m = changed((m) => delete st(m, 'flow-lock').on?.['duplicate']);
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete']);
  expect(walked(m)?.review).toEqual(['flow-lock.duplicate']);
});

test("no route for burn's `ok`: scenario-incomplete past the last step; ending-unreached and ending-unused of `paid`", () => {
  const m = changed((m) => unroute(st(m, 'flow-burn'), 'ok'));
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete', 'WARN: ending-unreached', 'WARN: ending-unused']);
  expect(walked(m)?.review).toEqual(['after skipping flow-restore, past the last step']);
});

test('no route for `declined`: scenario-incomplete; step-never-entered of `restore`', () => {
  const m = changed((m) => unroute(st(m, 'flow-pay'), 'declined'));
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete', 'WARN: step-never-entered']);
  expect(walked(m)?.review).toEqual(['flow-pay.declined']);
});

test('no route for `exhausted`: scenario-incomplete, the tries at `lock` are used up, and nothing says what follows', () => {
  const m = changed((m) => unroute(st(m, 'flow-lock'), 'exhausted'));
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete']);
  expect(walked(m)?.review).toEqual(['flow-lock.exhausted']);
  expect(read(m).problems.find((problem) => problem.rule === 'scenario-incomplete')).toMatchObject({
    message: 'A journey ends at `review`: the tries at the step `flow-lock` are used up, and nothing says what follows.',
    fix: 'Give the step an `exhausted`: an ending, or `next`.',
  });
});

/** `pass` with a result `lost`, tried again, and its tries routed as given. */
const lost = (exhausted: string) =>
  changed((m) => {
    m['flow-pass']['outcomes'] = { ok: { name: 'Passed' }, lost: { name: 'No answer' } };
    steps(m)[1] = { flow: 'flow-pass', on: { lost: 'retry', exhausted } };
  });

test('`pass` with a result `lost` routed to `retry`, and `exhausted → next`: run-absent, `exhausted` passes nothing; then `exhausted → stopped`: PASS', () => {
  expect(walkVerdict(lost('next'))).toEqual(['ERROR: run-absent']);
  expect(walkVerdict(lost('stopped'))).toEqual(['PASS']);
});

test('each outcome of `lock` only for an unset voucher, and `timeout` sets it released: run-no-outcome, entered again `lock` is stuck and `exhausted` is not offered', () => {
  const m = changed((m) => {
    for (const outcome of Object.values(outcomes(m, 'flow-lock'))) outcome['when'] = { 'data-voucher': { status: 'unset' } };
    (outcomes(m, 'flow-lock')['timeout'] as Record<string, unknown>)['set'] = { 'data-voucher': { status: 'released' } };
  });
  expect(walkVerdict(m)).toEqual(['ERROR: run-no-outcome']);
  expect(walked(m)?.journeys.some((journey) => journey.why === 'flow-lock.exhausted')).toBe(false);
});

test('`pass` removed: run-absent, the card and the voucher never reach the engine', () => {
  expect(walkVerdict(changed((m) => steps(m).splice(1, 1)))).toEqual(['ERROR: run-absent', 'WARN: flow-unused']);
});

/** A last step at the gateway that tests the payment, in an outcome's `when` or in the step's own. */
const tell = (inStep: boolean, accepts: boolean) =>
  changed((m) => {
    if (accepts) (m['connection-gateway-engine']['data'] as string[]).push('data-payment');
    m['flow-tell'] = { name: 'Tell the shopper', at: 'app-gateway', outcomes: { ok: { name: 'The shopper is told', ...(inStep ? {} : { when: { 'data-payment': { status: 'approved' } } }) } } };
    unroute(st(m, 'flow-burn'));
    steps(m).push({ flow: 'flow-tell', ...(inStep ? { when: { 'data-payment': { status: 'approved' } } } : {}), on: { ok: 'paid' } });
  });

test("a last step at the gateway tests the payment in an outcome's `when`: PASS where the connection to the engine accepts it, it comes back; run-absent where it does not", () => {
  expect(walkVerdict(tell(false, true))).toEqual(['PASS']);
  expect(walkVerdict(tell(false, false))).toEqual(['ERROR: run-absent']);
});

test("the same test in the step's `when`: the same", () => {
  expect(walkVerdict(tell(true, true))).toEqual(['PASS']);
  expect(walkVerdict(tell(true, false))).toEqual(['ERROR: run-absent']);
});

test('a first step at the gateway under `when` the payment is approved, before any step used the payment: skipped, and no run-absent later', () => {
  const m = changed((m) => {
    m['flow-greet'] = { name: 'Greet', at: 'app-gateway' };
    steps(m).unshift({ flow: 'flow-greet', when: { 'data-payment': { status: 'approved' } } });
    m['scenario-pay']['trigger'] = { ...trigger(m), over: undefined, by: 'person-shopper' };
    delete (m['scenario-pay']['trigger'] as Record<string, unknown>)['over'];
  });
  expect(walkVerdict(m)).toEqual(['WARN: step-never-entered']);
});

/** A step at the engine that reads the voucher from its table: its test in the step's `when`, or in its outcome's. */
const lookUp = (inStep: boolean) =>
  changed((m) => {
    m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', access: 'write', data: 'data-voucher' };
    m['flow-keep'] = { name: 'Keep the voucher', at: 'app-gateway', create: 'connection-gateway-vouchers', outcomes: { ok: { name: 'Kept', set: { 'data-voucher': { status: 'locked' } } } } };
    m['flow-pass']['data'] = 'data-card';
    m['flow-look'] = { name: 'Look the voucher up', at: 'app-engine', read: 'connection-engine-vouchers', outcomes: { ok: { name: 'Found', ...(inStep ? {} : { when: { 'data-voucher': { status: 'locked' } } }) } } };
    steps(m).splice(1, 0, 'flow-keep');
    steps(m).splice(3, 0, { flow: 'flow-look', ...(inStep ? { when: { 'data-voucher': { status: 'locked' } } } : {}) });
  });

test("a `read` under a step `when` that tests a Data only its store holds: run-absent; the same test in the `when` of the read's outcome: PASS", () => {
  expect(walkVerdict(lookUp(true))).toEqual(['ERROR: run-absent']);
  expect(walkVerdict(lookUp(false))).toEqual(['PASS']);
});

/** The gateway sends the card to the engine on a connection that lists no `data`; the engine sets the payment; a last step at the gateway tests it. */
const back = (change: (m: Model) => void = () => {}) =>
  changed((m) => {
    delete m['connection-gateway-engine']['data'];
    m['flow-pass']['data'] = ['data-card', 'data-voucher'];
    m['flow-tell'] = { name: 'Tell the shopper', at: 'app-gateway', outcomes: { ok: { name: 'Told', when: { 'data-payment': { status: 'approved' } } }, 'ok-not': { name: 'Told no', when: { 'data-payment': { status: 'declined' } } } } };
    unroute(st(m, 'flow-burn'));
    unroute(st(m, 'flow-restore'));
    steps(m).push({ flow: 'flow-tell', on: { ok: 'paid', 'ok-not': 'stopped' } });
    change(m);
  });

test('a send on a connection that lists no `data`, a payment set at the engine, and a last step at the gateway that tests it: PASS, it comes back', () => {
  expect(walkVerdict(back())).toEqual(['PASS']);
});

test('the same, where the send has a `failed` result routed to `next`, or the payment is set at a third app: run-absent', () => {
  const failed = back((m) => {
    m['flow-pass']['outcomes'] = { ok: { name: 'Passed' }, failed: { name: 'Not passed' } };
    steps(m)[1] = { flow: 'flow-pass', on: { failed: 'next' } };
  });
  expect(walkVerdict(failed)).toEqual(["ERROR: run-absent"]);
  const third = back((m) => {
    m['app-bank'] = { name: 'Bank', in: 'system-shop', kind: 'service' };
    m['connection-engine-bank'] = { from: 'app-engine', to: 'app-bank' };
    m['flow-pay'] = { ...m['flow-pay'], at: 'app-bank' };
    delete m['flow-pay']['send'];
  });
  expect(walkVerdict(third)).toEqual(["ERROR: run-absent"]);
});

test('a flow at a component in the gateway and the engine stores the voucher, run in the gateway; a step at the engine then tests the voucher without reading it: run-absent', () => {
  const m = changed((m) => {
    m['component-codec'] = { name: 'Codec', in: ['app-gateway', 'app-engine'] };
    m['connection-codec-vouchers'] = { from: 'component-codec', to: 'resource-vouchers', access: 'read-write', data: 'data-voucher' };
    m['flow-store'] = { name: 'Store the voucher', at: 'component-codec', create: 'connection-codec-vouchers', outcomes: { ok: { name: 'Stored', set: { 'data-voucher': { status: 'locked' } } } } };
    m['flow-check'] = { name: 'Check the voucher', at: 'app-engine', outcomes: { ok: { name: 'Checked', when: { 'data-voucher': { status: 'locked' } } } } };
    m['flow-pass']['data'] = 'data-card';
    steps(m).splice(1, 0, { flow: 'flow-store', in: 'app-gateway' } as Step);
    steps(m).splice(3, 0, 'flow-check');
  });
  expect(walkVerdict(m)).toEqual(["ERROR: run-absent"]);
});

test('`pass` with no `data`, on a connection that lists none: run-absent, nothing named, nothing moves; then with `data` the card and the voucher: PASS', () => {
  expect(walkVerdict(changed((m) => delete m['connection-gateway-engine']['data']))).toEqual(['ERROR: run-absent']);
  expect(
    walkVerdict(
      changed((m) => {
        delete m['connection-gateway-engine']['data'];
        m['flow-pass']['data'] = ['data-card', 'data-voucher'];
      }),
    ),
  ).toEqual(['PASS']);
});

test('`pass` sends only the card, and the trigger names no `data` over a connection that lists both: run-absent; then the trigger names only the card: PASS, the voucher begins at the engine', () => {
  const card = (data: unknown) =>
    changed((m) => {
      m['flow-pass']['data'] = 'data-card';
      if (data === undefined) delete trigger(m)['data'];
      else trigger(m)['data'] = data;
    });
  expect(walkVerdict(card(undefined))).toEqual(['ERROR: run-absent']);
  expect(walkVerdict(card('data-card'))).toEqual(['PASS']);
});

test('a trigger by the engine with `data` and no `over`: PASS, what it brings is at the gateway', () => {
  expect(walkVerdict(changed((m) => (m['scenario-pay']['trigger'] = { name: 'The engine wakes up', by: 'app-engine', data: ['data-card', 'data-voucher'] })))).toEqual(['PASS']);
});

/** A first step where the shopper sends the card and the voucher to the gateway, its `never` routed to `stopped`, under a trigger that is its sentence alone. */
const sent = () =>
  changed((m) => {
    m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: 'connection-shopper-gateway', outcomes: { ok: { name: 'The shopper sends them' }, never: { name: 'The shopper does not come back' } } };
    m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
    steps(m).unshift({ flow: 'flow-send', on: { never: 'stopped' } });
  });

test('a first step where the shopper sends the card and the voucher to the gateway, `never` routed to `stopped`, under a trigger that is its sentence alone: PASS; one more journey to `stopped`; nothing is at the shopper, and after `ok` both are at the gateway', () => {
  const m = sent();
  expect(walkVerdict(m)).toEqual(['PASS']);
  expect(walked(m)?.endings).toEqual({ paid: 1, stopped: 5 });
  const paid = walked(m)?.journeys.find((journey) => journey.ending === 'paid');
  expect(paid?.start.where).toEqual({});
  expect(paid?.moves[0]).toMatchObject({ step: 0, outcome: 'ok', where: { 'data-card': ['app-gateway'], 'data-voucher': ['app-gateway'] } });
  expect(walked(m)?.journeys.find((journey) => journey.why === 'flow-send.never')?.moves).toMatchObject([{ step: 0, outcome: 'never', where: {} }]);
});

test('the same, with `never` routed to `next`: run-absent, on that way the gateway uses a card and a voucher only the shopper had; with `never` routed to `stopped`: PASS', () => {
  const next = changed((m) => {
    m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: 'connection-shopper-gateway', outcomes: { ok: { name: 'The shopper sends them' }, never: { name: 'The shopper does not come back' } } };
    m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
    steps(m).unshift({ flow: 'flow-send', on: { never: 'next' } });
  });
  expect(walkVerdict(next)).toEqual(['ERROR: run-absent']);
  expect(read(next).problems.find((problem) => problem.rule === 'run-absent')?.message).toBe(
    'The step `flow-verify` uses `data-card` at `app-gateway`, and it is only with someone outside, who has not sent it here: not at that part, nor in the store of its verb.',
  );
  expect(walkVerdict(sent())).toEqual(['PASS']);
});

/**
 * `pay` only asks; then the payment service calls the engine back with the payment: `ok` approved,
 * `ok-declined` declined, a lost call back `unheard` that sets it approved, routed as given, and
 * `never` to `stopped`. With `ask`, the engine then asks the service what happened, by the card, over
 * a connection of its own that carries the Data `ask` names; the connection it pays on carries the
 * card alone.
 */
const calledBack = (unheard: string, ask?: string[]) =>
  changed((m) => {
    m['flow-pay']['outcomes'] = { ok: { name: 'Asked' } };
    unroute(st(m, 'flow-pay'));
    m['connection-payment-engine'] = { from: 'system-payment', to: 'app-engine', data: 'data-payment' };
    m['flow-back'] = {
      name: 'Call the engine back',
      at: 'system-payment',
      send: 'connection-payment-engine',
      outcomes: {
        ok: { name: 'Approved, and the engine is told', set: { 'data-payment': { status: 'approved' } } },
        'ok-declined': { name: 'Declined, and the engine is told', set: { 'data-payment': { status: 'declined' } } },
        unheard: { name: 'Approved, but the call back is lost', set: { 'data-payment': { status: 'approved' } } },
        never: { name: 'No call back' },
      },
    };
    steps(m).splice(4, 0, { flow: 'flow-back', on: { unheard, never: 'stopped' } });
    if (ask === undefined) return;
    m['connection-engine-status'] = { name: 'Asks how the payment went', from: 'app-engine', to: 'system-payment', data: ask };
    m['flow-ask'] = { name: 'Ask the service what happened', at: 'app-engine', send: 'connection-engine-status', data: 'data-card' };
    steps(m).splice(5, 0, 'flow-ask');
  });

test('`pay` only asks, and the payment service calls the engine back with the payment, a lost call back `unheard` routed to `next`: run-absent, on that way the payment is at the service, and the engine has no connection that brings it back; with `unheard` routed to `stopped`: PASS', () => {
  expect(walkVerdict(calledBack('next'))).toEqual(['ERROR: run-absent']);
  expect(read(calledBack('next')).problems.filter((problem) => problem.rule === 'run-absent').map((problem) => problem.message)).toEqual([
    'The step `flow-burn` uses `data-payment` at `app-engine`, and it is at `system-payment`: not at that part, nor in the store of its verb.',
  ]);
  expect(walkVerdict(calledBack('stopped'))).toEqual(['PASS']);
  // On the way of `ok` the payment is at the service, where it began, and at the engine; on the lost way, at the service alone.
  const paid = walked(calledBack('stopped'))?.journeys.find((journey) => journey.ending === 'paid');
  expect(paid?.moves.find((move) => move.step === 4)).toMatchObject({ outcome: 'ok', where: { 'data-payment': ['system-payment', 'app-engine'] } });
  const lost = walked(calledBack('stopped'))?.journeys.find((journey) => journey.why === 'flow-back.unheard');
  expect(lost?.moves.at(-1)?.where).toMatchObject({ 'data-payment': ['system-payment'] });
});

test('the same with `unheard` routed to `next`, and a step where the engine asks the service by the card over a connection of its own that carries the payment: PASS, the payment comes back to the next step; with the ask taken out, or over a connection that carries the card alone: run-absent', () => {
  const asked = calledBack('next', ['data-card', 'data-payment']);
  expect(walkVerdict(asked)).toEqual(['PASS']);
  expect(walkVerdict(calledBack('next', ['data-card']))).toEqual(['ERROR: run-absent']);
  // Taken out, the ask and its connection are gone, and the request it pays on carries the card alone.
  expect(walkVerdict(changed((m) => Object.assign(m, calledBack('next', ['data-card', 'data-payment']), { 'scenario-pay': calledBack('next')['scenario-pay'] })))).toEqual(['ERROR: run-absent', 'WARN: flow-unused']);
  // Followed on the lost way: the payment stays at the service through the ask, and comes back to the engine at `burn`.
  const path = follow(courseIn(read(asked), 'scenario-pay'), 0, ['ok', 'ok', 'ok', 'ok', 'unheard', 'ok', 'ok']);
  expect(path.end?.ending).toBe('paid');
  expect(path.stops.find((stop) => stop.step === 5)).toMatchObject({ taken: { outcome: 'ok', where: { 'data-payment': ['system-payment'] } } });
  expect(path.stops.find((stop) => stop.step === 6)).toMatchObject({ where: { 'data-payment': ['system-payment', 'app-engine'] }, taken: { outcome: 'ok' } });
});

/**
 * A hosted checkout, a scenario of its own: the shopper pays on the page of the payment service,
 * which may call the gateway back; the gateway asks the service how the payment went, by the card,
 * and confirms the payment. With `back` false there is no step of the call back; `page` is the Data
 * the shopper's page sends, the payment or the voucher alone, while the shopper's `ok` sets the
 * payment approved.
 */
const hosted = (back = true, page = 'data-payment') =>
  changed((m) => {
    m['connection-shopper-payment'] = { name: 'Pays on the page of', from: 'person-shopper', to: 'system-payment', data: page };
    m['connection-payment-gateway'] = { name: 'Calls back', from: 'system-payment', to: 'app-gateway', data: 'data-payment' };
    m['connection-gateway-status'] = { name: 'Asks how the payment went', from: 'app-gateway', to: 'system-payment', data: ['data-card', 'data-payment'] };
    m['flow-pay-on-page'] = { name: 'Pay on the page of the service', at: 'person-shopper', send: 'connection-shopper-payment', outcomes: { ok: { name: 'The shopper pays', set: { 'data-payment': { status: 'approved' } } }, never: { name: 'The shopper leaves the page' } } };
    m['flow-call-back'] = { name: 'Call the gateway back', at: 'system-payment', send: 'connection-payment-gateway', outcomes: { ok: { name: 'The call back arrives' }, unheard: { name: 'The call back is lost' } } };
    m['flow-ask-status'] = { name: 'Ask the service how the payment went', at: 'app-gateway', send: 'connection-gateway-status', data: 'data-card' };
    m['flow-confirm'] = { name: 'Confirm the payment', at: 'app-gateway', outcomes: { ok: { name: 'Confirmed', when: { 'data-payment': { status: 'approved' } } } } };
    m['scenario-hosted'] = {
      name: 'Pay on the page of the payment service',
      feature: 'feature-pay',
      trigger: { name: 'A shopper pays on the page of the payment service' },
      steps: [{ flow: 'flow-pay-on-page', on: { never: 'left' } }, ...(back ? [{ flow: 'flow-call-back', on: { unheard: 'next' } }] : []), 'flow-ask-status', { flow: 'flow-confirm', on: { ok: 'confirmed' } }],
      ends: { confirmed: { name: 'The payment is confirmed.' }, left: { name: 'The shopper left.' } },
    };
  });

test('a hosted checkout: the shopper pays on the page of the payment service, its call back is lost, and the gateway asks the service: PASS; with no step of the call back at all: PASS, the ask alone brings the payment back', () => {
  expect(walkVerdict(hosted())).toEqual(['PASS']);
  expect(walkVerdict(hosted(false))).toEqual(['WARN: flow-unused']);
  expect(read(hosted(false)).problems.find((problem) => problem.rule === 'flow-unused')?.record).toBe('flow-call-back');
  // What the shopper sent is at the service, and on the lost way it comes back to the gateway when it confirms.
  const path = follow(courseIn(read(hosted()), 'scenario-hosted'), 0, ['ok', 'unheard', 'ok', 'ok']);
  expect(path.end?.ending).toBe('confirmed');
  expect(path.stops[0]).toMatchObject({ taken: { where: { 'data-payment': ['system-payment'] } } });
  expect(path.stops[3]).toMatchObject({ where: { 'data-payment': ['system-payment', 'app-gateway'] } });
});

test('the same, where the page sends the voucher alone and the shopper\'s `ok` sets the payment: PASS, the service takes as its own the payment only the shopper had; with no step of the call back: run-absent, only the shopper has it', () => {
  expect(walkVerdict(hosted(true, 'data-voucher'))).toEqual(['PASS']);
  expect(walkVerdict(hosted(false, 'data-voucher'))).toEqual(['ERROR: run-absent', 'WARN: flow-unused']);
});

test('a fork whose two ways join with the card at the gateway, one by the shopper\'s send and one by a flow of ours: one configuration where they join, and a rule of state there looked at once', () => {
  const m = changed((m) => {
    m['data-route'] = { name: 'Route', states: { way: ['first', 'second', 'joined'] } };
    m['data-flag'] = { name: 'Flag', states: { status: ['up', 'down'] } };
    m['flow-fork'] = { name: 'Choose a way', at: 'app-gateway', outcomes: { 'ok-first': { name: 'First', set: { 'data-route': { way: 'first' } } }, 'ok-second': { name: 'Second', set: { 'data-route': { way: 'second' } } } } };
    m['flow-hand'] = { name: 'Hand the card over', at: 'person-shopper', send: 'connection-shopper-gateway', data: 'data-card', outcomes: { ok: { name: 'Handed', set: { 'data-route': { way: 'joined' } } }, never: { name: 'Not handed' } } };
    m['flow-take'] = { name: 'Take the card', at: 'app-gateway', outcomes: { ok: { name: 'Taken', when: { 'data-card': { status: 'unset' } }, set: { 'data-route': { way: 'joined' } } } } };
    m['flow-raise'] = { name: 'Raise the flag', at: 'app-gateway', outcomes: { ok: { name: 'Raised', when: { 'data-card': { status: 'unset' } }, set: { 'data-flag': { status: 'up' } } } } };
    m['scenario-join'] = {
      name: 'Join two ways',
      feature: 'feature-pay',
      steps: ['flow-fork', { flow: 'flow-hand', when: { 'data-route': { way: 'first' } }, on: { never: 'stopped' } }, { flow: 'flow-take', when: { 'data-route': { way: 'second' } } }, { flow: 'flow-raise', on: { ok: 'raised' } }],
      ends: { raised: { name: 'Raised.' }, stopped: { name: 'Stopped.' } },
    };
    m['rule-joined'] = { kind: 'state', name: 'The flag goes up only once the ways joined', change: { 'data-flag': 'status' }, to: 'up', must: { 'data-route': { way: 'joined' } } };
  });
  expect(walkVerdict(m)).toEqual(['PASS']);
  expect(read(m).rulings?.['rule-joined']).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
});

/** A step of the payment service after `pay`, under `when` the card is active, that sends the payment to a part of ours, its other results routed as given. */

/** A step of the payment service after `pay`, under `when` the card is active, that sends the payment to a part of ours, its other results routed as given. */
const charged = (to: string, on: Record<string, string>, change: (m: Model) => void = () => {}) =>
  changed((m) => {
    m[`connection-payment-${to}`] = { from: 'system-payment', to: `app-${to}`, data: 'data-payment' };
    m['flow-charge'] = {
      name: 'Charge the card and call back',
      at: 'system-payment',
      send: `connection-payment-${to}`,
      outcomes: { ok: { name: 'Charged, and the call back arrives' }, unheard: { name: 'Charged, but the call back is lost' }, never: { name: 'Not charged' } },
    };
    steps(m).splice(4, 0, { flow: 'flow-charge', when: { 'data-card': { status: 'active' } }, on });
    change(m);
  });

test('a step of the payment service after `pay`, under `when` the card is active, that sends the payment to the engine, `unheard` and `never` routed to `next`: PASS, where a thing is, is not asked of someone outside, and nothing is at them', () => {
  const m = charged('engine', { unheard: 'next', never: 'next' });
  expect(walkVerdict(m)).toEqual(['PASS']);
  const places = (walked(m)?.journeys ?? []).flatMap((journey) => journey.moves.flatMap((move) => Object.values(move.where).flat()));
  expect(places).not.toContain('system-payment');
});

test('the same, sending the payment to the gateway, before a step at the gateway under `when` the payment is approved: run-absent, `unheard` and `never` pass nothing; with both routed to `stopped`: PASS, after `ok` the payment is at the gateway', () => {
  const note = (on: Record<string, string>) =>
    charged('gateway', on, (m) => {
      m['flow-note'] = { name: 'Note the payment', at: 'app-gateway' };
      steps(m).splice(5, 0, { flow: 'flow-note', when: { 'data-payment': { status: 'approved' } } });
    });
  expect(walkVerdict(note({ unheard: 'next', never: 'next' }))).toEqual(['ERROR: run-absent']);
  expect(walkVerdict(note({ unheard: 'stopped', never: 'stopped' }))).toEqual(['PASS']);
});

/** `pass` sends only the card, after a step where the gateway keeps the voucher in a store, as a change of the row says. */
const keep = (change: (m: Model) => void = () => {}) =>
  changed((m) => {
    m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', access: 'write', data: 'data-voucher' };
    m['flow-keep'] = { name: 'Keep the voucher', at: 'app-gateway', create: 'connection-gateway-vouchers', outcomes: { ok: { name: 'Kept' }, failed: { name: 'Not kept' } } };
    m['flow-pass']['data'] = 'data-card';
    steps(m).splice(1, 0, { flow: 'flow-keep', on: { failed: 'stopped' } });
    change(m);
  });

test('`pass` sends only the card, after a step where the gateway creates the voucher in the store that `lock` updates: PASS', () => {
  expect(walkVerdict(keep())).toEqual(['PASS']);
});

test('the same, in another table of that database: run-absent; in the database with no table named: PASS', () => {
  expect(
    walkVerdict(
      keep((m) => {
        m['resource-archive'] = { name: 'Archive', in: 'store-db', kind: 'table' };
        m['connection-gateway-vouchers']['to'] = 'resource-archive';
      }),
    ),
  ).toEqual(['ERROR: run-absent']);
  expect(walkVerdict(keep((m) => (m['connection-gateway-vouchers']['to'] = 'store-db')))).toEqual(['PASS']);
});

test('the same without that step, with its failed result going on, with a read in place of the create, or with a delete before `lock`: run-absent', () => {
  expect(walkVerdict(changed((m) => (m['flow-pass']['data'] = 'data-card')))).toEqual(['ERROR: run-absent']);
  expect(walkVerdict(keep((m) => (st(m, 'flow-keep').on = { failed: 'next' })))).toEqual(['ERROR: run-absent']);
  expect(
    walkVerdict(
      keep((m) => {
        m['connection-gateway-vouchers']['access'] = 'read';
        m['flow-keep'] = { name: 'Look the voucher up', at: 'app-gateway', read: 'connection-gateway-vouchers', outcomes: { ok: { name: 'Found' }, failed: { name: 'Not found' } } };
      }),
    ),
  ).toEqual(['ERROR: run-absent']);
  expect(
    walkVerdict(
      keep((m) => {
        m['flow-drop'] = { name: 'Drop the voucher', at: 'app-gateway', delete: 'connection-gateway-vouchers' };
        steps(m).splice(2, 0, 'flow-drop');
      }),
    ),
  ).toEqual(['ERROR: run-absent']);
});

/** One flow at the gateway creates the voucher in its table and the card in another; the engine reads the card from the table given. */
const both = (readFrom: string, change: (m: Model) => void = () => {}) =>
  changed((m) => {
    m['resource-cards'] = { name: 'Cards', in: 'store-db', kind: 'table' };
    m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', access: 'write', data: 'data-voucher' };
    m['connection-gateway-cards'] = { from: 'app-gateway', to: 'resource-cards', access: 'write', data: 'data-card' };
    m['connection-engine-cards'] = { from: 'app-engine', to: readFrom, access: 'read', data: 'data-card' };
    m['flow-keep'] = { name: 'Keep the voucher and the card', at: 'app-gateway', create: ['connection-gateway-vouchers', 'connection-gateway-cards'], outcomes: { ok: { name: 'Both are kept' }, failed: { name: 'Neither is kept' } } };
    m['flow-fetch'] = { name: 'Read the card', at: 'app-engine', read: 'connection-engine-cards' };
    steps(m).splice(1, 1, { flow: 'flow-keep', on: { failed: 'stopped' } }, 'flow-fetch');
    change(m);
  });

test('one flow creates the voucher in its table and the card in another; the engine reads the card from that table: PASS; from the voucher table: run-absent', () => {
  expect(walkVerdict(both('resource-cards'))).toEqual(['WARN: flow-unused']);
  expect(walkVerdict(both('resource-vouchers'))).toEqual(['ERROR: run-absent', 'WARN: flow-unused']);
});

test('the same, with the failed result of that flow going on: run-absent, one result undoes both writes', () => {
  expect(walkVerdict(both('resource-cards', (m) => (st(m, 'flow-keep').on = { failed: 'next' })))).toEqual(['ERROR: run-absent', 'WARN: flow-unused']);
});

/** `pay` under `when` the payment is `unset`, with `declined` tried again. */
const payAgain = (on: Record<string, string>) =>
  changed((m) => {
    st(m, 'flow-pay').when = { 'data-payment': { status: 'unset' } };
    st(m, 'flow-pay').on = on;
  });

test('`pay` under `when` the payment is `unset`, with `declined` routed to `retry`: step-never-entered of `restore`; scenario-incomplete, its tries are used up', () => {
  expect(walkVerdict(payAgain({ declined: 'retry' }))).toEqual(['INFO: scenario-incomplete', 'WARN: step-never-entered']);
  expect(walked(payAgain({ declined: 'retry' }))?.review).toEqual(['flow-pay.exhausted']);
});

test('the same with `exhausted → next`: PASS, the payment stays declined, and `restore` is entered', () => {
  const m = payAgain({ declined: 'retry', exhausted: 'next' });
  expect(walkVerdict(m)).toEqual(['PASS']);
  const restored = walked(m)?.journeys.find((journey) => journey.why === 'flow-restore.ok');
  expect(restored?.moves.map((move) => move.outcome)).toEqual(['ok', 'ok', 'ok', 'declined', 'exhausted', undefined, 'ok']);
  expect(restored?.moves[4]?.facts['data-payment.status']).toBe('declined');
});

test('a second `pay` with `id: pay-again` under a `when` that never holds: step-never-entered; under a `when` on a Data that is not at the engine: run-absent; each naming `pay-again`', () => {
  const never = changed((m) => steps(m).splice(4, 0, { flow: 'flow-pay', id: 'pay-again', when: { 'data-card': { status: 'expired' } }, on: { declined: 'next' } }));
  expect(walkVerdict(never)).toEqual(['WARN: step-never-entered']);
  expect(read(never).problems.find((problem) => problem.rule === 'step-never-entered')?.message).toContain('`pay-again`');
  const absent = changed((m) => {
    m['data-note'] = { name: 'Note', states: { status: ['kept', 'lost'] } };
    m['flow-keep-note'] = { name: 'Keep a note', at: 'app-gateway', outcomes: { ok: { name: 'Kept', set: { 'data-note': { status: 'kept' } } } } };
    steps(m).splice(1, 0, 'flow-keep-note');
    steps(m).splice(5, 0, { flow: 'flow-pay', id: 'pay-again', when: { 'data-note': { status: 'kept' } }, on: { declined: 'next' } });
  });
  expect(walkVerdict(absent)).toEqual(['ERROR: run-absent']);
  expect(read(absent).problems.find((problem) => problem.rule === 'run-absent')?.message).toContain('`pay-again`');
});

/** `lock` with `ok` and `duplicate` possible only for a locked voucher: only the retried result can happen. */
const onlyRetried = (change: (m: Model) => void = () => {}) =>
  changed((m) => {
    for (const outcome of ['ok', 'duplicate']) (outcomes(m, 'flow-lock')[outcome] as Record<string, unknown>)['when'] = { 'data-voucher': { status: 'locked' } };
    change(m);
  });

test('`lock` with `ok` and `duplicate` possible only for a locked voucher, and no route for `exhausted`, or `exhausted → review`: run-no-exit, used-up tries at `review` decide nothing, and the mend routes `exhausted`; step-never-entered and ending-unreached; scenario-incomplete', () => {
  const m = onlyRetried((m) => unroute(st(m, 'flow-lock'), 'exhausted'));
  expect(walkVerdict(m)).toEqual(['ERROR: run-no-exit', 'INFO: scenario-incomplete', 'WARN: ending-unreached', 'WARN: step-never-entered']);
  expect(walkVerdict(onlyRetried((m) => ((st(m, 'flow-lock').on as Record<string, string>)['exhausted'] = 'review')))).toEqual(['ERROR: run-no-exit', 'INFO: scenario-incomplete', 'WARN: ending-unreached', 'WARN: step-never-entered']);
  expect(read(m).problems.filter((problem) => problem.rule === 'run-no-exit')).toContainEqual(
    expect.objectContaining({ message: 'From the step `flow-lock` a journey can reach no ending: what is possible there comes back to it.', fix: "Route the step's `exhausted` to an ending or `next`, or give it a result that is possible there and goes on or ends." }),
  );
});

test('the same with `exhausted → stopped`: step-never-entered and ending-unreached, the tries end at `stopped`', () => {
  expect(walkVerdict(onlyRetried())).toEqual(['WARN: ending-unreached', 'WARN: step-never-entered']);
});

test("burn's `ok` routed to `stopped`, where `stopped` requires the voucher unset, locked or released: run-ending; ending-unreached and ending-unused of `paid`", () => {
  const m = changed((m) => {
    st(m, 'flow-burn').on = { ok: 'stopped' };
    (ends(m)['stopped'] as Record<string, unknown>)['require'] = { 'data-voucher': { status: ['unset', 'locked', 'released'] } };
  });
  expect(walkVerdict(m)).toEqual(['ERROR: run-ending', 'WARN: ending-unreached', 'WARN: ending-unused']);
});

test('`stopped` with `unchanged` the voucher: run-changed, reached after `restore`', () => {
  expect(walkVerdict(changed((m) => ((ends(m)['stopped'] as Record<string, unknown>)['unchanged'] = 'data-voucher')))).toEqual(['ERROR: run-changed']);
});

test('`pay` with every `set` removed: step-never-entered of `burn` and `restore`, ending-unreached; scenario-incomplete', () => {
  const m = changed((m) => {
    for (const outcome of Object.values(outcomes(m, 'flow-pay'))) delete outcome['set'];
  });
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete', 'WARN: ending-unreached', 'WARN: step-never-entered']);
});

test('`burn` under `when` the voucher is `unset`: step-never-entered, ending-unreached; scenario-incomplete', () => {
  expect(walkVerdict(changed((m) => (st(m, 'flow-burn').when = { 'data-voucher': { status: 'unset' } })))).toEqual(['INFO: scenario-incomplete', 'WARN: ending-unreached', 'WARN: step-never-entered']);
});

test('`verify` with its only outcome under `when` the card is expired: run-no-outcome; step-never-entered, ending-unreached', () => {
  const m = changed((m) => {
    m['flow-verify']['outcomes'] = { ok: { name: 'Card is active', when: { 'data-card': { status: 'expired' } } } };
    unroute(st(m, 'flow-verify'));
  });
  expect(walkVerdict(m)).toEqual(['ERROR: run-no-outcome', 'WARN: ending-unreached', 'WARN: step-never-entered']);
});

test('`init` that sets the voucher locked: scenario-assumes', () => {
  expect(walkVerdict(changed((m) => (m['scenario-pay']['init'] = { 'data-voucher': { status: 'locked' } })))).toEqual(['INFO: scenario-assumes']);
});

/** `init` that lists both tags of each of some facts of a new Data. */
const flags = (count: number) =>
  changed((m) => {
    const groups = Object.fromEntries(Array.from({ length: count }, (_, index) => [`flag-${index}`, ['raised', 'lowered']]));
    m['data-flags'] = { name: 'Flags', states: groups };
    m['scenario-pay']['init'] = { 'data-flags': groups };
  });

test('`init` that lists both tags of each of 14 facts of a new Data: run-too-large, and nothing else of the walk; of 3 of them: scenario-assumes', () => {
  expect(walkVerdict(flags(14))).toEqual(['ERROR: run-too-large']);
  const large = read(flags(14));
  expect(large.walks).toEqual({});
  expect(large.problems.find((problem) => problem.rule === 'run-too-large')).toMatchObject({ file: 'scenarios/scenario-pay.yaml', field: 'init', message: 'The scenario has more than 10 000 configurations in its starting cases alone: each combination of the tags `init` lists is one. It is not walked.' });
  expect(walkVerdict(flags(3))).toEqual(['INFO: scenario-assumes']);
  expect(walked(flags(3))?.endings).toEqual({ paid: 8, stopped: 32 });
});

/** One step that ends every journey, started in as many cases as the tags of four facts give, and in `more` cases beside. */
const cases = (tags: readonly number[], more: number, flows: readonly string[] = ['flow-one']): Model => {
  const groups = Object.fromEntries(tags.map((count, index) => [`fact-${index}`, Array.from({ length: count }, (_, tag) => `tag-${tag}`)]));
  const m: Model = {
    'feature-pay': { name: 'Paying' },
    'system-shop': { name: 'Shop' },
    'app-gateway': { name: 'Gateway', in: 'system-shop', kind: 'service' },
    'data-flags': { name: 'Flags', states: groups },
    'scenario-pay': {
      name: 'Pay',
      feature: 'feature-pay',
      init: [{ 'data-flags': groups }, ...Array.from({ length: more }, (_, index) => ({ 'data-flags': { 'fact-0': `tag-${index}` } }))],
      steps: flows.map((flow, index) => (index === flows.length - 1 ? { flow, on: { ok: 'done' } } : flow)),
      ends: { done: { name: 'Done.' } },
    },
  };
  for (const flow of flows) m[flow] = { name: flow, at: 'app-gateway' };
  return m;
};

test('a scenario of 10 000 configurations is walked, and one of 10 001 is not: the starting cases are counted among them', () => {
  expect(walkVerdict(cases([10, 10, 10, 10], 0))).toEqual(['INFO: scenario-assumes']);
  expect(walked(cases([10, 10, 10, 10], 0))?.endings).toEqual({ done: 10000 });
  expect(walkVerdict(cases([10, 10, 10, 10], 1))).toEqual(['ERROR: run-too-large']);
});

test('a scenario whose starting cases are few enough, and whose steps make it too large: run-too-large, told at its steps', () => {
  expect(walked(cases([10, 10, 10, 5], 0, ['flow-one', 'flow-two']))?.endings).toEqual({ done: 5000 });
  const large = read(cases([10, 10, 10, 5], 0, ['flow-one', 'flow-two', 'flow-three']));
  expect(large.walks).toEqual({});
  expect(large.problems.filter((problem) => problem.rule.startsWith('run-')).map((problem) => `${problem.rule} ${problem.field}`)).toEqual(['run-too-large steps']);
});

test('a rule that needs a journey is not judged while a scenario is too large to walk; a rule of shape is judged all the same', () => {
  const m = flags(14);
  m['rule-burn'] = { kind: 'state', name: 'A voucher is burned only while locked', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } };
  m['rule-named'] = { kind: 'shape', name: 'Each app is in the shop', each: { kind: 'apps' }, must: { within: 'system-shop' } };
  expect(read(m).rulings).toMatchObject({ 'rule-burn': { state: 'not-judged' }, 'rule-named': { state: 'holds' } });
});

test('`set` that names `unset`: state-ref; a Data that lists `unset`: data-states; and no scenario is walked while they stand', () => {
  const unsetSet = changed((m) => ((outcomes(m, 'flow-restore')['ok'] as Record<string, unknown>)['set'] = { 'data-voucher': { status: 'unset' } }));
  expect(walkVerdict(unsetSet)).toEqual(['ERROR: state-ref']);
  expect(read(unsetSet).walks).toBeUndefined();
  expect(walkVerdict(changed((m) => ((m['data-payment']['states'] as Record<string, string[]>)['status'] as string[]).push('unset')))).toEqual(['ERROR: data-states']);
});
