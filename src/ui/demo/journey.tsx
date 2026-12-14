// The pages of the demo that show the parts of the page of a scenario and of the side panel: the
// steps, the bar and the side panel, with the sample's scenarios walked to each place, as the page
// reads it there: most on Ask for a ride, and what breaks a rule on Cancel a ride. And what the
// other pages of the demo take from those walks.
import type { ReactNode } from 'react';
import type { ModelRecord } from '../../model/answer.ts';
import { catalogueOf, problemsOf } from '../../model/catalogue.ts';
import { courseIn, factsOf, itemsOf } from '../../model/follow.ts';
import {
  afterWords,
  brokenAt,
  dataPanel,
  endingWords,
  endLists,
  factEntries,
  factsPanel,
  journeyEntries,
  journeyPlace,
  linePanel,
  momentsOf,
  opens,
  resultButtons,
  settle,
  standOf,
  startButtons,
  startWords,
  stepRows,
  stepWords,
  thingPanel,
} from '../../model/reading.ts';
import type { Button as Choice, FactEntry, Panel, Place, Scene, Stand, Words } from '../../model/reading.ts';
import { scenarioView, thingsOf, withRows } from '../../model/view.ts';
import { RecordLink, RecordLinks } from '../common.tsx';
import { answerOf } from '../example.ts';
import { recordKind, SidePanel } from '../panel.tsx';
import { BarQuiet, BarText, EndList, EndLists, JourneyBar, Line, Lines, NotWalked, ProblemLines, Results } from '../parts/bar.tsx';
import { CanvasEmpty } from '../parts/field.tsx';
import { FOLD } from '../parts/frame.tsx';
import { CanvasFrame } from '../parts/panels.tsx';
import { NameLink, Said } from '../parts/links.tsx';
import { FactsList, Tag } from '../parts/sidepanel.tsx';
import { BreakDot, PanelStep, RowDot, StepsList } from '../parts/steps.tsx';
import { Example, Gallery, Group } from './gallery.tsx';
import { SAMPLE, SAMPLE_FILES } from './sample.ts';

const catalogue = catalogueOf(SAMPLE.records);
const things = thingsOf(SAMPLE.records);
const nothing = () => undefined;

/** A scenario of the sample as the page reads it: its record, its course, the journeys the check found, its drawing with the rows of its stores, and the problems of its file. */
function walkOf(id: string) {
  const scenario = catalogue.record(id) as ModelRecord;
  const course = courseIn(SAMPLE, id);
  const view = withRows(scenarioView(SAMPLE.records, id), itemsOf(course));
  return { id, scenario, course, view, journeys: SAMPLE.walks?.[id]?.journeys ?? [], problems: problemsOf(SAMPLE.problems, scenario.file) };
}
type Walked = ReturnType<typeof walkOf>;
type Journey = Walked['journeys'][number];

/** Ask for a ride: one start, steps with three results and more, steps skipped, and three endings that require what they hold. Most places of these pages stand on it. */
const ASK = walkOf('scenario-ask-for-a-ride');
/** Cancel a ride, which the sample makes break a rule: one of its journeys ends with the card still held. */
const CANCEL = walkOf('scenario-cancel-a-ride');

/** A journey of a scenario of the sample, by its ending, and by a result it takes where two reach that ending. */
const journeyOf = (walked: Walked, ending: string, taking?: string): Journey => walked.journeys.find((journey) => journey.ending === ending && (taking === undefined || journey.moves.some((move) => move.outcome === taking))) as Journey;
/** Ask for a ride's journeys by what they show: a driver takes the ride; no free driver is near, so the hold is released. */
const MATCHED = journeyOf(ASK, 'matched');
const NONE_NEAR = journeyOf(ASK, 'no-driver', 'none');
/** Cancel a ride's journeys: all goes well; the ride has already started; the Payment service answers none of the tries to release the hold, and the card is left held. */
const CANCELLED = journeyOf(CANCEL, 'cancelled');
const TOO_LATE = journeyOf(CANCEL, 'too-late');
const HOLD_LEFT = journeyOf(CANCEL, 'hold-left');

