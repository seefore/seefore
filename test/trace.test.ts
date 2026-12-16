import { expect, test } from 'vitest';
import { parse, stringify } from 'yaml';
import { EXAMPLE, withFault } from '../scripts/example.ts';
import type { ModelRead } from '../src/model/answer.ts';
import { asItWouldBe } from '../src/model/diff.ts';
import { eventsOf } from '../src/model/evidence.ts';
import { courseIn } from '../src/model/follow.ts';
import { replayFrom } from '../src/model/overview.ts';
import { readModel } from '../src/model/read.ts';
import { placeFrom, placeIndex, standOf } from '../src/model/reading.ts';
import { reviewTrace } from '../src/model/review-evidence.ts';
import { trace } from '../src/model/trace.ts';
import type { Selectors } from '../src/model/trace.ts';
import { walkCourse } from '../src/model/walk.ts';
import { readTexts } from '../src/server/files.ts';
import { traceLines } from '../src/server/trace.ts';
import { changed, enteringModel, goldenModel, longJourneyModel, packingModel, read } from './golden.ts';

const cancel = 'scenario-cancel-a-ride';
const refund = 'scenario-refund';
const fee = 'change-late-cancel-fee';

/** Check the public coordinates with the readers that consume them. */
function verified(base: ModelRead, scenario: string, selectors: Selectors, change?: string) {
  const result = trace(base, scenario, selectors, change);
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  const { show, url, last, steps } = result;
  const model = change ? asItWouldBe(base, change)! : base;
  const checked = reviewTrace(model, show);
  if ('problem' in checked) throw new Error(checked.problem);
  const { course, path, place } = checked;
  expect(last).toBe(checked.last);
  const walk = model.walks![scenario];
  const address = new URL(url, 'http://localhost');
  const params = new URLSearchParams((address.search || address.hash).slice(1));
  const get = (name: string) => params.get(name);
  expect(placeFrom(get, walk.journeys, course.steps, walk.stepPaths).place).toEqual(place);
  const replay = replayFrom(course, walk, get);
  expect(replay.place).toEqual(place);
  expect(replay.path).toEqual(path);
  expect(placeIndex(path, standOf(path, replay.place))).toBe(show.at);
  expect(parse(traceLines(result).at(-1)!).show).toEqual(show);
  expect(steps.map((s) => s.facts)).toEqual(path.stops.map((s) => s.facts));
  expect(steps.flatMap((s) => s.kind === 'flow' && s.taken ? [s.taken.operations] : []))
    .toEqual(eventsOf(course, path).flatMap((e) => e.kind === 'result' ? [e.operations] : []));
  return result;
}

test('copy either side of City Rides into the real review, preserving the rest of the path after the cursor', async () => {
  const files = await readTexts(EXAMPLE);
  const base = readModel(files);
  const before = verified(base, cancel, { ending: 'too-late' });
  expect(before.show).toEqual({ kind: 'trace', model: 'before', scenario: cancel, case: 2, took: ['ok', 'started'], at: 3, ending: 'too-late' });
  expect(before.steps[1]).toMatchObject({ taken: { operations: [{ verb: 'update', applied: false }] } });
  const after = verified(base, cancel, { via: 'flow-charge-fee', ending: 'cancelled-with-fee' }, fee);
  expect(after.last).toBe(14);
  expect(after.show).toEqual({ kind: 'trace', model: 'after', scenario: cancel, case: 1, took: ['ok', 'ok', 'late', ...Array(10).fill('ok')], at: 8, ending: 'cancelled-with-fee' });
  expect(after.steps.find((s) => s.id === 'flow-charge-fee')).toMatchObject({
    at: 8, actor: 'app-billing', facts: { 'data-fee.status': 'due' },
    taken: { facts: { 'data-fee.status': 'charged' }, operations: [{ verb: 'send', data: ['data-card'], target: 'system-payment', applied: true }] },
  });
  for (const { show } of [before, after]) {
    const checked = readModel(files.map((file) => {
      if (file.path !== 'reviews/review-late-cancel-fee.yaml') return file;
      const review = parse(file.text);
      review.points['fee-never-reaches-driver'].show = show;
      return { ...file, text: stringify(review) };
    }));
    expect(checked.problems.filter((p) => p.rule === 'review-show' || p.severity === 'error')).toEqual([]);
  }
});

