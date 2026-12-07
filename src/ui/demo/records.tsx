// The pages of the demo that show what the page of a record of one kind shows of its own, from
// parts/records.tsx, with the sample model's content: on one, those of a Data, a flow, also under
// a change, and a rule, and the list of sentences; on the other, those of a change and its review,
// with a change made up beside the sample's, larger than it.
import type { ModelRecord } from '../../model/answer.ts';
import { catalogueOf, problemsOf } from '../../model/catalogue.ts';
import { asItWouldBe, changeWrites, outcomesWritten } from '../../model/diff.ts';
import type { OutcomeWritten } from '../../model/diff.ts';
import { readModel } from '../../model/read.ts';
import { APPLIED, reviewRows, writtenRows } from '../changes.tsx';
import { ModelProblem, RecordLink, RecordLinks, SIGN } from '../common.tsx';
import { Code, NameLink } from '../parts/links.tsx';
import { ProblemList } from '../parts/problems.tsx';
import { FactWords, Outcomes, ReviewPoints, RuleText, SentenceList, States, WrittenRecords } from '../parts/records.tsx';
import type { FactWord, Outcome, StateGroup, WrittenRow } from '../parts/records.tsx';
import type { Tone } from '../parts/tiles.tsx';
import { StateWords } from '../record.tsx';
import { written } from '../rules.tsx';
import { Example, Gallery, Group } from './gallery.tsx';
import { SAMPLE, SAMPLE_FILES } from './sample.ts';

const catalogue = catalogueOf(SAMPLE.records);
/** A record of the sample, which has it. */
const record = (id: string): ModelRecord => catalogue.record(id) as ModelRecord;
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A list field of a record of the sample, as strings. */
const lines = (id: string, field: string): string[] => (Array.isArray(record(id).fields[field]) ? (record(id).fields[field] as unknown[]).map(String) : []);

/** The groups of the states of a Data of the sample, each tag with the flows that set it, as the page of a Data reads them. */
const groupsOf = (data: string): StateGroup[] => [...catalogue.setters(data)].map(([name, tags]) => ({ name, tags: [...tags].map(([tag, flows]) => ({ tag, setters: flows.length === 0 ? undefined : <RecordLinks catalogue={catalogue} ids={flows.map((flow) => flow.id)} /> })) }));

/** A fact of the sample in words: its Data linked, its group, its tags. */
const fact = (data: string, group: string, tags: string[]): FactWord => ({ key: `${data}.${group}`, data: <RecordLink catalogue={catalogue} id={data} />, group, tags });

/** The outcomes of a flow of the sample, as the page of a flow reads them. */
const outcomesOf = (flow: string) =>
  Object.entries(isMap(record(flow).fields.outcomes) ? (record(flow).fields.outcomes as Record<string, unknown>) : {}).map(([id, outcome]) => {
    const fields = isMap(outcome) ? outcome : {};
    return {
      id,
      name: typeof fields.name === 'string' ? fields.name : '',
      ...(fields.when !== undefined ? { when: <StateWords map={fields.when} catalogue={catalogue} /> } : {}),
      sets: fields.set !== undefined ? <StateWords map={fields.set} catalogue={catalogue} /> : undefined,
    };
  });

/** The sample as its fuller change would make it, which has an error of none of its own. */
const AFTER = catalogueOf(asItWouldBe(SAMPLE, 'change-late-cancel-fee')?.records ?? []);
/** The outcomes of a flow as the page of a flow under a change shows them, each with the mark of what the change does to it, from what the flow holds as it would be and as it is. */
const markedOutcomes = (after: Record<string, unknown>, before: Record<string, unknown> | undefined): Outcome[] =>
  outcomesWritten(after, before).map(({ id, fields, verb }: OutcomeWritten) => ({
    id,
    name: typeof fields.name === 'string' ? fields.name : '',
    ...(fields.when !== undefined ? { when: <StateWords map={fields.when} catalogue={AFTER} /> } : {}),
    ...(fields.set !== undefined ? { sets: <StateWords map={fields.set} catalogue={AFTER} /> } : {}),
    ...(verb !== undefined ? { mark: SIGN[verb] } : {}),
  }));
const after = (id: string): Record<string, unknown> => AFTER.record(id)?.fields ?? {};

/** The flow of the sample with the longest name, which has no outcomes; and the same, made up, with two. */
const LONG = 'flow-refund-no-show';
const LONG_WITH_OUTCOMES = { ...record(LONG).fields, outcomes: { ok: { name: 'The fare is given back' }, 'no-answer': { name: 'No answer from the Payment service' } } };

