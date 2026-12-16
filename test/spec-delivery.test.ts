import { expect, test } from 'vitest';
import type { Entered, ModelRead } from '../src/model/answer.ts';
import { applyChange } from '../src/model/apply.ts';
import { catalogueOf } from '../src/model/catalogue.ts';
import { eventsOf } from '../src/model/evidence.ts';
import { courseIn, factsOf, follow } from '../src/model/follow.ts';
import { issuesOf } from '../src/model/overview.ts';
import { momentsOf, pathFacts, standOf } from '../src/model/reading.ts';
import { readModel } from '../src/model/read.ts';
import { removeRecords } from '../src/model/remove.ts';
import { renameRecords } from '../src/model/rename.ts';
import { trace } from '../src/model/trace.ts';
import { traceLines } from '../src/server/trace.ts';
import { marked, read, sources } from './golden.ts';
import type { Files } from './golden.ts';

const app = 'app-client';
const api = 'app-api';
const file = 'data-file';
const link = 'connection-get';
const table = 'connection-table';
const store = 'store-files';
const scenario = 'scenario-fetch';
const stored = { [file]: { status: 'stored' } };
const missing = { 'data-lookup': { result: 'missing' } };
const get = (reply: unknown) => ({ name: 'Request', at: app, send: { [link]: [] }, outcomes: { ok: { name: 'Accepted', reply }, timeout: { name: 'No answer' } } });
const grant = { name: 'Make the file', at: api, outcomes: { ok: { name: 'Ready', set: stored } } };
const sendBack = { name: 'Stream', at: api, reply: { [link]: [file] }, outcomes: { ok: { name: 'Delivered' }, truncated: { name: 'Stream interrupted' } } };
const lookup = {
  name: 'Find', at: app, read: { [table]: [file] },
  outcomes: { ok: { name: 'Found', when: stored }, missing: { name: 'No answer', set: missing } },
};
const use = { name: 'Analyse', at: app, outcomes: { ok: { name: 'Analysed', when: stored } } };
const done = (flow: string) => ({ flow, on: { ok: 'done' } });
const call = { flow: 'flow-get', on: { timeout: 'done' } };
const answer = { flow: 'flow-return', on: { ok: 'done', truncated: 'done' } };
const check = { flow: 'flow-lookup', on: { ok: 'done', missing: 'next' } };
const permission = { name: 'Approval required', kind: 'place', at: link, by: 'reply', data: file, must: stored };
const connection = { from: app, to: api, data: [file, 'data-url'] };
const noFile = { name: 'Only after denial', at: app, outcomes: { ok: { name: '404', when: missing } } };

function files(steps: unknown[], extra: Files, fields: Record<string, unknown> = {}): Files {
  return {
    'system-files': { name: 'File service' },
    [app]: { name: 'Client', kind: 'browser', in: 'system-files' },
    [api]: { name: 'API', kind: 'service', in: 'system-files' },
    [store]: { name: 'Files', kind: 'files', in: 'system-files' },
    [table]: { from: app, to: store, access: 'read-write', data: [file, 'data-url'] },
    [link]: connection,
    [file]: { name: 'File', states: { status: ['stored', 'saved'] } },
    'data-url': { name: 'Location' },
    'data-lookup': { name: 'Lookup result', states: { result: ['missing', 'found'] } },
    'feature-files': { name: 'Files' },
    [scenario]: { name: 'Fetch', feature: 'feature-files', steps, ends: { done: { name: 'Finished' } }, ...fields },
    ...extra,
  };
}

const errors = (m: ModelRead) => m.problems.filter((p) => p.severity === 'error').map((p) => p.rule);
function replay(model: ModelRead, ...outcomes: string[]) {
  const c = courseIn(model, scenario);
  const path = follow(c, 0, outcomes);
  expect(path.cannot).toBeUndefined();
  const stops = path.stops.filter((s): s is Entered => 'choices' in s);
  return { c, path, stops, events: eventsOf(c, path), last: stops.at(-1)! };
}

test('trace separates reply declarations from delivered operations, including an empty reply', () => {
  for (const reply of [undefined, [], [file], 'later']) {
    const model = read(files([{ ...call, on: { ok: 'done', timeout: 'done' } }], { 'flow-get': get(reply) }));
    const result = trace(model, scenario, { case: 1, took: ['ok'] });
    if (!('show' in result)) throw new Error(JSON.stringify(result));
    const { taken } = JSON.parse(JSON.stringify(result)).steps[0];
    if (reply === undefined) expect(taken).not.toHaveProperty('reply');
    else expect(taken.reply).toEqual(reply);
    expect(taken.operations.map((op: { verb: string }) => op.verb)).toEqual(Array.isArray(reply) ? ['send', 'reply'] : ['send']);
    expect(traceLines(result).join('\n')).toContain('reply ' + (Array.isArray(reply) ? `[${reply.join(', ')}]` : reply ?? 'omitted'));
  }
});

test('flows require explicit operation lists and response forms', () => {
  const run = (flow: Record<string, unknown>, extra: Files = {}) => read(files([done('flow-get')], { 'flow-get': flow, ...extra }));
  expect(errors(run(get([])))).toEqual([]);
  expect(errors(run({ ...get([]), send: link }))).toContain('flow-verb');
  for (const [key, examples] of Object.entries({
    'flow-verb': [{ send: link }, { send: {} }, { send: { [link]: [], [table]: [] } }, { ...get([]), reply: { [link]: [] } }, { reply: { [link]: [] } }, { reply: { [table]: [] } }],
    'flow-data': [{ ...get([]), data: file }, { send: { [link]: file } }, { send: { [link]: [file, file] } }, { send: { [link]: ['data-unknown'] } }, { send: { [link]: ['data-lookup'] } }],
    'flow-outcomes': [get(file), get(['data-lookup']), get([file, file]), { outcomes: { ok: { name: 'Done', reply: [] } } }, { send: { [link]: [] }, outcomes: { failed: { name: 'Failed', reply: 'later' } } }],
  })) for (const flow of examples) expect(errors(run({ name: 'Get', at: app, ...flow })), JSON.stringify(flow)).toContain(key);
  expect(errors(run({ ...get('later'), at: 'person-user' }, { 'person-user': { name: 'User' }, [link]: { ...connection, from: 'person-user' } }))).toContain('flow-outcomes');
});

test('omission permits any Data, [] explicitly permits none. A trigger never inherits either list or opens a call', () => {
  const record = files([done('flow-get')], { 'flow-get': { ...get([]), send: { [link]: [file] } }, [link]: { from: app, to: api }, 'connection-none': { from: app, to: api, data: [] } });
  const unrestricted = read(record);
  expect(unrestricted.problems.map((p) => p.rule)).not.toContain('connection-dup');
  expect(errors(unrestricted)).toEqual([]);
  expect(errors(read({ ...record, [link]: { ...connection, data: [] } }))).toContain('flow-data');
  const start = { name: 'Trigger', over: link };
  const trigger = (fields: object) => read(files([done('flow-return')], { 'flow-return': { ...sendBack, reply: { [link]: [] } } }, { trigger: { ...start, ...fields } }));
  expect(errors(trigger({}))).toEqual(['run-no-call']);
  expect(replay(trigger({})).path.start?.where).toEqual({});
  expect(replay(trigger({ data: file })).path.start?.where).toEqual({ [file]: [api] });
  expect(errors(trigger({ reply: 'later' }))).toContain('trigger-form');
  expect(errors(trigger({ data: 'data-lookup' }))).toContain('trigger-form');
});

