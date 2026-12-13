import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, ChevronRight, Copy, Layers, List } from 'lucide-react';
import { Link, useHref, useLocation } from 'react-router-dom';
import type { Journey, ModelRecord, Path, Problem } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import type { Course } from '../model/course.ts';
import { alternatives, byEnding, savedExamples } from '../model/examples.ts';
import type { Branch, Example } from '../model/examples.ts';
import { issuesOf, outlineOf, scenarioSearch, stagesOf } from '../model/overview.ts';
import type { StageRow } from '../model/overview.ts';
import { endingWords, searchOf, startWords, textOf } from '../model/reading.ts';
import type { Place } from '../model/reading.ts';
import { pathLight, scenarioView } from '../model/view.ts';
import { Diagram } from './diagram.tsx';
import { JourneyBar, ProblemLines } from './parts/bar.tsx';
import { Button, ButtonLink, Pill } from './parts/buttons.tsx';
import { SideBack } from './parts/frame.tsx';
import { FieldPage, Panel } from './parts/panels.tsx';
import { PanelFrame, PanelSection } from './parts/sidepanel.tsx';
import { IconTile } from './parts/tiles.tsx';

/** Use the router's address for both the local server and the hash-routed live site.
 * A view switch goes into browser history, without adding a choice to Undo. */
export function ViewSwitch({ overview, place, stale }: { overview: boolean; place: Place; stale: boolean }) {
  const { pathname, state, search } = useLocation();
  const to = { pathname, search: scenarioSearch(place, true) };
  const href = useHref(to);
  const [copy, setCopy] = useState<'copied' | 'manual'>();
  useEffect(() => {
    setCopy(undefined);
  }, [href]);
  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = window.setTimeout(() => setCopy(undefined), 2200);
    return () => window.clearTimeout(timer);
  }, [copy]);
  const address = new URL(href, window.location.href).href;
  const share = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  };
  return (
    <Pill className="overview-switch">
      <nav className="tabs-pill" aria-label="Scenario view">
        <Link to={{ pathname, search: searchOf(place) }} state={state} aria-current={!overview ? 'page' : undefined}>Full</Link>
        <Link to={overview ? { pathname, search } : to} state={state} aria-current={overview ? 'page' : undefined}>Overview</Link>
      </nav>
      <Button className="overview-copy-button" aria-label="Copy Overview link" title="Copy Overview link" disabled={stale} onClick={share}>
        {copy === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {overview && <span>Copy Overview link</span>}
      </Button>
      {copy === 'copied' && <span className="overview-copy" role="status">Overview link copied</span>}
      {copy === 'manual' && (
        <label className="overview-copy">Copy this Overview link
          <input autoFocus readOnly value={address} onFocus={(event) => event.target.select()} onBlur={() => setCopy(undefined)}
            onKeyDown={(event) => { if (event.key === 'Escape') setCopy(undefined); }} />
        </label>
      )}
    </Pill>
  );
}

type Choose = (place: Place) => void;

function Issues({ issues }: { issues: string[] }) {
  return issues.map((issue) => <span className="overview-issue" key={issue}>{issue}</span>);
}

/** Keep long lists small until requested. Every example still has its own action. */
function Options({ examples, go, show }: { examples: Example[]; go: Choose; show?: 'case' | 'ending' }) {
  const [count, setCount] = useState(4);
  return (
    <>
      {examples.slice(0, count).map((example) => (
        <button type="button" className="overview-option" key={searchOf(example.place)} onClick={() => go(example.place)}>
          {show === 'case' && <span className="overview-caption">Case {(example.place.start ?? 0) + 1} · {example.assumptions}</span>}
          {example.label && <strong>{example.label}</strong>}
          {show === 'ending' && <span>{example.title}</span>}
          <Issues issues={example.issues} />
        </button>
      ))}
      {examples.length > count && <Button size="small" look="edged" onClick={() => setCount(count + 12)}>Show more ({examples.length - count})</Button>}
    </>
  );
}

function Picker({ course, catalogue, examples, go, cases }: { course: Course; catalogue: Catalogue; examples: Example[]; go: Choose; cases: boolean }) {
  const single = course.starts.length === 1;
  return (
    <div className="overview-picker">
      {single && examples.length > 0 && <p>{examples[0].assumptions}</p>}
      <details open={cases || examples.length === 0}>
        <summary>Start from a case</summary>
        {course.starts.map((start, index) => (
          <button type="button" className="overview-option" key={index} onClick={() => go({ start: index, taken: [] })}>
            <strong>Case {index + 1} · {start.trigger?.name ?? catalogue.nameOf(course.id)}</strong>
            <span>{textOf(startWords(catalogue, start))}</span>
          </button>
        ))}
      </details>
      {!examples.length && <p>No saved examples. Open Full to see where the walk stops.</p>}
      {byEnding(course, examples).map(({ key, examples: group }) => (
        <section key={key} className="overview-group">
          <h3>{group[0].title}</h3>
          <Options examples={group} go={go} show={single ? undefined : 'case'} />
        </section>
      ))}
    </div>
  );
}

