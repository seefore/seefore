// Menus: a button that opens a list of entries under it, each a link to a page or a button that
// picks, the chosen one with a tick; and the menu of focus on the diagram, which is one. Jump to,
// on the page of a scenario, is another, in controls.tsx.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from './buttons.tsx';
import { join } from './classes.ts';

/**
 * An entry of a menu: its words, and quiet under them, where it has them, more words; a mark after
 * them, such as a red dot; whether it stands under the one before it, set in; whether it is the
 * chosen one; and where it leads, or what it does when it is picked.
 */
export type MenuEntry = { key: string; words: ReactNode; more?: ReactNode; mark?: ReactNode; under?: boolean; chosen: boolean } & ({ to: string } | { onPick: () => void });

/** The entries of an open list, in their order. */
const entriesIn = (list: HTMLElement | null): HTMLElement[] => [...(list?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];

/**
 * A menu: an edged button on the raised fill, as tall as the pills of the top row, with its words and an
 * arrow, and under it the list of its entries, which lies over what is below. A wide list lets an
 * entry take as many lines as its words need; a narrow one cuts them short on one line. The list
 * is never wider than the window less its insets, and where it would run out of the window at the
 * right it is moved in, so far as it would run out.
 *
 * A screen reader hears a menu button and a menu, each entry a choice of one, the chosen one
 * checked. By the keys: Enter, Space or the down arrow on the button opens the list and puts the
 * focus on the chosen entry, or on the first; the up and down arrows move through the entries,
 * Home and End go to the ends; Enter or Space picks one. Escape closes the list and gives the
 * focus back to the button, and closes nothing else; Tab closes it and goes on from the button.
 * A click outside closes it too, and so does a pick, which gives the focus back to the button.
 *
 * `label` names the list; `name` names the button where its words do not say what it opens.
 */
export function Menu({ label, name, words, title, wide, disabled, entries }: { label: string; name?: string; words: ReactNode; title?: string | undefined; wide?: boolean; disabled?: boolean; entries: readonly MenuEntry[] }) {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // Set where the keys open the list, so that the focus goes into it once it is drawn.
  const into = useRef(false);
  const id = useId();

  /** Puts the focus on the chosen entry of the open list, or on the first. */
  const focusChosen = () => {
    const all = entriesIn(list.current);
    (all.find((entry) => entry.getAttribute('aria-checked') === 'true') ?? all[0])?.focus();
  };
  /** Closes the list and gives the focus back to the button. */
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    if (into.current) {
      into.current = false;
      focusChosen();
    }
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && !holder.current?.contains(event.target)) setOpen(false);
    };
    // Caught before the page hears it, as the panel of the diagram does, and kept from it.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      event.preventDefault();
      close();
    };
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  // Before the list is drawn, and again as the window changes: moved in by as much as it runs out at
  // the right, no further than the inset at the left.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const at = list.current;
      if (at === null) return;
      at.style.left = '';
      const inset = parseFloat(getComputedStyle(at).getPropertyValue('--sidebar-inset')) || 0;
      const box = at.getBoundingClientRect();
      const over = box.right - (document.documentElement.clientWidth - inset);
      if (over > 0) at.style.left = `${-Math.min(over, Math.max(0, box.left - inset))}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  return (
    <div
      className="menu"
      ref={holder}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Button
        ref={button}
        look="edged"
        className="raised menu-button"
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={title}
        disabled={disabled}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          if (open) focusChosen();
          else {
            into.current = true;
            setOpen(true);
          }
        }}
      >
        <span>{words}</span>
        <ChevronDown aria-hidden="true" />
      </Button>
      {open && (
        <div
          id={id}
          ref={list}
          className={join('menu-list', wide === true && 'menu-list-wide')}
          role="menu"
          aria-label={label}
          onKeyDown={(event) => {
            const all = entriesIn(list.current);
            const at = all.indexOf(event.target as HTMLElement);
            if (event.key === 'Tab') {
              // The focus goes back to the button, and the browser takes it on from there.
              button.current?.focus();
              setOpen(false);
              return;
            }
            if (event.key === ' ' && event.target instanceof HTMLAnchorElement) {
              // Space picks a link, as it does a button.
              event.preventDefault();
              event.target.click();
              return;
            }
            const to = event.key === 'ArrowDown' ? (at + 1) % all.length : event.key === 'ArrowUp' ? (at - 1 + all.length) % all.length : event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : undefined;
            if (to === undefined) return;
            event.preventDefault();
            all[to]?.focus();
          }}
        >
          {entries.map((entry) => {
            const inside = (
              <>
                <span className="menu-tick">{entry.chosen && <Check aria-hidden="true" />}</span>
                <span className="menu-words">
                  <span className="menu-name">{entry.words}</span>
                  {entry.more !== undefined && <span className="menu-more">{entry.more}</span>}
                </span>
                {entry.mark}
              </>
            );
            const shared = { role: 'menuitemradio', 'aria-checked': entry.chosen, tabIndex: -1, className: join('menu-entry', entry.under === true && 'menu-entry-under') };
            return 'to' in entry ? (
              <Link key={entry.key} to={entry.to} {...shared} onClick={close}>
                {inside}
              </Link>
            ) : (
              <button
                key={entry.key}
                type="button"
                {...shared}
                onClick={() => {
                  close();
                  entry.onPick();
                }}
              >
                {inside}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** A choice of the menu of focus: its words, its address, whether it stands under the one before it, set in, and whether it is the current one. */
export type FocusOption = { key: string; name: string; to: string; under: boolean; chosen: boolean };

/**
 * The menu of focus: a menu whose button names the current choice and whose entries are the
 * choices, each a link to its address; one that stands under another is set in.
 */
export function FocusMenu({ options }: { options: readonly FocusOption[] }) {
  const current = options.find((option) => option.chosen);
  return (
    <Menu
      label="Focus"
      name={current !== undefined ? `Focus: ${current.name}` : 'Focus'}
      words={current?.name}
      title={current?.name}
      entries={options.map((option) => ({ key: option.key, words: option.name, to: option.to, under: option.under, chosen: option.chosen }))}
    />
  );
}