test('inline delivery depends on the chosen result. Place rules see the response after set and the request before it', () => {
  const model = read(files([{ flow: 'flow-get', on: { ok: 'done', 'ok-url': 'done', 'ok-refused': 'done', timeout: 'done' } }], {
    'flow-get': { ...get([file]), outcomes: {
      ...get([file]).outcomes, ok: { name: 'File', reply: [file], set: stored },
      'ok-url': { name: 'Redirect', reply: ['data-url'] }, 'ok-refused': { name: 'Denied' },
    } },
    'rule-body': permission,
    'rule-client': { ...permission, at: app },
    'rule-request': { ...permission, by: 'send', never: true, must: undefined },
  }));
  expect(errors(model)).toEqual([]);
  for (const id of ['rule-body', 'rule-client']) expect(model.rulings?.[id]).toMatchObject({ state: 'holds', looked: 1 });
  const ok = replay(model, 'ok');
  expect(ok.last.where).toEqual({});
  expect(ok.last.taken?.where).toEqual({ [file]: [api, app] });
  expect(ok.last.taken?.checks?.[0]).toMatchObject({ moment: 'ok', acts: [{ verb: 'reply', target: app, data: [file] }] });
  expect(ok.events.find((e) => e.kind === 'result')).toMatchObject({ operations: [
    { verb: 'send', data: [], target: api }, { verb: 'reply', data: [file], target: app, applied: true },
  ] });
  expect(replay(model, 'ok-url').last.taken?.where).toEqual({ 'data-url': [api, app] });
  for (const outcome of ['ok-refused', 'timeout']) expect(replay(model, outcome).last.taken?.where).toEqual({});
});

test('a failed delivery blocks consumption. Another state group on the same Data cannot serve as a lookup result', () => {
  const useBody = { 'flow-use': use, 'flow-lookup': lookup };
  const after = (flow: Record<string, unknown>) => read(files([check, done('flow-use')], { ...useBody, 'flow-use': flow }, { init: stored }));
  for (const flow of [use, { ...use, send: { [link]: [file] } }, { ...use, delete: { [table]: [file] } }, { name: 'Save', at: app, update: { [table]: [file] } }])
    expect(errors(after(flow))).toContain('run-absent');
  const observed = after(noFile);
  expect(errors(observed)).toEqual([]);
  const failedLookup = replay(observed, 'missing', 'ok');
  expect(trace(observed, scenario, { case: 1, took: ['missing'] })).toMatchObject({
    steps: [{ taken: { operations: [{ verb: 'read', applied: false }], sets: [{ fact: 'data-lookup.result', to: 'missing' }] } }, { kind: 'flow' }],
  });
  expect(failedLookup.stops[0].taken?.where).toEqual({ 'data-lookup': [app] });
  expect(failedLookup.last.taken?.where[file]).toBeUndefined();
  const same = { [file]: { lookup: 'missing' } };
  const failed = read(files([check, done('flow-use')], {
    [file]: { name: 'File', states: { status: ['stored', 'saved'], lookup: ['missing', 'found'] } },
    'flow-lookup': { ...lookup, outcomes: { ...lookup.outcomes, missing: { name: 'Missing', set: same } } },
    'flow-use': { ...noFile, outcomes: { ok: { name: '404', when: same } } },
  }));
  expect(errors(failed)).toEqual(['run-absent']);
});

test('retry may inspect a store fact before delivery. Only success clears the miss', () => {
  const retry = { flow: 'flow-lookup', on: { missing: 'retry', exhausted: 'done' } };
  const run = (first: object, guard?: object) => read(files([first, { ...done('flow-use'), when: guard }], {
    'flow-lookup': lookup, 'flow-use': use,
  }, { init: stored }));
  const model = run(retry);
  expect(errors(model)).toEqual([]);
  const retried = replay(model, 'missing', 'ok', 'ok');
  expect(retried.stops[0].taken?.where[file]).toBeUndefined();
  expect(retried.stops[1].where[file]).toBeUndefined();
  expect(retried.stops[1].taken?.where[file]).toEqual([app]);
  expect(retried.last.absent).toEqual([]);
  const exhausted = run({ ...retry, on: { missing: 'retry', exhausted: 'next' } });
  expect(errors(exhausted)).toContain('run-absent');
  expect(replay(exhausted, 'missing', 'exhausted', 'ok').last.absent).toEqual([file]);
  const guarded = read(files([check, { ...done('flow-fetch'), when: stored }], { 'flow-lookup': lookup, 'flow-fetch': lookup }, { init: stored }));
  expect(errors(guarded)).toContain('run-absent');
  const repair = read(files([check, { ...done('flow-make'), when: stored }], {
    'flow-lookup': lookup, 'flow-make': { ...grant, at: app, create: { [table]: [file] } },
  }, { init: stored }));
  expect(errors(repair)).toEqual(['run-absent']);
  expect(replay(repair, 'missing', 'ok').last.taken?.where[file]).toBeUndefined();
});

test('create, deliberate initialization and incoming sends can supply a missing input. Rollback cannot', () => {
  const run = (producer: object, route: string = 'done') => read(files([check, { flow: 'flow-produce', on: { failed: route } }, done('flow-use')], {
    'flow-lookup': lookup, 'flow-use': use, 'flow-produce': { name: 'Produce', at: app, outcomes: { ok: { name: 'Ready' }, failed: { name: 'Rollback' } }, ...producer },
    'connection-incoming': { from: api, to: app, data: file },
  }, { init: stored }));
  for (const producer of [
    { create: { [table]: [file] } },
    { update: { [table]: [file] }, outcomes: { ok: { name: 'Ready', set: stored }, failed: { name: 'No' } } },
    { outcomes: { ok: { name: 'Ready', set: stored }, failed: { name: 'No' } } },
    { at: api, send: { 'connection-incoming': [file] } },
  ]) {
    const model = run(producer);
    expect(errors(model)).toEqual([]);
    expect(replay(model, 'missing', 'ok', 'ok').last.where[file]).toContain(app);
  }
  expect(errors(run({ create: { [table]: [file] } }, 'next'))).toContain('run-absent');
});

test('different pending calls and misses survive merging otherwise equal configurations', () => {
  const send = { ...get('later'), outcomes: { ok: { name: 'Open', reply: 'later' }, 'ok-sent': { name: 'Notify' } } };
  const model = read(files(['flow-get', answer], {
    'flow-get': send, 'flow-return': { ...sendBack, reply: { [link]: [] } }, 'rule-body': permission,
  }));
  expect(errors(model)).toContain('run-no-call');
  expect(model.rulings?.['rule-body'].state).toBe('not-judged');
  expect(replay(model, 'ok', 'ok').last.callFault).toBeUndefined();
  expect(replay(model, 'ok-sent', 'ok').last.callFault).toBe('run-no-call');
  expect(trace(model, scenario, { case: 1, took: ['ok-sent', 'ok'] })).toMatchObject({ steps: [{}, { callFault: 'run-no-call' }] });
  // The consumer sees identical facts and locations. Only one branch tried the read.
  const found = { 'data-lookup': { result: 'found' } };
  const branches = read(files([{ flow: 'flow-first', on: { ignored: 'next' } }, { ...check, when: found }, done('flow-use')], {
    'flow-first': { name: 'Start', at: app, outcomes: { ignored: { name: 'Skip', set: missing }, ok: { name: 'Check', set: found } } },
    'flow-lookup': lookup,
    'flow-use': { name: 'Use', at: app, send: { [link]: [file] } },
  }));
  expect(errors(branches)).toContain('run-absent');
  expect(replay(branches, 'ignored', 'ok').last.absent).toEqual([]);
  expect(replay(branches, 'ok', 'missing', 'ok').last.absent).toEqual([file]);
});

