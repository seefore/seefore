import { Fragment, useEffect } from 'react';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLocation, useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord } from '../model/answer.ts';
import { connectionsOf, VERBS } from '../model/folders.ts';
import { decidesOn } from '../model/catalogue.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { outcomesOf } from '../model/diff.ts';
import { ACCESS } from '../model/reading.ts';
import { ModelMarks, NameOf, Problems, RecordLink, RecordLinks, useModel } from './common.tsx';
import { List, RecordRow } from './models.tsx';
import type { TABS } from './models.tsx';
import { KIND, KindTile, typeWords, wordOf } from './parts/kinds.tsx';
import { Missing, Mono, Quiet } from './parts/links.tsx';
import { FactRow, FactRows, GridRow } from './parts/lists.tsx';
import { Section, SectionStack, Text } from './parts/panels.tsx';
import { FactWords, Outcomes, States } from './parts/records.tsx';
import { Mark } from './parts/tiles.tsx';
import { TitleRow, useTitle } from './parts/titles.tsx';

const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The ids of a field that names one or a list. */
export const ids = (value: unknown): string[] => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : []);
const VERB_WORDS: Record<string, string> = { send: 'Sends to', reply: 'Replies to', create: 'Creates in', read: 'Reads from', update: 'Updates in', delete: 'Deletes from' };
const COLS = 'var(--record-columns, minmax(0, 1fr) minmax(0, 1fr))';

/** The page of one record, at `<tab>/<id>`; an id that names no record of that tab is missing. */
export function RecordPage({ tab }: { tab: (typeof TABS)[number] }) {
  const { id = '' } = useParams();
  const { answer, catalogue, line } = useModel();
  const record = catalogue?.record(id);
  const here = record !== undefined && catalogue?.address(id)?.startsWith(`${tab.to}/`) === true ? record : undefined;
  useTitle(here !== undefined ? catalogue?.nameOf(id) ?? id : tab.title);
  if (answer === undefined || catalogue === undefined) return line;
  if (here === undefined) return <Missing list={tab} />;
  return <RecordBody record={here} catalogue={catalogue} answer={answer} />;
}

/** The article for a record in the current model. */
function RecordBody({ record, catalogue, answer }: { record: ModelRecord; catalogue: Catalogue; answer: ModelAnswer }) {
  const { kind, fields } = record;
  const { hash } = useLocation();
  useEffect(() => {
    if (kind === 'flows' && hash) document.getElementById('outcome-' + hash.slice(1))?.scrollIntoView({ block: 'center' });
  }, [kind, record.id, hash]);
  const description = fields.description;
  const facts =
    kind === 'connections' ? (
      <ConnectionFacts record={record} catalogue={catalogue} />
    ) : kind === 'flows' ? (
      <FlowFacts record={record} catalogue={catalogue} />
    ) : KIND[kind] !== undefined ? (
      <ThingFacts record={record} catalogue={catalogue} />
    ) : (kind === 'repositories' || kind === 'technologies') && typeof fields.url === 'string' ? (
      <FactRows>
        <FactRow label="Address"><Mono>{fields.url}</Mono></FactRow>
      </FactRows>
    ) : null;
  const body =
    kind === 'connections' ? (
      <ConnectionFlows record={record} catalogue={catalogue} />
    ) : kind === 'data' ? (
      <DataStates record={record} catalogue={catalogue} />
    ) : kind === 'flows' ? (
      <Flow record={record} catalogue={catalogue} />
    ) : KIND[kind] !== undefined ? (
      <Thing record={record} catalogue={catalogue} />
    ) : null;
  // For an unnamed connection the endpoints are already its name.
  const direction = kind === 'connections' && <ConnectionDirection record={record} catalogue={catalogue} />;
  const endpointsAsTitle = kind === 'connections' && typeof fields.name !== 'string';
  const title = (
    <TitleRow
      tile={<KindTile kind={kind} size="sm" />}
      title={endpointsAsTitle ? direction : <NameOf record={record} catalogue={catalogue} />}
      marks={
        <ModelMarks>
          <Mark>{typeWords(kind, kind === 'data' || kind === 'flows' ? undefined : fields.kind)}</Mark>
          {fields.external === true && <Mark>External</Mark>}
        </ModelMarks>
      }
    />
  );
  const problems = <Problems answer={answer} file={record.file} />;
  const references = <NamedBy record={record} catalogue={catalogue} />;
  return (
    <article className="reading-article model-article">
      <div className="article-intro">
        {title}
        {!endpointsAsTitle && direction}
        <SectionStack>
          {typeof description === 'string' && <Text>{description}</Text>}
          {facts}
        </SectionStack>
      </div>
      <SectionStack>
        {problems}
        {body}
        {references}
      </SectionStack>
    </article>
  );
}

/** In an article each related record has a line of its own. */
function ArticleLinks({ catalogue, targets }: { catalogue: Catalogue; targets: readonly string[] }) {
  if (targets.length === 0) return <Quiet>—</Quiet>;
  return targets.map((id, i) => <RecordLink key={id + ' ' + i} catalogue={catalogue} id={id} icon />);
}

