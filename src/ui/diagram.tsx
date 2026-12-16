import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react';
import { Background, BaseEdge, ControlButton, Controls, getViewportForBounds, Handle, MarkerType, Position, ReactFlow, useReactFlow, useViewportStore } from '@xyflow/react';
import type { Edge, EdgeProps, Node, NodeProps, ReactFlowInstance, Viewport } from '@xyflow/react';
import { Scan } from 'lucide-react';
import type { ElkPoint } from 'elkjs/lib/elk-api.js';
import { litBy, recordOf } from '../model/view.ts';
import type { Box, Depth, View } from '../model/view.ts';
import { useDiagramKeys } from './diagram-keys.tsx';
import { engine } from './elk.ts';
import { keeper, nearestRoute } from './layout.ts';
import type { Band } from './layout.ts';
import { FrameBox, ThingBox, ZoneBand } from './parts/boxes.tsx';
import { Button } from './parts/buttons.tsx';
import type { Row } from './parts/boxes.tsx';
import { CanvasCaption, CanvasEmpty, LineHalo, MouseLabel } from './parts/field.tsx';
import { KIND, typeWords } from './parts/kinds.tsx';
import { CanvasFrame } from './parts/panels.tsx';
import { PANEL_ROOM, SHEET_SHARE } from './parts/sidepanel.tsx';

type BoxNode = Node<{ box: Box; rows?: readonly Row[] }, 'box' | 'frame'>;
type BandNode = Node<{ band: Band }, 'band'>;
type RouteEdge = Edge<{ points: ElkPoint[] }, 'route'>;

// The compact caption can use arrows. The accessible name spells out direction.
function focusAttributes(hint: string, caption?: string) {
  return { tabIndex: -1, 'aria-describedby': hint, 'data-caption': caption };
}

/** The room a fitted diagram leaves at each edge of the field, in pixels. */
const FIT = { padding: 18, maxZoom: 1.15 };
/** How far out and how close the field goes. */
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 2;

/** The kind of a box in words: "External system", or "Store · database". */
export function kindWords(box: Pick<Box, 'kind' | 'external' | 'type'>): string {
  if (box.external) return `External ${(KIND[box.kind]?.word ?? box.kind).toLowerCase()}`;
  return typeWords(box.kind, box.type);
}

/** The points an arrow's line hangs on; React Flow needs them to draw an arrow at all. */
function Ends() {
  return (
    <>
      <Handle className="diagram-handle" type="target" position={Position.Left} isConnectable={false} />
      <Handle className="diagram-handle" type="source" position={Position.Right} isConnectable={false} />
    </>
  );
}

/** What the small stack on a closed box says, by the depth of the view that opens the box. */
const INSIDE: Partial<Record<Depth, string>> = { containers: 'Has containers inside', components: 'Has components inside' };

// The node types below are thin: each hands its part, from parts/boxes.tsx, the plain values of
// its box, and the points its lines hang on. React Flow wraps each in a node of its own, and the
// classes of what is picked and what fades go on that node, so diagram.css holds those marks.

/**
 * A box, with its rows on the page of a scenario. It is drawn again only when its box or its rows
 * change, not when its class does: `data-drawn` counts the times it is drawn, so that a test holds
 * it, since what it costs is seen in Safari, where none runs.
 */
const BoxCard = memo(function BoxCard({ data: { box, rows } }: NodeProps<BoxNode>) {
  const inside = box.opens !== undefined ? INSIDE[box.opens] : undefined;
  const drawn = useRef(0);
  drawn.current += 1;
  return <ThingBox id={box.id} kind={box.kind} name={box.name} badge={box.badge} words={kindWords(box)} inside={inside} rows={rows} drawn={drawn.current} ends={<Ends />} />;
});

/** An opened system or app, that holds its boxes. */
const FrameCard = memo(function FrameCard({ data: { box } }: NodeProps<BoxNode>) {
  return <FrameBox id={box.id} kind={box.kind} name={box.name} badge={box.badge} words={kindWords(box)} ends={<Ends />} />;
});

/** A zone at the Systems depth, behind its boxes. */
function BandCard({ data: { band } }: NodeProps<BandNode>) {
  return <ZoneBand title={band.title} />;
}

/**
 * An arrow along the route ELK gave it, on its halo, its head at the far end, and at the start too
 * when it goes both ways. React Flow draws the line itself and its heads, which diagram.css marks
 * when picked or not lit. It has no path to catch the mouse: the diagram finds the line the mouse
 * means.
 */
const RouteLine = memo(function RouteLine({ id, data, markerStart, markerEnd }: EdgeProps<RouteEdge>) {
  const points = data?.points ?? [];
  if (points.length < 2) return null;
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
  return (
    <>
      <LineHalo path={path} />
      <BaseEdge id={id} path={path} markerStart={markerStart} markerEnd={markerEnd} interactionWidth={0} />
    </>
  );
});