function Continuations({ branch, go }: { branch: Branch; go: Choose }) {
  const { label, direct, options } = branch;
  const more = options.filter((option) => option !== direct);
  return (
    <div className="overview-group">
      {direct ? (
        <button type="button" className="overview-option" onClick={() => go(direct.place)}>
          <strong>{label}</strong>
          {direct.label && <span className="overview-caption">{more.length ? 'Keeps' : 'Then'} · {direct.label}</span>}
          <span>{direct.title}</span>
          <Issues issues={direct.issues} />
        </button>
      ) : <h4>{label}</h4>}
      {direct && more.length > 0 ? (
        <details>
          <summary>Other continuations ({more.length})</summary>
          <Options examples={more} go={go} show="ending" />
        </details>
      ) : !direct && <Options examples={more} go={go} show="ending" />}
    </div>
  );
}

function StageDetails({ course, examples, stages, stage, place, go }: {
  course: Course; examples: Example[]; stages: StageRow[]; stage: StageRow; place: Place; go: Choose;
}) {
  const { pathname, state } = useLocation();
  const branches = alternatives(course, examples, place.start!, stages, stage);
  const choices = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(4);
  return (
    <>
      <div className="overview-actions">
        <ButtonLink look="edged" state={state} to={{ pathname, search: searchOf(place) }}>
          Explore in Full <ArrowUpRight aria-hidden="true" />
        </ButtonLink>
        {branches.length > 0 && <Button onClick={() => {
          choices.current?.focus({ preventScroll: true });
          choices.current?.scrollIntoView({ block: 'start' });
        }}>Alternatives ({branches.length})</Button>}
      </div>
      <PanelSection title="Operations">
        {stage.occurrences.map((point) => (
          <div className="overview-operation" key={point.at} aria-current={point.at === place.at ? 'step' : undefined}>
            <Link to={{ pathname, search: searchOf({ ...place, at: point.at }) }} state={state}>
              {point.title} <ArrowUpRight aria-label="Open in Full" />
            </Link>
            {point.details.map((line, index) => <span key={index}>{line}</span>)}
          </div>
        ))}
      </PanelSection>
      <div ref={choices} tabIndex={-1}>
        <PanelSection title="Alternatives">
          {!branches.length && <p>No other saved example matches the earlier choices.</p>}
          {branches.slice(0, count).map((branch) => <Continuations key={searchOf(branch.options[0].place)} branch={branch} go={go} />)}
          {branches.length > count && <Button size="small" look="edged" onClick={() => setCount(count + 8)}>More alternatives ({branches.length - count})</Button>}
        </PanelSection>
      </div>
    </>
  );
}

type Props = {
  course: Course;
  catalogue: Catalogue;
  records: ModelRecord[];
  slot: HTMLElement | null;
  folded: boolean;
  under?: { says: string; back: { to: string; title: string } };
  journeys: Journey[];
  place: Place;
  path?: Path;
  stale?: { message: string; prefix?: Place };
  go: Choose;
  onUndo?: () => void;
  problems: Problem[];
};

