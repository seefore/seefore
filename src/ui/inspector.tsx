import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Catalogue } from '../model/catalogue.ts';
import { componentHosts } from '../model/containment.ts';
import { strings } from '../model/judge.ts';
import { ACCESS, opens } from '../model/reading.ts';
import type { View } from '../model/view.ts';
import type { PickDiagram } from './diagram.tsx';
import { panelDestination, recordKind } from './panel.tsx';
import { Button, ButtonLink } from './parts/buttons.tsx';
import { join } from './parts/classes.ts';
import { useFocusBack, useFocusKept } from './parts/focus.ts';
import { KindTile, wordOf } from './parts/kinds.tsx';

type Props = {
  id: string;
  instance?: string;
  initial?: string | null;
  view: View;
  catalogue: Catalogue;
  sheet: boolean;
  proposal?: boolean;
  onPick: PickDiagram;
  onInspect?: (id: string, item: string) => void;
};

// The drawing can be scoped to one app. Use the record for all hosts, and
// only a specific box for the selected one. A record link alone names no copy.
function placementOf(catalogue: Catalogue, parents: unknown, host?: string) {
  const apps = [...new Set(componentHosts(strings(parents), group => catalogue.record(group)?.fields.in))];
  if (apps.length < 2) return;
  const selected = host && apps.includes(host) ? host : undefined;
  const names = apps.map(catalogue.nameOf);
  const label = (id: string) => {
    const name = catalogue.nameOf(id);
    return names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} (${id})`;
  };
  return {
    selected: selected && label(selected),
    others: apps.filter(id => id !== selected).map(label).join(', '),
  };
}

// A single drawn line may group several model connections in either direction.
export function GraphInspector({ id, instance, initial, view, catalogue, sheet, proposal = false, onPick, onInspect }: Props) {
  const frame = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const title = useId();
  const placementId = useId();
  const line = view.arrows.find(each => each.id === id);
  const records = line ? [...line.connections, ...(line.back ?? [])] : [id];
  const [choice, setChoice] = useState({ id, index: Math.max(0, records.indexOf(initial ?? '')) });
  if (choice.id !== id) setChoice({ id, index: 0 });
  const index = choice.id === id && choice.index < records.length ? choice.index : 0;
  const item = records[index];
  const record = catalogue.record(item);
  const to = catalogue.address(item);
  useFocusKept(frame, item);
  useFocusBack();
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    onInspect?.(id, item);
  }, [id, item, instance, onInspect]);

  if (!record || !to) return null;
  const { fields, kind } = record;
  const destination = panelDestination(to, proposal, 'Open full model');
  const description = typeof fields.description === 'string' ? fields.description.trim() : '';
  const name = catalogue.nameOf(item);
  const host = instance && view.boxes.find(box => box.id === instance && box.record === item)?.host;
  const placement = kind === 'components' ? placementOf(catalogue, fields.in, host) : undefined;
  const reverse = line?.back?.includes(item);
  const access = typeof fields.access === 'string' ? ACCESS[fields.access] : undefined;
  // An unnamed connection already uses its two ends as its title.
  const direction = line && typeof fields.name === 'string' && typeof fields.from === 'string' && typeof fields.to === 'string'
    ? { from: fields.from, to: fields.to } : undefined;
  function endpoint(key: string, end: string) {
    const target = opens({ view, catalogue, data: false }, key);
    const label = catalogue.nameOf(key);
    if (!target) return <span>{label}</span>;
    const box = view.boxes.find(box => box.id === end && box.record === target);
    return <button className="name-link" onClick={() => onPick(target, { instance: box?.id })} type="button">{label}</button>;
  }

  return (
    <aside ref={frame} tabIndex={-1} aria-labelledby={title} aria-describedby={placement ? placementId : undefined}
      className={join('side-panel', sheet && 'side-panel-sheet', 'graph-inspector')}>
      <Button className="inspector-close" size="icon" aria-label="Close the panel" onClick={() => onPick()}>
        <X aria-hidden="true" />
      </Button>
      <div className="inspector-scroll" ref={scroll}>
        <div className="inspector-card">
          <KindTile kind={kind} />
          <h3 className="panel-name" id={title} aria-live="polite">{name}</h3>
          <span className="panel-kind">{line ? [wordOf(kind), access].filter(Boolean).join(' · ') : recordKind(record)}</span>
          {placement && <div className="inspector-placement" id={placementId} aria-live="polite" aria-atomic="true">
            {placement.selected && <div>Selected in <strong>{placement.selected}</strong></div>}
            <div>{placement.selected ? 'Also in' : 'Runs in'} {placement.others}</div>
          </div>}
          {(direction || description) && <div className="inspector-copy">
            {direction && line && <div className="inspector-direction">
              {endpoint(direction.from, reverse ? line.to : line.from)}
              <ArrowRight role="img" aria-label="to" />
              {endpoint(direction.to, reverse ? line.from : line.to)}
            </div>}
            {description && <p className="panel-text">{description}</p>}
          </div>}
          <ButtonLink look="edged" className="panel-open" to={to} state={destination.state}>
            {destination.label}
          </ButtonLink>
        </div>
      </div>
      {records.length > 1 && <div className="inspector-pages">
        <Button size="icon" aria-label="Previous connection" onClick={() => setChoice({ id, index: (index + records.length - 1) % records.length })}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span>{index + 1} of {records.length}</span>
        <Button size="icon" aria-label="Next connection" onClick={() => setChoice({ id, index: (index + 1) % records.length })}>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>}
    </aside>
  );
}
