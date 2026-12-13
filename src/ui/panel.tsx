import { List } from 'lucide-react';
import type { ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import type { EvidenceSection, Panel } from '../model/reading.ts';
import { kindWords } from './diagram.tsx';
import { KindTile } from './parts/kinds.tsx';
import { NameLink, Said } from './parts/links.tsx';
import { FactRow, FactRows } from './parts/lists.tsx';
import { Connection, Connections, FactsList, PanelBack, PanelDescription, PanelFrame, PanelOpen, PanelRows, PanelSection, StateLines, StateTags } from './parts/sidepanel.tsx';
import { PanelStep } from './parts/steps.tsx';
import { IconTile } from './parts/tiles.tsx';

/** The kind of a record in words, as its box's label says it: "External system", "Store · database". */
export const recordKind = (record: ModelRecord): string =>
  kindWords({ kind: record.kind, ...(record.fields.external === true ? { external: true as const } : {}), ...(typeof record.fields.kind === 'string' ? { type: record.fields.kind } : {}) });

/** Unlike ordinary step links these positions belong to this replay alone. */
type ReplayLink = (at: number) => (() => void) | undefined;

function EvidenceRows({ sections, catalogue, onAt }: { sections: EvidenceSection[]; catalogue: Catalogue; onAt: ReplayLink | undefined }) {
  return sections.map(({ title, rows }) => (
    <section key={title} className="path-evidence" aria-label={title}>
      <h4 className="panel-section-title">{title}</h4>
      {rows.map(({ title: name, details, at, rule, broken }, index) => {
        const jump = at === undefined ? undefined : onAt?.(at);
        return (
          <div key={index} className={broken ? 'evidence-row is-broken' : 'evidence-row'}>
            {jump ? <button type="button" className="evidence-title text-link" onClick={jump}>{name}</button> : <strong className="evidence-title">{name}</strong>}
            {rule && <div><NameLink to={catalogue.address(rule)}>{catalogue.nameOf(rule)}</NameLink></div>}
            {details.map((line, i) => <div key={i}>{line}</div>)}
          </div>
        );
      })}
    </section>
  ));
}

/**
 * The side panel over the field: one thing at a time, with a close button. It stands at the top
 * right, as tall as what it holds; where the sidebar is folded away, in a narrow window, it is a
 * `sheet` at the foot of the field. Its head says what it is of, its tile in the colour of the
 * kind of thing it is of, as a list has it; its facts stand as grey labels at the left and plain
 * values at the right, then its sections: the states of a Data of several groups, under State,
 * where a Data of one group has its state among the facts; the steps, each a button where `onStep`
 * takes the reader there; the connections; the entries of Facts, under the heads of the stores
 * that keep them. "Open its page" goes to the record's own page. A Data opened from Facts leads
 * back there. It looks the record's page up, and draws with the parts of parts/sidepanel.tsx, and
 * its facts with those of parts/lists.tsx, as a record's page does.
 */
export function SidePanel({
  panel,
  catalogue,
  opens,
  onOpen,
  onStep,
  onAt,
  onEntry,
  onBack,
  onClose,
  sheet = false,
}: {
  panel: Panel;
  catalogue: Catalogue;
  opens: (id: string) => string | undefined;
  onOpen: (target: string) => void;
  /** Takes the reader to a step by its number, 0 for step 0; none where `onStep` gives no way there. */
  onStep?: (step: number) => (() => void) | undefined;
  onAt?: ReplayLink;
  onEntry?: (data: string) => void;
  onBack?: () => void;
  onClose: () => void;
  /** Whether it is a sheet at the foot of the field, as in a narrow window. */
  sheet?: boolean;
}) {
  const address = panel.open !== undefined ? catalogue.address(panel.open) : undefined;
  // The list of facts has a tile of its own; anything else the tile of its kind, which has the
  // colour of the kind where the kind is a thing that has one.
  const tile = panel.icon === 'facts' ? <IconTile icon={List} /> : <KindTile kind={panel.icon} />;
  // A Data of several groups names each in its lines.
  const groups = panel.state !== undefined && panel.state.some((line) => line.group !== undefined) ? panel.state : undefined;
  const state = groups === undefined ? panel.state : undefined;
  return (
    <PanelFrame tile={tile} name={panel.name} kind={panel.kind} scope={panel.scope} back={panel.back === true && onBack !== undefined && <PanelBack onBack={onBack} />} sheet={sheet} onClose={onClose}>
      {panel.summary && <EvidenceRows sections={panel.summary} catalogue={catalogue} onAt={onAt} />}
      {panel.description !== undefined && <PanelDescription>{panel.description}</PanelDescription>}
      {(panel.facts.length > 0 || state !== undefined) && (
        <FactRows>
          {panel.facts.map((fact, index) => (
            <FactRow key={index} label={fact.label}>
              <Said words={fact.value} opens={opens} onOpen={onOpen} />
            </FactRow>
          ))}
          {state !== undefined && (
            <FactRow label="State">
              <StateTags lines={state} />
            </FactRow>
          )}
        </FactRows>
      )}
      {panel.group !== undefined && (
        <PanelSection title={`Members (${panel.group.visible} of ${panel.group.total})`}>
          <PanelDescription><Said words={panel.group.members} opens={opens} onOpen={onOpen} /></PanelDescription>
        </PanelSection>
      )}
      {panel.group !== undefined && panel.group.context.length > 0 && (
        <PanelSection title="Context">
          {panel.group.context.map((line) => (
            <PanelDescription key={line.id}>
              <strong>{line.strength}</strong> <NameLink to={catalogue.address(line.id)}>{line.text}</NameLink> {line.why}
            </PanelDescription>
          ))}
        </PanelSection>
      )}
      {groups !== undefined && (
        <PanelSection title="State">
          <StateLines lines={groups} />
        </PanelSection>
      )}
      {panel.steps !== undefined && (
        <PanelSection title={panel.steps.title}>
          <PanelRows>
            {panel.steps.rows.map((row) => (
              <PanelStep key={row.step} row={row} go={onStep?.(row.step)} />
            ))}
          </PanelRows>
        </PanelSection>
      )}
      {panel.connections !== undefined && (
        <PanelSection title="Connections">
          <Connections>
            {panel.connections.map((link, index) => (
              <Connection key={index} name={<Said words={[link.name]} opens={opens} onOpen={onOpen} />} far={<Said words={link.far} opens={opens} onOpen={onOpen} />} />
            ))}
          </Connections>
        </PanelSection>
      )}
      {panel.entries !== undefined && onEntry !== undefined && <FactsList entries={panel.entries} onOpen={onEntry} />}
      {panel.evidence && <EvidenceRows sections={panel.evidence} catalogue={catalogue} onAt={onAt} />}
      {address !== undefined && <PanelOpen to={address} />}
    </PanelFrame>
  );
}
