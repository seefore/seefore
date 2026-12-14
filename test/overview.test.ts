import { expect, test } from 'vitest';
import { EXAMPLE } from '../scripts/example.ts';
import type { Journey, ModelRead } from '../src/model/answer.ts';
import { catalogueOf } from '../src/model/catalogue.ts';
import { alternatives, byEnding, savedExamples, stageButtons, stageMenu } from '../src/model/examples.ts';
import { courseIn, follow } from '../src/model/follow.ts';
import { issuesOf, outlineOf, replayFrom, scenarioSearch, stageRows, stagesOf } from '../src/model/overview.ts';
import { readModel } from '../src/model/read.ts';
import { journeyPlace, standOf } from '../src/model/reading.ts';
import { readTexts } from '../src/server/files.ts';
import { DIRTY, enteringModel, goldenModel, read } from './golden.ts';

function open(model: ModelRead, id = 'scenario-pay') {
  const cat = catalogueOf(model.records);
  const c = courseIn(model, id);
  const walk = model.walks![id];
  const journeys = walk.journeys;
  const saved = savedExamples(c, cat, journeys);
  const replay = (query: string) => {
    const params = new URLSearchParams(query);
    return replayFrom(c, walk, (key) => params.get(key));
  };
  const show = (took: string, start = 0) => {
    const path = follow(c, start, took ? took.split('.') : []);
    expect(path.cannot).toBeUndefined();
    const stages = stagesOf(c, cat, path);
    const change = (index: number) => alternatives(c, saved, start, stages, stages[index]);
    return { path, stages, issues: issuesOf(c, cat, path), change };
  };
  return { c, cat, journeys, saved, show, replay, outline: outlineOf(c, cat) };
}

const rides = async () => open(readModel(await readTexts(EXAMPLE)), 'scenario-finish-and-pay');
const unpaid = 'ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok.ok.ok.ok.ok.ok';

test('a step link can follow a branch that merged before the ending, without adding a saved journey', () => {
  const records = enteringModel();
  records['flow-check'] = { name: 'Check the order', at: 'app-shop', outcomes: {
    ok: { name: 'Already shipped', set: { 'data-order': { status: 'shipped' } } },
    reserved: { name: 'Reserved', set: { 'data-order': { status: 'reserved' } } },
  } };
  records['flow-pack'] = { name: 'Pack the order', at: 'app-shop' };
  records['flow-ship'] = DIRTY['flow-ship'];
  records['scenario-ship'] = {
    name: 'Ship', hidden: true, steps: [{ flow: 'flow-ship', on: { ok: 'shipped' } }], ends: { shipped: { name: 'Shipped.' } },
  };
  records['scenario-refund'] = {
    name: 'Refund', feature: 'feature-refund', steps: [
      { flow: 'flow-check', on: { reserved: 'next' } }, { stage: 'Ship' },
      { flow: 'flow-pack', when: { 'data-order': { status: 'reserved' } } },
      { scenario: 'scenario-ship', when: { 'data-order': { status: 'reserved' } }, on: { shipped: 'next' } },
      { flow: 'flow-pay-back', on: { ok: 'done' } },
    ], ends: { done: { name: 'Refunded.' } },
  };
  const model = read(records);
  expect(model.problems.filter((p) => p.severity === 'error')).toEqual([]);
  const { replay, journeys } = open(model, 'scenario-refund');
  expect(journeys).toHaveLength(1);
  expect(journeyPlace(journeys[0]).taken).toEqual(['ok', 'ok']);
  const pack = replay('step=2');
  expect(pack.place).toEqual({ start: 0, taken: ['reserved'] });
  expect(standOf(pack.path, pack.place)).toMatchObject({ kind: 'stop', k: 2, stop: { step: 1 } });
  const ship = replay('step=3');
  expect(ship.place).toEqual({ start: 0, taken: ['reserved', 'ok'] });
  expect(standOf(ship.path, ship.place)).toMatchObject({ kind: 'stop', k: 3, stop: { step: 3 } });
  expect(replay('step=4').place).toEqual({ start: 0, taken: ['ok', 'ok'], at: 2 });
  expect(replay('step=5').place).toEqual({ taken: [] });
});

