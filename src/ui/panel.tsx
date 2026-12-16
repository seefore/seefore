import type { ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import type { EvidenceSection, Panel } from '../model/reading.ts';
import { RecordLink } from './common.tsx';
import { kindWords } from './diagram.tsx';
import { KindTile } from './parts/kinds.tsx';
import { NameLink, Said } from './parts/links.tsx';
import { FactRow, FactRows } from './parts/lists.tsx';
import { Connection, Connections, FactsList, PanelBack, PanelDescription, PanelFrame, PanelOpen, PanelRows, PanelSection, StateLines, StateTags } from './parts/sidepanel.tsx';
import { PanelStep } from './parts/steps.tsx';

/** The kind of a record in words, as its box's label says it: "External system", "Store · database". */
export const recordKind = (record: ModelRecord): string =>
  kindWords({ kind: record.kind, ...(record.fields.external === true ? { external: true as const } : {}), ...(typeof record.fields.kind === 'string' ? { type: record.fields.kind } : {}) });

/** Edited records stay inside the proposal. An unchanged record opens today's article. */
export function panelDestination(to: string, proposal: boolean, label: string) {
  if (!proposal) return { label };
  if (to.startsWith('/changes/')) return { label: 'Open proposed edit' };
  return { label: 'Open current model', state: { currentModel: true } };
}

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
            {rule && <div><RecordLink catalogue={catalogue} id={rule} /></div>}
            {details.map((line, i) => <div key={i}>{line}</div>)}
          </div>
        );
      })}
    </section>
  ));
}

/**
 * The panel shows one record or the list of facts over the diagram. Opening a card
 * shows the Data and its history, with a way back to the same replay's facts.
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
  proposal = false,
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
  proposal?: boolean;
}) {
  const address = panel.open !== undefined ? catalogue.address(panel.open) : undefined;
  const tile = panel.icon === 'facts' ? null : <KindTile kind={panel.icon} />;
  // A Data of several groups names each in its lines.
  const groups = panel.state !== undefined && panel.state.some((line) => line.group !== undefined) ? panel.state : undefined;
  const state = groups === undefined ? panel.state : undefined;
  const entries = panel.entries;
  return (
    <PanelFrame tile={tile} name={panel.name} kind={panel.kind} scope={panel.scope} showScope={panel.icon !== 'facts'} back={panel.back === true && onBack !== undefined && <PanelBack onBack={onBack} />} sheet={sheet} onClose={onClose}>
      {entries !== undefined && onEntry !== undefined && <FactsList entries={entries} onOpen={onEntry} />}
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
      {panel.evidence && <EvidenceRows sections={panel.evidence} catalogue={catalogue} onAt={onAt} />}
      {address !== undefined && <PanelOpen to={address} {...panelDestination(address, proposal, 'Open its page')} />}
    </PanelFrame>
  );
}