/** A scenario as the page reads it at a place: the path, where the reader stands, the case shown at step 0, and the facts there. */
function at(walked: Walked, asked: Place) {
  const { course, view } = walked;
  const { place, path } = settle(course, asked);
  const stand = standOf(path, place);
  const shown = path?.start ?? course.starts[0];
  const moments = momentsOf(course, path, stand, shown);
  const scene: Scene = { catalogue, view, things, kindWords: recordKind, reading: { course, path, stand, now: moments.now, changed: moments.changed, start: shown } };
  return { walked, place, path, stand, shown, moments, scene };
}
type At = ReturnType<typeof at>;

/** Step 0 of Ask for a ride, before a case is taken; and of Cancel a ride, which tells the problems of its file there. */
const ZERO = at(ASK, { taken: [] });
const CANCEL_ZERO = at(CANCEL, { taken: [] });
/** At holding the fare on the card, on the journey where a driver takes the ride: one of three results taken, and the steps that release the hold ahead and skipped. */
const HOLDING = at(ASK, journeyPlace(MATCHED, 4));
/** At offering the ride, on that journey: the first driver asked takes it. */
const OFFERING = at(ASK, journeyPlace(MATCHED, 10));
/** At finding a free driver, on the journey where none is near: marking the driver busy is ahead and skipped. */
const FINDING = at(ASK, journeyPlace(NONE_NEAR, 9));
/** At saving how the hold ended, on that journey: the hold was just released, and the ride event is not set yet. */
const RELEASED = at(ASK, journeyPlace(NONE_NEAR, 19));
/** At the end where a driver has taken the ride, which requires four facts. */
const MATCHED_END = at(ASK, journeyPlace(MATCHED));
/** At marking the ride cancelled, on the journey of Cancel a ride where all goes well. */
const CANCELLING = at(CANCEL, journeyPlace(CANCELLED, 2));
/** At the end where the ride has already started, which leaves three Data unchanged. */
const TOO_LATE_END = at(CANCEL, journeyPlace(TOO_LATE));
/** At the end where the Payment service answers none of the tries to release the hold, and the card is left held: it breaks a rule. */
const HOLD_LEFT_END = at(CANCEL, journeyPlace(HOLD_LEFT));

/** Words as the page of a scenario says them here: a name that opens a panel on its drawing is a button. */
const saidIn = (walked: Walked) => (words: Words) => <Said words={words} opens={(id) => opens({ catalogue, view: walked.view, data: true }, id)} onOpen={nothing} />;
const said = saidIn(ASK);

/** The results the bar offers at a place, as the page reads them. */
export function choicesAt({ walked, stand, place }: At): Choice[] {
  return stand.kind === 'zero' ? startButtons(walked.course, catalogue, place.start) : stand.kind === 'stop' ? resultButtons(walked.course, catalogue, stand.stop) : [];
}

/** The results at holding the fare: the one taken, and two to take. */
export const RESULTS: readonly Choice[] = choicesAt(HOLDING);
/** The results at marking the ride cancelled, on the journey where all goes well: the one taken, and one that cannot happen here, since the ride has not started. */
export const WITH_OFF: readonly Choice[] = choicesAt(CANCELLING);
/** The starting case at step 0 of Ask for a ride. */
export const STARTS: readonly Choice[] = choicesAt(ZERO);
/** The journeys of Jump to, on Cancel a ride, one of which breaks a rule; and the one the reader is on. */
export const ENTRIES = journeyEntries(CANCEL.course, catalogue, CANCEL.journeys);
export const ON = CANCEL.journeys.indexOf(CANCELLED);
/** The problems told at step 0 of Cancel a ride. */
export const TOLD = CANCEL.problems.filter((problem) => problem.severity !== 'info' || problem.rule === 'scenario-incomplete');
/**
 * Words with a name that opens its panel, and one that does not: made up, since each name the
 * sample's scenarios say is drawn on their page. They are the words of the step that asks the
 * Billing service to hold the fare, and the Session cache, which Ask for a ride does not draw.
 */
export const WORDS: Words = [...stepWords(ASK.course, catalogue, 2).slice(0, -1), ', not to ', { id: 'store-sessions', name: catalogue.nameOf('store-sessions') }, '.'];
export { said };

