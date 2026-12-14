/**
 * Move focus for links such as Skip to content without replacing the fragment. It can hold
 * a long replay in the local viewer or the whole route in a static demo. Call once at startup.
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
