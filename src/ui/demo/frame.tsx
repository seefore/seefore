// The page of the demo that shows the parts of the frame, each by itself, beside the frame this
// page stands in: the link to skip, as a key brings it into sight; an entry of the sidebar at
// rest, lit each way, with each dot and with a long name; the dots side by side, those of the
// sidebar, of a step and of a row; the wordmark; the button that opens the sidebar folded away,
// closed, open and with a dot; back and forward, each where it can be used and where it cannot;
// the tabs in their two looks; the menu of focus beside Jump to, in a top row, and each open by
// itself; the places the frame keeps for a page to fill; and the sidebar of a change, as it fills
// its place. Tabs and menus look the same in a top row and out of it.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Boxes, ListChecks, Puzzle, Shapes, Waypoints } from 'lucide-react';
import { catalogueOf } from '../../model/catalogue.ts';
import { DEPTHS, diagramAt, focusesOf } from '../../model/view.ts';
import { CHANGE_PAGES } from '../changes.tsx';
import { TABS } from '../models.tsx';
import { JumpMenu } from '../parts/controls.tsx';
import { Brand, CrumbsPlace, DrawerButton, FOLD, HistoryGroup, NavDot, NavEntry, SideNavigation, SideOut, SidePlace, SkipLink, TopRow } from '../parts/frame.tsx';
import type { SideEntry } from '../parts/frame.tsx';
import { FocusMenu } from '../parts/menus.tsx';
import { BreakDot, RowDot } from '../parts/steps.tsx';
import { Tabs } from '../parts/tabs.tsx';
import { Crumbs } from '../parts/titles.tsx';
import { focusOptions } from '../shell.tsx';
import { Example, Gallery, Group } from './gallery.tsx';
import { ENTRIES, ON, StepsAtZero } from './journey.tsx';
import { SAMPLE } from './sample.ts';

/** This page, which an entry is lit on. */
const HERE = '/parts/frame';
/** Where the wordmark leads in the demo. */
const HOME = '/foundations';
const catalogue = catalogueOf(SAMPLE.records);
/** The longest name of the sample. */
const LONG = catalogue.nameOf('flow-refund-no-show');
const nothing = () => undefined;

/** The words of the two dots, as the shell has them. */
const BROKEN = 'A rule is broken';
const NOT_JUDGED = 'A rule is not judged, or looks at nothing';

/** The choices of the menu of focus at Components, the whole model chosen. */
const OPTIONS = focusOptions('components', undefined, focusesOf(SAMPLE.records, 'components'));

/** The tabs of depth. */
const DEPTH_TABS = DEPTHS.map((depth) => ({ to: diagramAt(depth), title: depth.charAt(0).toUpperCase() + depth.slice(1) }));

/** What it holds with each menu in it opened once, as a click opens one, so that the list shows. */
function Opened({ children }: { children: ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    for (const trigger of holder.current?.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]') ?? []) trigger.click();
  }, []);
  return <div ref={holder}>{children}</div>;
}

/** A menu open by itself, with the room its list opens into. */
function OpenMenu({ children }: { children: ReactNode }) {
  return (
    <>
      <Opened>{children}</Opened>
      <div className="demo-menu" />
    </>
  );
}

/** The place for crumbs in a top row, with the way back of the sample's app in it, as the page of a record puts it there. */
function CrumbsInPlace() {
  const [into, setInto] = useState<HTMLElement | null>(null);
  return (
    <>
      <TopRow>
        <CrumbsPlace ref={setInto} />
      </TopRow>
      <Crumbs into={into} trail={[{ to: '/models', title: 'Software' }]} here={catalogue.nameOf('app-matching')} />
    </>
  );
}

/** The place in the sidebar, with what a page puts there, as the page of a scenario puts its steps and a page of a change its entries. */
function InPlace({ children }: { children: ReactNode }) {
  const [into, setInto] = useState<HTMLElement | null>(null);
  return (
    <>
      <SidePlace ref={setInto} />
      {into !== null && createPortal(children, into)}
    </>
  );
}

/** The sample's fuller change, and the entries of its pages, as its sidebar has them; `lit` lights one by its title, as the page the reader is on does here, away from the change. */
const CHANGE = 'change-late-cancel-fee';
const changeEntries = (lit: string): SideEntry[] => CHANGE_PAGES.map((page) => ({ to: `/changes/${CHANGE}${page.at}`, icon: page.icon, title: page.title, lit: page.title === lit }));
const CHANGES = { to: '/changes', title: 'Changes' };