test('a hidden call can open a reply in its caller. Truncation checks the attempt and consumes the permission', () => {
  const records = {
    'scenario-request': { name: 'Ask', hidden: true, steps: [{ flow: 'flow-get', on: { ok: 'accepted', timeout: 'failed' } }], ends: { accepted: { name: 'Accepted' }, failed: { name: 'Failed' } } },
    'flow-get': get('later'), 'flow-produce': grant, 'flow-return': sendBack, 'flow-use': use, 'rule-body': permission,
  };
  const request = { scenario: 'scenario-request', on: { accepted: 'next', failed: 'done' } };
  const model = read(files([request, 'flow-produce', answer], records));
  expect(errors(model)).toEqual([]);
  const failed = replay(model, 'ok', 'ok', 'truncated');
  expect(failed.last.checks?.[0]).toMatchObject({ verdict: 'holds', moment: 'entry', acts: [{ verb: 'reply', target: app }] });
  expect(failed.last.taken?.where[file]).toEqual([api]);
  expect(failed.events.find((e) => e.kind === 'result' && e.outcome === 'truncated')).toMatchObject({ operations: [{ verb: 'reply', target: app, applied: false }] });
  expect(replay(model, 'ok', 'ok', 'ok').last.taken?.where[file]).toEqual([api, app]);
  const streamAgain = read(files([request, 'flow-produce', { ...answer, id: 'first', on: { truncated: 'next' } }, { ...answer, id: 'second' }], records));
  expect(errors(streamAgain)).toContain('run-no-call');
  const unsafe = read(files([request, 'flow-produce', answer], { ...records, 'rule-body': { ...permission, must: { [file]: { status: 'saved' } } } }));
  expect(errors(unsafe)).toContain('rules/rule-body');
  expect(replay(unsafe, 'ok', 'ok', 'truncated').last.broken).toEqual(['rule-body']);
});

test('a deferred reply returns to the selected host, and overlapping calls never guess a receiver', () => {
  const worker = 'app-worker';
  const shared = 'component-shared';
  const records = {
    [worker]: { name: 'Worker', kind: 'worker', in: 'system-files' }, [shared]: { name: 'Client', in: [app, worker] },
    [link]: { ...connection, from: shared }, 'flow-get': { ...get('later'), at: shared },
    'flow-produce': grant, 'flow-return': sendBack,
    'rule-client': { ...permission, at: app, must: missing }, 'rule-worker': { ...permission, at: worker },
  };
  const first = { ...call, in: worker, id: 'first' };
  const base = read(files([first, 'flow-produce', answer], records));
  expect(errors(base)).toEqual([]);
  expect(replay(base, 'ok', 'ok', 'ok').last.taken?.where[file]).toEqual([api, worker]);
  expect(trace(base, scenario, { case: 1, took: ['ok', 'ok', 'ok'] })).toMatchObject({
    steps: [
      { actor: shared, host: worker, taken: { reply: 'later', operations: [{ verb: 'send', data: [] }] } },
      { kind: 'flow' },
      { receiver: worker, taken: { operations: [{ verb: 'reply', target: worker, data: [file] }] } },
    ],
  });
  expect(base.rulings?.['rule-worker']).toMatchObject({ state: 'holds', looked: 1 });
  for (const host of [app, worker]) {
    const double = read(files([first, { ...call, in: host, id: 'second' }, 'flow-produce', answer], records));
    expect(errors(double)).toContain('run-open-call');
    expect(replay(double, 'ok', 'ok', 'ok', 'ok').stops[host === worker ? 1 : 3].callFault).toBe('run-open-call');
  }
});

test('an immediate timeout cannot supply bytes. A save cannot certify its own receipt', () => {
  const receive = { ...get([file]), outcomes: { ...get([file]).outcomes, ok: { name: 'Received', reply: [file], set: stored } } };
  const flow = { name: 'Save', at: app, create: { [table]: [file] }, outcomes: { ok: { name: 'Stored', set: stored } } };
  const extra = {
    'flow-get': receive, 'flow-save': flow,
    'rule-before': { ...permission, by: 'create', at: table },
  };
  const valid = read(files([call, done('flow-save')], extra));
  expect(valid.rulings?.['rule-before']).toMatchObject({ state: 'holds', looked: 1 });
  const reroute = { ...call, on: { timeout: 'next' } };
  const invalid = read(files([reroute, done('flow-save')], extra));
  expect(errors(invalid)).toEqual(['rules/rule-before']);
  expect(replay(invalid, 'timeout', 'ok').last.broken).toEqual(['rule-before']);
  const consumer = read(files([reroute, done('flow-use')], { 'flow-get': receive, 'flow-use': use }, { init: stored }));
  expect(errors(consumer)).toEqual(['run-absent']);
  expect(replay(consumer, 'timeout', 'ok').last.absent).toEqual([file]);
});

test('validate only the selected set, and only after the actual reply. A local set cannot move remote Data', () => {
  const select = { name: 'Keep', at: app, outcomes: { ok: { name: 'Keep', set: stored }, ignored: { name: 'Ignore' } } };
  const run = (response: unknown) => read(files(['flow-produce', call, { flow: 'flow-keep', on: { ok: 'done', ignored: 'done' } }], {
    'flow-produce': grant, 'flow-get': get(response), 'flow-keep': select,
  }));
  const model = run([]);
  expect(errors(model)).toEqual(['run-absent']);
  expect(replay(model, 'ok', 'ok', 'ignored').last.absent).toEqual([]);
  expect(replay(model, 'ok', 'ok', 'ok').last.absent).toEqual([file]);
  expect(errors(run([file]))).toEqual([]);
  const third = read(files(['flow-produce', call, done('flow-use')], {
    'app-third': { in: 'system-files', name: 'Other', kind: 'service' },
    'flow-produce': { ...grant, at: 'app-third' }, 'flow-get': get([file]), 'flow-use': use,
  }));
  expect(replay(third, 'ok', 'ok', 'ok').stops[1].taken?.request).toEqual({ sent: true, responder: api, missing: [file] });
});

test('atomic writes are per connection. Widening a contract changes a capability rule alone', () => {
  const outbox = 'resource-outbox';
  const queue = 'connection-queue';
  const write = { name: 'Commit', at: app, update: { [table]: [file] }, create: { [queue]: ['data-url'] }, outcomes: { ok: { name: 'Saved' }, failed: { name: 'Rolled back' } } };
  const never = { name: 'No file in outbox', kind: 'place', at: outbox, data: file, never: true };
  const run = (allowed: string[], payload = ['data-url']) => read(files([{ flow: 'flow-save', on: { ok: 'done', failed: 'done' } }], {
    [outbox]: { name: 'Outbox', in: store, kind: 'queue' }, [queue]: { from: app, to: outbox, access: 'write', data: allowed },
    [table]: { from: app, to: 'resource-main', access: 'write', data: [file] },
    'resource-main': { name: 'Main', in: store, kind: 'table' },
    'flow-save': { ...write, create: { [queue]: payload } }, 'rule-capability': never, 'rule-action': { ...never, by: 'create' },
  }));
  const tight = run(['data-url']);
  expect(errors(tight)).toEqual([]);
  expect(errors(run(['data-url'], [file]))).toContain('flow-data');
  const wide = run(['data-url', file]);
  expect(errors(wide)).toEqual(['rules/rule-capability']);
  expect(wide.rulings?.['rule-capability'].breaks).toEqual([queue]);
  expect(wide.walks?.[scenario].journeys).toEqual(tight.walks?.[scenario].journeys);
  const success = replay(wide, 'ok').last.taken?.where;
  expect(success?.[file]).toEqual([app, 'resource-main']);
  expect(success?.['data-url']).toEqual([app, outbox]);
  const rollback = replay(wide, 'failed').last;
  expect(rollback.taken?.where).toEqual(rollback.where);
  expect(errors(run(['data-url', file], ['data-url', file]))).toContain('rules/rule-action');
});

