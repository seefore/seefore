// For a page that is opened as plain files, with no command behind it: its router keeps the page
// after the `#` of the address, so that every page has the one file to load.

/**
 * A link to a place on the page, as the link to skip to it, names the place after the `#`, where
 * such a router keeps the page: the link moves the focus to the place instead, and the address
 * keeps its page. Call it once, before the page is drawn.
 */
export function keepPlaceLinks(): void {
  document.addEventListener(
    'click',
    (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]:not([href^="#/"])') : null;
      const place = link !== null ? document.getElementById(decodeURIComponent((link.getAttribute('href') ?? '').slice(1))) : null;
      if (place === null) return;
      event.preventDefault();
      place.focus();
    },
    true,
  );
}
