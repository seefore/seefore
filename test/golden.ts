// The helpers of the tests that hold the golden rows of spec/: a model written as records, read by
// the real reader, and its verdict said as a row of the spec says it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import type { ModelRead, Problem } from '../src/model/answer.ts';
import { baseTargets, baseMark, baseValue } from '../src/model/change.ts';
import { folderOfId } from '../src/model/folders.ts';
import { readModel } from '../src/model/read.ts';
import type { SourceFile } from '../src/model/read.ts';

/** The records of a model: by id, as `app-api`, or by the path of its file, as `apps/api.yaml`; each a mapping, or the text of its file. */
export type Files = Record<string, string | Record<string, unknown>>;

export const MARKER = 'format: 3\nname: Shop\n';

/** The files of a model: the marker, unless another is given or `null`, and each record at its path. */
export function sources(files: Files, marker: string | null = MARKER): SourceFile[] {
  const out = Object.entries(files).map(([key, value]) => ({
    path: key.includes('/') ? key : `${folderOfId(key) ?? 'unknown'}/${key}.yaml`,
    // An object given twice is written twice, not as an alias, which the strict reader refuses.
    text: typeof value === 'string' ? value : stringify(value, { aliasDuplicateObjects: false }),
  }));
  return marker === null ? out : [{ path: 'seefore.yaml', text: marker }, ...out];
}

/** A proposal based on the fixture as written, for tests unrelated to missing or stale protection. */
export function marked(files: Files, draft: Record<string, unknown>) {
  if ('base' in draft || draft.status) return draft;
  const base: Record<string, unknown> = {};
  for (const { path, keys } of baseTargets(draft)) {
    const record = files[path.split('/')[1]];
    if (!record || typeof record === 'string') return draft;
    base[path] = keys ? Object.fromEntries(keys.map((k) => [k, baseMark(baseValue(record, k))])) : baseMark(record);
  }
  return Object.keys(base).length ? { ...draft, base } : draft;
}

export function read(files: Files, marker: string | null = MARKER): ModelRead {
  return readModel(sources(files, marker));
}

const WORD: Record<Problem['severity'], string> = { error: 'ERROR', warning: 'WARN', info: 'INFO' };

/** The rules of the walk of a scenario, `spec/02-run.md`: a row of a record's own rules does not speak of them. */
export const WALK_RULES: ReadonlySet<string> = new Set(['run-absent', 'run-no-call', 'run-open-call', 'run-unanswered', 'run-no-outcome', 'run-ending', 'run-changed', 'run-no-exit', 'run-too-large', 'scenario-assumes', 'scenario-incomplete', 'ending-unreached', 'step-never-entered']);

/** Whether a problem is what the judging of a rule of the team says: its break, `rules/<id>`, or its state. */
export const judged = (rule: string): boolean => rule.startsWith('rules/') || ['rule-looks-at-nothing', 'rule-debt-paid', 'rule-not-judged'].includes(rule);

/** What `spec/04-held.md` tells of a model that is held to little: a row of another file does not speak of it. */
export const HELD_RULES: ReadonlySet<string> = new Set(['ending-asks-nothing', 'flow-does-nothing', 'connection-accepts-any']);

/** Whether a problem is none of what `spec/04-held.md` tells: a test of another rule that lists every problem of a file leaves those out. */
export const notHeld = (problem: Problem): boolean => !HELD_RULES.has(problem.rule);

/** Cross-scenario findings from `spec/05-reach.md` are checked separately from individual records and walks. */
export const REACH_RULES: ReadonlySet<string> = new Set(['scenario-not-walked', 'outcome-never-offered']);

/** Whether a problem is of a record's own rules: neither the walk's nor the judging's, nor what is held to little, nor what a fault keeps back. */
const own = (rule: string): boolean => !WALK_RULES.has(rule) && !judged(rule) && !HELD_RULES.has(rule) && !REACH_RULES.has(rule);

