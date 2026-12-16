// Records: what the page of a record of one kind shows of its own. A list of sentences, plain;
// the states of a Data, each tag with the flows that set it; a state map in words; the outcomes of
// a flow, with when each can happen and what it sets, and what a change does to each; a rule as
// its file writes it; the mark of what a change does; the records a change writes, a row each that
// opens on what the change writes there, the values before and after; and the points of the review
// of a change, a row each that opens on what the point says, with its thread.
import { Fragment, useId } from 'react';
import { useLocation } from 'react-router-dom';
import { useEntryValue } from './history.ts';
import type { ReactNode } from 'react';
import { ChevronRight, Link2, Minus, Pencil, Plus } from 'lucide-react';
import { join } from './classes.ts';
import { wordOf } from './kinds.tsx';
import { Code, NameLink, Ticks } from './links.tsx';
import { Panel } from './panels.tsx';
import { Mark, Marks } from './tiles.tsx';
import type { Tone } from './tiles.tsx';

/** Sentences one under another, each by a key of its own, plain, with no box, as a text; a sentence may hold links. */
export function SentenceList({ items }: { items: readonly { key: string; node: ReactNode }[] }) {
  return (
    <Panel padded plain>
      <ul className="plain-list">
        {items.map(({ key, node }) => (
          <li key={key}>{node}</li>
        ))}
      </ul>
    </Panel>
  );
}

/** A group of the states of a Data: its name, and each of its tags with the flows that set it, left out where none does. */
export type StateGroup = { name: string; tags: readonly { tag: string; setters?: ReactNode }[] };

