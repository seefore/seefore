// The demo: every shared part of the page as it looks today, in each state it has, the diagram,
// and real pages, all with a sample model built in and in the page's own frame. `npm run demo`
// serves it as it is edited; `npm run build:demo` builds it into
// dist/demo. The page's own build holds none of it, so the command never serves it.
import { Fragment, StrictMode } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { CircleAlert, FileDiff, FileText, Footprints, MousePointerClick, Palette, PanelLeft, PanelRight, PanelsTopLeft, Rows3, Shapes, SquareDashed, SquareSplitVertical, Waypoints } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { NavEntry } from '../parts/frame.tsx';
import { iconOf } from '../parts/kinds.tsx';
import { PAGE_ROUTES } from '../routes.tsx';
import { keepPlaceLinks } from '../hash.ts';
import { Shell } from '../shell.tsx';
import './demo.css';
import { DiagramPartsPage } from './diagram.tsx';
import { Foundations } from './foundations.tsx';
import { FramePage } from './frame.tsx';
import { BarPage, SidePanelPage, StepsPage } from './journey.tsx';
import { ButtonsPage, DiagramPage, KindsPage, ListsPage, PanelsPage, StatesPage } from './parts.tsx';
import { ChangePartsPage, RecordPartsPage } from './records.tsx';
import { SAMPLE } from './sample.ts';

/** The sidebar's groups and their entries: a page of the demo, with what it shows, or a page of the product. */
const GROUPS: readonly { title: string; entries: readonly { to: string; title: string; icon: LucideIcon; page?: ReactNode }[] }[] = [
  {
    title: 'Foundations',
    entries: [{ to: '/foundations', title: 'Theme', icon: Palette, page: <Foundations /> }],
  },
  {
    title: 'Parts',
    entries: [
      { to: '/parts/buttons', title: 'Buttons and groups', icon: MousePointerClick, page: <ButtonsPage /> },
      { to: '/parts/lists', title: 'Lists and rows', icon: Rows3, page: <ListsPage /> },
      { to: '/parts/panels', title: 'Panels and sections', icon: PanelsTopLeft, page: <PanelsPage /> },
      { to: '/parts/states', title: 'Problems and states', icon: CircleAlert, page: <StatesPage /> },
      { to: '/parts/kinds', title: 'Kinds and links', icon: Shapes, page: <KindsPage /> },
      { to: '/parts/steps', title: 'Steps', icon: Footprints, page: <StepsPage /> },
      { to: '/parts/bar', title: 'The bar', icon: SquareSplitVertical, page: <BarPage /> },
      { to: '/parts/side-panel', title: 'Side panel', icon: PanelRight, page: <SidePanelPage /> },
      { to: '/parts/frame', title: 'The frame', icon: PanelLeft, page: <FramePage /> },
      { to: '/parts/record', title: "A record's parts", icon: FileText, page: <RecordPartsPage /> },
      { to: '/parts/change', title: "A change's parts", icon: FileDiff, page: <ChangePartsPage /> },
    ],
  },
  {
    title: 'Diagram',
    entries: [
      { to: '/diagram', title: 'Diagram', icon: Waypoints, page: <DiagramPage /> },
      { to: '/diagram/parts', title: 'Parts of the diagram', icon: SquareDashed, page: <DiagramPartsPage /> },
    ],
  },
  {
    title: 'Pages',
    entries: [
      { to: '/', title: 'Architecture', icon: Waypoints },
      { to: '/models', title: 'Software', icon: iconOf('systems') },
      { to: '/models/app-matching', title: 'An app', icon: iconOf('apps') },
      { to: '/scenarios/scenario-cancel-a-ride', title: 'A scenario', icon: iconOf('scenarios') },
      { to: '/rules', title: 'Rules', icon: iconOf('rules') },
      { to: '/changes/change-cache-sessions', title: 'A change', icon: iconOf('changes') },
      { to: '/changes/change-late-cancel-fee', title: 'A full change', icon: iconOf('changes') },
      { to: '/problems', title: 'Problems', icon: CircleAlert },
    ],
  },
];

/** Where the demo opens, and where its name and a scenario's home button lead. */
const HOME = '/foundations';

/** The model, as the command would answer it. */
const load = () => Promise.resolve(SAMPLE);

const navigation = GROUPS.map((group) => (
  <Fragment key={group.title}>
    <h2 className="demo-nav-group">{group.title}</h2>
    {group.entries.map(({ to, title, icon }) => (
      <NavEntry key={to} to={to} end icon={icon} title={title} />
    ))}
  </Fragment>
));

// An address with no page in it opens the first page of the demo.
if (window.location.hash === '') window.history.replaceState(null, '', `#${HOME}`);

// The link to skip to the page moves the focus there, and the address keeps its page.
keepPlaceLinks();

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <HashRouter>
        <Routes>
          <Route element={<Shell load={load} navigation={navigation} home={HOME} />}>
            {GROUPS.flatMap((group) => group.entries.flatMap(({ to, page }) => (page !== undefined ? [<Route key={to} path={to} element={page} />] : [])))}
            {PAGE_ROUTES}
          </Route>
        </Routes>
      </HashRouter>
    </StrictMode>,
  );
}
