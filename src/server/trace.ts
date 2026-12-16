import type { Asked, RuleTest } from '../model/answer.ts';
import { yamlOf } from '../model/diff.ts';
import { partialDelivery, ruleMoment } from '../model/evidence.ts';
import type { TraceResult } from '../model/trace.ts';

const list = (ids: string[]) => `[${ids.join(', ')}]`;

/** When any alternative holds, show the facts that satisfied it. Otherwise
 * keep the failed alternatives separate so they don't read as one demand. */
function asks(tests: Asked[]): string {
  const ways = [...Map.groupBy(tests, (test) => test.way).values()];
  const met = ways.find((way) => way.every((test) => test.holds));
  return (met ? [met] : ways).map((way) =>
    way.map((t) => `${t.fact}=${t.is}${t.holds ? '' : ' (needs ' + t.wants.join(' or ') + ')'}`).join(', ')
  ).join(' or ');
}

function explain(result: Exclude<TraceResult, { show: unknown }>): string {
  switch (result.reason) {
    case 'no-matching-path': {
      const e = result.covered?.example;
      if (e) return `Covered by debt ${result.covered!.id}. Replay: seefore trace ${e.scenario}${e.change ? ' --change=' + e.change : ''} --case=${e.case} --took=${e.took.join('.')}`;
      if (result.evaluation === 'incomplete') return 'Rule evaluation incomplete. Check the blockers.';
      if (result.evaluation === 'unseen') return 'No matching observation in this walk.';
      if (result.evaluation === 'checked') return 'Rule checked in this walk. No uncovered break.';
      return 'No matching path in this walk.';
    }
    case 'replay-mismatch': return 'The selectors do not match this replay.';
    case 'run-too-large': return 'Walk unavailable. The scenario exceeded the walk limit (run-too-large).';
    case 'walk-unavailable': return 'Walk unavailable. Run seefore check to see why.';
    case 'blocked': return `Walk blocked by ${result.blockers.join(', ')}.`;
    case 'rule-unavailable': return `Rule ${result.rule} unavailable. Check ${result.blockers?.join(', ') ?? result.rule}.`;
  }
}

/** Show initial facts once and changes at the result that made them. The full
 * facts and locations for each position stay available in the JSON report. */