test('long links keep all choices and the selected cursor out of the HTTP request on either side', () => {
  const model = read({
    ...longJourneyModel(),
    'change-batch': { name: 'Batch', prompt: 'Rename.', update: { 'apps/app-shop': { name: 'New shop' } } },
  });
  expect(model.problems.filter((p) => p.severity === 'error')).toEqual([]);
  for (const change of [undefined, 'change-batch']) {
    const result = verified(model, refund, { via: 'batch-10/pay-4' }, change);
    expect(result.show.took).toHaveLength(400);
    expect(result.show.at).toBe(205);
    expect(result.last).toBe(401);
    const address = new URL(result.url, 'http://localhost');
    expect(address.search).toBe('');
    expect(address.hash.length).toBeGreaterThan(16 * 1024);
    expect(address.pathname).toBe((change ? '/changes/' + change : '') + '/scenarios/' + refund);
  }
});

test('a break at the ending, a retry absent from examples, and an unfinished journey are successful results', async () => {
  const files = await readTexts(EXAMPLE);
  const base = readModel(files);
  const rule = 'rule-no-hold-left';
  expect(trace(base, cancel, { rule })).toMatchObject({ status: 'no-match', reason: 'no-matching-path' });
  const fault = verified(readModel(withFault(files)), cancel, { rule, via: 'flow-release-hold' });
  expect(fault.show).toMatchObject({ case: 1, at: 9, took: [...Array(6).fill('ok'), 'no-answer', 'exhausted'], ending: 'hold-left' });
  expect(fault.broken).toEqual([rule]);
  expect(fault.steps.find((s) => s.kind === 'flow' && s.attempt === 2)).toMatchObject({ taken: { outcome: 'exhausted', operations: [] } });
  const retry = verified(base, cancel, { case: 1, took: [...Array(6).fill('ok'), 'no-answer', 'no-answer', 'ok'] });
  expect(retry.steps.find((s) => s.kind === 'flow' && s.attempt === 3)).toMatchObject({ at: 9, taken: { outcome: 'ok' } });
  const unfinished = readModel(files.map((f) => f.path === `scenarios/${cancel}.yaml` ? { ...f, text: f.text.replace('expired: next', '') } : f));
  const review = verified(unfinished, cancel, { ending: 'review' });
  expect(review).toMatchObject({ status: 'ended', show: { case: 1, at: 8, took: [...Array(6).fill('ok'), 'expired'] }, end: { ending: 'review', why: 'flow-release-hold.expired' } });
});

test('a saved example beyond the ending counts supplies a break, but a debt cannot', () => {
  const rule = 'rule-active';
  const records = changed((m) => {
    m['scenario-pay'].init = { 'data-card': { status: ['active', 'expired'] } };
    m[rule] = { kind: 'state', name: 'Only activate a new card', change: { 'data-card': 'status' }, to: 'active', must: { 'data-card': { status: 'unset' } } };
  });
  const model = read(records);
  expect(model.walks!['scenario-pay'].journeys).toHaveLength(6);
  expect(verified(model, 'scenario-pay', { rule }).show).toMatchObject({ case: 2, took: ['ok', 'ok', 'duplicate'], at: 1, ending: 'stopped' });
  records[rule].debt = 'flow-verify';
  const covered = trace(read(records), 'scenario-pay', { rule });
  expect(covered).toMatchObject({ status: 'no-match', covered: { id: 'flow-verify', example: { case: 2, took: ['ok'] } } });
  if (!('error' in covered)) expect(traceLines(covered).join(' ')).toContain('Covered by debt flow-verify');
});

test('search continues past a matching prefix and keeps evidence after a merge, even into a hidden call', () => {
  const model = read(packingModel());
  const walk = model.walks![refund];
  expect(walk.journeys).toHaveLength(1);
  const original = JSON.stringify(model);
  for (const [via, at] of [['flow-pack', 2], ['scenario-ship', 3], ['scenario-ship/flow-ship', 3], ['flow-ship', 3]] as const) {
    for (const ending of [undefined, 'done']) {
      const match = verified(model, refund, { via, ending });
      expect(match).toMatchObject({ status: 'ended', show: { case: 1, took: ['reserved', 'ok', 'ok', 'ok'], at, ending: 'done' }, last: 5 });
    }
    const selectors = { via, case: 1, took: ['ok', 'ok'] };
    expect(trace(model, refund, selectors)).toEqual({ status: 'no-match', scenario: refund, model: 'before', selectors, reason: 'replay-mismatch' });
  }
  expect(JSON.stringify(model)).toBe(original);
  expect(trace(model, refund, { via: 'flow-release' })).toHaveProperty('error');
  expect(trace(model, 'scenario-ship', {})).toEqual({ error: expect.stringContaining(refund) });
});

