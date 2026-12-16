import { useCallback, useState } from 'react';
import type { Viewport } from '@xyflow/react';
import type { Catalogue } from '../model/catalogue.ts';
import { opens } from '../model/reading.ts';
import type { View } from '../model/view.ts';
import type { PickSource } from './diagram.tsx';
import { saveEntry } from './parts/history.ts';

export type Picked = PickSource & { id: string; item?: string };
type Selection = Picked & { item: string };
type Position = { viewport: Viewport; before?: Viewport; width: number; height: number };
type Saved = { scene: string; selection?: Selection; position?: Position };

function remember(entry: string, scene: string, change: Pick<Saved, 'selection' | 'position'>) {
  const previous = window.history.state?.architecture;
  saveEntry(entry, { architecture: { ...(previous?.scene === scene ? previous : {}), scene, ...change } });
}

/** Keep the diagram with the browser entry that opened a full record. */
export function useDiagramHistory(entry: string, scene: string, view: View, catalogue: Catalogue) {
  const [saved] = useState((): Saved | undefined => {
    const state = window.history.state;
    const value: Saved | undefined = state?.architecture;
    if ((state?.key ?? 'default') !== entry || value?.scene !== scene) return;
    // The model may have changed since the full record was opened.
    if (value.selection) {
      const { id, item, instance } = value.selection;
      if (instance && !view.boxes.some(box => box.id === instance && box.record === id)) return;
      const line = view.arrows.find(arrow => arrow.id === id);
      const visible = line
        ? line.connections.includes(item) || line.back?.includes(item)
        : item === id && opens({ view, catalogue, data: false }, id) === id;
      if (!visible) return;
    }
    return value;
  });

  const rememberSelection = useCallback((selection?: Selection) => {
    if (!selection && !window.history.state?.architecture?.selection) return;
    remember(entry, scene, { selection });
  }, [entry, scene]);

  // A changed window can switch the entire layout to portrait. Fit the new
  // drawing around the inspector instead of using coordinates from the old one.
  const position = saved?.position;
  const viewport = position?.viewport;
  const sameSize = position?.width === window.innerWidth && position.height === window.innerHeight;
  const restore = sameSize && viewport && Number.isFinite(viewport.x) && Number.isFinite(viewport.y) &&
    Number.isFinite(viewport.zoom) && viewport.zoom > 0;
  const rememberPosition = useCallback((viewport: Viewport, before?: Viewport) => {
    remember(entry, scene, { position: { viewport, before, width: window.innerWidth, height: window.innerHeight } });
  }, [entry, scene]);

  const selection = saved?.selection;
  const initialKeyboardBox = selection && (selection.keyboardBox ?? selection.instance ??
    view.arrows.find(line => line.id === selection.id)?.from ?? selection.id);
  return { saved, initialViewport: restore ? viewport : undefined, initialKeyboardBox,
    before: restore ? position.before : undefined, rememberPosition, rememberSelection };
}
