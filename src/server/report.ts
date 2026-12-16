import type { ModelAnswer, ModelRead, ModelRecord } from '../model/answer.ts';
import { writtenBy } from '../model/change.ts';
import { MOST_CONFIGURATIONS } from '../model/course.ts';
import { asItWouldBe } from '../model/diff.ts';
import { ofModel } from '../model/folders.ts';
import { reviewProgress } from '../model/review.ts';
import { compareProblems } from '../model/problem.ts';
import { counted } from '../model/walk.ts';

/** selectChange already found this preview. Keep its actual diagnostics and the proposal's
 * own checks. The base also reports copies of new model faults at the proposal's edits. */
export function previewOf(base: ModelAnswer, change: ModelRecord): ModelAnswer {
  const after = asItWouldBe(base, change.id)!;
  const own = base.problems.filter((p) => p.file === change.file && p.rule.startsWith('change-'));
  const review = reviewProgress(base, change);
  if (review.invalid) for (const p of review.problems) if (p.severity === 'error')
    own.push({ ...p, severity: 'info', rule: 'review-invalid', message: `Invalid review (advisory only). ${p.message}` });
  return {
    ...after,
    records: after.records.filter((record) => ofModel(record.kind)),
    problems: [...after.problems.map(p => {
      if (!p.proposal) return p;
      const { proposal, file, line, column, field, record, ...issue } = p;
      return { ...issue, ...proposal, projected: { file, line, column, field, record } };
    }), ...own].sort(compareProblems),
  };
}

/** An added scenario can be hidden or blocked. Its absence from the walk list says nothing about the edit. */
export function scenarioEdits(change: ModelRecord) {
  const scenarios = writtenBy(change.fields).filter((edit) => edit.folder === 'scenarios');
  const ids = (verb: 'add' | 'remove') => scenarios.filter((edit) => edit.verb === verb).map((edit) => edit.id).sort();
  return { change: change.id, addedScenarios: ids('add'), removedScenarios: ids('remove') };
}

type WalkSource = Pick<ModelRead, 'walks' | 'walkSizes' | 'notWalked' | 'rulings'>;

export function atReview(model: WalkSource): number {
  return Object.values(model.walks ?? {}).reduce((sum, walk) => sum + (walk.endings.review ?? 0), 0);
}

/** Select evidence from the existing walk. Static prohibitions remain global. */
export function focusOf(model: ModelRead, scenario: string) {
  const root = model.records.find(r => r.kind === 'scenarios' && r.id === scenario);
  const blockers = model.notWalked?.[scenario];
  if (root?.fields.hidden) return { error: `${scenario} is hidden. Select a visible caller with --scenario.` };
  if (!root && !blockers) return { error: `Unknown scenario ${scenario}. Select a visible root from seefore list scenarios.` };
  const walk = model.walks?.[scenario];
  const rules = Object.fromEntries(model.records.filter(r => r.kind === 'rules' &&
    (r.fields.kind === 'end' || (['state', 'place'].includes(String(r.fields.kind)) &&
      (r.fields.never !== true || r.fields.after !== undefined)))).map(r =>
    [r.id, walk?.observations?.[r.id] ?? { looked: 0, breaks: [], debt: [] }]));
  return { scenario, complete: !!walk && !walk.cut, ...(blockers && { blockers }), rules };
}

/** The same public fields for today's model and each preview. Extra saved replays can witness
 * rule breaks, so the count comes from the endings. Only the viewer gets the paths themselves. */
export function walkReport(model: WalkSource) {
  const { walkSizes = {}, notWalked, rulings } = model;
  const limit = MOST_CONFIGURATIONS;
  const walks = Object.fromEntries(Object.entries(model.walks ?? {}).map(([id, { endings, review, broken, cut }]) => {
    const journeys = Object.values(endings).reduce((sum, n) => sum + n, 0);
    return [id, { endings, review, broken, ...(cut && { cut }), journeys, ...walkSizes[id], limit }];
  }));
  const refused = Object.entries(walkSizes).filter(([, size]) => size.truncated);
  const tooLarge = refused.length ? Object.fromEntries(refused.map(([id, size]) => [id, { ...size, limit, journeys: null }])) : undefined;
  return { review: atReview(model), walks, tooLarge, notWalked, rulings };
}

/** Both checks give the size of every walk. A preview also lists the endings. */
export function walkLines(report: ReturnType<typeof walkReport>, preview = false): string[] {
  const lines: string[] = [];
  for (const [id, ruling] of Object.entries(report.rulings ?? {})) {
    if (ruling.debt.length) {
      lines.push(`${id}  ${ruling.state} with ${ruling.debt.length} matched debt ID${ruling.debt.length === 1 ? '' : 's'}: ${ruling.debt.join(', ')}`);
      for (const site of ruling.debtSites ?? []) {
        const prefix = site.added ? 'newly observed ' : '';
        const e = site.example;
        if (e) lines.push(`  ${prefix}${site.id} in ${e.scenario} at ${e.ending ?? e.step} · seefore trace ${e.scenario}${e.change ? ' --change=' + e.change : ''} --case=${e.case} --took=${e.took.join('.')}`);
        else if (site.from) lines.push(`  ${prefix}${site.id} (${site.from} → ${site.to})${site.allRoutes ? ' exempts every route through this connection.' : ''}`);
      }
    }
    for (const [component, hosts] of Object.entries(ruling.memberships ?? {}))
      lines.push(`${id}  through counts ${component} in ${hosts.join(' and ')}. This static path does not identify a running host.`);
    if (ruling.unseenTargets) lines.push(`${id}  no matching operation observed at ${ruling.unseenTargets.join(', ')}`);
  }
  for (const [id, walk] of Object.entries(report.walks)) {
    lines.push(`${id}  ${counted(walk.journeys)} ${walk.journeys === 1 ? 'journey' : 'journeys'}, ${counted(walk.configs)} / ${counted(walk.limit)} configurations`);
    if (walk.cut) lines.push('  Walk cut short. Later steps and rule checks may be missing. Fix the blocker and rerun seefore check.');
    if (preview) {
      const endings = Object.entries(walk.endings).map(([ending, count]) => `${ending} ${count}`);
      lines.push(`  ${endings.join(', ') || 'No ending reached.'}`);
    }
  }
  for (const [id, size] of Object.entries(report.tooLarge ?? {})) {
    const stopped = size.configs === 0 ? 'stopped before search' : 'stopped at the limit';
    lines.push(`${id}  ${stopped}, ${counted(size.configs)} / ${counted(size.limit)} configurations`);
  }
  if (preview) {
    for (const [id, blockers] of Object.entries(report.notWalked ?? {})) lines.push(`${id}  not walked, blocked by ${blockers.join(', ')}`);
  }
  return lines;
}
