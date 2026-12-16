// The golden rows of spec/02-run.md, each a test, on the model its "Given" line describes: the
// walk of `scenario-pay`. Where a row takes a step out, its flow stays in the model, and
// flow-unused is raised as well.
import { expect, test } from 'vitest';
import { MOST_CONFIGURATIONS, courseOf } from '../src/model/course.ts';
import { courseIn, follow } from '../src/model/follow.ts';
import { problemsToCompare } from '../src/model/read.ts';
import { scenarioView } from '../src/model/view.ts';
import { walk } from '../src/model/walk.ts';
import { CANCEL, DIRTY, changed, displayPayment, returnPayment, enteringModel, goldenModel, notHeld, read, sources, st, steps, unroute, walkVerdict } from './golden.ts';
import type { Model, Step } from './golden.ts';
import { payment } from './groups.ts';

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

test('an outcome offered only on retry counts even when no saved journey takes it', () => {
  const m = goldenModel();
  const lock = outcomes(m, 'flow-lock');
  lock.timeout.set = { 'data-voucher': { status: 'released' } };
  lock['ok-retry'] = { name: 'Locked after retry', when: lock.timeout.set, set: lock.ok.set };
  const result = walk(new Map(Object.entries(m)), 'scenario-pay');
  expect(result.offers.get('flow-lock')).toEqual(new Set(['ok', 'timeout', 'duplicate', 'ok-retry']));
  expect(result.offers.has('flow-pass')).toBe(false); // implicit ok
  expect(result.journeys.flatMap((j) => j.moves.map((move) => move.outcome))).not.toContain('ok-retry');
  expect(toldOf(m, 'outcome-never-offered')).toEqual([]);
  const course = courseIn(read(m), 'scenario-pay');
  const offered = (path: string[]) => {
    const stop = follow(course, 0, path).stops.at(-1);
    return stop && 'choices' in stop && stop.choices.find((choice) => choice.id === 'ok-retry')?.offered;
  };
  expect(offered(['ok', 'ok'])).toBe(false);
  expect(offered(['ok', 'ok', 'timeout'])).toBe(true);
});

test('a shared component offers a result only on its second call, at the engine', () => {
  const m = goldenModel();
  m['component-check'] = { name: 'Card check', in: ['app-gateway', 'app-engine'] };
  m['flow-verify'].at = 'component-check';
  st(m, 'flow-verify').in = 'app-gateway';
  outcomes(m, 'flow-verify')['ok-known'] = { name: 'Already active', when: { 'data-card': { status: 'active' } } };
  const again: Step = { flow: 'flow-verify', id: 'again', in: 'app-engine', on: { expired: 'stopped' } };
  steps(m).splice(2, 0, again);
  expect(walkVerdict(m)).toEqual(['PASS']);
  expect(toldOf(m, 'outcome-never-offered')).toEqual([]);

  again.when = { 'data-card': { status: 'expired' } };
  expect(toldOf(m, 'step-never-entered')).toHaveLength(1);
  expect(toldOf(m, 'outcome-never-offered')).toEqual([expect.stringContaining('offers `ok-known`')]);
  steps(m).splice(1, 1); // without the send the caller is no longer walked whole
  expect(walkVerdict(m)).toContain('ERROR: run-absent');
  expect(toldOf(m, 'outcome-never-offered')).toEqual([]);
});

test('no route for `duplicate`: scenario-incomplete, `lock.duplicate` ends at review', () => {
  const m = changed((m) => delete st(m, 'flow-lock').on?.['duplicate']);
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete']);
  expect(walked(m)?.review).toEqual(['flow-lock.duplicate']);
});

test("no route for burn's `ok`: scenario-incomplete past the last step; ending-unused of `paid`", () => {
  const m = changed((m) => unroute(st(m, 'flow-burn'), 'ok'));
  expect(walkVerdict(m)).toEqual(['INFO: scenario-incomplete', 'WARN: ending-unused']);
  expect(walked(m)?.review).toEqual(['after skipping flow-restore, past the last step']);
  expect(read(m).problems.find(p => p.rule === 'scenario-incomplete')?.fix).toContain('fallback step');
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
    fix: 'Give the step an `exhausted`: an ending, or `next`. `seefore guide a-retry-that-runs-out` shows it.',
  });
});

/** `pass` with a result `lost`, tried again, and its tries routed as given. */
const lost = (exhausted: string) =>
  changed((m) => {
    m['flow-pass']['outcomes'] = { ok: { name: 'Passed' }, lost: { name: 'No answer' } };
    steps(m)[1] = { flow: 'flow-pass', on: { lost: 'retry', exhausted } };
  });

test('`pass` with a result `lost` routed to `retry`, and `exhausted → next`: run-absent, `exhausted` passes nothing; then `exhausted → stopped`: PASS', () => {
  expect(walkVerdict(lost('next'))).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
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
  expect(walkVerdict(changed((m) => steps(m).splice(1, 1)))).toEqual(['ERROR: run-absent', 'ERROR: run-ending', 'WARN: flow-unused']);
});

/** A last step at the gateway that tests the payment, in an outcome's `when` or in the step's own. */
const tellUnder = (when: unknown, inStep: boolean, returned = false) =>
  changed((m) => {
    (m['connection-gateway-engine']['data'] as string[]).push('data-payment');
    if (returned) {
      returnPayment(m);
      steps(m).splice(4, 0, 'flow-return');
    }
    m['flow-tell'] = { name: 'Tell the shopper', at: 'app-gateway', outcomes: { ok: { name: 'The shopper is told', ...(inStep ? {} : { when }) } } };
    unroute(st(m, 'flow-burn'));
    steps(m).push({ flow: 'flow-tell', ...(inStep ? { when } : {}), on: { ok: 'paid' } });
  });

const tell = (inStep: boolean, returned: boolean) => tellUnder({ 'data-payment': { status: 'approved' } }, inStep, returned);

test("a last step at the gateway tests the payment in an outcome's `when`: PASS after the reply, run-absent with permission alone", () => {
  expect(walkVerdict(tell(false, true))).toEqual(['INFO: run-unanswered']);
  expect(walkVerdict(tell(false, false))).toEqual(['ERROR: run-absent']);
});

test("the same test in the step's `when`: the same", () => {
  expect(walkVerdict(tell(true, true))).toEqual(['INFO: run-unanswered']);
  expect(walkVerdict(tell(true, false))).toEqual(['ERROR: run-absent']);
});

test.each(['flow', 'scenario'])('only an entered %s step needs the payment at the gateway, and only a reply brings it back', (kind) => {
  const call = kind === 'scenario';
  for (const returned of [false, true]) {
    const skipped = displayPayment({ 'data-payment': { status: 'declined' } }, returned, call);
    expect(walkVerdict(skipped)).toEqual([...(returned ? ['INFO: run-unanswered'] : []), ...(call ? ['WARN: ending-unreached'] : []), 'WARN: step-never-entered']);
    const paid = walked(skipped)?.journeys.find((journey) => journey.ending === 'paid');
    const display = returned ? 6 : 5;
    const before = paid?.moves[display - 1];
    expect(before?.where['data-payment']).toEqual(returned ? ['app-engine', 'app-gateway'] : ['app-engine']);
    expect(paid?.moves[display]).toEqual({ step: display, facts: before?.facts, where: before?.where, broken: [] });
    expect(paid?.moves).toHaveLength(display + 2);
    expect(paid?.moves[display + 1]).toMatchObject({ outcome: 'ok', facts: { 'data-receipt.status': 'unset', 'data-voucher.status': 'burned' } });

    const entered = displayPayment({ 'data-payment': { status: 'approved' } }, returned, call);
    expect(walkVerdict(entered)).toEqual(returned ? ['INFO: run-unanswered'] : ['ERROR: run-absent']);
    const model = read(entered);
    if (call && !returned) {
      expect(model.problems.filter((problem) => problem.rule === 'run-absent')).toMatchObject([
        { file: 'scenarios/scenario-pay.yaml', field: 'steps', message: expect.stringContaining('`scenario-display`') },
      ]);
    }
    const moves = model.walks?.['scenario-pay']?.journeys.find((journey) => journey.ending === 'paid')?.moves;
    expect(moves?.[display]?.where['data-payment']).toEqual(returned ? ['app-engine', 'app-gateway'] : ['app-engine']);
    expect(moves?.[display]).toMatchObject(call ? { entered: true } : { outcome: 'ok' });
    expect(moves?.at(-1)?.facts['data-receipt.status']).toBe('shown');
  }
});

