import { initialStates, MOST_CONFIGURATIONS } from './course.ts';
import { fileSteps } from './steps.ts';
import { goesOn, actsOf, isMap, list, outcomesOf, pairs, strings, targetOf } from './judge.ts';
import type { Act, Records } from './judge.ts';
import { list as names, quote } from './problem.ts';

/** A difference belongs to a declaration. A connection edit can affect a flow nobody edited. */
export type Difference = {
  id: string;
  field: string;
  message: string;
  lost?: Act;
} & (
  | { rule: 'change-ending' | 'change-journey' | 'change-operation' | 'change-rule'; connection?: string }
  | { rule: 'change-incomplete'; connection: string; missing: 'before' | 'after' }
);

type Alternative = Map<string, string[]>;

/** A missing requirement accepts everything, like a single empty conjunction. */
const alternatives = (require: unknown): Alternative[] => list(require ?? {}).map((map) => new Map(pairs(map)));

function preserves(before: Alternative[], after: Alternative[]): boolean {
  return after.every((now) =>
    before.some((was) => {
      for (const [fact, allowed] of was) {
        const tags = now.get(fact);
        if (!tags || !tags.every((tag) => allowed.includes(tag))) return false;
      }
      return true;
    }),
  );
}

function demand(choices: Alternative[]): string {
  return choices.map((facts) => [...facts].map(([key, tags]) => quote(`${key}: ${tags.join(' | ')}`)).join(' and ') || 'no requirement').join(' or ');
}

function endings(id: string, before: unknown, scenario: Readonly<Record<string, unknown>> | undefined, out: Difference[]): void {
  const report = (field: string, message: string) => out.push({ rule: 'change-ending', id, field, message });
  if (!scenario) {
    report('ends', `Removed ${quote(id)}${isMap(before) ? ` with endings ${names(Object.keys(before))}` : ''}.`);
    return;
  }
  if (!isMap(before)) return;
  const after = isMap(scenario.ends) ? scenario.ends : {};
  for (const [end, old] of Object.entries(before)) {
    if (!isMap(old)) continue;
    const now = after[end];
    const field = `ends.${end}`;
    const which = quote(`${id}#${end}`);
    if (!isMap(now)) {
      report(field, `Removed ending ${which}.`);
      continue;
    }
    const was = alternatives(old.require);
    const next = alternatives(now.require);
    const kept = strings(now.unchanged);
    const lost = strings(old.unchanged).filter((data) => !kept.includes(data));
    const edits: string[] = [];
    if (!preserves(was, next)) edits.push(`${quote('require')} changed from ${demand(was)} to ${demand(next)}`);
    const replacing = kept.filter(data => !strings(old.unchanged).includes(data) && was.some(m => [...m.keys()].some(f => f.startsWith(data + '.'))));
    if (edits.length && replacing.length) edits.push(`${quote('unchanged')} now checks ${names(replacing)} instead`);
    if (lost.length) edits.push(`${quote('unchanged')} no longer checks ${names(lost)}`);
    if (edits.length) report(`${field}.${lost.length ? 'unchanged' : 'require'}`, `At ${which}, ${edits.join(' and ')}.`);
  }
}

function describe(act: Act): string {
  const data = act.data.length ? names(act.data) : 'no Data';
  return `${quote(act.verb)} on ${quote(act.connection)} to ${quote(targetOf(act))} with ${data}`;
}

