import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { ModelRecord } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { NameOf, useModel } from './common.tsx';
import { KindTile, typeWords } from './parts/kinds.tsx';
import { GridRow, RowList, RowListHeading } from './parts/lists.tsx';
import { EmptyState, Panel } from './parts/panels.tsx';
import { Tabs } from './parts/tabs.tsx';
import { LargeTitle, useTitle } from './parts/titles.tsx';

/** The tabs of Models, in their order: the address of each list, its title, the folder it lists, and what its list says under its title while it is empty. */
export const TABS = [
  { to: '/models', title: 'Software', none: 'A system is software seen as one whole, ours or external; its apps, stores and components are inside it.' },
  { to: '/actors', title: 'Actors', folder: 'people', none: 'An actor is a role of person who uses or operates the software.' },
  { to: '/connections', title: 'Connections', none: 'A connection is one thing acting on another along one route.' },
  { to: '/data', title: 'Data', folder: 'data', none: 'A Data is a named thing that a flow carries or changes, with the facts a scenario tracks about it.' },
  { to: '/flows', title: 'Flows', none: 'A flow is one act of an app or a component, with every result it can have.' },
  { to: '/technologies', title: 'Technologies', folder: 'technologies', none: 'A technology is a named language, runtime, framework, product, protocol or format.' },
  { to: '/repositories', title: 'Repositories', folder: 'repositories', none: 'A repository holds code or deploy files of the system.' },
] as const;
const [SOFTWARE, , CONNECTIONS, , FLOWS] = TABS;

/** The tab of Models an address is on: the one whose list it is, or whose record; none elsewhere. */
export const tabAt = (pathname: string): (typeof TABS)[number] | undefined => TABS.find((tab) => pathname === tab.to || pathname.startsWith(`${tab.to}/`));

/** The row of tabs under the title of each list of Models; the current one is lit. The page of a record has none: its crumbs lead back to its list. */
function ModelsTabs() {
  const { pathname } = useLocation();
  return <Tabs label="Models" look="segmented" tabs={TABS} current={tabAt(pathname)?.to} />;
}

/** A list of Models: the title, as every list has one, the tabs under it, then the list once the model is read. */
export function ModelsPage({ children }: { children: (catalogue: Catalogue) => ReactNode }) {
  const { catalogue, line } = useModel();
  return (
    <>
      <LargeTitle>Models</LargeTitle>
      <ModelsTabs />
      {catalogue === undefined ? line : children(catalogue)}
    </>
  );
}

const TREE = 'minmax(0, 1fr) 220px';

/** The type of a thing in the list of Software, in words: "App · service", and "System · external" for one outside, as the type says it. */
export const softwareType = (record: ModelRecord): string => [typeWords(record.kind, record.fields.kind), ...(record.fields.external === true ? ['external'] : [])].join(' · ');
const TWO = 'minmax(0, 1fr) minmax(0, 1fr)';
const NAME = 'minmax(0, 1fr)';

/** One list: its rows in a panel, or the panel that says it has none, and, where `none` is given, in a sentence what it would list. */
export function List({ label, empty, none, heading, cols, children }: { label: string; empty: string; none?: string; heading?: readonly string[]; cols: string; children: ReactNode[] }) {
  if (children.length === 0) return <EmptyState title={empty}>{none}</EmptyState>;
  return (
    <Panel>
      {heading !== undefined && <RowListHeading columns={heading} cols={cols} />}
      <RowList label={label}>{children}</RowList>
    </Panel>
  );
}

/** A row of a record: its tile and its name, a link to its page. */
export function RecordRow({ record, catalogue, cols = NAME, cells, depth, strong, marks }: { record: ModelRecord; catalogue: Catalogue; cols?: string; cells?: ReactNode[]; depth?: number; strong?: boolean; marks?: ReactNode }) {
  return (
    <GridRow
      to={catalogue.address(record.id) ?? '/'}
      cols={cols}
      tile={<KindTile kind={record.kind} size="sm" />}
      name={<NameOf record={record} catalogue={catalogue} />}
      {...(cells !== undefined ? { cells } : {})}
      {...(depth !== undefined ? { depth } : {})}
      {...(strong !== undefined ? { strong } : {})}
      {...(marks !== undefined ? { marks } : {})}
    />
  );
}

/** The Software tab: the systems and what is in them, as a tree, with the type of each and whether it is outside. */
export function SoftwareList() {
  useTitle('Models');
  return (
    <ModelsPage>
      {(catalogue) => (
        <List label="Software" empty="No systems yet." none={SOFTWARE.none} heading={['Name', 'Type']} cols={TREE}>
          {catalogue.software.map(({ record, depth }, index) => (
            <RecordRow
              // A component in several apps has a row under each.
              key={`${index} ${record.id}`}
              record={record}
              catalogue={catalogue}
              cols={TREE}
              depth={depth}
              strong={record.kind === 'systems'}
              cells={[softwareType(record)]}
            />
          ))}
        </List>
      )}
    </ModelsPage>
  );
}

/** A tab that lists one folder by name, under a row of heads, as every list has one. */
export function NamesList({ tab }: { tab: (typeof TABS)[number] & { folder: string } }) {
  useTitle('Models');
  return (
    <ModelsPage>
      {(catalogue) => (
        <List label={tab.title} empty={`No ${tab.title.toLowerCase()} yet.`} none={tab.none} heading={['Name']} cols={NAME}>
          {catalogue.of(tab.folder).map((record) => (
            <RecordRow key={record.id} record={record} catalogue={catalogue} />
          ))}
        </List>
      )}
    </ModelsPage>
  );
}

/** The Connections tab: each connection's name, and the way from one end to the other beside it. */
export function ConnectionsList() {
  useTitle('Models');
  return (
    <ModelsPage>
      {(catalogue) => (
        <List label="Connections" empty="No connections yet." none={CONNECTIONS.none} heading={['Name', 'From → to']} cols={TWO}>
          {catalogue.of('connections').map((record) => (
            <RecordRow key={record.id} record={record} catalogue={catalogue} cols={TWO} cells={[`${catalogue.nameOf(String(record.fields.from))} → ${catalogue.nameOf(String(record.fields.to))}`]} />
          ))}
        </List>
      )}
    </ModelsPage>
  );
}

/** The Flows tab: each flow, and the part it acts at. */
export function FlowsList() {
  useTitle('Models');
  return (
    <ModelsPage>
      {(catalogue) => (
        <List label="Flows" empty="No flows yet." none={FLOWS.none} heading={['Flow', 'At']} cols={TWO}>
          {catalogue.of('flows').map((record) => (
            <RecordRow key={record.id} record={record} catalogue={catalogue} cols={TWO} cells={[catalogue.nameOf(String(record.fields.at))]} />
          ))}
        </List>
      )}
    </ModelsPage>
  );
}
