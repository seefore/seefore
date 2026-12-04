// The frame: the window every page stands in. The fade at the top and the link to skip to the
// page; the sidebar with the wordmark and the model's name, its navigation, an entry of it with its
// icon, lit where one is on its page or under it, and the dot it may hold; the place a page takes
// there in the place of the navigation, as a scenario with its steps, and the entries of a page
// that has pages of its own, as a change, with the way back; the way out to a website, where the
// page stands on one; and beside the sidebar the top row,
// with the group of back and forward and the place for crumbs, over the page. In a window narrower
// than FOLD the sidebar is folded away, and a button at the head of the top row opens it over the
// page, as a drawer.
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import type { ReactNode, Ref } from 'react';
import { ChevronLeft, ChevronRight, House, PanelLeft } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, useMatch } from 'react-router-dom';
import { Button, ButtonLink, Pill } from './buttons.tsx';
import { join } from './classes.ts';

/** The id of the page, where the link to skip leads. */
const MAIN = 'main-content';
/** The id of the sidebar, which the button that opens it names. */
const SIDEBAR = 'sidebar';

/**
 * The width of the window, in points, under which the sidebar is folded away and the page takes
 * the whole width. At this width and wider every top row fits beside the sidebar, with the longest
 * name the menu of focus shows, and the diagram of a scenario keeps some 200 points beside an
 * open side panel; narrower, the one would be cut short and the other squeezed.
 */
export const FOLD = 1000;

/** The window narrower than FOLD, as a query; and a watch on it, told each time the answer changes. */
const NARROW = `(width < ${FOLD}px)`;
const watchNarrow = (changed: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** Whether the window is narrower than FOLD, so that the sidebar is folded away; kept as the window changes. */
export function useFolded(): boolean {
  return useSyncExternalStore(watchNarrow, () => window.matchMedia(NARROW).matches);
}

/**
 * The window, which holds the rest of the frame. Where `side` is given, a page takes the sidebar
 * in the place of the navigation: while a scenario is read, with its `steps`, the sidebar is
 * wider; a change puts its `entries` there. Where `folded`, in a narrow window, the sidebar is
 * folded away and the page takes the whole width.
 */
export function AppShell({ side, folded, children }: { side?: 'steps' | 'entries' | undefined; folded?: boolean; children: ReactNode }) {
  return <div className={join('app-shell', side !== undefined && 'app-shell-side', side === 'steps' && 'app-shell-reading', folded === true && 'app-shell-folded')}>{children}</div>;
}

/** The fade at the top of the window, under the top row, which the page scrolls away under. */
export function AppFade() {
  return <div className="app-fade" aria-hidden="true" />;
}

/**
 * The link to skip to the page, out of sight until a key brings it the focus; then on the fill of
 * where one stands. It cannot be reached while it is `inert`, as the page is while the drawer is
 * open over it.
 */
export function SkipLink({ inert }: { inert?: boolean }) {
  return (
    <a className="skip-link" href={`#${MAIN}`} inert={inert}>
      Skip to content
    </a>
  );
}

/** The sidebar folded away, in a narrow window: whether it is open over the page, and what closes it. */
export type Drawer = { open: boolean; onClose: () => void };

/**
 * The sidebar, floating in the window: the wordmark and the model's name, then what it holds.
 *
 * Where `drawer` is given, in a narrow window, it is folded away and not drawn; open, it is drawn
 * over the page at the left, as a drawer, with the page dimmed behind it. Then the focus goes into
 * it, onto the entry or the step one is on, else onto the first thing in it; and it closes on
 * Escape, which closes nothing else, on a click beside it, and when a link or a button in it is
 * picked, as an entry or a step is.
 */
export function Sidebar({ home, project, drawer, children }: { home: string; project?: string | undefined; drawer?: Drawer | undefined; children: ReactNode }) {
  const aside = useRef<HTMLElement>(null);
  const open = drawer?.open === true;
  const onClose = drawer?.onClose;

  useEffect(() => {
    if (!open) return;
    const at = aside.current;
    (at?.querySelector<HTMLElement>('[aria-current]') ?? at?.querySelector<HTMLElement>('a[href], button:not(:disabled)'))?.focus();
  }, [open]);

  useEffect(() => {
    const at = aside.current;
    if (!open || onClose === undefined || at === null) return;
    // Caught before the page hears it, as a menu does, and kept from it.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      event.preventDefault();
      onClose();
    };
    // Heard on the sidebar itself, not through React: the steps a page puts in it are React's
    // children of the page, and React carries a click on them up to the page, not to the sidebar.
    const picked = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href], button:not(:disabled)') !== null) onClose();
    };
    window.addEventListener('keydown', escape, true);
    at.addEventListener('click', picked);
    return () => {
      window.removeEventListener('keydown', escape, true);
      at.removeEventListener('click', picked);
    };
  }, [open, onClose]);

  return (
    <>
      {open && <div className="sidebar-scrim" aria-hidden="true" onClick={onClose} />}
      <aside
        id={SIDEBAR}
        ref={aside}
        className={join('desktop-sidebar', drawer !== undefined && (open ? 'sidebar-drawer' : 'sidebar-folded'))}
      >
        <Brand home={home} project={project} />
        {children}
      </aside>
    </>
  );
}

