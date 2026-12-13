// The side panel: its frame over the field, at the top right or, in a narrow window, as a sheet
// at the foot, with the head and the way to close it, and what goes in it, one thing at a time: the
// way back to Facts, a description, sections with their rows and connections, the list Facts under
// the heads of where its facts are kept, a Data's tags, and the button that leads to a record's
// page. Its facts are FactRows of lists.tsx, as a record's page sets them.
import { Fragment, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpRight, ChevronLeft, X } from 'lucide-react';
import { Button, ButtonLink } from './buttons.tsx';
import { join } from './classes.ts';
import { useFocusBack, useFocusKept } from './focus.ts';
import { Text } from './panels.tsx';

/** The gap between the panel and the edges of the field it stands over, in pixels, as sidepanel.css has it. */
const GAP = 12;

/** The room the side panel takes at the right of the field, with its gap: the diagram is fitted to what is left. */
export const PANEL_ROOM = 368 + 2 * GAP;

/** The share of the field's height the sheet takes at its foot at the most, with its gap: the diagram is fitted to what is above it. */
export const SHEET_SHARE = 0.5;

/**
 * The frame of the side panel: what goes before its head, such as the way back; its head with the
 * tile, the name and the kind, and the close button; then its body. It is as tall as what it holds,
 * and at the most as tall as the field; what does not fit scrolls in its body, under the head. It
 * stands at the top right of the field; as a `sheet`, in a narrow window, at its foot, as wide as
 * the field and at the most half as tall. The `tile` is a KindTile, in the colour of the kind of
 * thing the panel is of, or an IconTile.
 */
export function PanelFrame({ tile, name, kind, scope, back, sheet = false, onClose, children }: { tile: ReactNode; name: string; kind?: string | undefined; scope?: string | undefined; back?: ReactNode; sheet?: boolean; onClose: () => void; children?: ReactNode }) {
  // Where one thing replaces another in the panel, as a Data the list of facts, the button that
  // was pressed is gone: the panel takes the focus. Where the panel closes, what opened it does.
  const frame = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scope && body.current && !body.current.contains(document.activeElement)) body.current.scrollTop = 0;
  }, [name, scope]);
  useFocusKept(frame, name);
  useFocusBack();
  return (
    <aside ref={frame} tabIndex={-1} className={join('side-panel', sheet && 'side-panel-sheet')} aria-label="Details of what is picked">
      {back}
      <div className="panel-head">
        {tile}
        <div className="panel-title">
          <h3 className="panel-name">{name}</h3>
          {kind !== undefined && <span className="panel-kind">{kind}</span>}
          {scope && <span className="path-scope">{scope}</span>}
        </div>
        <Button size="icon" aria-label="Close the panel" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </div>
      <div ref={body} className="panel-body">{children}</div>
    </aside>
  );
}

/** The way back from a Data to Facts, at the panel's head: a plain button, smaller than most. */
export function PanelBack({ onBack }: { onBack: () => void }) {
  return (
    <div className="panel-back-row">
      <Button className="panel-back" onClick={onBack}>
        <ChevronLeft aria-hidden="true" />
        <span>Facts</span>
      </Button>
    </div>
  );
}

/** The description of what the panel is of, in a few plain sentences: the text a page has, its paragraphs kept together. */
export function PanelDescription({ children }: { children: ReactNode }) {
  return (
    <div>
      <Text>{children}</Text>
    </div>
  );
}

/** A section of the panel: its quiet title over what it holds. */
export function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel-section" aria-label={title}>
      <h4 className="panel-section-title">{title}</h4>
      {children}
    </section>
  );
}

/** The rows of a section, one under another: its steps. */
export function PanelRows({ children }: { children: ReactNode }) {
  return <div className="panel-rows">{children}</div>;
}

/** The connections of a section, one under another, a hairline between them. */
export function Connections({ children }: { children: ReactNode }) {
  return <div>{children}</div>;
}

/** A connection: its name, and under it, quiet, its far end. */
export function Connection({ name, far }: { name: ReactNode; far: ReactNode }) {
  return (
    <p className="panel-conn">
      {name}
      <span className="panel-conn-sub">{far}</span>
    </p>
  );
}

/** One line of a Data: a group, where the Data has several, and its tag; none where it is not set; and whether the last result set it. */
export type FactLine = { group?: string; value?: string; changed: boolean; source?: string };

/** A tag of a Data where the reader stands: plain; the one the last result set is the bright one; one not set, a quiet dash or words. */
export function Tag({ line, unset = '—' }: { line: FactLine; unset?: string }) {
  if (line.value === undefined) return <span className="fact-value-text is-unset">{unset}</span>;
  return <span className={`fact-value-text${line.changed ? ' is-now' : ''}`}>{line.value}</span>;
}

/** The tags of a Data where the reader stands, in a row, as a Data of one group has its tag among the facts: each after its group, where it has one. */
export function StateTags({ lines }: { lines: readonly FactLine[] }) {
  return (
    <>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {index > 0 && <span className="quiet">, </span>}
          {line.group !== undefined && <span className="quiet">{line.group} </span>}
          <Tag line={line} unset="not set yet" />
        </Fragment>
      ))}
    </>
  );
}

