import type { DebtSite, Journey, ModelRead, Path } from './answer.ts';
import type { Course } from './course.ts';
import { asItWouldBe } from './diff.ts';
import { eventsOf } from './evidence.ts';
import type { Event } from './evidence.ts';
import { courseIn, follow, walkedRule } from './follow.ts';
import { assignments } from './course.ts';
import { factOf, goesOn, pairs, strings } from './judge.ts';
import { idFits } from './folders.ts';
import { selectChange } from './list.ts';
import { quote } from './problem.ts';
import { journeyPlace, replaySuffix, searchOf } from './reading.ts';
import { checkedTrace, fileHasError } from './review-evidence.ts';
import { walkCourse } from './walk.ts';

export type Selectors = { ending?: string; rule?: string; via?: string; case?: number; took?: string[] };
type Side = { scenario: string; model: 'before' | 'after'; change?: string };
type Miss = Side & { selectors: Selectors } & (
  | { status: 'no-match'; reason: 'no-matching-path' | 'replay-mismatch'; covered?: DebtSite; evaluation?: 'incomplete' | 'unseen' | 'checked' }
  | { status: 'unavailable'; reason: 'run-too-large' | 'walk-unavailable' }
  | { status: 'unavailable'; reason: 'blocked'; blockers: string[] }
  | { status: 'unavailable'; reason: 'rule-unavailable'; rule: string; blockers?: string[] }
);

/** Resolve aliases once, on the whole course. The same flow or callee can occur
 * more than once, including once under its own name. */
function targets(course: Course, via: string) {
  const found = new Set<number>();
  let alias = false;
  let target = false;
  course.steps.forEach((step, index) => {
    if (step.flow === via || step.enters === via) target = true;
    else if (step.id === via || step.own === via) alias = true;
    else return;
    found.add(index);
  });
  if (alias && target) return { error: `${quote(via)} names both a step and a different flow or scenario in ${quote(course.id)}.` };
  if (alias && found.size > 1) return { error: `Ambiguous step ${quote(via)}. Use ${[...found].map(i => quote(course.steps[i].id)).join(' or ')}.` };
  if (!found.size) return { error: `No step, flow or called scenario ${quote(via)} in ${quote(course.id)}.` };
  return found;
}

function matches(journey: Journey, via: Set<number> | undefined, { ending, rule }: Selectors): boolean {
  return (!ending || journey.ending === ending)
    && (!via || journey.moves.some((move) => (move.entered || move.outcome !== undefined) && via.has(move.step)))
    && (!rule || journey.broken.includes(rule) || journey.moves.some((move) => move.broken.includes(rule)));
}

/** Events count positions the same way as the viewer. The stops keep facts,
 * locations and delivery details, including choices that were not taken. */