test('the outline makes no selection, and a shared cursor does not truncate the story or shift the evidence', async () => {
  const { c, replay, outline, saved, show } = await rides();
  expect(replay('view=overview')).toEqual({ place: { taken: [] } });
  expect(outline.map((row) => row.title)).toEqual(['Finish the ride', 'Collect the fare', 'Free the driver', 'Send the update']);
  expect(byEnding(c, saved).map(({ key, examples }) => [key, examples.length])).toEqual([['paid', 1], ['unpaid', 3], ['untold', 4]]);
  const link = `case=1&took=${unpaid}&at=6&view=overview`;
  const { path, place } = replay(link);
  expect(scenarioSearch(place, true)).toBe(link);
  expect(standOf(path, place)).toMatchObject({ kind: 'stop', k: 6, stop: { step: 4, facts: { 'data-hold.status': 'held' } } });
  const { stages, change } = show(unpaid);
  expect(stages.map((s) => s.summary)).toEqual([
    ['The ride is finished'],
    ['No answer from the Payment service', 'The tries are used up', 'The charge is left to a later try', 'Billing saves the status of the hold', 'Return the status of the hold'],
    ['The driver is free again'],
    ['The Push service accepts the message. Delivery to the phone is unconfirmed.'],
  ]);
  const fare = stages[1].occurrences;
  expect(fare.map((point) => point.at)).toEqual([3, 4, 5, 6, 7, 8, 9]);
  expect(fare[3].result).toMatchObject({ outcome: 'exhausted', operations: [] });
  expect(fare[4]).toMatchObject({ step: 5, result: { sets: [{ fact: 'data-hold.status', from: 'held', to: 'charge-due' }] } });
  expect(fare[5]).toMatchObject({ step: 6, result: { operations: [{ verb: 'update', applied: true }] } });
  const other = change(3);
  expect(other).toHaveLength(1);
  expect(other[0].label).toMatch(/No answer.*tries are used up/);
  expect(other[0].options).toHaveLength(1);
  const [chosen] = other[0].options;
  expect(chosen.place.taken).toEqual([...place.taken.slice(0, -1), 'no-answer', 'exhausted']);
  expect(chosen.ending).toBe('untold');
  expect(show(chosen.place.taken.join('.')).stages[1]).toEqual(stages[1]);
});

test('both notification outcomes can be kept, but the same flow at a different step supplies no match', async () => {
  const { c, cat, saved, show } = await rides();
  for (const ending of ['unpaid', 'untold']) {
    const current = saved.find((e) => e.ending === ending && e.place.taken.includes('declined'))!;
    const { stages, change } = show(current.place.taken.join('.'));
    const expired = change(1).find((b) => b.label.includes('expired'))!;
    expect(expired.direct?.ending).toBe(ending);
    expect(expired.direct?.place.taken).toEqual(current.place.taken.map((outcome) => outcome === 'declined' ? 'expired' : outcome));
    expect(expired.options.map((o) => o.ending)).toEqual(['unpaid', 'untold']);
    const alternatives = stageButtons(c, cat, saved, current.place, stages, stages[1]).filter((b) => b.caption.includes('expired'));
    expect(alternatives).toHaveLength(1);
    expect(alternatives[0].next).toEqual({ ...expired.direct!.place, at: 8 });
  }
  const paid = saved.find((e) => e.ending === 'paid')!;
  const declined = show(paid.place.taken.join('.')).change(1).find((branch) => branch.label.includes('declined'))!;
  expect(declined.direct).toBeUndefined();
  expect(declined.options.map((o) => o.ending)).toEqual(['unpaid', 'untold']);
  // One extra retry before exhaustion is a different sequence, even with the same last outcome.
  const twice = show('ok.ok.ok.ok.declined.ok.ok.ok.ok.ok.ok.no-answer.no-answer.exhausted');
  expect(twice.change(1).find((b) => b.label.includes('expired'))?.direct).toBeUndefined();
});

