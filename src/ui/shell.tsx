import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Boxes, CircleAlert, Compass, ListChecks, PencilRuler, Puzzle, Waypoints } from 'lucide-react';
import { Link, Outlet, useLocation, useMatch, useSearchParams } from 'react-router-dom';
import type { ModelAnswer } from '../model/answer.ts';
import type { Snapshot } from '../model/exported.ts';
import { catalogueOf } from '../model/catalogue.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { DEPTHS, depthOf, diagramAt, focusesOf, focusFor } from '../model/view.ts';
import type { Depth, Focus } from '../model/view.ts';
import { changeAt, wouldBeOf } from './changes.tsx';
import { usePageHistory } from './parts/history.ts';
import { tabAt } from './models.tsx';
import { problemCounts } from './problems.tsx';
import { AppFade, AppInset, AppShell, CrumbsPlace, DrawerButton, NavDot, NavEntry, Navigation, PageMain, SideNote, SideOut, SidePlace, Sidebar, SkipLink, TopRow, useFolded } from './parts/frame.tsx';
import { FocusMenu } from './parts/menus.tsx';
import type { FocusOption } from './parts/menus.tsx';
import { Tabs } from './parts/tabs.tsx';

/**
 * What the shell knows of the model, and hands to the page: the answer and its catalogue, or why
 * there is none; the places in the shell that a page fills itself: the sidebar under the name, on
 * the page of a scenario, with its steps, and on a page of a change, with its entries; and the top
 * bar on the page of one record for its breadcrumb, or on the page of a scenario for
 * its own controls; and whether the sidebar is folded away, in a narrow window, so that the page
 * of a scenario says in its bar where the reader stands, as its steps are out of sight. Under a
 * change, the route of a scenario hands its page the model as it would be with the change, and
 * the change by its id.
 */
export type ModelState = { answer?: ModelAnswer; catalogue?: Catalogue; failed?: string; slots?: Slots; folded?: boolean; change?: string };
export type Slots = { side: HTMLElement | null; crumbs: HTMLElement | null };

/** The depths as the top bar names them. */
const DEPTH_WORDS: Record<Depth, string> = { systems: 'Systems', containers: 'Containers', components: 'Components' };

/** The first choice of the focus at both depths, which shows everything. */
const WHOLE = 'Whole model';

/**
 * The choices of the menu of focus at a depth, the whole model first, each a link to its address;
 * at Components an app stands under its system. The one the address names is chosen, else the
 * whole model.
 */
export function focusOptions(depth: Depth, focus: string | undefined, choices: readonly Focus[]): FocusOption[] {
  const options: readonly { id: string | undefined; name: string; in?: string }[] = [{ id: undefined, name: WHOLE }, ...choices];
  const current = options.find((option) => option.id === focus) ?? options[0];
  return options.map((option) => ({ key: option.id ?? '', name: option.name, to: diagramAt(depth, option.id), under: option.in !== undefined, chosen: option.id === current?.id }));
}

/**
 * What an exported page says of itself, a line each: when it was made, by which seefore and from
 * which commit, and what sets it apart from that commit's model.
 */
export function snapshotLines({ at, version, commit, edited, withoutChanges }: Snapshot): string[] {
  const made = new Date(at);
  const when = Number.isNaN(made.getTime()) ? at : `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(made)} UTC`;
  return [when, `seefore ${version}${commit !== undefined ? ` · ${commit}` : ''}`, ...(edited ? ['With local edits'] : []), ...(withoutChanges ? ['Changes not included'] : [])];
}

/** The model as the command that serves the page answers it, at `/api/model`. */
async function fromServer(): Promise<ModelAnswer> {
  const response = await fetch('/api/model');
  if (!response.ok) throw new Error((await response.text()).trim());
  return (await response.json()) as ModelAnswer;
}