/** The steps of the sidebar at a place, as the page draws them; `under` the fuller change, which rewrites Cancel a ride. */
function Steps({ place, under }: { place: At; under?: boolean }) {
  const { walked, path, stand, shown } = place;
  const { course } = walked;
  return (
    <StepsList
      under={under === true ? { says: `Changed by ${catalogue.nameOf('change-late-cancel-fee')}`, back: { to: '/changes/change-late-cancel-fee/scenarios', title: 'Back to the change' } } : undefined}
      name={catalogue.nameOf(walked.id)}
      trigger={shown?.trigger?.name !== undefined && shown.trigger.name !== '' ? shown.trigger.name : catalogue.nameOf(walked.id)}
      stand={stand}
      steps={stepRows(course, catalogue, path, stand)}
      ending={path?.end !== undefined ? { words: endingWords(course, path.end.ending), breaks: path.end.broken.length > 0 } : undefined}
      onZero={nothing}
      onStep={nothing}
      onEnd={nothing}
    />
  );
}

/** The steps of Cancel a ride that release the hold, as the sample writes them. */
const RELEASE = `  - flow-ask-release
  - flow-find-hold
  - flow: flow-release-hold
    on:
      expired: next
      no-answer: retry
      exhausted: hold-left
  - flow-update-hold
`;

/** Those steps written once, as a hidden scenario: so the release of a hold is written where two journeys share it. */
const RELEASE_ONCE = `name: Release the hold
hidden: true
steps:
  - flow-ask-release
  - flow-find-hold
  - flow: flow-release-hold
    on:
      expired: next
      no-answer: retry
      exhausted: left
  - flow: flow-update-hold
    on:
      ok: released
ends:
  released:
    name: The hold is released or has expired.
    require:
      data-hold:
        status:
          - released
          - expired
  left:
    name: Billing still shows the fare as held.
`;

/**
 * Cancel a ride where a step enters that scenario in place of those steps: made here, as the sample
 * has no step that enters a scenario. The reader stands where the journey in which all goes well
 * has come out of it. Made once, when it is first drawn.
 */
let entering: { catalogue: ReturnType<typeof catalogueOf>; place: At } | undefined;
function enteringOnce(): { catalogue: ReturnType<typeof catalogueOf>; place: At } {
  if (entering !== undefined) return entering;
  const files = SAMPLE_FILES.map((file) => {
    if (file.path !== 'scenarios/scenario-cancel-a-ride.yaml') return file;
    if (!file.text.includes(RELEASE)) throw new Error('Cancel a ride releases the hold otherwise now: write RELEASE anew.');
    return { ...file, text: file.text.replace(RELEASE, '  - scenario: scenario-release-the-hold\n    on:\n      released: next\n      left: hold-left\n') };
  });
  const model = answerOf([...files, { path: 'scenarios/scenario-release-the-hold.yaml', text: RELEASE_ONCE }]);
  const id = 'scenario-cancel-a-ride';
  const course = courseIn(model, id);
  const view = withRows(scenarioView(model.records, id), itemsOf(course));
  const journeys = model.walks?.[id]?.journeys ?? [];
  const walked: Walked = { id, scenario: catalogueOf(model.records).record(id) as ModelRecord, course, view, journeys, problems: [] };
  const cancelled = journeys.find((journey) => journey.ending === 'cancelled') as Journey;
  // The first move after the one that leaves the scenario entered.
  const out = cancelled.moves.findIndex((move) => move.left !== undefined) + 2;
  entering = { catalogue: catalogueOf(model.records), place: at(walked, journeyPlace(cancelled, out)) };
  return entering;
}

/** The steps of Cancel a ride, with the step that enters the release of the hold: its steps set in under it, and under it the ending the journey left at. */
function EnteringSteps() {
  const { catalogue: entered, place } = enteringOnce();
  const { walked, path, stand } = place;
  return (
    <StepsList
      name={entered.nameOf(walked.id)}
      trigger={place.shown?.trigger?.name ?? entered.nameOf(walked.id)}
      stand={stand}
      steps={stepRows(walked.course, entered, path, stand)}
      ending={undefined}
      onZero={nothing}
      onStep={nothing}
      onEnd={nothing}
    />
  );
}

/** The steps of the sidebar at step 0, for the place the frame keeps for them: those of Start the ride, the shortest scenario of the sample, so that they fit the room the demo gives them. */
const START_ZERO = at(walkOf('scenario-start-the-ride'), { taken: [] });
export const StepsAtZero = () => <Steps place={START_ZERO} />;

/** The rows of a panel's steps at a place: those of the Driver finder. */
const finderSteps = (place: At) => thingPanel(place.scene, 'component-finder').steps?.rows ?? [];

