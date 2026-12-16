import { expect, test } from 'vitest';
import { applyChange } from '../src/model/apply.ts';
import { asItWouldBe } from '../src/model/diff.ts';
import { courseIn, follow } from '../src/model/follow.ts';
import { listLines } from '../src/model/list.ts';
import { changeMark } from '../src/model/mark.ts';
import { reviewProgress } from '../src/model/review.ts';
import { reviewDiagram, reviewTrace } from '../src/model/review-evidence.ts';
import { marked, enteringModel, read, recipe, sources } from './golden.ts';
import type { Files } from './golden.ts';
import { SIGNING } from './groups.ts';

const change = marked(enteringModel(), { name: 'Refunds', prompt: 'Clarify the refund.', update: { 'flows/flow-pay-back': { name: 'Refund the order' } } });
const note = { name: 'Refund window', severity: 'note', about: ['need'], finding: 'The refund has no time limit.' };
const question = { ...note, severity: 'question', recommendation: 'How long can the buyer claim a refund?' };
const block = { ...note, severity: 'block', recommendation: 'Enforce the agreed refund window.' };
const trace = { kind: 'trace' as const, scenario: 'scenario-refund', took: ['ok', 'ok', 'ok'], ending: 'refunded' };
const diagram = { kind: 'diagram', focus: ['app-shop'] };
const author = { by: 'author', say: 'Changed the limit.' };
const reviewer = { by: 'reviewer', say: 'Checked the window.' };
const person = { by: 'person', say: 'The buyer has 14 days.' };
const settled = { ...question, status: 'settled', comments: [person] };

type Fields = Record<string, unknown>;
function files(point: Fields, proposal: Fields = change, mark = changeMark(proposal)): Files {
  return { ...enteringModel(), 'change-refund': proposal, 'review-refund': { read: mark, points: { window: point } } };
}
const problems = (model: Files) => read(model).problems.filter((p) => p.file === 'reviews/review-refund.yaml');
const rules = (model: Files) => problems(model).map((p) => `${p.severity} ${p.rule}`).sort();
function progress(files: Files) {
  const model = read(files);
  return reviewProgress(model, model.records.find((r) => r.id === 'change-refund')!);
}
function summary(model: Files) {
  const applied = applyChange(sources(model), 'change-refund');
  if ('refusals' in applied) throw new Error(applied.refusals.join('\n'));
  return applied.said[0];
}

test('questions require a decision, which the person can give directly. The last speaker must match the status', () => {
  expect(problems(files(settled))).toEqual([]);
  expect(problems(files({ ...block, status: 'closed', comments: [reviewer] }))).toEqual([]);
  for (const point of [
    { ...note, severity: 'question' }, { ...question, status: 'closed', comments: [reviewer] },
    { ...settled, comments: [author] }, { ...block, status: 'settled', comments: [person] },
    { ...block, status: 'settled', comments: [author, reviewer] },
    { ...block, status: 'reopened', comments: [reviewer] }, { ...block, status: 'reopened', comments: [reviewer, author] },
    { ...block, status: 'closed', comments: [author] }, { ...block, status: 'fixed', comments: [reviewer] },
    { ...question, status: 'declined', comments: [person] },
  ]) expect(rules(files(point)), JSON.stringify(point)).toEqual(['error review-status']);
  for (const comment of ['Done.', { say: 'Done.' }, { by: 'agent', say: 'Done.' }, { by: 'person' }])
    expect(rules(files({ ...note, comments: [comment] }, { ...change, status: 'applied' }))).toContain('error review-status');
});

test('one question is advisory. Recording its answer in given needs another reading even with zero fixes', () => {
  const model = files(question);
  expect(listLines(read(model), { folders: ['changes'] })).toEqual({ lines: [`changes/change-refund  Refunds  the person: 1 question  ${changeMark(change)}`] });
  expect(summary(model)).toBe('Review: 1 question for the person.');
  const amended = { ...change, given: [person.say] };
  const behind = files(settled, amended, changeMark(change));
  expect(progress(behind)).toMatchObject({ clear: false, fixed: 0, behind: true, next: 'the second reading: review behind' });
  expect(summary(behind)).toBe('Review: another reading needed.');
  const current = files(settled, amended);
  expect(progress(current)).toMatchObject({ clear: true, complete: 1 });
  current['review-refund'] = { read: changeMark(amended), points: { window: settled, enforce: block, approval: question, limits: { ...note, status: 'fixed', comments: [author] } } };
  expect(progress(current)).toMatchObject({ clear: false, complete: 1, open: 1, questions: 1, fixed: 1 });
  expect(summary(current)).toBe('Review: 1 block open, 1 question for the person, 1 fixed and not read again.');
  expect(summary(files({ ...question, status: 'declined', comments: [author] }))).toBe('Review: 1 question for the person.');
});