test('one store connection can delete a pending object, update a request and leave its copy alone', () => {
  const records = files(['flow-stage', done('flow-finish')], {
    [table]: { from: app, to: store, access: 'read-write', data: [file, 'data-url', 'data-lookup'] },
    'flow-stage': { name: 'Stage', at: app, create: { [table]: [file, 'data-url'] } },
    'flow-finish': { name: 'Finish', at: app, update: { [table]: ['data-lookup'] }, delete: { [table]: ['data-url'] } },
  });
  const model = read(records);
  expect(errors(model)).toEqual([]);
  expect(replay(model, 'ok', 'ok').last.taken?.where).toEqual({ [file]: [app, store], 'data-lookup': [app, store], 'data-url': [app] });
});

test('guarded saves commit only eligible notifications. Failed saves never queue anything', () => {
  const branches = ['kept', 'pending', 'skipped', 'eligible', 'expired', 'absent'];
  const ids = ['kept', 'pending', 'skipped', 'eligible', 'quiet'];
  const tag = (mode: string | string[]) => ({ 'data-grant': { mode } });
  const records: Files = {
    'data-grant': { name: 'Eligibility', states: { mode: branches } },
    'connection-queue': { from: app, to: 'resource-events', access: 'write', data: 'data-url' },
    'resource-events': { name: 'Events', kind: 'queue', in: store },
  };
  const steps = ids.map((id) => {
    const flow = `flow-save-${id}`;
    const quiet = id === 'quiet';
    records[flow] = { name: id, at: app, create: { [table]: [file], ...(!quiet && { 'connection-queue': ['data-url'] }) }, outcomes: { ok: { name: 'Saved' }, failed: { name: 'Rolled back' } } };
    return { flow, when: tag(quiet ? ['expired', 'absent'] : id), on: { ok: 'done', failed: 'done' } };
  });
  const model = read(files(steps, records, { init: tag(branches) }));
  expect(errors(model)).toEqual([]);
  const c = courseIn(model, scenario);
  expect(c.starts).toHaveLength(6);
  for (const [index, start] of c.starts.entries()) for (const outcome of ['ok', 'failed']) {
    const stops = follow(c, index, [outcome]).stops.filter((s): s is Entered => 'choices' in s);
    expect(stops).toHaveLength(1);
    const where = stops[0].taken!.where;
    expect(where[file]?.includes(store)).toBe(outcome === 'ok');
    expect(where['data-url']?.includes('resource-events') ?? false).toBe(outcome === 'ok' && !['expired', 'absent'].includes(start.facts['data-grant.mode']));
  }
});

test('map keys and reply lists participate in the catalogue, renames, removal and open changes', () => {
  const records = files([{ ...call, on: { ok: 'done', timeout: 'done' } }], {
    'flow-get': get([file]),
    'change-update': { name: 'Return a URL', prompt: 'Switch responses.', update: { 'flows/flow-get': { send: { [link]: [file] }, outcomes: get(['data-url']).outcomes } } },
  });
  const input = sources(records);
  expect(catalogueOf(readModel(input).records).flowsOn(link).map((r) => r.id)).toEqual(['flow-get']);
  for (const id of [link, file]) expect(removeRecords(input, [id])).toHaveProperty('refusals');
  const renamed = renameRecords(input, [{ old: link, new: 'connection-fetch' }, { old: file, new: 'data-body' }]);
  if ('refusals' in renamed) throw Error(renamed.refusals.join('\n'));
  expect(renamed.files.map((f) => f.text).join('')).not.toMatch(/connection-get|data-file\b/);
  const model = readModel(renamed.files);
  expect(errors(model)).toEqual([]);
  const move = model.laid?.[0].walks[scenario].journeys.find((j) => j.moves[0].outcome === 'ok')?.moves[0];
  expect(move?.where).toEqual({ 'data-body': [app, api], 'data-url': [api, app] });
});

test.each([
  ['remove immediate', get([file]), get(undefined)],
  ['narrow immediate', get([file, 'data-url']), get([file])],
  ['move reply', get([file]), { ...get(undefined), outcomes: { ...get(undefined).outcomes, 'ok-other': { name: 'Other', reply: [file] } } }],
  ['drop deferred permission', get('later'), get([])],
  ['drop deferred operation', sendBack, { ...sendBack, reply: null }],
  ['remove deferred payload', sendBack, { ...sendBack, reply: { [link]: [] } }],
  ['remove write payload', { name: 'Save', at: app, create: { [table]: [file, 'data-url'] } }, { name: 'Save', at: app, create: { [table]: [file] } }],
] as const)('%s warns in a proposal, apply and --against', (_, before, after) => {
  const flow = 'flow-operation';
  const records = files([done('flow-idle')], { 'flow-idle': { name: 'Idle', at: app }, [flow]: before });
  const update = { [`flows/${flow}`]: after };
  const input = sources({ ...records, 'change-edit': marked(records, { name: 'Edit', prompt: 'Edit the flow.', update }) });
  const applied = applyChange(input, 'change-edit');
  if ('refusals' in applied) throw Error(applied.refusals.join(' ') + JSON.stringify(applied.faults));
  expect(applied.warnings.filter((p) => p.rule === 'change-operation')).toHaveLength(1);
  const comparison = readModel(sources({ ...records, [flow]: Object.fromEntries(Object.entries(after).filter(([, value]) => value !== null)) }), { folder: 'base', files: sources(records) });
  expect(comparison.problems.filter((p) => p.rule === 'change-operation')).toHaveLength(1);
});

test('a later or skipped read cannot suppress local creation. A refetch sees the saved copy', () => {
  const found = { 'data-lookup': { result: 'found' } };
  const flow = { name: 'Create', at: app, create: { [table]: [file] }, outcomes: { ok: { name: 'Created', set: stored } } };
  const records = files([
    { ...check, id: 'existing', when: found },
    'flow-create',
    { ...check, id: 'reload', on: { ok: 'done', missing: 'done' } },
  ], { 'flow-create': flow, 'flow-lookup': lookup }, { init: missing });
  const model = read(records);
  expect(errors(model)).toEqual([]);
  const path = replay(model, 'ok', 'ok');
  expect(path.stops[0].taken?.where[file]).toEqual([app, store]);
  expect(path.last.where[file]).toEqual([app, store]);
  expect(path.last.taken?.where[file]).toEqual([app, store]);
});

