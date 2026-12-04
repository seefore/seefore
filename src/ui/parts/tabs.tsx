// Tabs: a row of links in a navigation with a name, the current one lit. One part with two looks:
// pill, in the top row, as the choice of depth on the diagram; and segmented, at the head of a
// page, as the tabs of Models.
import { Link } from 'react-router-dom';

/** A tab: its address and its words. */
export type Tab = { to: string; title: string };

/**
 * Tabs, each a link, in a navigation that `label` names. `current` is the address of the tab that
 * is lit, which alone says to a screen reader that it is the page; where it names none, none is.
 * The look `pill` is the pill a Pill is; `segmented` is one segmented
 * control on a tint.
 */
export function Tabs({ label, look, tabs, current }: { label: string; look: 'pill' | 'segmented'; tabs: readonly Tab[]; current?: string | undefined }) {
  return (
    <nav className={look === 'pill' ? 'pill tabs-pill' : 'tabs-segmented'} aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} aria-current={tab.to === current ? 'page' : undefined}>
          {tab.title}
        </Link>
      ))}
    </nav>
  );
}
