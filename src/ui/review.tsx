import { useMemo, useState, type ReactNode } from 'react';
import { useEntryValue } from './parts/history.ts';
import { ArrowLeft, ArrowRight, ChevronRight, CircleCheck, CircleHelp, Info, ListChecks, MessagesSquare, TriangleAlert } from 'lucide-react';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { names, partsOf } from '../model/change.ts';
import { endingWords, journeyPlace, outcomeWords, replaySuffix, searchOf, stepName } from '../model/reading.ts';
import { livePoint, reviewPoints, reviewProgress } from '../model/review.ts';
import { reviewDiagram, reviewTrace } from '../model/review-evidence.ts';
import type { ReviewShow } from '../model/records.ts';
import { recordOf } from '../model/view.ts';
import type { WouldBe } from './changes.tsx';
import { ModelProblem, RULE_STATE } from './common.tsx';
import { Diagram } from './diagram.tsx';
import type { Row } from './parts/boxes.tsx';
import { Button, ButtonLink } from './parts/buttons.tsx';
import { Code, NameLink, Quiet } from './parts/links.tsx';
import { ProblemList } from './parts/problems.tsx';
import { ReviewPoints } from './parts/records.tsx';
import type { ReviewRow } from './parts/records.tsx';
import { Mark, Marks } from './parts/tiles.tsx';
import type { Tone } from './parts/tiles.tsx';
import { TitleRow } from './parts/titles.tsx';

type Progress = ReturnType<typeof reviewProgress>;
type Side = { answer: ModelAnswer; catalogue: Catalogue };
type Reading = Side & { change: ModelRecord; after?: WouldBe | undefined };

// Group by the next action, keeping the reviewer's order within each group.
const GROUPS = {
  fix: { title: 'To fix', icon: <TriangleAlert className="review-warning" aria-hidden="true" /> },
  decide: { title: 'Needs your decision', icon: <CircleHelp aria-hidden="true" /> },
  verify: { title: 'To verify', icon: <ListChecks aria-hidden="true" /> },
  note: { title: 'Notes', icon: <Info aria-hidden="true" /> },
  complete: { title: 'Completed', icon: <CircleCheck aria-hidden="true" /> },
};
const TONES: Record<string, Tone | undefined> = { open: 'info', fixed: 'caution', declined: 'warning', closed: 'success', reopened: 'warning' };

/** Only a current review can say whether the change is clear. A disputed
 * block still needs a decision even if it is no longer in the To fix group. */
function reviewStatus(progress: Progress, historical: boolean) {
  const { review, invalid, behind, clear, open, reopened, declined, fixed } = progress;
  if (invalid) return { text: 'Invalid review', tone: 'danger' as const };
  if (!review) return { text: 'Not reviewed yet' };
  if (historical) return { text: 'Historical review' };
  if (behind) return { text: 'Needs another reading', tone: 'warning' as const };
  const blocks = open + reopened + declined;
  if (blocks) {
    const points = reviewPoints(review);
    const first = points.find(point => point.action === 'fix') ??
      points.find(point => point.severity === 'block' && point.action === 'decide');
    return { text: blocks === 1 ? '1 unresolved block' : `${blocks} unresolved blocks`, tone: 'warning' as const, first };
  }
  return { text: clear ? 'Nothing open' : fixed ? 'Needs verification' : 'Needs your decision' };
}

export function ReviewResult({ answer, change }: Pick<Reading, 'answer' | 'change'>) {
  const { text, first } = reviewStatus(reviewProgress(answer, change), !!change.fields.status);
  const review = `/changes/${change.id}/review`;
  return first
    ? <>{text} · <NameLink to={review + '#point-' + first.id}>{first.name}</NameLink></>
    : <NameLink to={review}>{text}</NameLink>;
}

function ReviewProgress({ progress, historical }: { progress: Progress; historical: boolean }) {
  // Current findings are already grouped by what the reader needs to do.
  if (!progress.clear && progress.review && !historical && !progress.invalid && !progress.behind) return null;
  const { text, tone } = reviewStatus(progress, historical);
  return <div className="review-progress"><Mark tone={tone}>{text}</Mark></div>;
}