test('refusing with no body closes the call, so the client can ask again on the same connection', () => {
  const request = { ...call, id: 'first' };
  const refuse = { name: 'Refuse', at: api, reply: { [link]: [] } };
  const records = { 'flow-get': get('later'), 'flow-refuse': refuse, 'flow-return': sendBack, 'flow-make': grant };
  const retry = read(files([request, 'flow-refuse', { ...call, id: 'second' }, 'flow-make', answer], records));
  expect(errors(retry)).toEqual([]);
  const result = replay(retry, 'ok', 'ok', 'ok', 'ok', 'ok');
  expect(result.stops[1].taken?.where).toEqual({});
  expect(result.last.taken?.where[file]).toEqual([api, app]);
  const duplicate = read(files([request, 'flow-refuse', 'flow-make', answer], records));
  expect(errors(duplicate)).toEqual(['run-no-call']);
  expect(replay(duplicate, 'ok', 'ok', 'ok', 'ok').last.callFault).toBe('run-no-call');
});

test('a failed second download preserves the old bytes. The phase check prevents analysing them again', () => {
  const phase = (value: string) => ({ 'data-download': { phase: value } });
  const run = (second: object[]) => read(files([
    { ...call, id: 'first' }, { flow: 'flow-use', id: 'analyse-first' }, ...second, { ...done('flow-use'), id: 'analyse-second' },
  ], {
    'data-download': { name: 'Download', states: { phase: ['received', 'analysed', 'failed'] } },
    'flow-get': { ...get([file]), outcomes: {
      ok: { name: 'Received', reply: [file], set: { ...stored, ...phase('received') } }, timeout: { name: 'No answer', set: phase('failed') },
    } },
    'flow-use': { ...use, outcomes: { ok: { name: 'Analysed', when: { ...stored, ...phase('received') }, set: phase('analysed') } } },
  }));
  const model = run([{ ...call, id: 'second' }]);
  expect(errors(model)).toEqual([]);
  const ok = replay(model, 'ok', 'ok', 'ok', 'ok');
  expect(ok.last.taken?.where[file]).toEqual([api, app]);
  const timeout = run([{ ...call, id: 'second', on: { timeout: 'next' } }]);
  const stale = replay(timeout, 'ok', 'ok', 'timeout').last;
  expect(stale.where[file]).toEqual([api, app]);
  expect(stale.choices[0].offered).toBe(false);
  for (const invalid of [timeout, run([])]) {
    const failure = invalid.problems.find((p) => p.rule === 'run-no-outcome');
    expect(failure?.message).toContain('analyse-second');
    expect(errors(invalid)).not.toContain('run-absent');
  }
});

test('an external system can receive a response. A person can initiate a request without a location', () => {
  for (const actor of ['system-external', 'person-reader']) {
    const external = actor === 'system-external';
    const send = { ...get(external ? [file] : undefined), at: actor, send: { [link]: ['data-url'] } };
    const model = read(files([{ ...call, on: { ok: 'done', timeout: 'done' } }], {
      [actor]: { name: 'Reader', ...(external && { external: true }) },
      [link]: { ...connection, from: actor }, 'flow-get': send,
    }));
    expect(errors(model)).toEqual([]);
    const success = replay(model, 'ok').last.taken!.where;
    expect(success['data-url']).toEqual(external ? [actor, api] : [api]);
    expect(success[file]).toEqual(external ? [api, actor] : undefined);
  }
});

test('static reply prohibitions distinguish an allowed return from a declared operation, even on an unused flow', () => {
  const forbid = { name: 'Never return the body', kind: 'place', data: file, at: app, by: 'reply', never: true };
  const study = (flow: Record<string, unknown>) => read(files([done('flow-idle')], {
    'flow-idle': { at: app, name: 'Start' }, 'flow-example': flow,
    'rule-body': forbid, 'rule-capability': { ...forbid, at: link, by: undefined },
  }));
  for (const flow of [get(undefined), get('later'), get(['data-url'])]) {
    const model = study(flow);
    expect(model.rulings?.['rule-body'].state).toBe('holds');
    expect(model.rulings?.['rule-capability'].breaks).toEqual([link]);
  }
  for (const flow of [get([file]), sendBack])
    expect(study(flow).rulings?.['rule-body'].breaks).toEqual(['flow-example']);
});

test('changing the caller redirects the return, while widening the contract changes no payload', () => {
  for (const operation of [get([file]), sendBack]) {
    const before = files([done('flow-idle')], {
      'flow-idle': { at: app, name: 'Start' }, 'flow-example': operation,
      'app-other': { name: 'Other', kind: 'browser', in: 'system-files' },
    });
    const connectionPath = `connections/${link}`;
    const modify = (edit: object) => {
      const proposed = read({ ...before, 'change-edit': { name: 'Edit', prompt: 'Edit.', update: { [connectionPath]: edit } } });
      const compared = readModel(sources({ ...before, [link]: { ...connection, ...edit } }), { folder: 'base', files: sources(before) });
      return [proposed, compared].map((m) => m.problems.filter((p) => p.rule === 'change-operation'));
    };
    expect(modify({ data: [...connection.data, 'data-lookup'] })).toEqual([[], []]);
    const [proposal, against] = modify({ from: 'app-other' });
    expect(proposal).toMatchObject([{ record: 'change-edit', field: 'update' }]);
    expect(against).toMatchObject([{ record: link, field: 'from' }]);
  }
});

test('a timeout or refusal cannot set a fact held only at the API, even when another result replies with it', () => {
  const saved = { [file]: { status: 'saved' } };
  const run = (set: object) => read(files(['flow-produce', { ...call, on: { ok: 'done', timeout: 'done', 'ok-refused': 'done' } }], {
    'flow-produce': grant,
    'flow-get': { ...get([file]), outcomes: {
      ok: { name: 'Received', reply: [file], set: saved },
      timeout: { name: 'Timed out', set }, 'ok-refused': { name: 'Refused', set },
    } },
    'rule-before': { name: 'Save only stored files', kind: 'state', change: { [file]: 'status' }, to: 'saved', must: stored },
  }));
  const local = run(missing);
  expect(replay(run(stored), 'ok', 'timeout').events.at(-2)).toMatchObject({ sets: [] });
  const remote = run({ ...saved, ...missing });
  expect(errors(local)).toEqual([]);
  expect(errors(remote)).toContain('run-absent');
  const received = replay(remote, 'ok', 'ok').last;
  expect(received.taken?.facts['data-file.status']).toBe('saved');
  expect(received.taken?.checks).toMatchObject([{ id: 'rule-before', verdict: 'holds' }]);
  for (const result of ['timeout', 'ok-refused']) {
    const { last, events } = replay(remote, 'ok', result);
    expect(last.absent).toEqual([file]);
    expect(last.taken?.where[file]).toEqual([api]);
    expect(last.taken?.facts).toMatchObject({ 'data-file.status': 'stored', 'data-lookup.result': 'missing' });
    expect(last.taken?.checks).toBeUndefined();
    expect(events.at(-2)).toMatchObject({ kind: 'result', sets: [{ fact: 'data-lookup.result' }] });
    expect(replay(local, 'ok', result).last.absent).toEqual([]);
    const move = remote.walks?.[scenario].journeys.find((j) => j.moves.at(-1)?.outcome === result)?.moves.at(-1);
    expect(move?.facts).toEqual(last.taken?.facts);
  }
});

