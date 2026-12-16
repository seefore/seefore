import type { ModelRead, ModelRecord, RuleTest } from '../model/answer.ts';
import type { Catalogue } from '../model/catalogue.ts';
import { idFits } from '../model/folders.ts';
import { courseIn, follow } from '../model/follow.ts';
import { afterWords, endingWords, endLists, enteredOf, journeyAddress, journeyPlace, outcomeWords, type EndRow } from '../model/reading.ts';

export type RuleReplay = {
  scenario: string;
  subject: string;
  to: string;
  location: string;
  description: string;
  context: string;
  rows: EndRow[];
  step?: number;
};

const moments = {
  entry: 'On entry', change: 'Before the change', before: 'Before the operation', ok: 'After the operation', end: 'At the ending',
};

function evidence(catalogue: Catalogue, checks: RuleTest[] | undefined, rule: string) {
  const check = checks?.find(item => item.id === rule && item.verdict === 'broken');
  if (!check) return;
  // State and place rules can see values from before a change. The final
  // facts of the step do not necessarily describe the failed check.
  const rows = endLists(catalogue, { require: check.asks, unchanged: [] }).require;
  return { rows, moment: moments[check.moment] };
}

/** One replay for each affected flow or ending in each scenario. The rule
 * page displays them all. A finding only needs the first for its subject. */
export function* ruleReplays(model: ModelRead, catalogue: Catalogue, rule: ModelRecord, subjects: readonly string[]): Generator<RuleReplay> {
  const ending = rule.fields.kind === 'end';
  if (!ending && rule.fields.kind !== 'state' && rule.fields.kind !== 'place') return;
  for (const [scenario, walk] of Object.entries(model.walks ?? {})) {
    if (!walk.broken.includes(rule.id) || !idFits('scenarios', scenario) || catalogue.record(scenario)?.kind !== 'scenarios') continue;
    const pending = new Set(ending ? subjects.filter(subject => subject.startsWith(scenario + ' at ')) : subjects);
    if (!pending.size) continue;
    const course = courseIn(model, scenario);
    for (const journey of walk.journeys) {
      if (!pending.size) break;
      const subject = scenario + ' at ' + journey.ending;
      if (ending) {
        if (!pending.has(subject) || !journey.broken.includes(rule.id)) continue;
      } else if (!journey.moves.some(move => move.broken.includes(rule.id) && pending.has(course.steps[move.step]?.flow))) continue;

      const path = follow(course, journey.case, journeyPlace(journey).taken);
      if (path.cannot || path.end?.ending !== journey.ending) continue;
      if (ending) {
        const match = evidence(catalogue, path.end.checks, rule.id);
        if (!match) continue;
        pending.delete(subject);
        yield {
          scenario, subject, to: journeyAddress(scenario, journey),
          location: journey.ending, description: endingWords(course, journey.ending),
          context: afterWords(course, catalogue, path), rows: match.rows,
        };
        continue;
      }

      // Move numbers include skips and nested calls. The URL counts only
      // entered steps. Check that the selected occurrence still breaks this rule.
      const entered = enteredOf(path);
      for (const [i, move] of journey.moves.entries()) {
        const flow = course.steps[move.step]?.flow;
        if (!flow || !pending.has(flow) || move.outcome === undefined || !move.broken.includes(rule.id)) continue;
        const { at } = journeyPlace(journey, i + 1);
        const step = at === undefined ? undefined : entered[at - 1];
        if (!step || step.step !== move.step || step.taken?.outcome !== move.outcome) continue;
        const match = evidence(catalogue, [...(step.checks ?? []), ...(step.taken.checks ?? [])], rule.id);
        if (!match) continue;
        pending.delete(flow);
        yield {
          scenario, subject: flow, to: journeyAddress(scenario, journey, i + 1), step: move.step + 1,
          location: 'Step ' + (move.step + 1), description: catalogue.nameOf(flow),
          context: match.moment + ' · ' + outcomeWords(course, move.step, move.outcome), rows: match.rows,
        };
      }
    }
  }
}
