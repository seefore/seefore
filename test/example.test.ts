// Check the Studio Pro demo and the City Rides example used by the README and gallery.
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parse, stringify } from 'yaml';
import { DEFAULT_EXAMPLE, EXAMPLE } from '../scripts/example.ts';
import type { ModelAnswer } from '../src/model/answer.ts';
import { applyChange } from '../src/model/apply.ts';
import { asItWouldBe } from '../src/model/diff.ts';
import { connectionsOf, VERBS } from '../src/model/folders.ts';
import { courseIn, follow } from '../src/model/follow.ts';
import { readModel } from '../src/model/read.ts';
import { reviewPoints, reviewProgress } from '../src/model/review.ts';
import { listed } from '../src/model/list.ts';
import { reviewDiagram, reviewTrace } from '../src/model/review-evidence.ts';
import { trace } from '../src/model/trace.ts';
import { walk } from '../src/model/walk.ts';
import { endingWords, journeyPlace } from '../src/model/reading.ts';
import { run } from '../src/server/command.ts';
import { readFolder, readTexts } from '../src/server/files.ts';

const faults = (answer: Pick<ModelAnswer, 'problems'>) => answer.problems.filter((problem) => problem.severity !== 'info').map((problem) => `${problem.file}: ${problem.rule}`);

test('the default Studio Pro example and its checkout reminder proposal pass their rules', async () => {
  const studio = await readFolder(DEFAULT_EXAMPLE);
  expect(studio.name).toBe('Studio Pro');
  expect(faults(studio)).toEqual([]);
  expect(studio.rulings?.['rule-charge-once']?.state).toBe('holds');
  expect(studio.rulings?.['rule-answer-kept']?.state).toBe('holds');
  expect(asItWouldBe(studio, 'change-reminder')?.rulings?.['rule-reminder']?.state).toBe('holds');
});

test('Studio Pro can finish a paid upgrade on a repeated request without asking for another charge', async () => {
  const studio = await readFolder(DEFAULT_EXAMPLE);
  const result = trace(studio, 'scenario-pay-twice', {
    case: 1,
    took: [
      'ok', 'ok', 'reply-lost', 'ok', 'ok', 'ok', 'ok', 'write-failed',
      'ok', 'ok-repeat', 'ok', 'ok', 'ok',
    ],
  });
  if (!('steps' in result)) throw new Error(JSON.stringify(result));
  expect(result.show.ending).toBe('pro');
  expect(result.broken).toEqual([]);
  const operations = result.steps.flatMap((step) => step.kind === 'flow' && step.taken ? step.taken.operations : []);
  expect(operations.filter((op) => op.target === 'system-payment-provider').map((op) => op.connection)).toEqual([
    'connection-charge', 'connection-lookup',
  ]);
});