/** The tags of a Data of several groups where the reader stands, under the head State: each group on a line of its own, its name where the label of a fact stands, then its tag. */
export function StateLines({ lines }: { lines: readonly FactLine[] }) {
  return (
    <dl className="state-lines">
      {lines.map((line, index) => (
        <div key={index}>
          <dt>{line.group}</dt>
          <dd>
            <Tag line={line} unset="not set yet" />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A place where an item of a Data is kept: the name of its store, of its resource where it is in one, and what this path did to it there, in words: "stored", "only read". */
export type FactPlace = { store: string; resource?: string; did: string };

/** An entry of Facts: a Data, its lines, and each place it is kept, that of the head it stands under first; none where no store keeps it. */
export type FactEntry = { data: string; name: string; lines: readonly FactLine[]; kept: readonly FactPlace[] };

/** The head of the facts that no store keeps, the last of Facts. */
const NOWHERE = 'Kept nowhere in this scenario';

/** A place in full: "Database › Vouchers · stored", "Session cache · only read". */
const placeWords = (place: FactPlace): string => `${place.store}${place.resource !== undefined ? ` › ${place.resource}` : ''} · ${place.did}`;

/**
 * Facts: the entries under a head for each store that keeps one, set as the head of a section of
 * the panel, in the order their first entries come; then, under "Kept nowhere in this scenario",
 * those no store keeps. An entry stands under the head of the first place it is kept.
 */
export function FactsList({ entries, onOpen }: { entries: readonly FactEntry[]; onOpen: (data: string) => void }) {
  const heads = new Map<string | undefined, FactEntry[]>();
  for (const entry of entries) heads.set(entry.kept[0]?.store, [...(heads.get(entry.kept[0]?.store) ?? []), entry]);
  const stores = [...heads.keys()].filter((store) => store !== undefined);
  return (
    <div className="facts-sections">
      {[...stores, ...(heads.has(undefined) ? [undefined] : [])].map((store) => (
        <PanelSection key={store === undefined ? 'nowhere' : `in ${store}`} title={store ?? NOWHERE}>
          <div className="facts-list">
            {heads.get(store)?.map((entry) => (
              <Entry key={entry.data} entry={entry} store={store} onOpen={onOpen} />
            ))}
          </div>
        </PanelSection>
      ))}
    </div>
  );
}

/**
 * An entry of Facts, a button that opens its Data, under the head of `store`, or of no store. A
 * fact with one state is one line: its name, then its tag. One whose lines name their groups has
 * its name on a line of its own, in the strong ink, and under it each group on its line: its name,
 * quiet, then its tag. Every tag stands in one column, the same in every entry. Under them, quiet,
 * each place it is kept: one in the store of its head without the store, which the head says, as
 * "Vouchers · stored"; one in another store in full. To a screen reader it says its name, its tags
 * and each place in full.
 */
export function Entry({ entry, store, onOpen }: { entry: FactEntry; store: string | undefined; onOpen: (data: string) => void }) {
  const said = entry.lines.map((line) => `${line.group !== undefined ? `${line.group} ` : ''}${line.value ?? 'not set yet'}${line.source ? `, ${line.source}` : ''}`).join(', ');
  const where = entry.kept.length > 0 ? entry.kept.map(placeWords).join('; ') : 'No store in this scenario';
  const grouped = entry.lines.some((line) => line.group !== undefined);
  return (
    <button type="button" className="facts-entry" aria-label={`${entry.name}${said ? `: ${said}` : ''}. ${where}`} data-data={entry.data} onClick={() => onOpen(entry.data)}>
      <span className={join('fact-name', grouped && 'fact-name-over')}>{entry.name}</span>
      {grouped ? (
        entry.lines.map((line, index) => (
          <Fragment key={index}>
            <span className="fact-group">{line.group}</span>
            <span className="fact-value">
              <Tag line={line} unset="not set yet" />
            </span>
            {line.source && <span className="fact-source">{line.source}</span>}
          </Fragment>
        ))
      ) : (
        <span className="fact-value">
          {entry.lines.map((line, index) => (
            <Fragment key={index}>
              {index > 0 && ', '}
              <Tag line={line} unset="not set yet" />
            </Fragment>
          ))}
        </span>
      )}
      {!grouped && entry.lines[0]?.source && <span className="fact-source">{entry.lines[0].source}</span>}
      {entry.kept.map((place, index) => (
        <span key={index} className="facts-where">
          {place.store === store ? `${place.resource !== undefined ? `${place.resource} · ` : ''}${place.did}` : placeWords(place)}
        </span>
      ))}
    </button>
  );
}

/** Open its page: one edged button at the foot of the panel, a link to the record's own page. */
export function PanelOpen({ to }: { to: string }) {
  return (
    <div className="panel-foot">
      <ButtonLink look="edged" className="panel-open" to={to}>
        <span>Open its page</span>
        <ArrowUpRight aria-hidden="true" />
      </ButtonLink>
    </div>
  );
}
