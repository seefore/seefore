import type { StageRow } from '../model/overview.ts';
import type { Button } from '../model/reading.ts';
import { BarQuiet, BarText, Results } from './parts/bar.tsx';

/** The results are distinct outcomes of this stage, just as in Full for a step. */
export function StageResults({ stage, choices, onTake }: {
  stage: StageRow;
  choices: Button[];
  onTake: (choice: Button) => void;
}) {
  const visible = choices.slice(0, 6);
  const more = choices.slice(visible.length);
  return (
    <>
      {stage.waiting && stage.summary.length > 0 && <BarText>{stage.summary.join(' · ')}</BarText>}
      {stage.waiting && <BarQuiet>Waiting for a choice</BarQuiet>}
      <Results choices={visible} onTake={onTake} />
      {more.length > 0 && (
        <details className="stage-more">
          <summary>More outcomes ({more.length})</summary>
          <Results choices={more} onTake={onTake} />
        </details>
      )}
    </>
  );
}