/** StepsList at step 0, at a step with one ahead skipped, and at an end that breaks a rule; PanelStep in each state; and the red dots of a step and of a row. */
export function StepsPage() {
  const rows = [...finderSteps(FINDING), ...finderSteps(OFFERING), ...finderSteps(ZERO)];
  const states = ['current', 'reached', 'skipped', 'off'] as const;
  return (
    <Gallery title="Steps">
      <Group title="StepsList">
        <Example name="at step 0">
          <Steps place={ZERO} />
        </Example>
        <Example name="at a step: those entered, the one stood at, those skipped ahead">
          <Steps place={HOLDING} />
        </Example>
        <Example name="at the end, which breaks a rule">
          <Steps place={HOLD_LEFT_END} />
        </Example>
        <Example name="under a change: a quiet line under the name says what the change does to the scenario, and the way back stands at the foot">
          <Steps place={CANCELLING} under />
        </Example>
        <Example name="with a step that enters a scenario: named by it, a link to its page, its steps set in under it, and under it the ending the journey left at">
          <EnteringSteps />
        </Example>
      </Group>
      <Group title="PanelStep">
        {states.map((state) => {
          const row = rows.find((each) => each.state === state);
          if (row === undefined) return null;
          return (
            <Example key={state} name={state}>
              <PanelStep row={row} go={nothing} />
            </Example>
          );
        })}
        <Example name="with no way there">
          {rows.find((each) => each.state === 'reached') !== undefined && <PanelStep row={rows.find((each) => each.state === 'reached') as (typeof rows)[number]} go={undefined} />}
        </Example>
      </Group>
      <Group title="BreakDot and RowDot">
        <Example name="BreakDot, where a move breaks a rule">
          <div className="demo-row">
            <BreakDot />
          </div>
        </Example>
        <Example name="RowDot, on a row of a list where a journey breaks a rule">
          <div className="demo-row">
            <RowDot />
          </div>
        </Example>
      </Group>
    </Gallery>
  );
}

/**
 * What the bar says at a step: its sentence, the rules the move breaks, the problems told there,
 * and the results; `folded`, the step it stands at, as where the steps are out of sight.
 */
function AtStep({ place, choices, folded }: { place: At; choices: readonly Choice[]; folded?: boolean }) {
  const { walked, stand } = place;
  const { course } = walked;
  if (stand.kind !== 'stop') return null;
  return (
    <JourneyBar title={catalogue.nameOf(course.steps[stand.stop.step]?.flow ?? '')} step={folded === true ? { at: stand.stop.step + 1, of: course.steps.length } : undefined}>
      <BarText>{saidIn(walked)(stepWords(course, catalogue, stand.stop.step))}</BarText>
      <Breaks rules={brokenAt(stand)} />
      <Results choices={choices} onTake={nothing} />
    </JourneyBar>
  );
}

/** The rules broken, each a line, as the page draws them. */
function Breaks({ rules }: { rules: readonly string[] }) {
  if (rules.length === 0) return null;
  return (
    <Lines>
      {rules.map((rule) => (
        <Line key={rule} label="Breaks" severity="error">
          <RecordLink catalogue={catalogue} id={rule} />
        </Line>
      ))}
    </Lines>
  );
}

/** What the bar says at an end: what led there, the rules broken, and the lists of the ending. */
function AtEnd({ place }: { place: At }) {
  const { walked, stand, path } = place;
  if (stand.kind !== 'end' || path === undefined) return null;
  const { require, unchanged } = endLists(catalogue, stand.end);
  return (
    <JourneyBar title={endingWords(walked.course, stand.end.ending)} ends>
      <BarText>{afterWords(walked.course, catalogue, path)}</BarText>
      <Breaks rules={stand.end.broken} />
      <EndLists require={require} unchanged={unchanged} said={saidIn(walked)} />
    </JourneyBar>
  );
}

/** What an end of the sample requires, and the same where it does not hold, since no end of the sample fails it; and what an end leaves unchanged. */
const endOf = (place: At) => endLists(catalogue, (place.stand as Extract<Stand, { kind: 'end' }>).end);
const REQUIRED = endOf(MATCHED_END).require;
const UNHELD = REQUIRED.map((row) => ({ ...row, holds: false }));
const UNCHANGED = endOf(TOO_LATE_END).unchanged;
/** A `require` that is a list, made up since no end of the sample has one: two maps, the first of two facts. Where the first holds, the fact of the second that does not is spare; and where neither holds. */
const EITHER = REQUIRED.slice(0, 3).map((row, index) => (index < 2 ? { ...row, way: 0 } : { ...row, holds: false, way: 1, spare: true as const }));
const NEITHER = REQUIRED.slice(0, 3).map((row, index) => ({ ...row, holds: false, way: index < 2 ? 0 : 1 }));