test('a valid note needs no action. A missing address and an unreadable review are both invalid and neither prevents apply', () => {
  expect(progress(files(note))).toMatchObject({ clear: true, notes: 1 });
  for (const model of [files({ ...note, about: ['flows/flow-gone'] }), { ...files(note), 'review-refund': 'read: [\n' }]) {
    expect(progress(model)).toMatchObject({ clear: false, invalid: true });
    expect(listLines(read(model), { folders: ['changes'] })).toEqual({ lines: [expect.stringContaining('invalid review')] });
    expect(summary(model)).toContain('Review: invalid.');
  }
});

test('about and show become live again on reopening. Behind warns once for the reading and once for each broken reference', () => {
  const cited = { ...block, about: ['flows/flow-added#ok'], show: { ...trace, scenario: 'scenario-added' } };
  const original = { name: change.name, prompt: change.prompt, add: {
    'flows/flow-added': { at: 'app-shop', name: 'Start a refund' },
    'scenarios/scenario-added': { name: 'Refund', feature: 'feature-refund', steps: [{ flow: 'flow-added', on: { ok: 'refunded' } }], ends: { refunded: { name: 'Refunded.' } } },
  } };
  const point = { ...cited, show: { ...cited.show, took: ['ok'] } };
  expect(problems(files(point, original))).toEqual([]);
  expect(rules(files(point, change, changeMark(original)))).toEqual(['warning review-about', 'warning review-behind', 'warning review-show']);
  expect(rules(files({ ...note, show: trace }, change, 'deadbeef'))).toEqual(['warning review-behind']);
  for (const [status, comments] of [['fixed', [author]], ['declined', [author]], ['closed', [author, reviewer]], ['settled', [author, person]]])
    expect(problems(files({ ...point, status, comments }))).toEqual([]);
  expect(rules(files({ ...point, status: 'reopened', comments: [author, reviewer] }))).toEqual(['error review-about', 'error review-show']);
  for (const decision of [{ status: 'applied' }, { status: 'rejected', why: 'Too late.' }]) {
    const decided = { ...change, ...decision };
    expect(problems(files(point, decided))).toEqual([]);
    expect(rules(files({ ...point, show: { ...diagram, suggest: [] } }, decided))).toEqual(['error review-show']);
    expect(rules(files({ ...point, about: ['missing/address#'] }, decided))).toEqual(['error review-about']);
  }
});

test('malformed fragments are errors even in history, while missing targets with valid spelling are historical', () => {
  const decided = { ...change, status: 'applied' };
  const fixed = { ...block, status: 'fixed', comments: [author] };
  for (const address of ['flows/flow-gone#123', 'flows/flow-gone#off', 'flows/flow-gone#unset', 'flows/flow-gone#exhausted',
    'flows/flow-gone#' + 'a'.repeat(41), 'scenarios/scenario-gone#0bad', 'scenarios/scenario-gone#' + 'a'.repeat(41)]) {
    const about = [address];
    expect(rules(files({ ...note, about }, decided)), address).toEqual(['error review-about']);
    expect(rules(files({ ...fixed, about })), address).toEqual(['error review-about']);
    expect(rules(files({ ...note, about }, change, 'deadbeef')), address).toEqual(['error review-about', 'warning review-behind']);
  }
  // Implicit step IDs are record IDs and may be longer than a tag.
  const about = ['flows/flow-gone#' + 'a'.repeat(40), 'scenarios/scenario-gone#flow-' + 'a'.repeat(75), 'scenarios/scenario-gone#scenario-' + 'a'.repeat(71)];
  expect(problems(files({ ...fixed, about }))).toEqual([]);
  expect(problems(files({ ...note, about }, decided))).toEqual([]);
});

test('a trace replays every choice and its ending independently of the position on display', () => {
  for (const show of [trace, { ...trace, at: 0 }, { ...trace, at: 2 }, { ...trace, at: 4 }, { kind: 'trace', scenario: trace.scenario, took: ['ok'] }])
    expect(problems(files({ ...note, show }))).toEqual([]);
  for (const edit of [{ case: 0 }, { case: 2 }, { at: -1 }, { at: 5 }, { ending: 'refund-stuck', at: 1 }, { took: ['ok'] }, { took: ['ok', 'failed', 'ok'] }, { took: [...trace.took, 'ok'] }])
    expect(rules(files({ ...note, show: { ...trace, ...edit } })), JSON.stringify(edit)).toEqual(['error review-show']);
  const bad = files({ ...note, show: { ...trace, took: ['ok', 'unknown'] } });
  const problem = problems(bad)[0]!;
  expect(problem).toMatchObject({ rule: 'review-show', field: 'points', message: expect.stringContaining('Choice 2') });
  expect(sources(bad).find((f) => f.path === problem.file)!.text.split('\n')[problem.line - 1]).toContain('unknown');
});

