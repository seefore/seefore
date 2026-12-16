import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import type { Catalogue } from '../model/catalogue.ts';
import { depthOf, focusFor, viewOf } from '../model/view.ts';
import type { Depth, View } from '../model/view.ts';
import { Diagram, type PickSource } from './diagram.tsx';
import { useDiagramHistory, type Picked } from './diagram-history.ts';
import { GraphInspector } from './inspector.tsx';
import { CanvasEmpty } from './parts/field.tsx';
import { CanvasFrame, EmptyState, PageLine } from './parts/panels.tsx';
import { UnseenTitle, useTitle } from './parts/titles.tsx';
import type { ModelState } from './shell.tsx';

/**
 * The landing page: the model as a diagram, at the depth and with the focus the address names.
 * A box or a line picked on it stays lit, with what it joins, and the side panel says what the
 * model says of it, at the right, or as a sheet at the foot where the sidebar is folded away;
 * Escape, its close button or a click on the empty field closes it.
 */
export function Architecture() {
  useTitle('Architecture');
  const { answer, catalogue, failed, folded = false } = useOutletContext<ModelState>();
  const { key } = useLocation();
  const [params] = useSearchParams();
  const depth = depthOf(params.get('depth'));
  // A focus the model does not have at this depth is none: everything is drawn.
  const wanted = params.get('focus');
  const focus = useMemo(() => (answer ? focusFor(answer.records, depth, wanted) : undefined), [answer, depth, wanted]);
  const view = useMemo(() => (answer ? viewOf(answer.records, depth, focus) : undefined), [answer, depth, focus]);
  if (failed !== undefined) return <PageLine failed>{failed}</PageLine>;
  if (view === undefined || catalogue === undefined) return <PageLine>Reading…</PageLine>;
  if (view.boxes.length === 0) {
    return (
      <>
        <UnseenTitle>Architecture</UnseenTitle>
        <CanvasFrame label="Architecture diagram">
          <CanvasEmpty>
            <EmptyState bare title="Nothing to draw yet." />
          </CanvasEmpty>
        </CanvasFrame>
      </>
    );
  }
  // Depth and scope are in the URL. Two visits to that URL can have different selections and zoom.
  const scene = `${depth} ${focus ?? ''}`;
  return <Drawing key={`${key} ${scene}`} entry={key} scene={scene} view={view} depth={depth} catalogue={catalogue} folded={folded} />;
}

function Drawing({ entry, scene, view, depth, catalogue, folded }: {
  entry: string;
  scene: string;
  view: View;
  depth: Depth;
  catalogue: Catalogue;
  folded: boolean;
}) {
  const { saved, initialViewport, initialKeyboardBox, before, rememberPosition, rememberSelection } = useDiagramHistory(entry, scene, view, catalogue);
  const [pick, setPick] = useState<Picked | undefined>(saved?.selection);
  const picked = pick?.id;
  const onPick = useCallback((id?: string, source?: PickSource) => {
    setPick(id === undefined ? undefined : { id, ...source });
    if (id === undefined) rememberSelection();
  }, [rememberSelection]);
  // The inspector knows which record is actually on screen. Remember its id,
  // not its index, since a line can contain several records in either direction.
  const onInspect = useCallback((id: string, item: string) => {
    rememberSelection({ id, item, instance: pick?.instance, keyboardBox: pick?.keyboardBox });
  }, [rememberSelection, pick?.instance, pick?.keyboardBox]);

  // Escape closes the panel, where nothing else takes it.
  useEffect(() => {
    if (picked === undefined) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      onPick();
      event.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picked, onPick]);

  return (
    <>
      <UnseenTitle>Architecture</UnseenTitle>
      <Diagram view={view} depth={depth} picked={picked} instance={pick?.instance} onPick={onPick} room={picked === undefined ? undefined : folded ? 'foot' : 'right'}
        initialViewport={initialViewport} initialBefore={before} initialKeyboardBox={initialKeyboardBox} onPosition={rememberPosition}>
        {picked !== undefined && (
          <GraphInspector id={picked} instance={pick?.instance} initial={pick?.item} view={view} catalogue={catalogue} sheet={folded} onPick={onPick} onInspect={onInspect} />
        )}
      </Diagram>
    </>
  );
}