test('a refused dispatch skips the worker and the caller finishes, but an entered worker still needs the job', () => {
  const accepted = { 'data-job': { dispatch: 'accepted' } };
  const refused = { 'data-job': { dispatch: 'refused' } };
  const done = { 'data-job': { progress: 'done' } };
  const worker: Step = { flow: 'flow-run', when: accepted };
  const m: Model = {
    'system-jobs': { name: 'Jobs' },
    'feature-submit': { name: 'Submit a job' },
    'app-api': { name: 'API', in: 'system-jobs', kind: 'service' },
    'app-worker': { name: 'Worker', in: 'system-jobs', kind: 'worker' },
    'connection-dispatch': { from: 'app-api', to: 'app-worker', data: 'data-job' },
    'data-job': { name: 'Job', states: { dispatch: ['accepted', 'refused'], progress: ['done', 'cancelled'] } },
    'flow-dispatch': { name: 'Dispatch', at: 'app-api', send: { 'connection-dispatch': ['data-job'] }, outcomes: { ok: { name: 'Started', set: accepted }, refused: { name: 'Refused', set: refused } } },
    'flow-run': { name: 'Run', at: 'app-worker', outcomes: { ok: { name: 'Done', set: done } } },
    'flow-finish': { name: 'Finish', at: 'app-api', outcomes: { ok: { name: 'Accepted', when: accepted }, refused: { name: 'Refused', when: refused } } },
    'scenario-submit': {
      name: 'Submit',
      feature: 'feature-submit',
      steps: [{ flow: 'flow-dispatch', on: { refused: 'next' } }, worker, { flow: 'flow-finish', on: { ok: 'finished', refused: 'stopped' } }],
      ends: { finished: { name: 'Finished.', require: done }, stopped: { name: 'Stopped.', require: { 'data-job': { progress: 'unset' } } } },
    },
    'rule-run': { kind: 'state', name: 'Only accepted jobs run', change: { 'data-job': 'progress' }, to: 'done', must: accepted },
    'rule-end': { kind: 'end', name: 'Jobs finish or are refused', must: [done, refused] },
  };
  const model = read(m);
  expect(model.problems).toEqual([]);
  const walk = model.walks?.['scenario-submit'];
  expect(walk?.endings).toEqual({ finished: 1, stopped: 1 });
  const stopped = walk?.journeys.find((journey) => journey.ending === 'stopped');
  expect(stopped?.moves.at(-1)?.where['data-job']).toEqual(['app-api']);
  expect(model.rulings?.['rule-run']).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
  expect(model.rulings?.['rule-end']).toEqual({ state: 'holds', looked: 2, breaks: [], debt: [] });

  delete m['connection-dispatch']['data'];
  expect(walkVerdict(m)).toEqual(['PASS']);
  m['flow-dispatch'].send = { 'connection-dispatch': [] };
  expect(walkVerdict(m)).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  m['flow-dispatch'].send = { 'connection-dispatch': ['data-job'] };
  delete worker.when;
  expect(walkVerdict(m)).toEqual(['ERROR: run-absent']);
  expect(read(m).rulings?.['rule-run']).toMatchObject({ state: 'not-judged', looked: 1 });
});

test('a last step at the gateway under `when` a list, the card active or the payment approved, where the engine does not return the payment: run-absent, whichever map stands first and whichever holds; PASS after the reply', () => {
  const card = { 'data-card': { status: 'active' } };
  const payment = { 'data-payment': { status: 'approved' } };
  for (const inStep of [true, false]) {
    // The card is active there, so the first map holds: the payment the second names is looked at all the same.
    expect(walkVerdict(tellUnder([card, payment], inStep)), String(inStep)).toEqual(['ERROR: run-absent']);
    expect(walkVerdict(tellUnder([card, { 'data-payment': { status: 'declined' } }], inStep)), String(inStep)).toEqual(['ERROR: run-absent']);
    expect(walkVerdict(tellUnder([payment, card], inStep)), String(inStep)).toEqual(['ERROR: run-absent']);
    expect(walkVerdict(tellUnder([card, payment], inStep, true)), String(inStep)).toEqual(['INFO: run-unanswered']);
  }
  // A Data that two maps name is told once.
  const twice = read(tellUnder([payment, { 'data-payment': { status: 'declined' }, 'data-card': { status: 'active' } }], true)).problems.filter((problem) => problem.rule === 'run-absent');
  expect(twice.map((problem) => problem.message)).toHaveLength(1);
});

test('the same list on a first step at the gateway, before any step used the payment: PASS, a Data that is nowhere yet is not asked for', () => {
  const m = changed((m) => {
    m['flow-greet'] = { name: 'Greet', at: 'app-gateway' };
    steps(m).unshift({ flow: 'flow-greet', when: [{ 'data-card': { status: 'unset' } }, { 'data-payment': { status: 'approved' } }] });
  });
  // The card is not set yet, so the first map holds and the step is entered.
  expect(walkVerdict(m)).toEqual(['PASS']);
  expect(read(m).problems.filter((problem) => problem.rule === 'run-absent')).toEqual([]);
});

test('`restore` under `when` a list, the payment declined or the card expired: PASS, the same journeys; the payment approved or the card expired: no map holds where it is reached, so it is skipped', () => {
  const under = (when: unknown) => changed((m) => (st(m, 'flow-restore').when = when));
  const expired = { 'data-card': { status: 'expired' } };
  const either = under([{ 'data-payment': { status: 'declined' } }, expired]);
  expect(walkVerdict(either)).toEqual(['PASS']);
  expect(read(either).walks?.['scenario-pay']?.endings).toEqual(read(goldenModel()).walks?.['scenario-pay']?.endings);
  expect(walkVerdict(under([{ 'data-payment': { status: 'approved' } }, expired]))).toEqual(['INFO: scenario-incomplete', 'WARN: step-never-entered']);
});

test('a result of `lock` under `when` a list, the voucher unset or released: PASS; every result of `lock` under a list of locked or burned: run-no-outcome', () => {
  const lock = (m: Model) => m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>;
  const offered = changed((m) => ((lock(m)['ok'] as Record<string, unknown>)['when'] = [{ 'data-voucher': { status: 'unset' } }, { 'data-voucher': { status: 'released' } }]));
  expect(walkVerdict(offered)).toEqual(['PASS']);
  expect(read(offered).walks?.['scenario-pay']?.endings).toEqual(read(goldenModel()).walks?.['scenario-pay']?.endings);
  const never = changed((m) => {
    for (const result of Object.values(lock(m))) result['when'] = [{ 'data-voucher': { status: 'locked' } }, { 'data-voucher': { status: 'burned' } }];
  });
  expect(walkVerdict(never)).toContain('ERROR: run-no-outcome');
});

test('a step skipped under a list, and a result not offered under one, say each fact the list asks with the map it stands in', () => {
  const when = [{ 'data-payment': { status: 'approved' } }, { 'data-card': { status: 'expired' }, 'data-voucher': { status: 'released' } }];
  const skipped = follow(courseIn(read(changed((m) => (st(m, 'flow-restore').when = when))), 'scenario-pay'), 0, ['ok', 'ok', 'ok', 'declined']);
  expect(skipped.stops.flatMap((stop) => ('skipped' in stop ? [stop.skipped] : [])).at(-1)).toEqual([
    { fact: 'data-payment.status', wants: ['approved'], is: 'declined', holds: false, way: 0 },
    { fact: 'data-card.status', wants: ['expired'], is: 'active', holds: false, way: 1 },
    { fact: 'data-voucher.status', wants: ['released'], is: 'locked', holds: false, way: 1 },
  ]);
  // A list of one map is that map: its facts say no `way`.
  const one = follow(courseIn(read(changed((m) => (st(m, 'flow-restore').when = [{ 'data-payment': { status: 'approved' } }]))), 'scenario-pay'), 0, ['ok', 'ok', 'ok', 'declined']);
  expect(one.stops.flatMap((stop) => ('skipped' in stop ? [stop.skipped] : [])).at(-1)).toEqual([{ fact: 'data-payment.status', wants: ['approved'], is: 'declined', holds: false }]);
  const offered = changed((m) => (((m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>)['duplicate'] as Record<string, unknown>)['when'] = when));
  const at = follow(courseIn(read(offered), 'scenario-pay'), 0, ['ok', 'ok']).stops.at(-1);
  expect(at !== undefined && 'choices' in at ? at.choices.find((choice) => choice.id === 'duplicate') : undefined).toMatchObject({ offered: false, asks: [{ fact: 'data-payment.status', way: 0 }, { fact: 'data-card.status', way: 1 }, { fact: 'data-voucher.status', way: 1 }] });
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
    m['flow-keep'] = { name: 'Keep the voucher', at: 'app-gateway', create: { 'connection-gateway-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Kept', set: { 'data-voucher': { status: 'locked' } } } } };
    m['flow-pass']['send'] = { 'connection-gateway-engine': ['data-card'] };
    m['flow-look'] = { name: 'Look the voucher up', at: 'app-engine', read: { 'connection-engine-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Found', ...(inStep ? {} : { when: { 'data-voucher': { status: 'locked' } } }) } } };
    steps(m).splice(1, 0, 'flow-keep');
    steps(m).splice(3, 0, { flow: 'flow-look', ...(inStep ? { when: { 'data-voucher': { status: 'locked' } } } : {}) });
  });

test("a `read` under a step `when` that tests a Data only its store holds: run-absent; the same test in the `when` of the read's outcome: PASS", () => {
  expect(walkVerdict(lookUp(true))).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(walkVerdict(lookUp(false))).toEqual(['PASS']);
});

