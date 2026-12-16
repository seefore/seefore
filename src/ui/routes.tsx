// What the page's entry and the demo's both mount: the fonts and the style files of the page, in
// their order, and the table of its routes, so that the demo shows the pages as they are. This is
// the one place that says the order of the styles: the theme and the base, the shared parts, then
// the frame with its tabs and its menu, the diagram and the pages. A part comes where its rules
// were before it was a part: the frame's where the shell's were, the parts of the diagram just
// before it, those of the pages of records where those pages' own were, and the parts of the page
// of a scenario and of the side panel last. A few rules moved up with their part, where no rule
// they passed sets the same on the same thing: the dot on Rules, the divider of the arrows and the
// place of crumbs from the pages to the frame, the tabs of Models from the pages to the tabs, where
// they are now the segmented look of the one part for tabs, the wider sidebar of a scenario from
// its page to the frame, the head of the steps from the steps to the frame, which the entries of
// a change have too, the line a page says to the panels, the look of a link among words from
// each place it stands in, the facts, the sentences, the bar, to the links, and the look of a
// button from each button made for one place, in the frame, the menu, the controls of a scenario,
// the bar and the side panel, to the buttons, with the raised fill of the pills of the top row; the width
// of an icon's strokes went to the theme and the base. Some later rules win over earlier ones by
// their place alone: the shape of the button of a menu, of Undo, Restart and Facts, and of the way
// back and Open its page in the side panel, over the sizes of a button.
import { Navigate, Route, useLocation, useParams } from 'react-router-dom';
import './parts/fonts.css';
import '@xyflow/react/dist/style.css';
import './parts/theme.css';
import './parts/base.css';
import './parts/buttons.css';
import './parts/titles.css';
import './parts/panels.css';
import './parts/tiles.css';
import './parts/links.css';
import './parts/lists.css';
import './parts/problems.css';
import './parts/frame.css';
import './parts/tabs.css';
import './parts/menus.css';
import './parts/field.css';
import './parts/boxes.css';
import './diagram.css';
import './parts/records.css';
import './parts/steps.css';
import './parts/bar.css';
import './parts/controls.css';
import './parts/sidepanel.css';
import './inspector.css';
import './article.css';
import './overview.css';
import './problems.css';
import { Architecture } from './architecture.tsx';
import { AsItWouldBe, ChangeFrame, ChangeNeed, ChangeRecords, ChangeReview, ChangeScenarios, ChangesList } from './changes.tsx';
import { ContextList, ContextPage } from './context.tsx';
import { FeaturePage, FeaturesList } from './features.tsx';
import { ConnectionsList, FlowsList, NamesList, SoftwareList, TABS } from './models.tsx';
import { Missing } from './parts/links.tsx';
import { useTitle } from './parts/titles.tsx';
import { ProblemsPage } from './problems.tsx';
import { RecordPage } from './record.tsx';
import { RulePage, RulesList } from './rules.tsx';
import { ScenarioPage } from './scenario.tsx';

const [software, actors, connections, data, flows, technologies, repositories] = TABS;

/** Old bookmarks go directly to the proposed source in Records. */
function LegacyFlowRedirect() {
  const { id } = useParams();
  const { hash } = useLocation();
  const query = hash ? '?outcome=' + encodeURIComponent(hash.slice(1)) : '';
  return <Navigate replace to={`../records${query}#${id}`} />;
}

/** An address no page has: it says so, with the way back to the diagram. */
function Unknown() {
  useTitle('No such page');
  return <Missing title="No such page." list={{ to: '/', title: 'Architecture' }} />;
}

/** The routes of the pages, to be put inside the route of the shell. */
export const PAGE_ROUTES = (
  <>
    <Route index element={<Architecture />} />
    <Route path="context" element={<ContextList />} />
    <Route path="context/:id" element={<ContextPage />} />
    <Route path="features" element={<FeaturesList />} />
    <Route path="features/:id" element={<FeaturePage />} />
    <Route path="scenarios/:id" element={<ScenarioPage />} />
    <Route path="models" element={<SoftwareList />} />
    <Route path="models/:id" element={<RecordPage tab={software} />} />
    <Route path="actors" element={<NamesList tab={actors} />} />
    <Route path="actors/:id" element={<RecordPage tab={actors} />} />
    <Route path="connections" element={<ConnectionsList />} />
    <Route path="connections/:id" element={<RecordPage tab={connections} />} />
    <Route path="data" element={<NamesList tab={data} />} />
    <Route path="data/:id" element={<RecordPage tab={data} />} />
    <Route path="flows" element={<FlowsList />} />
    <Route path="flows/:id" element={<RecordPage tab={flows} />} />
    <Route path="technologies" element={<NamesList tab={technologies} />} />
    <Route path="technologies/:id" element={<RecordPage tab={technologies} />} />
    <Route path="repositories" element={<NamesList tab={repositories} />} />
    <Route path="repositories/:id" element={<RecordPage tab={repositories} />} />
    <Route path="rules" element={<RulesList />} />
    <Route path="rules/:id" element={<RulePage />} />
    <Route path="changes" element={<ChangesList />} />
    <Route path="problems" element={<ProblemsPage />} />
    {/* A change and its pages. Its scenarios run on the proposed model. */}
    <Route path="changes/:change" element={<ChangeFrame />}>
      <Route index element={<ChangeNeed />} />
      <Route path="records" element={<ChangeRecords />} />
      <Route path="scenarios" element={<ChangeScenarios />} />
      <Route path="review" element={<ChangeReview />} />
      <Route path="flows/:id" element={<LegacyFlowRedirect />} />
    </Route>
    <Route path="changes/:change/scenarios/:id" element={<AsItWouldBe />}>
      <Route index element={<ScenarioPage />} />
    </Route>
    <Route path="*" element={<Unknown />} />
  </>
);