/** Pair identical verb/connection uses first. For replacements, never guess between several candidates. */
function operations(id: string, before: Records, after: Records, out: Difference[]): void {
  const acts = (side: Records) => actsOf(side, side.get(id) ?? {});
  const was = acts(before);
  const next = acts(after);
  // An unresolved connection tells us nothing about the other writes in the transaction.
  // Exclude the pair on both sides so a missing target cannot look like a lost operation.
  const blocked = new Set<string>();
  for (const act of [...was, ...next]) {
    const { connection, fields, verb } = act;
    if (typeof fields.to === 'string' || blocked.has(connection)) continue;
    blocked.add(connection);
    out.push({ rule: 'change-incomplete', id, field: verb, connection, missing: was.includes(act) ? 'before' : 'after', message: `Comparison is incomplete for ${quote(id)} on ${quote(connection)}.` });
  }
  const old = was.filter((act) => !blocked.has(act.connection));
  const now = next.filter((act) => !blocked.has(act.connection));
  const same = (a: Act, b: Act) => a.verb === b.verb && a.connection === b.connection;
  const removed = old.filter((a) => !now.some((b) => same(a, b)));
  const added = now.filter((b) => !old.some((a) => same(a, b)));
  const report = (field: string, message: string, connection?: string, lost?: Act) => out.push({ rule: 'change-operation', id, field, message: `Flow ${quote(id)} ${message}.`, connection, ...(lost && { lost }) });
  for (const a of old) {
    const b = now.find((act) => same(a, act));
    if (!b) continue;
    const end = a.verb === 'reply' ? 'from' : 'to';
    const target = a.fields[end] !== b.fields[end];
    const lost = a.data.filter((data) => !b.data.includes(data));
    const added = b.verb === 'send' && b.data.some(item => !a.data.includes(item));
    if (!target && !lost.length && !added) continue;
    const returned = a.verb === 'send' ? lost.filter(item => outcomesOf(after.get(id) ?? {}).some(([,result]) => strings(result.reply).includes(item))) : [];
    const direction = returned.length ? `. Moved ${names(returned)} from request to reply` : '';
    report(target ? end : `${a.verb}.${a.connection}`, `changed from ${describe(a)} to ${describe(b)}${direction}`, target ? a.connection : undefined);
  }
  if (after.has(id)) {
    const results = new Map(outcomesOf(after.get(id)!));
    const original = new Map(outcomesOf(before.get(id)!));
    const addedResults = [...results.keys()].filter(name => !original.has(name));
    for (const [name, result] of original) {
      const current = results.get(name);
      const field = `outcomes.${name}`;
      if (!current) {
        const opposite = addedResults.filter(other => goesOn(other) !== goesOn(name));
        report(field, `lost outcome ${quote(name)}${opposite.length ? ` and gained ${names(opposite)} with a different success class` : ''}`);
        continue;
      }
      const now = new Map(pairs(current.set));
      for (const [fact, tags] of pairs(result.set)) if (!now.has(fact))
        report(`${field}.set`, `lost the assignment ${quote(fact)} = ${names(tags)} on ${quote(name)}`);
    }
  }
  const previous = old.find((a) => a.verb === 'send');
  if (previous) {
    const current = now.find((a) => same(a, previous));
    const results = new Map(outcomesOf(after.get(id) ?? {}));
    for (const [outcome, result] of outcomesOf(before.get(id) ?? {})) {
      if (result.reply === undefined) continue;
      const next = current && results.get(outcome)?.reply;
      const lost = result.reply === 'later' ? next !== 'later' :
        !Array.isArray(next) || strings(result.reply).some((item) => !next.includes(item));
      const moved = current && previous.fields.from !== current.fields.from;
      if (!lost && !moved) continue;
      const promise = result.reply === 'later' ? 'deferred reply' : `reply with ${names(strings(result.reply)) || 'no Data'}`;
      report(moved ? 'from' : `outcomes.${outcome}.reply`, `${moved ? 'redirected' : 'lost or narrowed'} its ${promise} on ${quote(previous.connection)} for ${quote(outcome)}`, moved ? previous.connection : undefined);
    }
  }
  for (const a of removed) {
    const onConnection = (act: Act) => act.connection === a.connection;
    const matches = added.filter(onConnection);
    let b: Act | undefined;
    if (removed.length === 1 && added.length === 1) b = added[0];
    else if (matches.length === 1 && removed.filter(onConnection).length === 1) b = matches[0];
    report(b?.verb ?? a.verb, b ? `changed from ${describe(a)} to ${describe(b)}` : `lost ${describe(a)}`, undefined, a);
  }
}

type Fields = Readonly<Record<string, unknown>>;

function startingCases(init: unknown) {
  const cases = new Map<string, string>();
  let remaining = MOST_CONFIGURATIONS;
  for (const given of alternatives(init)) {
    if (!given.size) continue;
    const states = initialStates(given, [...given.keys()].sort(), remaining);
    if (!states) return;
    remaining -= states.length;
    for (const state of states) cases.set(JSON.stringify(state), Object.entries(state).map(([fact, tag]) => quote(`${fact}: ${tag}`)).join(' and '));
  }
  return cases;
}