test('before and after never substitute for each other. A broken change cannot invalidate a dependent address', () => {
  const remove = { name: change.name, prompt: change.prompt, remove: ['scenarios/scenario-refund'] };
  const cited = { ...note, about: ['scenarios/scenario-refund#flow-hold'] };
  expect(problems(files({ ...cited, show: { ...trace, model: 'before' } }, remove))).toEqual([]);
  expect(rules(files({ ...cited, show: trace }, remove))).toEqual(['error review-show']);
  const broken = { ...change, remove: ['apps/app-missing'] };
  const point = { ...note, about: ['flows/flow-proposed'], show: { ...trace, case: 8 } };
  expect(read(files(point, broken)).laid).toEqual([]);
  expect(problems(files(point, broken))).toEqual([]);
  expect(rules(files({ ...point, show: { ...point.show, model: 'before' } }, broken))).toEqual(['error review-show']);
});

test('a readable open change missing its prompt still checks independent Before evidence', () => {
  const missing = { name: change.name };
  const before = { ...note, show: { ...trace, model: 'before', case: 99 } };
  const model = files(before, missing);
  expect(read(model).problems.filter((p) => p.severity === 'error').map((p) => p.rule)).toEqual(['change-input', 'review-show']);
  expect(rules(files(before, missing, 'deadbeef'))).toEqual(['warning review-show']);
  expect(rules(files({ ...note, show: { ...diagram, model: 'before', focus: ['app-gone'] } }, missing))).toEqual(['error review-show']);
  expect(problems(files({ ...note, show: { ...trace, case: 99 } }, missing))).toEqual([]);
  expect(problems(files(before, { ...missing, status: 'applied' }))).toEqual([]);
  expect(problems({ ...model, 'change-refund': 'status: [\n' })).toEqual([]);
});

test('a malformed added scenario makes only its own evidence unavailable. Unrelated targets and Before are still checked', () => {
  const scenario = { feature: 'feature-refund', steps: [{ flow: 'flow-hold', on: { ok: 'done' } }], ends: { done: { name: 'Checked.' } } };
  const proposal = { ...change, add: { 'scenarios/scenario-check': scenario } };
  const show = { ...trace, scenario: 'scenario-check', took: ['ok'], ending: 'done' };
  const point = { ...note, about: ['scenarios/scenario-check#done'], show };
  const broken = files(point, proposal);
  const model = read(broken);
  expect(model.problems.filter((p) => p.severity === 'error').map((p) => p.rule)).toEqual(['scenario-name']);
  expect(progress(broken).invalid).toBe(false);
  expect(reviewTrace(asItWouldBe(model, 'change-refund')!, show)).toMatchObject({ unavailable: true });
  expect(rules(files({ ...point, show: { ...show, model: 'before' } }, proposal))).toEqual(['error review-show']);
  expect(rules(files({ ...point, about: [...point.about, 'flows/flow-missing'], show: { ...trace, case: 7 } }, proposal))).toEqual(['error review-about', 'error review-show']);
  const corrected = { ...change, add: { 'scenarios/scenario-check': { ...scenario, name: 'Check' } } };
  expect(problems(files(point, corrected))).toEqual([]);
  expect(rules(files({ ...point, show: { ...show, ending: 'other' } }, corrected))).toEqual(['error review-show']);
  expect(rules(files(point))).toEqual(['error review-about', 'error review-show']);
});

test('a malformed diagram subject does not hide an unrelated missing focus or a missing Before address', () => {
  const proposal = { ...change, add: { 'apps/app-returns': { in: 'system-shop', kind: 'service' } } };
  const point = { ...note, about: ['apps/app-returns'], show: { ...diagram, focus: ['app-returns'] } };
  expect(read(files(point, proposal)).problems.filter((p) => p.severity === 'error').map((p) => p.rule)).toEqual(['app-name']);
  expect(rules(files({ ...point, show: { ...point.show, model: 'before' } }, proposal))).toEqual(['error review-show']);
  const missing = files({ ...point, show: { ...diagram, focus: ['app-returns', 'app-missing'] } }, proposal);
  expect(problems(missing)).toMatchObject([{ rule: 'review-show', message: expect.stringContaining('app-missing') }]);
});

test('a worker trace starts at a visible caller and waits for an ordinary walk even if follow can reconstruct it', () => {
  const { records } = recipe('a-job-that-runs-again-later.md');
  const show = { ...trace, scenario: 'scenario-later-run', took: ['ok', 'ok'], ending: 'accepted' };
  const model = read(records);
  expect(reviewTrace(model, { ...show, scenario: 'scenario-dispatch-job' })).toMatchObject({ field: 'scenario', problem: expect.stringContaining('hidden') });
  expect(reviewTrace(model, show)).toMatchObject({ last: 3, place: { start: 0 } });
  expect(reviewTrace(model, { ...show, case: 2 })).toMatchObject({ last: 3, place: { start: 1 } });
  records['flow-submit-job']!.at = 'app-no-such';
  const blocked = read(records);
  expect(follow(courseIn(blocked, show.scenario), 0, show.took).end?.ending).toBe('accepted');
  expect(reviewTrace(blocked, show)).toMatchObject({ unavailable: true, problem: expect.stringContaining('flow-submit-job') });
});