test('a result break and an entered step on separate routes cannot satisfy one query', () => {
  const m = packingModel();
  m['rule-ship'] = { kind: 'state', name: 'Reserve before shipping', change: { 'data-order': 'status' }, to: 'shipped', must: { 'data-order': { status: 'reserved' } } };
  m['rule-hold'] = { kind: 'end', name: 'Keep a hold', must: { 'data-hold': { status: 'held' } } };
  const model = read(m);
  expect(verified(model, refund, { rule: 'rule-ship' }).show.at).toBe(1);
  expect(trace(model, refund, { via: 'flow-pack', rule: 'rule-ship' })).toMatchObject({ status: 'no-match' });
  expect(verified(model, refund, { via: 'flow-pack', rule: 'rule-hold' }).show.at).toBe(5);
  const steps = m[refund].steps as Record<string, unknown>[];
  steps[2].id = 'flow-ship';
  expect(trace(read(m), refund, { via: 'flow-ship' })).toEqual({ error: expect.stringContaining('both') });
});

test('a stuck flow ran entry checks, a skipped flow did not, and a final skip can still end at review', async () => {
  const files = await readTexts(EXAMPLE);
  const rule = 'rule-confirm';
  const via = 'flow-ask-cancel';
  const must = { 'data-ride': { status: 'finished' } };
  files.push({ path: `rules/${rule}.yaml`, text: stringify({ name: 'Finished rides only', kind: 'place', data: 'data-ride', at: 'app-api', by: 'send', must }) });
  const dead = readModel(files.map((f) => f.path === `flows/${via}.yaml`
    ? { ...f, text: stringify({ ...parse(f.text), outcomes: { ok: { name: 'Sent', when: must } } }) } : f));
  expect(dead.problems.some((p) => p.rule === 'run-no-outcome')).toBe(true);
  for (const query of [{ via }, { rule }, { via, rule }]) {
    const stuck = verified(dead, cancel, query);
    expect(stuck.status).toBe('stuck');
    expect(stuck.show).toEqual({ kind: 'trace', model: 'before', scenario: cancel, case: 1, at: 1, took: [] });
    expect(trace(dead, cancel, { ...query, ending: 'review' })).toMatchObject({ status: 'no-match' });
  }
  const skipped = readModel(files.map((f) => f.path === `scenarios/${cancel}.yaml`
    ? { ...f, text: stringify({ ...parse(f.text), steps: [{ flow: via, when: must }] }) } : f));
  for (const query of [{ via }, { rule }]) expect(trace(skipped, cancel, query)).toMatchObject({ status: 'no-match' });
  expect(verified(skipped, cancel, { ending: 'review' }).steps).toMatchObject([{ kind: 'skip', at: 1 }]);
});

test('repeated calls resolve by callee or by alias. A break followed by a dead end keeps the outcome that broke it', () => {
  const m = enteringModel();
  const steps = m[refund].steps as Record<string, unknown>[];
  steps[1].id = 'first-release';
  steps.splice(2, 0, { ...steps[1], id: 'second-release' });
  const rule = 'rule-no-release';
  m[rule] = { kind: 'state', name: 'Never release orders', change: { 'data-order': 'status' }, to: 'released', never: true };
  const model = read(m);
  const replay = { case: 1, took: ['ok', 'ok'] };
  expect(verified(model, refund, { ...replay, via: 'scenario-roll-back' }).show.at).toBe(2);
  for (const via of ['second-release', 'second-release/flow-release']) {
    expect(verified(model, refund, { via })).toMatchObject({ status: 'stuck', show: { at: 3, ...replay } });
  }
  expect(verified(model, refund, { rule })).toMatchObject({ status: 'stuck', show: { at: 2, ...replay } });
  expect(trace(model, refund, { rule, ending: 'refund-stuck' })).toHaveProperty('status', 'no-match');
});