/** Each entry has its own dot. The closed drawer shows the more severe one and describes both. */
function navigationDots(answer: ModelAnswer) {
  const states = Object.values(answer.rulings ?? {}).map((ruling) => ruling.state);
  const broken = states.includes('broken');
  const rules = broken ? 'A rule is broken' : states.some((state) => state !== 'holds') ? 'A rule is not judged, or looks at nothing' : '';
  const { error, warning, review } = problemCounts(answer);
  const problems = [error && 'The model has errors', warning && 'The model has warnings', review && 'Journeys await review'].filter(Boolean).join('. ');
  const dot = (red: boolean, name: string) => name ? <NavDot state={red ? 'broken' : 'not-judged'} name={name} /> : undefined;
  return {
    rules: dot(broken, rules),
    problems: dot(error > 0, problems),
    drawer: dot(broken || error > 0, [problems, rules].filter(Boolean).join('. ')),
  };
}

/**
 * The sidebar holds the navigation, a scenario's steps or a change's entries.
 * Architecture has depth and scope controls. Scenarios have their own controls.
 * Lists, articles and change pages on wide screens need no top row without a breadcrumb.
 *
 * In a narrow window the sidebar is folded away, and the page takes the whole width: a button
 * first in the top row opens it over the page, with a dot for Rules and Problems.
 * Closed by the reader, the focus goes back to that button; the window made wide again, the
 * sidebar is in its place, and the focus stays where it is.
 *
 * Left out, `load` reads the model from the command, `navigation` is the entries of the pages,
 * and `home`, where the sidebar logo leads, is the diagram. The demo gives its own.
 * `site` is given where the page stands on a website, as the live demo does: the way out to it
 * stands at the foot of the navigation. The page the command serves has none.
 * `snapshot` is given by an exported page, which is a copy: it says there when and from what it
 * was made.
 */
