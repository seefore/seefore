// The example model of the repository, examples/city-rides: a ride app that a newcomer checks and
// opens first. This holds what the check says of it, so that a change to the format cannot break
// it unseen: nothing is wrong with it, its rules hold, its open change has a review that has read
// it, and the model as it would be with that change holds too. It also holds that nothing in it
// stands alone: every part is reached by a connection, every connection is used, and every flow
// is run.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { EXAMPLE } from '../scripts/example.ts';
import type { ModelAnswer } from '../src/model/answer.ts';
import { asItWouldBe } from '../src/model/diff.ts';
import { readFolder } from '../src/server/files.ts';

const faults = (answer: Pick<ModelAnswer, 'problems'>) => answer.problems.filter((problem) => problem.severity !== 'info').map((problem) => `${problem.file}: ${problem.rule}`);

test('the folder that `npm run dev` shows when none is given is there, and is a model', () => {
  expect(existsSync(join(EXAMPLE, 'seefore.yaml'))).toBe(true);
});

const rides = (): Promise<ModelAnswer> => readFolder(EXAMPLE);
const of = (answer: ModelAnswer, kind: string) => answer.records.filter((record) => record.kind === kind);
const list = (value: unknown): unknown[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

test('the check finds no error and no warning in the example; what it tells for information is that three scenarios start in the middle of a ride', async () => {
  const answer = await rides();
  expect(answer.name).toBe('City rides');
  expect(answer.records.length).toBe(95);
  expect(faults(answer)).toEqual([]);
  expect(answer.problems.map((problem) => `${problem.file}: ${problem.rule}`)).toEqual([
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
    ...of(answer, 'flows').flatMap((flow) => ['send', 'create', 'read', 'update', 'delete'].flatMap((verb) => list(flow.fields[verb]))),
    ...scenarios.flatMap((scenario) => list(scenario.fields['trigger']).map((trigger) => (trigger as { over?: unknown }).over)),
  ]);
  // What an outside system starts is used by no flow of ours: no flow stands at an outside system.
  const outside = new Set(of(answer, 'systems').filter((system) => system.fields['external'] === true).map((system) => system.id));
  expect(connections.filter((connection) => !used.has(connection.id) && !outside.has(String(connection.fields['from']))).map((connection) => connection.id)).toEqual([]);
  expect(connections.filter((connection) => outside.has(String(connection.fields['from']))).map((connection) => connection.id).sort()).toEqual(['connection-push-driver-app', 'connection-push-rider-app']);

  const run = new Set(scenarios.flatMap((scenario) => list(scenario.fields['steps']).map((step) => (typeof step === 'string' ? step : (step as { flow?: unknown }).flow))));
  expect(of(answer, 'flows').filter((flow) => !run.has(flow.id)).map((flow) => flow.id)).toEqual([]);
});

test('its open change is laid and has a review of ten points, seven of which block; the model as it would be has no fault, a rule more, and an ending more', async () => {
  const answer = await rides();
  expect(answer.laid?.map((laid) => laid.change)).toEqual(['change-late-cancel-fee']);
  const points = Object.values((answer.records.find((record) => record.id === 'review-late-cancel-fee')?.fields['points'] ?? {}) as Record<string, { severity?: string; status?: string }>);
  expect([points.length, points.filter((point) => point.severity === 'block').length, points.filter((point) => point.status !== undefined).length]).toEqual([10, 7, 0]);
  const after = asItWouldBe(answer, 'change-late-cancel-fee');
  expect(after).toBeDefined();
  if (after === undefined) return;
  expect(faults(after)).toEqual([]);
  expect(Object.values(after.rulings ?? {}).map((ruling) => ruling.state)).toEqual(['holds', 'holds', 'holds', 'holds', 'holds']);
  expect(Object.keys(after.walks?.['scenario-cancel-a-ride']?.endings ?? {}).sort()).toEqual(['cancelled', 'cancelled-with-fee', 'fee-later', 'too-late', 'untold']);
});