test('a retry skipping a guard can set a fact that the first entry could not set', () => {
  const m = goldenModel();
  const released = { 'data-voucher': { status: 'released' } };
  m['connection-gateway-vouchers'] = { from: 'app-gateway', to: 'resource-vouchers', data: 'data-voucher', access: 'read-write' };
  m['flow-create'] = {
    name: 'Store voucher', at: 'app-gateway', create: { 'connection-gateway-vouchers': ['data-voucher'] },
    outcomes: { ok: { name: 'Created', set: released } },
  };
  m['scenario-pay'].steps = ['flow-create', {
    flow: 'flow-lock', when: released, on: { ok: 'paid', timeout: 'retry', exhausted: 'stopped', duplicate: 'stopped' },
  }];
  m['scenario-pay'].ends = { paid: { name: 'Paid' }, stopped: { name: 'Stopped' } };
  const rule = 'rule-lock';
  m[rule] = { name: 'Never lock', kind: 'state', change: { 'data-voucher': 'status' }, to: 'locked', never: true };
  const model = read(m);
  const took = ['ok', 'timeout', 'ok'];
  const exact = verified(model, 'scenario-pay', { rule, case: 1, took });
  expect(exact.steps[1].absent).toEqual(['data-voucher']);
  expect(exact.steps[2].absent).toEqual([]);
  expect(exact.show).toMatchObject({ at: 3, ending: 'paid' });
  expect(verified(model, 'scenario-pay', { rule })).toEqual(exact);
  expect(walkCourse(courseIn(model, 'scenario-pay'), { rule })).toEqual({ start: 0, taken: took });
  expect(model.walks!['scenario-pay'].broken).toContain(rule);
  expect(verified(model, 'scenario-pay', { case: 1, took: ['ok', 'ok'] }).broken).toEqual([]);
});

test('a retry loop with no reachable ending keeps the result prefix and terminates the search', () => {
  const m = enteringModel();
  m['flow-hold'].outcomes = { timeout: { name: 'Timeout', set: { 'data-order': { status: 'shipped' } } } };
  m[refund].steps = [
    { flow: 'flow-hold', on: { timeout: 'retry', exhausted: 'next' } },
    { flow: 'flow-release', on: { ok: 'refunded', failed: 'refund-stuck' } },
  ];
  const rule = 'rule-ship';
  m[rule] = { kind: 'state', name: 'Never ship', change: { 'data-order': 'status' }, to: 'shipped', never: true };
  const model = read(m);
  expect(trace(model, refund, {})).toMatchObject({ status: 'no-match' });
  expect(verified(model, refund, { rule })).toMatchObject({ status: 'waiting', show: { took: ['timeout'], at: 1 }, last: 2 });
  expect(verified(model, refund, { rule, via: 'flow-release' })).toMatchObject({ status: 'stuck', show: { took: ['timeout', 'exhausted'], at: 1 } });
  expect(trace(model, refund, { rule, ending: 'refunded' })).toMatchObject({ status: 'no-match' });
});

test('a rule waiting for another scenario still has evidence here. Only truncation makes the size unavailable', () => {
  const rule = 'rule-hold';
  const model = read({
    ...enteringModel(), 'scenario-bad': '[',
    [rule]: { kind: 'end', name: 'Check hold', must: { 'data-hold': { status: ['held', 'freed'] } } },
  });
  expect(model.rulings![rule]).toMatchObject({ state: 'not-judged', waits: { scenarios: ['scenario-bad'] } });
  expect(trace(model, refund, { rule })).toMatchObject({ status: 'no-match', evaluation: 'incomplete' });
  model.walkSizes![refund] = { configs: 10000, truncated: false };
  expect(verified(model, refund, {}).end?.checks).toContainEqual(expect.objectContaining({ id: rule, verdict: 'holds' }));
  delete model.walks![refund];
  const unavailable = { status: 'unavailable', scenario: refund, model: 'before', selectors: {} };
  expect(trace(model, refund, {})).toEqual({ ...unavailable, reason: 'walk-unavailable' });
  model.walkSizes![refund].truncated = true;
  expect(trace(model, refund, {})).toEqual({ ...unavailable, reason: 'run-too-large' });
});

test('a proposal can add or remove a root independently of another proposal and unrelated errors', () => {
  const m = enteringModel();
  const added = 'scenario-return';
  const model = read({
    ...m, 'flow-bad': '[',
    'change-add': { name: 'Add', prompt: 'Add returns.', add: { [`scenarios/${added}`]: { ...m[refund], name: 'Return' } } },
    'change-drop': { name: 'Remove', prompt: 'Remove refunds.', remove: [`scenarios/${refund}`] },
  });
  expect(verified(model, added, {}, 'change-add').show.scenario).toBe(added);
  expect(verified(model, refund, {}, 'change-add').show.scenario).toBe(refund);
  expect(trace(model, added, {})).toHaveProperty('error');
  for (const id of [refund, added]) expect(trace(model, id, {}, 'change-drop')).toHaveProperty('error');
});