/** The bar at step 0, at a step, also where the steps are out of sight, and at an end; what it says of a scenario not walked; its sentences, lines, results and the lists of an ending. */
export function BarPage() {
  const zero = CANCEL_ZERO.shown;
  return (
    <Gallery title="The bar">
      <Group title="JourneyBar">
        <Example name="at step 0, with the problems of the scenario's file and its two starting cases" wide>
          <JourneyBar title={zero?.trigger?.name !== undefined && zero.trigger.name !== '' ? zero.trigger.name : catalogue.nameOf(CANCEL.id)}>
            {zero !== undefined && <BarText>{saidIn(CANCEL)(startWords(catalogue, zero))}</BarText>}
            <BarQuiet>{String(CANCEL.scenario.fields.description)}</BarQuiet>
            <ProblemLines problems={TOLD} />
            <Results choices={choicesAt(CANCEL_ZERO)} onTake={nothing} />
          </JourneyBar>
        </Example>
        <Example name="at a step, one result taken" wide>
          <AtStep place={HOLDING} choices={RESULTS} />
        </Example>
        <Example name="at a step, where the steps are out of sight, in a narrow window: the step it stands at, before the title" wide>
          <AtStep place={HOLDING} choices={RESULTS} folded />
        </Example>
        <Example name="at a step, a result that cannot happen here" wide>
          <AtStep place={CANCELLING} choices={WITH_OFF} />
        </Example>
        <Example name="at an end, with what it requires" wide>
          <AtEnd place={MATCHED_END} />
        </Example>
        <Example name="at an end that breaks a rule" wide>
          <AtEnd place={HOLD_LEFT_END} />
        </Example>
        <Example name="a scenario with no step" wide>
          <JourneyBar title={catalogue.nameOf(ASK.id)}>
            <BarText>No journey: the scenario has no step to walk.</BarText>
          </JourneyBar>
        </Example>
      </Group>
      <Group title="NotWalked">
        <Example name="it needs a record that has an error, with the feature" wide>
          <JourneyBar title={catalogue.nameOf(CANCEL.id)}>
            <NotWalked waits={<RecordLinks catalogue={catalogue} ids={['app-billing']} />} problems={[]} feature={<RecordLink catalogue={catalogue} id={CANCEL.scenario.fields.feature} />} />
          </JourneyBar>
        </Example>
        <Example name="an error of its own" wide>
          <JourneyBar title={catalogue.nameOf(CANCEL.id)}>
            <NotWalked own problems={CANCEL.problems.filter((problem) => problem.severity !== 'info')} />
          </JourneyBar>
        </Example>
        <Example name="too large to walk" wide>
          <JourneyBar title={catalogue.nameOf(ASK.id)}>
            <NotWalked problems={[]} />
          </JourneyBar>
        </Example>
      </Group>
      <Group title="BarText and BarQuiet">
        <Example name="a sentence with names, and a quiet one" wide>
          <BarText>{said(stepWords(ASK.course, catalogue, 3))}</BarText>
          <BarQuiet>No route says what happens here: the journey ends where nobody decided.</BarQuiet>
        </Example>
      </Group>
      <Group title="Lines and Line">
        <Example name="plain" wide>
          <Lines>
            <Line label="Feature">
              <RecordLink catalogue={catalogue} id={ASK.scenario.fields.feature} />
            </Line>
          </Lines>
        </Example>
        <Example name="of the kind of an error: a rule broken" wide>
          <Breaks rules={HOLD_LEFT_END.stand.kind === 'end' ? HOLD_LEFT_END.stand.end.broken : []} />
        </Example>
      </Group>
      <Group title="Results">
        <Example name="one to take, at step 0" wide>
          <Results choices={STARTS} onTake={nothing} />
        </Example>
        <Example name="the one taken, which is on, before two to take" wide>
          <Results choices={RESULTS} onTake={nothing} />
        </Example>
        <Example name="one that cannot happen here, after the one taken" wide>
          <Results choices={WITH_OFF} onTake={nothing} />
        </Example>
      </Group>
      <Group title="EndLists and EndList">
        <Example name="Requires, held" wide>
          <EndLists require={REQUIRED} unchanged={[]} said={said} />
        </Example>
        <Example name="Requires, not held, made up since every end of the sample holds what it requires; and Unchanged" wide>
          <EndLists require={UNHELD} unchanged={UNCHANGED} said={saidIn(CANCEL)} />
        </Example>
        <Example name="Requires any of, a list: the first map holds, so the fact of the second that does not breaks nothing" wide>
          <EndLists require={EITHER} unchanged={[]} said={said} />
        </Example>
        <Example name="Requires any of, where no map holds" wide>
          <EndLists require={NEITHER} unchanged={[]} said={said} />
        </Example>
        <Example name="neither: nothing" wide>
          <EndLists require={[]} unchanged={[]} said={said} />
        </Example>
        <Example name="EndList alone" wide>
          <EndList caption="Requires" rows={REQUIRED} said={said} />
        </Example>
      </Group>
    </Gallery>
  );
}

