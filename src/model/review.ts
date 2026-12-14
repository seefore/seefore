import type { ModelRead, ModelRecord } from './answer.ts';
import { changeMark } from './mark.ts';
import type { ReviewPoint } from './records.ts';

const reviewId = (change: string) => 'review-' + change.slice('change-'.length);

/** Disputes and policy questions go to the person. A corrected note also needs verification. */
function actionOf({ status = 'open', severity }: ReviewPoint) {
  if (status === 'closed' || status === 'settled') return 'complete';
  if (status === 'fixed') return 'verify';
  if (severity === 'note') return 'note';
  if (severity === 'question' || status !== 'open') return 'decide';
  return 'fix';
}

/** Only sound review records reach the readers. The ID and file order belong to the point. */
export function reviewPoints(review: ModelRecord | undefined) {
  return Object.entries((review?.fields.points ?? {}) as Record<string, ReviewPoint>).map(([id, point]) => ({ ...point, id, status: point.status ?? 'open', action: actionOf(point) } as const));
}

export const livePoint = (status: unknown) => status === undefined || status === 'open' || status === 'reopened';

/** Who needs to act next. A fix awaits verification even when its old evidence has disappeared. */
export function reviewProgress(model: ModelRead, change: ModelRecord) {
  const id = reviewId(change.id);
  const review = model.records.find((each) => each.kind === 'reviews' && each.id === id);
  const problems = model.problems.filter((p) => p.file === `reviews/${id}.yaml`);
  const invalid = problems.some((p) => p.severity === 'error');
  const mark = changeMark(change.fields);
  const behind = !!review && change.fields.status === undefined && review.fields.read !== mark;
  const points = reviewPoints(review);
  const open = points.filter((p) => p.action === 'fix').length;
  const questions = points.filter((p) => p.action === 'decide' && p.severity === 'question').length;
  const fixed = points.filter((p) => p.action === 'verify').length;
  const complete = points.filter((p) => p.action === 'complete').length;
  const notes = points.filter((p) => p.action === 'note' && livePoint(p.status)).length;
  const declined = points.filter((p) => p.severity === 'block' && p.status === 'declined').length;
  const reopened = points.filter((p) => p.severity === 'block' && p.status === 'reopened').length;
  const disputes = [declined && `${declined} declined`, reopened && `${reopened} reopened`].filter(Boolean).join(', ');
  const waiting = [
    questions && `the person: ${questions} ${questions === 1 ? 'question' : 'questions'}`,
    open && `the corrector: ${open} open`,
    (fixed || behind) && `the second reading: ${fixed ? `${fixed} fixed` : 'review behind'}`,
    disputes && `the person: ${disputes}`,
  ].filter(Boolean);
  const next = invalid ? 'invalid review' : !review ? 'no review' : waiting.join(' · ') || 'nothing open';
  const clear = !!review && !invalid && !waiting.length;
  return { review, problems, invalid, behind, clear, next, mark, open, questions, fixed, declined, reopened, complete, notes };
}