/** States, FactWords, Outcomes, RuleText and SentenceList, as the pages of a Data, a flow, also under a change, a rule and a change show them. */
export function RecordPartsPage() {
  return (
    <Gallery title="A record's parts">
      <Group title="States, the states of a Data">
        <Example name="Card hold: one group, each tag with the flows that set it" wide>
          <States groups={groupsOf('data-hold')} />
        </Example>
        <Example name="Driver: two groups, side by side" wide>
          <States groups={groupsOf('data-driver')} />
        </Example>
        <Example name="a tag no flow sets: made up from Ride event, its sent with its flow left out" wide>
          <States groups={[{ name: 'status', tags: [{ tag: 'queued', setters: <RecordLinks catalogue={catalogue} ids={['flow-queue-event']} /> }, { tag: 'sent' }] }]} />
        </Example>
      </Group>
      <Group title="FactWords, a state map in words">
        <Example name="one fact, one tag: what Hold the fare on the card sets when it is held">
          <FactWords facts={[fact('data-hold', 'status', ['held'])]} />
        </Example>
        <Example name="one fact, several tags: what the rule of the end must hold">
          <FactWords facts={[fact('data-hold', 'status', ['unset', 'charged', 'released', 'refused'])]} />
        </Example>
        <Example name="two facts: what Find the nearest free driver and Mark the ride matched set">
          <FactWords facts={[fact('data-driver', 'status', ['free']), fact('data-ride', 'status', ['matched'])]} />
        </Example>
        <Example name="a Data the model does not have">
          <FactWords facts={[fact('data-tip', 'status', ['paid'])]} />
        </Example>
      </Group>
      <Group title="Outcomes, of a flow">
        <Example name="Hold the fare on the card: two set a fact, one sets none" wide>
          <Outcomes outcomes={outcomesOf('flow-hold-card')} />
        </Example>
        <Example name="each with when: Mark the ride started, one that sets a fact and one that sets none" wide>
          <Outcomes outcomes={outcomesOf('flow-start-ride')} />
        </Example>
        <Example name="a flow with no outcomes: its name is its one outcome" wide>
          <Outcomes outcomes={[{ id: 'ok', name: String(record('flow-ask-ride').fields.name) }]} />
        </Example>
        <Example name="an outcome offered under a list of state maps, any of which may hold, made up since no flow of the sample has one" wide>
          <Outcomes outcomes={[{ id: 'waits', name: 'The ride still waits', when: <StateWords map={[{ 'data-ride': { status: 'requested' } }, { 'data-driver': { status: 'free' }, 'data-hold': { status: ['held', 'release-due'] } }]} catalogue={catalogue} /> }]} />
        </Example>
        <Example name="made up, since the sample's fuller change writes no flow anew: the flow with the longest name given two outcomes, so the one it had is changed, and one is added" wide>
          <Outcomes outcomes={markedOutcomes(LONG_WITH_OUTCOMES, record(LONG).fields)} />
        </Example>
        <Example name="under the sample's fuller change, a flow it adds, Take the fee from the hold: each outcome is added" wide>
          <Outcomes outcomes={markedOutcomes(after('flow-charge-fee'), undefined)} />
        </Example>
        <Example name="made up from Hold the fare on the card: one outcome left as it is, one renamed, and one taken out, last and struck through" wide>
          <Outcomes outcomes={markedOutcomes({ ...record('flow-hold-card').fields, outcomes: { ok: HOLD_OUTCOMES.ok, refused: { ...(HOLD_OUTCOMES.refused as Record<string, unknown>), name: 'The bank refuses the card' } } }, record('flow-hold-card').fields)} />
        </Example>
      </Group>
      <Group title="RuleText, a rule as its file writes it">
        <Example name="a rule of state" wide>
          <RuleText text={written(record('rule-charge-only-held').fields)} />
        </Example>
        <Example name="a rule of the end" wide>
          <RuleText text={written(record('rule-no-hold-left').fields)} />
        </Example>
      </Group>
      <Group title="SentenceList, sentences, plain, with no box">
        <Example name="what the person gave, one line" wide>
          <SentenceList items={lines('change-cache-sessions', 'given').map((line, index) => ({ key: String(index), node: line }))} />
        </Example>
        <Example name="what was assumed, two lines" wide>
          <SentenceList items={lines('change-cache-sessions', 'assumed').map((line, index) => ({ key: String(index), node: line }))} />
        </Example>
        <Example name="with links: what breaks a rule, and where a journey does" wide>
          <SentenceList
            items={[
              {
                key: 'way',
                node: (
                  <>
                    A way from <RecordLink catalogue={catalogue} id="app-rider" /> to <RecordLink catalogue={catalogue} id="system-payment" />
                  </>
                ),
              },
              {
                key: 'end',
                node: (
                  <>
                    <RecordLink catalogue={catalogue} id="scenario-cancel-a-ride" /> at its ending <Code>hold-left</Code>
                  </>
                ),
              },
              {
                key: 'journey',
                node: <NameLink to="/scenarios/scenario-cancel-a-ride">{catalogue.nameOf('scenario-cancel-a-ride')} · at its ending hold-left</NameLink>,
              },
            ]}
          />
        </Example>
      </Group>
    </Gallery>
  );
}

