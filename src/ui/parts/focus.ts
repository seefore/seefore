// Focus kept: where the button that had the focus goes from the page, or is switched off, the
// focus falls to the page, and a person at the keyboard must find their place again from the top.
// These two put it where the reader is: on what replaced the thing they used, or back on what
// opened it.
import { useEffect } from 'react';
import type { RefObject } from 'react';

/** What last took the focus, by the keys or by the pointer. It is kept after it has gone from the page. */
let held: Element | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (event) => {
    held = event.target instanceof Element ? event.target : null;
  });
}

/** Whether a thing can hold the focus still: it is in the page, and is no button that is switched off. */
const holds = (thing: Element): boolean => thing.isConnected && !(thing instanceof HTMLButtonElement && thing.disabled);

/**
 * Whether the focus fell to the page because what had it is gone, or cannot be used any more. Not
 * so where the reader put it there, or never put it anywhere. A button that was just switched off
 * has the focus for a moment still, and then loses it: that counts as fallen already.
 */
const fell = (): boolean => {
  const at = document.activeElement;
  if (at !== null && at !== document.body) return !holds(at);
  return held !== null && !holds(held);
};

/**
 * Keeps the focus in a part of the page whose content is replaced, as the bar of a scenario from
 * step to step and the side panel from one thing to another: after each change of `at`, where the
 * focus fell to the page, it is put on the part itself, which `ref` names and which takes the
 * focus by script alone (`tabIndex` -1). The next Tab goes on from there.
 */
export function useFocusKept(ref: RefObject<HTMLElement | null>, at: unknown): void {
  useEffect(() => {
    if (fell()) ref.current?.focus({ preventScroll: true });
  }, [ref, at]);
}

/**
 * Gives the focus back when a thing that opened over the page goes, as the side panel: where the
 * focus fell to the page with it, it is put on what had it when the thing opened, or, where that
 * is gone, on the content of the page.
 */
export function useFocusBack(): void {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    return () => {
      if (!fell()) return;
      const back = opener !== null && holds(opener) ? opener : document.querySelector<HTMLElement>('main');
      back?.focus({ preventScroll: true });
    };
  }, []);
}
