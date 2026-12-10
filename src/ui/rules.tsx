import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord, Ruling } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { byName } from '../model/catalogue.ts';
import { journeyAddress } from '../model/reading.ts';
import { NameOf, Problems, RecordLink, RecordLinks, RuleTile, StateMark, useModel } from './common.tsx';
import { KindTile } from './parts/kinds.tsx';
import { Code, Missing, NameLink } from './parts/links.tsx';
import { Facts, GridRow, RowList, RowListHeading } from './parts/lists.tsx';
import { EmptyState, Panel, Section, SectionStack, TextPanel } from './parts/panels.tsx';
import { RuleText, SentenceList } from './parts/records.tsx';
import { Mark, Marks } from './parts/tiles.tsx';
import { Crumbs, LargeTitle, TitleRow, useTitle } from './parts/titles.tsx';
import { ids } from './record.tsx';

/** The kinds of rule, in their order, with what each watches. */
const KINDS: readonly { kind: string; title: string; watches: string }[] = [
  { kind: 'shape', title: 'Shape', watches: 'Records and single connections' },
  { kind: 'way', title: 'Ways', watches: 'Paths over connections' },
  { kind: 'place', title: 'Place', watches: 'A thing arriving at a place' },
  { kind: 'state', title: 'State', watches: 'A fact getting another tag' },
  { kind: 'end', title: 'End', watches: 'A journey reaching an ending' },
];
const ORDER: readonly Ruling['state'][] = ['broken', 'not-judged', 'nothing', 'holds'];
const COLS = 'minmax(0, 1fr) 160px';
const LIST = { to: '/rules', title: 'Rules' };
const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A rule's state; one the check gave none is not judged. */
const stateOf = (answer: ModelAnswer, id: string): Ruling => answer.rulings?.[id] ?? { state: 'not-judged', breaks: [], debt: [] };

/** The list of rules, `/rules`: by kind, each kind's rules in the order of the states, then by name. */
export function RulesList() {
  useTitle('Rules');
  const { answer, catalogue, line } = useModel();
  if (answer === undefined || catalogue === undefined) return line;
  const rules = catalogue.of('rules');
  const sorted = (kind: string) => rules.filter((rule) => rule.fields.kind === kind).sort((a, b) => ORDER.indexOf(stateOf(answer, a.id).state) - ORDER.indexOf(stateOf(answer, b.id).state) || byName(a, b));
  const other = rules.filter((rule) => !KINDS.some(({ kind }) => kind === rule.fields.kind));
  return (
    <>
      <LargeTitle>Rules</LargeTitle>
      {rules.length === 0 ? (
        <EmptyState title="No rules yet.">
          Write what must hold in <code>rules/</code>.
        </EmptyState>
      ) : (
        <SectionStack>
          {[...KINDS, { kind: '', title: 'Of no kind', watches: '' }].map(({ kind, title }) => {
            const these = kind === '' ? other : sorted(kind);
            if (these.length === 0) return null;
            return (
              <Section key={title} title={title} large>
                <Panel>
                  <RowListHeading columns={['Rule', 'State']} cols={COLS} />
                  <RowList label={title}>
                    {these.map((rule) => {
                      const { state } = stateOf(answer, rule.id);
                      return <GridRow key={rule.id} to={`/rules/${rule.id}`} cols={COLS} tile={<RuleTile state={state} size="sm" />} name={<NameOf record={rule} />} cells={[<StateMark state={state} />]} />;
                    })}
                  </RowList>
                </Panel>
              </Section>
            );
          })}
        </SectionStack>
      )}
    </>
  );
}

/** The page of one rule, `/rules/<id>`: its state, once, beside its name; what breaks it and where, its debt, the rule as written, and its problems. */
export function RulePage() {
  const { id = '' } = useParams();
  const { answer, catalogue, crumbs, line } = useModel();
  const rule = catalogue?.record(id);
  useTitle(rule?.kind === 'rules' ? catalogue?.nameOf(id) ?? id : 'Rules');
  if (answer === undefined || catalogue === undefined) return line;
  if (rule?.kind !== 'rules') return <Missing list={LIST} />;
  const ruling = stateOf(answer, id);
  const kind = KINDS.find((each) => each.kind === rule.fields.kind);
  return (
    <>
      <Crumbs into={crumbs} trail={[LIST]} here={catalogue.nameOf(id)} />
      <TitleRow
        tile={<RuleTile state={ruling.state} size="sm" />}
        title={<NameOf record={rule} />}
        marks={
          <Marks>
            <StateMark state={ruling.state} />
            {ruling.debt.length > 0 && <Mark>{ruling.debt.length} in debt</Mark>}
          </Marks>
        }
      />
      <SectionStack>
        {typeof rule.fields.description === 'string' && <TextPanel>{rule.fields.description}</TextPanel>}
        <Problems answer={answer} file={rule.file} />
        <Facts
          rows={[
            { label: 'Kind', value: kind !== undefined ? `${kind.title}: ${kind.watches.toLowerCase()}` : typeof rule.fields.kind === 'string' ? rule.fields.kind : '' },
            ...(ruling.looked !== undefined ? [{ label: 'Looked at', value: `${ruling.looked} ${ruling.looked === 1 ? 'thing' : 'things'}` }] : []),
            ...waitRows(ruling, catalogue),
          ]}
        />
        <BrokenOn rule={rule} answer={answer} catalogue={catalogue} />
        {ruling.breaks.length > 0 && (
          <Section title="What breaks it">
            <SentenceList items={ruling.breaks.map((who) => ({ key: who, node: <Who who={who} catalogue={catalogue} /> }))} />
          </Section>
        )}
        {ruling.debt.length > 0 && (
          <Section title="In debt">
            <TextPanel>
              Breaks it, and stands for now: <RecordLinks catalogue={catalogue} ids={ruling.debt} />
            </TextPanel>
          </Section>
        )}
        <Section title="The rule as written">
          <RuleText text={written(rule.fields)} />
        </Section>
      </SectionStack>
    </>
  );
}