/** The points of the review of the sample's small change, by id. */
const POINTS = Object.entries(isMap(record('review-cache-sessions').fields.points) ? (record('review-cache-sessions').fields.points as Record<string, Record<string, unknown>>) : {});
const point = (id: string): Record<string, unknown> => POINTS.find(([each]) => each === id)?.[1] ?? {};

/** The problems the check tells at the review of the sample's fuller change, where the review says it read the change before it was last written. */
const REVIEW_FILE = 'reviews/review-late-cancel-fee.yaml';
const BEHIND = problemsOf(readModel(SAMPLE_FILES.map((file) => (file.path === REVIEW_FILE ? { ...file, text: file.text.replace(/^read: .*$/m, 'read: "00000000"') } : file))).problems, REVIEW_FILE);

/** The rows of a change over the sample, as the page of a change shows them: its fields are those given, with a name and a prompt. */
const rowsOf = (fields: Record<string, unknown>) => writtenRows(changeWrites({ kind: 'changes', id: 'change-demo', file: 'changes/change-demo.yaml', fields: { name: 'A change', prompt: 'Make it so.', ...fields } }, catalogue), catalogue.address);

/** The steps of Cancel a ride, as its file holds them. */
const STEPS = Array.isArray(record('scenario-cancel-a-ride').fields.steps) ? (record('scenario-cancel-a-ride').fields.steps as unknown[]) : [];
/** The outcomes of Hold the fare on the card, as its file holds them. */
const HOLD_OUTCOMES = isMap(record('flow-hold-card').fields.outcomes) ? (record('flow-hold-card').fields.outcomes as Record<string, unknown>) : {};

/**
 * A change made up to look as a real one would, "Keep rides for seven years", of the ride app, in
 * the shape WrittenRecords takes: it adds two records, updates four and removes one. Seven records
 * are more than five, so its rows are closed at first.
 */
const KEEP_RIDES: readonly WrittenRow[] = [
  {
    mark: '+',
    path: 'stores/store-archive',
    name: 'Ride archive',
    lines: `name: Ride archive
in: system-rides
kind: files
technology: tech-s3
description: Finished rides, kept for seven years and then deleted.
resources:
  resource-archived-rides:
    name: Archived rides
    kind: blob
  resource-archive-index:
    name: Archive index
    kind: table`,
  },
  {
    mark: '+',
    path: 'connections/connection-api-archive',
    name: 'Copy a finished ride to the archive',
    lines: `name: Copy a finished ride to the archive
from: app-api
to: store-archive
access: write
data: data-ride`,
  },
  {
    mark: '~',
    path: 'stores/store-db',
    name: 'Rides database',
    keys: [{ key: 'description', was: { text: 'The rides, and the holds on cards.' }, now: { text: 'The rides and the holds on cards, until ninety days after each ride ends.' } }],
  },
  {
    mark: '~',
    path: 'flows/flow-close-ride',
    name: 'Close a ride',
    keys: [
      {
        key: 'outcomes',
        entries: [
          { same: 'closed:\n  name: The ride is closed\n  set: { data-ride: { status: closed } }' },
          { same: 'disputed:\n  name: The fare is disputed\n  set: { data-ride: { status: disputed } }' },
          { changed: [{ same: 'refunded:' }, { was: '  name: The fare is given back' }, { now: '  name: The fare is given back in full' }, { same: '  set: { data-ride: { status: refunded } }' }] },
          { put: 'archived:\n  name: The ride is moved to the archive\n  set: { data-ride: { status: archived } }' },
        ],
      },
    ],
  },
  {
    mark: '~',
    path: 'scenarios/scenario-finish-and-pay',
    name: 'Finish the ride and pay',
    keys: [
      {
        key: 'steps',
        entries: [
          { asBefore: '4 steps as before' },
          { same: '- flow-find-hold' },
          { changed: [{ same: '- flow: flow-charge-hold' }, { was: '  "on": { declined: next }' }, { now: '  "on": { declined: unpaid }' }] },
          { put: '- flow: flow-copy-to-archive\n  in: app-api\n  when: { data-ride: { status: finished } }' },
          { same: '- flow-update-hold' },
        ],
      },
    ],
  },
  {
    mark: '~',
    path: 'apps/app-api',
    name: 'Ride API',
    keys: [{ key: 'technology', was: { yaml: '- tech-go\n- tech-sqlite' }, out: true }],
  },
  {
    mark: '−',
    path: 'flows/flow-purge-rides',
    name: 'Purge rides older than two years',
    lines: `name: Purge rides older than two years
at: app-api
outcomes:
  purged:
    name: The old rides are deleted
    set: { data-ride: { status: purged } }
  none:
    name: No ride is old enough`,
  },
];

