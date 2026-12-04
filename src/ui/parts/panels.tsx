// Panels and sections: the panel, a text to read, a section and the stack of them a page is made
// of, the panel that says what is not there yet, the field a diagram is drawn on, the page that
// says something over its field, and the line a page says in its place while it reads or when it
// cannot.
import type { ComponentProps, ReactNode } from 'react';
import { join } from './classes.ts';

/**
 * The panel: a fill with a hairline round it. Padded, it gives what it holds room on every side.
 * Plain, it has no fill, no edge and no room above or below: what it holds stands where it would
 * stand in a panel, in line with what the panels around it hold.
 */
export function Panel({ padded, plain, className, ...props }: ComponentProps<'div'> & { padded?: boolean; plain?: boolean }) {
  return <div className={join('panel', padded && 'panel-padded', plain && 'panel-plain', className)} {...props} />;
}

/**
 * A text to read, in lines not too long: words alone are its paragraphs, split at their blank
 * lines; anything else, as a sentence that holds links, is one paragraph.
 */
export function Text({ children }: { children: ReactNode }) {
  const paragraphs =
    typeof children === 'string'
      ? children
          .split(/\n\s*\n/)
          .map((paragraph) => paragraph.trim())
          .filter(Boolean)
      : [children];
  return (
    <>
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="panel-text">
          {paragraph}
        </p>
      ))}
    </>
  );
}

/** A text to read in the place of a panel: plain, with no box, in line with what the panels around it hold. */
export function TextPanel({ children }: { children: ReactNode }) {
  return (
    <Panel padded plain>
      <Text>{children}</Text>
    </Panel>
  );
}

/**
 * A section: its quiet head, small, as on a record's page, then what it holds. Large, its head is
 * at the size of the body, as the head of a group of a list, such as a kind of rule on Rules. What
 * `aside` gives stands at the end of the head's line, as the button that opens all the records of a
 * change.
 */
export function Section({ title, large, aside, children }: { title: string; large?: boolean; aside?: ReactNode; children: ReactNode }) {
  const head = <h2 className={join('section-label', large && 'section-label-large')}>{title}</h2>;
  return (
    <section aria-label={title}>
      {aside === undefined ? (
        head
      ) : (
        <div className="section-head">
          {head}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** The body of a page: sections stacked with one gap. */
export function SectionStack({ children }: { children: ReactNode }) {
  return <div className="section-stack">{children}</div>;
}

/** A panel that says what is not there yet, in one title and one line. Bare, it has no panel. */
export function EmptyState({ title, bare, children }: { title: ReactNode; bare?: boolean; children?: ReactNode }) {
  const state = (
    <div className="empty-state">
      <h2>{title}</h2>
      {children !== undefined && <p>{children}</p>}
    </div>
  );
  return bare ? state : <div className="panel">{state}</div>;
}

/** The plain, rounded field a diagram is drawn on. */
export function CanvasFrame({ label, children, onClickCapture }: { label: string; children: ReactNode; onClickCapture?: ComponentProps<'section'>['onClickCapture'] }) {
  return (
    <section className="canvas-frame" aria-label={label} onClickCapture={onClickCapture}>
      {children}
    </section>
  );
}

/** A page that says something over its field, as the page of a scenario its bar: what it says is as tall as it is, and the field takes the rest of the window. */
export function FieldPage({ children }: { children: ReactNode }) {
  return <div className="field-page">{children}</div>;
}

/** The one line a page says in its place: while the model is read, or, failed, why it cannot be. */
export function PageLine({ failed, children }: { failed?: boolean; children: ReactNode }) {
  return <p className={join('page-line', failed && 'failed')}>{children}</p>;
}
