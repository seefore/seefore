import type { ReactNode } from 'react';
import type { ModelRead, ModelRecord, Place, Problem } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { idFits } from '../model/folders.ts';
import { NameOf, useModel } from './common.tsx';
import { Code, Joined, Mono, NameLink } from './parts/links.tsx';
import { EmptyState, Section, SectionStack } from './parts/panels.tsx';
import { ProblemList, ProblemText } from './parts/problems.tsx';
import { SentenceList } from './parts/records.tsx';
import { LargeTitle, useTitle } from './parts/titles.tsx';

/** As in check, the problems already include open changes. Only the base walks count towards review. */
export function problemCounts({ problems, walks }: ModelRead) {
  const counts = { error: 0, warning: 0, info: 0 };
  for (const problem of problems) counts[problem.severity]++;
  const review = walks && Object.values(walks).reduce((sum, walk) => sum + (walk.endings.review ?? 0), 0);
  return { ...counts, review };
}

const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A file location can distinguish two holders of an ID. A scenario or blocker ID alone cannot. */
function linksFor(catalogue: Catalogue, problems: readonly Problem[]) {
  const ambiguous = new Set(problems.filter((p) => p.rule === 'id-unique').map((p) => p.record));

  function address(record: ModelRecord) {
    const { kind, id } = record;
    // A misnamed record still has a page if its ID is a single unreserved path segment.
    // Exclude dots too, since the server treats extensions as requests for static files.
    if (kind !== 'reviews') return /^[a-zA-Z0-9_~-]+$/.test(id) ? catalogue.address(id) : undefined;
    if (!idFits(kind, id)) return undefined;
    const change = 'change-' + id.slice('review-'.length);
    return catalogue.record(change)?.kind === 'changes' ? `/changes/${change}/review` : undefined;
  }

  function at(place: Place, label: 'name' | 'location') {
    const record = place.record && catalogue.record(place.record);
    const match = record && record.file === place.file ? record : undefined;
    const to = match && address(match);
    const text = label === 'location' ? (
      <Mono>{place.file}:{place.line}:{place.column}{place.field && ` · ${place.field}`}</Mono>
    ) : match && <NameOf record={match} catalogue={catalogue} />;
    return to ? <NameLink to={to}>{text}</NameLink> : text;
  }

  function byId(id: string, kind?: string) {
    const record = catalogue.record(id);
    if (!record || ambiguous.has(id) || (kind && record.kind !== kind)) return <Code>{id}</Code>;
    const to = address(record);
    return to ? <NameLink to={to}><NameOf record={record} catalogue={catalogue} /></NameLink> : <Code>{id}</Code>;
  }

  const list = (ids: string[], kind?: string) => <Joined items={ids.map((id) => ({ key: id, node: byId(id, kind) }))} />;
  return { at, byId, list };
}

export function ProblemsPage() {
  useTitle('Problems');
  const { answer, catalogue, line } = useModel();
  if (!answer || !catalogue) return line;
  const { error, warning, info, review } = problemCounts(answer);
  const links = linksFor(catalogue, answer.problems);
  const groups: Record<Problem['severity'], ReactNode[]> = { error: [], warning: [], info: [] };
  // Even the same rule at the same location can report several distinct findings.
  answer.problems.forEach((problem, index) => {
    const { column, field, second, shownIn } = problem;
    const detail = {
      column, field,
      record: links.at(problem, 'name'),
      related: second && links.at(second, 'location'),
      shownIn: shownIn?.some((id) => id !== problem.record) && links.list(shownIn, 'scenarios'),
    };
    groups[problem.severity].push(<ProblemText key={index} {...problem} detail={detail} />);
  });

  const awaiting = Object.entries(answer.walks ?? {}).flatMap(([id, walk]) => {
    const count = walk.endings.review ?? 0;
    if (!count) return [];
    const node = (
      <>
        {links.byId(id, 'scenarios')} · {many(count, 'journey')}
        {walk.review.map((reason) => <div key={reason}><Code>{reason}</Code></div>)}
      </>
    );
    return [{ key: id, node }];
  });
  const skipped = Object.entries(answer.notWalked ?? {}).map(([id, blockers]) => {
    const others = blockers.filter((other) => other !== id);
    const node = (
      <>
        {links.byId(id, 'scenarios')}
        {blockers.includes(id) && ' · Has an error of its own'}
        {others.length > 0 && <> · Blocked by {links.list(others)}</>}
      </>
    );
    return { key: id, node };
  });
  const summary = [
    many(error, 'error'),
    many(warning, 'warning'),
    review === undefined ? 'Walk results unavailable' : `${many(review, 'journey')} awaiting review`,
    ...(skipped.length ? [`${many(skipped.length, 'scenario')} not walked`] : []),
    many(info, 'note'),
  ];

  return (
    <div className="problems-page">
      <LargeTitle>Problems</LargeTitle>
      <p className="problems-summary">{summary.join(' · ')}</p>
      <SectionStack>
        {error === 0 && warning === 0 && review === 0 && skipped.length === 0 && <EmptyState title="No errors or warnings." />}
        {error > 0 && <Section large title={`Errors (${error})`}><ProblemList>{groups.error}</ProblemList></Section>}
        {warning > 0 && <Section large title={`Warnings (${warning})`}><ProblemList>{groups.warning}</ProblemList></Section>}
        {awaiting.length > 0 && <Section large title={`Awaiting review (${review})`}><SentenceList items={awaiting} /></Section>}
        {skipped.length > 0 && <Section large title={`Not walked (${skipped.length})`}><SentenceList items={skipped} /></Section>}
        {info > 0 && (
          <details className="problem-notes">
            <summary className="section-label section-label-large">Notes ({info})</summary>
            <ProblemList>{groups.info}</ProblemList>
          </details>
        )}
      </SectionStack>
    </div>
  );
}