export function Overview({ course, catalogue, records, slot, folded, under, journeys, place, path, stale, go, onUndo, problems }: Props) {
  const { pathname, state } = useLocation();
  const view = useMemo(() => scenarioView(records, course.id, 'containers'), [records, course.id]);
  const examples = useMemo(() => savedExamples(course, catalogue, journeys), [course, catalogue, journeys]);
  const stages = useMemo(() => path ? stagesOf(course, catalogue, path) : [], [path, course, catalogue]);
  const [opened, setOpened] = useState<number | 'examples'>();
  const [picked, setPicked] = useState<string>();
  const expanded = stages.find((stage) => stage.key === opened);
  const current = stages.find((stage) => stage.occurrences.some((point) => point.at === place.at)) ?? (place.at === undefined && !path?.end ? stages.at(-1) : undefined);
  const list = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (opened === undefined) return;
    panel.current?.querySelector<HTMLElement>('.side-panel')?.focus({ preventScroll: !folded });
  }, [opened, folded]);
  useEffect(() => {
    setOpened(undefined);
    setPicked(undefined);
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [path]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.target instanceof HTMLInputElement) return;
      if (event.key === 'Escape') {
        setOpened(undefined);
        setPicked(undefined);
      } else if (event.key === 'ArrowLeft' && onUndo) {
        event.preventDefault();
        onUndo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onUndo]);

  const name = catalogue.nameOf(course.id);
  const rows = path ? stages : outlineOf(course, catalogue);
  const outline = (
    <>
      <div className="sidebar-head">
        <h1 className="sidebar-title">{name}</h1>
        {under && <p className="sidebar-under">{under.says}</p>}
      </div>
      <nav className="journey-steps" aria-label="Journey outline" ref={list}>
        {rows.map((section, index) => {
          const stage = stages[index];
          return (
            <button type="button" className="journey-row overview-stage" key={section.key} disabled={!stage}
              aria-current={current && current === stage ? 'step' : undefined} aria-expanded={stage ? stage === expanded : undefined}
              onClick={() => { setPicked(undefined); setOpened(opened === section.key ? undefined : section.key); }}>
              <span className="journey-step-number">{index + 1}</span>
              <span className="journey-step-words">
                <span className="journey-step-flow">{section.title}</span>
                {stage?.summary.map((line) => <span className="overview-line" key={line}>{line}</span>)}
                {stage?.waiting && <span className="overview-wait">Waiting for a choice</span>}
              </span>
              {stage && <ChevronRight aria-hidden="true" />}
            </button>
          );
        })}
      </nav>
      {under && <SideBack {...under.back} />}
    </>
  );
  const picker = <Picker course={course} catalogue={catalogue} examples={examples} go={(next) => { setOpened(undefined); go(next); }} cases={!!stale && !stale.prefix} />;
  const focus = expanded ?? current;
  const work = (focus ? [focus] : stages).flatMap((stage) => stage.occurrences.map(({ step, result }) => ({
    host: course.steps[step].part, connections: (result?.operations ?? course.steps[step].acts).map((act) => act.connection),
  })));
  const trigger = path?.start?.trigger?.over;
  const light = pathLight(view, !expanded && place.at === 0 ? [{ host: course.steps[0].part, connections: trigger ? [trigger] : [] }] : work);
  const waiting = !path?.end && stages.at(-1)?.waiting;
  const issues = path ? issuesOf(course, catalogue, path) : [];
  return (
    <>
      {slot && createPortal(outline, slot)}
      {folded && <div className="overview-inline">{outline}</div>}
      {!path ? (
        <div className="overview-start">
          {stale && (
            <Panel padded>
              <h2>This Overview link could not be restored</h2>
              <p>{stale.message}</p>
              {stale.prefix && <ButtonLink look="edged" state={state} to={{ pathname, search: searchOf(stale.prefix) }}>Open the valid part in Full</ButtonLink>}
            </Panel>
          )}
          <h2>Saved examples</h2>
          {journeys.length === 0 && <ProblemLines problems={problems} />}
          {picker}
        </div>
      ) : (
        <FieldPage>
          <JourneyBar place={searchOf(place)} ends={!!path.end} title={path.end ? endingWords(course, path.end.ending) : waiting ? 'Waiting for a choice' : 'No outcome available'}>
            <div className="overview-actions">
              <span>Case {place.start! + 1} · {path.start?.trigger?.name ?? name}</span>
              <Button size="small" look="edged" on={opened === 'examples'} onClick={() => setOpened(opened === 'examples' ? undefined : 'examples')}>Saved examples</Button>
              {!path.end && <ButtonLink size="small" look="edged" state={state} to={{ pathname, search: searchOf(place) }}>Explore in Full</ButtonLink>}
            </div>
            <Issues issues={issues} />
          </JourneyBar>
          <Diagram view={view} depth="containers" light={light} picked={picked} onPick={(id) => { setPicked(id); setOpened(undefined); }}>
            <div ref={panel}>
              {opened === 'examples' ? (
                <PanelFrame tile={<IconTile icon={List} />} name="Saved examples" onClose={() => setOpened(undefined)}>{picker}</PanelFrame>
              ) : expanded && (
                <PanelFrame key={expanded.key} tile={<IconTile icon={Layers} />} name={expanded.title} onClose={() => setOpened(undefined)}>
                  <StageDetails course={course} examples={examples} stages={stages} stage={expanded} place={place} go={go} />
                </PanelFrame>
              )}
            </div>
          </Diagram>
        </FieldPage>
      )}
    </>
  );
}
