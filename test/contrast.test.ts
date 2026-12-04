// The contrast of the theme's inks on its fills, counted, not judged by eye: as WCAG counts it,
// from the values in src/ui/parts/theme.css. The theme writes the counts down under its colours;
// this test holds what is written there to the values, and each count to its floor:
//
// - 4.5 to one for words, at every size;
// - 3 to one for what is no word and still says something: the tile of a kind or of a state, a
//   line of the diagram, the border of a box in the colour of its kind, the ring of the focus.
//
// Three counts are under their floor, and the theme says why. The quiet ink on the selected fill:
// no part puts it there, a second line takes the body ink on that fill. The ink of what cannot be
// used, is not lit or is not reached: under 4.5 by decision, never under 3, and at rest only. A
// line of the diagram that is not lit: under 3 by decision.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const THEME = readFileSync(fileURLToPath(new URL('../src/ui/parts/theme.css', import.meta.url)), 'utf8');

/** The values of the theme by their names, as they are written. */
const VALUES = new Map([...THEME.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((found) => [found[1] as string, (found[2] as string).trim()]));

type Colour = { r: number; g: number; b: number; a: number };

/** The colour a name of the theme gives: a name that takes another is followed to it. */
function colourOf(name: string): Colour {
  const value = VALUES.get(name);
  if (value === undefined) throw new Error(`The theme has no ${name}.`);
  const other = /^var\((--[\w-]+)\)$/.exec(value);
  if (other !== null) return colourOf(other[1] as string);
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex !== null) {
    // Three digits are six, each said twice.
    const digits = (hex[1] as string).length === 3 ? [...(hex[1] as string)].map((digit) => digit + digit).join('') : (hex[1] as string);
    return { r: parseInt(digits.slice(0, 2), 16), g: parseInt(digits.slice(2, 4), 16), b: parseInt(digits.slice(4, 6), 16), a: 1 };
  }
  const parts = /^rgba?\(([^)]+)\)$/.exec(value)?.[1]?.split(',').map((part) => Number(part.trim()));
  if (parts === undefined || parts.length < 3 || parts.some(Number.isNaN)) throw new Error(`${name} is no colour this test can read: ${value}`);
  return { r: parts[0] as number, g: parts[1] as number, b: parts[2] as number, a: parts[3] ?? 1 };
}

/** One colour laid over another that is solid. */
const over = (top: Colour, under: Colour): Colour => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });

