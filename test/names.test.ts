// A name of the model that an object of JavaScript has too is a name like any other. An ending,
// an outcome, a step, a group of states and a tag are words the modeller chooses, and
// `constructor` is one the format allows: a mapping read from a file answers it, whether or not
// the file has it. Each model here is read twice, once with `constructor` and once with a word
// beside it in the order of letters, and the two readings must say the same, word for word.
import { expect, test } from 'vitest';
import type { Journey } from '../src/model/answer.ts';
import { catalogueOf } from '../src/model/catalogue.ts';
import { savedExamples } from '../src/model/examples.ts';
import { courseIn, factsOf, follow, itemsOf, looksOf } from '../src/model/follow.ts';
import { changeMark } from '../src/model/mark.ts';
import { enteredOf, endLists, resultButtons, stepRows, standOf } from '../src/model/reading.ts';
import { scenarioView, viewOf } from '../src/model/view.ts';
import { changed, read, st, steps } from './golden.ts';
import type { Model } from './golden.ts';

const WORD = 'constructor';
const PLAIN = 'constructos';

/** Every word of the format that an object of JavaScript answers though nothing gave it: only this one. */
test('`constructor` is the only word of the format that every object has', () => {
  expect(Object.getOwnPropertyNames(Object.prototype).filter((name) => /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name))).toEqual([WORD]);
});

/** All that the check and the page say of a model, as one text. */
function said(files: Model): string {
  const model = read(files);
  const catalogue = catalogueOf(model.records);
  const out: unknown[] = [model.problems, model.walks, model.rulings, model.laid, viewOf(model.records, 'containers')];
  for (const scenario of model.records.filter((record) => record.kind === 'scenarios')) {
    const c = courseIn(model, scenario.id);
    const journeys: Journey[] = model.walks?.[scenario.id]?.journeys ?? [];
    out.push(c.starts, itemsOf(c), factsOf(c), scenarioView(model.records, scenario.id), savedExamples(c, catalogue, journeys));
    const paths = [...c.starts.map((_, index) => follow(c, index, [])), ...journeys.map((journey) => follow(c, journey.case, journey.moves.flatMap((move) => (move.outcome !== undefined ? [move.outcome] : []))))];
    for (const path of paths) {
      out.push(path, looksOf(c, path), stepRows(c, catalogue, path, standOf(path, { start: 0, taken: [] })), enteredOf(path).map((stop) => resultButtons(c, catalogue, stop)), path.end !== undefined ? endLists(catalogue, path.end) : []);
    }
  }
  return JSON.stringify(out);
}

const INPUT = { name: 'A change', prompt: 'Change it.' };
const lock = (m: Model) => m['flow-lock']['outcomes'] as Record<string, Record<string, unknown>>;
const verify = (m: Model) => m['flow-verify']['outcomes'] as Record<string, Record<string, unknown>>;