/** The states of a Data: a panel for each group, under its name, and a row for each tag with the flows that set it, or a quiet line where none does. */
export function States({ groups }: { groups: readonly StateGroup[] }) {
  return (
    <div className="states">
      {groups.map((group) => (
        <Panel key={group.name}>
          <h3 className="states-name">{group.name}</h3>
          <dl className="state-tags">
            {group.tags.map(({ tag, setters }) => (
              <div key={tag}>
                <dt>
                  <Mark>{tag}</Mark>
                </dt>
                <dd>{setters ?? <span className="quiet">No flow sets it</span>}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      ))}
    </div>
  );
}

/** A fact of a state map: its Data, as a link or a name, its group, and the tags it may have. */
export type FactWord = { key: string; data: ReactNode; group: string; tags: readonly string[] };

/** A state map in words, as it reads: "Voucher status locked or burned", the facts after quiet commas and the tags after a quiet "or". */
export function FactWords({ facts }: { facts: readonly FactWord[] }) {
  return (
    <span className="state-words">
      {facts.map(({ key, data, group, tags }, index) => (
        <Fragment key={key}>
          {index > 0 && <span className="quiet">, </span>}
          {data} {group}{' '}
          {tags.map((tag, at) => (
            <Fragment key={tag}>
              {at > 0 && <span className="quiet"> or </span>}
              <Mark>{tag}</Mark>
            </Fragment>
          ))}
        </Fragment>
      ))}
    </span>
  );
}

/** An outcome of a flow: its name and its id, and, where it says them, when it can happen and what it sets; and, where it is given, the mark of what a change does to it. */
export type Outcome = { id: string; name: string; when?: ReactNode; sets?: ReactNode; reply?: ReactNode; mark?: WrittenSign };

/**
 * The outcomes of a flow in a panel, one under another: each its name, as the results of a step
 * show it, and its id after it, quiet; then when it can happen and what it sets. Where an outcome
 * has a mark, it stands at the right of its name, and the name of one taken out is struck through.
 */
export function Outcomes({ outcomes }: { outcomes: readonly Outcome[] }) {
  return (
    <Panel className="outcomes">
      {outcomes.map(({ id, name, when, sets, reply, mark }) => (
        <div key={id} id={`outcome-${id}`} className="outcome">
          <p className="outcome-head">
            <span className={mark === '−' ? 'outcome-struck' : undefined}>{name}</span>
            <code className="code outcome-id">{id}</code>
            {mark !== undefined && (
              <span className="outcome-mark">
                <WrittenMark sign={mark} />
              </span>
            )}
          </p>
          {when !== undefined && (
            <p className="outcome-line">
              <span className="outcome-label">When</span>
              {when}
            </p>
          )}
          {reply !== undefined && <p className="outcome-line"><span className="outcome-label">Reply</span>{reply}</p>}
          {sets !== undefined && (
            <p className="outcome-line">
              <span className="outcome-label">Sets</span>
              {sets}
            </p>
          )}
        </div>
      ))}
    </Panel>
  );
}

/** A rule as its file writes it, in the mono type, in a panel. */
export function RuleText({ text }: { text: string }) {
  return (
    <Panel padded>
      <pre className="mono rule-text">{text}</pre>
    </Panel>
  );
}

/** A value as a record's file holds it: a string, as a sentence in the type of a text; anything else as YAML, in the mono type. */
export type WrittenValue = { text: string } | { yaml: string };

/** A line of an entry that changed: as before; as it was, and is no more; or as it is now. */
export type WrittenLine = { same: string } | { was: string } | { now: string };

/**
 * A piece of a list or a map of entries, each entry as its file writes it: one as before, beside
 * one that differs; one that changed, line by line; one put in; one gone; or, in the place of a run
 * of entries as before, how many they are, as "4 steps as before".
 */
export type WrittenPiece = { same: string } | { changed: readonly WrittenLine[] } | { put: string } | { gone: string } | { asBefore: string };

/**
 * A key a change writes in a record: a value for the one before; a key taken out; or a list or a
 * map, by the entries that differ. `was` is left out where there was none, or none is known.
 */
export type WrittenKey = { key: string; was?: WrittenValue; now: WrittenValue } | { key: string; was?: WrittenValue; out: true } | { key: string; entries: readonly WrittenPiece[] };

/** The sign of what a change does to a record, or to a part of one: `+` added, `~` changed or `−` removed. */
export type WrittenSign = '+' | '~' | '−';

/** The word of each mark, which a screen reader hears; the sign before it is for the eye. */
export const MARK_WORDS = { '+': 'Added', '~': 'Changed', '−': 'Removed' } as const;

/** The mark of what a change does to a record, or to a part of one: its sign and its word, in the quiet ink, with no colour, as "+ Added". */
export function WrittenMark({ sign }: { sign: WrittenSign }) {
  return (
    <Mark>
      <span className="written-sign" aria-hidden="true">
        {sign}
      </span>
      {MARK_WORDS[sign]}
    </Mark>
  );
}

/**
 * A record a change writes: its mark; its path; its name, and a link to its page where it has
 * one; and what it shows, opened: the lines of one added or removed, where they are known, or each
 * key of one changed.
 */
export type WrittenRow = { path: string; name: string; to?: string | undefined } &
  ({ mark: '+' | '−'; lines?: string } | { mark: '~'; keys: readonly WrittenKey[] });

const GROUPS = [
  { mark: '+', icon: Plus },
  { mark: '~', icon: Pencil },
  { mark: '−', icon: Minus },
] as const;

/** Records and Scenarios use the same groups, in the same order. Only show groups with edits. */
export function WrittenGroups<T extends { mark: WrittenSign }>({ rows, children }: { rows: readonly T[]; children: (row: T) => ReactNode }) {
  return GROUPS.map(({ mark, icon: Icon }) => {
    const items = rows.filter(row => row.mark === mark);
    if (!items.length) return null;
    return (
      <section className="written-group" key={mark} aria-label={MARK_WORDS[mark]}>
        <h2><Icon aria-hidden="true" />{MARK_WORDS[mark]}</h2>
        <ul>{items.map(children)}</ul>
      </section>
    );
  });
}

type Citation = { id: string; found: boolean; name?: string };

/** A link to an edit opens that row. Back restores the other rows in this visit. */
export function WrittenRecords({ rows, note, target, citation }: { rows: readonly WrittenRow[]; note?: string; target?: string; citation?: Citation }) {
  return (
    <div className="written">
      {note && <p className="written-note">{note}</p>}
      <WrittenGroups rows={rows}>
        {row => <WrittenRecord key={row.path} row={row} linked={target === row.path.split('/')[1]} citation={citation} />}
      </WrittenGroups>
    </div>
  );
}

/** The name toggles the edit. Only the path in the expanded body is a link. */
function WrittenRecord({ row, linked, citation }: { row: WrittenRow; linked: boolean; citation?: Citation }) {
  const [open, setOpen] = useEntryValue('record-' + row.path, linked);
  const cited = linked && citation;
  const body = useId();
  const [folder, id] = row.path.split('/');
  const removed = row.mark === '−';
  const details = 'keys' in row ? row.keys.length > 0 : !!row.lines;
  // A new record only exists here, so its path is a permalink to this source.
  const to = row.to ?? (details ? '#' + id : undefined);
  return (
    <li id={id} className="written-row">
      <button type="button" className="written-toggle" data-arrival={linked && !cited || undefined} aria-label={MARK_WORDS[row.mark] + ' · ' + row.name}
        aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
        <ChevronRight aria-hidden="true" />
        <span className={join('written-name', removed && 'written-struck')}>{row.name}</span>
        <span className="written-kind">{wordOf(folder)}</span>
      </button>
      <div className="written-body" id={body} hidden={!open}>
        {open && (
          <>
            <div className="written-path">
              <code>{to ? <NameLink to={to} state={row.to ? { currentModel: true } : undefined}>{row.path}</NameLink> : row.path}</code>
              {row.to && ' · Current model'}
            </div>
            {cited && <p className="written-citation" tabIndex={-1} data-arrival>
              {cited.found ? 'Outcome' : 'Outcome unavailable'} · <Code>{cited.id}</Code>{cited.name && ' · ' + cited.name}
            </p>}
            {'keys' in row
              ? row.keys.length > 0 && <WrittenKeys keys={row.keys} />
              : row.lines && <pre className={join('mono written-lines', removed && 'written-gone')}>{row.lines}</pre>}
          </>
        )}
      </div>
    </li>
  );
}

/** Words a screen reader hears before a value, and no one sees. */
function Unseen({ children }: { children: string }) {
  return <span className="written-unseen">{children} </span>;
}

/** A text, a line each, with its lines' indent kept clear of the line through them where they are struck. */
function TextLines({ text, struck }: { text: string; struck?: boolean }) {
  return (
    <>
      {text.split('\n').map((line, index) => {
        const [, indent = '', words = ''] = /^(\s*)(.*)$/.exec(line) ?? [];
        return (
          <span key={index} className="written-line">
            {indent}
            {struck ? <span className="written-strike">{words}</span> : words}
          </span>
        );
      })}
    </>
  );
}

/** A value: a sentence in the type of a text, or YAML in the mono type, a line each; struck through where it was. */
function ValueText({ value, struck }: { value: WrittenValue; struck?: boolean }) {
  if ('text' in value) return <span className={join('written-text', struck && 'written-strike')}>{value.text}</span>;
  return (
    <span className="mono written-yaml">
      <TextLines text={value.yaml} struck={struck} />
    </span>
  );
}

/**
 * The keys a change writes in a record, one under another: the name of each in the mono type;
 * under it the value before, struck through in the quiet ink, where there was one; under that the
 * value now, or that it is taken out. A list or a map shows only its entries that differ, each with
 * one entry as before at its side in the quiet ink, and a line for each other run, as "4 steps as
 * before". Of an entry that changed, only the lines that differ are struck and written anew; its
 * other lines stay, quietly. An entry put in has a small plus before it; one gone is struck through.
 */
function WrittenKeys({ keys }: { keys: readonly WrittenKey[] }) {
  return (
    <div className="written-keys">
      {keys.map((key) => (
        <div key={key.key} className="written-key">
          <p className="written-key-name">
            <Code>{key.key}</Code>
          </p>
          {'entries' in key ? (
            <div className="written-entries">
              {key.entries.map((piece, index) => (
                <EntryPiece key={index} piece={piece} />
              ))}
            </div>
          ) : (
            <>
              {key.was !== undefined && (
                <del className="written-was">
                  <Unseen>Before:</Unseen>
                  <ValueText value={key.was} struck />
                </del>
              )}
              {'out' in key ? (
                <p className="written-now">Taken out</p>
              ) : (
                <ins className="written-now">
                  {key.was !== undefined && <Unseen>Now:</Unseen>}
                  <ValueText value={key.now} />
                </ins>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** One piece of a list or a map: an entry as before, quiet; one that changed, line by line; one put in, with its plus; one gone, struck through; or how many are as before. */
function EntryPiece({ piece }: { piece: WrittenPiece }) {
  if ('asBefore' in piece) return <p className="written-as-before">{piece.asBefore}</p>;
  if ('same' in piece)
    return (
      <span className="mono written-entry written-context">
        <TextLines text={piece.same} />
      </span>
    );
  if ('gone' in piece)
    return (
      <del className="mono written-entry written-was">
        <Unseen>Gone:</Unseen>
        <TextLines text={piece.gone} struck />
      </del>
    );
  if ('put' in piece)
    return (
      <>
        <span className="mono written-plus" aria-hidden="true">
          +
        </span>
        <ins className="mono written-entry written-now">
          <Unseen>New:</Unseen>
          <TextLines text={piece.put} />
        </ins>
      </>
    );
  return (
    <span className="mono written-entry">
      {piece.changed.map((line, index) =>
        'same' in line ? (
          <span key={index} className="written-context">
            <TextLines text={line.same} />
          </span>
        ) : 'was' in line ? (
          <del key={index} className="written-was">
            <Unseen>Before:</Unseen>
            <TextLines text={line.was} struck />
          </del>
        ) : (
          <ins key={index} className="written-now">
            <Unseen>Now:</Unseen>
            <TextLines text={line.now} />
          </ins>
        ),
      )}
    </span>
  );
}

/**
 * A finding, with its thread and optional evidence. Only mount a diagram when its row is open.
 */
export type ReviewRow = {
  key: string;
  name: string;
  severity: 'block' | 'question' | 'note';
  group?: string;
  evidence?: ReactNode;
  status: string;
  tone?: Tone | undefined;
  about: readonly { key: string; node: ReactNode }[];
  finding?: string | undefined;
  closes?: string | undefined;
  thread: readonly { by: string; say: string }[];
};

/** Findings expand independently. A closed finding does not mount its evidence. */
export function ReviewPoints({ title, icon, points, above }: { title: string; icon?: ReactNode; points: readonly ReviewRow[]; above?: ReactNode }) {
  return (
    <section className="points" aria-label={title}>
      <h2>{icon}{title}</h2>
      {above}
      {points.map((point) => <PointRow key={point.key} point={point} />)}
    </section>
  );
}

function PointRow({ point }: { point: ReviewRow }) {
  const id = useId();
  const { hash } = useLocation();
  const linked = hash === '#point-' + point.key;
  const [open, setOpen] = useEntryValue('point-' + point.key, linked);
  const opens = !!(point.finding || point.closes || point.about.length || point.evidence || point.thread.length);
  const head = (
    <>
      {opens && <ChevronRight className="point-chevron" aria-hidden="true" />}
      <span className="point-name">{point.name}</span>
      <Marks>
        <Mark tone={point.severity === 'block' ? 'warning' : undefined}>
          {{ block: 'Block', question: 'Question', note: 'Note' }[point.severity]}
        </Mark>
        <Mark tone={point.tone}>{point.status}</Mark>
      </Marks>
    </>
  );
  return (
    <article className="point-row">
      <h3>
        {opens ? (
          <button type="button" className="point-toggle" data-arrival={linked || undefined} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {head}
          </button>
        ) : <span className="point-toggle" data-arrival={linked || undefined} tabIndex={-1}>{head}</span>}
      </h3>
      {opens && (
        <div id={id} className="point-body" hidden={!open}>
          {open && <PointDetails point={point} />}
        </div>
      )}
    </article>
  );
}

function PointDetails({ point }: { point: ReviewRow }) {
  const label = { block: 'Closes when', question: 'Question', note: 'Suggestion' }[point.severity];
  return (
    <>
      {point.finding && <p className="point-line"><Ticks text={point.finding} /></p>}
      {point.closes && <p className="point-line"><strong>{label}</strong><Ticks text={point.closes} /></p>}
      {point.about.length > 0 && (
        <ul className="point-about" aria-label="Related records">
          {point.about.map(({ key, node }) => <li key={key}><Link2 aria-hidden="true" />{node}</li>)}
        </ul>
      )}
      {point.evidence}
      {point.thread.length > 0 && (
        <ol className="point-thread">
          {point.thread.map(({ by, say }, i) => (
            <li key={i}><Mark>{by[0].toUpperCase() + by.slice(1)}</Mark> <Ticks text={say} /></li>
          ))}
        </ol>
      )}
    </>
  );
}
