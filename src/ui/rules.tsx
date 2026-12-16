import { Fragment, type ReactNode } from 'react';
import { ChevronRight, Play } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord, Ruling } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { byName } from '../model/catalogue.ts';
import { textOf } from '../model/reading.ts';
import { ruleReplays, type RuleReplay } from './rule-replays.ts';
import { ModelMarks, NameOf, Problems, RecordLink, RecordLinks, RuleTile, StateMark, useModel } from './common.tsx';
import { KindTile } from './parts/kinds.tsx';
import { Code, Missing } from './parts/links.tsx';
import { FactRow, FactRows, GridRow, RowList, RowListHeading } from './parts/lists.tsx';
import { EmptyState, Panel, Section, SectionStack, Text, TextPanel } from './parts/panels.tsx';
import { RuleText, SentenceList } from './parts/records.tsx';
import { Mark } from './parts/tiles.tsx';
import { LargeTitle, TitleRow, useTitle } from './parts/titles.tsx';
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

/** A rule's verdict, statement, scope, evidence and definition. */
export function RulePage() {
  const { id = '' } = useParams();
  const { answer, catalogue, line } = useModel();
  const rule = catalogue?.record(id);
  useTitle(rule?.kind === 'rules' ? catalogue?.nameOf(id) ?? id : 'Rules');
  if (answer === undefined || catalogue === undefined) return line;
  if (rule?.kind !== 'rules') return <Missing list={LIST} />;
  const ruling = stateOf(answer, id);
  const kind = KINDS.find((each) => each.kind === rule.fields.kind);
  const facts = [
    { label: 'Kind', value: kind !== undefined ? `${kind.title}: ${kind.watches.toLowerCase()}` : typeof rule.fields.kind === 'string' ? rule.fields.kind : '' },
    ...(ruling.looked !== undefined ? [{ label: 'Looked at', value: `${ruling.looked} ${ruling.looked === 1 ? 'thing' : 'things'}` }] : []),
    ...waitRows(ruling, catalogue),
  ];
  return (
    <article className="reading-article rule-article">
      <div className="rule-summary">
        <TitleRow
          tile={<RuleTile state={ruling.state} size="sm" />}
          title={<NameOf record={rule} />}
          marks={
            <ModelMarks>
              <StateMark state={ruling.state} />
              {ruling.debt.length > 0 && <Mark>{ruling.debt.length} in debt</Mark>}
            </ModelMarks>
          }
        />
        {typeof rule.fields.description === 'string' && <Text>{rule.fields.description}</Text>}
      </div>
      <FactRows>
        {facts.map(({ label, value }) => (
          <FactRow key={label} label={label}>
            <div>{value}</div>
          </FactRow>
        ))}
      </FactRows>
      <Problems answer={answer} file={rule.file} />
      <RuleEvidence rule={rule} catalogue={catalogue} answer={answer} subjects={ruling.breaks} />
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
    </article>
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

/** Keep the scenario start distinct from the exact failed replay. */
function RuleTrace({ example, catalogue }: { example: RuleReplay; catalogue: Catalogue }) {
  const { scenario, step, description, context, location, rows } = example;
  const name = catalogue.nameOf(scenario);
  const action = step === undefined ? 'Open failing ending' : 'Open failing step';
  // Several alternatives can check the same fact. Show the observed value once.
  const actual = new Map(rows.map(row => [row.fact, row]));
  const ways = new Set(rows.map(row => row.way));
  return (
    <div className="rule-example">
      <h3><Link className="text-link" to={`/scenarios/${scenario}`} title="Open scenario at the start">{name}</Link></h3>
      <ol className="rule-trace">
        {step === undefined && <li>{context}</li>}
        <li>
          <span className="rule-note">{step === undefined ? <>Ending · <code>{location}</code></> : location}</span>
          <p className="rule-reason">
            {step === undefined ? description : <RecordLink catalogue={catalogue} id={example.subject} />}
            {step !== undefined && <span className="rule-note">{context}</span>}
          </p>
        </li>
        {rows.length > 0 && (
          <li>
            <div className="rule-actual" role="group" aria-label="Actual values">
              {[...actual.values()].map(row => (
                <span key={row.fact}>{textOf([row.name])} <strong>{row.actual}</strong></span>
              ))}
            </div>
            <details>
              <summary><ChevronRight size={14} aria-hidden="true" />Expected values</summary>
              <div className="rule-expected">
                {rows.map((row, i) => <Fragment key={i}>
                  {i > 0 && rows[i - 1].way !== row.way && <div className="rule-or">or</div>}
                  <div className="rule-condition"><span>{textOf([row.name])}</span>{row.value}</div>
                </Fragment>)}
                {ways.size > 1 && ways.size < rows.length && <p className="rule-note">All conditions in one group must hold.</p>}
              </div>
            </details>
          </li>
        )}
        <li>
          <Link className="rule-replay" to={example.to} aria-label={`${action} · ${name} · ${location}`}>
            <Play size={13} aria-hidden="true" />{action}
          </Link>
        </li>
      </ol>
    </div>
  );
}

function RuleEvidence({ answer, rule, catalogue, subjects }: { answer: ModelAnswer; rule: ModelRecord; catalogue: Catalogue; subjects: string[] }) {
  if (!subjects.length) return null;
  const examples = [...ruleReplays(answer, catalogue, rule, subjects)];
  const covered = new Set(examples.map(example => example.subject));
  // Structural rules and failures without a saved replay retain their record links.
  const remaining = subjects.filter(subject => !covered.has(subject));
  const records = remaining.length > 0 && (
    <SentenceList items={remaining.map(who => ({ key: who, node: <Who who={who} catalogue={catalogue} /> }))} />
  );
  if (!examples.length) return <Section title="What breaks it">{records}</Section>;
  return (
    <Section title="Evidence">
      <div className="rule-evidence">
        {examples.map(example => <RuleTrace key={example.to} example={example} catalogue={catalogue} />)}
        {records}
      </div>
    </Section>
  );
}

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
