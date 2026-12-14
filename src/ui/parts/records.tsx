// Records: what the page of a record of one kind shows of its own. A list of sentences, plain;
// the states of a Data, each tag with the flows that set it; a state map in words; the outcomes of
// a flow, with when each can happen and what it sets, and what a change does to each; a rule as
// its file writes it; the mark of what a change does; the records a change writes, a row each that
// opens on what the change writes there, the values before and after; and the points of the review
// of a change, a row each that opens on what the point says, with its thread.
import { Fragment, useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from './buttons.tsx';
import { join } from './classes.ts';
import { Code, Ticks } from './links.tsx';
import { Panel, Section, Text } from './panels.tsx';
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
const MARK_WORDS = { '+': 'Added', '~': 'Changed', '−': 'Removed' } as const;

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
export type WrittenRow = { mark: '+' | '−'; path: string; name: string; link?: ReactNode; lines?: string } | { mark: '~'; path: string; name: string; link?: ReactNode; keys: readonly WrittenKey[] };

/** A change that writes this many records or fewer shows them open at first. */
const OPEN_AT_MOST = 5;
/** How many lines of a record show before the rest is cut. */
const SHOWN_LINES = 8;

/** Whether a row has anything to show, opened: its lines, or a key. */
const opens = (row: WrittenRow): boolean => ('keys' in row ? row.keys.length > 0 : row.lines !== undefined && row.lines !== '');
/** What a row is known by: its mark and its path. */
const keyOf = (row: WrittenRow): string => `${row.mark} ${row.path}`;

/**
 * The records a change writes, in a section under its title: a row each in a panel, that opens on
 * what the change writes there, and closes again. Over the rows, where it is given, a quiet line,
 * such as why no value before is shown; and, where two rows or more open, at the end of the line of
 * the section's head, one quiet button that opens them all, or closes them all. Five rows or fewer
 * are open at first; more are closed.
 */
export function WrittenRecords({ title, rows, note, target }: { title: string; target?: string; rows: readonly WrittenRow[]; note?: string | undefined }) {
  const openable = rows.filter(opens).map(keyOf);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(target ? rows.filter((row) => row.path.endsWith('/' + target)).map(keyOf) : rows.length <= OPEN_AT_MOST ? openable : []));
  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'center' });
  }, [target]);
  const allOpen = openable.every((key) => open.has(key));
  const toggle = (key: string) =>
    setOpen((before) => {
      const after = new Set(before);
      if (!after.delete(key)) after.add(key);
      return after;
    });
  const all =
    openable.length > 1 ? (
      <Button size="small" className="written-all" onClick={() => setOpen(new Set(allOpen ? [] : openable))}>
        {allOpen ? 'Close all' : 'Open all'}
      </Button>
    ) : undefined;
  return (
    <Section title={title} aside={all}>
      <div className="written">
        {note !== undefined && <p className="written-note">{note}</p>}
        <Panel>
          <ul>
            {rows.map((row) => (
              <WrittenRecord key={keyOf(row)} row={row} open={open.has(keyOf(row))} onToggle={() => toggle(keyOf(row))} />
            ))}
          </ul>
        </Panel>
      </div>
    </Section>
  );
}

/**
 * One record a change writes: a row of its mark and its word, its name and its path, and, where it
 * has anything to show, a chevron. The whole row is the button that opens it, but its name where
 * that is a link; a screen reader hears the word of its mark, its name and whether it is open.
 * Opened, what it shows stands under its name. A record removed has a line through its name.
 */