/** The places a model takes a word of the modeller's, each a model that has the word there. */
const PLACES: [string, (word: string) => Model][] = [
  ['an ending declared and reached', (word) => changed((m) => { (m['scenario-pay']['ends'] as Record<string, unknown>)[word] = { name: 'Built.' }; st(m, 'flow-burn').on = { ok: word }; })],
  ['an ending declared that no journey reaches', (word) => changed((m) => { (m['scenario-pay']['ends'] as Record<string, unknown>)[word] = { name: 'Built.' }; })],
  ['a route to an ending that is not declared', (word) => changed((m) => { st(m, 'flow-burn').on = { ok: word }; })],
  ['the id of a step', (word) => changed((m) => { st(m, 'flow-pay').id = word; })],
  ['an outcome with no route', (word) => changed((m) => { lock(m)[word] = { name: 'Odd' }; })],
  ['an outcome with a route', (word) => changed((m) => { lock(m)[word] = { name: 'Odd' }; (st(m, 'flow-lock').on as Record<string, string>)[word] = 'stopped'; })],
  ['a route for an outcome the flow has not', (word) => changed((m) => { (st(m, 'flow-lock').on as Record<string, string>)[word] = 'stopped'; })],
  [
    'a group of states, set, tested, started with, asked at an ending and ruled',
    (word) =>
      changed((m) => {
        m['data-card']['states'] = { [word]: ['active', 'expired'] };
        verify(m)['ok'] = { name: 'Card is active', set: { 'data-card': { [word]: 'active' } } };
        verify(m)['expired'] = { name: 'Card is expired', set: { 'data-card': { [word]: 'expired' } } };
        st(m, 'flow-pay').when = { 'data-card': { [word]: 'active' } };
        m['scenario-pay']['init'] = { 'data-card': { [word]: ['unset', 'expired'] } };
        (m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['stopped'] = { name: 'Stopped.', unchanged: ['data-card'] };
        m['rule-card'] = { kind: 'state', name: 'A card is made active once', change: { 'data-card': word }, to: 'active', must: { 'data-card': { [word]: 'unset' } } };
        m['rule-end'] = { kind: 'end', name: 'No journey ends with an expired card', must: { 'data-card': { [word]: ['unset', 'active'] } } };
      }),
  ],
  ['a group of states that the Data has not, in a `when`', (word) => changed((m) => { st(m, 'flow-burn').when = { 'data-payment': { [word]: 'approved' } }; })],
  [
    'a tag, set, tested and required',
    (word) =>
      changed((m) => {
        (m['data-voucher']['states'] as Record<string, string[]>)['status'] = ['locked', word, 'released'];
        (m['flow-burn']['outcomes'] as Record<string, Record<string, unknown>>)['ok'] = { name: 'Burned', set: { 'data-voucher': { status: word } } };
        (m['scenario-pay']['ends'] as Record<string, Record<string, unknown>>)['paid'] = { name: 'Paid.', require: { 'data-voucher': { status: word } } };
      }),
  ],
  ['a tag that the group has not, in a `set`', (word) => changed((m) => { verify(m)['ok'] = { name: 'Card is active', set: { 'data-card': { status: word } } }; })],
  ['a key that a record has not', (word) => changed((m) => { m['app-gateway'][word] = 'a value'; })],
  ['the kind of an app, and a rule of shape that chooses by it', (word) => changed((m) => { m['app-gateway']['kind'] = word; m['rule-kind'] = { kind: 'shape', name: 'No app of that kind', never: { kind: word } }; })],
  ['a rule of shape that chooses a kind no record has', (word) => changed((m) => { m['rule-kind'] = { kind: 'shape', name: 'No thing of that kind', never: { kind: word } }; })],
  [
    'a key that one open change updates, beside another change to that record',
    (word) => changed((m) => { m['change-a'] = { ...INPUT, update: { 'apps/app-gateway': { [word]: 'a value' } } }; m['change-b'] = { ...INPUT, update: { 'apps/app-gateway': { name: 'Front door' } } }; }),
  ],
  [
    'a point of a review about an outcome and an ending that are not there, and about ones that are',
    (word) =>
      changed((m) => {
        const change = { ...INPUT, update: { 'apps/app-gateway': { name: 'Front door' } } };
        const point = (about: string[]) => ({ name: 'A point', severity: 'note', about, finding: 'Something is not right.' });
        m['change-a'] = change;
        m['review-a'] = { read: changeMark(change), points: { a: point([`flows/flow-lock#${word}`]), b: point([`scenarios/scenario-pay#${word}`]), c: point(['flows/flow-lock#duplicate', 'scenarios/scenario-pay#paid']) } };
      }),
  ],
];

test.each(PLACES)('%s: named `constructor`, the model says what it says of any other word', (_place, make) => {
  expect(said(make(WORD)).replaceAll(WORD, PLAIN)).toBe(said(make(PLAIN)));
});

test('a model with no such word says nothing of it: neither an ending, a step, a route nor a point of a review that names it is taken for one that is there', () => {
  const undeclared = read(changed((m) => { st(m, 'flow-burn').on = { ok: WORD }; }));
  expect(undeclared.problems.filter((problem) => problem.severity === 'error').map((problem) => problem.rule)).toEqual(['route-target']);
  expect(read(changed((m) => { st(m, 'flow-pay').id = WORD; })).problems.filter((problem) => problem.rule === 'step-id')).toEqual([]);
  expect(steps(changed(() => undefined)).length).toBe(6);
});