/** The gateway sends the card to the engine on a connection that lists no `data`; the engine sets the payment; a last step at the gateway tests it. */
const back = (change: (m: Model) => void = () => {}) =>
  changed((m) => {
    delete m['connection-gateway-engine']['data'];
    m['flow-tell'] = { name: 'Tell the shopper', at: 'app-gateway', outcomes: { ok: { name: 'Told', when: { 'data-payment': { status: 'approved' } } }, 'ok-not': { name: 'Told no', when: { 'data-payment': { status: 'declined' } } } } };
    unroute(st(m, 'flow-burn'));
    unroute(st(m, 'flow-restore'));
    returnPayment(m);
    steps(m).push('flow-return', { flow: 'flow-tell', on: { ok: 'paid', 'ok-not': 'stopped' } });
    change(m);
  });

test('a send on a connection that lists no `data`, a payment returned by the engine, and a last step at the gateway that tests it: PASS', () => {
  expect(walkVerdict(back())).toEqual(['INFO: run-unanswered']);
});

test('the same, where the send has a `failed` result routed to `next`, or the payment is set at a third app: run-absent', () => {
  const failed = back((m) => {
    m['flow-pass']['outcomes'] = { ok: { name: 'Passed', reply: 'later' }, failed: { name: 'Not passed' } };
    steps(m)[1] = { flow: 'flow-pass', on: { failed: 'next' } };
  });
  expect(walkVerdict(failed)).toEqual(['ERROR: run-absent', 'ERROR: run-ending', 'ERROR: run-no-call', 'INFO: run-unanswered']);
  const third = back((m) => {
    m['app-bank'] = { name: 'Bank', in: 'system-shop', kind: 'service' };
    m['connection-engine-bank'] = { from: 'app-engine', to: 'app-bank' };
    m['flow-pay'] = { ...m['flow-pay'], at: 'app-bank' };
    delete m['flow-pay']['send'];
  });
  expect(walkVerdict(third)).toEqual(['ERROR: run-absent', 'INFO: run-unanswered']);
});

test('a flow at a component in the gateway and the engine stores the voucher, run in the gateway; a step at the engine then tests the voucher without reading it: run-absent', () => {
  const m = changed((m) => {
    m['component-codec'] = { name: 'Codec', in: ['app-gateway', 'app-engine'] };
    m['connection-codec-vouchers'] = { from: 'component-codec', to: 'resource-vouchers', access: 'read-write', data: 'data-voucher' };
    m['flow-store'] = { name: 'Store the voucher', at: 'component-codec', create: { 'connection-codec-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Stored', set: { 'data-voucher': { status: 'locked' } } } } };
    m['flow-check'] = { name: 'Check the voucher', at: 'app-engine', outcomes: { ok: { name: 'Checked', when: { 'data-voucher': { status: 'locked' } } } } };
    m['flow-pass']['send'] = { 'connection-gateway-engine': ['data-card'] };
    steps(m).splice(1, 0, { flow: 'flow-store', in: 'app-gateway' } as Step);
    steps(m).splice(3, 0, 'flow-check');
  });
  expect(walkVerdict(m)).toEqual(['ERROR: run-absent']);
});

test('a connection allowing any Data carries only what the send lists', () => {
  const m = goldenModel();
  delete m['connection-gateway-engine']['data'];
  expect(walkVerdict(m)).toEqual(['PASS']);
  m['flow-pass'].send = { 'connection-gateway-engine': [] };
  expect(walkVerdict(m)).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
});

test('the trigger only brings its explicit Data, even over a connection allowing both the card and the voucher', () => {
  const card = (data: unknown) =>
    changed((m) => {
      m['flow-pass']['send'] = { 'connection-gateway-engine': ['data-card'] };
      if (data === undefined) delete trigger(m)['data'];
      else trigger(m)['data'] = data;
    });
  expect(walkVerdict(card(undefined))).toEqual(['PASS']);
  expect(walkVerdict(card(['data-card', 'data-voucher']))).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(walkVerdict(card('data-card'))).toEqual(['PASS']);
});

test('a trigger by the engine with `data` and no `over`: PASS, what it brings is at the gateway', () => {
  expect(walkVerdict(changed((m) => (m['scenario-pay']['trigger'] = { name: 'The engine wakes up', by: 'app-engine', data: ['data-card', 'data-voucher'] })))).toEqual(['PASS']);
});

/** A first step where the shopper sends the card and the voucher to the gateway, its `never` routed to `stopped`, under a trigger that is its sentence alone. */
const sent = () =>
  changed((m) => {
    m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'The shopper sends them' }, never: { name: 'The shopper does not come back' } } };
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
    m['flow-send'] = { name: 'Send the card and the voucher', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card', 'data-voucher'] }, outcomes: { ok: { name: 'The shopper sends them' }, never: { name: 'The shopper does not come back' } } };
    m['scenario-pay']['trigger'] = { name: 'A shopper comes back to pay' };
    steps(m).unshift({ flow: 'flow-send', on: { never: 'next' } });
  });
  expect(walkVerdict(next)).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(read(next).problems.find((problem) => problem.rule === 'run-absent')?.message).toBe(
    'The step `flow-verify` uses `data-card` at `app-gateway`, but it is only with someone outside, who has not sent it here.',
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
      send: { 'connection-payment-engine': ['data-payment'] },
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
    m['flow-ask'] = { name: 'Ask the service what happened', at: 'app-engine', send: { 'connection-engine-status': ['data-card'] }, outcomes: { ok: { name: 'Answered', ...(ask.includes('data-payment') && { reply: ['data-payment'] }) } } };
    steps(m).splice(5, 0, 'flow-ask');
  });

test('`pay` only asks, and the payment service calls the engine back with the payment, a lost call back `unheard` routed to `next`: run-absent, on that way the payment is at the service, and the engine has no connection that brings it back; with `unheard` routed to `stopped`: PASS', () => {
  expect(walkVerdict(calledBack('next'))).toEqual(['ERROR: run-absent']);
  expect(read(calledBack('next')).problems.filter((problem) => problem.rule === 'run-absent').map((problem) => problem.message)).toEqual([
    'The step `flow-burn` uses `data-payment` at `app-engine`, but it is at `system-payment`.',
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
  // Followed on the lost way: the reply brings the payment to the engine before `burn`.
  const path = follow(courseIn(read(asked), 'scenario-pay'), 0, ['ok', 'ok', 'ok', 'ok', 'unheard', 'ok', 'ok']);
  expect(path.end?.ending).toBe('paid');
  expect(path.stops.find((stop) => stop.step === 5)).toMatchObject({ taken: { outcome: 'ok', where: { 'data-payment': ['system-payment', 'app-engine'] } } });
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
    m['flow-pay-on-page'] = { name: 'Pay on the page of the service', at: 'person-shopper', send: { 'connection-shopper-payment': [page] }, outcomes: { ok: { name: 'The shopper pays', set: { 'data-payment': { status: 'approved' } } }, never: { name: 'The shopper leaves the page' } } };
    m['flow-call-back'] = { name: 'Call the gateway back', at: 'system-payment', send: { 'connection-payment-gateway': ['data-payment'] }, outcomes: { ok: { name: 'The call back arrives' }, unheard: { name: 'The call back is lost' } } };
    m['flow-ask-status'] = { name: 'Ask the service how the payment went', at: 'app-gateway', send: { 'connection-gateway-status': ['data-card'] }, outcomes: { ok: { name: 'Answered', reply: ['data-payment'] } } };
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
    m['flow-hand'] = { name: 'Hand the card over', at: 'person-shopper', send: { 'connection-shopper-gateway': ['data-card'] }, outcomes: { ok: { name: 'Handed', set: { 'data-route': { way: 'joined' } } }, never: { name: 'Not handed' } } };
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
      send: { [`connection-payment-${to}`]: ['data-payment'] },
      outcomes: { ok: { name: 'Charged, and the call back arrives' }, unheard: { name: 'Charged, but the call back is lost' }, never: { name: 'Not charged' } },
    };
    steps(m).splice(4, 0, { flow: 'flow-charge', when: { 'data-card': { status: 'active' } }, on });
    change(m);
  });

test('a step of the payment service after `pay`, under `when` the card is active, that sends the payment to the engine, `unheard` and `never` routed to `next`: PASS, the service received the card but never took ownership of the engine’s payment', () => {
  const m = charged('engine', { unheard: 'next', never: 'next' });
  expect(walkVerdict(m)).toEqual(['PASS']);
  const paid = walked(m)?.journeys.find((j) => j.ending === 'paid');
  expect(paid?.moves[3].where['data-card']).toContain('system-payment');
  expect(paid?.moves[4].where['data-payment']).toEqual(['app-engine']);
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
    m['flow-keep'] = { name: 'Keep the voucher', at: 'app-gateway', create: { 'connection-gateway-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Kept' }, failed: { name: 'Not kept' } } };
    m['flow-pass']['send'] = { 'connection-gateway-engine': ['data-card'] };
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
  ).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(walkVerdict(keep((m) => (m['connection-gateway-vouchers']['to'] = 'store-db')))).toEqual(['PASS']);
});