function rowsOf(course: Course, path: Path, events: Event[], model: ModelRead) {
  // A static prohibition has one verdict for the whole model. Link it to
  // declarations it examines, independently of this path's observed checks.
  const bans = model.records.filter(r => r.kind === 'rules' && r.fields.never === true && r.fields.after === undefined);
  const staticRules = (step: Course['steps'][number]) => bans.flatMap(({ id, fields }) => {
    const ruling = model.rulings?.[id];
    if (!ruling) return [];
    const tags = strings(fields.to);
    const relevant = fields.kind === 'state'
      ? step.outcomes.some(([, outcome]) => pairs(outcome.set).some(([fact, values]) =>
          fact === factOf(fields.change) && (!tags.length || tags.includes(values[0]))))
      : fields.kind === 'place' && step.acts.some(a =>
          (!fields.data || a.data.some(d => strings(fields.data).includes(d))) && (!fields.by || strings(fields.by).includes(a.verb)));
    return relevant ? [{ id, state: ruling.state }] : [];
  });
  const entries = events.filter((event) => event.kind !== 'result' && event.kind !== 'end');
  const results = events.filter((event) => event.kind === 'result');
  // A sibling can use a copy delivered to its host. Keep this explanation on the
  // selected path, separate from the graph of declared connections.
  const received = new Map<string, string>();
  const first = course.steps[0];
  const actor = first?.fields.at;
  if (typeof actor === 'string' && actor.startsWith('component-')) {
    for (const data of path.start?.trigger?.data ?? []) received.set(`${first.part}:${data}`, actor);
  }
  const deleted = new Map<string, string>();
  return path.stops.map((stop, index) => {
    const step = course.steps[stop.step];
    const entry = entries[index];
    const row = {
      id: step.id, step: stop.step, at: entry.at, ...(step.enters ? { scenario: step.enters } : { flow: step.flow }),
      guards: 'skipped' in stop ? stop.skipped : stop.when ?? [],
      facts: stop.facts, where: stop.where, absent: stop.absent,
    };
    if ('skipped' in stop) return { kind: 'skip' as const, ...row };
    if ('into' in stop) return { kind: 'call' as const, ...row };
    if (entry.kind !== 'entry') throw new Error('Missing flow entry on the replay.');
    const declared = staticRules(step);
    const { taken } = stop;
    const request = taken?.request && {
      ...taken.request,
      delivery: taken.request.sent ? 'sent' : entry.actor.startsWith('person-') && taken.outcome === 'never' ? 'nothing sent' : 'delivery unconfirmed',
    };
    const result = results[entry.at - 1];
    // An empty response and a deferred response are different even when
    // neither delivers a body at this position.
    const handoffs = step.acts.flatMap(a => a.data.flatMap(data => {
      const from = received.get(`${entry.host}:${data}`);
      return from && from !== entry.actor && stop.where[data]?.includes(entry.host) ? [{ data, from }] : [];
    }));
    const operations = taken && result.operations.map(op => {
      const connection = course.records.get(op.connection);
      const owner = op.verb === 'reply' ? connection?.to : connection?.from;
      if (op.applied && op.verb === 'send' && op.target.startsWith('component-'))
        for (const data of op.data) for (const host of taken.where[data] ?? []) {
          if (host === taken.request?.responder) received.set(`${host}:${data}`, op.target);
        }
      return typeof owner === 'string' && owner.startsWith('component-') && owner !== entry.actor && !(op.verb === 'reply' && taken.request)
        ? { ...op, owner } : { ...op, owner: undefined };
    });
    const afterDelete: { data: string; target: string; step: string }[] = [];
    // Reads inspect the prior shelf. In a committed transaction deletion comes
    // before replacement, independent of how the YAML keys were ordered.
    if (taken) for (const verb of ['read', 'delete', 'create', 'update']) {
      for (const op of result.operations) if (op.verb === verb) for (const data of op.data) {
        const key = `${op.target}:${data}`;
        const earlier = deleted.get(key);
        if (verb === 'read') {
          if (earlier) afterDelete.push({ target: op.target, data, step: earlier });
        } else if (op.applied) {
          if (verb === 'delete') deleted.set(key, step.id);
          else deleted.delete(key);
        }
      }
    }
    const choice = taken && step.outcomes.find(([id]) => id === taken.outcome)?.[1];
    const reply = choice?.reply as 'later' | string[] | undefined;
    const applied = assignments(choice?.set, stop.absent, taken?.request);
    const skipped = assignments(choice?.set).filter(([fact]) => !applied.some(([kept]) => kept === fact)).map(([fact]) => fact);
    return {
      kind: 'flow' as const, ...row, actor: entry.actor, host: entry.host, attempt: entry.attempt,
      ...(declared.length && { staticRules: declared }), ...(handoffs.length && { handoffs }), choices: stop.choices, checks: stop.checks ?? [], callFault: stop.callFault, receiver: stop.receiver,
      taken: taken && {
        outcome: taken.outcome, facts: taken.facts, where: taken.where, sets: result.sets, operations: operations!,
        ...(!goesOn(taken.outcome) && { retained: Object.fromEntries(Object.entries(stop.facts).filter(([fact, tag]) => tag !== 'unset' && taken.facts[fact] === tag)) }),
        ...(afterDelete.length && { afterDelete }), ...(skipped.length && { skippedAssignments: skipped }), delivery: taken.delivery, reply, request, checks: taken.checks ?? [], left: taken.left,
      },
    };
  });
}

type Trace = {
  status: 'ended' | 'waiting' | 'stuck';
  change?: string;
  show: { kind: 'trace'; model: Side['model']; scenario: string; case: number; took: string[]; at: number; ending?: string };
  samples?: Trace['show'][];
  url: string;
  last: number;
  start: NonNullable<Path['start']>;
  steps: ReturnType<typeof rowsOf>;
  end?: Path['end'];
  broken: string[];
};
export type TraceResult = Trace | Miss;

/** Select exactly one path and verify it on the requested side. No walk graph
 * or additional example is stored on the model. */