function journey(id: string, before: Fields, after: Fields, out: Difference[]) {
  const report = (field: string, message: string) => out.push({ rule: 'change-journey', id, field, message: `Scenario ${quote(id)} ${message}.` });
  if (before.init !== undefined && normalized(before.init) !== normalized(after.init)) {
    const old = startingCases(before.init);
    const now = startingCases(after.init);
    if (!old || !now) report('init', `changed starting cases beyond the comparison limit of ${MOST_CONFIGURATIONS}`);
    else for (const [key, description] of old) if (!now.has(key)) report('init', `lost starting case ${description}`);
  }
  // Match unchanged arrivals first, then allow caption edits and extra
  // inputs. A single arrival cannot stand in for two different starts.
  const available = list(after.trigger).filter(isMap);
  const unmatched = list(before.trigger).filter(isMap).filter(t => {
    const found = available.findIndex(a => normalized(a) === normalized(t));
    if (found < 0) return true;
    available.splice(found, 1);
    return false;
  });
  const sameSource = (a: Fields, b: Fields) => a.by === b.by && a.over === b.over;
  // An enlarged arrival may fit two old ones. Reassign an earlier match
  // if that is the only way to keep both, regardless of declaration order.
  const paired = new Map<Fields, Fields>();
  function match(was: Fields, seen: Set<Fields>): boolean {
    const data = strings(was.data);
    for (const now of available) {
      if (seen.has(now) || !sameSource(was, now) || !data.every(item => strings(now.data).includes(item))) continue;
      seen.add(now);
      const other = paired.get(now);
      if (other && !match(other, seen)) continue;
      paired.set(now, was);
      return true;
    }
    return false;
  }
  const lost = unmatched.filter(t => !match(t, new Set()));
  for (const trigger of lost) {
    const data = strings(trigger.data);
    const candidates = available.filter(t => !paired.has(t) && sameSource(t, trigger));
    const named = candidates.filter(t => t.name === trigger.name);
    const kept = named.length === 1 ? named[0] : candidates.length === 1 && lost.filter(t => sameSource(t, trigger)).length === 1 ? candidates[0] : undefined;
    if (kept) {
      available.splice(available.indexOf(kept), 1);
      report('trigger', `trigger ${quote(String(trigger.name))} lost input ${names(data.filter(item => !strings(kept.data).includes(item)))}`);
    } else report('trigger', `lost trigger ${quote(String(trigger.name))}${data.length ? ` with ${names(data)}` : ''}`);
  }
  const key = (step: Fields) => String(step.id ?? step.flow ?? step.scenario);
  const old = new Map(fileSteps(before.steps).map(({step}) => [key(step), step]));
  for (const { step, at } of fileSteps(after.steps)) {
    const was = old.get(key(step));
    if (!was) continue;
    old.delete(key(step));
    const path = `steps[${at}]`;
    const prior = alternatives(was.when);
    const next = alternatives(step.when);
    if (!preserves(prior, next))
      report(`${path}.when`, `${preserves(next, prior) ? 'weakened' : 'changed'} the guard at ${quote(key(step))} from ${demand(prior)} to ${demand(next)}`);
    if (isMap(was.on) && isMap(step.on)) for (const [name, target] of Object.entries(was.on)) {
      if (!goesOn(name) && target !== 'next' && step.on[name] === 'next')
        report(`${path}.on.${name}`, `routes ${quote(key(step))} outcome ${quote(name)} from ${quote(String(target))} to ${quote('next')}`);
    }
  }
  for (const [name, step] of old) {
    const safeguards = step.when === undefined ? [] : [`guard ${demand(alternatives(step.when))}`];
    if (isMap(step.on)) for (const [outcome, target] of Object.entries(step.on)) {
      if (!goesOn(outcome) && target !== 'next') safeguards.push(`${quote(outcome)} to ${quote(String(target))}`);
    }
    if (safeguards.length) report('steps', `removed step ${quote(name)} with ${safeguards.join(' and ')}`);
  }
}

/** Order of selector lists, mapping keys and single-item list spelling are immaterial. */
function normalized(value: unknown): string {
  if (Array.isArray(value)) return value.length === 1 ? normalized(value[0]) : `[${value.map(normalized).sort().join(', ')}]`;
  if (isMap(value)) return `{${Object.keys(value).sort().map(key => `${key}: ${normalized(value[key])}`).join(', ')}}`;
  return JSON.stringify(value) ?? 'absent';
}

/** The two models' declarations. A flow can still name an unavailable connection. */
export function compareModels(before: Records, after: Records): Difference[] {
  const out: Difference[] = [];
  for (const [id, old] of before) {
    if (id.startsWith('scenario-')) {
      endings(id, old.ends, after.get(id), out);
      if (after.has(id)) journey(id, old, after.get(id)!, out);
    }
    if (id.startsWith('flow-')) operations(id, before, after, out);
    if (id.startsWith('rule-') && !after.has(id)) out.push({ rule: 'change-rule', id, field: 'remove', message: `Removed rule ${quote(id)}.` });
  }
  for (const [id, rule] of after) {
    if (!id.startsWith('rule-')) continue;
    const was = before.get(id);
    const previous = new Set(strings(was?.debt));
    const added = [...new Set(strings(rule.debt))].filter((item) => !previous.has(item)).sort();
    const keys = was ? [...new Set([...Object.keys(was), ...Object.keys(rule)])].filter(k =>
      !['name', 'description', 'debt'].includes(k) && normalized(was[k]) !== normalized(rule[k])) : [];
    const edits = keys.map(k => `changes ${quote(k)} from ${normalized(was?.[k])} to ${normalized(rule[k])}`);
    if (added.length) edits.push(`adds ${names(added)} to debt`);
    if (edits.length) out.push({ rule: 'change-rule', id, field: keys[0] ?? 'debt', message: `Rule ${quote(id)} ${edits.join(' and ')}.` });
  }
  return out;
}