test('the same without that step, with its failed result going on, with a read in place of the create, or with a delete before `lock`: run-absent', () => {
  expect(walkVerdict(changed((m) => (m['flow-pass']['send'] = { 'connection-gateway-engine': ['data-card'] })))).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(walkVerdict(keep((m) => (st(m, 'flow-keep').on = { failed: 'next' })))).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(
    walkVerdict(
      keep((m) => {
        m['connection-gateway-vouchers']['access'] = 'read';
        m['flow-keep'] = { name: 'Look the voucher up', at: 'app-gateway', read: { 'connection-gateway-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Found' }, failed: { name: 'Not found' } } };
      }),
    ),
  ).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
  expect(
    walkVerdict(
      keep((m) => {
        m['flow-drop'] = { name: 'Drop the voucher', at: 'app-gateway', delete: { 'connection-gateway-vouchers': ['data-voucher'] } };
        steps(m).splice(2, 0, 'flow-drop');
      }),
    ),
  ).toEqual(['ERROR: run-absent', 'ERROR: run-ending']);
});

/** One flow at the gateway creates the voucher in its table and the card in another; the engine reads the card from the table given. */
const both = (readFrom: string, change: (m: Model) => void = () => {}) =>
  changed((m) => {
    m['resource-cards'] = { name: 'Cards', in: 'store-db', kind: 'table' };
    m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', access: 'write', data: 'data-voucher' };
    m['connection-gateway-cards'] = { from: 'app-gateway', to: 'resource-cards', access: 'write', data: 'data-card' };
    m['connection-engine-cards'] = { from: 'app-engine', to: readFrom, access: 'read', data: 'data-card' };
    m['flow-keep'] = { name: 'Keep the voucher and the card', at: 'app-gateway', create: { 'connection-gateway-vouchers': ['data-voucher'], 'connection-gateway-cards': ['data-card'] }, outcomes: { ok: { name: 'Both are kept' }, failed: { name: 'Neither is kept' } } };
    m['flow-fetch'] = { name: 'Read the card', at: 'app-engine', read: { 'connection-engine-cards': ['data-card'] } };
    steps(m).splice(1, 1, { flow: 'flow-keep', on: { failed: 'stopped' } }, 'flow-fetch');
    change(m);
  });

test('one flow creates the voucher in its table and the card in another; the engine reads the card from that table: PASS; from the voucher table: run-absent', () => {
  expect(walkVerdict(both('resource-cards'))).toEqual(['WARN: flow-unused']);
  expect(walkVerdict(both('resource-vouchers'))).toEqual(['ERROR: run-absent', 'WARN: flow-unused']);
});

test('the same, with the failed result of that flow going on: run-absent, one result undoes both writes', () => {
  expect(walkVerdict(both('resource-cards', (m) => (st(m, 'flow-keep').on = { failed: 'next' })))).toEqual(['ERROR: run-absent', 'ERROR: run-ending', 'WARN: flow-unused']);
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

test("burn's `ok` routed to `stopped`, where `stopped` requires the voucher unset, locked or released: run-ending; ending-unused of `paid`", () => {
  const m = changed((m) => {
    st(m, 'flow-burn').on = { ok: 'stopped' };
    (ends(m)['stopped'] as Record<string, unknown>)['require'] = { 'data-voucher': { status: ['unset', 'locked', 'released'] } };
  });
  expect(walkVerdict(m)).toEqual(['ERROR: run-ending', 'WARN: ending-unused']);
});

test('`stopped` with `require` a list, the voucher unset or released: PASS, each way there holds one of the two; with one map of the two: run-ending, after `restore`', () => {
  const stopped = (require: unknown) => changed((m) => ((ends(m)['stopped'] as Record<string, unknown>)['require'] = require));
  const unset = { 'data-voucher': { status: 'unset' } };
  const either = stopped([unset, { 'data-voucher': { status: 'released' } }]);
  expect(walkVerdict(either)).toEqual(['PASS']);
  expect(read(either).walks?.['scenario-pay']?.endings).toEqual(read(goldenModel()).walks?.['scenario-pay']?.endings);
  expect(walkVerdict(stopped([unset]))).toEqual(['ERROR: run-ending']);
  expect(toldOf(stopped([unset]), 'run-ending')).toEqual(['scenarios/scenario-pay.yaml ends: A journey reaches the ending `stopped` after `flow-restore.ok`, and its `require` does not hold there. data-voucher.status=released (needs unset).']);
});

test('the two maps of the list name different facts, the card expired or the voucher not locked: PASS; a map holds only whole, so the card active with the voucher released, or the card expired: run-ending, after `lock.duplicate`', () => {
  const stopped = (require: unknown) => changed((m) => ((ends(m)['stopped'] as Record<string, unknown>)['require'] = require));
  const expired = { 'data-card': { status: 'expired' } };
  expect(walkVerdict(stopped([expired, { 'data-voucher': { status: ['unset', 'released'] } }]))).toEqual(['PASS']);
  // After `duplicate` the card is active and the voucher unset: one fact of the first map holds, and not the map.
  const whole = stopped([{ 'data-card': { status: 'active' }, 'data-voucher': { status: 'released' } }, expired]);
  expect(walkVerdict(whole)).toEqual(['ERROR: run-ending']);
  expect(toldOf(whole, 'run-ending').map((told) => /after `([^`]+)`/.exec(told)?.[1]).sort()).toEqual(['flow-lock.duplicate', 'flow-lock.exhausted']);
});

test('the path to `stopped` says each fact the list asks, with the map it stands in', () => {
  const m = changed((m) => ((ends(m)['stopped'] as Record<string, unknown>)['require'] = [{ 'data-voucher': { status: 'unset' } }, { 'data-voucher': { status: 'released' }, 'data-payment': { status: 'declined' } }]));
  expect(follow(courseIn(read(m), 'scenario-pay'), 0, ['expired']).end?.require).toEqual([
    { fact: 'data-voucher.status', wants: ['unset'], is: 'unset', holds: true, way: 0 },
    { fact: 'data-voucher.status', wants: ['released'], is: 'unset', holds: false, way: 1 },
    { fact: 'data-payment.status', wants: ['declined'], is: 'unset', holds: false, way: 1 },
  ]);
  // One state map says no `way`, and neither does a list of one: it is that map, and the page says "Requires", not "Requires any of".
  const burned = [{ fact: 'data-voucher.status', wants: ['burned'], is: 'burned', holds: true }];
  expect(follow(courseIn(read(goldenModel()), 'scenario-pay'), 0, ['ok', 'ok', 'ok', 'ok', 'ok']).end?.require).toEqual(burned);
  const one = changed((m) => ((ends(m)['paid'] as Record<string, unknown>)['require'] = [{ 'data-voucher': { status: 'burned' } }]));
  expect(walkVerdict(one)).toEqual(['PASS']);
  expect(follow(courseIn(read(one), 'scenario-pay'), 0, ['ok', 'ok', 'ok', 'ok', 'ok']).end?.require).toEqual(burned);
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
  expect(toldOf(m, 'outcome-never-offered')).toEqual([]);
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
  expect(large.walkSizes).toEqual({ 'scenario-pay': { configs: 0, truncated: true } });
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
  const atLimit = read(cases([10, 10, 10, 10], 0));
  expect(atLimit.walks?.['scenario-pay'].endings).toEqual({ done: 10000 });
  expect(atLimit.walkSizes).toEqual({ 'scenario-pay': { configs: 10000, truncated: false } });
  expect(walkVerdict(cases([10, 10, 10, 10], 1))).toEqual(['ERROR: run-too-large']);
});

test('a scenario whose starting cases are few enough, and whose steps make it too large: run-too-large, told at its steps', () => {
  expect(walked(cases([10, 10, 10, 5], 0, ['flow-one', 'flow-two']))?.endings).toEqual({ done: 5000 });
  const large = read(cases([10, 10, 10, 5], 0, ['flow-one', 'flow-two', 'flow-three']));
  expect(large.walks).toEqual({});
  expect(large.walkSizes).toEqual({ 'scenario-pay': { configs: 10000, truncated: true } });
  expect(large.problems.filter((problem) => problem.rule.startsWith('run-')).map((problem) => `${problem.rule} ${problem.field}`)).toEqual(['run-too-large steps']);
});

test('a rule that needs a journey is not judged while a scenario is too large to walk; a rule of shape is judged all the same', () => {
  const m = flags(14);
  m['rule-burn'] = { kind: 'state', name: 'A voucher is burned only while locked', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } };
  m['rule-named'] = { kind: 'shape', name: 'Each app is in the shop', each: { kind: 'apps' }, must: { within: 'system-shop' } };
  expect(read(m).rulings).toMatchObject({ 'rule-burn': { state: 'not-judged' }, 'rule-named': { state: 'holds' } });
});

test('`set` that names `unset`: state-ref; a Data that lists `unset`: data-states; and the scenario that needs them is not walked while they stand', () => {
  const unsetSet = changed((m) => ((outcomes(m, 'flow-restore')['ok'] as Record<string, unknown>)['set'] = { 'data-voucher': { status: 'unset' } }));
  expect(walkVerdict(unsetSet)).toEqual(['ERROR: state-ref']);
  expect(read(unsetSet)).toMatchObject({ walks: {}, notWalked: { 'scenario-pay': ['flow-restore'] } });
  expect(walkVerdict(changed((m) => ((m['data-payment']['states'] as Record<string, string[]>)['status'] as string[]).push('unset')))).toEqual(['ERROR: data-states']);
});

// ---- a step that enters a scenario: the rows after "Given" of spec/03-enter.md, on `enteringModel`

/** The entering model, changed as a row says. */
const entering = (change: (m: Model) => void = () => {}): Model => {
  const m = enteringModel();
  change(m);
  return m;
};
/** The steps of a scenario of a model, and the mapping of one of them. */
const stepsOf = (m: Model, scenario: string) => m[scenario]['steps'] as (string | Record<string, unknown>)[];
const calling = (m: Model, scenario = 'scenario-refund') => stepsOf(m, scenario).find((step): step is Record<string, unknown> => typeof step === 'object' && step['scenario'] !== undefined) as Record<string, unknown>;
const releaseOutcomes = (m: Model) => m['flow-release']['outcomes'] as Record<string, Record<string, unknown>>;
/** The problems of a rule, each as `file field: message`. */
const toldOf = (m: Model, rule: string) => read(m).problems.filter((problem) => problem.rule === rule).map((problem) => `${problem.file} ${problem.field ?? ''}: ${problem.message}`);

test('`refund` enters `roll-back`, which is hidden: PASS; its journeys hold the step `roll-back/release`', () => {
  expect(walkVerdict(entering())).toEqual(['PASS']);
  const walk = read(entering()).walks?.['scenario-refund'];
  expect(walk?.endings).toEqual({ refunded: 1, 'refund-stuck': 1 });
  expect(walk?.steps?.map((step) => `${step.id} ${step.home}#${step.at}${step.inside.length > 0 ? ` in ${step.inside.join(',')}` : ''}`)).toEqual([
    'flow-hold scenario-refund#0',
    'scenario-roll-back scenario-refund#1',
    'scenario-roll-back/flow-release scenario-roll-back#0 in 1',
    'flow-pay-back scenario-refund#2',
  ]);
  // A journey enters the scenario, takes its step, and leaves it at an ending, which the calling step routes.
  expect(walk?.journeys.map((journey) => journey.moves.map((move) => `${move.step}${move.entered ? ' in' : ''}${move.outcome !== undefined ? `.${move.outcome}` : ''}${(move.left ?? []).map((left) => ` left ${left.step} at ${left.ending}`).join('')}`))).toEqual([
    ['0.ok', '1 in', '2.ok left 1 at undone', '3.ok'],
    ['0.ok', '1 in', '2.failed left 1 at stuck'],
  ]);
  expect(walk?.journeys.map((journey) => `${journey.ending} <- ${journey.why}`)).toEqual(['refunded <- flow-pay-back.ok', 'refund-stuck <- scenario-roll-back.stuck']);
  // `roll-back` has no walk of its own, and `check` counts only the scenario that is walked by itself.
  expect(Object.keys(read(entering()).walks ?? {})).toEqual(['scenario-refund']);
});

