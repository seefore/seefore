// The bar over the diagram of a scenario: over its title, where it is not the model as it is, the
// model the journey is walked on; where the reader stands as its title, and among the steps where
// they are out of sight; a plain sentence and a quiet one, the lines of the rules
// broken and of the problems told there, the results to take, the lists of what an ending
// requires and keeps unchanged, and what it says of a scenario that was not walked.
import { Fragment, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Check, CircleCheck, CircleX, Flag, TriangleAlert } from 'lucide-react';
import { useFocusKept } from './focus.ts';
import type { Word } from './links.tsx';
import { Ticks } from './links.tsx';
import { SEVERITY_WORDS, SeverityWord } from './problems.tsx';
import type { Severity } from './problems.tsx';

const statuses = {
  passed: { text: 'Checks passed', Icon: CircleCheck, tone: 'success' },
  rule: { text: 'Rule broken', Icon: CircleX, tone: 'danger' },
  rules: { text: 'Rules broken', Icon: CircleX, tone: 'danger' },
  unmet: { text: 'Requirement unmet', Icon: CircleX, tone: 'danger' },
  review: { text: 'Needs review', Icon: TriangleAlert, tone: 'warning' },
  debt: { text: 'Rule in debt', Icon: TriangleAlert, tone: 'warning' },
  plain: { text: 'Journey ended', Icon: Flag, tone: 'quiet' },
};

/** Keep the full authored ending in the heading, with the first sentence in the lead. */
function EndingHeader({ title, status }: { title: string; status: keyof typeof statuses }) {
  const { text, Icon, tone } = statuses[status];
  const lead = title.match(/^.+?[.!?](?=\s+\p{Lu})/u)?.[0] ?? title;
  const rest = title.slice(lead.length).trim();
  return (
    <header className="outcome-header">
      <div className="outcome-status" data-tone={tone}><Icon size={16} aria-hidden="true" />{text}</div>
      <h2 className="journey-bar-title">
        <span className="outcome-prefix">Ends</span>
        <span>{lead}</span>
        {rest && <span className="outcome-rest">{rest}</span>}
      </h2>
    </header>
  );
}

/** The title of the step or ending, with its step number when the steps are out of sight. */
export function JourneyBar({ title, ends, stage, step, place, children }: {
  title: string;
  ends?: keyof typeof statuses | undefined;
  stage?: boolean;
  step?: { at: number; of: number } | undefined;
  place?: string;
  children?: ReactNode;
}) {
  // A result that is taken is gone at the next step, and Undo and Restart switch off where they
  // have nothing to do: where the focus falls to the page so, the bar takes it.
  const bar = useRef<HTMLElement>(null);
  useFocusKept(bar, place);
  useLayoutEffect(() => {
    // Consecutive steps can share a result id. Keep a reused keyboard target in view
    // even if longer descriptions have moved it below the scroll area.
    const active = document.activeElement;
    if (active?.matches('.result:focus-visible') && bar.current?.contains(active)) active.scrollIntoView({ block: 'nearest' });
    else if (bar.current) bar.current.scrollTop = 0;
  }, [place]);
  return (
    <section ref={bar} tabIndex={-1} aria-label="Where the journey stands" className="journey-bar" data-stage={stage}>
      {ends ? <EndingHeader title={title} status={ends} /> : (
        <h2 className="journey-bar-title">
          {step !== undefined && <span className="journey-bar-count">{`Step ${step.at} of ${step.of}`}</span>}
          <span>{title}</span>
        </h2>
      )}
      {children}
    </section>
  );
}

/** The plain sentence of the bar. */
export function BarText({ children }: { children: ReactNode }) {
  return <p className="bar-text">{children}</p>;
}

/** A quiet sentence of the bar, under the plain one. */
export function BarQuiet({ children }: { children: ReactNode }) {
  return <p className="bar-quiet">{children}</p>;
}

/** The labelled lines of the bar, one under another. */
export function Lines({ children }: { children: ReactNode }) {
  return <div className="journey-lines">{children}</div>;
}

/**
 * A labelled line of the bar: its label, quiet, and what follows in the ink of a text. Where
 * `severity` is given, the label is of that kind of problem, after its mark and in its colour, as
 * SeverityWord says it: a problem told there, or a rule a journey breaks, in the kind of an error.
 */
export function Line({ label, severity, children }: { label: string; severity?: Severity; children: ReactNode }) {
  return (
    <p className="journey-line">
      <span className="journey-label">{severity === undefined ? label : <SeverityWord severity={severity}>{label}</SeverityWord>}</span>
      <span className="journey-value">{children}</span>
    </p>
  );
}

