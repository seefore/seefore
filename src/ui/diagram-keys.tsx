import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, RefObject } from 'react';
import type { ReactFlowInstance } from '@xyflow/react';
import type { View } from '../model/view.ts';

type Target = HTMLElement | SVGGElement;
const boxes = '.react-flow__node-box, .react-flow__node-frame';
const parts = boxes + ', .diagram-group, .diagram-row';
const line = '.react-flow__edge';
const all = parts + ', ' + line;

function target(at: EventTarget | null): at is Target {
  return (at instanceof HTMLElement || at instanceof SVGGElement) && at.matches(all);
}

// The field has one Tab stop. Keep the actual box or SVG line focused so
// the browser announces its name and Tab can leave the drawing in one step.
function tabStop(field: HTMLElement, next: Target) {
  for (const element of field.querySelectorAll<Target>(all)) {
    if (element.tabIndex === 0 && element !== next) element.tabIndex = -1;
  }
  next.tabIndex = 0;
}

function cycle<T>(options: T[], from: T, by: number): T {
  return options[(options.indexOf(from) + by + options.length) % options.length];
}

type Options = {
  field: RefObject<HTMLDivElement | null>;
  flow: Pick<ReactFlowInstance, 'getViewport' | 'setViewport'> | undefined;
  view: View;
  picked?: string;
  initialKeyboardBox?: string;
  onPick: (id?: string, keyboardBox?: string) => void;
  onRow?: (key: string) => void;
  panel: boolean;
  action: 'Inspect' | 'Select';
};