export function trace(base: ModelRead, scenario: string, selectors: Selectors, change?: string): TraceResult | { error: string } {
  if (!base.walks) {
    const marker = base.problems.find((p) => p.file === 'seefore.yaml' && p.severity === 'error');
    return { error: marker ? `${marker.file}:${marker.line}:${marker.column}: ${marker.message} ${marker.fix}` : 'Cannot read seefore.yaml.' };
  }
  let model = base;
  if (change) {
    const selected = selectChange(base, change);
    if ('error' in selected) return selected;
    model = asItWouldBe(base, change)!;
  }
  const side: Side = change ? { scenario, model: 'after', change } : { scenario, model: 'before' };
  const root = model.records.find((r) => r.kind === 'scenarios' && r.id === scenario);
  const blockers = model.notWalked?.[scenario];
  if (!idFits('scenarios', scenario) || (!root && !blockers && !fileHasError(model.problems, scenario)))
    return { error: `There is no scenario ${quote(scenario)} here. Give a bare scenario ID.` };
  if (root?.fields.hidden) {
    const caller = Object.entries(model.walks ?? {}).find(([, walk]) => walk.steps?.some((step) => step.scenario === scenario));
    return { error: `${quote(scenario)} is hidden. Start at ${caller ? quote(caller[0]) : 'its visible caller'}.` };
  }
  const { rule, ending } = selectors;
  if (rule) {
    const requested = model.records.find((r) => r.kind === 'rules' && r.id === rule);
    if (!idFits('rules', rule) || (!requested && !model.rulings?.[rule] && !fileHasError(model.problems, rule)))
      return { error: `There is no rule ${quote(rule)} here.` };
    const kind = requested?.fields.kind;
    if (kind === 'shape' || kind === 'way')
      return { error: `${quote(rule)} is a ${kind} rule. Only place, state and end rules have journey evidence.` };
  }

  const unavailable = { ...side, selectors, status: 'unavailable' as const };
  if (model.walkSizes?.[scenario]?.truncated) return { ...unavailable, reason: 'run-too-large' };
  if (blockers) return { ...unavailable, reason: 'blocked', blockers };
  const walk = model.walks?.[scenario];
  if (!walk) return { ...unavailable, reason: 'walk-unavailable' };
  if (rule) {
    const ruling = model.rulings?.[rule];
    if (!ruling || !walkedRule(ruling)) {
      const records = ruling?.waits?.records;
      return { ...unavailable, reason: 'rule-unavailable', rule, ...(records?.length && { blockers: records }) };
    }
  }

  const course = courseIn(model, scenario);
  if (ending && ending !== 'review' && !Object.hasOwn(course.ends, ending))
    return { error: `There is no ending ${quote(ending)} in ${quote(scenario)}.` };
  const via = selectors.via ? targets(course, selectors.via) : undefined;
  if (via && 'error' in via) return via;
  const miss: Miss = { status: 'no-match', ...side, selectors, reason: selectors.took ? 'replay-mismatch' : 'no-matching-path' };
  const saved = !selectors.took && walk.journeys.find((journey) => matches(journey, via, selectors));
  const route = selectors.took ? { start: selectors.case! - 1, taken: selectors.took }
    : saved ? journeyPlace(saved)
    : walkCourse(course, { via, ending, rule });
  if (!route) {
    if (rule && !ending && !via && !selectors.took) {
      const ruling = model.rulings![rule];
      const covered = ruling.debtSites?.find(site => site.example?.scenario === scenario);
      const evaluation = ruling.state === 'not-judged' || walk.cut ? 'incomplete' : walk.observations?.[rule]?.looked ? 'checked' : 'unseen';
      return { ...miss, evaluation, ...(covered && { covered }) };
    }
    return miss;
  }

  const start = route.start!;
  const path = follow(course, start, route.taken);
  const events = eventsOf(course, path);
  const through = via && events.find((e) => (e.kind === 'entry' || e.kind === 'call') && via.has(e.step));
  const broken = new Map<string, number>();
  for (const event of events)
    for (const test of event.tests)
      if (test.kind === 'rule' && test.test.verdict === 'broken' && !broken.has(test.test.id)) broken.set(test.test.id, event.at);
  const at = (rule ? broken.get(rule) : undefined) ?? through?.at ?? events.at(-1)?.at ?? 0;
  const show: Trace['show'] = {
    kind: 'trace', model: side.model, scenario, case: start + 1, took: route.taken, at,
    ...(path.end && { ending: path.end.ending }),
  };
  const checked = checkedTrace(course, show, path);
  if ('problem' in checked) return { error: checked.problem };
  if ((ending && ending !== show.ending) || (rule && !broken.has(rule)) || (via && !through))
    return selectors.took ? miss : { error: `The selected journey of ${quote(scenario)} did not replay as walked.` };

  const url = `${change ? '/changes/' + change : ''}/scenarios/${scenario}${replaySuffix(searchOf(checked.place))}`;
  const waiting = checked.entered.at(-1)?.choices.some((choice) => choice.offered);
  return {
    status: path.end ? 'ended' : waiting ? 'waiting' : 'stuck', ...(change && { change }),
    ...(ending && !selectors.took && { samples: walk.journeys.filter(j => matches(j, via, selectors)).map(j => {
      const { taken } = journeyPlace(j);
      return { kind: 'trace' as const, model: side.model, scenario, case: j.case + 1, took: taken, at: taken.length + 1, ending };
    }) }),
    show, url, last: checked.last, start: path.start!, steps: rowsOf(course, path, events, model),
    end: path.end, broken: [...broken.keys()],
  };
}
