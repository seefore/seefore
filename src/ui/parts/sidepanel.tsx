// The same frame holds a record or the list of scenario facts. On narrow screens
// it opens as a sheet at the bottom of the field.
import { Fragment, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpRight, Braces, ChevronLeft, Database, X } from 'lucide-react';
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
 * the field and at the most half as tall. The scope resets the scroll position as the replay advances,
 * even when the heading omits it.
 */
export function PanelFrame({ tile, name, kind, scope, showScope = true, back, sheet = false, onClose, children }: { tile: ReactNode; name: string; kind?: string | undefined; scope?: string | undefined; showScope?: boolean; back?: ReactNode; sheet?: boolean; onClose: () => void; children?: ReactNode }) {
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
          {showScope && scope && <span className="path-scope">{scope}</span>}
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

/** A state, its label when shown, and the result that set it. */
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
export type FactPlace = { store: string; resource?: string; did: string; before?: string; result?: string };

/** An entry of Facts includes all state groups and storage locations for one Data. */
export type FactEntry = { data: string; name: string; lines: readonly FactLine[]; kept: readonly FactPlace[] };

/** A place in full: "Database › Vouchers · stored", "Session cache · only read". */
const incoming = (place: FactPlace) => place.before ? place.before + ' · ' + place.did : place.did;
const placeWords = (place: FactPlace) => [place.store, place.resource, incoming(place), place.result && 'Recorded result · ' + place.result].filter(Boolean).join(' · ');

/** Each card opens the corresponding Data, including its history on this path. */
export function FactsList({ entries, onOpen }: { entries: readonly FactEntry[]; onOpen: (data: string) => void }) {
  return (
    <div className="fact-cards">
      {entries.map((entry) => <Entry key={entry.data} entry={entry} onOpen={onOpen} />)}
      {entries.length === 0 && <p className="fact-empty">No facts on this path yet.</p>}
    </div>
  );
}

function Entry({ entry, onOpen }: { entry: FactEntry; onOpen: (data: string) => void }) {
  const said = entry.lines.map((line) => `${line.group ?? 'State'} ${line.value ?? 'not set yet'}${line.source ? `, ${line.source}` : ''}`).join(', ') || 'No state on this path';
  const where = entry.kept.length > 0 ? entry.kept.map(placeWords).join('; ') : 'No store in this scenario';
  return (
    <button type="button" className="facts-entry fact-card" aria-label={`${entry.name}. ${said}. ${where}`} data-data={entry.data} onClick={() => onOpen(entry.data)}>
      <span className="fact-name"><Braces aria-hidden="true" />{entry.name}</span>
      <span className="fact-states">
        {entry.lines.length === 0 && <span className="fact-empty">No state on this path</span>}
        {entry.lines.map((line, index) => (
          <span key={index} className="fact-state">
            <span className="fact-group">{line.group ?? 'State'}</span>
            <span className="fact-value"><Tag line={line} unset="not set yet" /></span>
            {line.source && <span className="fact-source">{line.source}</span>}
          </span>
        ))}
      </span>
      <span className="fact-places">
        {entry.kept.length === 0 && <span className="facts-where">No store in this scenario</span>}
        {entry.kept.map((place, index) => (
          <span key={index} className="fact-place">
            <Database aria-hidden="true" />
            <span className="facts-where">{place.store}{place.resource && <> › {place.resource}</>}</span>
            <span className="fact-action">{incoming(place)}</span>
            {place.result && <span className="fact-action">Recorded result · {place.result}</span>}
          </span>
        ))}
      </span>
    </button>
  );
}

/** Open its page: one edged button at the foot of the panel, a link to the record's own page. */
export function PanelOpen({ to, label = 'Open its page', state }: { to: string; label?: string; state?: unknown }) {
  return (
    <div className="panel-foot">
      <ButtonLink look="edged" className="panel-open" to={to} state={state}>
        <span>{label}</span>
        <ArrowUpRight aria-hidden="true" />
      </ButtonLink>
    </div>
  );
}
