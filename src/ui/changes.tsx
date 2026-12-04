// The changes: their list, and the pages of one. A change takes the sidebar, as a scenario does
// with its steps: its name, its four pages, Need, Records, Scenarios and Review, each at an
// address of its own, and the way back to Changes. Under it, a flow it adds or updates and each
// scenario it touches have a page of their own, drawn on the model as it would be with the change.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FileDiff, FileText, MessagesSquare } from 'lucide-react';
import { matchPath, Outlet, useMatch, useOutletContext, useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import { catalogueOf, problemsOf } from '../model/catalogue.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { writtenBy } from '../model/change.ts';
import { asItWouldBe, changeWrites, scenariosTouched } from '../model/diff.ts';
import type { ChangeWrites } from '../model/diff.ts';
import { ModelProblem, NameOf, SIGN, useModel } from './common.tsx';
import { List } from './models.tsx';
import { SideNavigation } from './parts/frame.tsx';
import { iconOf, KindTile } from './parts/kinds.tsx';
import { Code, Missing, NameLink, Quiet } from './parts/links.tsx';
import { GridRow } from './parts/lists.tsx';
import { EmptyState, Section, SectionStack, TextPanel } from './parts/panels.tsx';
import { ProblemList } from './parts/problems.tsx';
import { ReviewPoints, SentenceList, WrittenMark, WrittenRecords } from './parts/records.tsx';
import type { ReviewRow, WrittenRow } from './parts/records.tsx';
import { Mark } from './parts/tiles.tsx';
import type { Tone } from './parts/tiles.tsx';
import { Crumbs, LargeTitle, TitleRow, useTitle } from './parts/titles.tsx';
import { ids, RecordBody } from './record.tsx';
import type { Written } from './record.tsx';
import type { ModelState } from './shell.tsx';

const COLS = 'minmax(0, 1fr) 120px 200px';
const LIST = { to: '/changes', title: 'Changes' };
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const STATUS: Record<string, { words: string; tone?: Tone }> = { open: { words: 'Open', tone: 'info' }, applied: { words: 'Applied', tone: 'success' }, rejected: { words: 'Rejected' } };
const statusOf = (change: ModelRecord): string => (typeof change.fields.status === 'string' ? change.fields.status : 'open');

/** The review of a change: the record of the same name, with `review-` for `change-`. */
const reviewOf = (catalogue: Catalogue, change: ModelRecord): ModelRecord | undefined => catalogue.record(`review-${change.id.slice('change-'.length)}`);

/** The points of a review, each by its id. */
const pointsOf = (review: ModelRecord | undefined): [string, Record<string, unknown>][] => (isMap(review?.fields.points) ? Object.entries(review.fields.points).map(([id, point]): [string, Record<string, unknown>] => [id, isMap(point) ? point : {}]) : []);

/**
 * A review in words, as `seefore list changes` tells who is next: none; how many blocks are open;
 * else how many points are fixed and wait to be read again; else how many blocks are declined or
 * reopened; else nothing open.
 */
function reviewWords(review: ModelRecord | undefined): string {
  if (review === undefined) return 'Not reviewed';
  const points = pointsOf(review).map(([, point]) => ({ block: point.severity === 'block', status: typeof point.status === 'string' ? point.status : 'open' }));
  const blocks = (...statuses: string[]) => points.filter((point) => point.block && statuses.includes(point.status)).length;
  const words = (count: number) => `${count} ${count === 1 ? 'block' : 'blocks'} open`;
  const fixed = points.filter((point) => point.status === 'fixed').length;
  if (blocks('open') > 0) return words(blocks('open'));
  if (fixed > 0) return `${fixed} fixed, not read again`;
  return blocks('declined', 'reopened') > 0 ? words(blocks('declined', 'reopened')) : 'Nothing open';
}

/** The changes, `/changes`: the open ones first, each with its status and its review. */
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
        <List label="Changes" empty="" heading={['Change', 'Status', 'Review']} cols={COLS}>
          {changes.map((change) => {
            const status = STATUS[statusOf(change)] ?? { words: statusOf(change) };
            return (
              <GridRow
                key={change.id}
                to={`/changes/${change.id}`}
                cols={COLS}
                tile={<KindTile kind="changes" size="sm" />}
                name={<NameOf record={change} />}
                cells={[<Mark tone={status.tone}>{status.words}</Mark>, statusOf(change) === 'open' ? reviewWords(reviewOf(catalogue, change)) : '']}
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

/** What an address is under a change: one of its pages, a flow under it, or a scenario under it; none elsewhere. */
export function changeAt(pathname: string): { change: string; flow?: string; scenario?: string } | undefined {
  for (const page of CHANGE_PAGES) {
    const found = matchPath(`/changes/:change${page.at}`, pathname);
    if (found !== null) return { change: found.params.change ?? '' };
  }
  const flow = matchPath('/changes/:change/flows/:id', pathname);
  if (flow !== null) return { change: flow.params.change ?? '', flow: flow.params.id ?? '' };
  const scenario = matchPath('/changes/:change/scenarios/:id', pathname);
  if (scenario !== null) return { change: scenario.params.change ?? '', scenario: scenario.params.id ?? '' };
  return undefined;
}

/**
 * The model as it would be with a change, as the pages under the change read it: the answer; its
 * catalogue, by which a scenario, and a flow the change adds or updates, leads to its page under
 * the change, and any other record where it leads today; and those flows, each with what the
 * change does to it.
 */
export type WouldBe = { answer: ModelAnswer; catalogue: Catalogue; flows: ReadonlyMap<string, 'add' | 'update'> };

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
  const flows = new Map(writtenBy(change.fields).flatMap((each): [string, 'add' | 'update'][] => (each.folder === 'flows' && each.verb !== 'remove' && plain.record(each.id)?.kind === 'flows' ? [[each.id, each.verb]] : [])));
  const address = (record: string): string | undefined =>
    plain.record(record)?.kind === 'scenarios' ? `/changes/${id}/scenarios/${record}` : flows.has(record) ? `/changes/${id}/flows/${record}` : plain.address(record);
  return { answer: after, catalogue: { ...plain, address }, flows };
}

/** What stands in the place of a page of a change where there is none to show: while the model is read, or where the address names no change. */
function Away({ children }: { children: ReactNode }) {
  useTitle('Changes');
  return <>{children}</>;
}

/**
 * A change, at `/changes/<change>` and under it: it takes the sidebar, with its name, its pages,
 * the one the reader is on lit, and Records on a flow under it, and the way back to Changes; and
 * the page the address names stands beside it. An address that names no change says so.
 */
export function ChangeFrame() {
  const { change: id = '' } = useParams();
  const state = useOutletContext<ModelState>();
  const { catalogue, side, line } = useModel();
  const flow = useMatch('/changes/:change/flows/:id') !== null;
  const change = catalogue?.record(id);
  if (catalogue === undefined) return <Away>{line}</Away>;
  if (change?.kind !== 'changes')
    return (
      <Away>
        <Missing list={LIST} />
      </Away>
    );
  const entries = CHANGE_PAGES.map((page) => ({ to: `/changes/${id}${page.at}`, icon: page.icon, title: page.title, lit: page.at === '/records' && flow }));
  return (
    <>
      {side !== null && createPortal(<SideNavigation title={catalogue.nameOf(id)} label="The change" entries={entries} back={LIST} />, side)}
      <Outlet context={state} />
    </>
  );
}

/** The change a page of it is of, and the model; the frame of a change draws its pages only once the model is read and has the change. */
function useChange(): { change: ModelRecord; answer: ModelAnswer; catalogue: Catalogue; crumbs: HTMLElement | null } {
  const { change: id = '' } = useParams();
  const { answer, catalogue, crumbs } = useModel();
  return { change: catalogue?.record(id) as ModelRecord, answer: answer as ModelAnswer, catalogue: catalogue as Catalogue, crumbs };
}

/** The title row of each page of a change: its name, and its status. */
function ChangeTitle({ change }: { change: ModelRecord }) {
  const status = STATUS[statusOf(change)] ?? { words: statusOf(change) };
  return <TitleRow tile={<KindTile kind="changes" size="sm" />} title={<NameOf record={change} />} marks={<Mark tone={status.tone}>{status.words}</Mark>} />;
}

/** The page Need of a change, `/changes/<change>`: what was asked for, why it was rejected, what the person gave and what was assumed without them, and what the check says with it. */
export function ChangeNeed() {
  const { change, answer, catalogue } = useChange();
  useTitle(catalogue.nameOf(change.id));
  const { fields } = change;
  return (
    <>
      <ChangeTitle change={change} />
      <SectionStack>
        {typeof fields.prompt === 'string' && (
          <Section title="Asked for">
            <TextPanel>{fields.prompt}</TextPanel>
          </Section>
        )}
        {typeof fields.why === 'string' && (
          <Section title="Why it was rejected">
            <TextPanel>{fields.why}</TextPanel>
          </Section>
        )}
        <Lines title="Given by the person" lines={ids(fields.given)} />
        <Lines title="Assumed without them" lines={ids(fields.assumed)} />
        <Told change={change} answer={answer} />
      </SectionStack>
    </>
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

/** What the check says of the change: its own form, and what the model would newly say with it; or, while nothing is said, that it is laid with nothing new. */
function Told({ change, answer }: { change: ModelRecord; answer: ModelAnswer }) {
  const told = problemsOf(answer.problems, change.file);
  const laid = answer.laid?.some((each) => each.change === change.id) === true;
  return (
    <Section title="The check, with this change">
      {told.length === 0 ? (
        <TextPanel>{laid ? 'Laid over the model, it brings nothing new.' : statusOf(change) === 'open' ? 'Not laid over the model.' : 'Decided: read in its form alone.'}</TextPanel>
      ) : (
        <ProblemList>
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
 * A flow it adds or updates leads to its page under the change; any other record where it leads
 * today.
 */
export function ChangeRecords() {
  const { change, answer, catalogue } = useChange();
  useTitle(`${catalogue.nameOf(change.id)} · Records`);
  const written = changeWrites(change, catalogue);
  const flows = wouldBeOf(answer, change.id)?.flows;
  const address = (id: string): string | undefined => (flows?.has(id) === true ? `/changes/${change.id}/flows/${id}` : catalogue.address(id));
  return (
    <>
      <ChangeTitle change={change} />
      <SectionStack>{written.records.length === 0 ? <EmptyState title="It writes no record." /> : <WrittenRecords title="Records" rows={writtenRows(written, address)} note={written.before ? undefined : APPLIED} />}</SectionStack>
    </>
  );
}

/** The rows of what a change writes, as WrittenRecords takes them: each record with its mark, and a link to its page where `address` gives one. */
export function writtenRows(written: ChangeWrites, address: (id: string) => string | undefined): WrittenRow[] {
  return written.records.map((record): WrittenRow => {
    const to = address(record.id);
    const link = to !== undefined ? <NameLink to={to}>{record.name}</NameLink> : undefined;
    const row = { path: record.path, name: record.name, ...(link !== undefined ? { link } : {}) };
    if (record.verb === 'update') return { mark: '~', ...row, keys: record.keys };
    return { mark: record.verb === 'add' ? '+' : '−', ...row, ...(record.lines !== undefined ? { lines: record.lines } : {}) };
  });
}

const SCENARIO_COLS = 'minmax(0, 1fr) 160px';

/** Why a change that is not laid has no scenarios to list: decided, or with an error of its own. */
const NOT_LAID: Record<string, string> = {
  open: 'Not laid over the model: it has an error of its own, which Need tells.',
  applied: 'Applied: what it wrote is in the model now, so it is laid over it no more.',
  rejected: 'Rejected: it is laid over the model no more.',
};

/**
 * The page Scenarios of a change, `/changes/<change>/scenarios`: the scenarios it touches, and
 * what it does to each. A row opens the scenario's page under the change, drawn on the model as
 * it would be; that of a scenario it removes does not open. A change that is not laid says why it
 * has no list.
 */
export function ChangeScenarios() {
  const { change, answer, catalogue } = useChange();
  useTitle(`${catalogue.nameOf(change.id)} · Scenarios`);
  const after = wouldBeOf(answer, change.id);
  return (
    <>
      <ChangeTitle change={change} />
      <SectionStack>
        <Section title="Scenarios">
          {after === undefined ? (
            <TextPanel>
              <Quiet>{NOT_LAID[statusOf(change)] ?? NOT_LAID.rejected}</Quiet>
            </TextPanel>
          ) : (
            <List label="Scenarios" empty="It touches no scenario." heading={['Scenario', 'Change']} cols={SCENARIO_COLS}>
              {scenariosTouched(change, after.catalogue).map(({ id, verb }) => (
                <GridRow
                  key={id}
                  to={verb === 'remove' ? undefined : after.catalogue.address(id)}
                  cols={SCENARIO_COLS}
                  tile={<KindTile kind="scenarios" size="sm" />}
                  name={after.catalogue.record(id) !== undefined ? after.catalogue.nameOf(id) : catalogue.nameOf(id)}
                  cells={[<WrittenMark sign={SIGN[verb]} />]}
                />
              ))}
            </List>
          )}
        </Section>
      </SectionStack>
    </>
  );
}

const POINT_STATUS: Record<string, Tone | undefined> = { open: 'info', fixed: 'caution', declined: 'warning', closed: 'success', reopened: 'warning', settled: undefined };
/** Whether a point is still open: no one has answered it yet, or it was read again and opened anew. */
const stillOpen = (status: string): boolean => status === 'open' || status === 'reopened';

/** The page Review of a change, `/changes/<change>/review`: its review, or that it has none. */
export function ChangeReview() {
  const { change, answer, catalogue } = useChange();
  useTitle(`${catalogue.nameOf(change.id)} · Review`);
  const review = reviewOf(catalogue, change);
  return (
    <>
      <ChangeTitle change={change} />
      <SectionStack>
        {review === undefined ? (
          <EmptyState title="Not reviewed yet.">No review has read this change.</EmptyState>
        ) : (
          <Review review={review} catalogue={catalogue} answer={answer} />
        )}
      </SectionStack>
    </>
  );
}

/**
 * The review of a change: the problems of its own file, in no section of their own, then a row for
 * each point, its name, its weight and its status, that opens on where to look, the finding, what
 * must hold for it to close, and its thread. The points still open come first, and are open at
 * the start; the rest are closed.
 */
function Review({ review, catalogue, answer }: { review: ModelRecord; catalogue: Catalogue; answer: ModelAnswer }) {
  const own = problemsOf(answer.problems, review.file);
  const problems =
    own.length > 0 ? (
      <ProblemList>
        {own.map((problem, index) => (
          <ModelProblem key={index} problem={problem} />
        ))}
      </ProblemList>
    ) : undefined;
  const rows = reviewRows(review, catalogue);
  if (rows.length === 0)
    return (
      <Section title="Review">
        <SectionStack>
          {problems}
          <EmptyState title="No points.">The reading found nothing to answer.</EmptyState>
        </SectionStack>
      </Section>
    );
  return <ReviewPoints title="Review" points={rows} above={problems} />;
}

/** The points of a review as its rows show them: those still open first, and open at the start, then the rest, closed; each in the order of the file. */
export function reviewRows(review: ModelRecord, catalogue: Catalogue): ReviewRow[] {
  const points = pointsOf(review).map(([id, point]) => ({ id, point, status: typeof point.status === 'string' ? point.status : 'open' }));
  return [...points.filter((each) => stillOpen(each.status)), ...points.filter((each) => !stillOpen(each.status))].map(
    ({ id, point, status }): ReviewRow => ({
      key: id,
      name: typeof point.name === 'string' ? point.name : id,
      block: point.severity === 'block',
      status: status.charAt(0).toUpperCase() + status.slice(1),
      tone: POINT_STATUS[status],
      opened: stillOpen(status),
      about: ids(point.about).map((address) => ({ key: address, node: <Address address={address} catalogue={catalogue} /> })),
      finding: typeof point.finding === 'string' ? point.finding : undefined,
      closes: typeof point.recommendation === 'string' ? point.recommendation : undefined,
      thread: ids(point.comments),
    }),
  );
}

/** An address of a point: the need, or a record with what follows `#`, linked to the record's page where it is there. */
function Address({ address, catalogue }: { address: string; catalogue: Catalogue }) {
  if (address === 'need') return <Quiet>the need</Quiet>;
  const [path = '', part] = address.split('#');
  const id = path.slice(path.indexOf('/') + 1);
  const to = catalogue.address(id);
  const words = `${catalogue.nameOf(id)}${part !== undefined ? ` · ${part}` : ''}`;
  return to !== undefined ? <NameLink to={to}>{words}</NameLink> : <Code>{address}</Code>;
}

// ---- under a change: the model as it would be

/**
 * A flow under a change, `/changes/<change>/flows/<flow>`: its page as it would be with the
 * change, with what the change does to it and to each of its outcomes, against the flow as it is,
 * and its steps, each a link to its scenario under the change at that step. Its crumbs lead to the
 * records of the change. A change that is not laid, or a flow the model as it would be has not,
 * has no such page.
 */
export function ChangeFlow() {
  const { id = '' } = useParams();
  const { change, answer, catalogue, crumbs } = useChange();
  const after = wouldBeOf(answer, change.id);
  const flow = after?.catalogue.record(id);
  const records = `/changes/${change.id}/records`;
  useTitle(after !== undefined && flow?.kind === 'flows' ? after.catalogue.nameOf(id) : catalogue.nameOf(change.id));
  if (after === undefined || flow?.kind !== 'flows') return <Missing list={{ to: records, title: 'Records' }} />;
  const verb = after.flows.get(id);
  const before = catalogue.record(id);
  const written: Written | undefined = verb === 'add' ? { verb } : verb === 'update' && before !== undefined ? { verb, before } : undefined;
  return (
    <>
      <Crumbs into={crumbs} trail={[{ to: records, title: catalogue.nameOf(change.id) }]} here={after.catalogue.nameOf(id)} />
      <RecordBody record={flow} catalogue={after.catalogue} answer={after.answer} written={written} />
    </>
  );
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