/** A side panel as it stands over the field of a diagram, here with nothing drawn on it: at its top right, as tall as what it holds; or, `short`, over a field too short for it. */
function Field({ short, children }: { short?: boolean; children: ReactNode }) {
  return (
    <div className={short === true ? 'demo-field demo-field-short' : 'demo-field'}>
      <CanvasFrame label="Field of a diagram">
        <CanvasEmpty>{null}</CanvasEmpty>
        {children}
      </CanvasFrame>
    </div>
  );
}

/** A panel as the page of Ask for a ride draws it, every way out of it a click that does nothing here; over a `short` field; as a `sheet`, as in a narrow window. */
function Shown({ panel, back, short, sheet }: { panel: Panel; back?: boolean; short?: boolean; sheet?: boolean }) {
  return (
    <Field short={short === true}>
      <SidePanel
        panel={panel}
        catalogue={catalogue}
        opens={(id) => opens({ catalogue, view: ASK.view, data: true }, id)}
        onOpen={nothing}
        onStep={(step) => (step === 0 ? undefined : nothing)}
        onEntry={nothing}
        {...(back === true ? { onBack: nothing } : {})}
        onClose={nothing}
        sheet={sheet === true}
      />
    </Field>
  );
}

/**
 * A Data with three groups of states, where the reader stands: one set before, one set by the last
 * result, one not set yet. It is made up, on the panel of the ride, since no Data of the sample has
 * more than two groups.
 */
const THREE_GROUPS: Panel = {
  ...dataPanel(RELEASED.scene, 'data-ride', undefined, true),
  name: 'Trip',
  description: 'A ride as the rider sees it, from the ask to the receipt.',
  state: [
    { group: 'ride', value: 'finished', changed: false },
    { group: 'fare', value: 'charged', changed: true },
    { group: 'receipt', changed: false },
  ],
};

/** The facts where the hold was just released: one set by the last result, others never set. */
const FACTS = factEntries(catalogue, factsOf(ASK.course), RELEASED.moments.now, RELEASED.moments.changed);
const FACTS_AT_ZERO = factEntries(catalogue, factsOf(ASK.course), ZERO.moments.now, ZERO.moments.changed);
/** The facts where the ride is offered: the driver's two groups, one set by the last result. */
const FACTS_OFFERING = factEntries(catalogue, factsOf(ASK.course), OFFERING.moments.now, OFFERING.moments.changed);

/**
 * A list of facts as a reader would have it in the middle of a journey of finishing a ride and
 * paying, made up, since the sample's is short: seven facts, two with several groups, two set by
 * the last step, under three heads, and one kept in two stores. In the order factEntries hands
 * them over.
 */
const MANY_FACTS: FactEntry[] = [
  {
    data: 'data-trip',
    name: 'Trip',
    lines: [
      { group: 'ride', value: 'finished', changed: false },
      { group: 'fare', value: 'charged', changed: true },
      { group: 'receipt', changed: false },
    ],
    kept: [{ store: 'Rides database', resource: 'Trips', did: 'stored' }],
  },
  {
    data: 'data-ride',
    name: 'Ride',
    lines: [{ value: 'finished', changed: true }],
    kept: [
      { store: 'Rides database', resource: 'Rides', did: 'stored' },
      { store: 'Driver cache', did: 'only read' },
    ],
  },
  { data: 'data-hold', name: 'Card hold', lines: [{ value: 'held', changed: false }], kept: [{ store: 'Rides database', resource: 'Card holds', did: 'stored' }] },
  {
    data: 'data-driver',
    name: 'Driver',
    lines: [
      { group: 'status', value: 'busy', changed: false },
      { group: 'answer', value: 'took', changed: false },
    ],
    kept: [{ store: 'Driver cache', did: 'only read' }],
  },
  { data: 'data-tip', name: 'Tip', lines: [{ changed: false }], kept: [] },
  { data: 'data-fee', name: 'Late cancel fee', lines: [{ value: 'waived', changed: false }], kept: [] },
  { data: 'data-payout', name: 'Payout', lines: [{ value: 'due', changed: false }], kept: [] },
];

