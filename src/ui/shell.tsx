import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Boxes, CircleAlert, Compass, ListChecks, PencilRuler, Puzzle, Waypoints } from 'lucide-react';
import { NavigationType, Outlet, useLocation, useMatch, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import type { ModelAnswer } from '../model/answer.ts';
import { catalogueOf } from '../model/catalogue.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { DEPTHS, depthOf, diagramAt, focusesOf, focusFor } from '../model/view.ts';
import type { Depth, Focus } from '../model/view.ts';
import { changeAt, wouldBeOf } from './changes.tsx';
import { tabAt } from './models.tsx';
import { problemCounts } from './problems.tsx';
import { AppFade, AppInset, AppShell, CrumbsPlace, DrawerButton, HistoryGroup, NavDot, NavEntry, Navigation, PageMain, SideOut, SidePlace, Sidebar, SkipLink, TopRow, useFolded } from './parts/frame.tsx';
import { FocusMenu } from './parts/menus.tsx';
import type { FocusOption } from './parts/menus.tsx';
import { Tabs } from './parts/tabs.tsx';

/**
 * What the shell knows of the model, and hands to the page: the answer and its catalogue, or why
 * there is none; the places in the shell that a page fills itself: the sidebar under the name, on
 * the page of a scenario, with its steps, and on a page of a change, with its entries; and the top
 * bar after the arrows, on the page of one record: its breadcrumb, or on the page of a scenario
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
 * Whether the tab's history has a page of this one to go back to, and one to go forward to. The
 * router keeps the place of each page in the history as `history.state.idx`, from 0 for the first
 * page opened here. The furthest place reached is kept; a push drops what lay ahead, so it brings
 * the furthest back to the place of now. The tab keeps the furthest too, so that a page loaded
 * again, or come back to, still knows what lies ahead; a page opened afresh has nowhere to go
 * forward.
 */
function useHistoryMoves(): { back: boolean; forward: boolean } {
  const location = useLocation();
  const type = useNavigationType();
  const [moves, setMoves] = useState({ key: '', place: 0, furthest: 0 });
  if (moves.key !== location.key) {
    const idx: unknown = (window.history.state as { idx?: unknown } | null)?.idx;
    const place = typeof idx === 'number' ? idx : 0;
    const furthest = moves.key === '' ? keptFurthest(place) : type === NavigationType.Push ? place : Math.max(moves.furthest, place);
    setMoves({ key: location.key, place, furthest });
  }
  useEffect(() => {
    try {
      window.sessionStorage.setItem(FURTHEST, String(moves.furthest));
    } catch {
      // A tab that keeps nothing forgets what lies ahead on a reload, and no more.
    }
  }, [moves.furthest]);
  return { back: moves.place > 0, forward: moves.place < moves.furthest };
}

/** Where the tab keeps the furthest place reached in its history. */
const FURTHEST = 'seefore-furthest';

/**
 * The furthest place for the first page of a load: what the tab kept, where this page was loaded
 * again or come back to in the history, and no further than the history is long; else the place
 * of the page itself, which has nothing ahead of it.
 */
function keptFurthest(place: number): number {
  try {
    const [load] = performance.getEntriesByType('navigation');
    if (!(load instanceof PerformanceNavigationTiming) || (load.type !== 'reload' && load.type !== 'back_forward')) return place;
    const kept = Number(window.sessionStorage.getItem(FURTHEST));
    return Number.isInteger(kept) && kept > place ? Math.min(kept, place + window.history.length - 1) : place;
  } catch {
    return place;
  }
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
 * The window: the sidebar with the name and its entries, the top bar with a back and a forward
 * arrow, each off where the history has nowhere to go its way, and, on the Architecture page, the choice of depth and of focus, and the page beside them.
 * On the page of a scenario its steps stand in the sidebar, a home button before the arrows, and
 * its Jump to, Undo and Restart, and Facts after them; on a page of a change its entries stand in
 * the sidebar, and the home button before the arrows; on the page of any other record its
 * breadcrumb stands in the top bar.
 *
 * In a narrow window the sidebar is folded away, and the page takes the whole width: a button
 * first in the top row opens it over the page, with a dot for Rules and Problems.
 * Closed by the reader, the focus goes back to that button; the window made wide again, the
 * sidebar is in its place, and the focus stays where it is.
 *
 * Left out, `load` reads the model from the command, `navigation` is the entries of the pages,
 * and `home`, where the name and the home button lead, is the diagram. The demo gives its own.
 * `site` is given where the page stands on a website, as the live demo does: the way out to it
 * stands at the foot of the navigation. The page the command serves has none.
 */
export function Shell({ load = fromServer, navigation, home = '/', site }: { load?: () => Promise<ModelAnswer>; navigation?: ReactNode; home?: string; site?: { to: string; title: string } }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const moves = useHistoryMoves();
  const depth = depthOf(params.get('depth'));
  const [model, setModel] = useState<{ answer?: ModelAnswer; failed?: string }>({});
  const catalogue = useMemo(() => (model.answer ? catalogueOf(model.answer.records) : undefined), [model.answer]);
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
  // The crumbs of the page of one record, and of a flow or a scenario under a change; the pages of a change have none.
  const crumbed = (under === undefined && /^\/[^/]+\/[^/]+$/.test(pathname)) || under?.flow !== undefined || under?.scenario !== undefined;
  const inModels = tabAt(pathname) !== undefined;
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const [crumbs, setCrumbs] = useState<HTMLElement | null>(null);

  // The sidebar folded away in a narrow window, and whether it is open over the page. The window
  // made wide again closes it, and the sidebar is in its place.
  const folded = useFolded();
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
      <AppFade />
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
          </>
        )}
      </Sidebar>
      <AppInset inert={open}>
        <TopRow>
          {folded && <DrawerButton ref={opener} opens={reading ? 'steps' : 'sidebar'} open={open} dot={side === undefined && navigation === undefined && dots?.drawer} onClick={() => setDrawer(true)} />}
          <HistoryGroup home={side !== undefined ? home : undefined} canGoBack={moves.back} canGoForward={moves.forward} onBack={() => void navigate(-1)} onForward={() => void navigate(1)} />
          {crumbed && <CrumbsPlace ref={setCrumbs} />}
          {pathname === '/' && <Tabs label="Depth" look="pill" tabs={links.map((link) => ({ to: link.to, title: DEPTH_WORDS[link.depth] }))} current={links.find((link) => link.depth === depth)?.to} />}
          {pathname === '/' && choices.length > 0 && <FocusMenu key={depth} options={focusOptions(depth, focus, choices)} />}
        </TopRow>
        <PageMain>
          <Outlet context={handed} />
        </PageMain>
      </AppInset>
    </AppShell>
  );
}
