// Boxes: what a diagram draws for the things of a model, from plain values: the box of a thing,
// with its icon, its name and the small stack that says it holds others, in the colour of its
// kind; the rows of a store's box on the page of a scenario, each with its mark; the frame of an
// opened system or app; and the band of a zone behind its boxes. Each fills what holds it: the
// diagram gives it its size. A box picked or not lit is marked on the node React Flow wraps it in,
// so diagram.css holds those marks.
import type { ReactNode } from 'react';
import { Layers } from 'lucide-react';
import { iconOf } from './kinds.tsx';
import { IconTile } from './tiles.tsx';

/**
 * A row in a store's box on the page of a scenario: an item, by its key (its shelf and its Data),
 * the Data's name, and what the path did to it so far, as its look and in words, `did`, for a
 * reader of the screen; lit where the current step acts on it, changed where the last result
 * changed it, picked where its panel is open.
 */
export type Row = { key: string; name: string; look: 'untouched' | 'stored' | 'read' | 'taken-out'; did: string; lit?: true; changed?: true; picked?: true };

/**
 * The rows of a store's box, one for each item, in order: a button each with the Data's name, and
 * at its right the quiet word "read" for an item only read. boxes.css gives each its look: hollow
 * and dashed not touched yet, solid stored or read, struck taken out; and lit, changed and picked.
 * A click on a row is the diagram's, which knows the row by its `data-item`.
 */
function Rows({ rows }: { rows: readonly Row[] }) {
  return (
    <div className="diagram-rows">
      {rows.map((row) => (
        <button
          key={row.key}
          type="button"
          className={['diagram-row', `look-${row.look}`, row.lit ? 'is-lit' : '', row.changed ? 'is-changed' : '', row.picked ? 'is-picked' : ''].filter((each) => each !== '').join(' ')}
          title={row.name}
          aria-label={`${row.name}, ${row.did}`}
          aria-pressed={row.picked === true}
          data-item={row.key}
          data-look={row.look}
        >
          <span className="diagram-row-name">{row.name}</span>
          {row.look === 'read' && <span className="diagram-row-note">read</span>}
        </button>
      ))}
    </div>
  );
}

type Badge = { id: string; name: string };
function GroupBadge({ badge }: { badge: Badge }) {
  return <button type="button" className="diagram-group" data-group={badge.id} title={badge.name} aria-label={`Group: ${badge.name}`}>{badge.name}</button>;
}

/**
 * The box of a thing: its icon and its name; its kind is in its label, in `words`, for a reader of
 * the screen. A closed box that a deeper view opens has a small stack at its lower right, which
 * says what it holds in `inside`. On the page of a scenario a store's box holds a row for each
 * item. `ends` are what the diagram hangs the box's lines on, and `drawn` is how many times the
 * diagram drew it, for a test.
 */
export function ThingBox({
  id,
  kind,
  name,
  words,
  inside,
  badge,
  rows,
  drawn,
  ends,
}: {
  id: string;
  kind: string;
  name: string;
  words: string;
  inside?: string | undefined;
  badge?: Badge | undefined;
  rows?: readonly Row[] | undefined;
  drawn?: number;
  ends?: ReactNode;
}) {
  const many = rows !== undefined && rows.length > 0;
  return (
    <div className={`architecture-node architecture-node-${kind}${many ? ' has-rows' : ''}`} data-id={id} data-drawn={drawn} role="group" aria-label={`${name}, ${words}`}>
      {ends}
      {inside !== undefined && (
        <span className="diagram-inside" role="img" aria-label={inside} title={inside}>
          <Layers aria-hidden="true" />
        </span>
      )}
      <div className="architecture-node-heading">
        <IconTile icon={iconOf(kind)} />
        <div>
          {badge && <GroupBadge badge={badge} />}
          <strong>{name}</strong>
        </div>
      </div>
      {many && <Rows rows={rows} />}
    </div>
  );
}

/** The frame of an opened system or app: a dashed outline that names itself and holds its boxes; its kind is in its label, in `words`. */
export function FrameBox({ id, kind, name, words, badge, ends }: { id: string; kind: string; name: string; words: string; badge?: Badge | undefined; ends?: ReactNode }) {
  return (
    <div className={`architecture-node architecture-boundary architecture-boundary-${kind}`} data-id={id} role="group" aria-label={`${name}, ${words}`}>
      {ends}
      <div className="architecture-node-heading">
        <IconTile icon={iconOf(kind)} />
        <div>
          {badge && <GroupBadge badge={badge} />}
          <strong>{name}</strong>
        </div>
      </div>
    </div>
  );
}

/** A zone at the Systems depth: a quiet band behind its boxes, its title at the top left. */
export function ZoneBand({ title }: { title: string }) {
  return (
    <div className="diagram-band">
      <span className="diagram-band-title">{title}</span>
    </div>
  );
}