export function Shell({ load = fromServer, navigation, home = '/', site, snapshot }: { load?: () => Promise<ModelAnswer>; navigation?: ReactNode; home?: string; site?: { to: string; title: string }; snapshot?: Snapshot }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const depth = depthOf(params.get('depth'));
  const [model, setModel] = useState<{ answer?: ModelAnswer; failed?: string }>({});
  const catalogue = useMemo(() => (model.answer ? catalogueOf(model.answer.records) : undefined), [model.answer]);
  usePageHistory(!!catalogue);
  // The focus the address names, and the choices of the depth: none at Systems.
  const records = model.answer?.records;
  const wanted = params.get('focus');
  const focus = useMemo(() => (records ? focusFor(records, depth, wanted) : undefined), [records, depth, wanted]);
  const choices = useMemo(() => (records ? focusesOf(records, depth) : []), [records, depth]);
  // Each depth link keeps the focus: a system stays, and an app is its system at Containers.
  const links = useMemo(() => DEPTHS.map((item) => ({ depth: item, to: diagramAt(item, records && focusFor(records, item, focus)) })), [records, focus]);

  useEffect(() => {
    load()
      .then((answer) => setModel({ answer }))
      .catch((cause: unknown) => {
        setModel({ failed: cause instanceof Error && cause.message !== '' ? cause.message : 'Cannot reach seefore.' });
      });
  }, [load]);

  // What takes the place of the navigation, while the model is read and once it has what the
  // address names: the steps of a scenario, on its page and on its page under a change, where the
  // model as it would be has it; the entries of a change, on each other page of it.
  const scenario = useMatch('/scenarios/:id')?.params.id;
  const under = changeAt(pathname);
  const asked = scenario !== undefined || under?.scenario !== undefined ? 'steps' : under !== undefined ? 'entries' : undefined;
  const found = (): boolean => {
    if (catalogue === undefined || model.answer === undefined) return model.failed === undefined;
    if (scenario !== undefined) return catalogue.record(scenario)?.kind === 'scenarios';
    if (under?.scenario !== undefined) return wouldBeOf(model.answer, under.change)?.catalogue.record(under.scenario)?.kind === 'scenarios';
    return catalogue.record(under?.change ?? '')?.kind === 'changes';
  };
  const side = asked !== undefined && found() ? asked : undefined;
  const reading = side === 'steps';
  // An article has its own heading and needs no breadcrumb or empty toolbar.
  const context = useMatch('/context/:id');
  const rule = useMatch('/rules/:id');
  const feature = useMatch('/features/:id');
  const inModels = tabAt(pathname.toLowerCase()) !== undefined;
  const article = context !== null || rule !== null || feature !== null || inModels;
  const crumbed = (under === undefined && !article && /^\/[^/]+\/[^/]+$/.test(pathname)) || under?.scenario !== undefined;
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const [crumbs, setCrumbs] = useState<HTMLElement | null>(null);

  // The sidebar folded away in a narrow window, and whether it is open over the page. The window
  // made wide again closes it, and the sidebar is in its place.
  const folded = useFolded();
  const showTopRow = folded || pathname === '/' || reading || crumbed;
  const [drawer, setDrawer] = useState(false);
  const open = folded && drawer;
  useEffect(() => {
    if (!folded) setDrawer(false);
  }, [folded]);
  // Closed by the reader, the focus goes back to the button, once the page under it can be used again.
  const opener = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  const close = useCallback(() => {
    back.current = true;
    setDrawer(false);
  }, []);
  useEffect(() => {
    if (open || !back.current) return;
    back.current = false;
    opener.current?.focus();
  }, [open]);

  const handed = useMemo(
    (): ModelState => ({ ...model, ...(catalogue !== undefined ? { catalogue } : {}), slots: { side: side !== undefined ? place : null, crumbs: crumbed ? crumbs : null }, folded }),
    [model, catalogue, side, place, crumbed, crumbs, folded],
  );
  const dots = useMemo(() => model.answer && navigationDots(model.answer), [model.answer]);

  // The project's name stands beside the tool's: the model's name, or its folder's.
  const project = model.answer ? (model.answer.name ?? model.answer.folder) : undefined;
  return (
    <AppShell side={side} folded={folded}>
      {showTopRow && <AppFade />}
      <SkipLink inert={open} />
      <Sidebar home={home} project={project} drawer={folded ? { open, onClose: close } : undefined}>
        {side !== undefined ? (
          <SidePlace ref={setPlace} />
        ) : (
          <>
            <Navigation>
              {navigation ?? (
                <>
                  <NavEntry to="/" end icon={Waypoints} title="Architecture" />
                  <NavEntry to="/context" icon={Compass} title="Context" />
                  <NavEntry to="/features" icon={Puzzle} title="Features" lit={pathname.startsWith('/scenarios/')} />
                  <NavEntry to="/models" icon={Boxes} title="Models" lit={inModels} />
                  <NavEntry to="/rules" icon={ListChecks} title="Rules" dot={dots?.rules} />
                  <NavEntry to="/changes" icon={PencilRuler} title="Changes" />
                  <NavEntry to="/problems" icon={CircleAlert} title="Problems" dot={dots?.problems} />
                </>
              )}
            </Navigation>
            {site !== undefined && <SideOut to={site.to} title={site.title} />}
            {snapshot !== undefined && <SideNote title="Snapshot" lines={snapshotLines(snapshot)} />}
          </>
        )}
      </Sidebar>
      <AppInset inert={open}>
        {showTopRow && (
          <TopRow>
            {folded && <DrawerButton ref={opener} opens={reading ? 'steps' : 'sidebar'} open={open} dot={side === undefined && navigation === undefined && dots?.drawer} onClick={() => setDrawer(true)} />}
            {folded && side === 'entries' && under && catalogue && pathname !== `/changes/${under.change}` && (
              <Link className="change-name text-link" to={`/changes/${under.change}`}>{catalogue.nameOf(under.change)}</Link>
            )}
            {crumbed && <CrumbsPlace ref={setCrumbs} />}
            {pathname === '/' && <Tabs label="Depth" look="pill" tabs={links.map((link) => ({ to: link.to, title: DEPTH_WORDS[link.depth] }))} current={links.find((link) => link.depth === depth)?.to} />}
            {pathname === '/' && choices.length > 0 && <FocusMenu key={depth} options={focusOptions(depth, focus, choices)} />}
          </TopRow>
        )}
        <PageMain>
          <Outlet context={handed} />
        </PageMain>
      </AppInset>
    </AppShell>
  );
}