/**
 * The button that opens the sidebar where it is folded away, in a narrow window: an icon alone in
 * a pill, first in the top row. Its name says what it opens, the sidebar or, on the page
 * of a scenario, the steps; a screen reader hears whether it is open. Where `dot` is given, as the
 * dot an entry of the navigation holds, it stands at the corner of the icon, and a screen reader
 * hears its name after the button's.
 */
export function DrawerButton({ opens, open, dot, onClick, ref }: { opens: 'sidebar' | 'steps'; open: boolean; dot?: ReactNode; onClick: () => void; ref?: Ref<HTMLButtonElement> }) {
  const told = useId();
  const marked = dot !== undefined && dot !== null && dot !== false;
  return (
    <Pill>
      <Button ref={ref} size="icon" className="drawer-button" aria-label={`Open the ${opens}`} aria-expanded={open} aria-controls={SIDEBAR} aria-describedby={marked ? told : undefined} onClick={onClick}>
        <PanelLeft aria-hidden="true" />
        {marked && (
          <span id={told} className="drawer-dot">
            {dot}
          </span>
        )}
      </Button>
    </Pill>
  );
}

/** The tool's wordmark, a link home, with the model's name beside it once the model is read. */
export function Brand({ home, project }: { home: string; project?: string | undefined }) {
  return (
    <div className="brand-row">
      <Link className="brand" to={home}>
        <span>
          seefore<span className="brand-dot">.</span>
        </span>
      </Link>
      {project !== undefined && (
        <span className="brand-project" title={project}>
          {project}
        </span>
      )}
    </div>
  );
}

/** The navigation of the sidebar: its entries, one under another. */
export function Navigation({ children }: { children: ReactNode }) {
  return (
    <nav aria-label="Main navigation" className="sidebar-navigation">
      {children}
    </nav>
  );
}

/**
 * An entry of the sidebar: the icon and the name of a page, a link to it, lit while one is on it
 * or under it, and the dot given after the name, at the end of the row. It is lit in three ways:
 * by its own address; by an address under its own, unless `end`; and by `lit`, where the page
 * belongs under it by other means, as Features on the page of a scenario, or Models on each of its
 * tabs, which are a list of pages. To a screen reader the entry whose address is the page says it
 * is the page; one lit in another way says it is current, as what the page belongs under. The two
 * look the same.
 */
export function NavEntry({ to, icon: Icon, title, end, lit, dot }: { to: string; icon: LucideIcon; title: string; end?: boolean; lit?: boolean; dot?: ReactNode }) {
  const here = useMatch({ path: to, end: true }) !== null;
  const under = useMatch({ path: to, end: end === true }) !== null;
  const on = here || under || lit === true;
  return (
    <Link to={to} className={join('nav-link', on && 'active')} aria-current={here ? 'page' : on ? 'true' : undefined}>
      <Icon />
      <span className="nav-text">{title}</span>
      {dot}
    </Link>
  );
}

/** The dot an entry may hold, a mark of a state with a name a screen reader hears: red where a rule is broken, else yellow. It stands where the row puts it. */
export function NavDot({ state, name }: { state: 'broken' | 'not-judged'; name: string }) {
  return <span className={`nav-dot nav-dot-${state}`} role="img" aria-label={name} />;
}