/** A record's parents, technologies and repository, in the order the model gives them. */
function ThingFacts({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const { fields } = record;
  const rows = [
    { label: 'In', value: fields.in },
    { label: 'Technology', value: fields.technology },
    { label: 'Repository', value: fields.repository },
  ].filter((row) => row.value !== undefined);
  if (!rows.length) return null;
  return (
    <FactRows>
      {rows.map(({ label, value }) => (
        <FactRow key={label} label={label}>
          <ArticleLinks catalogue={catalogue} targets={ids(value)} />
        </FactRow>
      ))}
    </FactRows>
  );
}

/** The contents, connections and flows of a part, a person or a system. */
function Thing({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const { id } = record;
  const inside = catalogue.inside(id);
  const out = catalogue.from(id);
  const into = catalogue.to(id);
  const flows = catalogue.flowsAt(id);
  return (
    <>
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
          <List label="Connections" empty="" cols={COLS}>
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

/** Keep the declared direction even when a flow reads from the target or sends a reply. */
function ConnectionDirection({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const end = (label: string, id: unknown) => (
    <span className="connection-end">
      <span className="unseen">{label}</span>
      {typeof id === 'string' ? <RecordLink catalogue={catalogue} id={id} icon /> : <Quiet>—</Quiet>}
    </span>
  );
  return (
    <span className="connection-direction">
      {end('From', record.fields.from)}
      <ArrowRight className="connection-arrow" aria-hidden="true" />
      {end('To', record.fields.to)}
    </span>
  );
}

function ConnectionFacts({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const { via, access, data, technology } = record.fields;
  if (via === undefined && access === undefined && data === undefined && technology === undefined) return null;
  const allowed = ids(data);
  return (
    <FactRows>
      {via !== undefined && <FactRow label="Via"><ArticleLinks catalogue={catalogue} targets={ids(via)} /></FactRow>}
      {access !== undefined && <FactRow label="Access"><span>{ACCESS[String(access)] ?? String(access)}</span></FactRow>}
      {data !== undefined && <FactRow label="Data">{allowed.length ? <ArticleLinks catalogue={catalogue} targets={allowed} /> : <span>No Data allowed</span>}</FactRow>}
      {technology !== undefined && <FactRow label="Technology"><ArticleLinks catalogue={catalogue} targets={ids(technology)} /></FactRow>}
    </FactRows>
  );
}

function ConnectionFlows({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const flows = catalogue.flowsOn(record.id);
  if (!flows.length) return null;
  return (
    <Section title="Flows">
      <List label="Flows" empty="" cols={COLS}>
        {flows.map((flow) => (
          <RecordRow key={flow.id} record={flow} catalogue={catalogue} cols={COLS} cells={[`At ${catalogue.nameOf(String(flow.fields.at))}`]} />
        ))}
      </List>
    </Section>
  );
}

/** Each group of states, with the flows that set each tag. */
function DataStates({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const setters = catalogue.setters(record.id);
  if (setters.size === 0) return null;
  return (
    <Section title="States">
      <States
        groups={[...setters].map(([name, tags]) => ({
          name,
          tags: [...tags].map(([tag, flows]) => ({
            tag,
            setters: flows.length === 0 ? undefined : <ArticleLinks catalogue={catalogue} targets={flows.map((flow) => flow.id)} />,
          })),
        }))}
      />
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

/** Show the connection and data for each operation, or the data a local decision tests and sets. */
function FlowFacts({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const { fields } = record;
  const decides = decidesOn(fields);
  const action = decides ? 'Decides' : actWords(record, catalogue);
  const rows: { label: string; value: ReactNode }[] = [
    { label: 'At', value: <RecordLink catalogue={catalogue} id={fields.at} icon /> },
  ];
  if (action) rows.push({ label: 'Does', value: <span>{action}</span> });
  for (const verb of VERBS) {
    const operation = fields[verb];
    if (!isMap(operation)) continue;
    rows.push({
      label: verb,
      value: Object.entries(operation).map(([id, data]) => {
        const payload = ids(data);
        return (
          <div className="flow-operation" key={id}>
            <RecordLink catalogue={catalogue} id={id} icon />
            <div className="operation-data">
              {payload.length ? <ArticleLinks catalogue={catalogue} targets={payload} /> : 'No Data'}
            </div>
          </div>
        );
      }),
    });
  }
  if (decides) {
    for (const [label, targets] of [['Tests', decides.tests], ['Sets', decides.sets]] as const) {
      if (targets.length) rows.push({ label, value: <ArticleLinks catalogue={catalogue} targets={targets} /> });
    }
  }
  return (
    <FactRows>
      {rows.map(({ label, value }) => <FactRow key={label} label={label}>{value}</FactRow>)}
    </FactRows>
  );
}

/** The outcomes of a flow and the steps that run it. */
function Flow({ record, catalogue }: { record: ModelRecord; catalogue: Catalogue }) {
  const outcomes = outcomesOf(record.fields);
  const steps = catalogue.stepsOf(record.id);
  return (
    <>
      <Section title="Outcomes">
        <Outcomes
          outcomes={outcomes.map(([id, outcome]) => ({
            id,
            name: typeof outcome.name === 'string' ? outcome.name : '',
            when: outcome.when !== undefined ? <StateWords map={outcome.when} catalogue={catalogue} /> : undefined,
            reply: outcome.reply === 'later' ? 'Later' : Array.isArray(outcome.reply) ? outcome.reply.length ? <RecordLinks catalogue={catalogue} ids={ids(outcome.reply)} /> : 'No Data' : undefined,
            sets: outcome.set !== undefined ? <StateWords map={outcome.set} catalogue={catalogue} /> : undefined,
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
