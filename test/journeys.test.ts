// The journeys a walk gives the page to follow: one for each way to each ending, the shortest, and
// one through each break of a rule that none of those passes; each move with its result, the facts
// after it, where each Data is, and the rules it breaks.
import { expect, test } from 'vitest';
import type { Journey } from '../src/model/answer.ts';
import { changed, goldenModel, read, steps } from './golden.ts';
import type { Model } from './golden.ts';

const journeys = (m: Model): Journey[] => read(m).walks?.['scenario-pay']?.journeys ?? [];
/** A journey in short: its ending, the result that led there, and each move as `step.outcome`, a skip as `step -`, a break as `!rule`. */
const short = (m: Model) => {
  const ids = steps(m).map((step) => (typeof step === 'string' ? step : (step.id ?? step.flow)).replace('flow-', ''));
  return journeys(m).map((journey) => `${journey.ending} <- ${journey.why}: ${journey.moves.map((move) => `${ids[move.step]}${move.outcome !== undefined ? `.${move.outcome}` : ' -'}${move.broken.map((rule) => ` !${rule}`).join('')}`).join(' > ')}${journey.broken.map((rule) => ` | !${rule}`).join('')}`);
};
const BURN = { kind: 'state', name: 'A voucher is burned only while locked', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-voucher': { status: 'locked' } } };

test('the golden model: one journey for each way to each ending, the declared endings first in the order of `ends`, the shorter first', () => {
  expect(short(goldenModel())).toEqual([
    'paid <- flow-burn.ok: verify.ok > pass.ok > lock.ok > pay.ok > burn.ok',
    'stopped <- flow-verify.expired: verify.expired',
    'stopped <- flow-lock.duplicate: verify.ok > pass.ok > lock.duplicate',
    'stopped <- flow-lock.exhausted: verify.ok > pass.ok > lock.timeout > lock.exhausted',
    'stopped <- flow-restore.ok: verify.ok > pass.ok > lock.ok > pay.declined > burn - > restore.ok',
  ]);
});

test('the tries used up are a move of their own, after the retry, marked as a step entered again; it sets nothing, and a `timeout` before `ok` is the journey that locks at once', () => {
  const exhausted = journeys(goldenModel()).find((journey) => journey.why === 'flow-lock.exhausted');
  expect(exhausted?.moves.slice(2).map((move) => `${move.outcome}${move.again ? ' again' : ''}`)).toEqual(['timeout', 'exhausted again']);
  expect(exhausted?.moves[3]?.facts).toEqual(exhausted?.moves[2]?.facts);
  expect(exhausted?.moves[3]?.where).toEqual(exhausted?.moves[2]?.where);
  expect(journeys(goldenModel()).filter((journey) => journey.ending === 'paid')).toHaveLength(1);
});

test('a move says the facts after it and where each Data is: the card active after `verify`, both at the engine after `pass`, the voucher locked and in its table after `lock`', () => {
  const [paid] = journeys(goldenModel());
  expect(paid?.start).toEqual({ facts: { 'data-card.status': 'unset', 'data-payment.status': 'unset', 'data-voucher.status': 'unset' }, where: { 'data-card': ['app-gateway'], 'data-voucher': ['app-gateway'] } });
  expect(paid?.moves[0]?.facts['data-card.status']).toBe('active');
  expect(paid?.moves[1]?.where).toEqual({ 'data-card': ['app-gateway', 'app-engine'], 'data-voucher': ['app-gateway', 'app-engine'] });
  expect(paid?.moves[2]).toMatchObject({ step: 2, outcome: 'ok', facts: { 'data-voucher.status': 'locked' }, where: { 'data-voucher': ['app-gateway', 'app-engine', 'resource-vouchers'] }, broken: [] });
});

test('a rule of state is broken at the move that breaks it: with `lock` removed, at `burn`', () => {
  expect(short(changed((m) => { m['rule-burn'] = BURN; steps(m).splice(2, 1); }))[0]).toBe('paid <- flow-burn.ok: verify.ok > pass.ok > pay.ok > burn.ok !rule-burn');
});

test('a rule of end is broken at the ending: with `declined` routed to `stopped`, the journey that stops after `pay`', () => {
  const m = changed((m) => {
    m['rule-no-lock'] = { kind: 'end', name: 'No journey ends with the voucher locked', must: { 'data-voucher': { status: ['unset', 'burned', 'released'] } } };
    (steps(m)[3] as { on: Record<string, string> }).on['declined'] = 'stopped';
  });
  expect(short(m)).toContain('stopped <- flow-pay.declined: verify.ok > pass.ok > lock.ok > pay.declined | !rule-no-lock');
});

test('a break on no journey of its ending is followed all the same: the card set active from `expired`, a starting case the first journey of each ending does not take', () => {
  const m = changed((m) => {
    m['scenario-pay']['init'] = { 'data-card': { status: ['active', 'expired'] } };
    m['rule-active'] = { kind: 'state', name: 'A card turns active only from nothing', change: { 'data-card': 'status' }, to: 'active', must: { 'data-card': { status: 'unset' } } };
  });
  const walk = read(m).walks?.['scenario-pay'];
  const counted = Object.values(walk?.endings ?? {}).reduce((sum, n) => sum + n, 0);
  expect(walk?.journeys.length).toBe(counted + 1);
  const through = walk?.journeys.find((journey) => journey.moves.some((move) => move.broken.includes('rule-active')));
  expect(through?.start.facts['data-card.status']).toBe('expired');
  expect(through?.moves[0]).toMatchObject({ step: 0, outcome: 'ok', broken: ['rule-active'] });
});

test('a rule of end with `after` lends its break to no journey that never met `after`: two journeys reach the ending with the same result and facts, and only the one that met it is broken', () => {
  // A second payment step, under `when` the payment is declined, sets it approved: both ways end at `restore` with it approved, and only one met `declined`.
  const m = changed((m) => {
    m['flow-retry'] = { name: 'Pay again', at: 'app-engine', outcomes: { ok: { name: 'Approved', set: { 'data-payment': { status: 'approved' } } } } };
    m['rule-burned'] = { kind: 'end', name: 'A declined payment ends with the voucher burned', after: { 'data-payment': { status: 'declined' } }, must: { 'data-voucher': { status: 'burned' } } };
    steps(m).splice(4, 2, { flow: 'flow-retry', when: { 'data-payment': { status: 'declined' } } }, { flow: 'flow-restore', on: { ok: 'stopped' } });
  });
  // The way that never met `declined` is found first: its journey is not broken, and the other way is followed too.
  expect(short(m).filter((journey) => journey.startsWith('stopped <- flow-restore.ok'))).toEqual([
    'stopped <- flow-restore.ok: verify.ok > pass.ok > lock.ok > pay.ok > retry - > restore.ok',
    'stopped <- flow-restore.ok: verify.ok > pass.ok > lock.ok > pay.declined > retry.ok > restore.ok | !rule-burned',
  ]);
});
