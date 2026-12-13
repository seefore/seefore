import type { StageButton } from '../model/examples.ts';
import type { StageRow } from '../model/overview.ts';
import type { Button } from '../model/reading.ts';
import { BarQuiet, BarText, Results } from './parts/bar.tsx';

/** Use the same result buttons as Full. Keep extra continuations within reach
 * without filling the bar with every combination of later decisions. */
export function StageResults({ stage, choices, onTake }: {
  stage: StageRow;
  choices: (Button | StageButton)[];
  onTake: (choice: Button) => void;
}) {
  const visible = choices.filter((choice) => !('other' in choice && choice.other)).slice(0, 6);
  const more = choices.filter((choice) => !visible.includes(choice));
  return (
    <>
      {stage.waiting && stage.summary.length > 0 && <BarText>{stage.summary.join(' · ')}</BarText>}
      {stage.waiting && <BarQuiet>Waiting for a choice</BarQuiet>}
      <Results choices={visible} onTake={onTake} />
      {more.length > 0 && (
        <details className="stage-more">
          <summary>Other continuations ({more.length})</summary>
          <Results choices={more} onTake={onTake} />
        </details>
      )}
    </>
  );
}
