// Tiles and marks: the small tinted square that leads a row, in the colour of a kind of thing, the
// tone of a state, or neutral; and the word beside a name that marks it, quiet or in the tone of a
// state, alone or side by side with others.
import { Children, Fragment } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { join } from './classes.ts';

/** The tone of a state, beside the colour of a kind: danger, warning, caution, success or info. */
export type Tone = 'danger' | 'warning' | 'caution' | 'success' | 'info';

/** The small tinted square that leads a row, in the colour of a kind of thing or the tone of a state, or neutral; a little smaller at the size sm, as a row and a record's title have it. */
export function IconTile({ icon: Icon, kind, tone, size }: { icon: LucideIcon; kind?: string; tone?: Tone; size?: 'sm' }) {
  return (
    <span className={join('tile', size && `tile-${size}`, kind && `kind-${kind}`, tone && `tone-${tone}`)} aria-hidden="true">
      <Icon />
    </span>
  );
}

/**
 * A mark: a word beside a name, such as a type, a state, a tag or "External", as large as the words
 * around it. It is quiet; in the tone of a state, it has the colour of the tone where the colour
 * means something, all but info.
 */
export function Mark({ tone, children }: { tone?: Tone | undefined; children: ReactNode }) {
  return <span className={join('mark', tone && `tone-${tone}`)}>{children}</span>;
}

/** Marks side by side, as one run of words with a quiet dot between each two: "System · External". One that is not given, as false, is left out. */
export function Marks({ children }: { children: ReactNode }) {
  return (
    <span className="marks">
      {Children.toArray(children).map((mark, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <>
              {' '}
              <span className="marks-dot" aria-hidden="true">·</span>{' '}
            </>
          )}
          {mark}
        </Fragment>
      ))}
    </span>
  );
}