/** WrittenRecords and ReviewPoints, as the pages Records and Review of a change show them. */
export function ChangePartsPage() {
  const change = record('change-cache-sessions');
  return (
    <Gallery title="A change's parts">
      <Group title="WrittenRecords, the records a change writes">
        <Example name="the sample's change, open: a connection added, not yet in the model, and a store whose description it writes anew; two records, so both open" wide>
          <WrittenRecords title="Records" rows={writtenRows(changeWrites(change, catalogue), catalogue.address)} />
        </Example>
        <Example name="the same change, applied: the values it wrote alone, and the line that says why" wide>
          <WrittenRecords title="Records" rows={writtenRows(changeWrites({ ...change, fields: { ...change.fields, status: 'applied' } }, catalogue), catalogue.address)} note={APPLIED} />
        </Example>
        <Example name="a record removed, quiet and struck through, and one updated in two keys: one taken out, one written anew" wide>
          <WrittenRecords title="Records" rows={rowsOf({ update: { 'apps/app-api': { technology: null, description: 'Takes every call of both apps, and keeps the rides.' } }, remove: [`flows/${LONG}`] })} />
        </Example>
        <Example name="a list and a map of entries: of Cancel a ride's steps one gone and one changed; of Hold the fare on the card's outcomes one renamed and one put in" wide>
          <WrittenRecords
            title="Records"
            rows={rowsOf({
              update: {
                'scenarios/scenario-cancel-a-ride': { steps: STEPS.filter((step) => step !== 'flow-ask-release').map((step) => (isMap(step) && step.flow === 'flow-release-hold' ? { ...step, on: { ...(step.on as Record<string, unknown>), exhausted: 'next' } } : step)) },
                'flows/flow-hold-card': { outcomes: { ...HOLD_OUTCOMES, 'no-answer': { name: 'No answer from the Payment service in time' }, expired: { name: 'The card has expired' } } },
              },
            })}
          />
        </Example>
        <Example name="made up, Keep rides for seven years: seven records, so closed at first; a record of twelve lines cut at eight, a key taken out, and four steps as before" wide>
          <WrittenRecords title="Records" rows={KEEP_RIDES} />
        </Example>
      </Group>
      <Group title="ReviewPoints, the points of a review in rows that open">
        <Example name="the review of the sample's fuller change: the points still open first, and open, a block reopened among them; those answered after them, closed: blocks fixed, declined, closed and settled, and a note declined; Close all at the head" wide>
          <ReviewPoints title="Review" points={reviewRows(record('review-late-cancel-fee'), catalogue)} />
        </Example>
        <Example name="the review of the sample's small change: one block open, one note fixed" wide>
          <ReviewPoints title="Review" points={reviewRows(record('review-cache-sessions'), catalogue)} />
        </Example>
        <Example name="every point closed: Open all at the head" wide>
          <ReviewPoints title="Review" points={reviewRows(record('review-late-cancel-fee'), catalogue).map((row) => ({ ...row, opened: false }))} />
        </Example>
        <Example name="with the problems of the review's own file over the rows: the review read the change before it was last written" wide>
          <ReviewPoints
            title="Review"
            points={reviewRows(record('review-late-cancel-fee'), catalogue).slice(0, 2)}
            above={
              <ProblemList>
                {BEHIND.map((problem, index) => (
                  <ModelProblem key={index} problem={problem} />
                ))}
              </ProblemList>
            }
          />
        </Example>
        <Example name="one point alone, with nothing to say but its name: no chevron, it does not open, and there is no Open all" wide>
          <ReviewPoints title="Review" points={[{ key: 'settled', name: String(point('lost-on-restart').name), block: false, status: 'Settled', opened: false, about: [], thread: [] }]} />
        </Example>
        <Example name="each status in its tone, with nothing to say: open, fixed, declined, closed, reopened and settled" wide>
          <ReviewPoints
            title="Review"
            points={[
              ['Open', 'info'],
              ['Fixed', 'caution'],
              ['Declined', 'warning'],
              ['Closed', 'success'],
              ['Reopened', 'warning'],
              ['Settled', undefined],
            ].map(([status, tone]) => ({ key: String(status), name: String(point('no-limit').name), block: true, status: String(status), tone: tone as Tone | undefined, opened: false, about: [], thread: [] }))}
          />
        </Example>
      </Group>
    </Gallery>
  );
}
