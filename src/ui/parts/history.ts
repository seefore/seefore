import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** Leave the router's own state and stack intact. An event can finish after navigation. */
export function saveEntry(entry: string, value: Record<string, unknown>) {
  const state = window.history.state;
  if ((state?.key ?? 'default') !== entry) return;
  try {
    window.history.replaceState({ ...state, ...value }, '');
  } catch (error) {
    // Browsers can rate-limit replaceState. Navigation must still work.
    if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
  }
}

/** The containing article is keyed by location. Each visit owns its disclosures and traces. */
export function useEntryValue<T extends boolean | number | undefined>(name: string, initial: T) {
  const { key } = useLocation();
  const [value, set] = useState<T>(() => window.history.state?.reading?.[name] ?? initial);
  return [value, (next: T) => {
    set(next);
    saveEntry(key, { reading: { ...window.history.state?.reading, [name]: next } });
  }] as const;
}

type Origin = { href: string; index: number; top: number; expanded: number[] };

/** Restore after the disclosures have mounted. Repeated links to the same URL
 * are common in Review and Problems. The diagram keeps its own focus and viewport. */
export function usePageHistory(ready: boolean) {
  const { key, hash } = useLocation();
  const action = useNavigationType();
  useLayoutEffect(() => {
    if (!ready) return;
    const main = document.querySelector('main');
    if (!main) return;
    const links = (href: string) => Array.from(main.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(a => a.href === href);
    const details = () => Array.from(main.querySelectorAll('details'));
    function leaving(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.closest('.field-page') || link.target === '_blank') return;
      const expanded = details().flatMap((element, index) => element.open ? [index] : []);
      saveEntry(key, { origin: { href: link.href, index: links(link.href).indexOf(link), top: window.scrollY, expanded } satisfies Origin });
    }
    main.addEventListener('click', leaving, true);
    // On history traversal the browser may still focus a native fragment
    // after popstate. Wait for that before restoring the specific link.
    const origin: Origin | undefined = window.history.state?.origin;
    const step = window.history.state?.stepOrigin;
    if (origin) details().forEach((detail, index) => { detail.open = origin.expanded.includes(index); });
    const restore = () => {
      // The Steps drawer is closed on return. Focus its opener in that case.
      if ((step === 'end' || Number.isInteger(step)) && !window.history.state?.architecture?.selection) {
        const row = document.querySelector<HTMLElement>(`.journey-steps button[data-position="${step}"]:enabled`);
        if (row) {
          const target = row.getClientRects().length ? row : document.querySelector<HTMLElement>('.drawer-button');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'nearest' });
          return;
        }
      }
      if (origin) {
        const link = links(origin.href)[origin.index];
        if (link) {
          link.focus({ preventScroll: true });
          window.scrollTo(0, origin.top);
          link.scrollIntoView({ block: 'nearest' });
          return;
        }
      }
      const target = hash && main.querySelector<HTMLElement>('[data-arrival]');
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'center' });
      } else if (action === 'PUSH' && !hash) window.scrollTo(0, 0);
    };
    const frame = action === 'POP' ? requestAnimationFrame(restore) : undefined;
    if (frame === undefined) restore();
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      main.removeEventListener('click', leaving, true);
    };
  }, [ready, key, hash, action]);
}