test('a read still supplies its Data when an unrelated assignment prevents a write on the same connection', () => {
  const model = read(files(['flow-note', { flow: 'flow-lookup', on: { ok: 'done', failed: 'done' } }], {
    'flow-note': { name: 'Note', at: api, outcomes: { ok: { name: 'Noted', set: missing } } },
    'flow-lookup': { ...lookup, update: { [table]: [file] }, outcomes: {
      ok: { name: 'Found', set: { ...stored, 'data-lookup': { result: 'found' } } }, failed: { name: 'Rolled back' },
    } },
  }));
  expect(errors(model)).toEqual(['run-absent']);
  const took = ['ok', 'ok'];
  const result = trace(model, scenario, { case: 1, took });
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  expect(result.steps[1]).toMatchObject({
    absent: ['data-lookup'],
    taken: { where: { [file]: [app], 'data-lookup': [api] }, sets: [{ fact: 'data-file.status', to: 'stored' }], operations: [
      { verb: 'read', connection: table, data: [file], applied: true },
      { verb: 'update', connection: table, data: [file], applied: false },
    ] },
  });
  expect(traceLines(result)).toContain('    One transaction, no order implied');
  expect(traceLines(result)).toContain(`      read [${file}] over ${table} at ${store}`);
  expect(traceLines(result)).toContain(`      update [${file}] over ${table} at ${store} did not commit`);
  const { c, path } = replay(model, ...took);
  const stand = standOf(path, { start: 0, taken: took });
  const moments = momentsOf(c, path, stand, path.start);
  expect(moments.now.looks).toContainEqual({ data: file, store, look: 'read', step: 1 });
  const panel = pathFacts(catalogueOf(model.records), { course: c, path, stand, start: path.start, ...moments }, factsOf(c));
  expect(panel.entries?.find((entry) => entry.data === file)?.kept[0].did).toBe('only read · Step 2 · update not committed · Step 2');
  const rollback = replay(model, 'ok', 'failed');
  expect(rollback.last.taken?.where[file]).toBeUndefined();
  expect(rollback.events.at(-2)).toMatchObject({ operations: [{ verb: 'read', applied: false }, { verb: 'update', applied: false }] });
});

test('read delivery is recorded separately for each connection in a store', () => {
  const model = read(files(['flow-note', done('flow-lookup')], {
    'flow-note': { name: 'Note', at: api, outcomes: { ok: { name: 'Noted', set: missing } } },
    'resource-log': { name: 'Log', kind: 'table', in: store },
    'connection-log': { from: app, to: 'resource-log', access: 'read', data: ['data-lookup'] },
    'flow-lookup': { name: 'Find', at: app, read: { [table]: [file], 'connection-log': ['data-lookup'] } },
  }));
  expect(errors(model)).toEqual(['run-absent']);
  const { last, events } = replay(model, 'ok', 'ok');
  expect(last.taken?.where).toEqual({ [file]: [app], 'data-lookup': [api] });
  expect(events.at(-2)).toMatchObject({ operations: [
    { verb: 'read', connection: table, applied: true },
    { verb: 'read', connection: 'connection-log', applied: false },
  ] });
});

test('trace names the items that arrived in a partial read or reply', () => {
  const body = [file, 'data-url'];
  const respond = { ...sendBack, reply: { [link]: body } };
  const deferred = read(files([call, 'flow-produce', answer], {
    'flow-get': get('later'), 'flow-produce': grant, 'flow-return': respond,
  }));
  const fromStore = read(files(['flow-produce', done('flow-read')], {
    'flow-produce': grant, 'flow-read': { name: 'Read', at: app, read: { [table]: body } },
  }));
  // The client has a copy of the file already. The responder can only supply the URL.
  const inline = read(files(['flow-produce', { ...call, on: { ok: 'done', timeout: 'done' } }], {
    'flow-produce': { ...grant, at: app }, 'flow-get': get(body),
  }));
  for (const [model, took, operation, received, missing] of [
    [deferred, ['ok', 'ok', 'ok'], `reply [${file}, data-url] over ${link} to ${app}`, file, 'data-url'],
    [fromStore, ['ok', 'ok'], `read [${file}, data-url] over ${table} at ${store}`, 'data-url', file],
    [inline, ['ok', 'ok'], `reply [${file}, data-url] over ${link} to ${app}`, 'data-url', file],
  ] as const) {
    expect(errors(model)).toEqual(['run-absent']);
    const result = trace(model, scenario, { case: 1, took: [...took] });
    if (!('show' in result)) throw new Error(JSON.stringify(result));
    const last = result.steps.at(-1)!;
    if (last.kind !== 'flow') throw new Error('Expected a flow');
    expect(last.taken?.operations.at(-1)).toMatchObject({ applied: false, data: body });
    expect(last.taken?.where[received]).toContain(app);
    expect(traceLines(result)).toContain(`    ${operation} · partially delivered · received [${received}] · missing [${missing}]`);
  }
  // Neither an interrupted reply nor a reply without a caller delivers the available file.
  const noCall = read(files(['flow-produce', answer], { 'flow-produce': grant, 'flow-return': respond }));
  for (const [model, took] of [
    [deferred, ['ok', 'ok', 'truncated']],
    [noCall, ['ok', 'ok']],
  ] as const) {
    const result = trace(model, scenario, { case: 1, took: [...took] });
    if (!('show' in result)) throw new Error(JSON.stringify(result));
    expect(traceLines(result)).toContain(`    reply [${file}, data-url] over ${link} to ${app} not delivered`);
  }
});

test('a delivered reply stays delivered when a separate assignment on that outcome fails', () => {
  const model = read(files([call, 'flow-produce', answer], {
    'flow-get': { ...get('later'), outcomes: { ...get('later').outcomes, ok: { name: 'Requested', reply: 'later', set: missing } } },
    'flow-produce': grant,
    'flow-return': { ...sendBack, outcomes: { ...sendBack.outcomes, ok: { name: 'Returned', set: { 'data-lookup': { result: 'found' } } } } },
  }));
  expect(errors(model)).toEqual(['run-absent']);
  const result = trace(model, scenario, { case: 1, took: ['ok', 'ok', 'ok'] });
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  expect(result.steps[2]).toMatchObject({
    absent: ['data-lookup'], where: { [file]: [api] },
    taken: { where: { [file]: [api, app] }, sets: [], operations: [{ verb: 'reply', target: app, data: [file], applied: true }] },
  });
  expect(traceLines(result)).toContain(`    reply [${file}] over ${link} to ${app}`);
});

test('a deferred reply can test an unrelated local observation but must already hold its body', () => {
  const run = (payload: string[]) => read(files([call, done('flow-return')], {
    'flow-get': get('later'),
    'flow-return': { ...sendBack, reply: { [link]: payload }, outcomes: {
      ok: { name: 'Answered', when: { 'data-lookup': { result: 'unset' } } },
    } },
  }));
  const empty = run([]);
  expect(errors(empty)).toEqual([]);
  expect(replay(empty, 'ok', 'ok').last.where).toEqual({ 'data-lookup': [api] });
  expect(replay(empty, 'ok', 'ok').events.at(-2)).toMatchObject({ operations: [{ verb: 'reply', applied: true }] });
  const body = run([file]);
  expect(errors(body)).toEqual(['run-absent']);
  expect(replay(body, 'ok', 'ok').last.absent).toEqual([file]);
  expect(replay(body, 'ok', 'ok').events.at(-2)).toMatchObject({ operations: [{ verb: 'reply', applied: false }] });
});