test('a custom retry, its exact position and a pending choice survive without a matching example', () => {
  const { c, show, saved, replay } = open(read(goldenModel()));
  const took = 'ok.ok.timeout.timeout.ok.ok.ok';
  expect(saved.some((e) => e.place.taken.join('.') === took)).toBe(false);
  for (const at of [0, 5, 8]) {
    const query = `case=1&took=${took}&at=${at}`;
    const { path, place } = replay(`${query}&view=overview`);
    expect(path?.end?.ending).toBe('paid');
    expect(scenarioSearch(place, false)).toBe(query);
    expect(replay(query).place).toEqual(place);
  }
  const { stages, change } = show(took);
  expect(stages.map((row) => row.title)).toEqual(['Verify the card', 'Pass both to the engine', 'Lock the voucher', 'Pay', 'Burn the voucher']);
  expect(stages[2].occurrences[2]).toMatchObject({ at: 5, result: { attempt: 3 } });
  expect(change(3)).toEqual([]);
  expect(show('').stages).toMatchObject([{ waiting: true }]);
  const partial = show('ok.ok.timeout');
  expect(partial.stages.at(-1)?.waiting).toBe(true);
  expect(partial.change(2).flatMap((b) => b.options.map((e) => e.place.taken))).toEqual([['ok', 'ok', 'timeout', 'exhausted']]);
  const pending = replay('case=1&took=ok.ok.timeout&view=overview');
  expect(pending.stale).toBeUndefined();
  expect(standOf(pending.path, pending.place)).toMatchObject({ kind: 'stop', k: 4, stop: { again: true } });
  expect(c.steps[2].id).toBe('flow-lock');
});

test('a stale shared link reports the first unavailable choice, case or position before normalization', () => {
  const { replay } = open(read(goldenModel()));
  const prefix = { start: 0, taken: ['ok', 'ok', 'ok', 'ok'] };
  for (const bad of ['obsolete', '.ok']) {
    const result = replay(`case=1&took=ok.ok.ok.ok.${bad}&at=9&view=overview`);
    expect(result.stale).toMatchObject({ message: expect.stringContaining('Choice 5'), prefix });
    expect(result.path).toBeUndefined();
  }
  expect(replay('case=1&took=expired.ok&view=overview').stale?.message).toContain('Choice 2');
  expect(replay('case=4&view=overview').stale).toEqual({ message: 'Case 4 is unavailable.' });
  expect(replay('took=ok&view=overview').stale?.message).toContain('no starting case');
  for (const at of ['-1', '6', '1.5', 'late']) {
    expect(replay(`case=1&took=ok.ok.ok.ok&at=${at}&view=overview`).stale).toMatchObject({ message: expect.stringContaining('Position'), prefix });
  }
  expect(replay('case=1&took=ok.ok.ok.ok.obsolete').place).toEqual(prefix);
  expect(replay('step=1&view=overview').place.at).toBe(1);
});