test('ending samples can pass while each failing starting case has an exact replay', () => {
  const model = read({
    'app-shop': { name: 'Shop', kind: 'service', in: 'system-shop' },
    'system-shop': { name: 'Shop' },
    'feature-shop': { name: 'Shop' },
    'data-cart': { name: 'Cart', states: { status: ['tidy', 'messy'], source: ['a', 'b'] } },
    'flow-finish': { name: 'Finish', at: 'app-shop', outcomes: {
      ok: { name: 'Done', set: { 'data-cart': { status: 'tidy' } } },
      failed: { name: 'Failed', set: { 'data-cart': { status: 'messy' } } },
    } },
    'scenario-shop': { name: 'Shop', feature: 'feature-shop', init: { 'data-cart': { source: ['a', 'b'] } },
      steps: [{ flow: 'flow-finish', on: { ok: 'done', failed: 'done' } }], ends: { done: { name: 'Done', require: { 'data-cart': { status: 'tidy' } } } } },
  });
  const failure = model.problems.find(p => p.rule === 'run-ending');
  expect(failure?.message, JSON.stringify(model.problems)).toContain('messy (needs tidy)');
  expect(failure?.examples?.map(e => e.case)).toEqual([1, 2]);
  for (const e of failure!.examples!) {
    expect(e.took).toEqual(['failed']);
    expect(reviewTrace(model, e)).not.toHaveProperty('problem');
    expect(verified(model, e.scenario, { case: e.case, took: e.took }).show).toEqual(e);
  }
  const sample = verified(model, 'scenario-shop', { ending: 'done' });
  expect(sample.show.took).toEqual(['ok']);
  expect(sample.samples?.length).toBeGreaterThan(1);
  for (const e of sample.samples!) expect(reviewTrace(model, e)).not.toHaveProperty('problem');
});

test('a short nested step matches the qualified step unless two calls make it ambiguous', () => {
  const m = enteringModel();
  const child = m['scenario-roll-back'].steps as Record<string, unknown>[];
  child[0].id = 'release';
  const single = read(m);
  expect(verified(single, refund, { via: 'release' })).toEqual(verified(single, refund, { via: 'scenario-roll-back/release' }));
  const steps = m[refund].steps as Record<string, unknown>[];
  steps[1].id = 'first';
  steps.splice(2, 0, { ...steps[1], id: 'second' });
  expect(trace(read(m), refund, { via: 'release' })).toEqual({ error: expect.stringMatching(/first\/release.*second\/release/) });
});

test('static verdicts, a skip and the following result keep their own meaning and positions', () => {
  const m = goldenModel();
  m['rule-only-table'] = { name: 'Only by writing the table', kind: 'state', change: { 'data-voucher': 'status' }, to: 'locked', outside: 'resource-vouchers', never: true };
  const t = verified(read(m), 'scenario-pay', { case: 1, took: ['ok', 'ok', 'ok', 'declined', 'ok'] });
  const lines = traceLines(t);
  expect(lines[0]).toContain('base model');
  expect(lines).toContain('    rule-only-table · static check · holds across the model');
  expect(lines.some(line => line.startsWith('    flow-burn  skip'))).toBe(true);
  expect(lines.filter(line => line.startsWith('5  '))).toEqual(['5  flow-restore  ok  at app-engine']);
  expect(t.steps.slice(-2)).toMatchObject([{ step: 4, at: 5 }, { step: 5, at: 5 }]);
  expect(lines).toContain('    no answer arrived');
  expect(lines.some(line => line.includes('request failed · reply omitted'))).toBe(false);
});

test('an earlier terminal outcome cannot supply the ending or position of a rule example', () => {
  const m = goldenModel();
  m['scenario-pay'].steps = [{ flow: 'flow-verify', on: { ok: 'paid', expired: 'stopped' } }];
  m['scenario-pay'].ends = { paid: { name: 'Paid.' }, stopped: { name: 'Stopped.' } };
  const outcomes = Object.entries(m['flow-verify'].outcomes as Record<string, unknown>);
  for (const order of [outcomes, [...outcomes].reverse()]) {
    m['flow-verify'].outcomes = Object.fromEntries(order);
    for (const covered of [false, true]) {
      m['rule-expired'] = { name: 'Expire only an active card', kind: 'state', change: { 'data-card': 'status' },
        to: 'expired', must: { 'data-card': { status: 'active' } }, ...(covered && { debt: ['flow-verify'] }) };
      const model = read(m);
      const example = covered ? model.rulings?.['rule-expired']?.debtSites?.[0]?.example
        : model.problems.find(p => p.rule === 'rules/rule-expired')?.examples?.[0];
      expect(example).toMatchObject({ case: 1, step: 'flow-verify', at: 1, took: ['expired'] });
      expect(example).not.toHaveProperty('ending');
      const path = verified(model, 'scenario-pay', { case: example!.case, took: example!.took });
      expect(path.show.ending).toBe('stopped');
      expect(path.steps[0]).toMatchObject({ id: example!.step, at: example!.at });
    }
  }
});