function WrittenRecord({ row, open, onToggle }: { row: WrittenRow; open: boolean; onToggle: () => void }) {
  const id = useId();
  const shows = opens(row);
  const mark = (
    <>
      <ChevronRight className="written-chevron" aria-hidden="true" />
      <span id={`${id}-mark`}>
        <WrittenMark sign={row.mark} />
      </span>
    </>
  );
  return (
    <li id={row.path.split('/')[1]} className={join('written-row', shows && 'written-opens', open && shows && 'written-open')}>
      <div className="written-head">
        {shows ? (
          <button type="button" className="written-toggle" aria-expanded={open} aria-controls={`${id}-body`} aria-labelledby={`${id}-mark ${id}-name`} onClick={onToggle}>
            {mark}
          </button>
        ) : (
          <span className="written-toggle">{mark}</span>
        )}
        <span className="written-what">
          <span id={`${id}-name`} className={join('written-name', row.mark === '−' && 'written-struck')}>
            {row.link ?? row.name}
          </span>{' '}
          <Code quiet>{row.path}</Code>
        </span>
      </div>
      {shows && (
        <div id={`${id}-body`} className="written-body" hidden={!open}>
          {'keys' in row ? <WrittenKeys keys={row.keys} /> : <WrittenLines lines={row.lines ?? ''} removed={row.mark === '−'} />}
        </div>
      )}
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

/** A record added or removed as its file writes it, in the mono type, quiet where it is removed; more than eight lines are cut, with a button that shows the rest, and then one that shows fewer. */
function WrittenLines({ lines, removed }: { lines: string; removed: boolean }) {
  const [all, setAll] = useState(false);
  const every = lines.split('\n');
  const more = every.length - SHOWN_LINES;
  return (
    <div className="written-file">
      <pre className={join('mono written-lines', removed && 'written-gone')}>{more > 0 && !all ? every.slice(0, SHOWN_LINES).join('\n') : lines}</pre>
      {more > 0 && (
        <Button size="small" look="edged" onClick={() => setAll(!all)}>
          {all ? 'Show fewer lines' : `Show ${more} more ${more === 1 ? 'line' : 'lines'}`}
        </Button>
      )}
    </div>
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
  opened: boolean;
  about: readonly { key: string; node: ReactNode }[];
  finding?: string | undefined;
  closes?: string | undefined;
  thread: readonly { by: string; say: string }[];
};

/** Whether a point has anything to say, opened. */
const says = (point: ReviewRow): boolean => point.about.length > 0 || point.finding !== undefined || point.closes !== undefined || point.thread.length > 0;

/**
 * The points of the review of a change, in a section under its title, as the records a change
 * writes are: a row each in one panel, in the order given, that opens on what the point says, and
 * closes again; each open at first where it says so. Over the rows, where it is given, what stands
 * there, as the problems of the review's own file; and, where two rows or more open, at the end of
 * the line of the section's head, one quiet button that opens them all, or closes them all.
 */
export function ReviewPoints({ title, points, above }: { title: string; points: readonly ReviewRow[]; above?: ReactNode }) {
  const openable = points.filter(says).map((point) => point.key);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(points.filter((point) => point.opened && says(point)).map((point) => point.key)));
  const allOpen = openable.every((key) => open.has(key));
  const toggle = (key: string) =>
    setOpen((before) => {
      const after = new Set(before);
      if (!after.delete(key)) after.add(key);
      return after;
    });
  const all =
    openable.length > 1 ? (
      <Button size="small" className="written-all" onClick={() => setOpen(new Set(allOpen ? [] : openable))}>
        {allOpen ? 'Close all' : 'Open all'}
      </Button>
    ) : undefined;
  return (
    <Section title={title} aside={all}>
      <div className="points">
        {above}
        <Panel>
          <ul>
            {points.map((point) => (
              <PointRow key={point.key} point={point} open={open.has(point.key)} onToggle={() => toggle(point.key)} />
            ))}
          </ul>
        </Panel>
      </div>
    </Section>
  );
}

/**
 * One point of a review: a row of a chevron, where it has anything to say, its name, and at the
 * right the severity, Block in the amber of a warning, and its status in its tone, a dot between
 * them. The whole row is the button that opens it; a screen reader hears its name, its marks and
 * whether it is open. Opened, what it says stands under its name: where to look, each place after
 * a comma; the finding; what must hold for it to close; and its thread.
 */
function PointRow({ point, open, onToggle }: { point: ReviewRow; open: boolean; onToggle: () => void }) {
  const id = useId();
  const opens = says(point);
  const head = (
    <>
      <ChevronRight className="point-chevron" aria-hidden="true" />
      <span className="point-name">{point.name}</span>
      <Marks>
        <Mark tone={point.severity === 'block' ? 'warning' : point.severity === 'question' ? 'info' : undefined}>{point.severity === 'block' ? 'Block' : point.severity === 'question' ? 'Question' : 'Note'}</Mark>
        <Mark tone={point.tone}>{point.status}</Mark>
      </Marks>
    </>
  );
  return (
    <li className={join('point-row', open && opens && 'point-open')}>
      {opens ? (
        <button type="button" className="point-toggle" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
          {head}
        </button>
      ) : (
        <p className="point-toggle">{head}</p>
      )}
      {opens && (
        <div id={`${id}-body`} className="point point-body" hidden={!open}>
          {point.about.length > 0 && (
            <p className="point-about">
              {point.about.map(({ key, node }, index) => (
                <span key={key}>
                  {index > 0 && ', '}
                  {node}
                </span>
              ))}
            </p>
          )}
          {point.finding !== undefined && (
            <Text>
              <Ticks text={point.finding} />
            </Text>
          )}
          {point.closes !== undefined && (
            <p className="point-line">
              <span className="point-label">{point.severity === 'question' ? 'Question' : point.severity === 'note' ? 'Suggestion' : 'Closes when'}</span> <Ticks text={point.closes} />
            </p>
          )}
          {open && point.evidence}
          {point.thread.length > 0 && (
            <ol className="point-thread">
              {point.thread.map((comment, index) => (
                <li key={index}>
                  <Mark>{comment.by[0].toUpperCase() + comment.by.slice(1)}</Mark> <Ticks text={comment.say} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  );
}
