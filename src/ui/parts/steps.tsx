// Steps: the steps of a scenario in the sidebar's place under its name, with the row where the
// path ends; a step as a side panel lists it; the red dot where a move breaks a rule; and the red
// dot on a row of a list where a journey breaks one.
import { Fragment, useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { SideBack } from './frame.tsx';
import { NameLink, Said } from './links.tsx';
import type { Word } from './links.tsx';

/** Where the reader stands: at step 0, at the k-th step the path entered, or at its end. */
export type Stand = { kind: 'zero' } | { kind: 'stop'; k: number } | { kind: 'end' };

/** Where a path is at a step: the reader stands there, the path entered it, passed it, or has not come to it. */
export type StepState = 'current' | 'reached' | 'skipped' | 'off';

/**
 * A step as the sidebar lists it: its place on the path, `k`, where the path entered it; the result
 * taken, or why it was skipped; whether its move breaks a rule. A step inside a scenario entered
 * is set in, `depth`, once for each scenario it is inside. A step that enters a scenario, `enters`,
 * is named by it and leads to its page, `to`; its result is the ending of it the path left at.
 */
export type ListedStep = { step: number; stage?: string; name: string; state: StepState; k?: number; result?: string; why?: string; breaks: boolean; depth?: number; enters?: true; to?: string };

/** How far a step is set in: by the indent of a level of a list, once for each scenario entered that it is inside. */
const setIn = (depth: number | undefined): CSSProperties | undefined =>
  depth === undefined || depth === 0 ? undefined : { marginLeft: `calc(${depth} * var(--indent-level))`, width: `calc(100% - ${depth} * var(--indent-level))` };

/** The chosen outcome or the reason for skipping a step sits under its name. */
function StepUnder({ row }: { row: ListedStep }) {
  return (
    <>
      {row.result !== undefined && <span className="journey-step-result">{row.result}</span>}
      {row.why !== undefined && <span className="journey-step-why">{row.why}</span>}
    </>
  );
}

/** The red dot where a move breaks a rule. */
export function BreakDot() {
  return <span className="journey-dot" role="img" aria-label="Breaks a rule" />;
}

/** The red dot on a row of a list, as that of a scenario, where a journey of it breaks a rule. */
export function RowDot() {
  return <span className="journey-dot" role="img" aria-label="A journey breaks a rule" />;
}

/**
 * The steps in the sidebar's place, under the scenario's name: step 0, the trigger; each step with
 * its flow, and under a step taken the result taken, where its flow had more than one; under one
 * the path passed, why. A step the path has not reached is quiet and takes no click. Once the path
 * has ended, Ends. Where a move breaks a rule, a red dot. The current row is lit, and kept in sight.
 * Under a change a quiet line describes its effect on the scenario. The drawer repeats the
 * proposal name, and the way back to the change stands at the foot.
 * A step that enters a scenario is no place to stand: its row names that scenario as a link to its
 * page, and the steps of that scenario stand under it, set in.
 */
export function StepsList({
  name,
  trigger,
  stand,
  steps,
  ending,
  under,
  onZero,
  onStep,
  onEnd,
}: {
  name: string;
  trigger: string;
  stand: Stand;
  steps: readonly ListedStep[];
  ending: { words: string; breaks: boolean } | undefined;
  /** Where the scenario is read on another model than today's, as under a change: what says so, and the way back. */
  under?: { says: string; back: { to: string; title: string } } | undefined;
  onZero: () => void;
  onStep: (k: number) => void;
  onEnd: () => void;
}) {
  const list = useRef<HTMLElement>(null);
  const current = stand.kind === 'zero' ? 'zero' : stand.kind === 'end' ? 'end' : String(stand.k);
  useEffect(() => {
    const reveal = () => list.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
    reveal();
    // A direct link can open before the font loads and long steps finish wrapping.
    if (document.fonts.status === 'loading') {
      document.fonts.addEventListener('loadingdone', reveal, { once: true });
      return () => document.fonts.removeEventListener('loadingdone', reveal);
    }
  }, [current]);
  return (
    <>
      <div className="sidebar-head">
        <h1 className="sidebar-title">{name}</h1>
        {under !== undefined && <p className="sidebar-under">{under.says}</p>}
      </div>
      <nav aria-label="Steps" className="journey-steps" ref={list}>
        <button type="button" className="journey-row journey-step" data-position="0" aria-current={stand.kind === 'zero' ? 'step' : undefined} onClick={onZero}>
          <span className="journey-step-number">0</span>
          <span className="journey-step-words">
            <span className="journey-step-flow">{trigger}</span>
          </span>
        </button>
        {steps.map((row) => {
          const look = `journey-row journey-step${row.state === 'off' ? ' journey-step-off' : row.state === 'skipped' ? ' journey-step-skipped' : ''}`;
          const item = row.enters === true ? (
            <div className={look} style={setIn(row.depth)}>
              <span className="journey-step-number">{row.step + 1}</span>
              <span className="journey-step-words">
                <span className="journey-step-flow">
                  <NameLink to={row.to}>{row.name}</NameLink>
                </span>
                <StepUnder row={row} />
              </span>
            </div>
          ) : (
            <button
              type="button"
              className={look}
              data-position={row.k}
              style={setIn(row.depth)}
              aria-current={row.state === 'current' ? 'step' : undefined}
              disabled={row.k === undefined}
              onClick={() => row.k !== undefined && onStep(row.k)}
            >
              <span className="journey-step-number">{row.step + 1}</span>
              <span className="journey-step-words">
                <span className="journey-step-flow">{row.name}</span>
                <StepUnder row={row} />
              </span>
              {row.breaks && <BreakDot />}
            </button>
          );
          return (
            <Fragment key={row.step}>
              {row.stage !== undefined && <h2 className="journey-stage">{row.stage}</h2>}
              {item}
            </Fragment>
          );
        })}
        {ending !== undefined && (
          <button type="button" className="journey-row journey-end journey-ends" data-position="end" aria-current={stand.kind === 'end' ? 'step' : undefined} onClick={onEnd}>
            <span className="journey-end-label">Ends</span>
            <span className="journey-end-text">
              {ending.words}
              {ending.breaks && <BreakDot />}
            </span>
          </button>
        )}
      </nav>
      {under !== undefined && <SideBack to={under.back.to} title={under.back.title} />}
    </>
  );
}

/** A step of the scenario in a panel: its number, its flow's name, what it does there, and where the path is at it. Step 0 is the trigger. */
export type PanelStepRow = { step: number; name: string; does: readonly Word[]; state: StepState };

/** A step in a panel: its number, its flow's name, and what it does there; the current one marked, one off the path quiet. */
export function PanelStep({ row, go }: { row: PanelStepRow; go: (() => void) | undefined }) {
  const quiet = row.state === 'off' ? ' journey-step-off' : row.state === 'skipped' ? ' journey-step-skipped' : '';
  return (
    <button type="button" className={`panel-step${quiet}`} aria-current={row.state === 'current' ? 'step' : undefined} disabled={go === undefined} onClick={go}>
      <span className="journey-step-number">{row.step}</span>
      <span className="panel-step-words">
        <span className="panel-step-name">{row.name}</span>
        <span className="panel-step-sub">
          <Said words={row.does} />
        </span>
      </span>
    </button>
  );
}
