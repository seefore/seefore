import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { names, partsOf, writtenBy } from '../model/change.ts';
import { endingWords, journeyPlace, outcomeWords, searchOf, stepName } from '../model/reading.ts';
import { livePoint, reviewPoints, reviewProgress } from '../model/review.ts';
import { reviewDiagram, reviewTrace } from '../model/review-evidence.ts';
import type { ReviewShow } from '../model/records.ts';
import { recordOf } from '../model/view.ts';
import type { WouldBe } from './changes.tsx';
import { ModelProblem, SIGN } from './common.tsx';
import { Diagram } from './diagram.tsx';
import type { Row } from './parts/boxes.tsx';
import { Button, ButtonLink } from './parts/buttons.tsx';
import { Code, NameLink, Quiet } from './parts/links.tsx';
import { EmptyState, Section, SectionStack, TextPanel } from './parts/panels.tsx';
import { ProblemList } from './parts/problems.tsx';
import { ReviewPoints } from './parts/records.tsx';
import type { ReviewRow } from './parts/records.tsx';
import { Mark, Marks } from './parts/tiles.tsx';
import type { Tone } from './parts/tiles.tsx';

type Progress = ReturnType<typeof reviewProgress>;
type Side = { answer: ModelAnswer; catalogue: Catalogue };
type Reading = Side & { change: ModelRecord; after?: WouldBe | undefined };

function counts(p: Progress) {
  const count = (n: number, label: string) => n ? `${n} ${label}${n === 1 ? '' : 's'}` : '';
  return [count(p.questions, 'question'), count(p.open, 'block'), p.fixed && `${p.fixed} to verify`,
    p.declined && `${p.declined} declined`, p.reopened && `${p.reopened} reopened`, count(p.notes, 'note'), p.complete && `${p.complete} resolved`].filter(Boolean).join(' · ');
}

export function reviewWords(answer: ModelAnswer, change: ModelRecord) {
  return progressWords(reviewProgress(answer, change));
}

function progressWords(p: Progress) {
  if (p.invalid) return 'Invalid review';
  if (!p.review) return 'Not reviewed';
  if (p.behind) return 'Needs another reading';
  return p.clear ? 'Nothing open' : counts(p);
}

const GROUPS = { decide: 'Needs your decision', fix: 'To fix', verify: 'To verify', note: 'Notes', complete: 'Completed' };
const TONES: Record<string, Tone | undefined> = { open: 'info', fixed: 'caution', declined: 'warning', closed: 'success', reopened: 'warning' };

export function ReviewContent(reading: Reading) {
  const { answer, catalogue, change } = reading;
  const p = reviewProgress(answer, change);
  const rows = p.review ? reviewRows(p.review, catalogue, reading) : [];
  const summary = p.review?.fields.summary;
  return (
    <SectionStack>
      {p.problems.length > 0 && <ProblemList>{p.problems.map((problem, i) => <ModelProblem key={i} problem={problem} />)}</ProblemList>}
      {!p.review ? <EmptyState title={p.invalid ? 'Invalid review' : 'Not reviewed yet.'} /> : (
        <>
          <Section title="Review">
            {typeof summary === 'string' && <TextPanel>{summary}</TextPanel>}
            <div className="review-progress">
              <Mark tone={p.invalid ? 'danger' : p.behind ? 'warning' : 'info'}>{change.fields.status && !p.invalid ? 'History' : progressWords(p)}</Mark>
              {(p.invalid || p.behind || p.clear || !!change.fields.status) && <Quiet>{counts(p)}</Quiet>}
            </div>
          </Section>
          {Object.values(GROUPS).map((title) => {
            const points = rows.filter((row) => row.group === title);
            return points.length ? <ReviewPoints key={title} title={title} points={points} /> : null;
          })}
        </>
      )}
    </SectionStack>
  );
}

export function reviewRows(review: ModelRecord, catalogue: Catalogue, reading?: Reading): ReviewRow[] {
  return reviewPoints(review).map((point) => {
    const { id, name, severity, status, show } = point;
    const group = GROUPS[point.action];
    return {
      key: id, name, severity, group, status: status[0].toUpperCase() + status.slice(1), tone: TONES[status],
      opened: point.action === 'fix' || point.action === 'decide',
      about: point.about.map((address) => ({ key: address, node: <Address address={address} catalogue={catalogue} reading={reading} /> })),
      finding: point.finding, closes: point.recommendation, thread: point.comments ?? [],
      evidence: reading && show && <Evidence key={JSON.stringify(show)} reading={reading} show={show} historical={!livePoint(status) || !!reading.change.fields.status} />,
    };
  });
}

/** A surviving record can have lost the step, ending or outcome the reviewer cited. */
function Address({ address, catalogue, reading }: { address: string; catalogue: Catalogue; reading: Reading | undefined }) {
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
  if (after && reading && !catalogue.record(id) && record.kind !== 'flows' && record.kind !== 'scenarios')
    to = `/changes/${reading.change.id}/records#${id}`;
  if (to && part) {
    if (record.kind === 'scenarios') {
      const index = partsOf(record.fields).steps.indexOf(part);
      const journey = (after ?? reading)?.answer.walks?.[id]?.journeys.find((j) => j.ending === part);
      if (journey) to += '?' + searchOf(journeyPlace(journey));
      else if (index >= 0) to += `?step=${index + 1}`;
    }
    to += '#' + part;
  }
  return <NameLink to={to}>{cat.nameOf(id)}{part && ' · ' + part}</NameLink>;
}

function Evidence({ reading, show, historical }: { reading: Reading; show: ReviewShow; historical: boolean }) {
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
      {show.kind === 'trace' ? <Trace side={side} show={show} /> : <FocusedDiagram side={side} show={show} change={reading.change} />}
    </div>
  );
}

function Trace({ side, show }: { side: Side; show: Extract<ReviewShow, { kind: 'trace' }> }) {
  const { answer, catalogue } = side;
  const trace = useMemo(() => reviewTrace(answer, show), [answer, show]);
  const [position, setPosition] = useState(show.at);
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
        <ButtonLink size="small" to={`${catalogue.address(show.scenario)}?${searchOf({ ...place, at })}`}>Open in scenario</ButtonLink>
      </div>
    </>
  );
}

function FocusedDiagram({ side, show, change }: { side: Side; show: Extract<ReviewShow, { kind: 'diagram' }>; change: ModelRecord }) {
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
  const visible = new Set([...view.boxes.map(recordOf), ...show.focus, ...view.arrows.flatMap((arrow) => [...arrow.connections, ...(arrow.back ?? [])])]);
  const changes = writtenBy(change.fields).filter((edit) => visible.has(edit.id) && (show.model === 'before' ? edit.verb === 'remove' : edit.verb !== 'remove'));
  return (
    <>
      <Diagram view={view} depth="components" picked={picked} onPick={pick} rows={rows} onRow={pick} light={light} />
      <div className="review-actions">
        {show.focus.map((id) => <Button size="small" key={id} on={picked === id || (!picked && !!show.highlight?.includes(id))} onClick={() => pick(id === picked ? undefined : id)}>{catalogue.nameOf(id)}</Button>)}
      </div>
      {changes.length > 0 && <Quiet>{changes.map((edit) => `${SIGN[edit.verb]} ${catalogue.nameOf(edit.id)}`).join(' · ')}</Quiet>}
    </>
  );
}