/**
 * What a rule that is not judged waits for, as rows of its facts: the records with an error that
 * it needs, said so where it names them itself, and the scenarios that were not walked whole,
 * with how many were.
 */
function waitRows(ruling: Ruling, catalogue: Catalogue): { label: string; value: ReactNode }[] {
  const waits = ruling.waits;
  if (waits === undefined) return [];
  return [
    ...(waits.records.length > 0 ? [{ label: waits.named === true ? 'Needs' : 'Waits for', value: <RecordLinks catalogue={catalogue} ids={waits.records} /> }] : []),
    ...(waits.scenarios.length > 0
      ? [
          {
            label: 'Not judged in',
            value: (
              <>
                <RecordLinks catalogue={catalogue} ids={waits.scenarios} />
                {waits.walked !== undefined && waits.of !== undefined && ` · ${waits.walked} of ${waits.of} ${waits.of === 1 ? 'scenario' : 'scenarios'} walked whole`}
              </>
            ),
          },
        ]
      : []),
  ];
}

/** One thing that breaks a rule: a record, a way from one thing to another, or a scenario at an ending. */
function Who({ who, catalogue }: { who: string; catalogue: Catalogue }) {
  const [from, to] = who.split(' -> ');
  if (to !== undefined)
    return (
      <>
        A way from <RecordLink catalogue={catalogue} id={from} /> to <RecordLink catalogue={catalogue} id={to} />
      </>
    );
  const [scenario, ending] = who.split(' at ');
  if (ending !== undefined)
    return (
      <>
        <RecordLink catalogue={catalogue} id={scenario} /> at its ending <Code>{ending}</Code>
      </>
    );
  const record = catalogue.record(who);
  return (
    <>
      {record !== undefined && <KindTile kind={record.kind} size="sm" />} <RecordLink catalogue={catalogue} id={who} />
    </>
  );
}

/**
 * Where a journey breaks the rule: for each scenario, the first journey that does, and the step,
 * or the ending, where it does; each a link that opens the scenario there.
 */
function BrokenOn({ rule, answer, catalogue }: { rule: ModelRecord; answer: ModelAnswer; catalogue: Catalogue }) {
  // Where: the flow of the step that breaks it, or the ending.
  type Place = { scenario: string; to: string; where: string };
  const places = Object.entries(answer.walks ?? {}).flatMap(([scenario, walk]): Place[] => {
    for (const journey of walk.journeys) {
      const move = journey.moves.findIndex((each) => each.broken.includes(rule.id));
      if (move >= 0) {
        // A move names its step by its place among the steps the walk lays out, where a step enters a scenario; else among the file's.
        const step = journey.moves[move]?.step ?? 0;
        return [{ scenario, to: journeyAddress(scenario, journey, move + 1), where: catalogue.nameOf((walk.steps !== undefined ? walk.steps[step]?.flow : steps(catalogue.record(scenario))[step]) ?? '') }];
      }
      if (journey.broken.includes(rule.id)) return [{ scenario, to: journeyAddress(scenario, journey), where: `at its ending ${journey.ending}` }];
    }
    return [];
  });
  if (places.length === 0) return null;
  return (
    <Section title="Where a journey breaks it">
      <SentenceList
        items={places.map((place) => ({
          key: place.scenario,
          node: (
            <NameLink to={place.to}>
              {catalogue.nameOf(place.scenario)} · {place.where}
            </NameLink>
          ),
        }))}
      />
    </Section>
  );
}

/** The flows of a scenario's steps, in order. */
const steps = (scenario: ModelRecord | undefined): string[] => (Array.isArray(scenario?.fields.steps) ? scenario.fields.steps : []).map((step) => (typeof step === 'string' ? step : isMap(step) && typeof step.flow === 'string' ? step.flow : ''));

/** The keys of a rule that say what it watches, as its file writes them: all but its name, its description and its debt. */
export function written(fields: Record<string, unknown>): string {
  const { name: _name, description: _description, debt: _debt, ...rest } = fields;
  return lines(rest, 0).join('\n');
}

/** A value as YAML writes it in block style, for the eye. */
function lines(value: unknown, depth: number): string[] {
  const pad = '  '.repeat(depth);
  if (isMap(value))
    return Object.entries(value).flatMap(([key, inner]) => {
      if (isMap(inner) || (Array.isArray(inner) && inner.some((item) => typeof item === 'object' && item !== null))) return [`${pad}${key}:`, ...lines(inner, depth + 1)];
      return [`${pad}${key}: ${scalar(inner)}`];
    });
  if (Array.isArray(value)) return value.flatMap((item) => (isMap(item) ? lines(item, depth + 1).map((line, index) => (index === 0 ? `${pad}- ${line.trimStart()}` : line)) : [`${pad}- ${scalar(item)}`]));
  return [`${pad}${scalar(value)}`];
}
const scalar = (value: unknown): string => (Array.isArray(value) ? `[${value.map(scalar).join(', ')}]` : String(value));