const nodeTypes = { box: BoxCard, frame: FrameCard, band: BandCard };
const HEAD = { type: MarkerType.ArrowClosed, color: 'var(--graph-edge)' };
/** Keep both arrowheads as bright as the highlighted or picked line. */
const LIT_HEAD = { type: MarkerType.ArrowClosed, color: 'var(--current)' };
/** The heads of a line that is not lit, in the subdued colour the theme gives such a line. */
const UNLIT_HEAD = { type: MarkerType.ArrowClosed, color: 'var(--graph-edge-unlit)' };
const edgeTypes = { route: RouteLine };

/**
 * Where the diagram keeps room free for a panel open over the field: at its right, as wide as the
 * side panel with its gap; or at its foot, for the sheet of a narrow window, the most the sheet can
 * take, a share of the field's height.
 */
export type Room = 'right' | 'foot';

// A shared component has one record and several drawn boxes. A keyboard
// return target can also be the end of a connection or a group badge.
export type PickSource = { instance?: string; keyboardBox?: string };
export type PickDiagram = (id?: string, source?: PickSource) => void;

/** The room a panel takes at the right of a field and at its foot, in pixels, for a field so tall. */
const roomOf = (room: Room | undefined, height: number): { right: number; bottom: number } => ({ right: room === 'right' ? PANEL_ROOM : 0, bottom: room === 'foot' ? height * SHEET_SHARE : 0 });

/** How the diagram is fitted to a field so tall: with the room a panel takes at its right or at its foot left out. */
const fitFor = (room: Room | undefined, height?: number) => {
  if (room === undefined) return FIT;
  const taken = roomOf(room, height ?? 0);
  // When the diagram changes orientation, React Flow measures the new field
  // after mount. Reserve the sheet's share even on that first Fit.
  const bottom = room === 'foot' && height === undefined ? `${100 * SHEET_SHARE}%` as const : FIT.padding + taken.bottom;
  return { ...FIT, padding: { top: FIT.padding, bottom, left: FIT.padding, right: FIT.padding + taken.right } };
};

/** The button in the zoom column that fits the whole diagram to the field, beside a panel that is open. */
function FitButton({ room }: { room: Room | undefined }) {
  const { fitView } = useReactFlow();
  const height = useViewportStore((state) => state.height);
  return (
    <ControlButton aria-label="Fit" title="Fit the diagram" onClick={() => void fitView(fitFor(room, height))}>
      <Scan />
    </ControlButton>
  );
}

/** How the field comes to a new place by itself: in a short glide, or at once when the system asks for less motion. */
const glide = (): { duration: number } => ({ duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : GLIDE });

/** How long the mouse rests on a box, a line or nothing before the highlight follows it, in milliseconds. */
const REST = 100;
/** The zoom below which the names on the boxes are too small to read, and the label says a box's name. */
const SMALL = 0.6;
/**
 * The lift of a bright line over the faded ones. React Flow lifts a line by the depth of the boxes
 * it joins, which are at most four frames deep, so a bright line lies over every faded one.
 */
const LIFT = 5;
/** The label stands this far right of and below the mouse, and this far inside the field's edge. */
const LABEL = { offset: 14, edge: 8 };
/** Radius on either side of a line in CSS pixels, independent of diagram zoom. */
const REACH = 12;
/** The zoom a double click on a box lands at, where its name can be read; one that is closer stays. */
const READ = 0.8;
/** How long the field takes to come to a new place by itself, in milliseconds. */
const GLIDE = 200;
/** How far inside the field's edge, and the edge of a panel over it, what is lit is kept, in pixels. */
const KEEP = 24;
/** A hand that slips fewer pixels than this between press and release has clicked, not dragged. */
const SLIP = 4;
/** The second click of a double click comes within this time of the first, in milliseconds, and no farther from it than this, in pixels. */
const TWICE = { within: 800, near: 8 };

