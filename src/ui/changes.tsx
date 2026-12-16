// The changes: their list, and the pages of one. A change takes the sidebar, as a scenario does
// with its steps: its name, its four pages, Need, Records, Scenarios and Review, each at an
// address of its own, and the way back to Changes. Proposed flows open in Records. Scenarios
// run on the model as it would be with the change.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, FileDiff, FileText, MessagesSquare, Route } from 'lucide-react';
import { Link, matchPath, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import { catalogueOf, problemsOf } from '../model/catalogue.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { writtenBy } from '../model/change.ts';
import { asItWouldBe, changeWrites, outcomesOf, scenariosTouched } from '../model/diff.ts';
import type { ChangeWrites } from '../model/diff.ts';
import { ModelProblem, NameOf, SIGN, useModel } from './common.tsx';
import { journeySummary } from './features.tsx';
import { List } from './models.tsx';
import { SideNavigation } from './parts/frame.tsx';
import { iconOf, KindTile } from './parts/kinds.tsx';
import { Missing } from './parts/links.tsx';
import { GridRow } from './parts/lists.tsx';
import { EmptyState, Section, Text, TextPanel } from './parts/panels.tsx';
import { ProblemList } from './parts/problems.tsx';
import { SentenceList, WrittenGroups, WrittenRecords } from './parts/records.tsx';
import type { WrittenRow } from './parts/records.tsx';
import { RowDot } from './parts/steps.tsx';
import { Mark, Marks } from './parts/tiles.tsx';
import type { Tone } from './parts/tiles.tsx';
import { LargeTitle, TitleRow, useTitle } from './parts/titles.tsx';
import { ReviewContent, ReviewResult } from './review.tsx';
import { ids } from './record.tsx';
import type { ModelState } from './shell.tsx';

const COLS = 'minmax(0, 1fr) clamp(72px, 20%, 120px)';
const LIST = { to: '/changes', title: 'Changes' };
const STATUS: Record<string, { words: string; tone?: Tone }> = { open: { words: 'Open', tone: 'info' }, applied: { words: 'Applied', tone: 'success' }, rejected: { words: 'Rejected' } };
const statusOf = (change: ModelRecord): string => (typeof change.fields.status === 'string' ? change.fields.status : 'open');

/** List changes with their status, showing open changes first. */
export function ChangesList() {
  useTitle('Changes');
  const { catalogue, line } = useModel();
  if (catalogue === undefined) return line;
  const changes = catalogue.of('changes').sort((a, b) => Number(statusOf(a) !== 'open') - Number(statusOf(b) !== 'open'));
  return (
    <>
      <LargeTitle>Changes</LargeTitle>
      {changes.length === 0 ? (
        <EmptyState title="No changes yet.">A change is a proposal: what a person asked for, and the records it would add, update and remove.</EmptyState>
      ) : (
        <List label="Changes" empty="" heading={['Change', 'Status']} cols={COLS}>
          {changes.map((change) => {
            const status = STATUS[statusOf(change)] ?? { words: statusOf(change) };
            return (
              <GridRow
                key={change.id}
                to={`/changes/${change.id}`}
                cols={COLS}
                tile={<KindTile kind="changes" size="sm" />}
                name={<NameOf record={change} />}
                cells={[<Mark tone={status.tone}>{status.words}</Mark>]}
              />
            );
          })}
        </List>
      )}
    </>
  );
}

// ---- the pages of a change

/** The pages of a change, each an entry of its sidebar, under the change's address: Need at the address itself. */
export const CHANGE_PAGES = [
  { at: '', title: 'Need', icon: FileText },
  { at: '/records', title: 'Records', icon: FileDiff },
  { at: '/scenarios', title: 'Scenarios', icon: iconOf('scenarios') },
  { at: '/review', title: 'Review', icon: MessagesSquare },
] as const;

/** What an address is under a change: one of its pages or a scenario under it. */
export function changeAt(pathname: string): { change: string; scenario?: string } | undefined {
  for (const page of CHANGE_PAGES) {
    const found = matchPath(`/changes/:change${page.at}`, pathname);
    if (found !== null) return { change: found.params.change ?? '' };
  }
  const scenario = matchPath('/changes/:change/scenarios/:id', pathname);
  if (scenario !== null) return { change: scenario.params.change ?? '', scenario: scenario.params.id ?? '' };
  return undefined;
}

/** Proposed scenarios have their own replay. Other edits open at their entries in Records. */
export type WouldBe = { answer: ModelAnswer; catalogue: Catalogue };

/** The model as it would be with each change, kept for the answer it was made from, so that it is made once. */
const made = new WeakMap<ModelAnswer, Map<string, WouldBe | undefined>>();

/** The model as it would be with a change; none where the change is not laid: decided, or with an error of its own. */
export function wouldBeOf(answer: ModelAnswer, id: string): WouldBe | undefined {
  const kept = made.get(answer) ?? new Map<string, WouldBe | undefined>();
  made.set(answer, kept);
  if (!kept.has(id)) kept.set(id, makeWouldBe(answer, id));
  return kept.get(id);
}

function makeWouldBe(answer: ModelAnswer, id: string): WouldBe | undefined {
  const after = asItWouldBe(answer, id);
  const change = answer.records.find((record) => record.kind === 'changes' && record.id === id);
  if (after === undefined || change === undefined) return undefined;
  const plain = catalogueOf(after.records);
  const edits = new Set(writtenBy(change.fields).filter(edit => edit.verb !== 'remove').map(edit => edit.id));
  const address = (record: string): string | undefined => {
    const kind = plain.record(record)?.kind;
    if (kind === 'scenarios') return `/changes/${id}/scenarios/${record}`;
    if (kind && edits.has(record)) return `/changes/${id}/records#${record}`;
    return plain.address(record);
  };
  return { answer: after, catalogue: { ...plain, address } };
}

/** What stands in the place of a page of a change where there is none to show: while the model is read, or where the address names no change. */
function Away({ children }: { children: ReactNode }) {
  useTitle('Changes');
  return <>{children}</>;
}

/** The change sidebar shows the current page and the way back to Changes. */
export function ChangeFrame() {
  const { change: id = '' } = useParams();
  const state = useOutletContext<ModelState>();
  const { catalogue, side, line } = useModel();
  const change = catalogue?.record(id);
  if (catalogue === undefined) return <Away>{line}</Away>;
  if (change?.kind !== 'changes')
    return (
      <Away>
        <Missing list={LIST} />
      </Away>
    );
  const entries = CHANGE_PAGES.map((page) => ({ to: `/changes/${id}${page.at}`, icon: page.icon, title: page.title }));
  return (
    <>
      {side !== null && createPortal(<SideNavigation title={catalogue.nameOf(id)} label="The change" entries={entries} back={LIST} />, side)}
      <Outlet context={state} />
    </>
  );
}

/** The change a page of it is of, and the model; the frame of a change draws its pages only once the model is read and has the change. */
function useChange(): { change: ModelRecord; answer: ModelAnswer; catalogue: Catalogue } {
  const { change: id = '' } = useParams();
  const { answer, catalogue } = useModel();
  return { change: catalogue?.record(id) as ModelRecord, answer: answer as ModelAnswer, catalogue: catalogue as Catalogue };
}

function ChangeStatus({ change }: { change: ModelRecord }) {
  const status = STATUS[statusOf(change)] ?? { words: statusOf(change) };
  return <Mark tone={status.tone}>{status.words}</Mark>;
}

/** The article puts the change type and status together above the title. */
function ChangeTitle({ change, label }: { change: ModelRecord; label?: string }) {
  const mark = <ChangeStatus change={change} />;
  return (
    <TitleRow
      tile={<KindTile kind="changes" size="sm" />}
      title={<NameOf record={change} />}
      marks={label ? <Marks><Mark>{label}</Mark>{mark}</Marks> : mark}
    />
  );
}

/** The request leads the article. Keep the requester's answers separate from assumptions. */
export function ChangeNeed() {
  const { change, answer, catalogue } = useChange();
  useTitle(catalogue.nameOf(change.id));
  const { fields } = change;
  return (
    <article className="reading-article change-article">
      <div className="article-intro">
        <ChangeTitle change={change} label="Change" />
        {typeof fields.prompt === 'string' && <Text>{fields.prompt}</Text>}
      </div>
      {typeof fields.why === 'string' && (
        <Section title="Reason for rejection">
          <TextPanel>{fields.why}</TextPanel>
        </Section>
      )}
      <Lines title="From the requester" lines={ids(fields.given)} />
      <Lines title="Assumptions" lines={ids(fields.assumed)} />
      <ChangeCheck change={change} answer={answer} />
      <Section title="Review">
        <TextPanel><ReviewResult answer={answer} change={change} /></TextPanel>
      </Section>
    </article>
  );
}

function Lines({ title, lines }: { title: string; lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <Section title={title}>
      <SentenceList items={lines.map((line, index) => ({ key: String(index), node: line }))} />
    </Section>
  );
}

/** Only an open change with a preview can report new problems in the proposed model. */
function ChangeCheck({ change, answer }: { change: ModelRecord; answer: ModelAnswer }) {
  const told = problemsOf(answer.problems, change.file);
  const laid = answer.laid?.some((each) => each.change === change.id) === true;
  const unavailable = !laid && statusOf(change) === 'open';
  return (
    <Section title="Model check">
      {told.length === 0 ? (
        <TextPanel>{laid ? 'No new problems found in the proposed model.' : unavailable ? 'Preview unavailable. This change could not be checked against the model.' : 'Only the change file was checked.'}</TextPanel>
      ) : (
        <ProblemList>
          {unavailable && <Text>Preview unavailable.</Text>}
          {told.map((problem, index) => (
            <ModelProblem key={index} problem={problem} />
          ))}
        </ProblemList>
      )}
    </Section>
  );
}

/** What the page says over the records of an applied change, which shows no value before. */
export const APPLIED = 'Applied: the model holds what it wrote now, and keeps nothing of what was there before.';

/**
 * The page Records of a change, `/changes/<change>/records`: the records it writes, a row each,
 * with what it writes there: the values before from the model as it is, for a change that is open
 * or rejected; for one that is applied, the values it wrote alone, and a quiet line that says why.
 * Links to existing records open their regular model pages.
 */
export function ChangeRecords() {
  const { change, answer, catalogue } = useChange();
  useTitle(`${catalogue.nameOf(change.id)} · Records`);
  const written = changeWrites(change, catalogue);
  const rows = writtenRows(written, catalogue.address);
  const { hash, search, key } = useLocation();
  const target = hash.slice(1);
  const outcome = new URLSearchParams(search).get('outcome');
  const flow = outcome && wouldBeOf(answer, change.id)?.catalogue.record(target);
  const fields = flow && flow.kind === 'flows' && outcomesOf(flow.fields).find(([id]) => id === outcome)?.[1];
  const citation = outcome ? { id: outcome, found: !!fields, name: fields && typeof fields.name === 'string' ? fields.name : undefined } : undefined;
  return (
    <article className="reading-article records-article">
      <TitleRow tile={<FileDiff aria-hidden="true" />} title="Records" marks={statusOf(change) === 'open' ? undefined : <ChangeStatus change={change} />} />
      {rows.length === 0 ? <EmptyState title="It writes no record." /> : (
        <WrittenRecords key={key} rows={rows} target={target} citation={citation} note={written.before ? undefined : APPLIED} />
      )}
    </article>
  );
}

/** The rows of what a change writes, as WrittenRecords takes them: each record with its mark, and a link to its page where `address` gives one. */
export function writtenRows(written: ChangeWrites, address: (id: string) => string | undefined): WrittenRow[] {
  return written.records.map((record): WrittenRow => {
    const to = address(record.id);
    const row = { path: record.path, name: record.name, to };
    if (record.verb === 'update') return { mark: '~', ...row, keys: record.keys };
    return { mark: record.verb === 'add' ? '+' : '−', ...row, ...(record.lines !== undefined ? { lines: record.lines } : {}) };
  });
}

/** A decision retires the proposed model. Invalid changes have no preview to replay. */
const NO_REPLAY: Record<string, string> = {
  open: 'An error in this change prevents replay. See the model check on Need.',
  applied: 'These changes are now part of the current model.',
  rejected: 'There is no scenario preview for a rejected change.',
};

/** A scenario removed by the change keeps its old name and has no replay. */
function ProposedScenario({ id, removed, after, before }: { id: string; removed: boolean; after: WouldBe; before: Catalogue }) {
  const scenario = !removed && after.catalogue.record(id);
  const title = scenario ? after.catalogue.nameOf(id) : before.nameOf(id);
  const to = scenario && after.catalogue.address(id);
  const summary = scenario && journeySummary(scenario, after.catalogue, after.answer.walks);
  const name = (
    <>
      <Route aria-hidden="true" />
      <span className="scenario-name">{title}</span>
    </>
  );
  return (
    <li>
      {to && summary ? (
        <Link className="scenario-link" to={to}>
          {name}
          <span className="scenario-count">{summary.breaks && <RowDot />}{summary.words}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      ) : <div className="scenario-removed">{name}</div>}
    </li>
  );
}

/** Replay every affected scenario against the proposed model, including indirectly affected ones. */
export function ChangeScenarios() {
  const { change, answer, catalogue } = useChange();
  useTitle(`${catalogue.nameOf(change.id)} · Scenarios`);
  const after = wouldBeOf(answer, change.id);
  const rows = after ? scenariosTouched(change, after.catalogue).map(({ id, verb }) => ({ id, mark: SIGN[verb] })) : [];
  return (
    <article className="reading-article change-scenarios">
      <TitleRow tile={<Route aria-hidden="true" />} title="Scenarios" marks={statusOf(change) === 'open' ? undefined : <ChangeStatus change={change} />} />
      {!after ? (
        <Text>{NO_REPLAY[statusOf(change)] ?? NO_REPLAY.open}</Text>
      ) : !rows.length ? (
        <EmptyState title="It touches no scenario." />
      ) : (
        <WrittenGroups rows={rows}>
          {row => <ProposedScenario key={row.id} id={row.id} removed={row.mark === '−'} after={after} before={catalogue} />}
        </WrittenGroups>
      )}
    </article>
  );
}

export function ChangeReview() {
  const { change, answer, catalogue } = useChange();
  useTitle(`${catalogue.nameOf(change.id)} · Review`);
  const { key } = useLocation();
  const reading = { change, answer, catalogue, after: wouldBeOf(answer, change.id) };
  return <ReviewContent key={key} reading={reading} status={<ChangeStatus change={change} />} />;
}

/**
 * The route of a scenario under a change, `/changes/<change>/scenarios/<scenario>`: it hands the
 * page of a scenario, as its model, the model as it would be with the change, and the change. A
 * change that is not laid has no such page.
 */
export function AsItWouldBe() {
  const { change = '' } = useParams();
  const state = useOutletContext<ModelState>();
  const after = state.answer !== undefined ? wouldBeOf(state.answer, change) : undefined;
  const handed = useMemo((): ModelState | undefined => (after !== undefined ? { ...state, answer: after.answer, catalogue: after.catalogue, change } : undefined), [state, after, change]);
  if (state.answer === undefined || state.catalogue === undefined) return <Outlet context={state} />;
  if (handed === undefined)
    return (
      <Away>
        <Missing list={state.catalogue.record(change)?.kind === 'changes' ? { to: `/changes/${change}/scenarios`, title: 'Scenarios' } : LIST} />
      </Away>
    );
  return <Outlet context={handed} />;
}