/**
 * The verdict of a model as a golden row of a record's own rules says it: each rule that is
 * broken, once, with its severity, as `ERROR: app-in`; `PASS` when nothing is. Information is
 * said only when `infos`. What the walk of a scenario finds is left out: `walkVerdict` says it.
 */
export function verdict(files: Files, infos = false, marker: string | null = MARKER): string[] {
  const said = [...new Set(read(files, marker).problems.filter((problem) => (infos || problem.severity !== 'info') && own(problem.rule)).map((problem) => `${WORD[problem.severity]}: ${problem.rule}`))].sort();
  return said.length === 0 ? ['PASS'] : said;
}

/** The verdict of a model as a golden row of `02-run.md` says it: every rule broken, the walk's among them, its information too; `PASS` when nothing is. */
export function walkVerdict(files: Files): string[] {
  const said = [...new Set(read(files).problems.filter((problem) => problem.rule !== 'record-unused' && problem.rule !== 'part-alone' && !judged(problem.rule) && !HELD_RULES.has(problem.rule) && !REACH_RULES.has(problem.rule)).map((problem) => `${WORD[problem.severity]}: ${problem.rule}`))].sort();
  return said.length === 0 ? ['PASS'] : said;
}

/** What `spec/04-held.md` tells of a model, each line as `rule record`, a flow, a connection, or an ending as `scenario#ending`; none where it tells nothing. */
export function heldLines(files: Files): string[] {
  return read(files)
    .problems.filter((problem) => HELD_RULES.has(problem.rule))
    .map((problem) => `${problem.rule} ${problem.rule === 'ending-asks-nothing' ? `${problem.record}#${/`([^`]+)`/.exec(problem.message)?.[1]}` : problem.record}`)
    .sort();
}

/** The problems of a model, each as `rule file`, for a row that says where a fault is told. */
export function told(files: Files, marker: string | null = MARKER): string[] {
  return read(files, marker)
    .problems.filter((problem) => problem.severity !== 'info' && own(problem.rule))
    .map((problem) => `${problem.rule} ${problem.file}`);
}

/**
 * The model of the Golden Cases of `spec/02-run.md`: a shopper pays at a gateway with a card and a
 * voucher; the engine locks the voucher in its table, pays at an outside payment service, and
 * burns the voucher or puts it back.
 */
export function goldenModel(): Record<string, Record<string, unknown>> {
  return {
    'feature-pay': { name: 'Paying' },
    'system-shop': { name: 'Shop' },
    'system-payment': { name: 'Payment service', external: true },
    'person-shopper': { name: 'Shopper' },
    'app-gateway': { name: 'Gateway', in: 'system-shop', kind: 'service' },
    'app-engine': { name: 'Engine', in: 'system-shop', kind: 'service' },
    'store-db': { name: 'Database', in: 'system-shop', kind: 'database' },
    'resource-vouchers': { name: 'Vouchers', in: 'store-db', kind: 'table' },
    'connection-shopper-gateway': { from: 'person-shopper', to: 'app-gateway', data: ['data-card', 'data-voucher'] },
    'connection-gateway-engine': { from: 'app-gateway', to: 'app-engine', data: ['data-card', 'data-voucher'] },
    'connection-engine-vouchers': { from: 'app-engine', to: 'resource-vouchers', access: 'read-write', data: 'data-voucher' },
    'connection-engine-payment': { from: 'app-engine', to: 'system-payment', data: 'data-card' },
    'data-card': { name: 'Card', states: { status: ['active', 'expired'] } },
    'data-voucher': { name: 'Voucher', states: { status: ['locked', 'burned', 'released'] } },
    'data-payment': { name: 'Payment', states: { status: ['approved', 'declined'] } },
    'flow-verify': { name: 'Verify the card', at: 'app-gateway', outcomes: { ok: { name: 'Card is active', set: { 'data-card': { status: 'active' } } }, expired: { name: 'Card is expired', set: { 'data-card': { status: 'expired' } } } } },
    'flow-pass': { name: 'Pass both to the engine', at: 'app-gateway', send: { 'connection-gateway-engine': ['data-card', 'data-voucher'] } },
    'flow-lock': { name: 'Lock the voucher', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Locked', set: { 'data-voucher': { status: 'locked' } } }, duplicate: { name: 'Already locked' }, timeout: { name: 'No answer' } } },
    'flow-pay': { name: 'Pay', at: 'app-engine', send: { 'connection-engine-payment': ['data-card'] }, outcomes: { ok: { name: 'Approved', set: { 'data-payment': { status: 'approved' } } }, declined: { name: 'Declined', set: { 'data-payment': { status: 'declined' } } } } },
    'flow-burn': { name: 'Burn the voucher', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Burned', set: { 'data-voucher': { status: 'burned' } } } } },
    'flow-restore': { name: 'Put the voucher back', at: 'app-engine', update: { 'connection-engine-vouchers': ['data-voucher'] }, outcomes: { ok: { name: 'Released', set: { 'data-voucher': { status: 'released' } } } } },
    'scenario-pay': {
      name: 'Pay with a card and a voucher',
      feature: 'feature-pay',
      trigger: { name: 'A shopper pays', by: 'person-shopper', over: 'connection-shopper-gateway', data: ['data-card', 'data-voucher'] },
      steps: [
        { flow: 'flow-verify', on: { expired: 'stopped' } },
        'flow-pass',
        { flow: 'flow-lock', on: { duplicate: 'stopped', timeout: 'retry', exhausted: 'stopped' } },
        { flow: 'flow-pay', on: { declined: 'next' } },
        { flow: 'flow-burn', when: { 'data-payment': { status: 'approved' } }, on: { ok: 'paid' } },
        { flow: 'flow-restore', when: { 'data-payment': { status: 'declined' } }, on: { ok: 'stopped' } },
      ],
      ends: { paid: { name: 'Paid.', require: { 'data-voucher': { status: 'burned' } } }, stopped: { name: 'Stopped.' } },
    },
  };
}

/** A deferred response returns the decision after the engine finishes charging. */
export function returnPayment(m: Model): void {
  m['flow-pass']['outcomes'] = { ok: { name: 'Request accepted', reply: 'later' } };
  m['flow-return'] = { name: 'Return the decision', at: 'app-engine', reply: { 'connection-gateway-engine': ['data-payment'] } };
}

/** After a decline, restore and stop. After approval, the gateway may display the result before the engine burns the voucher. */
export function displayPayment(when: unknown, returned: boolean, call: boolean): Model {
  const m = goldenModel();
  (m['connection-gateway-engine']['data'] as string[]).push('data-payment');
  if (returned) returnPayment(m);
  m['data-receipt'] = { name: 'Receipt', states: { status: ['shown', 'hidden'] } };
  const shown = { 'data-receipt': { status: 'shown' } };
  m['flow-display'] = { name: 'Display the result', at: 'app-gateway', outcomes: { ok: { name: 'Shown', set: shown } } };
  if (call) m['scenario-display'] = { name: 'Display', hidden: true, steps: [{ flow: 'flow-display', on: { ok: 'shown' } }], ends: { shown: { name: 'Displayed.', require: shown } } };
  const display = call ? { scenario: 'scenario-display', when, on: { shown: 'next' } } : { flow: 'flow-display', when };
  m['scenario-pay']['steps'] = [...steps(m).slice(0, 4), st(m, 'flow-restore'), ...(returned ? ['flow-return'] : []), display, st(m, 'flow-burn')];
  return m;
}

/**
 * The model of the golden rows of `spec/03-enter.md` on a step that enters a scenario: `refund`
 * holds an order, enters `roll-back`, which is hidden, and pays the money back; `roll-back`
 * releases a reserved order and frees its hold, or fails and leaves both as they are.
 */
export function enteringModel(): Record<string, Record<string, unknown>> {
  return {
    'feature-refund': { name: 'Refunds' },
    'system-shop': { name: 'Shop' },
    'app-shop': { name: 'Shop', in: 'system-shop', kind: 'service' },
    'data-order': { name: 'Order', states: { status: ['reserved', 'shipped', 'released'] } },
    'data-hold': { name: 'Hold', states: { status: ['held', 'freed'] } },
    'flow-hold': { name: 'Hold the order', at: 'app-shop', outcomes: { ok: { name: 'The order is held', set: { 'data-order': { status: 'reserved' }, 'data-hold': { status: 'held' } } } } },
    'flow-release': {
      name: 'Release the order',
      at: 'app-shop',
      outcomes: {
        ok: { name: 'The order is released', when: { 'data-order': { status: 'reserved' } }, set: { 'data-order': { status: 'released' }, 'data-hold': { status: 'freed' } } },
        failed: { name: 'The release fails', when: { 'data-order': { status: 'reserved' } } },
      },
    },
    'flow-pay-back': { name: 'Pay the money back', at: 'app-shop' },
    'scenario-roll-back': {
      name: 'Roll an order back',
      hidden: true,
      steps: [{ flow: 'flow-release', on: { ok: 'undone', failed: 'stuck' } }],
      ends: { undone: { name: 'The order is released.' }, stuck: { name: 'The order stays held.' } },
    },
    'scenario-refund': {
      name: 'Refund an order',
      feature: 'feature-refund',
      trigger: { name: 'A clerk refunds an order' },
      steps: ['flow-hold', { scenario: 'scenario-roll-back', on: { undone: 'next', stuck: 'refund-stuck' } }, { flow: 'flow-pay-back', on: { ok: 'refunded' } }],
      ends: { refunded: { name: 'The money is paid back.' }, 'refund-stuck': { name: 'The refund waits for the order.' } },
    },
  };
}

/** A second scenario that enters `roll-back` of `enteringModel`: it holds the order and rolls it back. */
export const CANCEL: Record<string, Record<string, unknown>> = {
  'scenario-cancel': {
    name: 'Cancel an order',
    feature: 'feature-refund',
    steps: ['flow-hold', { scenario: 'scenario-roll-back', on: { undone: 'cancelled', stuck: 'cancel-stuck' } }],
    ends: { cancelled: { name: 'The order is cancelled.' }, 'cancel-stuck': { name: 'The cancel waits for the order.' } },
  },
};

/**
 * A scenario that ships the order, then enters `roll-back` of `enteringModel`: no result of
 * `release` is possible for a shipped order, a fault inside that its journeys show, and those of
 * `refund`, which reserves the order first, do not.
 */
export const DIRTY: Record<string, Record<string, unknown>> = {
  'flow-ship': { name: 'Ship the order', at: 'app-shop', outcomes: { ok: { name: 'The order is shipped', set: { 'data-order': { status: 'shipped' } } } } },
  'scenario-dirty': {
    name: 'Ship, then roll back',
    feature: 'feature-refund',
    steps: ['flow-ship', { scenario: 'scenario-roll-back', on: { undone: 'back', stuck: 'back' } }],
    ends: { back: { name: 'The order is back.' } },
  },
};

/** A fault-free 420-configuration walk whose 400 choices exceed 16 KiB as a query. */
export function longJourneyModel() {
  const records = enteringModel();
  const outcome = 'ok-' + 'x'.repeat(37);
  records['flow-pay-back'].outcomes = { [outcome]: { name: 'Paid' } };
  records['scenario-batch'] = {
    name: 'Process refunds', hidden: true,
    steps: Array.from({ length: 20 }, (_, i) => ({
      id: `pay-${i}`, flow: 'flow-pay-back', ...(i === 19 && { on: { [outcome]: 'paid' } }),
    })),
    ends: { paid: { name: 'Batch paid.' } },
  };
  records['scenario-refund'].steps = Array.from({ length: 20 }, (_, i) => ({
    id: `batch-${i}`, scenario: 'scenario-batch', on: { paid: i === 19 ? 'refunded' : 'next' },
  }));
  records['scenario-refund'].ends = { refunded: { name: 'All refunds paid.' } };
  return records;
}

/** Packing and shipping lead to the same facts as the shorter route that skips both. */
export function packingModel() {
  const records = enteringModel();
  records['flow-check'] = { name: 'Check the order', at: 'app-shop', outcomes: {
    ok: { name: 'Already shipped', set: { 'data-order': { status: 'shipped' } } },
    reserved: { name: 'Reserved', set: { 'data-order': { status: 'reserved' } } },
  } };
  records['flow-pack'] = { name: 'Pack the order', at: 'app-shop' };
  records['flow-ship'] = DIRTY['flow-ship'];
  records['scenario-ship'] = {
    name: 'Ship', hidden: true, steps: [{ flow: 'flow-ship', on: { ok: 'shipped' } }], ends: { shipped: { name: 'Shipped.' } },
  };
  records['scenario-refund'] = {
    name: 'Refund', feature: 'feature-refund', steps: [
      { flow: 'flow-check', on: { reserved: 'next' } }, { stage: 'Ship' },
      { flow: 'flow-pack', when: { 'data-order': { status: 'reserved' } } },
      { scenario: 'scenario-ship', when: { 'data-order': { status: 'reserved' } }, on: { shipped: 'next' } },
      { flow: 'flow-pay-back', on: { ok: 'done' } },
    ], ends: { done: { name: 'Refunded.' } },
  };
  return records;
}

/** The verdict of a model, leaving out the rules a row does not speak of. */
export function verdictBut(files: Files, but: readonly string[]): string[] {
  const said = verdict(files).filter((each) => !but.includes(each));
  return said.length === 0 ? ['PASS'] : said;
}

export type Model = ReturnType<typeof goldenModel>;
export type Step = { flow: string; id?: string; in?: string; when?: unknown; on?: Record<string, string> };
export const steps = (m: Model) => m['scenario-pay']['steps'] as (string | Step)[];
/** The step of a flow, as a mapping. */
export const st = (m: Model, flow: string) => steps(m).find((step): step is Step => typeof step === 'object' && step.flow === flow) as Step;
/** The golden model, changed as a row says. */
export const changed = (change: (m: Model) => void): Model => {
  const m = goldenModel();
  change(m);
  return m;
};
/** Takes a route out of a step; a step left with no route has no `on`, since an empty mapping is a fault. */
export const unroute = (step: Step, outcome?: string) => {
  if (outcome !== undefined) delete step.on?.[outcome];
  if (outcome === undefined || Object.keys(step.on ?? {}).length === 0) delete step.on;
};

export const RECIPES = fileURLToPath(new URL('../recipes/', import.meta.url));
export type Expected = { static: string[] } & Record<string, unknown>;

/** Read the recipe's `expect` block and its records, optionally from just the YAML block containing a given id. */
export function recipe(name: string, blockContaining?: string): { records: Record<string, Record<string, unknown>>; expected: Expected } {
  const records: Record<string, Record<string, unknown>> = {};
  let expected: Expected = { static: [] };
  for (const [, block] of readFileSync(RECIPES + name, 'utf8').matchAll(/```yaml\n([\s\S]*?)```/g)) {
    const doc = parse(block as string, { uniqueKeys: true }) as Record<string, unknown>;
    if ('expect' in doc) expected = doc['expect'] as Expected;
    else if (blockContaining === undefined || blockContaining in doc) Object.assign(records, doc);
  }
  return { records, expected };
}