/** Each orientation keeps its own layouts. Systems always use the same three bands. */
const wideLayouts = keeper();
const narrowLayouts = keeper(12, 'portrait');
const narrowGraph = () => window.matchMedia('(width < 640px)');
function watchWidth(changed: () => void) {
  const query = narrowGraph();
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

/** At a distance leave the space for the name. Zoom changes only the contents of a box. */
function ZoomDetail({ field }: { field: RefObject<HTMLDivElement | null> }) {
  const overview = useViewportStore(state => state.transform[2] < 0.68);
  useLayoutEffect(() => {
    const root = field.current;
    root?.classList.toggle('zoom-overview', overview);
    return () => root?.classList.remove('zoom-overview');
  }, [overview, field]);
  return null;
}

/** What the mouse means where it is: a row of a store's box, by its key; a box; a line within its reach; a frame; or the field with nothing on it. */
type Meant = { kind: 'box' | 'line' | 'frame'; id: string } | { kind: 'row'; id: string; box: string } | { kind: 'field' };

/**
 * One object for each node or line and each look of it, made once: a change of focus gives a new
 * object only to what changes its look, and React Flow passes over the rest.
 */
function looks<T>(): (key: string, make: () => T) => T {
  const made = new Map<string, T>();
  return (key, make) => {
    let found = made.get(key);
    if (found === undefined) {
      found = make();
      made.set(key, found);
    }
    return found;
  };
}

/**
 * The label at the mouse: over a line, the two boxes it joins; over a box, its name and its type,
 * but only while the names on the boxes are too small to read. It moves with the mouse by `place`,
 * without a render.
 */
function HoverLabel({ hovered, view, label, place }: { hovered: string | undefined; view: View; label: RefObject<HTMLDivElement | null>; place: () => void }) {
  const small = useViewportStore((state) => state.transform[2] < SMALL);
  const boxes = useMemo(() => new Map(view.boxes.map((box) => [box.id, box])), [view]);
  const arrow = view.arrows.find((each) => each.id === hovered);
  // The hover is a box or a line; a box by its record, which a component in several apps has a box of in each.
  const box = hovered === undefined ? undefined : (boxes.get(hovered) ?? view.boxes.find((each) => each.record === hovered));
  const name = (id: string) => boxes.get(id)?.name ?? id;
  const words: [string, string?] | undefined =
    arrow !== undefined ? [`${name(arrow.from)} ${arrow.back !== undefined ? '↔' : '→'} ${name(arrow.to)}`] : box !== undefined && !box.frame && small ? [box.name, kindWords(box)] : undefined;
  const text = words?.join('\n');
  useLayoutEffect(() => place(), [text, place]);
  if (words === undefined) return null;
  return <MouseLabel ref={label} words={words} />;
}

/**
 * The diagram of a view: laid out by ELK, then drawn by React Flow on its field. A click
 * on a box, a frame or a line picks it, and a click on the empty field or a band clears the
 * pick; the page holds it, and marks it by its border. The mouse over a box or a line, or else the
 * pick, or else what `light` names, fades all but it and what it joins, and a label at the mouse
 * says what is under it. A box is picked and lit by its record: a component in several apps
 * lights in each.
 *
 * On the page of a scenario a store's box holds the `rows` the page hands it, by its box's id: the
 * layout made room for them, and a click on the page draws again only the boxes whose rows look
 * otherwise. A click on a row is `onRow`'s, by the row's key. What the page puts in `children`
 * stands over the field, a panel for which the diagram keeps `room` free: at its right, or at its
 * foot for the sheet of a narrow window. While it is open what is lit is kept in view in the room
 * left of or above it, Fit fits the diagram to that room, and with a sheet the zoom column stands
 * above it, clear of the sheet. As a scenario bar changes height, a fitted diagram fits again.
 * A manually positioned diagram stays anchored at the foot of the field.
 *
 * A line takes no mouse itself: the mouse means the line that runs nearest to it within its
 * reach, so a drag moves the field wherever it starts. A double click brings what its first click
 * meant near enough to read: a box to the middle of the field, a frame fitted into it, the empty
 * field twice as close. A layout is kept, so a view seen before stands at once.
 */
export function Diagram({
  view,
  depth,
  picked,
  instance,
  light,
  rows,
  onPick,
  onRow,
  room,
  keepFit = false,
  initialViewport,
  initialBefore,
  initialKeyboardBox,
  onPosition,
  children,
}: {
  view: View;
  depth: Depth;
  picked: string | undefined;
  instance?: string;
  light?: { boxes: readonly string[]; arrows: readonly string[] } | undefined;
  rows?: ReadonlyMap<string, readonly Row[]>;
  onPick: PickDiagram;
  onRow?: (key: string) => void;
  room?: Room | undefined;
  keepFit?: boolean;
  initialViewport?: Viewport;
  initialBefore?: Viewport;
  initialKeyboardBox?: string;
  onPosition?: (viewport: Viewport, before?: Viewport) => void;
  children?: ReactNode;
}) {
  // A view laid out before on this page stands at once.
  const narrow = useSyncExternalStore(watchWidth, () => narrowGraph().matches, () => false);
  const layouts = narrow && depth !== 'systems' ? narrowLayouts : wideLayouts;
  const [drawing, setDrawing] = useState(() => ({ layouts, layout: layouts.get(view, depth), initialViewport }));
  const { layout } = drawing;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [flow, setFlow] = useState<ReactFlowInstance<BoxNode | BandNode, RouteEdge>>();
  const root = useRef<HTMLDivElement>(null);
  // Keep the first view displaced by an inspector, even when paging through
  // connections or following their endpoints. Reader gestures take precedence.
  const before = useRef(initialBefore);
  const displaced = useRef({ layouts, width: window.innerWidth, height: window.innerHeight });
  const records = useMemo(() => new Map(view.boxes.map((box) => [box.id, recordOf(box)])), [view]);
  const recordFor = (box: string): string => records.get(box) ?? box;
  // Mouse and keyboard both report the actual box. Highlight by record,
  // retaining the copy the reader chose for the inspector and viewport.
  const select = (id?: string, keyboardBox?: string) => {
    if (id === undefined) return onPick();
    const record = recordFor(id);
    onPick(record, { instance: record !== id ? id : undefined, keyboardBox });
  };
  const keys = useDiagramKeys({
    field: root, flow, view, picked, initialKeyboardBox, onPick: select, onRow,
    panel: room !== undefined, action: children === undefined ? 'Select' : 'Inspect',
  });
  const descriptions = useMemo(() => {
    const names = new Map(view.boxes.map(box => [box.id, box.name]));
    return new Map(view.boxes.map(box => [box.id, box.name + (box.host ? ' in ' + (names.get(box.host) ?? box.host) : '')]));
  }, [view]);
  useEffect(() => {
    let current = true;
    setFailed(false);
    layouts.lay(view, depth, engine).then(
      // Keep the initial fit setting stable while nodes are measured. Only a
      // different layout (portrait or landscape) needs a fresh fit.
      (done) => current && setDrawing(previous => ({
        layouts, layout: done, initialViewport: previous.layouts === layouts ? previous.initialViewport : undefined,
      })),
      () => {
        if (!current) return;
        setDrawing({ layouts, layout: undefined, initialViewport: undefined });
        setFlow(undefined);
        setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [view, depth, layouts, attempt]);

  // The nodes and lines as laid out, with nothing in focus.
  const placed = useMemo(
    () => [
      // The bands first, under the lines and the boxes.
      ...(layout?.bands ?? []).map(
        (band): BandNode => ({
          id: `#band-${band.zone}`,
          type: 'band',
          position: { x: band.x, y: band.y },
          width: band.width,
          height: band.height,
          zIndex: -1,
          // A band takes no click: the field under it does.
          style: { pointerEvents: 'none' },
          data: { band },
          draggable: false,
          selectable: false,
          connectable: false,
          focusable: false,
        }),
      ),
      ...(layout?.placed ?? []).map(
        ({ box, x, y, width, height, headingInset }): BoxNode => ({
          id: box.id,
          type: box.frame ? 'frame' : 'box',
          ariaLabel: descriptions.get(box.id) + ', ' + kindWords(box),
          ariaRole: box.badge || box.rows ? 'group' : 'button',
          domAttributes: focusAttributes(keys.hint),
          ...(headingInset ? { style: { '--heading-inset': headingInset + 'px' } as CSSProperties } : {}),
          position: { x, y },
          ...(box.in !== undefined ? { parentId: box.in } : {}),
          width,
          height,
          // Its size is known, so that a node given anew for a change of class keeps where its
          // lines end, and its lines do not blink out while it is measured again.
          measured: { width, height },
          data: { box },
          draggable: false,
          selectable: false,
          connectable: false,
          focusable: false,
        }),
      ),
    ],
    [layout, descriptions, keys.hint],
  );
  const lines = useMemo(
    () =>
      view.arrows.map(
        (arrow): RouteEdge => ({
          id: arrow.id,
          source: arrow.from,
          target: arrow.to,
          type: 'route',
          ariaRole: 'button',
          ariaLabel: arrow.back
            ? `Both directions between ${descriptions.get(arrow.from)} and ${descriptions.get(arrow.to)}`
            : `${descriptions.get(arrow.from)} to ${descriptions.get(arrow.to)}`,
          domAttributes: focusAttributes(keys.hint, descriptions.get(arrow.from) + (arrow.back ? ' ↔ ' : ' → ') + descriptions.get(arrow.to)),
          data: { points: layout?.routes.get(arrow.id) ?? [] },
          ...(arrow.back !== undefined ? { markerStart: HEAD } : {}),
          markerEnd: HEAD,
          selectable: false,
          focusable: false,
        }),
      ),
    [view, layout, descriptions, keys.hint],
  );
  // The looks last as long as the nodes and lines they are made from. A box with rows has its data
  // made once for each look of its rows, so that a box whose rows look as they did is not drawn again.
  const nodeLook = useMemo(() => looks<BoxNode | BandNode>(), [placed]);
  const rowLook = useMemo(() => looks<BoxNode['data']>(), [placed]);
  const lineLook = useMemo(() => looks<RouteEdge>(), [lines]);

  // What the mouse is over, a box or a line, as it moves. It becomes the hover once it has stayed
  // the same for a moment, and not while the field is dragged or zoomed. The hover shows over the
  // pick, and when there is none the pick's highlight holds.
  const [hovered, setHovered] = useState<string>();
  const [moving, setMoving] = useState(false);
  const under = useRef<string | undefined>(undefined);
  const still = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const settle = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHovered(under.current), REST);
  };
  const over = (id: string | undefined) => {
    if (id === under.current) return;
    under.current = id;
    if (still.current) settle();
  };
  // A parked pointer and its delayed hover must not dim a keyboard target.
  // Keep the inspection itself independent of this temporary highlight.
  useLayoutEffect(() => {
    if (!keys.active) return;
    clearTimeout(timer.current);
    under.current = undefined;
    setHovered(undefined);
    root.current?.removeAttribute('data-on-line');
  }, [keys.active]);
  const focused = keys.active?.closest<HTMLElement>('.react-flow__node, .react-flow__edge')?.dataset.id;
  const highlight = focused ?? hovered;
  const own = useMemo(() => (picked !== undefined ? litBy(view, picked) : light), [view, picked, light]);
  const lit = useMemo(() => (highlight !== undefined ? litBy(view, highlight) : own), [view, highlight, own]);

  const nodes = useMemo(() => {
    const bright = lit && new Set(lit.boxes);
    return placed.map((node) => {
      if (node.type === 'band') return node;
      const { data } = node as BoxNode;
      // A store's rows, by its box's id, from what the page hands: the layout only made room for them.
      const shown = rows?.get(node.id) ?? [];
      const said = shown.length > 0 ? JSON.stringify(shown) : '';
      const held = said === '' ? data : rowLook(`${node.id} ${said}`, () => ({ ...data, rows: shown }));
      // What is in focus is the box's class. The pick is a box, or a record with all its boxes.
      const chosen = picked !== undefined && (node.id === picked || data.box.record === picked);
      const badge = picked !== undefined && data.box.badge?.id === picked;
      const current = chosen && node.id === instance;
      const className = [chosen ? 'picked' : '', current ? 'picked-instance' : '', badge ? 'picked-group' : '', bright && !bright.has(node.id) ? 'faded' : ''].filter((each) => each !== '').join(' ');
      return className === '' && held === data ? node : nodeLook(`${node.id} ${className} ${said}`, (): BoxNode => ({
        ...(node as BoxNode),
        ...(className !== '' ? { className } : {}),
        ...(current ? { domAttributes: { ...node.domAttributes, 'aria-current': 'true' } } : {}),
        data: held,
      }));
    });
  }, [placed, nodeLook, rowLook, rows, lit, picked, instance]);
  const edges = useMemo(() => {
    const bright = lit && new Set(lit.arrows);
    return lines.map((line) => {
      const chosen = line.id === picked;
      const faded = bright !== undefined && !bright.has(line.id);
      const lifted = bright !== undefined && !faded;
      if (!chosen && !faded && !lifted) return line;
      return lineLook(`${line.id} ${chosen} ${faded} ${lifted}`, () => {
        const { markerStart, markerEnd, ...rest } = line;
        const head = chosen || lifted ? LIT_HEAD : faded ? UNLIT_HEAD : undefined;
        const heads = head !== undefined ? { markerEnd: head, ...(markerStart !== undefined ? { markerStart: head } : {}) } : { markerStart, markerEnd };
        return {
          ...rest,
          ...heads,
          className: [chosen ? 'picked' : '', lifted ? 'lit' : '', faded ? 'faded' : ''].filter((each) => each !== '').join(' '),
          ...(lifted ? { zIndex: LIFT } : {}),
        };
      });
    });
  }, [lines, lineLook, lit, picked]);

  // The label follows the mouse: each move writes where it stands, and no render is made for it.
  // It keeps inside the field; where there is no room right of or below the mouse, it stands
  // left of or above it.
  const label = useRef<HTMLDivElement>(null);
  const mouse = useRef<{ x: number; y: number }>(undefined);
  const place = useCallback(() => {
    const tag = label.current;
    const field = tag?.offsetParent?.getBoundingClientRect();
    if (tag === null || field === undefined || mouse.current === undefined) return;
    const right = field.width - LABEL.edge;
    const bottom = field.height - LABEL.edge;
    const x = mouse.current.x - field.left;
    const y = mouse.current.y - field.top;
    const left = x + LABEL.offset + tag.offsetWidth <= right ? x + LABEL.offset : x - LABEL.offset - tag.offsetWidth;
    const top = y + LABEL.offset + tag.offsetHeight <= bottom ? y + LABEL.offset : y - LABEL.offset - tag.offsetHeight;
    tag.style.transform = `translate(${Math.round(Math.max(LABEL.edge, left))}px, ${Math.round(Math.max(LABEL.edge, top))}px)`;
  }, []);
  /**
   * What the mouse means at a point of the screen, with what the browser finds under it there: a
   * box before a line, a line before the frame or the field it runs over, the nearest of those
   * within reach. Nothing over the zoom column, and nothing outside the field.
   */
  const meantAt = (target: EventTarget | null, x: number, y: number): Meant | undefined => {
    if (!(target instanceof Element) || target.closest('.react-flow') === null || target.closest('.react-flow__panel') !== null) return undefined;
    const node = target.closest('.react-flow__node');
    const id = node?.getAttribute('data-id') ?? undefined;
    const group = target.closest('[data-group]')?.getAttribute('data-group');
    if (group) return { kind: 'frame', id: group };
    const row = target.closest('[data-item]')?.getAttribute('data-item');
    if (row !== null && row !== undefined && id !== undefined) return { kind: 'row', id: row, box: id };
    if (id !== undefined && node?.classList.contains('react-flow__node-box')) return { kind: 'box', id };
    const line = flow && layout ? nearestRoute(layout.routes, flow.screenToFlowPosition({ x, y }), REACH / flow.getZoom()) : undefined;
    if (line !== undefined) return { kind: 'line', id: line };
    return id !== undefined && node?.classList.contains('react-flow__node-frame') ? { kind: 'frame', id } : { kind: 'field' };
  };
  const meant = (event: MouseEvent): Meant | undefined => meantAt(event.target, event.clientX, event.clientY);
  /** What the hover is on: a box or a line. Over a line the hand shows, as over a box. */
  const hoverOn = (at: Meant | undefined) => {
    root.current?.toggleAttribute('data-on-line', at?.kind === 'line');
    // Over a row, the hover is its box's.
    over(at?.kind === 'box' ? recordFor(at.id) : at?.kind === 'row' ? recordFor(at.box) : at?.kind === 'line' ? at.id : undefined);
  };
  const follow = (event: MouseEvent) => {
    mouse.current = { x: event.clientX, y: event.clientY };
    if (label.current !== null) place();
    hoverOn(meant(event));
  };
  // The click before, for the second click of a double click: what it meant, and where and when it was.
  const first = useRef<{ at: Meant; x: number; y: number; time: number }>(undefined);
  const doubled = (event: MouseEvent): boolean => {
    const was = first.current;
    return event.detail === 2 && was !== undefined && event.timeStamp - was.time < TWICE.within && Math.hypot(event.clientX - was.x, event.clientY - was.y) < TWICE.near;
  };

  /**
   * A double click brings what its first click meant near enough to read. A box comes to the
   * middle of the field, at the zoom of reading or closer if the field is closer; a frame is
   * fitted into the field, at most at its drawn size; the empty field comes twice as close about
   * the mouse, or goes twice as far with Shift held. On a line it does nothing.
   */
  const bring = ({ at, x: left, y: top }: { at: Meant; x: number; y: number }, away: boolean) => {
    const field = root.current?.getBoundingClientRect();
    if (flow === undefined || field === undefined || at.kind === 'line' || at.kind === 'row') return;
    const { x, y, zoom } = flow.getViewport();
    before.current = undefined;
    if (at.kind === 'field') {
      const to = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, away ? zoom / 2 : zoom * 2));
      const [px, py] = [left - field.left, top - field.top];
      void flow.setViewport({ x: px - ((px - x) * to) / zoom, y: py - ((py - y) * to) / zoom, zoom: to }, glide());
      return;
    }
    const node = flow.getInternalNode(at.id);
    if (node === undefined) return;
    const [width, height] = [node.width ?? node.measured.width ?? 0, node.height ?? node.measured.height ?? 0];
    const fitted = Math.min(1, (field.width - 2 * FIT.padding) / Math.max(1, width), (field.height - 2 * FIT.padding) / Math.max(1, height));
    const to = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, at.kind === 'box' ? Math.max(zoom, READ) : fitted));
    const middle = { x: node.internals.positionAbsolute.x + width / 2, y: node.internals.positionAbsolute.y + height / 2 };
    void flow.setViewport({ x: field.width / 2 - middle.x * to, y: field.height / 2 - middle.y * to, zoom: to }, glide());
  };

  /**
   * A click on the field: one picks what it means, a box, a line or a frame, or clears the pick.
   * The second of a double click brings what the first one meant. A third does nothing.
   */
  const pick = (event: MouseEvent) => {
    if (event.detail > 1) {
      if (doubled(event) && first.current !== undefined) bring(first.current, event.shiftKey);
      return;
    }
    const at = meant(event);
    first.current = at === undefined ? undefined : { at, x: event.clientX, y: event.clientY, time: event.timeStamp };
    if (at?.kind === 'row') return onRow?.(at.id);
    select(at === undefined || at.kind === 'field' ? undefined : at.id);
  };

  // With a panel open, what is lit stays in view in the room left of it or above it: the boxes the
  // page lights, or the box picked. The field glides only as far as it must, and comes farther out
  // only where they are larger than that room.
  const kept = useMemo(() => {
    if (instance) return view.boxes.filter(box => box.record === picked).map(box => box.id);
    const frames = new Set(view.boxes.filter((box) => box.frame).map((box) => box.id));
    const boxes = (own?.boxes ?? []).filter((id) => !frames.has(id));
    return boxes.length > 0 ? boxes : view.boxes.filter((box) => picked !== undefined && (box.id === picked || box.record === picked || box.badge?.id === picked)).map((box) => box.id);
  }, [view, own, picked, instance]);
  const keptKey = kept.join(' ');
  const restoring = useRef(!!initialViewport);
  useEffect(() => {
    const field = root.current?.getBoundingClientRect();
    if (flow === undefined || field === undefined) return;
    // The reader may have panned or zoomed after opening the inspector.
    // Preserve that choice on return. Later selections get the usual glide.
    if (restoring.current) {
      restoring.current = false;
      return;
    }
    if (room === undefined) {
      const previous = before.current;
      before.current = undefined;
      if (previous) {
        const { width, height, layouts: original } = displaced.current;
        if (width === window.innerWidth && height === window.innerHeight && original === layouts) {
          // A quick history traversal can unmount the drawing before the
          // return movement finishes. Save its destination at dismissal.
          onPosition?.(previous);
          void flow.setViewport(previous, glide());
        } else void flow.fitView(FIT);
      }
      return;
    }
    if (kept.length === 0) return;
    const rects = kept.flatMap((id) => {
      const node = flow.getInternalNode(id);
      if (node === undefined) return [];
      const { x, y } = node.internals.positionAbsolute;
      return [{ id, x, y, right: x + (node.width ?? node.measured.width ?? 0), bottom: y + (node.height ?? node.measured.height ?? 0) }];
    });
    if (rects.length === 0) return;
    const bounds = { x: Math.min(...rects.map((each) => each.x)), y: Math.min(...rects.map((each) => each.y)), right: Math.max(...rects.map((each) => each.right)), bottom: Math.max(...rects.map((each) => each.bottom)) };
    const taken = roomOf(room, field.height);
    const space = { left: KEEP, top: KEEP, right: field.width - taken.right - KEEP, bottom: field.height - taken.bottom - KEEP };
    const { x, y, zoom } = flow.getViewport();
    // Keep the copies together when they fit at the reader's zoom. If they
    // are far apart, stay with the one that opened the inspector.
    const fits = (bounds.right - bounds.x) * zoom <= space.right - space.left && (bounds.bottom - bounds.y) * zoom <= space.bottom - space.top;
    const box = instance && !fits ? rects.find(rect => rect.id === instance) ?? bounds : bounds;
    const to = Math.max(MIN_ZOOM, Math.min(zoom, (space.right - space.left) / Math.max(1, box.right - box.x), (space.bottom - space.top) / Math.max(1, box.bottom - box.y)));
    // Farther out about the middle of what is kept, where it stands now; then the least move along
    // each way that brings it within the room.
    const middle = { x: (box.x + box.right) / 2, y: (box.y + box.bottom) / 2 };
    const scaled = { x: middle.x * zoom + x - middle.x * to, y: middle.y * zoom + y - middle.y * to };
    const shift = (low: number, high: number, from: number, until: number) => (low < from ? from - low : high > until ? until - high : 0);
    const next = { x: scaled.x + shift(box.x * to + scaled.x, box.right * to + scaled.x, space.left, space.right), y: scaled.y + shift(box.y * to + scaled.y, box.bottom * to + scaled.y, space.top, space.bottom), zoom: to };
    if (Math.abs(next.x - x) > 0.5 || Math.abs(next.y - y) > 0.5 || next.zoom !== zoom) {
      if (!before.current) {
        before.current = { x, y, zoom };
        displaced.current = { layouts, width: window.innerWidth, height: window.innerHeight };
      }
      void flow.setViewport(next, glide());
    }
    // What is kept is named by its key, so that it moves only when that changes.
  }, [flow, room, keptKey, instance]);

  // Anchor ordinary changes in the bar's height to the foot of the field.
  // Opening a sheet can also resize the field. Measure that new space before
  // the observer runs so it doesn't push the diagram behind the sheet.
  useLayoutEffect(() => {
    const field = root.current;
    if (flow === undefined || field === null) return;
    let height = field.getBoundingClientRect().height;
    const watch = new ResizeObserver(() => {
      const now = field.getBoundingClientRect().height;
      if (Math.abs(now - height) < 0.5) return;
      const { x, y, zoom } = flow.getViewport();
      // Refit only a previously fitted view, leaving manual pan and zoom alone.
      if (keepFit && !room) {
        const bounds = flow.getNodesBounds(flow.getNodes());
        const fit = (h: number) => getViewportForBounds(bounds, field.clientWidth, Math.round(h), MIN_ZOOM, FIT.maxZoom, FIT.padding);
        const before = fit(height);
        if (Math.abs(x - before.x) < 1 && Math.abs(y - before.y) < 1 && Math.abs(zoom - before.zoom) < 0.001) {
          void flow.setViewport(fit(now));
          height = now;
          return;
        }
      }
      void flow.setViewport({ x, y: y + now - height, zoom });
      height = now;
    });
    watch.observe(field);
    return () => watch.disconnect();
  }, [flow, room, keepFit]);

  // React Flow names the heads of the lines by the diagram's id and their colour: each diagram has
  // an id of its own, so that where a page shows several, each draws its own heads.
  const flowId = useId();

  return (
    <CanvasFrame label="Architecture diagram" onClickCapture={event => {
      // The inspector link can be followed mid-glide or just after a resize,
      // before another move ends. Save the view at the instant of the click.
      if (!flow || !(event.target instanceof Element)) return;
      if (event.target.closest('.react-flow__controls')) before.current = undefined;
      if (event.target.closest('a[href]')) onPosition?.(flow.getViewport(), before.current);
    }}>
      {layout === undefined ? (
        <CanvasEmpty>
          {failed ? (
            <div className="diagram-retry" role="alert">
              <CanvasCaption failed>The diagram could not be laid out.</CanvasCaption>
              <Button size="small" look="edged" onClick={() => setAttempt(n => n + 1)}>Retry diagram</Button>
            </div>
          ) : <CanvasCaption>Laying out…</CanvasCaption>}
        </CanvasEmpty>
      ) : (
        <ReactFlow<BoxNode | BandNode, RouteEdge>
          key={drawing.layouts === narrowLayouts ? 'portrait' : 'auto'}
          id={flowId}
          ref={root}
          proOptions={{ hideAttribution: true }}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          defaultViewport={drawing.initialViewport}
          fitView={!drawing.initialViewport}
          fitViewOptions={fitFor(room)}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          disableKeyboardA11y
          {...keys.events}
          elementsSelectable={false}
          deleteKeyCode={null}
          // The double click is the diagram's own: it brings what is under it near enough to read.
          zoomOnDoubleClick={false}
          // A hand that slips a little on a line or a box has clicked it still.
          paneDragThreshold={SLIP}
          onInit={instance => {
            setFlow(instance);
            onPosition?.(instance.getViewport(), before.current);
          }}
          // A click on a box picks it; one on a frame or on the field picks the line that runs
          // within reach of it, else the frame, or clears the pick. The second of two brings it.
          onNodeClick={pick}
          onPaneClick={pick}
          // A box the field brings under a mouse that rests is the hover too; a frame holds other
          // boxes and a band is no thing of the model, so over them it is the line, or none.
          onNodeMouseEnter={(_event, node) => node.type === 'box' && over(recordFor(node.id))}
          onNodeMouseLeave={(_event, node) => node.type === 'box' && over(undefined)}
          onMoveStart={event => {
            if (event) before.current = undefined;
            still.current = false;
            clearTimeout(timer.current);
            root.current?.removeAttribute('data-on-line');
            setMoving(true);
          }}
          onMoveEnd={(event, viewport) => {
            onPosition?.(viewport, before.current);
            still.current = true;
            setMoving(false);
            // No move of the mouse is heard while the field is dragged: the mouse is where it was let go.
            if (event !== null && 'clientX' in event && (event.type === 'mouseup' || mouse.current === undefined)) mouse.current = { x: event.clientX, y: event.clientY };
            // Moved by a hand, the field has what the mouse means under it still, found anew. Moved
            // by itself, after a double click, it has brought something else under a mouse that
            // rests: the hover is none until the mouse moves, so that what was picked is not
            // faded for a line that happens to lie there.
            const at = mouse.current;
            hoverOn(event !== null && at !== undefined ? meantAt(document.elementFromPoint(at.x, at.y), at.x, at.y) : undefined);
            settle();
          }}
          onMouseMove={follow}
          onMouseLeave={() => {
            mouse.current = undefined;
            hoverOn(undefined);
          }}
        >
          <Background color="var(--graph-dot)" gap={20} size={1} />
          <ZoomDetail field={root} />
          {/* The zoom column is React Flow's own, with its zoom in and zoom out, and Fit in it; only
              the classes of the pill are ours, and diagram.css styles it by React Flow's names.
              With a sheet open at the foot it stands above the sheet. */}
          <Controls className={room === 'foot' ? 'pill pill-column zoom-over-sheet' : 'pill pill-column'} position="bottom-left" showInteractive={false} showFitView={false}>
            <FitButton room={room} />
          </Controls>
          {keys.guide}
          <HoverLabel hovered={moving || keys.active ? undefined : hovered} view={view} label={label} place={place} />
        </ReactFlow>
      )}
      {children}
    </CanvasFrame>
  );
}
