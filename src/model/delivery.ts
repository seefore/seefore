import type { RequestResult } from './answer.ts';
import type { State, Step, Where } from './course.ts';
import { actsIn, goesOn, isMap, list, prefix, repliesOf } from './judge.ts';
import type { Act, Records } from './judge.ts';

export const OUTSIDE = '~outside';

/** The app a part acts in: an app is its own, a component its first app. */
export const appOf = (records: Records, id: unknown): string => (prefix(String(id)) === 'component' ? (actsIn(records, id)[0] ?? String(id)) : String(id));
/** The store of a resource; a store is its own. */
export const storeOf = (records: Records, id: string): string => (prefix(id) === 'resource' ? String(records.get(id)?.['in']) : id);
/** The same shelf: the very place, or a store and a resource in it. */
export const sameShelf = (records: Records, shelf: string, place: string): boolean => place === shelf || (prefix(shelf) === 'resource' && place === storeOf(records, shelf)) || (prefix(place) === 'resource' && storeOf(records, place) === shelf);

/** The places of a Data with one more, where it is not there yet: a real place takes the place of the mark that only a person outside had it. */
export const withPlace = (at: readonly string[], place: string): string[] => {
  const real = at.filter((each) => each !== OUTSIDE);
  return real.includes(place) ? real : [...real, place];
};

/** Path state. Never encode a failed delivery as a location. */
export type Delivery = { open: ReadonlySet<string>; failed: ReadonlySet<string> };
export const emptyDelivery = (): Delivery => ({ open: new Set(), failed: new Set() });
export const deliveryKey = ({ open, failed }: Delivery): string =>
  open.size || failed.size ? `/${[...open].sort().join(',')}/${[...failed].sort().join(',')}` : '';

/** Explain differences on the replay path without putting its history in the configuration. */
export function deliveryChanges(before: Delivery, after: Delivery, step: string, openers: Map<string, string>) {
  const added = (now: ReadonlySet<string>, was: ReadonlySet<string>) => [...now].filter(key => !was.has(key));
  const calls = (keys: string[]) => keys.map(key => {
    const [connection, host] = key.split(':');
    return { connection, host, opener: openers.get(key)! };
  });
  const copies = (keys: string[]) => keys.map(key => {
    const [host, data] = key.split(':');
    return { host, data };
  });
  const opened = added(after.open, before.open);
  const closed = added(before.open, after.open);
  for (const key of opened) openers.set(key, step);
  const changes = { opened: calls(opened), closed: calls(closed), missed: copies(added(after.failed, before.failed)), recovered: copies(added(before.failed, after.failed)) };
  for (const key of closed) openers.delete(key);
  return changes;
}

type CallFault = 'run-open-call' | 'run-no-call';
export type Arrival = { where: Where; delivery: Delivery; absent: string[]; reply?: Act; fault?: CallFault };
type Effects = { where: Where; delivery: Delivery; absent?: string[]; request?: RequestResult; reply?: Act; delivered?: Record<string, boolean>; fault?: CallFault };
export type Result = Effects & { state: State };

const key = (part: string, data: string) => `${part}:${data}`;
export const missed = (delivery: Delivery, part: string, data: string) => delivery.failed.has(key(part, data));

/** A new read can inspect its own store input on retry. Checking it never brings it to the caller. */
export function enterOperation(records: Records, step: Step, before: Where, delivery: Delivery, guardAbsent: readonly string[]): Arrival {
  const { part, acts, stored } = step;
  const where = { ...before };
  const entry: Arrival = { where, delivery, absent: [...guardAbsent] };
  const act = acts[0];
  if (act?.verb === 'reply') {
    const calls = [...delivery.open].filter((call) => call.startsWith(`${act.connection}:`));
    if (calls.length !== 1) entry.fault = calls.length ? 'run-open-call' : 'run-no-call';
    else entry.reply = { ...act, receiver: calls[0]!.split(':')[1] };
  }
  const guards = new Set(step.outcomes.flatMap(([, o]) => list(o.when).flatMap((map) => isMap(map) ? Object.keys(map) : [])));
  const inputs = new Set([...guards, ...acts.flatMap((a) => a.data)]);
  for (const data of inputs) {
    if (guardAbsent.includes(data)) continue;
    const at = where[data] ?? [];
    if (step.outside) {
      const system = prefix(part) === 'system';
      if (at.every((p) => system && p === OUTSIDE)) where[data] = [system ? part : OUTSIDE];
      continue;
    }
    if (at.includes(part)) continue;
    const here = stored.filter((a) => a.data.includes(data));
    const read = here.some((a) => a.verb === 'read');
    const remote = at.length > 0 && !here.some((a) => at.some((place) => sameShelf(records, String(a.fields.to), place)));
    const needsInput = (guards.has(data) && !read) || act?.verb === 'send' || here.some((a) => a.verb === 'delete');
    const body = act?.verb === 'reply' && act.data.includes(data);
    if (remote || body || (needsInput && missed(delivery, part, data))) entry.absent.push(data);
    else if (!read && !at.length && !missed(delivery, part, data)) where[data] = [part];
  }
  return entry;
}

