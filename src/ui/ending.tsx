import { Fragment, type ReactNode } from 'react';
import { Check, ChevronRight, Minus, X } from 'lucide-react';
import type { PathEnd } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { endingGroups, type EndRow, type Words } from '../model/reading.ts';
import { RecordLink } from './common.tsx';
import { Line } from './parts/bar.tsx';
import { useEntryValue } from './parts/history.ts';

type Say = (words: Words) => ReactNode;

function Comparison({ row, said }: { row: EndRow; said: Say }) {
  const Icon = row.holds ? Check : row.spare ? Minus : X;
  const verdict = row.holds ? 'Met' : row.spare ? 'Unused alternative' : 'Unmet';
  return (
    <div className="outcome-row" data-unmet={!row.holds && !row.spare}>
      <span>{said([row.name])}</span>
      <strong className="outcome-actual">{row.actual}</strong>
      <span className="outcome-allowed"><span>Expected </span>{row.value}</span>
      <span className="outcome-check" role="img" aria-label={verdict}><Icon aria-hidden="true" size={15} /></span>
    </div>
  );
}

function Evidence({ group, rows, said }: { group: string | number; rows: EndRow[]; said: Say }) {
  const [expanded, setExpanded] = useEntryValue<boolean>('comparison-' + group, false);
  if (!rows.length) return null;
  // Several alternatives can refer to the same fact. Show its actual value once.
  const actual = new Map(rows.map(row => [row.fact, row]));
  const ways = new Set(rows.map(row => row.way));
  return (
    <>
      <div className="outcome-values" role="group" aria-label="Actual values">
        {[...actual.values()].map(row => (
          <div key={row.fact}><span>{said([row.name])}</span><strong>{row.actual}</strong></div>
        ))}
      </div>
      {/* Keep Space on the disclosure instead of activating diagram panning.
          On a short screen the summary can be the last visible line. */}
      <details className="outcome-details nokey" open={expanded} onToggle={({ currentTarget }) => {
        if (expanded !== currentTarget.open) setExpanded(currentTarget.open);
        if (currentTarget.open) currentTarget.querySelector('.outcome-row')?.scrollIntoView({ block: 'nearest' });
      }}>
        <summary><ChevronRight size={14} aria-hidden="true" />Compare with expectations</summary>
        {ways.size > 1 && <p className="outcome-any">{ways.size === rows.length ? 'Any one of these conditions is enough' : 'Any one of these groups is enough'}</p>}
        <div className="outcome-columns"><span>Fact</span><span>Actual</span><span>Expected</span></div>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 && rows[i - 1].way !== row.way && <div className="outcome-or">or</div>}
            <Comparison row={row} said={said} />
          </Fragment>
        ))}
      </details>
    </>
  );
}

/** Only show the rules and comparisons made at the current ending. */
export function EndingEvidence({ catalogue, end, said }: { catalogue: Catalogue; end: PathEnd; said: Say }) {
  return endingGroups(catalogue, end).map(({ rule, rows }, index) => (
    <section className="outcome-group" key={rule ?? index}>
      {rule && <Line label="Rule"><RecordLink catalogue={catalogue} id={rule} /></Line>}
      <Evidence group={rule ?? index} rows={rows} said={said} />
    </section>
  ));
}