test('an ending of `roll-back` whose `require` is a list is held where the journey leaves there: the hold freed or the order shipped: PASS; the hold held or the order shipped: run-ending', () => {
  const undone = (require: unknown) => entering((m) => ((m['scenario-roll-back']['ends'] as Record<string, Record<string, unknown>>)['undone'] = { name: 'Released.', require }));
  const shipped = { 'data-order': { status: 'shipped' } };
  expect(walkVerdict(undone([{ 'data-hold': { status: 'freed' } }, shipped]))).toEqual(['PASS']);
  expect(walkVerdict(undone([{ 'data-hold': { status: 'held' } }, shipped]))).toEqual(['ERROR: run-ending']);
});

test('the step that enters `roll-back` under `when` a list, the order reserved or the hold freed: PASS, it is entered; the order shipped or the hold freed: no map holds there, and it is never entered', () => {
  const under = (when: unknown) => entering((m) => ((stepsOf(m, 'scenario-refund')[1] as Record<string, unknown>)['when'] = when));
  const freed = { 'data-hold': { status: 'freed' } };
  const entered = under([{ 'data-order': { status: 'reserved' } }, freed]);
  expect(walkVerdict(entered)).toEqual(['PASS']);
  expect(read(entered).walks?.['scenario-refund']?.endings).toEqual(read(entering()).walks?.['scenario-refund']?.endings);
  const skipped = under([{ 'data-order': { status: 'shipped' } }, freed]);
  expect(walkVerdict(skipped)).toEqual(['WARN: ending-unreached', 'WARN: step-never-entered']);
  expect(read(skipped).walks?.['scenario-refund']?.endings).toEqual({ refunded: 1 });
});

test('a second scenario `cancel` enters `roll-back` too: PASS; a fault put into `roll-back` is told once, at its file, with both journeys', () => {
  expect(walkVerdict({ ...entering(), ...CANCEL })).toEqual(['PASS']);
  const faulty = { ...entering((m) => ((m['scenario-roll-back']['ends'] as Record<string, Record<string, unknown>>)['undone'] = { name: 'Released.', require: { 'data-hold': { status: 'held' } } })), ...CANCEL };
  expect(walkVerdict(faulty)).toEqual(['ERROR: run-ending']);
  expect(read(faulty).problems.find(p => p.rule === 'run-ending')?.examples?.map(e => e.scenario).sort()).toEqual(['scenario-cancel', 'scenario-refund']);
  expect(toldOf(faulty, 'run-ending')).toEqual(['scenarios/scenario-roll-back.yaml ends: A journey reaches the ending `undone` after `flow-release.ok`, and its `require` does not hold there. data-hold.status=freed (needs held). It shows in the journeys of `scenario-cancel` and `scenario-refund`.']);
});

test('the order `shipped` at the step, where no result of `release` is possible: run-no-outcome, at `release` of `roll-back`, in the journey of `refund`; run-no-exit before it, as before any step that is always stuck', () => {
  const m = entering((m) => ((m['flow-hold']['outcomes'] as Record<string, Record<string, unknown>>)['ok'] = { name: 'The order is shipped', set: { 'data-order': { status: 'shipped' } } }));
  expect(walkVerdict(m)).toEqual(['ERROR: run-no-exit', 'ERROR: run-no-outcome', 'WARN: ending-unreached', 'WARN: step-never-entered']);
  expect(toldOf(m, 'run-no-exit').map((said) => said.split(':')[0])).toEqual(['scenarios/scenario-refund.yaml steps', 'scenarios/scenario-refund.yaml steps']);
  expect(toldOf(m, 'run-no-outcome')).toEqual(['scenarios/scenario-roll-back.yaml steps: At the step `flow-release` no outcome of `flow-release` can happen: the `when` of each fails. It shows in the journeys of `scenario-refund`.']);
  expect(read(m).problems.find((problem) => problem.rule === 'run-no-outcome')).toMatchObject({ file: 'scenarios/scenario-roll-back.yaml', record: 'scenario-roll-back' });
});

test('run-no-exit at the step that enters `roll-back`, where `release` is always stuck: no way through `roll-back` reaches one of its endings, and the fix names `release`; where each way out of it comes to a step that is stuck, that is said; before a step of a flow, as before', () => {
  const said = (m: Model) => read(m).problems.filter((problem) => problem.rule === 'run-no-exit' && problem.file === 'scenarios/scenario-refund.yaml').map((problem) => `${problem.message} ${problem.fix}`);
  const before = (path: string, flow: string, home: string) => `From the step \`flow-hold\` a journey can reach no ending. It gets stuck at \`${path}\`. Mend the step \`${flow}\` of \`${home}\`, where the journey is stuck: give it a result that is possible there and goes on or ends.`;
  const shipped = entering((m) => ((m['flow-hold']['outcomes'] as Record<string, Record<string, unknown>>)['ok'] = { name: 'The order is shipped', set: { 'data-order': { status: 'shipped' } } }));
  expect(said(shipped)).toEqual([
    before('scenario-roll-back/flow-release', 'flow-release', 'scenario-roll-back'),
    'From the step `scenario-roll-back` a journey can reach no ending: no way through `scenario-roll-back` reaches one of its endings. Mend the step `flow-release` of `scenario-roll-back`, where the journey is stuck: give it a result that is possible there and goes on or ends.',
  ]);
  // Both endings of `roll-back` lead on to `pay-back`, which no result of its flow can leave.
  const past = entering((m) => {
    m['flow-pay-back']['outcomes'] = { ok: { name: 'The money is paid back', when: { 'data-order': { status: 'shipped' } } } };
    calling(m)['on'] = { undone: 'next', stuck: 'next' };
    delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
  });
  expect(said(past)).toEqual([
    before('flow-pay-back', 'flow-pay-back', 'scenario-refund'),
    'From the step `scenario-roll-back` a journey can reach no ending: past `scenario-roll-back`, each way comes to a step where it is stuck. Mend the step `flow-pay-back` of `scenario-refund`, where the journey is stuck: give it a result that is possible there and goes on or ends.',
  ]);
});

