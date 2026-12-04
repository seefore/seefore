// The field: what a diagram draws on its field beside the boxes, from plain values: the middle of
// a field with nothing to draw, which holds the reason; the caption there while the diagram is
// laid out, or when it could not be; the halo under a line; and the label at the mouse. The field
// itself is CanvasFrame, in panels.tsx.
import type { ReactNode, Ref } from 'react';
import { join } from './classes.ts';

/** A field with nothing to draw, or still laid out: what it holds, the reason, sits in its middle. */
export function CanvasEmpty({ children }: { children: ReactNode }) {
  return <div className="canvas-empty">{children}</div>;
}

/** The caption in the middle of the field while the diagram is laid out, in the danger colour when it could not be. */
export function CanvasCaption({ failed, children }: { failed?: boolean; children: ReactNode }) {
  return <span className={join('canvas-caption', failed && 'failed')}>{children}</span>;
}

/**
 * The halo under a line, along its path: a wider stroke in the field's colour, which lifts the
 * line over what it crosses. The line itself and its heads are React Flow's, over it.
 */
export function LineHalo({ path }: { path: string }) {
  return <path className="diagram-edge-halo" d={path} fill="none" stroke="var(--surface-canvas)" style={{ strokeWidth: 'var(--graph-halo-width)' }} />;
}

/**
 * The label at the mouse: a small raised mark that says what is under it, in a line, and a second line
 * quieter under it, such as a box's type. It takes no click; the diagram places it through `ref`.
 */
export function MouseLabel({ ref, words }: { ref?: Ref<HTMLDivElement>; words: readonly [string, string?] }) {
  return (
    <div ref={ref} role="tooltip" className="diagram-hover-label">
      <strong>{words[0]}</strong>
      {words[1] !== undefined && <small>{words[1]}</small>}
    </div>
  );
}