/** One branch of a step. Each choice gets its own sets, including choices previewed by replay. */
export function finishOperation(records: Records, step: Step, entry: Arrival, outcome: string, chosen: Record<string, unknown>): Effects {
  const { part, stored } = step;
  const ok = goesOn(outcome);
  const act = step.acts[0];
  const where = { ...entry.where };
  const open = new Set(entry.delivery.open);
  const failed = new Set(entry.delivery.failed);
  const result: Effects = { where, delivery: { open, failed } };
  const absent = new Set<string>(entry.absent);
  const attempted = new Set<string>();
  const supply = (receiver: string, data: string) => {
    where[data] = withPlace(where[data] ?? [], receiver);
    failed.delete(key(receiver, data));
  };
  const markMissing = (receiver: string, data: string) => {
    if (where[data]?.includes(receiver)) return;
    if (receiver === part) attempted.add(data);
    failed.add(key(receiver, data));
  };
  // Reads and explicit replies deliver before any unrelated assignments are checked.
  const deliver = (op: Act, receiver: string) => {
    let complete = ok;
    for (const data of op.data) {
      if (ok && !absent.has(data)) supply(receiver, data);
      else {
        complete = false;
        markMissing(receiver, data);
      }
    }
    (result.delivered ??= {})[op.connection] = complete;
  };

  if (act?.verb === 'send') {
    const far = appOf(records, act.fields.to);
    const sent = ok && act.data.every((data) => !absent.has(data));
    result.request = { sent, responder: far, missing: [] };
    if (sent) for (const data of act.data) supply(far, data);
    const replies = repliesOf(step.fields, act);
    const reply = replies.find((r) => r.outcome === outcome);
    if (sent && reply) {
      result.reply = { ...reply, receiver: part };
      for (const data of reply.data) {
        const at = where[data] ?? [];
        if (at.length && !at.includes(far)) result.request.missing.push(data);
        else {
          supply(far, data);
          supply(part, data);
        }
      }
    }
    // Check every possible body against what the caller actually has after this response.
    for (const r of replies) for (const data of r.data) markMissing(part, data);
    if (sent && chosen.reply === 'later') {
      const call = key(act.connection, part);
      if (open.has(call)) result.fault = 'run-open-call';
      else open.add(call);
    }
  } else if (act?.verb === 'reply' && entry.reply?.receiver) {
    const receiver = entry.reply.receiver;
    open.delete(key(act.connection, receiver));
    deliver(act, receiver);
  }
  for (const op of stored) if (op.verb === 'read') deliver(op, part);

  // A set can initialize local Data. The failed delivery's own observation and a
  // rolled-back write cannot supply it. A write alone is no proof of receipt.
  const sets = isMap(chosen.set) ? Object.keys(chosen.set) : [];
  for (const data of new Set([...sets, ...step.touched])) {
    if (absent.has(data) || result.request?.missing.includes(data) || where[data]?.includes(part)) continue;
    const at = where[data] ?? [];
    const access = stored.some((op) => op.data.includes(data) && at.some((p) => sameShelf(records, String(op.fields.to), p)));
    if (at.length && !access && !step.outside) {
      absent.add(data);
      continue;
    }
    // A miss prevents local production but cannot grant access to someone else's Data.
    if (attempted.has(data)) continue;
    // A caller can still observe a failed lookup on its own, separate Data.
    if (stored.length && !ok && (step.touched.has(data) || failed.has(key(part, data)))) continue;
    const create = stored.some((op) => op.verb === 'create' && op.data.includes(data));
    if (failed.has(key(part, data)) && (at.length || (!create && !sets.includes(data)))) {
      absent.add(data);
      continue;
    }
    if (step.outside) {
      if (!at.length) where[data] = [prefix(part) === 'system' ? part : OUTSIDE];
    } else supply(part, data);
  }

  if (ok && !absent.size) {
    for (const op of stored) if (op.verb === 'delete') for (const data of op.data)
      where[data] = (where[data] ?? []).filter((p) => !sameShelf(records, String(op.fields.to), p));
    for (const op of stored) if (op.verb === 'create' || op.verb === 'update') for (const data of op.data)
      supply(String(op.fields.to), data);
  }
  if (absent.size) result.absent = [...absent];
  return result;
}
