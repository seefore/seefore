// The scenario toolbar groups Undo and Restart, with Facts in its own pill.
import { List, RotateCcw, Undo2 } from 'lucide-react';
import { Button, Pill } from './buttons.tsx';

/** Undo and Restart, words in a pill: Undo takes the last change of the path back, Restart goes to step 0. Each is off where it has nothing to do. */
export function UndoRestart({ canUndo, canRestart, onUndo, onRestart }: { canUndo: boolean; canRestart: boolean; onUndo: () => void; onRestart: () => void }) {
  return (
    <Pill>
      <Button className="journey-control" aria-label="Undo the last choice" disabled={!canUndo} onClick={onUndo}>
        <Undo2 aria-hidden="true" />
        <span>Undo</span>
      </Button>
      <Button className="journey-control" aria-label="Restart at step 0" disabled={!canRestart} onClick={onRestart}>
        <RotateCcw aria-hidden="true" />
        <span>Restart</span>
      </Button>
    </Pill>
  );
}

/** Facts, a word in a pill: on while its list is in the panel. */
export function FactsButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <Pill>
      <Button className="journey-control" on={on} onClick={onClick}>
        <List aria-hidden="true" />
        <span>Facts</span>
      </Button>
    </Pill>
  );
}