test('a rule of state that `release` would break from a start with nothing set: PASS, `roll-back` is not walked by itself', () => {
  const m = entering((m) => {
    for (const outcome of Object.values(releaseOutcomes(m))) delete outcome['when'];
    m['rule-release'] = { kind: 'state', name: 'An order is released only while reserved', change: { 'data-order': 'status' }, to: 'released', must: { 'data-order': { status: 'reserved' } } };
  });
  expect(walkVerdict(m)).toEqual(['PASS']);
  expect(read(m).rulings?.['rule-release']).toEqual({ state: 'holds', looked: 1, breaks: [], debt: [] });
});

test('`stuck` with no route at the calling step: scenario-incomplete, told there; an ending of `roll-back` named `ok` with none: the same, `ok` does not go on by itself', () => {
  const stuck = entering((m) => {
    calling(m)['on'] = { undone: 'next' };
    delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
  });
  expect(walkVerdict(stuck)).toEqual(['INFO: scenario-incomplete']);
  expect(toldOf(stuck, 'scenario-incomplete')).toEqual(['scenarios/scenario-refund.yaml steps: A journey ends at `review`: scenario-roll-back.stuck.']);
  expect(read(stuck).walks?.['scenario-refund']?.review).toEqual(['scenario-roll-back.stuck']);
  const ok = entering((m) => {
    (m['scenario-roll-back']['steps'] as Record<string, unknown>[])[0] = { flow: 'flow-release', on: { ok: 'ok', failed: 'stuck' } };
    m['scenario-roll-back']['ends'] = { ok: { name: 'The order is released.' }, stuck: { name: 'The order stays held.' } };
    calling(m)['on'] = { stuck: 'refund-stuck' };
  });
  expect(toldOf(ok, 'scenario-incomplete')).toEqual(['scenarios/scenario-refund.yaml steps: A journey ends at `review`: scenario-roll-back.ok.']);
  expect(read(ok).walks?.['scenario-refund']?.endings).toEqual({ review: 1, 'refund-stuck': 1 });
});

test('`refund` can only leave at `undone`, and `cancel` only at `stuck`, each with no route for the other: PASS; then an ending of `roll-back` that neither reaches: ending-unreached, once', () => {
  const ship = { 'flow-ship': { name: 'Ship the order', at: 'app-shop', outcomes: { ok: { name: 'The order is shipped', set: { 'data-order': { status: 'shipped' } } } } } };
  const only = (more: (m: Model) => void = () => {}) =>
    entering((m) => {
      releaseOutcomes(m)['failed'] = { name: 'The release fails', when: { 'data-order': { status: 'shipped' } } };
      calling(m)['on'] = { undone: 'next' };
      delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
      Object.assign(m, ship, { 'scenario-cancel': { name: 'Cancel an order', feature: 'feature-refund', steps: ['flow-ship', { scenario: 'scenario-roll-back', on: { stuck: 'cancel-stuck' } }], ends: { 'cancel-stuck': { name: 'The cancel waits.' } } } });
      more(m);
    });
  expect(walkVerdict(only())).toEqual(['PASS']);
  const never = only((m) => {
    releaseOutcomes(m)['lost'] = { name: 'The order is lost', when: { 'data-order': { status: 'released' } } };
    ((m['scenario-roll-back']['steps'] as Record<string, Record<string, string>>[])[0] as Record<string, Record<string, string>>)['on'] = { ok: 'undone', failed: 'stuck', lost: 'gone' };
    (m['scenario-roll-back']['ends'] as Record<string, unknown>)['gone'] = { name: 'The order is gone.' };
  });
  expect(walkVerdict(never)).toEqual(['WARN: ending-unreached']);
  expect(toldOf(never, 'ending-unreached')).toEqual(['scenarios/scenario-roll-back.yaml ends: No journey reaches the ending `gone`.']);
});

test('read by force, `cancel`, which alone leaves `roll-back` at `stuck`, with no name: it is not walked, and nothing is told of the reach of `roll-back`; nor with its name; with `cancel` gone, `stuck` is unreached', () => {
  const ship = { 'flow-ship': { name: 'Ship the order', at: 'app-shop', outcomes: { ok: { name: 'The order is shipped', set: { 'data-order': { status: 'shipped' } } } } } };
  const cancel = { name: 'Cancel an order', feature: 'feature-refund', steps: ['flow-ship', { scenario: 'scenario-roll-back', on: { stuck: 'cancel-stuck' } }], ends: { 'cancel-stuck': { name: 'The cancel waits.' } } };
  const m = (scenario?: Record<string, unknown>) =>
    entering((m) => {
      releaseOutcomes(m)['failed'] = { name: 'The release fails', when: { 'data-order': { status: 'shipped' } } };
      calling(m)['on'] = { undone: 'next' };
      delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
      Object.assign(m, ship, scenario !== undefined ? { 'scenario-cancel': scenario } : {});
    });
  // What today's model says with nothing withheld, as a change is held against it, each once: of the reach of `roll-back`.
  const reach = (m: Model) => [...new Set(problemsToCompare(sources(m)).filter((problem) => problem.file === 'scenarios/scenario-roll-back.yaml' && ['ending-unreached', 'step-never-entered'].includes(problem.rule)).map((problem) => `${problem.rule}: ${problem.message}`))];
  const { name: _, ...nameless } = cancel;
  expect(reach(m(nameless))).toEqual([]);
  // The search for what it enters stops at a circle.
  expect(reach(m({ ...nameless, steps: [...nameless.steps, { scenario: 'scenario-cancel', id: 'again' }] }))).toEqual([]);
  // So where `cancel` has its name, and enters `roll-back` through a hidden scenario with none: its walk cannot be made.
  const middle = { hidden: true, steps: [{ scenario: 'scenario-roll-back', on: { stuck: 'held' } }], ends: { held: { name: 'Held.' } } };
  expect(reach({ ...m({ ...cancel, steps: ['flow-ship', { scenario: 'scenario-middle', on: { held: 'cancel-stuck' } }] }), 'scenario-middle': middle })).toEqual([]);
  expect(reach(m(cancel))).toEqual([]);
  expect(reach(m())).toEqual(['ending-unreached: No journey reaches the ending `stuck`.']);
});

test('`refund` too large to walk, and `cancel` reaches only `stuck`: run-too-large for `refund`, and no ending-unreached for `undone`', () => {
  const groups = Object.fromEntries(Array.from({ length: 14 }, (_, index) => [`fact-${index}`, ['up', 'down']]));
  const m: Model = {
    ...entering((m) => {
      m['data-flags'] = { name: 'Flags', states: groups };
      m['scenario-refund']['init'] = { 'data-flags': groups };
      releaseOutcomes(m)['ok'] = { name: 'The order is released', when: { 'data-order': { status: 'released' } } };
    }),
    'scenario-cancel': { name: 'Cancel an order', feature: 'feature-refund', steps: ['flow-hold', { scenario: 'scenario-roll-back', on: { stuck: 'cancel-stuck' } }], ends: { 'cancel-stuck': { name: 'The cancel waits.' } } },
  };
  expect(walkVerdict(m)).toEqual(['ERROR: run-too-large']);
  expect(toldOf(m, 'run-too-large').map((said) => said.split(' ')[0])).toEqual(['scenarios/scenario-refund.yaml']);
  expect(toldOf(m, 'outcome-never-offered')).toEqual([]);
  const { 'scenario-refund': _, ...cancel } = m;
  expect(toldOf(cancel, 'outcome-never-offered')).toEqual([expect.stringContaining('offers `ok`')]);
});

/** `top` enters `h1`, and each hidden `h<n>` enters the next twice, the last running one flow: the steps laid in double at each level. */
const deep = (levels: number): Model => {
  const done = { done: { name: 'Done.' } };
  const m: Model = {
    'feature-deep': { name: 'Deep' },
    'system-shop': { name: 'Shop' },
    'app-shop': { name: 'Shop', in: 'system-shop', kind: 'service' },
    'flow-one': { name: 'One', at: 'app-shop' },
    'scenario-top': { name: 'Top', feature: 'feature-deep', steps: [{ scenario: 'scenario-h1', on: { done: 'done' } }], ends: done },
    [`scenario-h${levels}`]: { name: `H${levels}`, hidden: true, steps: [{ flow: 'flow-one', on: { ok: 'done' } }], ends: done },
  };
  for (let level = 1; level < levels; level++) {
    const next = `scenario-h${level + 1}`;
    m[`scenario-h${level}`] = { name: `H${level}`, hidden: true, steps: [{ scenario: next, id: 'one', on: { done: 'next' } }, { scenario: next, id: 'two', on: { done: 'done' } }], ends: done };
  }
  return m;
};