test('keep the chosen start, a stage with a skipped opener, and review when no step ran', () => {
  const m = goldenModel();
  m['scenario-pay'].init = { 'data-card': { status: ['active', 'expired'] } };
  const steps = m['scenario-pay'].steps as Record<string, unknown>[];
  steps[0].when = { 'data-card': { status: 'active' } };
  steps.splice(4, 0, { stage: 'Finish' });
  steps.splice(1, 0, { stage: 'Charge' });
  steps.unshift({ stage: 'Verify' });
  const { show, outline, saved } = open(read(m));
  expect(outline.map((row) => row.title)).toEqual(['Verify', 'Charge', 'Finish']);
  expect(saved.find((e) => e.place.start === 1)?.assumptions).toContain('expired');
  const second = show('ok.ok.declined.ok', 1);
  expect(second.stages.map((s) => s.title)).toEqual(['Charge', 'Finish']);
  expect(second.stages[1].occurrences[0].step).toBe(5);
  const offers = second.change(0).flatMap((b) => b.options);
  expect(offers.length).toBeGreaterThan(0);
  expect(offers.every((e) => e.place.start === 1)).toBe(true);
  m['scenario-pay'].steps = steps.slice(0, 2);
  const allSkipped = open(read(m));
  expect(allSkipped.show('', 1)).toMatchObject({ stages: [], issues: [expect.stringContaining('Needs review')], path: { end: { ending: 'review' } } });
  expect(byEnding(allSkipped.c, allSkipped.saved).at(-1)?.key).toBe('review');
});

test('a call is folded under its own opening and a failing inner ending remains visible', () => {
  const m = enteringModel();
  m['scenario-roll-back'].ends = { undone: { name: 'Released.', require: { 'data-order': { status: 'reserved' } } }, stuck: { name: 'Held.' } };
  m['rule-no-release'] = { name: 'Keep orders held', kind: 'state', change: { 'data-order': 'status' }, to: 'released', never: true };
  const { show, saved } = open(read(m), 'scenario-refund');
  const ok = show('ok.ok.ok');
  expect(ok.stages.map((s) => s.title)).toEqual(['Hold the order', 'Roll an order back', 'Pay the money back']);
  expect(ok.issues).toEqual(expect.arrayContaining([expect.stringContaining('Unmet requirement'), expect.stringContaining('Keep orders held')]));
  expect(saved.find((e) => e.ending === 'refunded')?.issues).toEqual(ok.issues);
  expect(show('ok.failed').issues).toEqual([]);
});

test('the picker and alternatives distinguish earlier decisions in repeated calls with the same title and ending', () => {
  const m = enteringModel();
  m['flow-note'] = { name: 'Keep a note', at: 'app-shop', outcomes: { 'ok-keep': { name: 'Also send a copy' }, 'ok-private': { name: 'Keep a private copy' } } };
  m['scenario-note'] = { name: 'Note', hidden: true, steps: [{ flow: 'flow-note', on: { 'ok-keep': 'done', 'ok-private': 'done' } }], ends: { done: { name: 'Done.' } } };
  m['scenario-refund'].steps = ['flow-hold', ...['first', 'second', 'last'].flatMap((id) => [{ stage: 'Note' }, { scenario: 'scenario-note', id, on: { done: 'next' } }]), { flow: 'flow-pay-back', on: { ok: 'refunded' } }];
  const { c, cat, journeys, show } = open(read(m), 'scenario-refund');
  // Supply every combination to the menu. A reduced walk can keep only one of them.
  const choices = ['ok-keep', 'ok-private'];
  const all: Journey[] = choices.flatMap((first) => choices.flatMap((second) => choices.map((last) => ({
    ...journeys[0], moves: journeys[0].moves.map((move) => ({ ...move, ...({ 2: { outcome: first }, 4: { outcome: second }, 6: { outcome: last } } as Record<number, { outcome: string }>)[move.step] })),
  }))));
  const examples = savedExamples(c, cat, [...all, all[0]]);
  expect(new Set(examples.map((e) => e.label)).size).toBe(8);
  expect(examples[0].label).toMatch(/Also send a copy · first.*second.*last/);
  const { stages } = show('ok.ok-keep.ok-keep.ok-keep.ok');
  expect(stages.map((s) => s.key)).toEqual([0, 1, 3, 5]);
  const [branch] = alternatives(c, examples, 0, stages, stages[1]);
  expect(branch.label).toContain('Keep a private copy · first');
  expect(branch.options.map((option) => option.place)).toEqual(all.slice(4).map((journey) => journeyPlace(journey)));
  expect(branch.direct?.place).toEqual(journeyPlace(all[4]));
  expect(new Set(branch.options.map((e) => e.label)).size).toBe(4);
  const partial = show('ok.ok-keep.ok-keep');
  const [tie] = alternatives(c, examples, 0, partial.stages, partial.stages[1]);
  expect(tie.direct).toBeUndefined();
  expect(tie.options).toHaveLength(4);
});