/**
 * The place in the sidebar, under the name, that a page fills in the place of the navigation: the
 * page of a scenario with its steps, a page of a change with its entries. It is as wide as the
 * sidebar, and what fills it keeps its own room at the sides.
 */
export function SidePlace({ ref }: { ref: Ref<HTMLDivElement> }) {
  return <div className="sidebar-slot" ref={ref} />;
}

/** An entry of SideNavigation: the address of a page, its icon and its name, and whether it is lit by a page that belongs under it. */
export type SideEntry = { to: string; icon: LucideIcon; title: string; lit?: boolean };

/**
 * What a page that has pages of its own, as a change, puts in the place of the navigation: its
 * name, whole, at the head, over a hairline; its pages, each an entry as those of the navigation
 * are, the one it is on lit; and at the foot, over a hairline, the way back to the list it is in.
 */
export function SideNavigation({ title, label, entries, back }: { title: string; label: string; entries: readonly SideEntry[]; back: { to: string; title: string } }) {
  return (
    <>
      <div className="sidebar-head">
        <p className="sidebar-title">{title}</p>
      </div>
      <nav aria-label={label} className="sidebar-navigation side-navigation">
        {entries.map(({ to, icon, title: name, lit }) => (
          <NavEntry key={to} to={to} end icon={icon} title={name} lit={lit} />
        ))}
      </nav>
      <SideBack to={back.to} title={`Back to ${back.title}`} />
    </>
  );
}

/** The way back at the foot of what fills the sidebar's place, over a hairline: an entry as those of the navigation are. */
export function SideBack({ to, title }: { to: string; title: string }) {
  return (
    <div className="side-back">
      <NavEntry to={to} end icon={ChevronLeft} title={title} />
    </div>
  );
}

/**
 * The way out at the foot of the navigation, over a hairline, where the page stands on a website:
 * it looks as the way back does, and is a plain link, since it leaves the page.
 */
export function SideOut({ to, title }: { to: string; title: string }) {
  return (
    <div className="side-back">
      <a href={to} className="nav-link">
        <ChevronLeft />
        <span className="nav-text">{title}</span>
      </a>
    </div>
  );
}

/** What stands beside the sidebar: the top row over the page. It cannot be used while it is `inert`, as while the drawer is open over it. */
export function AppInset({ inert, children }: { inert?: boolean; children: ReactNode }) {
  return (
    <div className="app-inset" inert={inert}>
      {children}
    </div>
  );
}

/** The top row, on the fade: what it holds stands in a line. */
export function TopRow({ children }: { children: ReactNode }) {
  return <header className="top-header">{children}</header>;
}

/**
 * Back and forward in a pill at the head of the top row; where `home` is given, as on the page of
 * a scenario or of a change, whose sidebar has no navigation, a home button and a divider before
 * them. Each arrow cannot be used where there is nowhere to go its way.
 */
export function HistoryGroup({ home, canGoBack, canGoForward, onBack, onForward }: { home?: string | undefined; canGoBack: boolean; canGoForward: boolean; onBack: () => void; onForward: () => void }) {
  return (
    <Pill aria-label="Page history">
      {home !== undefined && (
        <>
          <ButtonLink to={home} size="icon" aria-label="Home">
            <House />
          </ButtonLink>
          <HistoryDivider />
        </>
      )}
      <Button size="icon" aria-label="Go back" disabled={!canGoBack} onClick={onBack}>
        <ChevronLeft />
      </Button>
      <Button size="icon" aria-label="Go forward" disabled={!canGoForward} onClick={onForward}>
        <ChevronRight />
      </Button>
    </Pill>
  );
}

/** The hairline between the home button and the arrows. */
export function HistoryDivider() {
  return <span className="history-divider" aria-hidden="true" />;
}

/** The place in the top row, after the arrows, that the page of one record fills with its crumbs. */
export function CrumbsPlace({ ref }: { ref: Ref<HTMLDivElement> }) {
  return <div className="header-slot" ref={ref} />;
}

/** The page under the top row, where the link to skip leads. It takes the focus when something on it that cannot hold it is clicked. */
export function PageMain({ children }: { children: ReactNode }) {
  return (
    <main id={MAIN} tabIndex={-1} className="page-content">
      {children}
    </main>
  );
}