/** The parts of the frame: the entries of the sidebar and their dots, the wordmark, the button that opens the sidebar, back and forward, the tabs, the menus, and the places a page fills. */
export function FramePage() {
  return (
    <Gallery title="The frame">
      <Group title="AppShell, AppFade, SkipLink, Sidebar, Navigation, AppInset, TopRow and PageMain">
        <Example name="the frame this page stands in; a key brings SkipLink into sight, and the entry A scenario shows the frame while a scenario is read" wide />
        <Example name={`in a window narrower than ${FOLD} points the sidebar is folded away, and the page takes the whole width: DrawerButton, first in the top row, opens the sidebar over the page`} wide />
        <Example name="SkipLink, as a key brings it into sight: on the fill of where one stands">
          <div className="demo-skip">
            <SkipLink />
          </div>
        </Example>
      </Group>
      <Group title="NavEntry, an entry of the sidebar">
        <Example name="at rest">
          <NavEntry to="/rules" icon={ListChecks} title="Rules" />
        </Example>
        <Example name="lit by its own address: it says it is the page">
          <NavEntry to={HERE} end icon={Waypoints} title="Architecture" />
        </Example>
        <Example name="lit by an address under its own, as Context on the page of one context: it says it is current">
          <NavEntry to="/parts" icon={Shapes} title="Parts" />
        </Example>
        <Example name="lit by a page that belongs under it, as Features on a scenario: it says it is current">
          <NavEntry to="/features" icon={Puzzle} title="Features" lit />
        </Example>
        <Example name="lit by a list of pages, as Models on each of its tabs: it says it is current">
          <NavEntry to="/models" icon={Boxes} title="Models" lit />
        </Example>
        <Example name="with a red dot: a rule is broken">
          <NavEntry to="/rules" icon={ListChecks} title="Rules" dot={<NavDot state="broken" name={BROKEN} />} />
        </Example>
        <Example name="with a yellow dot: a rule is not judged">
          <NavEntry to="/rules" icon={ListChecks} title="Rules" dot={<NavDot state="not-judged" name={NOT_JUDGED} />} />
        </Example>
        <Example name="lit, with a red dot">
          <NavEntry to={HERE} icon={ListChecks} title="Rules" dot={<NavDot state="broken" name={BROKEN} />} />
        </Example>
        <Example name="a very long name, with a dot">
          <NavEntry to="/features" icon={Puzzle} title={LONG} dot={<NavDot state="not-judged" name={NOT_JUDGED} />} />
        </Example>
      </Group>
      <Group title="The dots side by side: NavDot, BreakDot and RowDot">
        <Example name="NavDot, broken: it stands where its row puts it">
          <div className="demo-row">
            <NavDot state="broken" name={BROKEN} />
          </div>
        </Example>
        <Example name="NavDot, not judged">
          <div className="demo-row">
            <NavDot state="not-judged" name={NOT_JUDGED} />
          </div>
        </Example>
        <Example name="BreakDot, of a step">
          <div className="demo-row">
            <BreakDot />
          </div>
        </Example>
        <Example name="RowDot, of a row of a list">
          <div className="demo-row">
            <RowDot />
          </div>
        </Example>
      </Group>
      <Group title="Brand, the wordmark and the model's name">
        <Example name="with the model's name">
          <Brand home={HOME} project={SAMPLE.name} />
        </Example>
        <Example name="with a very long name">
          <Brand home={HOME} project={LONG} />
        </Example>
        <Example name="while the model is read: no name">
          <Brand home={HOME} />
        </Example>
      </Group>
      <Group title="DrawerButton, which opens the sidebar folded away">
        <Example name="closed">
          <DrawerButton opens="sidebar" open={false} onClick={nothing} />
        </Example>
        <Example name="open: the sidebar is drawn over the page">
          <DrawerButton opens="sidebar" open onClick={nothing} />
        </Example>
        <Example name="with the red dot of Rules: a rule is broken">
          <DrawerButton opens="sidebar" open={false} dot={<NavDot state="broken" name={BROKEN} />} onClick={nothing} />
        </Example>
        <Example name="with the yellow dot of Rules: a rule is not judged">
          <DrawerButton opens="sidebar" open={false} dot={<NavDot state="not-judged" name={NOT_JUDGED} />} onClick={nothing} />
        </Example>
        <Example name="on the page of a scenario: it opens the steps">
          <DrawerButton opens="steps" open={false} onClick={nothing} />
        </Example>
      </Group>
      <Group title="HistoryGroup, back and forward">
        <Example name="on a page opened afresh: nowhere to go either way">
          <HistoryGroup canGoBack={false} canGoForward={false} onBack={nothing} onForward={nothing} />
        </Example>
        <Example name="after a link was followed: back only">
          <HistoryGroup canGoBack canGoForward={false} onBack={nothing} onForward={nothing} />
        </Example>
        <Example name="after a step back: both">
          <HistoryGroup canGoBack canGoForward onBack={nothing} onForward={nothing} />
        </Example>
        <Example name="with the home button, on the page of a scenario">
          <HistoryGroup home={HOME} canGoBack canGoForward={false} onBack={nothing} onForward={nothing} />
        </Example>
      </Group>
      <Group title="Tabs, in its two looks">
        <Example name="pill: the tabs of depth, Containers lit" wide>
          <Tabs label="Depth" look="pill" tabs={DEPTH_TABS} current={diagramAt('containers')} />
        </Example>
        <Example name="segmented: the tabs of Models, Software lit" wide>
          <Tabs label="Models" look="segmented" tabs={TABS} current={TABS[0].to} />
        </Example>
      </Group>
      <Group title="FocusMenu and JumpMenu, the menus of the top row">
        <Example name="closed, side by side in a top row: the menu of focus at Components, and Jump to on the sample's Cancel a ride" wide>
          <TopRow>
            <FocusMenu options={OPTIONS} />
            <JumpMenu entries={ENTRIES} on={ON} onChoose={nothing} />
          </TopRow>
        </Example>
        <Example name="FocusMenu, open by itself: an app under its system">
          <OpenMenu>
            <FocusMenu options={OPTIONS} />
          </OpenMenu>
        </Example>
        <Example name="JumpMenu, open by itself: a journey that breaks a rule, and the one the reader is on">
          <OpenMenu>
            <JumpMenu entries={ENTRIES} on={ON} onChoose={nothing} />
          </OpenMenu>
        </Example>
      </Group>
      <Group title="CrumbsPlace and SidePlace, the places a page fills">
        <Example name="CrumbsPlace, in the top row, with the way back of an app" wide>
          <CrumbsInPlace />
        </Example>
        <Example name="SidePlace, as the sidebar holds it, with the steps of the sample's Start the ride at step 0">
          <div className="demo-field">
            <InPlace>
              <StepsAtZero />
            </InPlace>
          </div>
        </Example>
        <Example name="SidePlace, with the entries of the sample's fuller change, on its page Need">
          <div className="demo-sidebar">
            <InPlace>
              <SideNavigation title={catalogue.nameOf(CHANGE)} label="The change" entries={changeEntries('Need')} back={CHANGES} />
            </InPlace>
          </div>
        </Example>
      </Group>
      <Group title="SideNavigation, the sidebar of a change">
        <Example name="on its page Scenarios">
          <div className="demo-sidebar">
            <InPlace>
              <SideNavigation title={catalogue.nameOf(CHANGE)} label="The change" entries={changeEntries('Scenarios')} back={CHANGES} />
            </InPlace>
          </div>
        </Example>
        <Example name="on a flow under it: Records is lit, as what the page belongs under">
          <div className="demo-sidebar">
            <InPlace>
              <SideNavigation title={catalogue.nameOf(CHANGE)} label="The change" entries={changeEntries('Records')} back={CHANGES} />
            </InPlace>
          </div>
        </Example>
        <Example name="a change with a very long name, which wraps whole">
          <div className="demo-sidebar">
            <InPlace>
              <SideNavigation title={LONG} label="The change" entries={changeEntries('Review')} back={CHANGES} />
            </InPlace>
          </div>
        </Example>
      </Group>
      <Group title="SideOut, the way out to a website">
        <Example name="at the foot of the navigation, where the page stands on a website, as the live demo does; here it leads to this page">
          <div className="demo-sidebar">
            <InPlace>
              <SideOut to={`#${HERE}`} title="seefore.dev" />
            </InPlace>
          </div>
        </Example>
      </Group>
    </Gallery>
  );
}
