import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import { connectionsOf, VERBS } from '../model/folders.ts';
import { decidesOn } from '../model/catalogue.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { outcomesOf, outcomesWritten } from '../model/diff.ts';
import type { OutcomeWritten } from '../model/diff.ts';
import { NameOf, Problems, RecordLink, RecordLinks, SIGN, useModel } from './common.tsx';
import { List, RecordRow } from './models.tsx';
import type { TABS } from './models.tsx';
import { KIND, KindTile, typeWords, wordOf } from './parts/kinds.tsx';
import { Missing, Mono } from './parts/links.tsx';
import { Facts, GridRow } from './parts/lists.tsx';
import { Section, SectionStack, TextPanel } from './parts/panels.tsx';
import { FactWords, Outcomes, States, WrittenMark } from './parts/records.tsx';
import { Mark, Marks } from './parts/tiles.tsx';
import { Crumbs, TitleRow, useTitle } from './parts/titles.tsx';

const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The ids of a field that names one or a list. */
export const ids = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []);
const ACCESS: Record<string, string> = { read: 'Reads', write: 'Writes', 'read-write': 'Reads and writes' };
const VERB_WORDS: Record<string, string> = { send: 'Sends to', reply: 'Replies to', create: 'Creates in', read: 'Reads from', update: 'Updates in', delete: 'Deletes from' };
const COLS = 'minmax(0, 1fr) minmax(0, 1fr)';

/** The page of one record, at `<tab>/<id>`; an id that names no record of that tab is missing. */
export function RecordPage({ tab }: { tab: (typeof TABS)[number] }) {
  const { id = '' } = useParams();
  const { answer, catalogue, crumbs, line } = useModel();
  const record = catalogue?.record(id);
  const here = record !== undefined && catalogue?.address(id)?.startsWith(`${tab.to}/`) === true ? record : undefined;
  useTitle(here !== undefined ? catalogue?.nameOf(id) ?? id : tab.title);
  return (
    <>
      {answer === undefined || catalogue === undefined ? (
        line
      ) : here === undefined ? (
        <Missing list={tab} />
      ) : (
        <>
          <Crumbs into={crumbs} trail={[{ to: tab.to, title: tab.title }]} here={catalogue.nameOf(id)} />
          <RecordBody record={here} catalogue={catalogue} answer={answer} />
        </>
      )}
    </>
  );
}

/** What a change does to a record, on its page under the change: adds it, or updates the record that is there before it. */
export type Written = { verb: 'add' } | { verb: 'update'; before: ModelRecord };

/**
 * A record's page: its name with the tile of its kind and its marks, its description, then what
 * its kind shows, what names it, and its problems. Under a change, drawn as it would be, where
 * `written` says what the change does to it: its mark beside that of its kind, and for a flow, at
 * the right of each outcome, what the change does to it.
 */
export function RecordBody({ record, catalogue, answer, written }: { record: ModelRecord; catalogue: Catalogue; answer: ModelAnswer; written?: Written | undefined }) {
  const { kind, fields } = record;
  const description = fields.description;
  const body =
    kind === 'connections' ? (
      <Connection record={record} catalogue={catalogue} />
    ) : kind === 'data' ? (
      <DataStates record={record} catalogue={catalogue} />
    ) : kind === 'flows' ? (
      <Flow record={record} catalogue={catalogue} written={written} />
    ) : KIND[kind] !== undefined ? (
      <Thing record={record} catalogue={catalogue} />
    ) : (
      <Plain record={record} />
    );
  return (
    <>
      <TitleRow
        tile={<KindTile kind={kind} size="sm" />}
        title={<NameOf record={record} catalogue={catalogue} />}
        marks={
          <Marks>
            <Mark>{typeWords(kind, kind === 'data' || kind === 'flows' ? undefined : fields.kind)}</Mark>
            {fields.external === true && <Mark>External</Mark>}
            {written !== undefined && <WrittenMark sign={SIGN[written.verb]} />}
          </Marks>
        }
      />
      <SectionStack>
        {typeof description === 'string' && <TextPanel>{description}</TextPanel>}
        <Problems answer={answer} file={record.file} />
        {body}
        <NamedBy record={record} catalogue={catalogue} />
      </SectionStack>
    </>
  );
}

/** The facts of a record that are set: those its kind shows, each as a row. */
function FactsOf({ rows }: { rows: readonly { label: string; value: ReactNode; shown: boolean }[] }) {
  const shown = rows.filter((row) => row.shown);
  return shown.length === 0 ? null : <Facts rows={shown} />;
}