test('success with outstanding work stays visible, and a same-tag save does not claim another assignment', () => {
  const m = goldenModel();
  m['flow-confirm'] = {
    name: 'Record delivery', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] },
    outcomes: {
      ok: { name: 'Delivery recorded', set: { 'data-voucher': { status: 'locked' } } },
      failed: { name: 'Recording failed and the app may get another copy' },
    },
  };
  m['flow-pay'].outcomes = { ok: { name: 'The service accepted the request' } };
  m['scenario-pay'].steps = ['flow-verify', 'flow-pass', 'flow-lock', { stage: 'Deliver' }, 'flow-pay', { flow: 'flow-confirm', on: { ok: 'paid', failed: 'stopped' } }];
  const { show } = open(read(m));
  const failed = show('ok.ok.ok.ok.failed');
  const delivery = failed.stages.at(-1)!;
  expect(delivery.summary).toEqual(['The service accepted the request', 'Recording failed and the app may get another copy', 'Vouchers · update not committed']);
  expect(delivery.occurrences.at(-1)?.result?.operations).toMatchObject([{ verb: 'update', applied: false }]);
  const done = show('ok.ok.ok.ok.ok').stages.at(-1)!;
  expect(done.summary.join(' ')).not.toMatch(/failed|not committed/);
  expect(done.occurrences.at(-1)?.result).toMatchObject({
    sets: [{ from: 'locked', to: 'locked' }], operations: [{ verb: 'update', applied: true }],
  });
});

test.each([
  { id: 'scenario-ask-for-a-ride', paths: 23 },
  { id: 'scenario-finish-and-pay', paths: 8 },
])('all $paths journeys of $id can be chosen one stage at a time without committing later choices', async ({ id, paths }) => {
  const { c, cat, saved, show } = open(readModel(await readTexts(EXAMPLE)), id);
  expect(saved).toHaveLength(paths);
  for (const example of saved) {
    const { start, taken } = example.place;
    let prefix: string[] = [];
    for (const stage of show(taken.join('.')).stages) {
      const current = show(prefix.join('.'));
      expect(current.path.end).toBeUndefined();
      const last = current.stages.at(-1)!;
      expect(last).toMatchObject({ waiting: true, key: stage.key });
      const buttons = stageButtons(c, cat, saved, { start, taken: prefix }, current.stages, last);
      const next = taken.slice(0, stage.occurrences.at(-1)!.at);
      const matching = buttons.filter((button) => button.next.taken.join('.') === next.join('.'));
      expect(matching).toHaveLength(1);
      expect(matching[0].next).toEqual({ start, taken: next });
      prefix = matching[0].next.taken;
    }
    expect(show(prefix.join('.')).path.end?.ending).toBe(example.ending);
  }
});

test('a different notification step leaves the decision open on both partial and completed journeys', async () => {
  const { c, cat, saved, show } = await rides();
  const paid = saved.find((example) => example.ending === 'paid')!.place;
  for (const taken of [paid.taken.slice(0, -1), paid.taken]) {
    const { stages } = show(taken.join('.'));
    const buttons = stageButtons(c, cat, saved, { start: 0, taken, at: 3 }, stages, stages[1]);
    const declined = buttons.filter((button) => button.caption === 'The card is declined');
    expect(declined).toHaveLength(1);
    expect(declined[0].lead).toBe('Free the driver');
    const changed = show(declined[0].next.taken.join('.'));
    expect(changed.path.end).toBeUndefined();
    expect(changed.stages.at(-1)).toMatchObject({ title: 'Free the driver', waiting: true });
  }
});

