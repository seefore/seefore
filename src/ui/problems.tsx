import type { ReactNode } from 'react';
import { ChevronRight, FileCode2, GitCompare, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ModelRead, ModelRecord, Place, Problem } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { idFits } from '../model/folders.ts';
import { NameOf, useModel } from './common.tsx';
import { describeFinding } from './finding.ts';
import { Code, Joined, NameLink, Ticks } from './parts/links.tsx';
import { EmptyState, Section, SectionStack, Text } from './parts/panels.tsx';
import { SeverityWord, type Severity } from './parts/problems.tsx';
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

  function at(place: Place) {
    const record = place.record && catalogue.record(place.record);
    if (!record || record.file !== place.file) {
      return ambiguous.has(place.record) ? place.file : place.file.split('/').at(-1);
    }
    const to = address(record);
    const context = record.kind === 'context' ? record.fields.must ?? record.fields.prefer : undefined;
    const text = typeof context === 'string' ? context : <NameOf record={record} catalogue={catalogue} />;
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

const headings = { error: 'Errors', warning: 'Warnings', info: 'Notes' };
const labels: Record<string, string> = {
  'context-about': 'Invalid context reference',
  'repo-url': 'Invalid repository URL',
  'change-behind': 'Proposal based on an older version',
  'change-ending': 'Scenario ending changed',
  'change-journey': 'Scenario path changed',
  'change-unmarked': 'Unverified proposal baseline',
  'run-unanswered': 'Call awaiting a reply',
  'record-skipped': 'Skipped model entry',
  'review-invalid': 'Invalid review',
  'step-never-entered': 'Step never entered',
  'scenario-assumes': 'Assumed starting values',
  'ending-asks-nothing': 'Ending without conditions',
  'scenario-not-walked': 'Scenario not walked',
  'id-unique': 'Duplicate record ID',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function Finding({ problem, links, model, catalogue }: {
  problem: Problem;
  links: ReturnType<typeof linksFor>;
  model: ModelRead;
  catalogue: Catalogue;
}) {
  const { rule, second, shownIn, message, fix, severity } = problem;
  const title = rule.startsWith('rules/') ? 'Broken rule' : labels[rule] ?? rule;
  const guide = describeFinding(model, catalogue, problem, title);
  const { replay, action } = guide;
  const original = guide.what !== message || guide.next !== fix;
  const ActionIcon = replay ? Play : problem.file.startsWith('changes/') ? GitCompare : ChevronRight;
  return (
    <article className="finding">
      <h3>{guide.title}</h3>
      <dl className="finding-guide">
        <Row label="What happened"><p className="finding-message"><Ticks text={guide.what} /></p></Row>
        <Row label="Where">
          <div className="finding-record">
            {links.at(problem)}
            {second && !replay && <span> · Related {links.at(second)}</span>}
            {shownIn?.some(id => id !== problem.record) && <span> · Shown in {links.list(shownIn, 'scenarios')}</span>}
          </div>
        </Row>
        {replay && <Row label="Rule">{second ? links.at(second) : replay.rule}</Row>}
        {guide.next && (
          <Row label={severity === 'info' ? 'Guidance' : 'Next step'}>
            <p className="finding-fix"><Ticks text={guide.next} /></p>
          </Row>
        )}
      </dl>
      {(action || original) && (
        <div className="finding-tools">
          {action && <Link to={action.to} className="finding-action"><ActionIcon aria-hidden="true" />{action.label}</Link>}
          {original && (
            <details className="finding-original">
              <summary><FileCode2 aria-hidden="true" />Check details</summary>
              <div>
                <p><Ticks text={message} /></p>
                {fix && <p><Ticks text={fix} /></p>}
              </div>
            </details>
          )}
        </div>
      )}
    </article>
  );
}

export function ProblemsPage() {
  useTitle('Problems');
  const { answer, catalogue, line } = useModel();
  if (!answer || !catalogue) return line;
  const { error, warning, review } = problemCounts(answer);
  const links = linksFor(catalogue, answer.problems);
  const groups = Object.groupBy(answer.problems, problem => problem.severity);

  const section = (severity: Severity) => {
    const items = groups[severity];
    if (!items) return null;
    const title = headings[severity];
    // The same rule at the same location can report several distinct findings.
    return (
      <section className="finding-section" aria-label={title}>
        <h2 className="finding-group"><SeverityWord severity={severity}>{title}</SeverityWord></h2>
        {items.map((problem, index) => (
          <Finding key={index} problem={problem} links={links} model={answer} catalogue={catalogue} />
        ))}
      </section>
    );
  };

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

  return (
    <div className="problems-page">
      <LargeTitle>Problems</LargeTitle>
      <SectionStack>
        {review === undefined && <Text>Walk results unavailable</Text>}
        {error === 0 && warning === 0 && review === 0 && skipped.length === 0 && <EmptyState title="No errors or warnings." />}
        {answer.problems.length > 0 && (
          <div className="finding-groups">
            {section('error')}
            {section('warning')}
            {section('info')}
          </div>
        )}
        {awaiting.length > 0 && <Section large title={`Awaiting review (${review})`}><SentenceList items={awaiting} /></Section>}
        {skipped.length > 0 && <Section large title={`Not walked (${skipped.length})`}><SentenceList items={skipped} /></Section>}
      </SectionStack>
    </div>
  );
}