/** A part, a person or a system: what it is in and holds, its connections and the flows that act at it. */
function Thing({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const { fields, id } = record;
  const inside = catalogue.inside(id);
  const out = catalogue.from(id);
  const into = catalogue.to(id);
  const flows = catalogue.flowsAt(id);
  return (
    <>
      <FactsOf
        rows={[
          { label: 'In', value: <RecordLinks catalogue={catalogue} ids={ids(fields.in)} />, shown: fields.in !== undefined },
          { label: 'Technology', value: <RecordLinks catalogue={catalogue} ids={ids(fields.technology)} />, shown: fields.technology !== undefined },
          { label: 'Repository', value: <RecordLink catalogue={catalogue} id={fields.repository} />, shown: fields.repository !== undefined },
        ]}
      />
      {inside.length > 0 && (
        <Section title="Holds">
          <List label="Holds" empty="" cols={COLS}>
            {inside.map((each) => (
              <RecordRow key={each.id} record={each} catalogue={catalogue} cols={COLS} cells={[typeWords(each.kind, each.fields.kind)]} />
            ))}
          </List>
        </Section>
      )}
      {out.length + into.length > 0 && (
        <Section title="Connections">
          <List label="Connections" empty="" heading={['Connection', 'With']} cols={COLS}>
            {[...out.map((each) => ({ each, words: `To ${catalogue.nameOf(String(each.fields.to))}` })), ...into.map((each) => ({ each, words: `From ${catalogue.nameOf(String(each.fields.from))}` }))].map(({ each, words }) => (
              <RecordRow key={`${each.id} ${words}`} record={each} catalogue={catalogue} cols={COLS} cells={[words]} />
            ))}
          </List>
        </Section>
      )}
      {flows.length > 0 && (
        <Section title="Flows">
          <List label="Flows" empty="" cols={COLS}>
            {flows.map((flow) => (
              <RecordRow key={flow.id} record={flow} catalogue={catalogue} cols={COLS} cells={[actWords(flow, catalogue)]} />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

/** What a flow does, in words, by the far end of each connection it acts on: "Sends to Payment service", "Updates in Vouchers"; nothing where it acts on none. */
export function actWords(flow: ModelRecord, catalogue: Catalogue): string {
  return Object.keys(VERB_WORDS)
    .filter((verb) => flow.fields[verb] !== undefined)
    .map((verb) => `${VERB_WORDS[verb] as string} ${connectionsOf(flow.fields[verb]).map((each) => catalogue.nameOf(String(catalogue.record(each)?.fields[verb === 'reply' ? 'from' : 'to'] ?? each))).join(', ')}`)
    .join('; ');
}

/** A connection: its two ends, what it passes on the way, what it may do at a store, what it accepts, and the flows that act on it. */
function Connection({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const { fields } = record;
  const flows = catalogue.flowsOn(record.id);
  return (
    <>
      <FactsOf
        rows={[
          { label: 'From', value: <RecordLink catalogue={catalogue} id={fields.from} />, shown: true },
          { label: 'To', value: <RecordLink catalogue={catalogue} id={fields.to} />, shown: true },
          { label: 'Via', value: <RecordLinks catalogue={catalogue} ids={ids(fields.via)} />, shown: fields.via !== undefined },
          { label: 'Access', value: ACCESS[String(fields.access)] ?? String(fields.access), shown: fields.access !== undefined },
          { label: 'Data', value: ids(fields.data).length ? <RecordLinks catalogue={catalogue} ids={ids(fields.data)} /> : 'No Data allowed', shown: fields.data !== undefined },
          { label: 'Technology', value: <RecordLinks catalogue={catalogue} ids={ids(fields.technology)} />, shown: fields.technology !== undefined },
        ]}
      />
      {flows.length > 0 && (
        <Section title="Flows">
          <List label="Flows" empty="" cols={COLS}>
            {flows.map((flow) => (
              <RecordRow key={flow.id} record={flow} catalogue={catalogue} cols={COLS} cells={[`At ${catalogue.nameOf(String(flow.fields.at))}`]} />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

/** A Data: each group of its states, and each tag with the flows that set it. A Data with no states says so. */
function DataStates({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const setters = catalogue.setters(record.id);
  if (setters.size === 0) return null;
  return (
    <Section title="States">
      <States groups={[...setters].map(([group, tags]) => ({ name: group, tags: [...tags].map(([tag, flows]) => ({ tag, setters: flows.length === 0 ? undefined : <RecordLinks catalogue={catalogue} ids={flows.map((flow) => flow.id)} /> })) }))} />
    </Section>
  );
}

/** A state map as it reads: "Voucher status locked or burned", each fact once; a list of them, any of which may hold, each after a quiet "; or". */
export function StateWords({ map, catalogue }: { map: unknown; catalogue: Catalogue }) {
  if (Array.isArray(map))
    return (
      <>
        {map.map((each, index) => (
          <Fragment key={index}>
            {index > 0 && <span className="quiet">; or </span>}
            <StateWords map={each} catalogue={catalogue} />
          </Fragment>
        ))}
      </>
    );
  if (!isMap(map)) return null;
  const facts = Object.entries(map).flatMap(([data, groups]) => (isMap(groups) ? Object.entries(groups).map(([group, tags]) => ({ key: `${data}.${group}`, data: <RecordLink catalogue={catalogue} id={data} />, group, tags: ids(tags) })) : []));
  return <FactWords facts={facts} />;
}

/**
 * A flow: where it acts, what it does on which connection, its outcomes, and the steps that run
 * it, each a link to its scenario at that step. Where `written` says what a change does to the
 * flow, each outcome bears what the change does to it, against the flow as it is, and those the
 * change takes out come last.
 */
function Flow({ record, catalogue, written }: { record: ModelRecord; catalogue: Catalogue; written?: Written | undefined }) {
  const { fields } = record;
  const outcomes = written === undefined ? outcomesOf(fields).map(([id, outcome]): OutcomeWritten => ({ id, fields: outcome })) : outcomesWritten(fields, written.verb === 'update' ? written.before.fields : undefined);
  const steps = catalogue.stepsOf(record.id);
  // A flow with no verb names no `data`: the Data its results test and set are read from them, and said where a reader looks for `data`.
  const decides = decidesOn(fields);
  return (
    <>
      <FactsOf
        rows={[
          { label: 'At', value: <RecordLink catalogue={catalogue} id={fields.at} />, shown: true },
          { label: 'Does', value: decides !== undefined ? 'Decides' : actWords(record, catalogue), shown: decides !== undefined || actWords(record, catalogue) !== '' },
          { label: 'Data', value: ids(fields.data).length ? <RecordLinks catalogue={catalogue} ids={ids(fields.data)} /> : 'No Data allowed', shown: fields.data !== undefined },
          ...VERBS.flatMap((verb) => {
            const operation = fields[verb];
            if (!isMap(operation)) return [];
            return [{
              label: verb, shown: true,
              value: Object.entries(operation).map(([id, data]) => (
                <div key={id}><RecordLink catalogue={catalogue} id={id} /> · {ids(data).length ? <RecordLinks catalogue={catalogue} ids={ids(data)} /> : 'No Data'}</div>
              )),
            }];
          }),
          { label: 'Tests', value: <RecordLinks catalogue={catalogue} ids={decides?.tests ?? []} />, shown: (decides?.tests.length ?? 0) > 0 },
          { label: 'Sets', value: <RecordLinks catalogue={catalogue} ids={decides?.sets ?? []} />, shown: (decides?.sets.length ?? 0) > 0 },
        ]}
      />
      <Section title="Outcomes">
        <Outcomes
          outcomes={outcomes.map(({ id, fields: outcome, verb }) => ({
            id,
            name: typeof outcome.name === 'string' ? outcome.name : '',
            when: outcome.when !== undefined ? <StateWords map={outcome.when} catalogue={catalogue} /> : undefined,
            reply: outcome.reply === 'later' ? 'Later' : Array.isArray(outcome.reply) ? outcome.reply.length ? <RecordLinks catalogue={catalogue} ids={ids(outcome.reply)} /> : 'No Data' : undefined,
            sets: outcome.set !== undefined ? <StateWords map={outcome.set} catalogue={catalogue} /> : undefined,
            ...(verb !== undefined ? { mark: SIGN[verb] } : {}),
          }))}
        />
      </Section>
      {steps.length > 0 && (
        <Section title="Steps that run it">
          <List label="Steps" empty="" cols={COLS}>
            {steps.map((step) => (
              <GridRow
                key={`${step.scenario.id} ${step.index}`}
                to={`${catalogue.address(step.scenario.id) ?? `/scenarios/${step.scenario.id}`}?step=${step.index + 1}`}
                cols={COLS}
                tile={<KindTile kind="scenarios" size="sm" />}
                name={<NameOf record={step.scenario} />}
                cells={[<>Step {step.index + 1}</>]}
              />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

/** A technology or a repository: a repository's address; the rest is what names it. */
function Plain({ record }: { record: ModelRecord }) {
  const { url } = record.fields;
  return <FactsOf rows={[{ label: 'Address', value: <Mono>{String(url)}</Mono>, shown: typeof url === 'string' }]} />;
}

/** The records that name this one, which the sections above do not show already: by folder, then by name. */
function NamedBy({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const shown = new Set<string>([
    ...catalogue.inside(record.id).map((each) => each.id),
    ...catalogue.from(record.id).map((each) => each.id),
    ...catalogue.to(record.id).map((each) => each.id),
    ...catalogue.flowsAt(record.id).map((each) => each.id),
    ...catalogue.flowsOn(record.id).map((each) => each.id),
    ...catalogue.stepsOf(record.id).map((each) => each.scenario.id),
  ]);
  const rest = catalogue.namedBy(record.id).filter((each) => !shown.has(each.id) && each.kind !== 'changes' && each.kind !== 'reviews');
  if (rest.length === 0) return null;
  return (
    <Section title="Named by">
      <List label="Named by" empty="" cols={COLS}>
        {rest.map((each) => (
          <RecordRow key={each.id} record={each} catalogue={catalogue} cols={COLS} cells={[wordOf(each.kind)]} />
        ))}
      </List>
    </Section>
  );
}