test('`top` enters hidden scenarios 22 deep, each entering the next twice: run-too-large for `top`, at its steps, and nothing else of its walk; read at once, and its page made', () => {
  // 12 deep, the steps laid in are fewer than a walk takes: it is walked.
  expect(walkVerdict(deep(12))).toEqual(['PASS']);
  const m = deep(22);
  const begun = performance.now();
  const model = read(m);
  expect(performance.now() - begun).toBeLessThan(1000);
  expect(walkVerdict(m)).toEqual(['ERROR: run-too-large']);
  expect(model.problems.filter((problem) => problem.rule === 'run-too-large')).toMatchObject([
    {
      file: 'scenarios/scenario-top.yaml',
      field: 'steps',
      message: 'With the steps of the scenarios it enters laid in, the scenario has more than 10 000 steps: more than a walk takes. It is not walked.',
      fix: 'Enter fewer scenarios, or split the scenario in two.',
    },
  ]);
  expect(model.walks).toEqual({});
  expect(model.walkSizes).toEqual({ 'scenario-top': { configs: 0, truncated: true } });
  // The page: no more steps are laid than a walk takes, there is no case to follow, and the drawing is made.
  for (const id of ['scenario-top', 'scenario-h1']) {
    const c = courseIn(model, id);
    expect(c).toMatchObject({ tooLong: true, starts: [] });
    expect(c.steps.length).toBe(MOST_CONFIGURATIONS);
    expect(follow(c, 0, [])).toEqual({ stops: [], cannot: { why: 'no-case' } });
    expect(scenarioView(model.records, id).boxes.map((box) => box.id)).toEqual(['system-shop', 'app-shop']);
  }
});

test('`refund` enters `roll-back` twice, under two ids, and `release` has a fault; `roll-back` is not hidden, and its own walk shows the fault too: told once', () => {
  const m = entering((m) => {
    delete m['scenario-roll-back']['hidden'];
    m['scenario-roll-back']['feature'] = 'feature-refund';
    stepsOf(m, 'scenario-refund').splice(2, 0, { scenario: 'scenario-roll-back', id: 'roll-back-again', on: { undone: 'next', stuck: 'refund-stuck' } });
  });
  // Entered again, the order is released: no result of `release` is possible. Walked by itself, nothing is reserved either.
  expect(toldOf(m, 'run-no-outcome')).toEqual(['scenarios/scenario-roll-back.yaml steps: At the step `flow-release` no outcome of `flow-release` can happen: the `when` of each fails. It shows in the journeys of `scenario-refund` and `scenario-roll-back`.']);
  expect(read(m).walks?.['scenario-refund']?.steps?.map((step) => step.id)).toContain('roll-back-again/flow-release');
});

test('a problem a walk found in a scenario that another enters names, beside its message, the scenarios whose journeys show it, its own among them; a problem of a scenario no other enters, or one no walk found, names none', () => {
  const shown = (m: Model) => read(m).problems.flatMap((problem) => (problem.shownIn !== undefined ? [`${problem.rule} ${problem.file}: ${problem.shownIn.join(', ')}`] : []));
  // `dirty` ships the order, and no result of `release` is possible; `refund` reserves it first.
  const dirty = { ...entering(), ...DIRTY };
  expect(shown(dirty)).toEqual(['run-no-outcome scenarios/scenario-roll-back.yaml: scenario-dirty']);
  expect(read(dirty).problems.filter(notHeld).filter((problem) => problem.file === 'scenarios/scenario-dirty.yaml').map((problem) => problem.rule)).toEqual(['run-no-exit', 'run-no-exit', 'ending-unreached']);
  // The sentence of the message stays as it is.
  expect(toldOf(dirty, 'run-no-outcome')).toEqual(['scenarios/scenario-roll-back.yaml steps: At the step `flow-release` no outcome of `flow-release` can happen: the `when` of each fails. It shows in the journeys of `scenario-dirty`.']);
  // `roll-back` not hidden, entered twice by `refund`: its own walk shows the fault too.
  const twice = entering((m) => {
    delete m['scenario-roll-back']['hidden'];
    m['scenario-roll-back']['feature'] = 'feature-refund';
    stepsOf(m, 'scenario-refund').splice(2, 0, { scenario: 'scenario-roll-back', id: 'roll-back-again', on: { undone: 'next', stuck: 'refund-stuck' } });
  });
  expect(shown(twice)).toEqual(['run-no-outcome scenarios/scenario-roll-back.yaml: scenario-refund, scenario-roll-back']);
  // A fault of form, and a step or an ending no journey reaches, are found by no walk.
  expect(shown(entering((m) => (m['scenario-roll-back']['trigger'] = { name: 'A clerk rolls back' })))).toEqual([]);
  expect(shown(entering((m) => (calling(m)['when'] = { 'data-order': { status: 'shipped' } })))).toEqual([]);
  // A model with no step that enters a scenario: its walks find faults, and none names a scenario so.
  const unpaid = changed((m) => ((ends(m)['paid'] as Record<string, unknown>)['require'] = { 'data-voucher': { status: 'released' } }));
  expect(read(unpaid).problems.filter(notHeld).map((problem) => problem.rule)).toEqual(['run-ending']);
  expect(read(unpaid).problems.filter((problem) => 'shownIn' in problem)).toEqual([]);
});

test('an ending of `roll-back` with `unchanged: data-order`, reached after `release` changes the order: run-changed', () => {
  const m = entering((m) => ((m['scenario-roll-back']['ends'] as Record<string, Record<string, unknown>>)['undone'] = { name: 'The order is released.', unchanged: 'data-order' }));
  expect(walkVerdict(m)).toEqual(['ERROR: run-changed']);
  expect(toldOf(m, 'run-changed')).toEqual(['scenarios/scenario-roll-back.yaml ends: A journey reaches the ending `undone` after `flow-release.ok` with `data-order` changed from the start. It shows in the journeys of `scenario-refund`.']);
  // Against the state at the entry, not the start of `refund`: an ending that the order leaves as it was holds.
  const same = entering((m) => ((m['scenario-roll-back']['ends'] as Record<string, Record<string, unknown>>)['stuck'] = { name: 'The order stays held.', unchanged: 'data-order' }));
  expect(walkVerdict(same)).toEqual(['PASS']);
});

/** `release` at the bank, using nothing; and `outer`, which enters `middle`, which begins by entering `roll-back`, under `when` on the calling step of `outer`. */
const nested = (when: Record<string, unknown>) =>
  entering((m) => {
    m['app-bank'] = { name: 'Bank', in: 'system-shop', kind: 'service' };
    m['flow-release'] = { name: 'Release the order', at: 'app-bank', outcomes: { ok: { name: 'Released' }, failed: { name: 'The release fails' } } };
    m['scenario-middle'] = { name: 'Roll back, then tell', hidden: true, steps: [{ scenario: 'scenario-roll-back', on: { undone: 'told', stuck: 'told' } }], ends: { told: { name: 'Told.' } } };
    m['scenario-outer'] = { name: 'Outer', feature: 'feature-refund', steps: ['flow-hold', { scenario: 'scenario-middle', when, on: { told: 'done' } }], ends: { done: { name: 'Done.' } } };
  });

test('`outer` enters `middle`, which begins by entering `roll-back`, under a `when` that names a Data not at the part of `release`: run-absent, at the step of `outer`', () => {
  const m = nested({ 'data-hold': { status: 'held' } });
  expect(walkVerdict(m)).toEqual(['ERROR: run-absent']);
  expect(toldOf(m, 'run-absent')).toEqual(['scenarios/scenario-outer.yaml steps: The step `scenario-middle` uses `data-hold` at `app-bank`, but it is at `app-shop`.']);
});

test('`release` at a person, under a `when` on the calling step that names a Data of ours: PASS, it is not asked where the Data is', () => {
  const m = entering((m) => {
    m['person-clerk'] = { name: 'Clerk' };
    m['connection-clerk-shop'] = { from: 'person-clerk', to: 'app-shop' };
    m['flow-release'] = { ...m['flow-release'], at: 'person-clerk', send: { 'connection-clerk-shop': [] } };
    calling(m)['when'] = { 'data-hold': { status: 'held' } };
  });
  expect(walkVerdict(m)).toEqual(['PASS']);
  // At the bank, a part of ours, it is asked.
  expect(walkVerdict(entering((m) => {
    m['app-bank'] = { name: 'Bank', in: 'system-shop', kind: 'service' };
    m['flow-release'] = { name: 'Release the order', at: 'app-bank', outcomes: { ok: { name: 'Released' }, failed: { name: 'The release fails' } } };
    calling(m)['when'] = { 'data-hold': { status: 'held' } };
  }))).toEqual(['ERROR: run-absent']);
});

// ---- beside the rows: what the walk keeps at an entry, a scenario entered inside one, and a circle read by force

