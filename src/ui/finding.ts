import type { ModelRead, ModelRecord, Problem } from '../model/answer.ts';
import { catalogueOf, type Catalogue } from '../model/catalogue.ts';
import { writtenBy } from '../model/change.ts';
import { asItWouldBe } from '../model/diff.ts';
import { idFits } from '../model/folders.ts';
import { isMap } from '../model/judge.ts';
import { fileSteps } from '../model/steps.ts';
import { ruleReplays } from './rule-replays.ts';

type Failure = {
  to: string;
  action: string;
  scenario: string;
  step?: number;
  where: string;
  rule: string;
};

/** Match both the subject and the rule. A rule can fail at several endings or in several flows. */
function failureFor(model: ModelRead, catalogue: Catalogue, problem: Problem): Failure | undefined {
  if (!problem.rule.startsWith('rules/') || !problem.record) return;
  const record = catalogue.record(problem.record);
  if (!record || record.file !== problem.file || !idFits(record.kind, record.id)) return;
  if (model.problems.some(p => p.rule === 'id-unique' && p.record === record.id)) return;
  if (record.kind === 'changes') {
    // A proposed failure has a different walk, even when the scenario already exists.
    const proposed = asItWouldBe(model, record.id);
    const match = proposed?.problems.find(p => p.rule === problem.rule &&
      problem.message === `With this change, \`${p.file.replace(/\.yaml$/, '')}\`: ${p.message}`);
    if (!proposed || !match) return;
    const found = failureFor(proposed, catalogueOf(proposed.records), match);
    if (found) return { ...found, to: `/changes/${record.id}${found.to}`, action: 'Replay proposed failure' };
    return;
  }
  const rule = problem.rule.slice('rules/'.length);
  const ruleRecord = catalogue.record(rule);
  if (ruleRecord?.kind !== 'rules' || !idFits('rules', rule) || problem.second?.record !== rule || problem.second.file !== ruleRecord.file) return;

  // Match the exact subject before using the same verified replay as the rule page.
  let subject = record.id;
  if (record.kind === 'scenarios' && ruleRecord.fields.kind === 'end') {
    const ending = model.walks?.[record.id]?.journeys.find(journey =>
      journey.broken.includes(rule) && problem.message.startsWith(`A journey of \`${record.id}\` that ends at \`${journey.ending}\` breaks `))?.ending;
    if (!ending) return;
    subject = `${record.id} at ${ending}`;
  } else if (record.kind !== 'flows' || !['place', 'state'].includes(String(ruleRecord.fields.kind))) return;

  const found = ruleReplays(model, catalogue, ruleRecord, [subject]).next().value;
  if (!found) return;
  return {
    to: found.to,
    action: found.step ? 'Open failing step' : 'Open failing ending',
    scenario: catalogue.nameOf(found.scenario),
    ...(found.step && { step: found.step }),
    where: found.description,
    rule: catalogue.nameOf(rule),
  };
}

type Summary = {
  title: string;
  what: string;
  next: string;
  replay?: Failure;
  action?: { to: string; label: string };
};

function endingOf(record: ModelRecord | undefined, id: string) {
  const ends = record?.fields.ends;
  const end = isMap(ends) && Object.hasOwn(ends, id) ? ends[id] : undefined;
  return isMap(end) && typeof end.name === 'string' ? end.name : id;
}