/** What the check tells at a place of a scenario: how bad it is, and what is wrong. */
export type Told = { severity: Severity; message: string };

/** The problems the check tells at a place of the scenario, each a line: the word of its kind after its mark, and what is wrong. */
export function ProblemLines({ problems }: { problems: readonly Told[] }) {
  if (problems.length === 0) return null;
  return (
    <Lines>
      {problems.map((problem, index) => (
        <Line key={index} label={SEVERITY_WORDS[problem.severity]} severity={problem.severity}>
          <Ticks text={problem.message} />
        </Line>
      ))}
    </Lines>
  );
}

/** A result to take: its caption, where it leads or why it cannot be taken here, and whether the path took it. */
export type Choice = { id: string; caption: string; offered: boolean; lead: string; why: string; taken: boolean };

/**
 * The buttons of the bar, two in a row, of equal weight, or one under another where the bar is too
 * narrow for two: each its caption, and under it where it leads, or why it cannot be taken. Each
 * has the edged look of a button, in a shape of its own; the one the path took is on, with a tick,
 * and one that cannot be taken has a dashed edge.
 */
export function Results({ choices, onTake }: { choices: readonly Choice[]; onTake: (choice: Choice) => void }) {
  if (choices.length === 0) return null;
  return (
    <div className="results" role="group" aria-label="Results">
      {choices.map((choice) => (
        <button key={choice.id} type="button" className="result button-edged" disabled={!choice.offered} aria-pressed={choice.taken} onClick={() => onTake(choice)}>
          <span className="result-caption">
            <span>{choice.caption}</span>
            {choice.taken && <Check aria-hidden="true" />}
          </span>
          {choice.offered ? choice.lead !== '' && <span className="result-lead">{choice.lead}</span> : <span className="result-why">{choice.why}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * A row of a list of an ending: a Data, the tag asked, and whether it holds. `way`: of a `require`
 * that is a list, any of which may hold, the map the row stands in. `spare`: it does not hold, and
 * breaks nothing, since another map holds whole.
 */
export type EndRow = { name: Word; value: string; holds: boolean; way?: number; spare?: true };

/** One list of an ending: its caption, and each Data with the tag asked and whether it holds; between the maps of a list, "or". */
export function EndList({ caption, rows, said }: { caption: string; rows: readonly EndRow[]; said: (words: Word[]) => ReactNode }) {
  return (
    <div className="end-list" role="group" aria-label={caption}>
      <h3 className="bar-caption">{caption}</h3>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 && row.way !== rows[index - 1]?.way && <div className="end-or">or</div>}
          <div className="end-row">
            <span className="end-name">{said([row.name])}</span>
            <span className="end-value">{row.value}</span>
            <span className={`end-verdict${row.holds || row.spare ? '' : ' is-broken'}`}>{row.holds ? 'holds' : 'does not hold'}</span>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/** Show requirements and unchanged values side by side when they fit. Omit empty lists. */
export function EndLists({ require, unchanged, said }: { require: readonly EndRow[]; unchanged: readonly EndRow[]; said: (words: Word[]) => ReactNode }) {
  if (require.length + unchanged.length === 0) return null;
  return (
    <div className="end-lists">
      {require.length > 0 && <EndList caption={require.some((row) => row.way !== undefined) ? 'Requires any of' : 'Requires'} rows={require} said={said} />}
      {unchanged.length > 0 && <EndList caption="Unchanged" rows={unchanged} said={said} />}
    </div>
  );
}

/**
 * A scenario that was not walked: why, the problems given, and the feature it belongs to.
 * `waits`: the records with an error that it needs, as the page names them. `own`: the error is
 * its own. With neither, it is too large to walk.
 */
export function NotWalked({ waits, own = false, problems, feature }: { waits?: ReactNode; own?: boolean; problems: readonly Told[]; feature?: ReactNode }) {
  return (
    <>
      {waits !== undefined ? (
        <BarText>
          Not walked: it needs {waits}, where the check found an error. <code className="code">seefore check</code> says what to mend.
        </BarText>
      ) : own ? (
        <BarText>Not walked: it has an error of its own.</BarText>
      ) : (
        <BarText>Not walked: it is too large to walk.</BarText>
      )}
      <ProblemLines problems={problems} />
      {feature !== undefined && (
        <Lines>
          <Line label="Feature">{feature}</Line>
        </Lines>
      )}
    </>
  );
}
