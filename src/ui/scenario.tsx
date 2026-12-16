import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { PencilRuler } from 'lucide-react';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { problemsOf } from '../model/catalogue.ts';
import { scenariosTouched } from '../model/diff.ts';
import { courseIn, factsOf, itemsOf } from '../model/follow.ts';
import {
  afterWords,
  brokenAt,
  dataPanel,
  endingStatus,
  endingWords,
  enteredOf,
  pathFacts,
  itemKey,
  itemRows,
  journeyPlace,
  leftAt,
  momentsOf,
  opens,
  resultButtons,
  replaySuffix,
  searchOf,
  shelfOf,
  standOf,
  startButtons,
  startWords,
  stepRows,
  stepWords,
} from '../model/reading.ts';
import type { Button as Choice, Place, Scene, Words } from '../model/reading.ts';
import { arrowOf, litByItem, pathLight, recordOf, scenarioView, stepLight, thingsOf, withRows } from '../model/view.ts';
import { issuesOf, opening, replayFrom, scenarioSearch, stageRows, stagesOf } from '../model/overview.ts';
import { savedExamples, stageButtons } from '../model/examples.ts';
import { StageResults } from './overview.tsx';
import { Pill } from './parts/buttons.tsx';
import { RecordLink, RecordLinks, useModel } from './common.tsx';
import { EndingEvidence } from './ending.tsx';
import { Diagram, type PickSource } from './diagram.tsx';
import { useDiagramHistory, type Picked } from './diagram-history.ts';
import { GraphInspector } from './inspector.tsx';
import { recordKind, SidePanel } from './panel.tsx';
import { BarQuiet, BarText, EndLists, JourneyBar, Line, Lines, NotWalked, ProblemLines, Results } from './parts/bar.tsx';
import type { Row } from './parts/boxes.tsx';
import { FactsButton, UndoRestart } from './parts/controls.tsx';
import { CanvasEmpty } from './parts/field.tsx';
import { useScenarioSheet } from './parts/frame.tsx';
import { saveEntry } from './parts/history.ts';
import { Missing, Said } from './parts/links.tsx';
import { CanvasFrame, EmptyState, FieldPage } from './parts/panels.tsx';
import { StepsList } from './parts/steps.tsx';
import { useTitle } from './parts/titles.tsx';

/** What the side panel is of: a box by its record, a line, a row of a store's box by its key, a Data, or the facts. */
type Pick = ({ kind: 'thing' | 'line' } & Picked) | { kind: 'row'; key: string } | { kind: 'data'; id: string; back?: true } | { kind: 'facts' };

/** How many changes of the path Undo keeps. */
const MOST = 200;

/** The changes Undo takes back, kept with each entry of the browser's history: the addresses before. */
type Kept = { undo: string[]; reviewPoint?: string };
const keptOf = (state: unknown): string[] => (typeof state === 'object' && state !== null && Array.isArray((state as Kept).undo) ? (state as Kept).undo.filter((each) => typeof each === 'string') : []);

/** The steps drawer covers the byline, so repeat the change name inside the drawer. */
function proposalOf(after: Catalogue, change: string, scenario: string, folded: boolean, point?: string) {
  const record = after.record(change);
  const verb = record === undefined ? undefined : scenariosTouched(record, after).find((each) => each.id === scenario)?.verb;
  const name = after.nameOf(change);
  const back = point
    ? { to: `/changes/${change}/review#point-${point}`, title: 'Back to Review' }
    : { to: `/changes/${change}/scenarios`, title: 'Back to Scenarios' };
  if (verb === 'add') return { name, back, says: folded ? `Added by ${name}` : 'Added in this proposal' };
  if (verb === 'update') return { name, back, says: folded ? `Changed by ${name}` : 'Changed in this proposal' };
  return { name, back, says: folded ? `As it would be with ${name}` : 'In the proposed model' };
}