/** Only show rulings from a model that can be built with the proposed change. */
function ReviewRules({ after }: Pick<Reading, 'after'>) {
  const results = Object.entries(after?.answer.rulings ?? {});
  if (!after || !results.length) return null;
  const held = results.filter(([, result]) => result.state === 'holds').length;
  const summary = results.length === 1 ? '1 rule · ' + RULE_STATE[results[0][1].state].words : held + ' of ' + results.length + ' rules hold';
  return (
    <details className="review-rules">
      <summary><ChevronRight aria-hidden="true" />{summary}</summary>
      <ul>
        {results.map(([id, result]) => (
          <li key={id}>
            <div>
              <span>{after.catalogue.nameOf(id)}</span>
              <Mark tone={RULE_STATE[result.state].tone}>{RULE_STATE[result.state].words}</Mark>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ReviewContent({ reading, status }: { reading: Reading; status: ReactNode }) {
  const { answer, catalogue, change, after } = reading;
  const progress = reviewProgress(answer, change);
  const { review, problems } = progress;
  const rows = review ? reviewRows(review, catalogue, reading) : [];
  const summary = review?.fields.summary;
  const historical = !!change.fields.status;
  return (
    <article className="reading-article review-article">
      <div className="article-intro">
        <TitleRow tile={<MessagesSquare aria-hidden="true" />} title="Review" marks={status} />
        {typeof summary === 'string' && <p className="panel-text">{summary}</p>}
        <div className="review-overview">
          {after ? <ReviewRules after={after} /> : !historical &&
            <NameLink to={`/changes/${change.id}`}>Preview unavailable · See model check</NameLink>}
          <ReviewProgress progress={progress} historical={historical} />
        </div>
        {problems.length > 0 && (
          <ProblemList>{problems.map((problem, i) => <ModelProblem key={i} problem={problem} />)}</ProblemList>
        )}
      </div>
      {Object.entries(GROUPS).map(([action, group]) => {
        const points = rows.filter((row) => row.group === action);
        return points.length ? <ReviewPoints key={action} {...group} title={historical ? `At review · ${group.title}` : group.title} points={points} /> : null;
      })}
    </article>
  );
}

export function reviewRows(review: ModelRecord, catalogue: Catalogue, reading?: Reading): ReviewRow[] {
  return reviewPoints(review).map((point) => {
    const { id, name, severity, status, show } = point;
    return {
      key: id, name, severity, group: point.action, status: status[0].toUpperCase() + status.slice(1), tone: TONES[status],
      about: point.about.map((address) => ({ key: address, node: <Address point={id} address={address} catalogue={catalogue} reading={reading} /> })),
      finding: point.finding, closes: point.recommendation, thread: point.comments ?? [],
      evidence: reading && show && <Evidence point={id} key={JSON.stringify(show)} reading={reading} show={show} historical={!livePoint(status) || !!reading.change.fields.status} />,
    };
  });
}

/** A surviving record can have lost the step, ending or outcome the reviewer cited. */
function Address({ point, address, catalogue, reading }: { point: string; address: string; catalogue: Catalogue; reading: Reading | undefined }) {
  if (address === 'need') return reading ? <NameLink to={`/changes/${reading.change.id}`}>the need</NameLink> : <Quiet>the need</Quiet>;
  const [path, part] = address.split('#');
  const id = path.split('/')[1];
  const resolves = (cat: Catalogue) => {
    const record = cat.record(id);
    return record && names(new Map([[id, record.fields]]), address);
  };
  const after = reading?.after && resolves(reading.after.catalogue) ? reading.after : undefined;
  const cat = after?.catalogue ?? catalogue;
  const record = cat.record(id);
  if (!record || !resolves(cat)) return <Code>{address}</Code>;
  let to = cat.address(id);
  if (to && part && to.includes('#') && record.kind === 'flows') {
    to = to.replace('#', '?outcome=' + encodeURIComponent(part) + '#');
  } else if (to && part) {
    let search = '';
    if (record.kind === 'scenarios') {
      const index = partsOf(record.fields).steps.indexOf(part);
      const journey = (after ?? reading)?.answer.walks?.[id]?.journeys.find((j) => j.ending === part);
      if (journey) search = searchOf(journeyPlace(journey));
      else if (index >= 0) search = `step=${index + 1}`;
    }
    to += replaySuffix(search, part);
  }
  const current = reading && to && !to.startsWith('/changes/');
  return <NameLink to={to} state={current ? { currentModel: true } : { reviewPoint: point }}>
    {cat.nameOf(id)}{part && ' · ' + part}{current && ' · Current model'}
  </NameLink>;
}

function Evidence({ point, reading, show, historical }: { point: string; reading: Reading; show: ReviewShow; historical: boolean }) {
  const before = show.model === 'before';
  const side = before ? reading : reading.after;
  const label = before ? 'Before' : 'After';
  if (historical || !side) {
    const details = show.kind === 'trace'
      ? [show.scenario, `Case ${show.case ?? 1}`, show.took.join(' → '), show.at !== undefined && `Position ${show.at}`, show.ending]
      : show.focus;
    return <div className="review-evidence"><Quiet>{label} · {historical ? 'Historical evidence' : 'Preview unavailable'} · {details.filter(Boolean).join(' · ')}</Quiet></div>;
  }
  return (
    <div className="review-evidence">
      <Marks><Mark>{label}</Mark><Mark>{show.kind === 'trace' ? side.catalogue.nameOf(show.scenario) : 'Architecture'}</Mark></Marks>
      {show.kind === 'trace' ? <Trace point={point} side={side} show={show} /> : <FocusedDiagram side={side} show={show} />}
    </div>
  );
}

function Trace({ point, side, show }: { point: string; side: Side; show: Extract<ReviewShow, { kind: 'trace' }> }) {
  const { answer, catalogue } = side;
  const trace = useMemo(() => reviewTrace(answer, show), [answer, show]);
  const [position, setPosition] = useEntryValue('trace-' + point, show.at);
  if ('problem' in trace) return <Quiet>{trace.problem}</Quiet>;
  const { place, last, entered, path, course } = trace;
  const at = Math.min(position ?? last, last);
  const step = entered[at - 1];
  const facts = Object.entries(path.start?.assumed ?? {}).map(([key, tag]) => {
    const [data, group] = key.split('.');
    return `${catalogue.nameOf(data)} ${group} ${tag}`;
  });
  const title = at === 0 ? 'Start' : step ? `Step ${at} · ${stepName(course, catalogue, step.step)}` : 'Ending';
  const detail = at === 0 ? path.start?.trigger?.name : step ? step.taken ? outcomeWords(course, step.step, step.taken.outcome) : 'Waiting for a choice' : endingWords(course, path.end!.ending);
  return (
    <>
      <Quiet>{[`Case ${place.start + 1}`, ...facts].join(' · ')}</Quiet>
      <div aria-live="polite"><strong>{title}</strong><div>{detail}</div></div>
      <div className="review-actions">
        <Button size="icon" look="edged" aria-label="Previous step" disabled={at === 0} onClick={() => setPosition(at - 1)}><ArrowLeft /></Button>
        <Button size="icon" look="edged" aria-label="Next step" disabled={at === last} onClick={() => setPosition(at + 1)}><ArrowRight /></Button>
        <ButtonLink size="small" state={{ reviewPoint: point }} to={`${catalogue.address(show.scenario)}${replaySuffix(searchOf({ ...place, at }))}`}>Open in scenario</ButtonLink>
      </div>
    </>
  );
}

function FocusedDiagram({ side, show }: { side: Side; show: Extract<ReviewShow, { kind: 'diagram' }> }) {
  const { answer, catalogue } = side;
  const [picked, pick] = useState<string>();
  const result = useMemo(() => reviewDiagram(answer.records, show.focus, answer.problems), [answer, show]);
  if ('problem' in result) return <Quiet>{result.problem}</Quiet>;
  const { view, hosts } = result;
  const highlights = new Set(show.highlight?.map((id) => hosts.get(id) ?? id));
  const light = highlights.size ? {
    boxes: view.boxes.filter((box) => highlights.has(recordOf(box)) || highlights.has(box.badge?.id ?? '')).map((box) => box.id),
    arrows: view.arrows.map((arrow) => arrow.id),
  } : undefined;
  const rows = new Map<string, Row[]>();
  for (const [id, store] of hosts) {
    const row: Row = { key: id, name: catalogue.nameOf(id), look: 'untouched', did: 'Resource' };
    if (show.highlight?.includes(id)) row.lit = true;
    if (picked === id) row.picked = true;
    rows.set(store, [...(rows.get(store) ?? []), row]);
  }
  return <Diagram view={view} depth="components" picked={picked} onPick={pick} rows={rows} onRow={pick} light={light} />;
}