const rides = (): Promise<ModelAnswer> => readFolder(EXAMPLE);
const of = (answer: ModelAnswer, kind: string) => answer.records.filter((record) => record.kind === kind);
const list = (value: unknown): unknown[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

test('the check finds no error and no warning in the example; what it tells for information is that three scenarios start in the middle of a ride', async () => {
  const answer = await rides();
  expect(answer.name).toBe('City rides');
  expect(answer.records.length).toBe(98);
  expect(faults(answer)).toEqual([]);
  expect(answer.problems.map((problem) => `${problem.file}: ${problem.rule}`)).toEqual([
    ...Array(2).fill('scenarios/scenario-ask-for-a-ride.yaml: run-unanswered'),
    'scenarios/scenario-cancel-a-ride.yaml: scenario-assumes',
    'scenarios/scenario-finish-and-pay.yaml: scenario-assumes',
    'scenarios/scenario-start-the-ride.yaml: scenario-assumes',
  ]);
});

test('each of its four scenarios is walked to three endings or more, none at `review`: every step tried again says where its tries lead once they are used up; and its four rules hold', async () => {
  const answer = await rides();
  const endings = Object.fromEntries(Object.entries(answer.walks ?? {}).map(([scenario, walk]) => [scenario, Object.keys(walk.endings).sort()]));
  expect(endings).toEqual({
    'scenario-ask-for-a-ride': ['matched', 'no-driver', 'refused', 'unanswered', 'untold'],
    'scenario-cancel-a-ride': ['cancelled', 'too-late', 'untold'],
    'scenario-finish-and-pay': ['paid', 'unpaid', 'untold'],
    'scenario-start-the-ride': ['cancelled', 'started', 'untold'],
  });
  expect(Object.values(answer.walks ?? {}).flatMap((walk) => walk.review)).toEqual([]);
  expect(Object.values(answer.walks ?? {}).flatMap((walk) => walk.broken)).toEqual([]);
  expect(Object.values(answer.rulings ?? {}).map((ruling) => ruling.state)).toEqual(['holds', 'holds', 'holds', 'holds']);
});

test('a message can be accepted or unconfirmed, even when Billing has no answer about a fare or fee', async () => {
  const answer = await rides();
  const proposed = asItWouldBe(answer, 'change-late-cancel-fee');
  expect(proposed).toBeDefined();
  if (!proposed) return;

  const messages = (model: ModelAnswer, scenario: string, recipient: string) => {
    const course = courseIn(model, scenario);
    const seen = new Set<string>();
    for (const { moves, ending } of model.walks?.[scenario]?.journeys ?? []) {
      const last = moves.at(-1);
      if (!last || course.steps[last.step]?.flow !== 'flow-push-message') continue;
      const words = endingWords(course, ending);
      const event = last.facts['data-event.status'];
      if (ending === 'untold') {
        expect([last.outcome, event]).toEqual(['exhausted', 'queued']);
        expect(words).toContain(`The Push service did not confirm the message for the ${recipient}.`);
      } else {
        expect([last.outcome, event]).toEqual(['ok', 'sent']);
        expect(words).toContain(`The Push service accepted the ${ending === 'paid' ? 'receipt' : 'message'} for the ${recipient}.`);
      }
      seen.add(ending);
    }
    return [...seen].sort();
  };
  expect(messages(answer, 'scenario-ask-for-a-ride', 'rider')).toEqual(['matched', 'no-driver', 'untold']);
  expect(messages(answer, 'scenario-cancel-a-ride', 'driver')).toEqual(['cancelled', 'untold']);
  expect(messages(answer, 'scenario-start-the-ride', 'rider')).toEqual(['started', 'untold']);
  expect(messages(answer, 'scenario-finish-and-pay', 'rider')).toEqual(['paid', 'unpaid', 'untold']);
  expect(messages(proposed, 'scenario-cancel-a-ride', 'driver')).toEqual(['cancelled', 'cancelled-with-fee', 'fee-later', 'untold']);

  const unpaid = answer.walks?.['scenario-finish-and-pay']?.journeys.filter((journey) => journey.ending === 'unpaid');
  expect(unpaid?.map((journey) => journey.moves.at(-1)?.facts['data-hold.status']).sort()).toEqual(['charge-due', 'expired', 'refused']);
  expect(endingWords(courseIn(answer, 'scenario-finish-and-pay'), 'unpaid')).toContain('Billing has no confirmed charge for the fare.');

  const later = proposed.walks?.['scenario-cancel-a-ride']?.journeys.find((journey) => journey.ending === 'fee-later');
  expect(later?.moves.at(-1)?.facts).toMatchObject({ 'data-hold.status': 'charge-due', 'data-fee.status': 'due' });
  expect(endingWords(courseIn(proposed, 'scenario-cancel-a-ride'), 'fee-later')).toContain('Billing marked the fee for another try.');
});

test('nothing in the example stands alone: every part is reached by a connection, every connection is used by a flow or a trigger, and every flow is run by a scenario', async () => {
  const answer = await rides();
  const connections = of(answer, 'connections');
  const ends = new Set(connections.flatMap((connection) => [connection.fields['from'], connection.fields['to']]));
  // A store is reached where one of its tables or queues is, and an app where one of its components is.
  const inside = (id: string) => [...of(answer, 'resources'), ...of(answer, 'components')].filter((record) => record.fields['in'] === id).map((record) => record.id);
  const parts = [...of(answer, 'people'), ...of(answer, 'apps'), ...of(answer, 'stores'), ...of(answer, 'resources'), ...of(answer, 'components'), ...of(answer, 'systems').filter((system) => system.fields['external'] === true)];
  expect(parts.filter((part) => !ends.has(part.id) && !inside(part.id).some((id) => ends.has(id))).map((part) => part.id)).toEqual([]);

  const scenarios = of(answer, 'scenarios');
  const used = new Set<unknown>([
    ...of(answer, 'flows').flatMap((flow) => VERBS.flatMap((verb) => connectionsOf(flow.fields[verb]))),
    ...scenarios.flatMap((scenario) => list(scenario.fields['trigger']).map((trigger) => (trigger as { over?: unknown }).over)),
  ]);
  // What an outside system starts is used by no flow of ours: no flow stands at an outside system.
  const outside = new Set(of(answer, 'systems').filter((system) => system.fields['external'] === true).map((system) => system.id));
  expect(connections.filter((connection) => !used.has(connection.id) && !outside.has(String(connection.fields['from']))).map((connection) => connection.id)).toEqual([]);
  expect(connections.filter((connection) => outside.has(String(connection.fields['from']))).map((connection) => connection.id).sort()).toEqual(['connection-push-driver-app', 'connection-push-rider-app']);

  const run = new Set(scenarios.flatMap((scenario) => list(scenario.fields['steps']).map((step) => (typeof step === 'string' ? step : (step as { flow?: unknown }).flow))));
  expect(of(answer, 'flows').filter((flow) => !run.has(flow.id)).map((flow) => flow.id)).toEqual([]);
});

test('a later billing payload needs reconciling, while a later connection name survives the proposed fee', async () => {
  const files = await readTexts(EXAMPLE);
  const id = 'change-late-cancel-fee';
  const connection = 'connections/connection-api-billing';
  const edit = (path: string, patch: (fields: Record<string, unknown>) => void) => files.map((file) => {
    if (file.path !== `${path}.yaml`) return file;
    const fields = parse(file.text);
    patch(fields);
    return { ...file, text: stringify(fields) };
  });
  const renamed = edit(connection, (fields) => { fields.name = 'Handles card payments at'; });
  expect(faults(readModel(renamed))).toEqual([]);
  const removed = edit('context/context-free-cancel', (fields) => { fields.why = 'The rider has no driver yet.'; });
  expect(readModel(removed).problems.filter((p) => p.severity !== 'info')).toMatchObject([
    { rule: 'change-behind', field: 'remove', message: expect.stringContaining('context/context-free-cancel') },
  ]);
  const later = edit(connection, (fields) => { (fields.data as string[]).push('data-driver'); });
  const model = readModel(later);
  expect(model.problems.filter((p) => p.severity !== 'info')).toMatchObject([
    { rule: 'change-behind', field: 'update', message: expect.stringContaining('`data` on `connections/connection-api-billing`') },
  ]);
  const changes = listed(model, { folders: ['changes'] });
  if (!('changes' in changes)) throw new Error('Missing proposal');
  const change = changes.changes[0];
  expect(reviewProgress(model, change).behind).toBe(false);
  const proposal = parse(later.find((f) => f.path === `changes/${id}.yaml`)!.text);
  proposal.update[connection].data.push('data-driver');
  proposal.base[connection] = change.currentBase![connection];
  const reconciled = later.map((f) => f.path === change.file ? { ...f, text: stringify(proposal) } : f);
  const checked = readModel(reconciled);
  expect(faults(checked)).toEqual(['reviews/review-late-cancel-fee.yaml: review-behind']);
  const done = applyChange(reconciled, id);
  if ('refusals' in done) throw new Error(done.refusals.join('\n'));
  expect(done.after.records.find((r) => r.file === `${connection}.yaml`)?.fields.data).toEqual(expect.arrayContaining(['data-driver', 'data-fee']));
});

test('its open change is laid and has a review of ten points, two defects and five questions; the model as it would be has no fault, a rule more, and an ending more', async () => {
  const answer = await rides();
  expect(answer.laid?.map((laid) => laid.change)).toEqual(['change-late-cancel-fee']);
  const points = Object.values((answer.records.find((record) => record.id === 'review-late-cancel-fee')?.fields['points'] ?? {}) as Record<string, { severity?: string; status?: string }>);
  expect([points.length, points.filter((point) => point.severity === 'block').length, points.filter((point) => point.severity === 'question').length, points.filter((point) => point.status !== undefined).length]).toEqual([10, 2, 5, 0]);
  const after = asItWouldBe(answer, 'change-late-cancel-fee');
  expect(after).toBeDefined();
  if (after === undefined) return;
  expect(faults(after)).toEqual([]);
  expect(Object.values(after.rulings ?? {}).map((ruling) => ruling.state)).toEqual(['holds', 'holds', 'holds', 'holds', 'holds']);
  expect(Object.keys(after.walks?.['scenario-cancel-a-ride']?.endings ?? {}).sort()).toEqual(['cancelled', 'cancelled-with-fee', 'fee-later', 'too-late', 'untold']);
});

test('check previews the same walks and rulings as the City Rides page without writing any files', async () => {
  const id = 'change-late-cancel-fee';
  const before = await readTexts(EXAMPLE);
  const base = await rides();
  const after = asItWouldBe(base, id)!;
  const check = async (...options: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    expect(await run(['check', ...options], EXAMPLE, { out: (line) => out.push(line), err: (line) => err.push(line) })).toBe(0);
    expect(err).toEqual([]);
    if (options.includes('--json')) expect(out).toHaveLength(1);
    return out;
  };
  const today = JSON.parse((await check('--json'))[0]);
  const selected = JSON.parse((await check('--change', id, '--json'))[0]);
  const lines = await check(`--change=${id}`);
  expect(lines).toEqual(await check('--change', id));
  expect(lines[0]).toBe(`Preview of ${id}`);
  expect(lines).toContain('scenario-cancel-a-ride  17 journeys, 85 / 10 000 configurations');
  expect(lines).toContain('  too-late 1, cancelled 6, untold 8, cancelled-with-fee 1, fee-later 1');
  expect(today.records).toBe(98);
  expect(today.walks['scenario-cancel-a-ride']).toMatchObject({ journeys: 7, configs: 31 });
  expect(today.rulings).not.toHaveProperty('rule-fee-only-when-late');
  expect(selected.walks['scenario-cancel-a-ride']).toMatchObject({ journeys: 17, configs: 85 });
  expect(selected.rulings['rule-fee-only-when-late']).toMatchObject({ state: 'holds', looked: 1 });
  for (const [answer, report] of [[base, today], [after, selected]] as const) {
    expect(report.rulings).toEqual(answer.rulings);
    expect(Object.keys(report.walks)).toEqual(Object.keys(answer.walks!));
    for (const [scenario, { endings, review, broken }] of Object.entries(answer.walks!)) {
      expect(report.walks[scenario]).toEqual({
        endings, review, broken, journeys: Object.values(endings).reduce((a, b) => a + b, 0),
        configs: answer.walkSizes![scenario].configs, limit: 10000, truncated: false,
      });
    }
  }
  for (const [rule, ruling] of Object.entries(after.rulings!)) expect(lines).toContain(`${rule}  ${ruling.state}`);
  const summary = { change: id, addedScenarios: [], removedScenarios: [], review: 0, walks: selected.walks, rulings: after.rulings };
  expect(today.laid).toEqual([summary]);
  expect(selected).toEqual({ folder: base.folder, name: base.name, records: 101, recordCounts: { projected: 101 }, reviewPolicy: 'fail', problems: after.problems, errors: 0, warnings: 0, infos: 5, ...summary });
  expect(await readTexts(EXAMPLE)).toEqual(before);
});

test('the fee evidence replays the decline through skips and retries and draws only the selected store connection', async () => {
  const answer = await rides();
  const after = asItWouldBe(answer, 'change-late-cancel-fee')!;
  const points = reviewPoints(answer.records.find((r) => r.id === 'review-late-cancel-fee'));
  const trace = points.find((p) => p.show?.kind === 'trace')!.show!;
  const diagram = points.find((p) => p.show?.kind === 'diagram')!.show!;
  if (trace.kind !== 'trace' || diagram.kind !== 'diagram') throw new Error('Missing evidence');
  expect(reviewTrace(after, trace)).toMatchObject({ last: 15, place: { at: 8 }, path: { end: { ending: 'cancelled' } } });
  expect(reviewTrace(after, { ...trace, took: ['ok', 'ok', 'late', 'declined', 'ok'] })).toMatchObject({ field: 'took[3]' });
  const took = [...trace.took.slice(0, 7), 'no-answer', 'no-answer', ...trace.took.slice(7)];
  expect(after.walks![trace.scenario]!.journeys.map((j) => journeyPlace(j).taken)).not.toContainEqual(took);
  expect(reviewTrace(after, { ...trace, took })).toMatchObject({ last: 17, path: { end: { ending: 'cancelled' } } });
  const result = reviewDiagram(after.records, diagram.focus);
  if ('problem' in result) throw new Error(result.problem);
  expect(result.hosts.get('resource-holds')).toBe('store-db');
  expect(result.view.boxes.map((b) => b.id).sort()).toEqual(['app-billing', 'store-db', 'system-rides']);
  expect(result.view.boxes.find((b) => b.id === 'store-db')).toMatchObject({ in: 'system-rides', rows: 1 });
  expect(result.view.arrows).toMatchObject([{ from: 'app-billing', to: 'store-db', connections: ['connection-billing-holds'] }]);
});

test('one quote left open in the file of the Maps service, which one scenario of the four needs: that scenario is not walked and says why, the other three are walked as they were, no rule says that it holds, and the check ends with 1', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-rides-'));
  try {
    await cp(EXAMPLE, folder, { recursive: true });
    await writeFile(join(folder, 'systems/system-maps.yaml'), 'name: "Maps service\nexternal: true\n');
    const whole = await rides();
    const answer = await readFolder(folder);
    expect(faults(answer)).toEqual(['systems/system-maps.yaml: yaml-strict']);
    expect(answer.notWalked).toEqual({ 'scenario-ask-for-a-ride': ['system-maps'] });
    expect(answer.problems.find((problem) => problem.rule === 'scenario-not-walked')).toMatchObject({ file: 'scenarios/scenario-ask-for-a-ride.yaml', message: 'The scenario `scenario-ask-for-a-ride` is not walked: it needs `system-maps`, which has an error.', fix: 'Mend `systems/system-maps.yaml` first.' });
    // The three that do not need it are walked to the same journeys, which the page follows.
    const { 'scenario-ask-for-a-ride': _asked, ...others } = whole.walks ?? {};
    expect(Object.keys(others)).toHaveLength(3);
    expect(answer.walks).toEqual(others);
    // Two rules need a journey, and found no break in the three scenarios walked; two look at every part, and wait for the one with the error.
    const journeys = { records: [], scenarios: ['scenario-ask-for-a-ride'], walked: 3, of: 4 };
    const picture = { records: ['system-maps'], scenarios: [] };
    expect(answer.rulings).toEqual({
      'rule-card-not-to-drivers': { state: 'not-judged', breaks: [], debt: [], waits: picture },
      'rule-charge-only-held': { state: 'not-judged', looked: 1, breaks: [], debt: [], waits: journeys },
      'rule-no-hold-left': { state: 'not-judged', looked: 18, breaks: [], debt: [], waits: journeys },
      'rule-payment-through-billing': { state: 'not-judged', breaks: [], debt: [], waits: picture },
    });
    const out: string[] = [];
    expect(await run(['check'], folder, { out: (line) => out.push(line), err: () => {} })).toBe(1);
    expect(out.slice(-9)).toEqual([
      '97 records read. 1 error, 0 warnings. 8 for information.',
      '95 model records, 1 change, 1 review.',
      'Open changes: 1, each laid over the model alone and held with it.',
      'scenario-cancel-a-ride  7 journeys, 31 / 10 000 configurations',
      'scenario-finish-and-pay  8 journeys, 45 / 10 000 configurations',
      'scenario-start-the-ride  3 journeys, 8 / 10 000 configurations',
      '3 of 4 scenarios walked.',
      'Not walked: `scenario-ask-for-a-ride`, which needs `system-maps`.',
      '4 rules: 4 not judged. Of those not judged, 2 found no break in the scenarios that were walked.',
    ]);
    // The model with no error says what it said: no scenario kept back, and no rule that waits.
    expect('notWalked' in whole).toBe(false);
    expect(Object.values(whole.rulings ?? {}).every((ruling) => ruling.waits === undefined)).toBe(true);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test.each([
  {
    id: 'scenario-ask-for-a-ride', steps: 25, configurations: 135, paths: 23,
    headings: [[1, 'Price the ride'], [3, 'Hold the fare and save the ride'], [8, 'Find a driver'], [14, 'Cancel an unmatched ride'], [22, 'Send the update']],
  },
  {
    id: 'scenario-finish-and-pay', steps: 14, configurations: 45, paths: 8,
    headings: [[1, 'Finish the ride'], [3, 'Collect the fare'], [9, 'Free the driver'], [11, 'Send the update']],
  },
])('$id has the same walk and replay with and without stage headings', async ({ id, steps, configurations, paths, headings }) => {
  const files = await readTexts(EXAMPLE);
  const staged = readModel(files);
  const plain = readModel(files.map((file) => file.path === `scenarios/${id}.yaml`
    ? { ...file, text: file.text.replace(/^  - stage: .*\n/gm, '') } : file));
  const c = courseIn(staged, id);
  const before = courseIn(plain, id);
  expect(c.steps).toHaveLength(steps);
  expect(c.starts).toHaveLength(1);
  expect(c.steps.map((s) => s.id)).toEqual(before.steps.map((s) => s.id));
  expect(c.steps.flatMap((s, i) => s.stage && s.stage !== c.steps[i - 1]?.stage ? [[i + 1, s.stage.title]] : [])).toEqual(headings);
  expect(before.steps.every((s) => s.stage === undefined)).toBe(true);
  for (const course of [c, before]) expect(walk(course.records, id, Object.keys(staged.rulings ?? {})).configurations).toBe(configurations);
  expect(staged.walks).toEqual(plain.walks);
  expect(staged.rulings).toEqual(plain.rulings);
  const withoutLines = ({ line, ...problem }: typeof staged.problems[number]) => problem;
  expect(staged.problems.map(withoutLines)).toEqual(plain.problems.map(withoutLines));
  const journeys = staged.walks?.[id]?.journeys ?? [];
  expect(journeys).toHaveLength(paths);
  for (const j of journeys) {
    const { taken } = journeyPlace(j);
    expect(follow(c, j.case, taken)).toEqual(follow(before, j.case, taken));
  }
});