test('what is kept at an entry leaves the key with the scenario: two ways that enter with different states and leave alike come to one configuration', () => {
  // `choose` notes `a` or `b`; `roll-back` notes `a` again, and its ending `undone` keeps the note unchanged.
  const m = entering((m) => {
    m['data-note'] = { name: 'Note', states: { kind: ['a', 'b'] } };
    m['flow-choose'] = { name: 'Choose', at: 'app-shop', outcomes: { ok: { name: 'A', set: { 'data-note': { kind: 'a' } } }, 'ok-b': { name: 'B', set: { 'data-note': { kind: 'b' } } } } };
    m['flow-note'] = { name: 'Note it', at: 'app-shop', outcomes: { ok: { name: 'Noted', set: { 'data-note': { kind: 'a' } } } } };
    m['scenario-roll-back'] = { name: 'Note again', hidden: true, steps: [{ flow: 'flow-note', on: { ok: 'undone' } }], ends: { undone: { name: 'Noted.', unchanged: 'data-note' } } };
    m['scenario-refund']['steps'] = ['flow-choose', { scenario: 'scenario-roll-back', on: { undone: 'next' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
    m['scenario-refund']['ends'] = { refunded: { name: 'The money is paid back.' } };
  });
  const records = new Map(Object.entries(m));
  // The start; `choose` and the step that enters, each twice; `note` twice, once for each note kept; then `pay-back` once: the two ways are one again.
  expect(walk(records, 'scenario-refund').configurations).toBe(6);
  expect(read(m).walks?.['scenario-refund']?.endings).toEqual({ refunded: 1 });
  // The way that entered with `b` changes the note before it leaves: told against the state at the entry.
  expect(toldOf(m, 'run-changed')).toEqual(['scenarios/scenario-roll-back.yaml ends: A journey reaches the ending `undone` after `flow-note.ok` with `data-note` changed from the start. It shows in the journeys of `scenario-refund`.']);
});

test('a scenario entered inside an entered one: its steps are told after both calling steps, and a move leaves both, the innermost first', () => {
  const m = entering((m) => {
    m['scenario-middle'] = { name: 'Roll back, then tell', hidden: true, steps: [{ scenario: 'scenario-roll-back', id: 'inner', on: { undone: 'told', stuck: 'failed' } }], ends: { told: { name: 'Told.' }, failed: { name: 'Failed.' } } };
    m['scenario-refund']['steps'] = ['flow-hold', { scenario: 'scenario-middle', id: 'outer', on: { told: 'next', failed: 'refund-stuck' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  });
  expect(walkVerdict(m)).toEqual(['PASS']);
  const walked = read(m).walks?.['scenario-refund'];
  expect(walked?.steps?.map((step) => `${step.id} [${step.inside.join(',')}]`)).toEqual(['flow-hold []', 'outer []', 'outer/inner [1]', 'outer/inner/flow-release [1,2]', 'flow-pay-back []']);
  expect(walked?.journeys.map((journey) => journey.moves.find((move) => move.left !== undefined)?.left)).toEqual([
    [{ step: 2, ending: 'undone' }, { step: 1, ending: 'told' }],
    [{ step: 2, ending: 'stuck' }, { step: 1, ending: 'failed' }],
  ]);
  expect(walked?.journeys.map((journey) => journey.why)).toEqual(['flow-pay-back.ok', 'outer.failed']);
  // An ending of the inner one with no route at its calling step is told there, in the file of `middle`.
  const open = entering((m) => {
    m['scenario-middle'] = { name: 'Roll back, then tell', hidden: true, steps: [{ scenario: 'scenario-roll-back', id: 'inner', on: { undone: 'told' } }], ends: { told: { name: 'Told.' } } };
    m['scenario-refund']['steps'] = ['flow-hold', { scenario: 'scenario-middle', id: 'outer', on: { told: 'next' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
    delete (m['scenario-refund']['ends'] as Record<string, unknown>)['refund-stuck'];
  });
  expect(toldOf(open, 'scenario-incomplete')).toEqual(['scenarios/scenario-middle.yaml steps: A journey ends at `review`: inner.stuck. It shows in the journeys of `scenario-refund`.']);
  expect(read(open).walks?.['scenario-refund']?.review).toEqual(['outer/inner.stuck']);
});

test('a circle read by force: the course stops at a scenario that is being laid in already, and a change laid over such a model is read all the same', () => {
  const m = entering((m) => {
    m['scenario-roll-back']['steps'] = [{ flow: 'flow-release', on: { ok: 'undone', failed: 'next' } }, { scenario: 'scenario-roll-back', on: { undone: 'undone', stuck: 'stuck' } }];
  });
  expect(walkVerdict(m)).toEqual(['ERROR: step-circle']);
  const c = courseOf(new Map(Object.entries(m)), 'scenario-refund');
  expect(c.missing).toBe('scenario-roll-back/scenario-roll-back');
  expect(c.steps.map((step) => step.id)).toEqual(['flow-hold', 'scenario-roll-back', 'scenario-roll-back/flow-release', 'scenario-roll-back/scenario-roll-back', 'flow-pay-back']);
  // Each open change is laid over the model and walked by force: the circle is not walked, and nothing hangs.
  const laid = read({ ...m, 'change-pay': { name: 'Pay more', prompt: 'Pay more back.', update: { 'flows/flow-pay-back': { name: 'Pay all the money back' } } } });
  expect(laid.laid?.map((each) => Object.keys(each.walks))).toEqual([[]]);
});

test('called on records where `roll-back` has no step, which no reading gives: the step that enters it stops the course, as a step that names no flow, in the middle and at the end', () => {
  const cannot = 'The step `scenario-roll-back` names no flow it can run, nor a scenario it can enter, so the scenario `scenario-refund` cannot be walked.';
  for (const last of [false, true]) {
    const records = new Map(
      Object.entries(
        entering((m) => {
          m['scenario-roll-back']['steps'] = [];
          if (last) m['scenario-refund']['steps'] = ['flow-hold', { scenario: 'scenario-roll-back', on: { undone: 'refunded', stuck: 'refund-stuck' } }];
        }),
      ),
    );
    expect(courseOf(records, 'scenario-refund').missing, String(last)).toBe('scenario-roll-back');
    expect(() => walk(records, 'scenario-refund'), String(last)).toThrow(cannot);
  }
});

test('a calling step whose `when` never holds: step-never-entered, told at the calling step; nothing reaches the steps and endings of the scenario it enters', () => {
  const m = entering((m) => (calling(m)['when'] = { 'data-order': { status: 'shipped' } }));
  expect(read(m).problems.filter((problem) => ['step-never-entered', 'ending-unreached'].includes(problem.rule)).map((problem) => `${problem.rule} ${problem.file} ${problem.message}`)).toEqual([
    'step-never-entered scenarios/scenario-refund.yaml The step `scenario-roll-back` is skipped in every journey that reaches it, or none reaches it.',
    'ending-unreached scenarios/scenario-refund.yaml No journey reaches the ending `refund-stuck`.',
    'step-never-entered scenarios/scenario-roll-back.yaml The step `flow-release` is skipped in every journey that reaches it, or none reaches it.',
    'ending-unreached scenarios/scenario-roll-back.yaml No journey reaches the ending `undone`.',
    'ending-unreached scenarios/scenario-roll-back.yaml No journey reaches the ending `stuck`.',
  ]);
});

test('grouping keeps the number of configurations and the app named at every step', () => {
  const partAndCount = (grouped: boolean) => {
    const m = payment(grouped);
    return { parts: courseIn(read(m), 'scenario-pay').steps.map((step) => step.part), count: walk(new Map(Object.entries(m)), 'scenario-pay').configurations };
  };
  expect(partAndCount(true)).toEqual(partAndCount(false));
  expect(partAndCount(true).parts[0]).toBe('app-gateway');
});

test('a group cannot be a runtime actor, endpoint, hop, host or trigger', () => {
  const rules = (edit: (m: Model) => void) => {
    const m = payment(true);
    edit(m);
    return read(m).problems.filter((p) => p.severity === 'error').map((p) => p.rule);
  };
  for (const key of ['from', 'to', 'via']) expect(rules((m) => { m['connection-engine-payment'][key] = 'group-card'; })).toContain(key === 'via' ? 'connection-via' : 'connection-ends');
  expect(rules((m) => { m['flow-verify'].at = 'group-card'; })).toContain('flow-at');
  expect(rules((m) => { (steps(m)[0] as Step).in = 'group-card'; })).toContain('step-host');
  expect(rules((m) => { (m['scenario-pay'].trigger as Record<string, unknown>).by = 'group-card'; })).toContain('trigger-form');
});

test('even a forced walk stops at a call with only a heading in its target', () => {
  const m = enteringModel();
  m['scenario-roll-back']['steps'] = [{ stage: 'Empty' }];
  const records = new Map(Object.entries(m));
  expect(courseOf(records, 'scenario-refund').missing).toBe('scenario-roll-back');
  expect(() => walk(records, 'scenario-refund')).toThrow('The step `scenario-roll-back` names no flow it can run');
});

test('a forced walk of an empty or heading-only root explains why it cannot start', () => {
  for (const written of [[], [{ stage: 'Empty' }]]) {
    const m = goldenModel();
    m['scenario-pay']['steps'] = written;
    expect(() => walk(new Map(Object.entries(m)), 'scenario-pay')).toThrow('The scenario `scenario-pay` has no executable steps.');
    const errors = read(m).problems.filter((p) => p.severity === 'error');
    expect(errors).toMatchObject([{ rule: written.length ? 'stage-form' : 'scenario-steps', field: 'steps' }]);
  }
});

test('unreadable scenario files cannot establish that a flow is unused', () => {
  const m = goldenModel();
  const broken = read({ ...m, 'scenario-pay': 'name: [' });
  expect(broken.problems.some(p => p.rule === 'flow-unused')).toBe(false);
  delete m['scenario-pay'];
  expect(read(m).problems.some(p => p.rule === 'flow-unused' && p.record === 'flow-pay')).toBe(true);
});