/** How light a solid colour is, from 0 to 1, as WCAG counts it. */
function lightness({ r, g, b }: Colour): number {
  const part = (channel: number) => (channel / 255 <= 0.03928 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
}

/** The contrast of two solid colours, from 1 to 21. */
function contrast(one: Colour, other: Colour): number {
  const [light, dark] = [lightness(one), lightness(other)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The six fills, in the order the theme counts on them. */
const FILLS = ['--surface-page', '--surface-canvas', '--surface-panel', '--surface-raised', '--surface-hover', '--surface-selected'] as const;
const [PAGE, CANVAS, PANEL, RAISED, HOVER] = FILLS;

/** The contrast of an ink on each of the six fills. */
const counts = (ink: string): number[] => FILLS.map((fill) => contrast(colourOf(ink), colourOf(fill)));
/** The contrast of an ink on the fills named. */
const on = (ink: string, fills: readonly string[]): { fill: string; count: number }[] => fills.map((fill) => ({ fill, count: contrast(colourOf(ink), colourOf(fill)) }));
/** The least of some counts, with where it is, for a test to say. */
const least = (found: readonly { fill: string; count: number }[]) => found.reduce((low, each) => (each.count < low.count ? each : low));

const WORDS = 4.5;
const MARK = 3;

test('the counts the theme writes under its colours are those of its values', () => {
  const written = [...THEME.matchAll(/^[ \t]+(--[\w-]+)((?:[ \t]+\d+\.\d){6})(?:[ \t]+\S.*)?$/gm)].map((line) => ({ ink: line[1] as string, counts: (line[2] as string).trim().split(/\s+/) }));
  expect(written.map((row) => row.ink)).toEqual([
    '--text-strong',
    '--text-body',
    '--text-quiet',
    '--text-disabled',
    '--info',
    '--success',
    '--warning',
    '--caution',
    '--danger',
    '--kind-people',
    '--kind-systems',
    '--kind-apps',
    '--kind-stores',
    '--kind-components',
    '--graph-edge',
    '--graph-edge-unlit',
    '--focus-ring',
  ]);
  for (const row of written) expect(`${row.ink} ${row.counts.join(' ')}`).toBe(`${row.ink} ${counts(row.ink).map((count) => count.toFixed(1)).join(' ')}`);
});

test('words: the strong and the body ink and the five tones stand at 4.5 to one or more on every fill, and the quiet ink on every fill but the selected', () => {
  for (const ink of ['--text-strong', '--text-body', '--info', '--success', '--warning', '--caution', '--danger']) expect(least(on(ink, FILLS)).count, ink).toBeGreaterThanOrEqual(WORDS);
  expect(least(on('--text-quiet', [PAGE, CANVAS, PANEL, RAISED, HOVER])).count).toBeGreaterThanOrEqual(WORDS);
  // The pair no part uses: where the quiet ink would stand on the selected fill, the body ink does.
  expect(contrast(colourOf('--text-quiet'), colourOf('--surface-selected'))).toBeLessThan(WORDS);
});

test('what cannot be used, is not lit or is not reached: under 4.5 by decision, and never under 3 where it stands, which is at rest', () => {
  const found = on('--text-disabled', [PAGE, CANVAS, PANEL, RAISED]);
  expect(least(found).count).toBeGreaterThanOrEqual(MARK);
  expect(found.every((each) => each.count < WORDS)).toBe(true);
  // Under the pointer it would be under 3: such a thing takes the quiet ink there.
  expect(contrast(colourOf('--text-disabled'), colourOf(HOVER))).toBeLessThan(MARK);
  expect(contrast(colourOf('--text-quiet'), colourOf(HOVER))).toBeGreaterThanOrEqual(WORDS);
});

test('marks: the colour of each kind, a line of the diagram and the ring of the focus stand at 3 to one or more on every fill', () => {
  for (const ink of ['--kind-people', '--kind-systems', '--kind-apps', '--kind-stores', '--kind-components', '--graph-edge', '--focus-ring', '--current']) expect(least(on(ink, FILLS)).count, ink).toBeGreaterThanOrEqual(MARK);
});

test('a tile: the ink of a tone, of a kind and of no colour stands at 3 to one or more on its own tint, on a panel, on what is raised and under the pointer', () => {
  const tiles: readonly { ink: string; tint: Colour }[] = [
    ...['info', 'success', 'warning', 'caution', 'danger'].map((tone) => ({ ink: `--${tone}`, tint: colourOf(`--${tone}-tint`) })),
    // The tint of a kind is its own colour at 16 in a hundred, as tiles.css mixes it.
    ...['people', 'systems', 'apps', 'stores', 'components'].map((kind) => ({ ink: `--kind-${kind}`, tint: { ...colourOf(`--kind-${kind}`), a: 0.16 } })),
    { ink: '--neutral-ink', tint: colourOf('--neutral-tint') },
  ];
  for (const { ink, tint } of tiles) for (const fill of [PANEL, RAISED, HOVER]) expect(contrast(colourOf(ink), over(tint, colourOf(fill))), `${ink} on its tint over ${fill}`).toBeGreaterThanOrEqual(MARK);
});

test('a line that is not lit is under 3 to one by decision, and still more than the fade it took the place of, which left 1.5', () => {
  const count = contrast(colourOf('--graph-edge-unlit'), colourOf(CANVAS));
  expect(count).toBeLessThan(MARK);
  expect(count).toBeGreaterThan(1.5);
  // A line that is lit stands well clear of it.
  expect(contrast(colourOf('--graph-edge'), colourOf(CANVAS)) - count).toBeGreaterThan(2);
});

test('where you are: what stands on white is read', () => {
  expect(contrast(colourOf('--on-current'), colourOf('--current'))).toBeGreaterThanOrEqual(WORDS);
});