test('a missing inline reply belongs to the responder and result, while its request still arrived', () => {
  const run = (holder: string) => read(files(['flow-produce', { ...call, on: { ok: 'done', timeout: 'done' } }], {
    'app-third': { in: 'system-files', name: 'Third', kind: 'service' },
    'flow-produce': { ...grant, at: holder },
    'flow-get': { ...get([file]), send: { [link]: ['data-url'] } },
  }));
  const answered = run(api);
  expect(errors(answered)).toEqual([]);
  expect(replay(answered, 'ok', 'ok').events.at(-2)).toMatchObject({ operations: [{ applied: true }, { applied: true }] });
  for (const holder of [app, 'app-third']) {
    const model = run(holder);
    const fault = model.problems.find((p) => p.rule === 'run-absent');
    expect(fault).toMatchObject({ record: scenario, field: 'steps' });
    for (const word of ['flow-get', 'ok', api, file, holder]) expect(fault?.message).toContain(word);
    const { c, path, last, events } = replay(model, 'ok', 'ok');
    expect(last.absent).toEqual([]);
    expect(last.taken?.where).toEqual({ [file]: [holder], 'data-url': [app, api] });
    expect(trace(model, scenario, { case: 1, took: ['ok', 'ok'] })).toMatchObject({
      steps: [{}, { taken: {
        reply: [file], request: { sent: true, responder: api, missing: [file] },
        operations: [{ verb: 'send', applied: true }, { verb: 'reply', applied: false }],
      } }],
    });
    expect(events.at(-3)).toMatchObject({ kind: 'entry', tests: [] });
    expect(events.at(-2)).toMatchObject({
      kind: 'result', outcome: 'ok',
      tests: [{ kind: 'absent', data: file, part: api, places: [holder] }],
      operations: [{ verb: 'send', applied: true }, { verb: 'reply', applied: false }],
    });
    const cat = catalogueOf(model.records);
    const stand = standOf(path, { start: 0, taken: ['ok', 'ok'], at: 2 });
    const panel = pathFacts(cat, { course: c, path, stand, start: path.start, ...momentsOf(c, path, stand, path.start) }, factsOf(c));
    expect(panel.evidence?.[0].title).toBe('Chosen here · after entry');
    expect(panel.evidence?.[0].rows[0].details).toEqual(expect.arrayContaining(['Sent to API', 'Attempted reply at Client · no confirmed receipt']));
    expect(panel.evidence?.[0].rows[1].title).toContain('ok · File missing at API');
    expect(issuesOf(c, cat, path)).toEqual([expect.stringContaining('ok · File missing at API')]);
    expect(replay(model, 'ok', 'timeout').events.at(-2)).toMatchObject({ tests: [], operations: [{ verb: 'send', applied: false }] });
  }
});

test('an unavailable request body cannot bring back a file or open a deferred call', () => {
  const request = { ...get([file]), send: { [link]: ['data-url'] } };
  const makeUrl = { name: 'Create a URL', at: api, outcomes: { ok: { name: 'Ready', set: { 'data-url': { status: 'ready' } } } } };
  const setup = { 'data-url': { name: 'Location', states: { status: ['ready'] } }, 'flow-url': makeUrl };
  const immediate = read(files(['flow-url', call, done('flow-use')], { ...setup, 'flow-get': request, 'flow-use': use }));
  const { events, stops, last } = replay(immediate, 'ok', 'ok');
  expect(stops[1].absent).toEqual(['data-url']);
  expect(stops[1].taken?.where).toEqual({ 'data-url': [api] });
  expect(events.find((e) => e.kind === 'result' && e.step === 1)).toMatchObject({
    operations: [{ verb: 'send', applied: false }, { verb: 'reply', applied: false }],
  });
  expect(last.absent).toEqual([file]);
  const deferred = read(files(['flow-url', call, answer], {
    ...setup, 'flow-get': { ...get('later'), send: request.send }, 'flow-return': { ...sendBack, reply: { [link]: [] } },
  }));
  expect(replay(deferred, 'ok', 'ok', 'ok').last.callFault).toBe('run-no-call');
});

test('even an unused reply requires a caller that can actually send', () => {
  const run = (external: boolean) => read(files([done('flow-idle')], {
    'flow-idle': { at: app, name: 'Idle' },
    'system-caller': { name: 'Caller', ...(external && { external: true }) },
    [link]: { ...connection, from: 'system-caller' }, 'flow-return': sendBack,
  }));
  expect(errors(run(true))).toEqual([]);
  expect(run(false).problems.filter((p) => p.severity === 'error')).toMatchObject([
    { rule: 'flow-verb', record: 'flow-return', field: 'reply' },
  ]);
});

test('only an open pair at a declared root ending gets a replayable unanswered notice', () => {
  const request = get('later');
  const model = read(files([done('flow-get')], { 'flow-get': request }));
  const notices = model.problems.filter(p => p.rule === 'run-unanswered');
  expect(notices).toMatchObject([{ severity: 'info', message: expect.stringMatching(/done.*app-client.*connection-get/), fix: expect.stringContaining('flow-get'), examples: [{ took: ['ok'], ending: 'done' }] }]);
  const opened = { connection: link, host: app, opener: 'flow-get' };
  const path = read(files([call, 'flow-produce', answer], { 'flow-get': request, 'flow-produce': grant, 'flow-return': sendBack }));
  expect(path.problems.some(p => p.rule === 'run-unanswered')).toBe(false);
  const { stops } = replay(path, 'ok', 'ok', 'truncated');
  expect(stops[0].taken?.delivery?.opened).toEqual([opened]);
  expect(stops[2].taken?.delivery).toMatchObject({ closed: [opened], missed: [{ host: app, data: file }] });
  for (const step of ['flow-get', done('flow-get')]) {
    const control = read(files([step], { 'flow-get': typeof step === 'string' ? request : get([]) }));
    expect(control.problems.some(p => p.rule === 'run-unanswered')).toBe(false);
  }
});

test('an absent input distinguishes an empty read, a failed read and a reply body created too late', () => {
  const miss = read(files([{ flow: 'flow-lookup', on: { missing: 'next', ok: 'done' } }, done('flow-use')], { 'flow-lookup': lookup, 'flow-use': use }));
  expect(miss.problems.find(p => p.rule === 'run-absent')?.fix).toMatch(/flow-lookup.*missing.*connection-table.*data-file.*app-client/);
  const absent = read(files([call, answer], { 'flow-get': get('later'), 'flow-return': { ...sendBack, outcomes: { ok: { name: 'Ready', set: stored }, truncated: { name: 'Interrupted' } } } }));
  expect(absent.problems.find(p => p.rule === 'run-absent')?.fix).toContain('on entry');
  const result = trace(absent, scenario, { case: 1, took: ['ok', 'ok'] });
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  expect(traceLines(result).join(' ')).toContain('skipped assignment data-file.status');
});

test('a sibling uses the host copy and identifies the declared owner without adding a graph edge', () => {
  const receive = 'component-receive';
  const save = 'component-save';
  const body = files([call, done('flow-save')], {
    [receive]: { name: 'Receive', in: api }, [save]: { name: 'Save', in: api },
    [link]: { ...connection, to: receive }, [table]: { from: receive, to: store, access: 'write', data: file },
    'flow-get': { ...get(undefined), send: { [link]: [file] } },
    'flow-save': { name: 'Save', at: save, create: { [table]: [file] } },
  });
  const result = trace(read(body), scenario, { case: 1, took: ['ok','ok'] });
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  expect(result.steps[1]).toMatchObject({ actor: save, host: api, handoffs: [{ data: file, from: receive }], taken: { operations: [{ owner: receive }] } });
  expect(traceLines(result).join(' ')).toContain('connection-table declared at component-receive');
});

