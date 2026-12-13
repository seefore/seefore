// Where the example model of the repository is: a ride app, a whole model that a person can check
// and open. `npm run dev` shows it when no folder is given, and test/example.test.ts holds what
// the check says of it. And the example with one fault put in, which the readme shows.
import { fileURLToPath } from 'node:url';
import type { SourceFile } from '../src/model/read.ts';

/** The folder of the example model. */
export const EXAMPLE = fileURLToPath(new URL('../examples/city-rides', import.meta.url));

/** The one file the fault changes, and the line it changes in it. */
const FAULT = {
  path: 'scenarios/scenario-cancel-a-ride.yaml',
  step: ['  - flow: flow-release-hold\n    on:\n      expired: next\n      no-answer: retry\n      exhausted: next\n', '  - flow: flow-release-hold\n    on:\n      expired: next\n      no-answer: retry\n      exhausted: hold-left\n'],
  ending: ['  too-late:\n', '  hold-left:\n    name: The ride is cancelled. Billing still shows the fare as held.\n  too-late:\n'],
} as const;

/**
 * The files of the example with one line changed, for the readme: in "Cancel a ride", once the
 * tries to release the hold have had no answer, the cancel ends, where the example leaves the
 * release to a later try. Billing still shows the fare as held, and a rule of the team
 * breaks. The readme quotes what the check says of it, and its clip follows that journey. It
 * throws where the example no longer has the line.
 */
export function withFault(files: readonly SourceFile[]): SourceFile[] {
  return files.map((file) => {
    if (file.path !== FAULT.path) return file;
    if (!file.text.includes(FAULT.step[0]) || !file.text.includes(FAULT.ending[0])) throw new Error(`${FAULT.path} no longer has the line the readme's fault changes.`);
    return { path: file.path, text: file.text.replace(FAULT.step[0], FAULT.step[1]).replace(FAULT.ending[0], FAULT.ending[1]) };
  });
}
