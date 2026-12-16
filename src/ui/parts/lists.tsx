// Lists and rows: a list of rows in a panel, its heading row, a row that is a link and carries
// cells, and facts: label and value rows, as a record's page and the side panel set them.
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { join } from './classes.ts';
import { Panel } from './panels.tsx';

/** Facts: label and value rows, the label small and quiet in a narrow column, the rows close together. The side panel sets its facts with them too. */
export function FactRows({ children }: { children: ReactNode }) {
  return <dl className="facts">{children}</dl>;
}

/** One fact: its label, and its value in line with it. */
export function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** A record's facts, in a panel. */
export function Facts({ rows }: { rows: readonly { label: string; value: ReactNode }[] }) {
  return (
    <Panel padded>
      <FactRows>
        {rows.map((fact) => (
          <FactRow key={fact.label} label={fact.label}>
            {fact.value}
          </FactRow>
        ))}
      </FactRows>
    </Panel>
  );
}

/** The heading row above rows that carry cells; the grid columns are shared with the rows. */
export function RowListHeading({ columns, cols }: { columns: readonly string[]; cols: string }) {
  return (
    <div className="row-list-heading" style={{ gridTemplateColumns: cols }} aria-hidden="true">
      {columns.map((column) => (
        <span key={column}>{column}</span>
      ))}
    </div>
  );
}

/** A list of rows inside a panel. */
export function RowList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="row-list" aria-label={label}>
      {children}
    </ul>
  );
}

/**
 * A row of a list: its cells on a grid shared with the heading row, the first holding a small
 * tile, the name and its marks. The whole row is one link, and nothing in it is a link or a button
 * of its own: a row is one stop for the keys. A row with nowhere to lead, as that of a scenario a
 * change removes, is no link: it takes no stop and no click. The name and its detail share
 * the row's depth when the columns stack.
 */
export function GridRow({
  to,
  cols,
  tile,
  name,
  marks,
  cells = [],
  depth = 0,
  strong,
}: {
  to: string | undefined;
  cols: string;
  tile: ReactNode;
  name: ReactNode;
  marks?: ReactNode;
  cells?: readonly ReactNode[];
  depth?: number;
  strong?: boolean;
}) {
  const inside = (
    <>
      <span className="row-grid-name">
        {tile}
        <span className={join('row-name', strong && 'row-name-strong')}>{name}</span>
        {marks}
      </span>
      {cells.map((cell, index) => (
        <span key={index} className="row-cell">
          {cell}
        </span>
      ))}
    </>
  );
  return (
    <li className="row row-grid-item" style={depth > 0 ? { '--row-depth': depth } as CSSProperties : undefined}>
      {to !== undefined ? (
        <Link to={to} className="row-grid" style={{ gridTemplateColumns: cols }}>
          {inside}
        </Link>
      ) : (
        <div className="row-grid" style={{ gridTemplateColumns: cols }}>
          {inside}
        </div>
      )}
    </li>
  );
}