/** Reword only checks we recognise. Keep unknown, missing and ambiguous references literal. */
export function describeFinding(model: ModelRead, catalogue: Catalogue, problem: Problem, title: string): Summary {
  const { rule, message, fix } = problem;
  const source = problem.record && catalogue.record(problem.record);
  const record = source && source.file === problem.file ? source : undefined;
  const replay = failureFor(model, catalogue, problem);
  if (replay) {
    return {
      title: replay.step ? 'Rule broken at a step' : 'Rule broken at an ending',
      what: replay.step ? `“${replay.scenario}” breaks the rule at step ${replay.step}, “${replay.where}”.` : replay.where,
      next: replay.step ? 'Check the facts at this step against the rule.' : 'Review the last result and the facts it left in place.',
      replay, action: { to: replay.to, label: replay.action },
    };
  }
  const refs = [...message.matchAll(/`([^`]+)`/g)].map(match => match[1]);
  const unique = (id: string) => !model.problems.some(p => p.rule === 'id-unique' && p.record === id);
  if (rule === 'context-about' && record?.kind === 'context' && refs[1] && message.includes('names no record')) {
    return {
      title: 'Missing context reference',
      what: `The \`about\` field points to \`${refs[1]}\`, which is missing from this model.`,
      next: 'Check the spelling or point `about` to an existing record.',
    };
  }
  if (rule === 'repo-url' && problem.file.startsWith('repositories/')) {
    return {
      title: 'Invalid clone URL',
      what: 'Git cannot use the address in the `url` field to clone this repository.',
      next: 'Copy the clone URL from the repository into `url` and remove any spaces.',
    };
  }
  if (record?.kind === 'changes' && idFits('changes', record.id) && unique(record.id)) {
    const edits = writtenBy(record.fields);
    const edit = edits.find(e => refs.includes(e.path) && idFits(e.folder, e.id));
    if (rule === 'change-behind' && edit && refs.length >= 2 && refs[0] === record.id && unique(edit.id)) {
      const key = refs[1];
      const verb = edit.verb === 'remove' ? 'remove' : message.includes('would clear') ? 'clear' : 'replace';
      const field = key === 'steps' ? 'Steps' : key === 'ends' ? 'Endings' : key === edit.path ? 'Record' : key;
      const name = catalogue.nameOf(edit.id);
      return {
        title: `${field} changed after the proposal`,
        what: `The proposal would ${verb} a newer version of ${key === edit.path ? '' : `\`${key}\` in `}“${name}”.`,
        next: 'Compare the current and proposed values before refreshing the change mark.',
        action: { to: `/changes/${record.id}/records#${edit.id}`, label: 'Compare edits' },
      };
    }
    if (rule === 'change-ending' && message.startsWith('Removed ending ') && refs[0]) {
      const [id, ending] = refs[0].split('#');
      const scenario = catalogue.record(id);
      if (ending && scenario?.kind === 'scenarios' && idFits('scenarios', id) && unique(id) && edits.some(e => e.id === id)) {
        return {
          title: 'The proposal removes an ending',
          what: `“${catalogue.nameOf(id)}” would lose this ending. ${endingOf(scenario, ending)}`,
          next: 'Confirm the removal was intentional or restore the ending.',
          action: { to: `/changes/${record.id}/records#${id}`, label: 'Review edit' },
        };
      }
    }
  }
  if (record?.kind === 'scenarios' && unique(record.id)) {
    if (rule === 'step-never-entered' && refs[0]) {
      const matches = fileSteps(record.fields.steps).filter(({ step }) => (step.id ?? step.flow) === refs[0]);
      const id = matches.length === 1 ? matches[0].step.flow : undefined;
      const flow = typeof id === 'string' && idFits('flows', id) && unique(id) && catalogue.record(id)?.kind === 'flows' ? id : undefined;
      return {
        title: 'No journey runs this step',
        what: `Journeys either skip “${flow ? catalogue.nameOf(flow) : refs[0]}” or never reach it.`,
        next: 'Check `when` and the outcomes of earlier steps.',
        ...(flow && { action: { to: `/flows/${flow}`, label: 'Inspect flow' } }),
      };
    }
    if (rule === 'scenario-assumes') {
      return {
        title: 'Starting values are assumed',
        what: 'The scenario takes its starting facts from `init`. No flow has confirmed them yet.',
        next: 'Keep these assumptions if the scenario begins partway through a process.',
      };
    }
    if (rule === 'ending-asks-nothing' && refs[0]) {
      return {
        title: 'Ending without conditions',
        what: `This ending accepts any final state. ${endingOf(record, refs[0])}`,
        next: 'Use `require` for facts that must hold or `unchanged` for values that must match the start.',
      };
    }
  }
  return { title, what: message, next: fix };
}
