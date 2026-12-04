// The pages of the demo that show the shared parts, those of parts/ and, for those that read the
// model, common.tsx, each in every form its props allow and with the sample model's content; and
// the diagram. Where a part is written twice, both ways stand on one page: the lines of problems
// of the bar of a scenario beside a problem on a page, and one sentence beside a text. The buttons
// of that page and of the side panel stand beside Button, whose looks they take. The parts of that
// page and of the side panel are shown in journey.tsx, those of the frame in frame.tsx, and those
// of the page of a record and of a change in records.tsx.
import { useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { ChevronLeft, ChevronRight, House, List, ListChecks } from 'lucide-react';
import type { ModelRecord, Ruling } from '../../model/answer.ts';
import { catalogueOf } from '../../model/catalogue.ts';
import { asItWouldBe } from '../../model/diff.ts';
import { viewOf, withRows } from '../../model/view.ts';
import { ModelProblem, NameOf, Problems, RULE_STATE, RecordLink, RecordLinks, RuleTile, StateMark } from '../common.tsx';
import { Diagram } from '../diagram.tsx';
import { softwareType } from '../models.tsx';
import { BarText, JourneyBar, ProblemLines, Results } from '../parts/bar.tsx';
import type { Row } from '../parts/boxes.tsx';
import { Button, ButtonLink, Pill } from '../parts/buttons.tsx';
import type { ButtonLook } from '../parts/buttons.tsx';
import { FactsButton, JumpMenu, UndoRestart } from '../parts/controls.tsx';
import { CanvasEmpty } from '../parts/field.tsx';
import { KIND, KindTile, OTHER, wordOf } from '../parts/kinds.tsx';
import { HistoryDivider } from '../parts/frame.tsx';
import { Code, Missing, Mono, Quiet, Said, Ticks } from '../parts/links.tsx';
import { Facts, GridRow, RowList, RowListHeading } from '../parts/lists.tsx';
import { Menu } from '../parts/menus.tsx';
import { CanvasFrame, EmptyState, PageLine, Panel, Section, SectionStack, TextPanel } from '../parts/panels.tsx';
import { ProblemList, ProblemText, SeverityWord } from '../parts/problems.tsx';
import { WrittenMark } from '../parts/records.tsx';
import type { Severity } from '../parts/problems.tsx';
import { PanelBack, PanelOpen } from '../parts/sidepanel.tsx';
import { RowDot } from '../parts/steps.tsx';
import { IconTile, Mark, Marks } from '../parts/tiles.tsx';
import type { Tone } from '../parts/tiles.tsx';
import { Crumbs, LargeTitle, TitleRow, UnseenTitle, useTitle } from '../parts/titles.tsx';
import { Example, Gallery, Group } from './gallery.tsx';
import { ENTRIES, ON, RESULTS, said, STARTS, TOLD, WITH_OFF, WORDS } from './journey.tsx';
import { SAMPLE } from './sample.ts';

const catalogue = catalogueOf(SAMPLE.records);
/** A record of the sample, which has it. */
const record = (id: string): ModelRecord => catalogue.record(id) as ModelRecord;
/** A text field of a record of the sample. */
const text = (id: string, field: string): string => String(record(id).fields[field]);
/** The record of the sample with the longest name: a flow. */
const LONG = record('flow-refund-no-show');

/** The two looks of a button. */
const LOOKS: readonly ButtonLook[] = ['plain', 'edged'];

/** Do nothing, for a button shown here. */
const nothing = () => undefined;

/** A row of buttons of one look and size, each the same button at rest, on, and where it cannot be used. */
function ButtonStates({ look, size }: { look: ButtonLook; size?: 'small' }) {
  return (
    <div className="demo-row">
      <Button look={look} size={size}>
        <List aria-hidden="true" /> Facts
      </Button>
      <Button look={look} size={size} on>
        <List aria-hidden="true" /> Facts
      </Button>
      <Button look={look} size={size} disabled>
        <List aria-hidden="true" /> Facts
      </Button>
    </div>
  );
}

/** The same, of an icon alone. */
function IconStates({ look }: { look: ButtonLook }) {
  return (
    <div className="demo-row">
      <Button look={look} size="icon" aria-label="Facts">
        <List aria-hidden="true" />
      </Button>
      <Button look={look} size="icon" aria-label="Facts" on>
        <List aria-hidden="true" />
      </Button>
      <Button look={look} size="icon" aria-label="Facts" disabled>
        <List aria-hidden="true" />
      </Button>
    </div>
  );
}

/** The pages of this group of the demo, as the entries of a menu of links, this one chosen. */
const PAGES = [
  { key: 'buttons', words: 'Buttons and groups', to: '/parts/buttons', chosen: true },
  { key: 'bar', words: 'The bar', to: '/parts/bar', chosen: false },
  { key: 'side-panel', words: 'Side panel', to: '/parts/side-panel', chosen: false },
  { key: 'frame', words: 'The frame', to: '/parts/frame', chosen: false },
];

/** Jump to on the sample's journeys, where a pick moves the tick. */
function JumpHere() {
  const [on, setOn] = useState(ON);
  return <JumpMenu entries={ENTRIES} on={on} onChoose={setOn} />;
}

/**
 * Button in its two looks and three sizes, each at rest, on, and where it cannot be used;
 * ButtonLink; the pill and what it holds; the results of the bar; a menu of links and one
 * of buttons, each by itself; and the way back and Open its page of the side panel.
 */
export function ButtonsPage() {
  return (
    <Gallery title="Buttons and groups">
      <Group title="Button: at rest, on, and where it cannot be used">
        {LOOKS.flatMap((look) => [
          <Example key={look} name={look}>
            <ButtonStates look={look} />
          </Example>,
          <Example key={`${look} small`} name={`${look}, small`}>
            <ButtonStates look={look} size="small" />
          </Example>,
          <Example key={`${look} icon`} name={`${look}, an icon alone`}>
            <IconStates look={look} />
          </Example>,
        ])}
      </Group>
      <Group title="ButtonLink, a link that looks like a button">
        {LOOKS.map((look) => (
          <Example key={look} name={look}>
            <div className="demo-row">
              <ButtonLink to="/rules" look={look}>
                <ListChecks aria-hidden="true" /> Rules
              </ButtonLink>
              <ButtonLink to="/rules" look={look} size="small">
                Rules
              </ButtonLink>
              <ButtonLink to="/rules" look={look} size="icon" aria-label="Rules">
                <ListChecks aria-hidden="true" />
              </ButtonLink>
            </div>
          </Example>
        ))}
      </Group>
      <Group title="Pill, a pill of the top row">
        <Example name="back and forward">
          <Pill aria-label="Page history">
            <Button size="icon" aria-label="Go back">
              <ChevronLeft />
            </Button>
            <Button size="icon" aria-label="Go forward">
              <ChevronRight />
            </Button>
          </Pill>
        </Example>
        <Example name="back and forward, where neither can be used, as on a page opened afresh: the pill keeps its ground">
          <Pill aria-label="Page history">
            <Button size="icon" aria-label="Go back" disabled>
              <ChevronLeft />
            </Button>
            <Button size="icon" aria-label="Go forward" disabled>
              <ChevronRight />
            </Button>
          </Pill>
        </Example>
        <Example name="with the home button of a scenario">
          <Pill aria-label="Page history">
            <ButtonLink to="/" size="icon" aria-label="Home">
              <House />
            </ButtonLink>
            <HistoryDivider />
            <Button size="icon" aria-label="Go back">
              <ChevronLeft />
            </Button>
            <Button size="icon" aria-label="Go forward">
              <ChevronRight />
            </Button>
          </Pill>
        </Example>
        <Example name="empty">
          <Pill />
        </Example>
      </Group>
      <Group title="UndoRestart and FactsButton, in the top row of a scenario">
        <Example name="both can be used, Facts off">
          <div className="demo-row">
            <UndoRestart canUndo canRestart onUndo={nothing} onRestart={nothing} />
            <FactsButton on={false} onClick={nothing} />
          </div>
        </Example>
        <Example name="nothing to undo, Facts on">
          <div className="demo-row">
            <UndoRestart canUndo={false} canRestart onUndo={nothing} onRestart={nothing} />
            <FactsButton on onClick={nothing} />
          </div>
        </Example>
        <Example name="neither, at step 0">
          <UndoRestart canUndo={false} canRestart={false} onUndo={nothing} onRestart={nothing} />
        </Example>
      </Group>
      <Group title="Results, the buttons of the bar of a scenario, edged">
        <Example name="one to take, at step 0" wide>
          <Results choices={STARTS} onTake={nothing} />
        </Example>
        <Example name="at a step: the one taken, which is on, before two to take" wide>
          <Results choices={RESULTS} onTake={nothing} />
        </Example>
        <Example name="one that cannot happen here, after the one taken and two to take" wide>
          <Results choices={WITH_OFF} onTake={nothing} />
        </Example>
      </Group>
      <Group title="Menu, a button that opens a list">
        <Example name="of links, to pages of this demo, this one chosen; a click, Enter, Space or the down arrow opens it">
          <Menu label="Pages" words="Parts" entries={PAGES} />
        </Example>
        <Example name="of buttons, wide: Jump to, on the sample's journeys; a pick moves the tick">
          <JumpHere />
        </Example>
        <Example name="with nothing to offer: it cannot be used">
          <JumpMenu entries={[]} on={-1} onChoose={nothing} />
        </Example>
      </Group>
      <Group title="PanelBack and PanelOpen, in the side panel">
        <Example name="the way back to Facts: plain, smaller">
          <PanelBack onBack={nothing} />
        </Example>
        <Example name="Open its page: an edged link, smaller">
          <PanelOpen to="/models/app-matching" />
        </Example>
      </Group>
    </Gallery>
  );
}

const TREE = 'minmax(0, 1fr) 220px';
const TWO = 'minmax(0, 1fr) minmax(0, 1fr)';
const NAME = 'minmax(0, 1fr)';

/** Rows in the panel and list they stand in. */
const Rows = ({ children }: { children: ReactNode }) => (
  <Panel>
    <RowList label="Rows">{children}</RowList>
  </Panel>
);

/** A row of a record of the sample, as the lists draw one. */
function RecordGridRow({ id, cols = NAME, ...rest }: { id: string; cols?: string; cells?: readonly ReactNode[]; depth?: number; strong?: boolean; marks?: ReactNode; below?: ReactNode }) {
  const one = record(id);
  return <GridRow to={catalogue.address(id) ?? '/'} cols={cols} tile={<KindTile kind={one.kind} size="sm" />} name={<NameOf record={one} catalogue={catalogue} />} {...rest} />;
}

/** The sample as its fuller change would make it, and the columns of the scenarios that change touches, as its page Scenarios has them. */
const AFTER = catalogueOf(asItWouldBe(SAMPLE, 'change-late-cancel-fee')?.records ?? []);
const MARKED = 'minmax(0, 1fr) 160px';

/** The sample as its small change would make it, and the connection that change adds, which has no name. */
const SMALL = catalogueOf(asItWouldBe(SAMPLE, 'change-cache-sessions')?.records ?? []);
const UNNAMED = SMALL.record('connection-api-sessions') as ModelRecord;

/** The columns of the rules with their states, as the list of Rules has them. */
const RULE_COLS = 'minmax(0, 1fr) 160px';
/** The state of a rule of the sample; one the check gave none is not judged. */
const stateOf = (id: string): Ruling['state'] => SAMPLE.rulings?.[id]?.state ?? 'not-judged';

/** RowList with its heading and its rows, under the head of a section too; GridRow in each of its forms; the rules with their states; and Facts. */
export function ListsPage() {
  return (
    <Gallery title="Lists and rows">
      <Group title="RowList and RowListHeading">
        <Example name="the tree of Software, in a panel" wide>
          <Panel>
            <RowListHeading columns={['Name', 'Type']} cols={TREE} />
            <RowList label="Software">
              {catalogue.software.map(({ record: each, depth }, index) => (
                <RecordGridRow key={`${index} ${each.id}`} id={each.id} cols={TREE} depth={depth} strong={each.kind === 'systems'} cells={[softwareType(each)]} />
              ))}
            </RowList>
          </Panel>
        </Example>
        <Example name="under the head of a section, as the connections of an app: the heads of the columns lighter" wide>
          <Section title="Connections">
            <Panel>
              <RowListHeading columns={['Connection', 'With']} cols={TWO} />
              <RowList label="Connections">
                {catalogue.from('app-billing').map((each) => (
                  <RecordGridRow key={each.id} id={each.id} cols={TWO} cells={[`To ${catalogue.nameOf(String(each.fields.to))}`]} />
                ))}
                {catalogue.to('app-billing').map((each) => (
                  <RecordGridRow key={each.id} id={each.id} cols={TWO} cells={[`From ${catalogue.nameOf(String(each.fields.from))}`]} />
                ))}
              </RowList>
            </Panel>
          </Section>
        </Example>
        <Example name="the rules with their states, as Rules lists them: Holds quiet, Broken in its tone" wide>
          <Panel>
            <RowListHeading columns={['Rule', 'State']} cols={RULE_COLS} />
            <RowList label="Rules">
              {catalogue.of('rules').map((rule) => (
                <GridRow key={rule.id} to={`/rules/${rule.id}`} cols={RULE_COLS} tile={<RuleTile state={stateOf(rule.id)} size="sm" />} name={<NameOf record={rule} />} cells={[<StateMark state={stateOf(rule.id)} />]} />
              ))}
            </RowList>
          </Panel>
        </Example>
        <Example name="empty" wide>
          <Rows>{[]}</Rows>
        </Example>
      </Group>
      <Group title="GridRow">
        <Example name="a name alone" wide>
          <Rows>
            <RecordGridRow id="data-hold" />
          </Rows>
        </Example>
        <Example name="strong, with a cell: an outside system and its type" wide>
          <Rows>
            <RecordGridRow id="system-payment" cols={TREE} strong cells={[softwareType(record('system-payment'))]} />
          </Rows>
        </Example>
        <Example name="at depths 0, 1 and 2" wide>
          <Rows>
            <RecordGridRow id="system-rides" strong />
            <RecordGridRow id="app-matching" depth={1} />
            <RecordGridRow id="component-finder" depth={2} />
          </Rows>
        </Example>
        <Example name="with the red dot of a scenario a journey of which breaks a rule, and a cell" wide>
          <Rows>
            <RecordGridRow id="scenario-cancel-a-ride" cols={TWO} marks={<RowDot />} cells={[`${SAMPLE.walks?.['scenario-cancel-a-ride']?.journeys.length ?? 0} journeys`]} />
          </Rows>
        </Example>
        <Example name="a very long name, with a cell" wide>
          <Rows>
            <RecordGridRow id={LONG.id} cols={TWO} cells={[catalogue.nameOf(String(LONG.fields.at))]} />
          </Rows>
        </Example>
        <Example name="with a mark in its cell, as the scenarios of a change list them: the one the sample's fuller change rewrites, and two made up, one it adds and one it removes; the one removed has nowhere to lead: it is no link, and takes no click" wide>
          <Panel>
            <RowListHeading columns={['Scenario', 'Change']} cols={MARKED} />
            <RowList label="Scenarios">
              <GridRow to="/changes/change-late-cancel-fee/scenarios" cols={MARKED} tile={<KindTile kind="scenarios" size="sm" />} name="Pay the fee to the driver" cells={[<WrittenMark sign="+" />]} />
              <GridRow to="/changes/change-late-cancel-fee/scenarios/scenario-cancel-a-ride" cols={MARKED} tile={<KindTile kind="scenarios" size="sm" />} name={AFTER.nameOf('scenario-cancel-a-ride')} cells={[<WrittenMark sign="~" />]} />
              <GridRow to={undefined} cols={MARKED} tile={<KindTile kind="scenarios" size="sm" />} name={catalogue.nameOf('scenario-start-the-ride')} cells={[<WrittenMark sign="−" />]} />
            </RowList>
          </Panel>
        </Example>
      </Group>
      <Group title="Facts, as the side panel sets them too">
        <Example name="the facts of an app">
          <Facts
            rows={[
              { label: 'In', value: <RecordLink catalogue={catalogue} id="system-rides" /> },
              { label: 'Technology', value: <RecordLinks catalogue={catalogue} ids={['tech-go']} /> },
              { label: 'Repository', value: <RecordLink catalogue={catalogue} id="repo-services" /> },
            ]}
          />
        </Example>
        <Example name="a very long value">
          <Facts rows={[{ label: 'Flow', value: <RecordLink catalogue={catalogue} id={LONG.id} /> }]} />
        </Example>
        <Example name="a long label: Looked at, as a rule has it">
          <Facts
            rows={[
              { label: 'Kind', value: 'End: a journey reaching an ending' },
              { label: 'Looked at', value: '5 things' },
            ]}
          />
        </Example>
        <Example name="empty">
          <Facts rows={[]} />
        </Example>
      </Group>
    </Gallery>
  );
}

/** Panel in each of its forms, TextPanel, plain, Section and SectionStack, the titles, the empty state, the field of a diagram, and the line a page says in its place. */
export function PanelsPage() {
  return (
    <Gallery title="Panels and sections">
      <Group title="Panel">
        {[
          { name: 'not padded', padded: false, plain: false },
          { name: 'padded', padded: true, plain: false },
          { name: 'padded and plain: no fill, no edge', padded: true, plain: true },
        ].map(({ name, padded, plain }) => (
          <Example key={name} name={name}>
            <Panel padded={padded} plain={plain}>
              <p className="panel-text">{text('feature-take-a-ride', 'description')}</p>
            </Panel>
          </Example>
        ))}
        <Example name="empty">
          <Panel />
        </Example>
      </Group>
      <Group title="TextPanel, a text to read, plain, with no box">
        <Example name="one paragraph">
          <TextPanel>{text('scenario-ask-for-a-ride', 'description')}</TextPanel>
        </Example>
        <Example name="two paragraphs">
          <TextPanel>{`${text('change-cache-sessions', 'prompt')}\n\n${text('rule-no-hold-left', 'description')}`}</TextPanel>
        </Example>
        <Example name="empty">
          <TextPanel>{''}</TextPanel>
        </Example>
      </Group>
      <Group title="TextPanel, one sentence, which may hold links">
        <Example name="a sentence alone, as the check says it of a change">
          <TextPanel>Laid over the model, it brings nothing new.</TextPanel>
        </Example>
        <Example name="a sentence with links, as the debt of a rule">
          <TextPanel>
            Breaks it, and stands for now: <RecordLinks catalogue={catalogue} ids={['scenario-cancel-a-ride', 'flow-release-hold']} />
          </TextPanel>
        </Example>
        <Example name="empty">
          <TextPanel>{''}</TextPanel>
        </Example>
      </Group>
      <Group title="Section and SectionStack">
        <Example name="a section of a text: its head at 12, the text plain under it, as on a record's page" wide>
          <Section title="Asked for">
            <TextPanel>{text('change-cache-sessions', 'prompt')}</TextPanel>
          </Section>
        </Example>
        <Example name="a section of facts: the facts keep their box" wide>
          <Section title="Facts">
            <Facts
              rows={[
                { label: 'In', value: <RecordLink catalogue={catalogue} id="system-rides" /> },
                { label: 'Technology', value: <RecordLinks catalogue={catalogue} ids={['tech-go']} /> },
              ]}
            />
          </Section>
        </Example>
        <Example name="large: its head at 14, as a group of a list, such as a kind of rule on Rules" wide>
          <Section title="End" large>
            <Rows>
              <RecordGridRow id="rule-no-hold-left" />
            </Rows>
          </Section>
        </Example>
        <Example name="sections stacked, under the title of a record" wide>
          <TitleRow tile={<KindTile kind="changes" size="sm" />} title={<NameOf record={record('change-cache-sessions')} />} marks={<Mark tone="info">Open</Mark>} />
          <SectionStack>
            <Section title="Asked for">
              <TextPanel>{text('change-cache-sessions', 'prompt')}</TextPanel>
            </Section>
            <Section title="Why it is a rule">
              <TextPanel>{text('rule-no-hold-left', 'description')}</TextPanel>
            </Section>
          </SectionStack>
        </Example>
      </Group>
      <Group title="LargeTitle, the title of a list">
        <Example name="a name" wide>
          <LargeTitle>{text('feature-take-a-ride', 'name')}</LargeTitle>
        </Example>
        <Example name="a very long name" wide>
          <LargeTitle>{text(LONG.id, 'name')}</LargeTitle>
        </Example>
      </Group>
      <Group title="TitleRow, the title of a record">
        <Example name="with two marks, a dot between them" wide>
          <TitleRow
            tile={<KindTile kind="systems" size="sm" />}
            title={<NameOf record={record('system-payment')} />}
            marks={
              <Marks>
                <Mark>System</Mark>
                <Mark>External</Mark>
              </Marks>
            }
          />
        </Example>
        <Example name="without marks" wide>
          <TitleRow tile={<KindTile kind="features" size="sm" />} title={<NameOf record={record('feature-take-a-ride')} />} />
        </Example>
        <Example name="a very long name, with a mark" wide>
          <TitleRow tile={<KindTile kind="flows" size="sm" />} title={<NameOf record={LONG} />} marks={<Mark>Flow</Mark>} />
        </Example>
        <Example name="a name that wraps: the tile beside its first line, the mark after its last word">
          <TitleRow tile={<KindTile kind="flows" size="sm" />} title={<NameOf record={LONG} />} marks={<Mark>Flow</Mark>} />
        </Example>
        <Example name="a rule that holds: Holds quiet, its tile green">
          <TitleRow tile={<RuleTile state="holds" size="sm" />} title={<NameOf record={record('rule-charge-only-held')} />} marks={<StateMark state="holds" />} />
        </Example>
        <Example name="a rule that is broken: Broken in its tone, and its debt">
          <TitleRow
            tile={<RuleTile state="broken" size="sm" />}
            title={<NameOf record={record('rule-no-hold-left')} />}
            marks={
              <Marks>
                <StateMark state="broken" />
                <Mark>2 in debt</Mark>
              </Marks>
            }
          />
        </Example>
      </Group>
      <Group title="EmptyState">
        <Example name="a title and a line">
          <EmptyState title="No features yet.">A feature names what the system does for someone; its scenarios walk through it.</EmptyState>
        </Example>
        <Example name="a title alone">
          <EmptyState title="No systems yet." />
        </Example>
        <Example name="bare">
          <EmptyState bare title="Nothing to draw yet." />
        </Example>
      </Group>
      <Group title="CanvasFrame">
        <Example name="with nothing to draw" wide>
          <CanvasFrame label="Architecture diagram">
            <CanvasEmpty>
              <EmptyState bare title="Nothing to draw yet." />
            </CanvasEmpty>
          </CanvasFrame>
        </Example>
      </Group>
      <Group title="PageLine, what a page says in its place">
        <Example name="while the model is read" wide>
          <PageLine>Reading…</PageLine>
        </Example>
        <Example name="failed: why it cannot be read" wide>
          <PageLine failed>Cannot reach seefore.</PageLine>
        </Example>
      </Group>
    </Gallery>
  );
}

const STATES = Object.keys(RULE_STATE) as Ruling['state'][];
/** Each tone, and none, with words a mark in it says on the pages. */
const TONES: readonly { tone?: Tone; words: string }[] = [{ words: 'External' }, { tone: 'danger', words: 'Block' }, { tone: 'warning', words: 'Declined' }, { tone: 'caution', words: 'Fixed' }, { tone: 'success', words: 'Applied' }, { tone: 'info', words: 'Open' }];
/** A problem of the sample with no way to mend it said: its error, which has a long message. */
const UNMENDED = { ...(SAMPLE.problems.find((problem) => problem.severity === 'error') as (typeof SAMPLE.problems)[number]), fix: '' };
/** The problems of the sample, one of each rule: the three starts it assumes read the same. */
const EACH_RULE = SAMPLE.problems.filter((problem, index, all) => all.findIndex((other) => other.rule === problem.rule) === index);
/** The three kinds of problem. */
const SEVERITIES: readonly Severity[] = ['error', 'warning', 'info'];

/** Five problems of a store, made up since no record of the sample has so many, the most severe first, as the page of a record with several lists them. */
const SEVERAL: readonly ComponentProps<typeof ProblemText>[] = [
  {
    severity: 'error',
    rule: 'store-resource-unknown',
    message: 'The connection `connection-billing-payouts` keeps `data-payout` in `resource-payout-lines`, which is no resource of `store-payouts`.',
    fix: 'Add the resource to the store, or name one it has.',
    file: 'stores/store-payouts.yaml',
    line: 14,
  },
  {
    severity: 'error',
    rule: 'rules/rule-driver-paid-after-ride',
    message: 'A journey of `scenario-pay-the-driver` that ends at `paid` breaks the rule, “No driver is paid for a ride before it is finished.”',
    fix: '',
    file: 'scenarios/scenario-pay-the-driver.yaml',
    line: 41,
  },
  { severity: 'warning', rule: 'flow-unused', message: 'The flow `flow-archive-payouts` is named by no scenario.', fix: 'Name it in a step, or take it out.', file: 'flows/flow-archive-payouts.yaml', line: 1 },
  {
    severity: 'warning',
    rule: 'rule-not-judged',
    message: 'The rule `rule-payouts-kept-seven-years` looks at nothing: no scenario sets `data-payout` to `archived`.',
    fix: '',
    file: 'rules/rule-payouts-kept-seven-years.yaml',
    line: 3,
  },
  { severity: 'info', rule: 'part-alone', message: 'The resource `resource-payout-drafts` is named by no connection.', fix: '', file: 'stores/store-payouts.yaml', line: 30 },
];
/** Three of them, one of each kind, as the bar would tell them at an ending. */
const SEVERAL_TOLD = SEVERAL.filter((_, index) => [1, 2, 4].includes(index));

/**
 * The word of each kind of problem after its mark; each problem of the sample as a page shows it,
 * and one with no way to mend it; the problems of a file under a head, and the one list in no
 * section; five made up, as a page with several shows them; the lines the bar of a scenario tells
 * problems in, beside them; the states of a rule; a mark in each tone, marks side by side, and a
 * tile in each tone.
 */
export function StatesPage() {
  return (
    <Gallery title="Problems and states">
      <Group title="SeverityWord, the kind of a problem">
        {SEVERITIES.map((severity) => (
          <Example key={severity} name={severity}>
            <SeverityWord severity={severity} />
          </Example>
        ))}
        <Example name="words of its own, in the kind of an error: a rule broken, as the bar says it">
          <SeverityWord severity="error">Breaks</SeverityWord>
        </Example>
      </Group>
      <Group title="ModelProblem, one problem as a few lines of text">
        {EACH_RULE.map((problem) => (
          <Example key={problem.rule} name={`${problem.severity}, with a way to mend it`} wide>
            <ModelProblem problem={problem} />
          </Example>
        ))}
        <Example name={`${UNMENDED.severity}, with no way to mend it and a long message`} wide>
          <ModelProblem problem={UNMENDED} />
        </Example>
      </Group>
      <Group title="Problems, those of a file under a head">
        <Example name="of a file" wide>
          <Problems answer={SAMPLE} file={record('scenario-cancel-a-ride').file} />
        </Example>
        <Example name="with a title of its own" wide>
          <Problems answer={SAMPLE} file={LONG.file} title="Warnings" />
        </Example>
        <Example name="of a file with none: nothing" wide>
          <Problems answer={SAMPLE} file={record('feature-take-a-ride').file} />
        </Example>
      </Group>
      <Group title="ProblemList, under a head or in none">
        <Example name="in no section of their own: the problems of the sample, as the check says them of a change" wide>
          <ProblemList>
            {SAMPLE.problems.map((problem) => (
              <ModelProblem key={`${problem.rule} ${problem.file}`} problem={problem} />
            ))}
          </ProblemList>
        </Example>
        <Example name="a page with several: five made up, of a store, under its title" wide>
          <TitleRow tile={<KindTile kind="stores" size="sm" />} title="Payouts database" marks={<Mark>Store</Mark>} />
          <ProblemList title="Problems">
            {SEVERAL.map((problem, index) => (
              <ProblemText key={index} {...problem} />
            ))}
          </ProblemList>
        </Example>
      </Group>
      <Group title="ProblemLines, the problems in the bar of a scenario">
        {EACH_RULE.map((problem) => (
          <Example key={problem.rule} name={problem.severity} wide>
            <ProblemLines problems={[problem]} />
          </Example>
        ))}
        <Example name={`those told at step 0 of ${catalogue.nameOf('scenario-cancel-a-ride')}`} wide>
          <ProblemLines problems={TOLD} />
        </Example>
        <Example name="one of each kind, in the bar at an ending: three of the five made up" wide>
          <JourneyBar title="The driver is paid for the week" ends>
            <BarText>After step 6, Send the money to the driver's bank: The bank takes it.</BarText>
            <ProblemLines problems={SEVERAL_TOLD} />
          </JourneyBar>
        </Example>
        <Example name="none: nothing" wide>
          <ProblemLines problems={[]} />
        </Example>
      </Group>
      <Group title="RuleTile and StateMark">
        {STATES.map((state) => (
          <Example key={state} name={state}>
            <div className="demo-row">
              <RuleTile state={state} size="sm" />
              <RuleTile state={state} />
              <StateMark state={state} />
            </div>
          </Example>
        ))}
      </Group>
      <Group title="Mark">
        {TONES.map(({ tone, words }) => (
          <Example key={words} name={tone ?? 'none'}>
            <Mark tone={tone}>{words}</Mark>
          </Example>
        ))}
        <Example name="in a sentence, the size of its words" wide>
          <p className="panel-text">
            The point is <Mark tone="danger">Block</Mark>, and the ride is <Mark>matched</Mark>.
          </p>
        </Example>
      </Group>
      <Group title="Marks, side by side">
        <Example name="a type and External, as the title of a record">
          <Marks>
            <Mark>System</Mark>
            <Mark>External</Mark>
          </Marks>
        </Example>
        <Example name="a weight and a status, as the head of a point">
          <Marks>
            <Mark tone="danger">Block</Mark>
            <Mark tone="info">Open</Mark>
          </Marks>
        </Example>
        <Example name="a state and its debt, as the title of a rule">
          <Marks>
            <StateMark state="broken" />
            <Mark>2 in debt</Mark>
          </Marks>
        </Example>
        <Example name="one alone: no dot">
          <Marks>
            <StateMark state="holds" />
          </Marks>
        </Example>
      </Group>
      <Group title="IconTile">
        {TONES.map(({ tone, words }) => (
          <Example key={words} name={tone ?? 'neutral'}>
            <div className="demo-row">
              <IconTile icon={ListChecks} tone={tone} size="sm" />
              <IconTile icon={ListChecks} tone={tone} />
            </div>
          </Example>
        ))}
      </Group>
    </Gallery>
  );
}

/** Crumbs drawn here: the shell's top bar has its own, so these go into a place on the page. */
function CrumbsHere({ trail, here }: { trail: readonly { to: string; title: string }[]; here: string }) {
  const [into, setInto] = useState<HTMLElement | null>(null);
  return (
    <>
      <div ref={setInto} />
      <Crumbs into={into} trail={trail} here={here} />
    </>
  );
}

/** The tiles and words of every kind of record, the names and links of records, the mono type of ids, an id, quiet words and a value in the mono type, words with names that open a panel, the way back and a missing record. */
export function KindsPage() {
  return (
    <Gallery title="Kinds and links">
      <Group title="KindTile, with the word of its kind">
        {[...Object.keys(KIND), ...Object.keys(OTHER)].map((kind) => (
          <Example key={kind} name={kind}>
            <div className="demo-row">
              <KindTile kind={kind} size="sm" />
              <KindTile kind={kind} />
              {wordOf(kind)}
            </div>
          </Example>
        ))}
      </Group>
      <Group title="NameOf">
        <Example name="a record with a name">
          <NameOf record={record('app-matching')} />
        </Example>
        <Example name="a connection with none, by its ends: the one the sample's small change adds, in the model as it would be">
          <NameOf record={UNNAMED} catalogue={SMALL} />
        </Example>
        <Example name="the same, with no catalogue">
          <NameOf record={UNNAMED} />
        </Example>
        <Example name="a very long name">
          <NameOf record={LONG} />
        </Example>
      </Group>
      <Group title="RecordLink and RecordLinks">
        <Example name="a link to a record">
          <RecordLink catalogue={catalogue} id="app-api" />
        </Example>
        <Example name="an id that names no record">
          <RecordLink catalogue={catalogue} id="app-legacy" />
        </Example>
        <Example name="several">
          <RecordLinks catalogue={catalogue} ids={['app-api', 'app-matching', 'component-finder']} />
        </Example>
        <Example name="none">
          <RecordLinks catalogue={catalogue} ids={[]} />
        </Example>
      </Group>
      <Group title="Ticks">
        <Example name="ids in the mono type" wide>
          <Ticks text={UNMENDED.message} />
        </Example>
      </Group>
      <Group title="Code, Quiet and Mono">
        <Example name="Code: an id">
          <Code>store-cache</Code>
        </Example>
        <Example name="Code, quiet: the path of a record">
          <Code quiet>stores/store-cache</Code>
        </Example>
        <Example name="Quiet: words said quietly">
          <Quiet>the need</Quiet>
        </Example>
        <Example name="Mono: the address of a repository">
          <Mono>{text('repo-services', 'url')}</Mono>
        </Example>
        <Example name="in a sentence, plain" wide>
          <TextPanel>
            <RecordLink catalogue={catalogue} id="store-cache" /> <Code quiet>stores/store-cache</Code>
            <Quiet> · description</Quiet>, kept at <Mono>{text('repo-services', 'url')}</Mono>
          </TextPanel>
        </Example>
      </Group>
      <Group title="Said">
        <Example name="a name that opens its panel, and one that does not, made up: the words of a step of Ask for a ride, and Session cache, which that scenario does not draw" wide>
          {said(WORDS)}
        </Example>
        <Example name="where nothing opens" wide>
          <Said words={WORDS} />
        </Example>
      </Group>
      <Group title="Crumbs">
        <Example name="the way back from a record" wide>
          <CrumbsHere trail={[{ to: '/models', title: 'Software' }]} here={catalogue.nameOf('app-matching')} />
        </Example>
        <Example name="a very long name" wide>
          <CrumbsHere trail={[{ to: '/flows', title: 'Flows' }]} here={catalogue.nameOf(LONG.id)} />
        </Example>
      </Group>
      <Group title="Missing">
        <Example name="a record that is not there">
          <Missing list={{ to: '/rules', title: 'Rules' }} />
        </Example>
        <Example name="a page that is not there">
          <Missing title="No such page." list={{ to: '/', title: 'Architecture' }} />
        </Example>
      </Group>
    </Gallery>
  );
}

/** A row of a store's box in each look, lit, changed and picked among them: made up, since no journey of the sample takes a Data out of the database. */
const ROWS: readonly Row[] = [
  { key: 'resource-rides|data-ride', name: 'Ride', look: 'stored', did: 'stored', lit: true, changed: true },
  { key: 'resource-holds|data-hold', name: 'Card hold', look: 'read', did: 'only read' },
  { key: 'resource-rides|data-route', name: 'Route and price', look: 'untouched', did: 'not touched yet', picked: true },
  { key: 'resource-holds|data-card', name: 'Card', look: 'taken-out', did: 'taken out' },
];
/** The sample at its deepest, with those rows in the database's box. */
const VIEW = withRows(viewOf(SAMPLE.records, 'components'), ROWS.map(() => ({ store: 'store-db' })));
const ROWS_OF = new Map([['store-db', ROWS]]);

/** The diagram of the sample model at Components, with a row of the database in each look; a box or a line can be picked. */
export function DiagramPage() {
  useTitle('Diagram');
  const [picked, setPicked] = useState<string>();
  return (
    <>
      <UnseenTitle>Diagram</UnseenTitle>
      <Diagram view={VIEW} depth="components" picked={picked} onPick={setPicked} rows={ROWS_OF} />
    </>
  );
}