export function traceLines(result: TraceResult): string[] {
  const side = result.change ? `after ${result.change}` : 'base model';
  if (!('show' in result)) return [`${result.scenario} · ${side} · ${explain(result)}`];
  const { show, start, end } = result;
  const lines = [`${show.scenario} · ${side} · case ${show.case}`];
  if (result.samples) lines.push(`Sample journey. ${result.samples.length} saved for this selection. Use --case and --took for an exact replay.`);
  const checks = (tests: RuleTest[] = []) => {
    for (const test of tests)
      lines.push(`    ${test.id} ${test.verdict} ${ruleMoment[test.moment].toLowerCase()}${test.asks.length ? ' · ' + asks(test.asks) : ''}`);
  };
  const ending = (stop: { require: Asked[]; unchanged: { data: string; holds: boolean }[] }) => {
    if (stop.require.length) lines.push(`    require ${asks(stop.require)}`);
    for (const { data, holds } of stop.unchanged) lines.push(`    ${data} ${holds ? 'unchanged' : 'changed'}`);
  };
  if (start.trigger) {
    const { name, by, over, data } = start.trigger;
    lines.push(`Trigger  ${name}${by ? ' by ' + by : ''}${over ? ' over ' + over : ''} ${list(data)}`);
  }
  const assumed = Object.entries(start.assumed).map(([fact, value]) => `${fact}=${value}`);
  // The full state includes facts from rules for other scenarios.
  const mentioned = new Set<string>();
  const include = (items: { fact: string }[] = []) => items.forEach(item => mentioned.add(item.fact));
  const judged = (checks: RuleTest[] = []) => checks.forEach(test => { include(test.asks); include(test.after); });
  for (const row of result.steps) {
    include(row.guards);
    if (row.kind !== 'flow') continue;
    row.choices.forEach(choice => include(choice.asks));
    judged(row.checks);
    judged(row.taken?.checks);
    include(row.taken?.sets);
    row.taken?.left?.forEach(left => include(left.require));
  }
  include(end?.require);
  judged(end?.checks);
  const unset = Object.keys(start.facts).filter(fact => mentioned.has(fact) && !Object.hasOwn(start.assumed, fact));
  lines.push(`Start  ${assumed.join('  ') || 'no assumed facts'}`);
  if (assumed.length) lines.push('    Assumed by init.');
  if (unset.length) lines.push(`    unset ${list(unset)}`);
  let places = start.where;
  const locations = (where: typeof places, initial = false) => {
    for (const data of new Set([...Object.keys(places), ...Object.keys(where)])) {
      const now = where[data] ?? [];
      if (initial || now.join() !== (places[data] ?? []).join()) lines.push(`    ${data} at ${now.length ? list(now) : 'no location'}`);
    }
    places = where;
  };
  locations(places, true);
  for (const row of result.steps) {
    const target = 'flow' in row ? row.flow : row.scenario;
    const id = row.id === target ? row.id : `${row.id} (${target})`;
    const label = row.kind === 'flow' && row.taken ? `${row.at}  ${id}` : `    ${id}`;
    if (row.kind !== 'flow') {
      lines.push(`${label}  ${row.kind}${row.guards.length ? ' · ' + asks(row.guards) : ''}`);
      if (row.absent.length) lines.push(`    absent ${list(row.absent)}`);
      continue;
    }
    const { taken } = row;
    const choices = row.choices.filter((choice) => choice.offered).map((choice) => choice.id);
    const action = taken?.outcome ?? (choices.length ? 'waiting · choose ' + choices.join(' or ') : 'stuck · no outcome offered');
    const host = row.actor === row.host ? row.host : `${row.actor} in ${row.host}`;
    lines.push(`${label}  ${action}  at ${host}${row.attempt > 1 ? ' · attempt ' + row.attempt : ''}`);
    for (const handoff of row.handoffs ?? []) lines.push(`    ${handoff.data} reached ${handoff.from} and is shared in ${row.host}`);
    locations(row.where);
    if (!taken) for (const choice of row.choices)
      if (!choice.offered) lines.push(`    ${choice.id} unavailable · ${asks(choice.asks)}`);
    if (row.guards.length) lines.push(`    when ${asks(row.guards)}`);
    if (row.absent.length) lines.push(`    absent ${list(row.absent)}`);
    if (row.callFault) lines.push(`    ${row.callFault}`);
    for (const rule of row.staticRules ?? []) lines.push(`    ${rule.id} · static check · ${rule.state} across the model`);
    checks(row.checks);
    if (!taken) continue;
    const noAction = taken.request?.delivery === 'nothing sent';
    const transaction = taken.operations.length > 1 && taken.operations.every(op => op.verb !== 'send' && op.verb !== 'reply');
    if (transaction) lines.push('    One transaction, no order implied');
    for (const op of taken.operations) {
      if (op.owner) lines.push(`    ${op.connection} declared at ${op.owner} · shared in ${row.host}`);
      const delivery = op.verb === 'send' || op.verb === 'reply';
      const partial = partialDelivery(op, row, taken);
      const suffix = partial ? ` · partially delivered · received ${list(partial.received)} · missing ${list(partial.missing)}`
        : op.applied ? '' : op.verb === 'send' ? ` · ${taken.request?.delivery ?? 'delivery unconfirmed'}`
        : delivery || op.verb === 'read' ? ' not delivered' : ' did not commit';
      lines.push(`${transaction ? '      ' : '    '}${op.verb} ${list(op.data)} over ${op.connection} ${delivery ? 'to' : 'at'} ${op.target}${suffix}`);
    }
    if (taken.operations.some(op => op.verb === 'read' && !op.applied))
      lines.push('    No read result delivered. Use ok-empty for a successful lookup that found nothing.');
    if (taken.request && !noAction) {
      const reply = taken.reply === undefined ? 'omitted' : taken.reply === 'later' ? 'later' : list(taken.reply);
      const { responder, missing, sent } = taken.request;
      if (sent) lines.push(`    request sent · reply ${reply}${missing.length ? ' · missing ' + list(missing) + ' at ' + responder : ''}`);
      else lines.push(taken.sets.length ? '    no answer arrived' : '    request failed · no answer arrived');
    }
    for (const item of taken.afterDelete ?? [])
      lines.push(`    Read ${item.data} at ${item.target} after the delete in ${item.step}. Deletion alone does not reset facts.`);
    for (const fact of taken.skippedAssignments ?? []) lines.push(`    skipped assignment ${fact} · missing Data`);
    for (const set of taken.sets) {
      if (set.from !== set.to) lines.push(`    ${set.fact}  ${set.from} → ${set.to}`);
      else if (taken.retained?.[set.fact] === undefined) lines.push(`    retained ${set.fact}=${set.to}`);
    }
    for (const [fact, tag] of Object.entries(taken.retained ?? {})) lines.push(`    retained ${fact}=${tag}`);
    if (taken.delivery) {
      for (const action of ['opened', 'closed'] as const) for (const call of taken.delivery[action])
        lines.push(`    ${action} ${call.connection} for ${call.host} · opened by ${call.opener}`);
      for (const action of ['missed', 'recovered'] as const) for (const copy of taken.delivery[action])
        lines.push(`    ${action} ${copy.data} at ${copy.host}`);
    }
    locations(taken.where);
    checks(taken.checks);
    for (const left of taken.left ?? []) {
      lines.push(`    return ${left.ending}`);
      ending(left);
    }
  }
  if (end) {
    lines.push(`${result.last}  ${end.ending} · ${end.why}`);
    ending(end);
    checks(end.checks);
  }
  lines.push(result.url, `show: ${yamlOf(show, 'flow')}`);
  return lines;
}