/**
 * The page of a scenario, `/scenarios/<id>?case=<n>&took=<outcomes>&at=<k>`: its steps in the
 * sidebar's place, the bar of where the reader stands, the diagram of its parts, and in the top
 * row the view switch, Undo, Restart and Facts. Where the sidebar is folded away, in
 * a narrow window, the bar says at which step the reader stands, as the steps are out of sight,
 * and the side panel is a sheet at the foot of the diagram. Under a change, at
 * `/changes/<change>/scenarios/<id>`, the page is drawn on the model as it would be with the
 * change. A byline above the step links to the change even with the steps folded away.
 */
export function ScenarioPage() {
  const { id = '' } = useParams();
  const { answer, catalogue, crumbs, side, folded, change, line } = useModel();
  const scenario = catalogue?.record(id);
  useTitle(scenario?.kind === 'scenarios' ? catalogue?.nameOf(id) ?? id : 'Scenarios');
  if (answer === undefined || catalogue === undefined) return line;
  if (scenario?.kind !== 'scenarios') return <Missing list={{ to: '/features', title: 'Features' }} />;
  // Another scenario is a page of its own: what was picked and laid out is let go.
  return <ScenarioBody key={id} scenario={scenario} answer={answer} catalogue={catalogue} header={crumbs} slot={side} folded={folded} change={change} />;
}

/**
 * The reader stands at a step, takes one of its results, and sees what follows. The path, the
 * starting case and the results taken, and where the reader stands are in the address, so that a
 * reload, the browser's back and a copied link keep the place; each change of the path is an entry
 * of the browser's history, which keeps the addresses before it for Undo.
 */