test('an unrelated read never masks a producer at the wrong host or an undeliverable reply', () => {
  const unrelated = { ...use, read: { [table]: ['data-url'] } };
  const wrong = read(files(['flow-produce', done('flow-use')], {
    'flow-produce': grant, 'flow-use': unrelated,
    [table]: { from: app, to: store, access: 'read', data: ['data-url'] },
  }));
  expect(wrong.problems.find(p => p.rule === 'run-absent')?.fix).toMatch(/flow-produce.*app-api.*flow-use.*app-client/);
  const late = read(files([call, { flow: 'flow-return', on: { 'ok-found': 'next' } }, done('flow-use')], {
    'flow-get': get('later'), 'flow-use': unrelated,
    'flow-return': { ...sendBack, outcomes: { 'ok-found': { name: 'Ready', set: stored } } },
  }));
  const mend = late.problems.find(p => p.rule === 'run-absent' && p.message.includes('flow-use'))?.fix;
  expect(mend).toMatch(/flow-return.*app-api.*data-file.*on entry.*connection-get.*app-client/);
  expect(mend).not.toMatch(/retry|connection-table/i);
});

test('one unanswered notice qualifies its opener and both examples retain their own call evidence', () => {
  const steps = ['stored', 'saved'].map(status => ({ id: 'try-' + status, scenario: 'scenario-call', when: { [file]: { status } }, on: { asked: 'done' } }));
  const model = read(files(steps, {
    'flow-get': get('later'),
    'scenario-call': { name: 'Call', hidden: true, steps: [{ flow: 'flow-get', on: { ok: 'asked', timeout: 'review' } }], ends: { asked: { name: 'Asked' } } },
  }, { init: { [file]: { status: ['stored', 'saved'] } } }));
  const notices = model.problems.filter(p => p.rule === 'run-unanswered');
  expect(notices).toMatchObject([{ fix: expect.stringMatching(/try-stored.*first example/), examples: [{ case: 1 }, { case: 2 }] }]);
  for (const [i, name] of ['try-stored', 'try-saved'].entries()) {
    const path = trace(model, scenario, { case: i + 1, took: ['ok'] });
    if (!('show' in path)) throw new Error(JSON.stringify(path));
    expect(path.steps.find(step => step.kind === 'flow')).toMatchObject({ taken: { delivery: { opened: [{ opener: name + '/flow-get' }] } } });
  }
});

test('an open-call error suppresses unanswered notices for the cut root alone', () => {
  const model = read(files([call, { ...done('flow-get'), id: 'again' }], {
    'flow-get': get('later'),
    'scenario-clean': { name: 'Clean', feature: 'feature-files', steps: [done('flow-get')], ends: { done: { name: 'Done' } } },
  }));
  expect(errors(model)).toContain('run-open-call');
  expect(model.problems.filter(p => p.rule === 'run-unanswered')).toMatchObject([{ record: 'scenario-clean' }]);
  expect(replay(model, 'ok', 'ok').stops[0].taken?.delivery?.opened).toHaveLength(1);
});

test('a same-tag assignment is retained and a missed read points to the successful negative case', () => {
  const model = read(files([done('flow-produce')], { 'flow-produce': grant }, { init: stored }));
  const same = trace(model, scenario, { case: 1, took: ['ok'] });
  const missed = trace(read(files([check, done('flow-none')], { 'flow-lookup': lookup, 'flow-none': noFile })), scenario, { case: 1, took: ['missing', 'ok'] });
  if (!('show' in same && 'show' in missed)) throw new Error(JSON.stringify({ same, missed }));
  expect(traceLines(same).join(' ')).not.toContain('stored → stored');
  expect(traceLines(same).join(' ')).toContain('retained data-file.status=stored');
  expect(traceLines(missed).join(' ')).toContain('ok-empty');
});

test('a trigger arriving at a component explains a later sibling use in the same host', () => {
  const from = 'component-receive';
  const save = 'component-save';
  const model = read(files(['flow-receive', done('flow-save')], {
    [from]: { name: 'Receive', in: api }, [save]: { name: 'Save', in: api },
    [link]: { ...connection, to: from }, [table]: { from: from, to: store, access: 'write', data: file },
    'flow-receive': { name: 'Receive', at: from },
    'flow-save': { name: 'Save', at: save, create: { [table]: [file] } },
  }, { trigger: { name: 'Upload', over: link, data: [file] } }));
  const result = trace(model, scenario, { case: 1, took: ['ok','ok'] });
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  expect(result.steps[1]).toMatchObject({ actor: save, host: api, handoffs: [{ data: file, from }] });
  expect(traceLines(result).join(' ')).toContain('data-file reached component-receive and is shared in app-api');
});

test('a state rule points to a matching removed write only with comparison evidence', () => {
  const rule = { kind: 'state', name: 'First save', at: store, change: { [file]: 'status' }, to: 'stored', must: { [file]: { status: 'unset' } } };
  const before = files([done('flow-save')], { 'flow-save': { ...grant, at: app, create: { [table]: [file] } }, 'rule-save': rule });
  const after = { ...before, 'flow-save': { ...grant, at: app } };
  const getFix = (m: ModelRead) => m.problems.find(p => p.rule === 'rule-looks-at-nothing')?.fix;
  expect(getFix(read(after))).toContain(store);
  expect(getFix(read(after))).not.toContain('flow-save');
  expect(getFix(readModel(sources(after), { folder: 'base', files: sources(before) }))).toContain('flow-save.create.connection-table');
});

test('a failed attempt and an absent person action have the same delivery labels in JSON and text', () => {
  const who = 'person-user';
  for (const [outcome, delivery] of [['never', 'nothing sent'], ['timeout', 'delivery unconfirmed']]) {
    const model = read(files([{ flow: 'flow-get', on: { ok: 'done', [outcome]: 'done' } }], {
      [who]: { name: 'User' }, [link]: { ...connection, from: who },
      'flow-get': { name: 'Request', at: who, send: { [link]: [] }, outcomes: { ok: { name: 'Received' }, [outcome]: { name: 'Unavailable' } } },
    }));
    const result = trace(model, scenario, { case: 1, took: [outcome] });
    if (!('show' in result)) throw new Error(JSON.stringify(result));
    expect(result.steps[0]).toMatchObject({ taken: { request: { sent: false, delivery } } });
    expect(traceLines(result).join(' ')).toContain(delivery);
  }
});

test('outside an app checks both ends for a static permission and needs a store selector to observe the write', () => {
  const selector = { kind: 'place', outside: app, name: 'Files remain in the client', data: file };
  const make = (rule: object) => read(files([done('flow-save')], {
    'flow-save': { ...grant, at: app, create: { [table]: [file] } },
    'rule-stay': { ...selector, ...rule },
  }));
  expect(make({ never: true }).rulings?.['rule-stay']?.breaks).toContain(table);
  const walked = make({ must: stored });
  expect(walked.rulings?.['rule-stay']?.state).toBe('nothing');
  expect(walked.problems.find(p => p.rule === 'rule-looks-at-nothing')?.fix).toMatch(/outside.*app-client.*store or resource/);
  expect(make({ outside: undefined, at: store, must: stored }).rulings?.['rule-stay']?.state).toBe('holds');
});
