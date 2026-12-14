// Problems: the word of how bad a problem is, after a mark of its own shape; one problem as a few
// lines of text, with no box; and the one list of them, under a head or in none. The bar of a
// scenario says a problem as a line of its own, in bar.tsx, with the same word and mark.
import type { ReactNode } from 'react';
import { CircleX, Info, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Ticks } from './links.tsx';
import { Panel, Section } from './panels.tsx';

/** How bad a problem is: an error, a warning, or a note, which the model calls info. */
export type Severity = 'error' | 'warning' | 'info';

/** The word of each kind of problem, as every page says it. */
export const SEVERITY_WORDS: Readonly<Record<Severity, string>> = { error: 'Error', warning: 'Warning', info: 'Note' };

/** The mark of each kind of problem: a shape of its own, so that the kind is told by more than its colour. */
const SEVERITY_SHAPES: Readonly<Record<Severity, LucideIcon>> = { error: CircleX, warning: TriangleAlert, info: Info };

/**
 * The kind of a problem: a small mark of its own shape, then its word, both in the colour of the
 * kind: an error red, a warning amber, a note in the quiet ink. A screen reader hears the word,
 * not the mark. `children` say other words in that kind, as "Breaks" says, in the kind of an
 * error, that a journey breaks a rule.
 */
export function SeverityWord({ severity, children }: { severity: Severity; children?: string }) {
  const Shape = SEVERITY_SHAPES[severity];
  return (
    <span className={`severity severity-${severity}`}>
      <Shape aria-hidden="true" />
      {children ?? SEVERITY_WORDS[severity]}
    </span>
  );
}

/** The full location and links on Problems. On a record's own page the row stays compact. */
type Detail = { column: number; field?: string; record?: ReactNode; related?: ReactNode; shownIn?: ReactNode };
type ProblemProps = { severity: Severity; rule: string; message: string; fix: string; file: string; line: number; detail?: Detail };

export function ProblemText({ severity, rule, message, fix, file, line, detail }: ProblemProps) {
  const word = <SeverityWord severity={severity} />;
  return (
    <div className={detail ? 'problem problem-detailed' : 'problem'}>
      {detail ? (
        <div className="problem-heading">
          {word}
          {detail.record && <> · {detail.record}</>}
        </div>
      ) : word}
      <div>
        <p className="problem-message">
          <Ticks text={message} />
        </p>
        {fix !== '' && (
          <p className="problem-fix">
            {detail && <><strong>Mend</strong> · </>}
            <Ticks text={fix} />
          </p>
        )}
        <p className="problem-place mono">
          {file}:{line}{detail && `:${detail.column}`}{detail?.field && ` · ${detail.field}`} · {rule}
        </p>
        {detail?.related && <p className="problem-place">Related · {detail.related}</p>}
        {detail?.shownIn && <p className="problem-place">Shown in · {detail.shownIn}</p>}
      </div>
    </div>
  );
}

/**
 * Problems one under another, with a little room between two and no line: under the head `title`
 * where it is given, as the problems of a file are on its page; in no section of their own where
 * it is not, as the check says them of a change. Their words stand where those of a panel stand.
 */
export function ProblemList({ title, children }: { title?: string; children: ReactNode }) {
  const list = (
    <Panel padded plain>
      <div className="problems">{children}</div>
    </Panel>
  );
  return title === undefined ? list : <Section title={title}>{list}</Section>;
}