function ScenarioBody({
  scenario,
  answer,
  catalogue,
  header,
  slot,
  folded,
  change,
}: {
  scenario: ModelRecord;
  answer: ModelAnswer;
  catalogue: Catalogue;
  header: HTMLElement | null;
  slot: HTMLElement | null;
  folded: boolean;
  change?: string | undefined;
}) {
  const sheet = useScenarioSheet();
  const walk = answer.walks?.[scenario.id];
  const journeys = useMemo(() => walk?.journeys ?? [], [walk]);
  // The scenario made ready to follow: one pass over the records, for this answer.
  const course = useMemo(() => courseIn(answer, scenario.id), [answer, scenario.id]);
  const location = useLocation();
  const navigate = useNavigate();
  const source = location.search || (location.hash.startsWith('#case=') ? location.hash : '');
  const params = useMemo(() => new URLSearchParams(source.slice(1)), [source]);
  const overview = params.get('view') === 'overview';
  const { place, path, stale } = useMemo((): ReturnType<typeof replayFrom> =>
    walk ? replayFrom(course, walk, (name) => params.get(name)) : { place: { taken: [] } }, [walk, course, params]);
  const written = stale || !walk ? source : replaySuffix(scenarioSearch(place, overview));
  const search = written.slice(1);
  useEffect(() => {
    if (written !== source) void navigate(location.pathname + written, { replace: true, state: location.state });
  }, [written, source, location.pathname, location.state, navigate]);

  // Each change of the path is an entry of the history, with what Undo takes back.
  const undo = useMemo(() => keptOf(location.state), [location.state]);
  const reviewPoint = typeof location.state?.reviewPoint === 'string' ? location.state.reviewPoint : undefined;
  const go = useCallback(
    (next: Place) => {
      const to = scenarioSearch(next, overview);
      if (to === search) return;
      void navigate(location.pathname + replaySuffix(to), { state: { reviewPoint, undo: [...undo, search].slice(-MOST) } satisfies Kept });
    },
    [navigate, location.pathname, search, undo, overview, reviewPoint],
  );
  const back = useCallback(() => {
    const before = undo.at(-1);
    if (before === undefined) return;
    void navigate(location.pathname + replaySuffix(before), { state: { reviewPoint, undo: undo.slice(0, -1) } satisfies Kept });
  }, [navigate, location.pathname, undo, reviewPoint]);

  // With no outer headings both views use the exact same steps, choices and diagram.
  const foldedStages = overview && !!walk && course.steps.some((step) => step.stage !== undefined);
  const examples = useMemo(() => foldedStages ? savedExamples(course, catalogue, journeys) : [], [foldedStages, course, catalogue, journeys]);
  const stages = useMemo(() => foldedStages && path ? stagesOf(course, catalogue, path) : [], [foldedStages, path, course, catalogue]);
  const onUndo = undo.length ? back : undefined;
  const under = change !== undefined ? proposalOf(catalogue, change, scenario.id, folded, reviewPoint) : undefined;
  const items = useMemo(() => itemsOf(course), [course]);
  const facts = useMemo(() => factsOf(course), [course]);
  const view = useMemo(() => foldedStages ? scenarioView(answer.records, scenario.id, 'containers') : withRows(scenarioView(answer.records, scenario.id), items), [foldedStages, answer.records, scenario.id, items]);
  const things = useMemo(() => thingsOf(answer.records), [answer.records]);
  const stand = useMemo(() => standOf(path, place), [path, place]);
  const last = enteredOf(path).length + (path?.end !== undefined ? 1 : 0);
  /** A place on this path, `at` none where it is the last. */
  const toAt = useCallback((at: number): Place => ({ ...(place.start !== undefined ? { start: place.start } : {}), taken: place.taken, ...(at < last ? { at } : {}) }), [place, last]);
  // Remember which row opened a replay even across a reload on that step.
  const fromSteps = (at: number | 'end') => {
    saveEntry(location.key, { stepOrigin: at });
    go(toAt(at === 'end' ? last : at));
  };
  // A staged overview with several starting cases leaves the selection open.
  const shown = path?.start ?? (foldedStages && course.starts.length > 1 ? undefined : course.starts[0]);
  const moments = useMemo(() => momentsOf(course, path, stand, shown), [course, path, stand, shown]);

  // The buttons of the bar where the reader stands, and what taking one does.
  const stage = stand.kind === 'stop' ? stages.find((row) => row.key === opening(course, stand.stop.step)) : undefined;
  const actions = useMemo(() => stage ? stageButtons(course, catalogue, examples, place, stages, stage) : [], [stage, course, catalogue, examples, place, stages]);
  const choices = useMemo((): Choice[] => {
    if (stand.kind === 'zero') return walk && course.steps.length ? startButtons(course, catalogue, place.start, foldedStages) : [];
    if (stand.kind !== 'stop') return [];
    return actions.length ? actions : resultButtons(course, catalogue, stand.stop);
  }, [stand, walk, course, catalogue, place.start, foldedStages, actions]);
  const take = useCallback(
    (choice: Choice) => {
      if (!choice.offered) return;
      const action = actions.find((option) => option === choice);
      if (action) return go(action.next);
      if (stand.kind === 'zero') go(choice.taken ? toAt(1) : { start: Number(choice.id), taken: [] });
      // The result taken before goes on along the path; another drops what followed.
      else if (stand.kind === 'stop') go(choice.taken ? toAt(stand.k + 1) : { start: place.start as number, taken: [...place.taken.slice(0, stand.k - 1), choice.id] });
    },
    [stand, go, toAt, place, actions],
  );

  // What is lit: the line of the step, or its part; at step 0 the line the trigger comes over; at the end nothing.
  const lit = useMemo(() => {
    if (stage) return undefined;
    if (stand.kind === 'stop') {
      const step = course.steps[stand.stop.step];
      return step === undefined ? undefined : stepLight(view, answer.records, step.flow, step.in, stand.stop.receiver);
    }
    if (stand.kind === 'zero' && shown?.trigger?.over !== undefined) return arrowOf(view, shown.trigger.over, course.steps[0]?.in);
    return undefined;
  }, [stand, course, view, answer.records, shown, stage]);
  const stageLight = useMemo(() => stage && pathLight(view, stage.occurrences.map(({ step, result }) => ({
    host: result?.operations.find((op) => op.verb === 'reply')?.target ?? course.steps[step].part,
    connections: (result?.operations ?? course.steps[step].acts).map((act) => act.connection),
  }))), [course, view, stage]);

  // The panel stays open as the reader takes results; Escape, its close button or a click on the empty field closes it.
  const { saved, initialViewport, initialKeyboardBox, before, rememberPosition, rememberSelection } = useDiagramHistory(location.key, location.pathname, view, catalogue);
  const [pick, setPick] = useState<Pick | undefined>(() => {
    const selection = saved?.selection;
    return selection && { ...selection, kind: view.arrows.some(arrow => arrow.id === selection.id) ? 'line' : 'thing' };
  });
  // A change of depth can fold the selected box, line or store row into an app.
  // Leave Facts, Data and anything still drawn open at the same replay position.
  useLayoutEffect(() => {
    setPick((current) => {
      if (current?.kind === 'row' && foldedStages) return undefined;
      if (current?.kind === 'line' && !view.arrows.some((arrow) => arrow.id === current.id)) return undefined;
      if (current?.kind === 'thing' && !view.boxes.some((box) => box.id === current.id || recordOf(box) === current.id || box.badge?.id === current.id)) return undefined;
      return current;
    });
  }, [foldedStages, view]);
  const onPick = useCallback((id?: string, source?: PickSource) => {
    setPick(id === undefined ? undefined : { kind: view.arrows.some(arrow => arrow.id === id) ? 'line' : 'thing', id, ...source });
  }, [view]);
  const onRow = useCallback((key: string) => setPick({ kind: 'row', key }), []);
  const opener = useCallback((id: string) => opens({ catalogue, view, data: true }, id), [catalogue, view]);
  const onOpen = useCallback((target: string) => (target.startsWith('data:') ? setPick({ kind: 'data', id: target.slice('data:'.length) }) : onPick(target)), [onPick]);
  const graphPick = pick?.kind === 'thing' || pick?.kind === 'line' ? pick.id : undefined;
  const instance = pick?.kind === 'thing' ? pick.instance : undefined;
  // Remember the actual record, including the direction on a grouped line.
  const keyboardBox = pick?.kind === 'thing' || pick?.kind === 'line' ? pick.keyboardBox : undefined;
  const onInspect = useCallback((id: string, item: string) => {
    rememberSelection({ id, item, instance, keyboardBox });
  }, [rememberSelection, instance, keyboardBox]);
  useLayoutEffect(() => {
    if (!graphPick) rememberSelection();
  }, [graphPick, rememberSelection]);
  const onDiagram = graphPick !== undefined || pick?.kind === 'row';
  const rowItem = pick?.kind === 'row' ? items.find((item) => itemKey(item) === pick.key) : undefined;
  // A row picked lights its store and the lines that carry its Data there.
  const rowLight = useMemo(() => (rowItem !== undefined ? litByItem(view, answer.records, rowItem.store, shelfOf(rowItem), rowItem.data) : undefined), [rowItem, view, answer.records]);

  // The rows of the stores' boxes, by the box's id; the row the current step acts on lit while nothing on the diagram is picked.
  const rows = useMemo(() => {
    const step = stand.kind === 'stop' && !onDiagram ? stand.stop.step : undefined;
    const byStore = new Map<string, Row[]>();
    for (const row of itemRows(course, catalogue, moments.now.looks, moments.moved, step))
      byStore.set(row.store, [
        ...(byStore.get(row.store) ?? []),
        { key: row.key, name: row.name, look: row.look, did: row.did, ...(row.lit ? { lit: true as const } : {}), ...(row.changed ? { changed: true as const } : {}), ...(pick?.kind === 'row' && pick.key === row.key ? { picked: true as const } : {}) },
      ]);
    return new Map(view.boxes.flatMap((box): [string, Row[]][] => (byStore.has(recordOf(box)) ? [[box.id, byStore.get(recordOf(box)) as Row[]]] : [])));
  }, [stand, onDiagram, course, catalogue, moments, pick, view]);

  const scene = useMemo((): Scene => ({ catalogue, view, things, kindWords: recordKind, reading: { course, path, stand, now: moments.now, changed: moments.changed, start: shown } }), [catalogue, view, things, course, path, stand, moments, shown]);
  const panel = useMemo(() => {
    if (pick === undefined || pick.kind === 'thing' || pick.kind === 'line') return undefined;
    if (pick.kind === 'data') return dataPanel(scene, pick.id, undefined, pick.back);
    if (pick.kind === 'row') return rowItem === undefined ? undefined : dataPanel(scene, rowItem.data, shelfOf(rowItem));
    return scene.reading && pathFacts(catalogue, scene.reading, facts);
  }, [pick, scene, rowItem, catalogue, facts]);

  // The steps of the sidebar, and where a step in a panel takes the reader: to its place on the
  // path, or else to the first journey of the check that enters it.
  const steps = useMemo(() => stepRows(course, catalogue, path, stand), [course, catalogue, path, stand]);
  const sidebar = useMemo(() => foldedStages ? stageRows(course, catalogue, path, stand, stages) : steps, [foldedStages, course, catalogue, path, stand, stages, steps]);
  const stepTo = useCallback(
    (number: number): (() => void) | undefined => {
      if (number === 0) return place.start !== undefined ? () => go(toAt(0)) : undefined;
      const k = steps[number - 1]?.k;
      if (k !== undefined) return () => go(toAt(k));
      if (foldedStages) return undefined;
      for (const journey of journeys) {
        const move = journey.moves.findIndex((each) => each.step === number - 1 && each.outcome !== undefined);
        if (move >= 0) return () => go(journeyPlace(journey, move + 1));
      }
      return undefined;
    },
    [place.start, steps, journeys, go, toAt, foldedStages],
  );

  // The keys, where nothing else takes them: the left arrow is Undo, the right arrow takes the one
  // result offered, and Escape closes the panel. The listener is changed as the page is drawn, not
  // a moment after it: else a key pressed in that moment goes to the listener of the step before,
  // which takes the same result again, and the press is lost.
  const offered = choices.filter((choice) => choice.offered);
  const forward = stage ? offered.find((choice) => choice.taken) ?? (offered.length === 1 ? offered[0] : undefined)
    : offered.length === 1 ? offered[0] : undefined;
  useLayoutEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select') !== null)) return;
      if (event.key === 'ArrowLeft' && onUndo) onUndo();
      else if (event.key === 'ArrowRight' && forward && !stale) take(forward);
      else if (event.key === 'Escape' && pick !== undefined) setPick(undefined);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onUndo, forward, stale, take, pick]);

  // During replay, show only the checks on the selected path. Keep diagnostics for unavailable walks.
  const problems = walk === undefined ? problemsOf(answer.problems, scenario.file) : [];
  // What keeps it from being walked: the records with an error that it needs, itself among them where the error is its own.
  const kept = answer.notWalked?.[scenario.id];
  const awaited = kept?.filter((each) => each !== scenario.id) ?? [];
  // What a hidden scenario is entered from: it has no start, nor journeys, of its own.
  const hidden = scenario.fields.hidden === true;
  const from = hidden ? [...new Set(catalogue.stepsOf(scenario.id).map((each) => each.scenario.id))] : [];
  // The scenarios entered that the result before this place left, and what each ending asks.
  const left = leftAt(course, catalogue, path, stand);
  const trigger = shown?.trigger?.name !== undefined && shown.trigger.name !== '' ? shown.trigger.name : catalogue.nameOf(scenario.id);
  const said = (words: Words) => <Said words={words} opens={opener} onOpen={onOpen} />;
  const step = stand.kind === 'stop' ? course.steps[stand.stop.step] : undefined;
  // Where the steps are out of sight, the bar says at which the reader stands; at an ending its "Ends" says it.
  const stepAt = folded && walk && sidebar.length && stand.kind !== 'end' ? { at: sidebar.findIndex((row) => row.state === 'current') + 1, of: sidebar.length } : undefined;
  const issues = foldedStages && path ? issuesOf(course, catalogue, path) : [];
  const full = (next: Place) => location.pathname + replaySuffix(searchOf(next));
  // Switching views must not silently recover a different journey.
  const viewLink = (short: boolean) => {
    if (!stale && walk) return location.pathname + replaySuffix(scenarioSearch(place, short));
    const requested = new URLSearchParams(params);
    if (short) requested.set('view', 'overview');
    else requested.delete('view');
    const query = requested.toString();
    return location.pathname + (source.startsWith('#') && query ? '#' + query : replaySuffix(query));
  };

  return (
    <FieldPage>
      {header !== null &&
        createPortal(
          <>
            <Pill className="scenario-views">
              <nav className="tabs-pill" aria-label="Scenario view">
                <Link to={viewLink(false)} state={location.state} aria-current={!overview ? 'page' : undefined}>Full</Link>
                <Link to={viewLink(true)} state={location.state} aria-current={overview ? 'page' : undefined}>Overview</Link>
              </nav>
            </Pill>
            <UndoRestart canUndo={undo.length > 0} canRestart={place.start !== undefined} onUndo={back} onRestart={() => go({ taken: [] })} />
            <FactsButton on={pick?.kind === 'facts'} onClick={() => setPick(pick?.kind === 'facts' ? undefined : { kind: 'facts' })} />
          </>,
          header,
        )}
      {slot !== null &&
        createPortal(
          <StepsList
            name={catalogue.nameOf(scenario.id)}
            trigger={trigger}
            stand={stand}
            steps={sidebar}
            ending={path?.end !== undefined ? { words: endingWords(course, path.end.ending), breaks: path.end.broken.length > 0 } : undefined}
            under={under}
            onZero={() => place.start !== undefined && fromSteps(0)}
            onStep={fromSteps}
            onEnd={() => fromSteps('end')}
          />,
          slot,
        )}
      {under && (
        <Link className="proposal-link" to={under.back.to} aria-label={`Proposal · ${under.name} · ${under.back.title}`} title={`${under.back.title} · ${under.name}`}>
          <PencilRuler aria-hidden="true" />
          <span className="proposal-label">Proposal</span>
          <span className="proposal-name">{under.name}</span>
        </Link>
      )}
      <JourneyBar
        title={walk === undefined ? catalogue.nameOf(scenario.id) : stand.kind === 'zero' ? trigger : stand.kind === 'end' ? endingWords(course, stand.end.ending) : stage?.title ?? catalogue.nameOf(step?.flow ?? '')}
        ends={stand.kind === 'end' ? endingStatus(stand.end) : undefined}
        stage={stage !== undefined}
        step={stepAt}
        place={search}
      >
        {stale && (
          <BarText>
            {stale.message}{' '}
            <Link className="overview-link" state={location.state} to={stale.prefix ? full(stale.prefix) : location.pathname}>
              {stale.prefix ? 'Open the valid part in Full' : 'Choose a starting case'}
            </Link>
          </BarText>
        )}
        {issues.map((message) => <Line key={message} severity="error" label="Check">{message}</Line>)}
        {stale ? null : hidden && walk === undefined ? (
          <>
            {typeof scenario.fields.description === 'string' && <BarQuiet>{scenario.fields.description}</BarQuiet>}
            <ProblemLines problems={problems.filter((problem) => problem.severity !== 'info' || problem.rule === 'scenario-incomplete')} />
            <Lines>
              <Line label="Entered from">
                <RecordLinks catalogue={catalogue} ids={from} />
              </Line>
            </Lines>
          </>
        ) : walk === undefined ? (
          <NotWalked
            waits={awaited.length > 0 ? <RecordLinks catalogue={catalogue} ids={awaited} /> : undefined}
            own={kept !== undefined && awaited.length === 0}
            problems={problems.filter((problem) => problem.severity !== 'info')}
            feature={typeof scenario.fields.feature === 'string' ? <RecordLink catalogue={catalogue} id={scenario.fields.feature} /> : undefined}
          />
        ) : course.steps.length === 0 ? (
          <BarText>No journey: the scenario has no step to walk.</BarText>
        ) : stand.kind === 'zero' ? (
          <>
            {shown !== undefined && startWords(catalogue, shown).length > 0 && <BarText>{said(startWords(catalogue, shown))}</BarText>}
            {typeof scenario.fields.description === 'string' && <BarQuiet>{scenario.fields.description}</BarQuiet>}
            <Results choices={choices} onTake={take} />
          </>
        ) : stage && stand.kind === 'stop' ? (
          <StageResults key={search} stage={stage} choices={choices} onTake={take} />
        ) : stand.kind === 'stop' ? (
          <>
            <BarText>{said(stepWords(course, catalogue, stand.stop.step))}</BarText>
            <LeftLines left={left} said={said} />
            <Breaks rules={brokenAt(stand)} catalogue={catalogue} />
            <Results choices={choices} onTake={take} />
          </>
        ) : (
          <>
            {path !== undefined && <BarText>{afterWords(course, catalogue, path)}</BarText>}
            {stand.end.ending === 'review' && <BarQuiet>No route specifies what happens next.</BarQuiet>}
            <EndingEvidence key={location.key} catalogue={catalogue} end={stand.end} said={said} />
            <LeftLines left={left} said={said} />
          </>
        )}
      </JourneyBar>
      {view.boxes.length === 0 ? (
        <CanvasFrame label="Diagram of the scenario">
          <CanvasEmpty>
            <EmptyState bare title="Nothing to draw yet." />
          </CanvasEmpty>
        </CanvasFrame>
      ) : (
        <Diagram
          view={view}
          keepFit
          depth={foldedStages ? 'containers' : 'components'}
          picked={onDiagram ? graphPick : lit}
          instance={instance}
          initialViewport={saved?.selection ? initialViewport : undefined}
          initialBefore={saved?.selection ? before : undefined}
          initialKeyboardBox={initialKeyboardBox}
          onPosition={graphPick ? rememberPosition : undefined}
          light={rowLight ?? stageLight}
          rows={foldedStages ? undefined : rows}
          onPick={onPick}
          onRow={onRow}
          room={graphPick === undefined && panel === undefined ? undefined : sheet ? 'foot' : 'right'}
        >
          {graphPick !== undefined ? (
            <GraphInspector id={graphPick} instance={instance} initial={saved?.selection?.item} view={view}
              catalogue={catalogue} sheet={sheet} proposal={!!change} onPick={onPick} onInspect={onInspect} />
          ) : panel !== undefined && (
            <SidePanel
              panel={panel}
              proposal={!!change}
              catalogue={catalogue}
              opens={opener}
              onOpen={onOpen}
              onStep={stepTo}
              onAt={(at) => at === (place.at ?? last) ? undefined : () => go(toAt(at))}
              onEntry={(data) => setPick({ kind: 'data', id: data, back: true })}
              onBack={() => setPick({ kind: 'facts' })}
              onClose={() => setPick(undefined)}
              sheet={sheet}
            />
          )}
        </Diagram>
      )}
    </FieldPage>
  );
}

/** The rules a move breaks, each a line whose label "Breaks" is in the kind of an error: its mark and its red. */
function Breaks({ rules, catalogue }: { rules: readonly string[]; catalogue: Catalogue }) {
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

/** Each scenario entered that the result before a place left: which ending it left at, and what that ending requires and keeps unchanged, side by side. */
function LeftLines({ left, said }: { left: ReturnType<typeof leftAt>; said: (words: Words) => ReactNode }) {
  return left.map((each, index) => (
    <Fragment key={index}>
      <BarQuiet>{each.words}</BarQuiet>
      <EndLists require={each.require} unchanged={each.unchanged} said={said} />
    </Fragment>
  ));
}
