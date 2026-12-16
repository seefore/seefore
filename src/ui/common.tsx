// What the pages share that reads the model: the hook that gives it, and the thin pieces that look a
// record, a problem or a rule's state up in it and hand what they found to a part of parts/, which
// knows nothing of the model.
import type { ReactNode } from 'react';
import { ListChecks } from 'lucide-react';
import { useLocation, useOutletContext, useParams } from 'react-router-dom';
import type { ModelAnswer, ModelRecord, Problem, Ruling } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { problemsOf } from '../model/catalogue.ts';
import type { Verb } from '../model/diff.ts';
import { KindTile } from './parts/kinds.tsx';
import { Joined, NameLink, NameText, Quiet } from './parts/links.tsx';
import { PageLine } from './parts/panels.tsx';
import { ProblemList, ProblemText } from './parts/problems.tsx';
import type { WrittenSign } from './parts/records.tsx';
import { IconTile, Mark, Marks } from './parts/tiles.tsx';
import type { Tone } from './parts/tiles.tsx';
import type { ModelState } from './shell.tsx';

/** The sign of what a change does to a record, or to a part of one, as the rows of the records it writes show it. */
export const SIGN: Record<Verb, WrittenSign> = { add: '+', update: '~', remove: '−' };

/**
 * The model as a page asks it: the answer and its catalogue; or, while it is read or when it cannot
 * be, the line to show. With them the places of the shell a page fills, the crumbs in the top row
 * and the side in the sidebar; whether the sidebar is folded away, in a narrow window; and, under a
 * change, the change by its id, where the answer is the model as it would be with it.
 */
export function useModel(): { answer?: ModelAnswer; catalogue?: Catalogue; crumbs: HTMLElement | null; side: HTMLElement | null; folded: boolean; change?: string; line?: ReactNode } {
  const { answer, catalogue, failed, slots, folded = false, change } = useOutletContext<ModelState>();
  const places = { crumbs: slots?.crumbs ?? null, side: slots?.side ?? null, folded, ...(change !== undefined ? { change } : {}) };
  if (failed !== undefined) return { ...places, line: <PageLine failed>{failed}</PageLine> };
  if (answer === undefined || catalogue === undefined) return { ...places, line: <PageLine>Reading…</PageLine> };
  return { answer, catalogue, ...places };
}

/** The name of a record as it reads: a connection with none is known by its ends, with the catalogue; without it, it says so quietly. */
export function NameOf({ record, catalogue }: { record: ModelRecord; catalogue?: Catalogue }) {
  const name = record.fields.name;
  if (typeof name === 'string') return <NameText name={name} />;
  if (record.kind !== 'connections') return <NameText name={record.id} />;
  return <NameText name={catalogue?.nameOf(record.id)} />;
}

/** A visit from a change should still identify the version after arrival. */
export function ModelMarks({ children }: { children: ReactNode }) {
  const { state } = useLocation();
  return <Marks>{children}{state?.currentModel && <Mark>Current model</Mark>}</Marks>;
}

/** A link to a record's page, under its name; an id that names no record is plain text. */
export function RecordLink({ catalogue, id, icon }: { catalogue: Catalogue; id: unknown; icon?: boolean }) {
  const { change } = useParams();
  if (typeof id !== 'string') return null;
  const record = catalogue.record(id);
  const to = catalogue.address(id);
  if (record === undefined || to === undefined) return <NameLink>{id}</NameLink>;
  const current = change && !to.startsWith('/changes/');
  return (
    <NameLink to={to} state={current ? { currentModel: true } : undefined}>
      {icon && <KindTile kind={record.kind} size="sm" />}
      <NameOf record={record} catalogue={catalogue} />{current && ' · Current model'}
    </NameLink>
  );
}

/** Links to records, joined by commas; an em dash for none. */
export function RecordLinks({ catalogue, ids }: { catalogue: Catalogue; ids: readonly unknown[] }) {
  return <Joined items={ids.map((id, index) => ({ key: `${String(id)} ${index}`, node: <RecordLink catalogue={catalogue} id={id} /> }))} />;
}

/** One problem of the model as a few lines of text: the word of its kind, what is wrong, how to mend it, and its file, line and rule. */
export function ModelProblem({ problem }: { problem: Problem }) {
  return <ProblemText severity={problem.severity} rule={problem.rule} message={problem.message} fix={problem.fix} file={problem.file} line={problem.line} />;
}

/** The problems told at a record's file, the most severe first, under a head; nothing where there are none. */
export function Problems({ answer, file, title = 'Problems' }: { answer: ModelAnswer; file: string; title?: string }) {
  const problems = problemsOf(answer.problems, file);
  if (problems.length === 0) return null;
  return (
    <ProblemList title={title}>
      {problems.map((problem, index) => (
        <ModelProblem key={index} problem={problem} />
      ))}
    </ProblemList>
  );
}

/** Each state of a rule: the words of its mark, the tone of its tile, and whether its mark is said quietly rather than in the tone: that of a rule that holds, as it should. */
export const RULE_STATE: Record<Ruling['state'], { words: string; tone: Tone; quiet?: true }> = {
  broken: { words: 'Broken', tone: 'danger' },
  'not-judged': { words: 'Not judged', tone: 'warning' },
  nothing: { words: 'Looks at nothing', tone: 'warning' },
  holds: { words: 'Holds', tone: 'success', quiet: true },
};

/** The tile of a rule, in the tone of its state. */
export const RuleTile = ({ state, size }: { state: Ruling['state']; size?: 'sm' }) => <IconTile icon={ListChecks} tone={RULE_STATE[state].tone} size={size} />;

/** The mark of a rule's state: its words, in its tone; those of a rule that holds in the quiet ink, at the weight of the words around them. */
export function StateMark({ state }: { state: Ruling['state'] }) {
  const { words, tone, quiet } = RULE_STATE[state];
  return quiet === true ? <Quiet>{words}</Quiet> : <Mark tone={tone}>{words}</Mark>;
}