export function useDiagramKeys({ field, flow, view, picked, initialKeyboardBox, onPick, onRow, panel, action }: Options) {
  const hint = useId();
  const [active, setActive] = useState<Target>();
  const anchor = useRef<string | undefined>(undefined);
  const search = useRef({ text: '', time: 0 });
  const opener = useRef<Target | undefined>(undefined);
  const entering = useRef(false);
  const returning = useRef(initialKeyboardBox);

  useLayoutEffect(() => {
    const root = field.current;
    if (!root || !flow) return;
    function ready(root: HTMLElement) {
      const elements = [...root.querySelectorAll<Target>(all)];
      // A switch between portrait and landscape replaces the whole drawing.
      // Match the exact box, line, group or row in the new layout.
      const replacement = ({ dataset: { id, group, item } }: Target) => elements.find(el =>
        el.dataset.id === id && el.dataset.group === group && el.dataset.item === item);
      if (opener.current && !opener.current.isConnected) opener.current = replacement(opener.current);
      if (active && !active.isConnected) {
        const current = replacement(active);
        if (current && document.activeElement === document.body) {
          current.focus({ preventScroll: true });
          return;
        }
        setActive(undefined);
      }
      // On browser Back, restore the link and the end of the line the reader
      // came from. A record can have several boxes in the same drawing.
      const origin = returning.current;
      if (origin && picked) {
        const previous = elements.find(el => el.matches(line) && el.dataset.id === picked) ??
          elements.find(el => el.dataset.group === picked) ?? elements.find(el => el.dataset.id === origin);
        const link = root.parentElement?.querySelector<HTMLElement>('.graph-inspector .panel-open');
        if (previous && link) {
          returning.current = undefined;
          anchor.current = origin;
          opener.current = previous;
          tabStop(root, previous);
          if (document.activeElement?.matches('body, main, .journey-bar, .graph-inspector')) {
            link.focus({ preventScroll: true });
            link.scrollIntoView({ block: 'nearest' });
          }
          return;
        }
      }
      const first = opener.current ?? elements.find(el => el.tabIndex === 0 && el.dataset.id !== undefined) ??
        elements.find(el => picked && el.dataset.id === picked) ?? elements.find(el => el.matches(boxes));
      if (first) tabStop(root, first);
    }
    // React Flow may call onInit before its SVG layer exists. Wait for
    // the lines when restoring a keyboard location on a fresh drawing.
    if (!view.arrows.length || root.querySelector(line) || !(active || opener.current || returning.current)) {
      return ready(root);
    }
    const watch = new MutationObserver(() => {
      if (!root.querySelector(line)) return;
      watch.disconnect();
      ready(root);
    });
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [field, flow, view]);

  // Focus the inspector after the keyboard has opened it. Closing it returns
  // to the exact occurrence that opened it, including a line or a store row.
  useLayoutEffect(() => {
    const root = field.current;
    if (!root) return;
    if (entering.current) {
      entering.current = false;
      const frame = root.parentElement?.querySelector<HTMLElement>('.side-panel');
      if (frame) frame.focus({ preventScroll: true });
    }
    if (!panel && opener.current) {
      if (document.activeElement === document.body && opener.current.isConnected) opener.current.focus({ preventScroll: true });
      opener.current = undefined;
    }
  });

  function onFocusCapture(event: FocusEvent) {
    const at = event.target;
    if (!target(at) || !field.current || !at.matches(':focus-visible')) return;
    tabStop(field.current, at);
    if (!at.matches(line)) anchor.current = at.closest<HTMLElement>('.react-flow__node')?.dataset.id;
    setActive(at);
  }

  function onKeyDownCapture(event: KeyboardEvent) {
    const at = event.target;
    const root = field.current;
    if (!root || !target(at) || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const key = event.key;
    if (key === 'Tab') return;
    if (key === 'Escape') {
      // Inline review drawings have a selection without an inspector.
      if (action === 'Select' && picked !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        onPick();
      }
      return;
    }
    const typing = key.length === 1 && key !== ' ';
    if (!typing && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' '].includes(key)) return;
    if (!active) setActive(at);
    event.preventDefault();
    event.stopPropagation();
    if (!typing) search.current.text = '';

    const edge = view.arrows.find(arrow => arrow.id === at.dataset.id);
    const origin = edge && (edge.to === anchor.current ? edge.to : edge.from);
    if (key === 'Enter' || key === ' ') {
      if (event.repeat) return;
      if (action === 'Inspect') {
        opener.current = at;
        entering.current = true;
      }
      const { id, item, group } = at.dataset;
      if (item !== undefined) onRow?.(item);
      else onPick(group ?? id, origin ?? at.closest<HTMLElement>('.react-flow__node')?.dataset.id);
      return;
    }

    const order = [...root.querySelectorAll<Target>(parts)];
    const part = origin ? order.find(el => el.dataset.id === origin) ?? at : at;
    let next: Target | undefined;
    if (typing) {
      const letter = key.toLowerCase();
      const last = search.current;
      const prefix = event.timeStamp - last.time < 900 ? last.text : '';
      const offset = order.indexOf(part) + 1;
      const from = [...order.slice(offset), ...order.slice(0, offset)];
      const find = (text: string) => from.find(el => el.ariaLabel?.toLowerCase().startsWith(text));
      next = prefix && part.ariaLabel?.toLowerCase().startsWith(prefix + letter) ? part : find(prefix + letter);
      search.current = { text: next ? prefix + letter : letter, time: event.timeStamp };
      next ??= find(letter);
    } else if (key === 'Home' || key === 'End') {
      next = key === 'Home' ? order[0] : order.at(-1);
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      next = cycle<Target>(order, part, key === 'ArrowRight' ? 1 : -1);
    } else {
      const box = part.closest<HTMLElement>('.react-flow__node');
      if (!box) return;
      // A highlighted line may be painted last. Keep the model's order.
      const drawn = new Map([...root.querySelectorAll<SVGGElement>(line)].map(el => [el.dataset.id, el]));
      const lines = view.arrows.filter(a => a.from === box.dataset.id || a.to === box.dataset.id)
        .flatMap(a => drawn.get(a.id) ?? []);
      next = cycle<Target>([box, ...lines], at === part ? box : at, key === 'ArrowDown' ? 1 : -1);
    }
    next?.focus({ preventScroll: true });
  }

  // At a manual zoom level the next item may be outside the visible field.
  // Pan the shortest distance needed without changing the reader's zoom.
  useLayoutEffect(() => {
    const root = field.current;
    if (!active || !flow || !root || !root.contains(active)) return;
    const bounds = root.getBoundingClientRect();
    const rect = (active.querySelector('.architecture-boundary .architecture-node-heading') ?? active).getBoundingClientRect();
    const guide = root.querySelector('.diagram-keys')?.getBoundingClientRect();
    const inspector = root.parentElement?.querySelector('.side-panel');
    const sheet = inspector?.classList.contains('side-panel-sheet');
    const room = inspector?.getBoundingClientRect();
    const right = room && !sheet ? room.left : bounds.right;
    const bottom = Math.min(guide?.top ?? bounds.bottom, room && sheet ? room.top : bounds.bottom);
    const move = (a: number, b: number, start: number, end: number) =>
      b - a > end - start ? (start + end - a - b) / 2 : Math.max(0, start - a) + Math.min(0, end - b);
    const dx = move(rect.left, rect.right, bounds.left + 12, right - 12);
    const dy = move(rect.top, rect.bottom, bounds.top + 12, bottom - 12);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    const { x, y, zoom } = flow.getViewport();
    void flow.setViewport({ x: x + dx, y: y + dy, zoom });
  }, [active, flow, field]);

  const help = 'Left and right move through parts. Up and down cycle through connections. Type a name to jump to a part. ' +
    (action === 'Inspect' ? 'Enter inspects. Escape closes the panel.' : 'Enter selects. Escape clears the selection.');
  return {
    hint,
    active,
    events: {
      onFocusCapture,
      onKeyDownCapture,
      onBlurCapture: () => setActive(undefined),
      // Real mouse movement takes over without moving the keyboard's Tab stop.
      onMouseMoveCapture: (event: React.MouseEvent) => {
        if (active && (event.movementX || event.movementY)) setActive(undefined);
      },
      // Clicking an already focused box otherwise keeps its keyboard ring.
      onPointerDownCapture: () => active?.blur(),
    },
    guide: <>
      <span className="unseen" id={hint}>{help}</span>
      {active && <div className="diagram-keys" aria-hidden="true">
        <strong>{active.dataset.caption ?? active.getAttribute('aria-label')}</strong>
        <span><span>← → Parts</span><span>↑ ↓ Connections</span><span>Enter {action}</span></span>
      </div>}
    </>,
  };
}
