// Controls of the top row of the page of a scenario: Jump to with its menu of the journeys the
// check found, Undo and Restart in a pill, and Facts, on while its list is open.
import { List, RotateCcw, Undo2 } from 'lucide-react';
import { Button, Pill } from './buttons.tsx';
import { Menu } from './menus.tsx';
import { BreakDot } from './steps.tsx';

/** A journey in the menu: its place among the journeys, its ending, how it gets there, and whether it breaks a rule. */
export type JourneyEntry = { index: number; ending: string; how: string; breaks: boolean };

/**
 * Jump to: a menu of the journeys the check found, the one where all goes well first, each by its
 * ending and, quiet under it, how it gets there; the one the reader is on has a tick, one that
 * breaks a rule a red dot. Its button cannot be used where there is no journey to offer.
 */
export function JumpMenu({ entries, on, onChoose }: { entries: readonly JourneyEntry[]; on: number; onChoose: (index: number) => void }) {
  return (
    <Menu
      label="Journeys"
      words="Jump to"
      wide
      disabled={entries.length === 0}
      entries={entries.map((entry) => ({
        key: String(entry.index),
        words: entry.ending,
        more: entry.how,
        ...(entry.breaks ? { mark: <BreakDot /> } : {}),
        chosen: entry.index === on,
        onPick: () => onChoose(entry.index),
      }))}
    />
  );
}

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