const requests = async () => open(readModel(await readTexts(EXAMPLE)), 'scenario-ask-for-a-ride');

test('revisiting a match offers each driver outcome once and leaves the release and notification open', async () => {
  const { c, cat, saved, show } = await requests();
  const matched = saved.find((e) => e.ending === 'matched')!;
  const { stages } = show(matched.place.taken.join('.'));
  const buttons = stageButtons(c, cat, saved, { ...matched.place, at: 8 }, stages, stages[2]);
  expect(buttons).toHaveLength(4);
  expect(buttons[0]).toMatchObject({ taken: true, next: { taken: matched.place.taken } });
  // A single saved example still cannot choose an unrelated later result.
  const onlyOne = saved.find((example) => example.ending === 'no-driver' && example.place.taken.includes('none'))!;
  const limited = stageButtons(c, cat, [matched, onlyOne], matched.place, stages, stages[2]);
  expect(limited[1].next).toEqual({ start: 0, taken: onlyOne.place.taken.slice(0, 9) });
  expect(buttons.slice(1).map((button) => button.caption)).toEqual([
    'No free driver is near', expect.stringContaining('The driver turns the ride down'), expect.stringContaining('The driver does not answer in time'),
  ]);
  for (const button of buttons.slice(1)) {
    expect(button.lead).toBe('Cancel an unmatched ride');
    const changed = show(button.next.taken.join('.'));
    expect(changed.path.end).toBeUndefined();
    expect(changed.stages.at(-1)).toMatchObject({ title: button.lead, waiting: true });
    const releases = stageButtons(c, cat, saved, button.next, changed.stages, changed.stages.at(-1)!);
    expect(releases.map((b) => b.caption)).toEqual([
      'The hold is released', 'The hold had expired before the release', 'No answer from the Payment service → The tries are used up',
    ]);
  }
});

test('Jump to names the failed service and tells the driver decision before the release', async () => {
  const { c, saved } = await requests();
  const menu = stageMenu(c, saved);
  expect(menu).toHaveLength(23);
  const how = (ending: string) => menu.filter((item) => item.ending === saved.find((e) => e.ending === ending)!.title).map((item) => item.how);
  expect(how('unanswered')).toEqual(['No answer from the Maps service', 'No answer from the Payment service']);
  const noDriver = how('no-driver');
  expect(noDriver).toHaveLength(9);
  expect(new Set(noDriver).size).toBe(9);
  for (const line of noDriver) expect(line).toMatch(/driver.* → (The hold|No answer from the Payment service)/);
});

test('a later release never removes the reservation from the previous stage', () => {
  const model = enteringModel();
  model['flow-confirm'] = { name: 'Confirm the reservation', at: 'app-shop' };
  const steps = model['scenario-refund'].steps as unknown[];
  steps.splice(1, 0, 'flow-confirm', { stage: 'Refund' });
  steps.unshift({ stage: 'Reserve' });
  const { show } = open(read(model), 'scenario-refund');
  const before = show('ok.ok').stages[0];
  expect(before.summary).toEqual(['The order is held', 'Confirm the reservation']);
  const after = show('ok.ok.ok.ok').stages;
  expect(after[0].summary).toEqual(before.summary);
  expect(after[1].summary).toContain('The order is released');
});

test('returning to a waiting stage restores the pending attempt and its facts, keeping an explicit cursor within the active stage', async () => {
  const { c, cat, show } = await requests();
  const took = 'ok.ok.ok.ok.ok.ok.ok.ok.ok.turned-down';
  const { path, stages } = show(took);
  const place = { start: 0, taken: took.split('.') };
  const target = (at: number) => stageRows(c, cat, path, standOf(path, { ...place, at }), stages)[2].k;
  expect(target(8)).toBe(8);
  expect(target(1)).toBe(11);
  expect(standOf(path, { ...place, at: target(1) })).toMatchObject({
    kind: 'stop', stop: { again: true, facts: { 'data-driver.answer': 'turned-down' } },
  });
});
