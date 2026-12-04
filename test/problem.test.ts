// The nearest id, for a message that names one that is no record: an id whose length alone puts it
// too far is not read, and the answer is the one that reading every id gives.
import { expect, test } from 'vitest';
import { nearest } from '../src/model/problem.ts';
import { goldenModel } from './golden.ts';

/** How many letters must change to make one text the other, the plain way. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min((row[j] as number) + 1, (next[j - 1] as number) + 1, (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] as number;
}
/** The first id within the reach of a message: a quarter of the letters, two at least. */
function plain(id: string, ids: readonly string[]): string | undefined {
  let best: string | undefined;
  let least = Math.max(2, Math.floor(id.length / 4)) + 1;
  for (const other of ids) if (distance(id, other) < least) [best, least] = [other, distance(id, other)];
  return best;
}

test('the nearest id is the one that reading every id gives: for an id with a letter wrong, one cut short, one made longer, and one that is near none', () => {
  const ids = Object.keys(goldenModel());
  const asked = ids.flatMap((id) => [id.replace(/[aeiou]/, 'x'), id.slice(0, -2), id.slice(2), `${id}-again`, `${id}-and-much-more-than-that`, id.split('').reverse().join('')]);
  expect(asked.filter((id) => plain(id, ids) !== undefined).length).toBeGreaterThan(ids.length);
  expect(asked.filter((id) => plain(id, ids) === undefined).length).toBeGreaterThan(ids.length);
  for (const id of asked) expect(nearest(id, ids), id).toBe(plain(id, ids));
  expect(nearest('app-gatewey', ids)).toBe('app-gateway');
  expect(nearest('app-gateway-and-much-more-than-that', ids)).toBeUndefined();
});
