// Titles and crumbs: the page's title in the browser, the large title a list opens with, the title
// row of one record, and the way back in the top bar.
import { Fragment, useEffect } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

/** The page's title in the browser: "Models · seefore". */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · seefore`;
  }, [title]);
}

/** The title of a page that shows none, as the diagram: for a screen reader alone, so that every page has one. */
export function UnseenTitle({ children }: { children: ReactNode }) {
  return <h1 className="unseen">{children}</h1>;
}

/** The 34px title a list opens with. */
export function LargeTitle({ children }: { children: ReactNode }) {
  return <h1 className="large-title">{children}</h1>;
}

/**
 * A record's title row: the tile of its kind, small, beside the first line of its name, which is
 * set at the size of a title; then its marks, after the last word of the name where it wraps.
 */
export function TitleRow({ tile, title, marks }: { tile: ReactNode; title: ReactNode; marks?: ReactNode }) {
  return (
    <header className="record-title">
      <span className="record-tile">{tile}</span>
      <div className="record-heading">
        <h1 className="record-name">{title}</h1>
        {marks !== undefined && <span className="record-marks">{marks}</span>}
      </div>
    </header>
  );
}

/** The way back, in the top bar: each step a link, the page itself last. */
export function Crumbs({ into, trail, here }: { into: HTMLElement | null; trail: readonly { to: string; title: string }[]; here: string }) {
  if (into === null) return null;
  return createPortal(
    <nav aria-label="Breadcrumb" className="breadcrumb">
      {trail.map((step) => (
        <Fragment key={step.to}>
          <Link to={step.to}>{step.title}</Link>
          <span className="breadcrumb-gap" aria-hidden="true">
            /
          </span>
        </Fragment>
      ))}
      <span className="breadcrumb-here" aria-current="page">
        {here}
      </span>
    </nav>,
    into,
  );
}
