// Names and links: a name, or quietly none; a link to a page under a name, among words, or the
// name alone where it leads nowhere; things joined by commas; ids in the mono type in a text; an id
// or a key, quiet words and a value in the mono type; words with names that open a panel; and the
// page of what is not there, with its link back.
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { join } from './classes.ts';
import { EmptyState } from './panels.tsx';

/** A name as it reads; where there is none, it says so quietly. */
export function NameText({ name }: { name: string | undefined }) {
  return name !== undefined ? <>{name}</> : <span className="quiet">No name</span>;
}

/** A link to a page under a name, among words, in their ink and underlined; with no page to go to, the name stands alone, quieter. */
export function NameLink({ to, state, children }: { to?: string; state?: unknown; children: ReactNode }) {
  return to !== undefined ? (
    <Link className="text-link" to={to} state={state}>
      {children}
    </Link>
  ) : (
    <span className="dangling">{children}</span>
  );
}

/** Things joined by commas, each with a key of its own; an em dash for none. */
export function Joined({ items }: { items: readonly { key: string; node: ReactNode }[] }) {
  if (items.length === 0) return <span className="quiet">—</span>;
  return (
    <>
      {items.map(({ key, node }, index) => (
        <Fragment key={key}>
          {index > 0 && ', '}
          {node}
        </Fragment>
      ))}
    </>
  );
}

/** A text with the words between backticks in the mono type, as the check writes ids and keys. */
export function Ticks({ text }: { text: string }) {
  return (
    <>
      {text.split('`').map((part, index) =>
        index % 2 === 1 ? (
          <code key={index} className="code">
            {part}
          </code>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** An id or a key in the mono type, on its tint; quiet, it is greyer. */
export function Code({ quiet, children }: { quiet?: boolean; children: ReactNode }) {
  return <code className={join('code', quiet && 'quiet')}>{children}</code>;
}

/** Words said quietly, in a greyer colour. */
export function Quiet({ children }: { children: ReactNode }) {
  return <span className="quiet">{children}</span>;
}

/** A value in the mono type, such as the address of a repository. */
export function Mono({ children }: { children: ReactNode }) {
  return <span className="mono">{children}</span>;
}

/** A piece of what the page says: plain text, or the name of a record, which may open its panel. */
export type Word = string | { id: string; name: string };

/**
 * Words as the page says them: plain text, and names. A name that opens a panel of its own here,
 * by `opens`, is a button that shows so only on hover; any other is text.
 */
export function Said({ words, opens, onOpen }: { words: readonly Word[]; opens?: (id: string) => string | undefined; onOpen?: (target: string) => void }) {
  return (
    <>
      {words.map((word, index) => {
        if (typeof word === 'string') return <Fragment key={index}>{word}</Fragment>;
        const target = opens?.(word.id);
        if (target === undefined || onOpen === undefined) return <Fragment key={index}>{word.name}</Fragment>;
        return (
          <button key={index} type="button" className="name-link" onClick={() => onOpen(target)}>
            {word.name}
          </button>
        );
      })}
    </>
  );
}

/** The page of an address whose id names no record of its kind, with a link back to its list, as a link among words. */
export function Missing({ list, title = 'No such record.' }: { list: { to: string; title: string }; title?: string }) {
  return (
    <EmptyState title={title}>
      <Link className="text-link" to={list.to}>
        Back to {list.title}
      </Link>
    </EmptyState>
  );
}