/** The side panel of a part, a line, a store, a Data and the list of facts, on the page of the scenario, one too long for its field and one as a sheet; then the list of facts alone and a tag in each state. */
export function SidePanelPage() {
  return (
    <Gallery title="Side panel">
      <Group title="SidePanel">
        <Example name="a part: PanelFrame with a KindTile in the colour of its kind, PanelDescription, FactRows of FactRow, PanelSection with PanelRows of PanelStep, and with Connections of Connection, PanelOpen" wide>
          <Shown panel={thingPanel(RELEASED.scene, 'component-finder')} />
        </Example>
        <Example name="a line, with the steps on it: its tile is grey, a KindTile of a kind with no colour" wide>
          <Shown panel={linePanel(RELEASED.scene, 'app-api->app-billing')} />
        </Example>
        <Example name="a store" wide>
          <Shown panel={thingPanel(RELEASED.scene, 'store-db')} />
        </Example>
        <Example name="a Data of one group, in a store's row: its State stands among its facts, StateTags" wide>
          <Shown panel={dataPanel(RELEASED.scene, 'data-hold', 'resource-holds')} />
        </Example>
        <Example name="a Data opened from Facts, with the way back, PanelBack" wide>
          <Shown panel={dataPanel(RELEASED.scene, 'data-ride', undefined, true)} back />
        </Example>
        <Example name="a Data of three groups, made up: PanelSection State with StateLines, a group on each line" wide>
          <Shown panel={THREE_GROUPS} back />
        </Example>
        <Example name="the list of facts: FactsList, an Entry for each fact under the head of where it is kept; its tile an IconTile" wide>
          <Shown panel={factsPanel(FACTS)} />
        </Example>
        <Example name="the list of facts, made up: many facts, two with several groups, two set by the last step, under three heads; Ride kept in two stores" wide>
          <Shown panel={factsPanel(MANY_FACTS)} />
        </Example>
        <Example name="a part, on the diagram of the model" wide>
          <Field>
            <SidePanel panel={thingPanel({ catalogue, view: ASK.view, things, kindWords: recordKind }, 'app-matching')} catalogue={catalogue} opens={(id) => opens({ catalogue, view: ASK.view, data: false }, id)} onOpen={nothing} onClose={nothing} />
          </Field>
        </Example>
        <Example name="too long for its field: as tall as the field less its gaps, its body scrolls under the head" wide>
          <Shown panel={thingPanel(RELEASED.scene, 'app-billing')} short />
        </Example>
        <Example name={`a sheet, as in a window narrower than ${FOLD} points: at the foot of the field, as wide as it and at the most half as tall, its body scrolling`} wide>
          <Shown panel={thingPanel(RELEASED.scene, 'app-billing')} sheet />
        </Example>
      </Group>
      <Group title="FactsList, of Entry">
        <Example name="set by the last result, and not set yet">
          <FactsList entries={FACTS} onOpen={nothing} />
        </Example>
        <Example name="at step 0, before any is set">
          <FactsList entries={FACTS_AT_ZERO} onOpen={nothing} />
        </Example>
        <Example name="with its groups, as a Data of several groups has: Driver">
          <FactsList entries={FACTS_OFFERING.filter((entry) => entry.data === 'data-driver')} onOpen={nothing} />
        </Example>
      </Group>
      <Group title="Tag">
        <Example name="set, set by the last result, not set">
          <div className="demo-row">
            <Tag line={{ value: 'held', changed: false }} />
            <Tag line={{ value: 'released', changed: true }} />
            <Tag line={{ changed: false }} />
            <Tag line={{ changed: false }} unset="not set yet" />
          </div>
        </Example>
      </Group>
    </Gallery>
  );
}
