import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { linePanel, opens, thingPanel } from '../model/reading.ts';
import { depthOf, focusFor, thingsOf, viewOf } from '../model/view.ts';
import { Diagram } from './diagram.tsx';
import { recordKind, SidePanel } from './panel.tsx';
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
  const [params] = useSearchParams();
  const depth = depthOf(params.get('depth'));
  // A focus the model does not have at this depth is none: everything is drawn.
  const wanted = params.get('focus');
  const focus = useMemo(() => (answer ? focusFor(answer.records, depth, wanted) : undefined), [answer, depth, wanted]);
  const view = useMemo(() => (answer ? viewOf(answer.records, depth, focus) : undefined), [answer, depth, focus]);
  const things = useMemo(() => (answer ? thingsOf(answer.records) : undefined), [answer]);
  // Each depth and focus is a diagram of its own.
  const scene = `${depth} ${focus ?? ''}`;
  // The id of the picked box or line, in the diagram it was picked in: another diagram clears it.
  const [pick, setPick] = useState<{ id: string; scene: string }>();
  if (pick !== undefined && pick.scene !== scene) setPick(undefined);
  const picked = pick?.scene === scene ? pick.id : undefined;
  const onPick = useCallback((id?: string) => setPick(id === undefined ? undefined : { id, scene }), [scene]);
  const opener = useCallback((id: string) => (catalogue !== undefined && view !== undefined ? opens({ catalogue, view, data: false }, id) : undefined), [catalogue, view]);
  const panel = useMemo(() => {
    if (picked === undefined || catalogue === undefined || view === undefined || things === undefined) return undefined;
    const said = { catalogue, view, things, kindWords: recordKind };
    return view.arrows.some((arrow) => arrow.id === picked) ? linePanel(said, picked) : thingPanel(said, picked);
  }, [picked, catalogue, view, things]);

  // Escape closes the panel, where nothing else takes it.
  useEffect(() => {
    if (picked === undefined) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setPick(undefined);
      event.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picked]);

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
  // A new depth or focus is a new diagram, laid out and fitted afresh.
  // The page shows no title: the diagram is all of it. A screen reader is told one all the same.
  return (
    <>
      <UnseenTitle>Architecture</UnseenTitle>
      <Diagram key={scene} view={view} depth={depth} picked={picked} onPick={onPick} room={panel === undefined ? undefined : folded ? 'foot' : 'right'}>
        {panel !== undefined && <SidePanel panel={panel} catalogue={catalogue} opens={opener} onOpen={(target) => onPick(target)} onClose={() => setPick(undefined)} sheet={folded} />}
      </Diagram>
    </>
  );
}
