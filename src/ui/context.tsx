import { useParams } from 'react-router-dom';
import type { ModelRecord } from '../model/answer.ts';
import { Problems, RecordLinks, useModel } from './common.tsx';
import { KindTile } from './parts/kinds.tsx';
import { Missing } from './parts/links.tsx';
import { Facts, GridRow, RowList, RowListHeading } from './parts/lists.tsx';
import { EmptyState, Panel, SectionStack, TextPanel } from './parts/panels.tsx';
import { Mark } from './parts/tiles.tsx';
import { Crumbs, LargeTitle, TitleRow, useTitle } from './parts/titles.tsx';
import { ids } from './record.tsx';

const COLS = 'minmax(0, 1fr) 100px';
const LIST = { to: '/context', title: 'Context' };

/** A context line's sentence and whether it binds or decides: `must`, else `prefer`. */
const lineOf = (record: ModelRecord): { text: string; binds: boolean } => (typeof record.fields.must === 'string' ? { text: record.fields.must, binds: true } : { text: String(record.fields.prefer ?? record.id), binds: false });

/** The context lines, `/context`: those that bind first, each by its sentence. */
export function ContextList() {
  useTitle('Context');
  const { catalogue, line } = useModel();
  if (catalogue === undefined) return line;
  const lines = catalogue.of('context').sort((a, b) => Number(lineOf(b).binds) - Number(lineOf(a).binds) || lineOf(a).text.localeCompare(lineOf(b).text));
  return (
    <>
      <LargeTitle>Context</LargeTitle>
      {lines.length === 0 ? (
        <EmptyState title="No context yet.">What the team holds to that no rule can judge: a sentence each, with why.</EmptyState>
      ) : (
        <Panel>
          <RowListHeading columns={['Line', '']} cols={COLS} />
          <RowList label="Context">
            {lines.map((record) => (
              <GridRow key={record.id} to={`/context/${record.id}`} cols={COLS} tile={<KindTile kind="context" size="sm" />} name={lineOf(record).text} cells={[<Mark>{lineOf(record).binds ? 'Must' : 'Prefer'}</Mark>]} />
            ))}
          </RowList>
        </Panel>
      )}
    </>
  );
}

/** The page of a context line, `/context/<id>`: its sentence, why, what it is about, and its problems. */
export function ContextPage() {
  const { id = '' } = useParams();
  const { answer, catalogue, crumbs, line } = useModel();
  const record = catalogue?.record(id);
  useTitle('Context');
  if (answer === undefined || catalogue === undefined) return line;
  if (record?.kind !== 'context') return <Missing list={LIST} />;
  const { text, binds } = lineOf(record);
  return (
    <>
      <Crumbs into={crumbs} trail={[LIST]} here={text} />
      <TitleRow tile={<KindTile kind="context" size="sm" />} title={text} marks={<Mark>{binds ? 'Must' : 'Prefer'}</Mark>} />
      <SectionStack>
        {typeof record.fields.why === 'string' && <TextPanel>{record.fields.why}</TextPanel>}
        <Problems answer={answer} file={record.file} />
        {record.fields.about !== undefined && <Facts rows={[{ label: 'About', value: <RecordLinks catalogue={catalogue} ids={ids(record.fields.about)} /> }]} />}
      </SectionStack>
    </>
  );
}