test('a focused group keeps its own placement of a shared component. Its parent group stays at app depth', () => {
  const model = read(SIGNING);
  const group = reviewDiagram(model.records, ['group-corporate-crypto']);
  const parent = reviewDiagram(model.records, ['group-signing']);
  if ('problem' in group || 'problem' in parent) throw new Error('Expected both groups to be drawable');
  expect(group.view.boxes.map((b) => b.id)).toContain('component-kms@app-corporate');
  expect(group.view.boxes.map((b) => b.id)).not.toContain('component-kms@app-person');
  expect(group.view.boxes.find((b) => b.id === 'app-corporate')?.badge?.id).toBe('group-signing');
  expect(parent.view.boxes.map((b) => b.id).sort()).toEqual(['app-corporate', 'app-person', 'group-signing', 'system-signing']);
});

test('a shared endpoint draws its connection only at the selected placements, even when both host apps are visible', () => {
  const model = read({
    ...SIGNING,
    'system-provider': { name: 'Provider', external: true },
    'connection-call': { from: 'component-kms', to: 'system-provider' },
  });
  const arrows = (...focus: string[]) => {
    const result = reviewDiagram(model.records, [...focus, 'system-provider']);
    if ('problem' in result) throw new Error(result.problem);
    return result.view.arrows.map((arrow) => arrow.id).sort();
  };
  const corporate = 'component-kms@app-corporate->system-provider';
  expect(arrows('group-corporate-crypto')).toEqual([corporate]);
  expect(arrows('group-corporate-crypto', 'component-auth')).toEqual([corporate]);
  expect(arrows('app-corporate', 'component-auth')).toEqual(['app-corporate->system-provider']);
  expect(arrows('component-kms')).toEqual([corporate, 'component-kms@app-person->system-provider']);
});

test('diagram IDs keep their form in history, even when the record no longer exists', () => {
  const decided = { ...change, status: 'applied' };
  const fixed = { ...note, status: 'fixed', comments: [author] };
  for (const id of ['app', 'nonsense', 'unknown-shop']) {
    const show = { ...diagram, focus: [id] };
    expect(rules(files({ ...note, show }, decided)), id).toEqual(['error review-show']);
    expect(rules(files({ ...fixed, show })), id).toEqual(['error review-show']);
    expect(rules(files({ ...note, show }, change, 'deadbeef')), id).toEqual(['error review-show']);
  }
  const show = { ...diagram, focus: ['app-gone'], highlight: ['app-gone'] };
  expect(problems(files({ ...note, show }, decided))).toEqual([]);
  expect(problems(files({ ...fixed, show }))).toEqual([]);
  expect(rules(files({ ...note, show }, change, 'deadbeef'))).toEqual(['warning review-behind', 'warning review-show']);
});

test('diagram shape errors survive a decision. A real record must also be drawable on the selected side', () => {
  for (const show of [
    { kind: 'diagram' }, { ...diagram, near: [] }, { ...diagram, scenario: trace.scenario }, { ...trace, focus: [] },
    { ...diagram, highlight: ['system-shop'] }, { ...diagram, focus: ['app-shop', 'app-shop'] },
    { ...diagram, focus: [] }, { ...diagram, focus: Array.from({ length: 7 }, (_, i) => `app-a${i}`) },
  ]) expect(rules(files({ ...note, show }, { ...change, status: 'applied' })), JSON.stringify(show)).toContain('error review-show');
  expect(rules(files({ ...note, show: { ...diagram, focus: ['data-hold'] } }))).toEqual(['error review-show']);
  const app = { name: 'Returns', in: 'system-shop', kind: 'service' };
  const adding = { ...change, add: { 'apps/app-returns': app } };
  const removing = marked({ ...enteringModel(), 'app-returns': app }, { name: 'Remove', prompt: 'Remove the app.', remove: ['apps/app-returns'] });
  const show = { ...diagram, focus: ['app-returns'] };
  const before = { ...show, model: 'before' };
  expect(problems(files({ ...note, show }, adding))).toEqual([]);
  expect(rules(files({ ...note, show: before }, adding))).toEqual(['error review-show']);
  expect(problems({ ...files({ ...note, show: before }, removing), 'app-returns': app })).toEqual([]);
  expect(rules({ ...files({ ...note, show }, removing), 'app-returns': app })).toEqual(['error review-show']);
});
