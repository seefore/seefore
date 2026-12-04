import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Example, Gallery, Group } from './gallery.tsx';

/** A named value of the theme, as the document has it now. */
type Named = { name: string; value: string };

/**
 * Every custom property that a rule for `:root` sets, in the order of the style sheets, once each,
 * with its value now; but those the build's minifier adds, which are none of the theme's.
 */
function namedValues(): Named[] {
  const names = new Set<string>();
  for (const sheet of document.styleSheets)
    for (const rule of sheet.cssRules)
      if (rule instanceof CSSStyleRule && rule.selectorText.split(',').some((selector) => selector.trim().startsWith(':root')))
        for (const name of rule.style) if (name.startsWith('--') && !name.startsWith('--lightningcss-')) names.add(name);
  const style = getComputedStyle(document.documentElement);
  return [...names].map((name) => ({ name, value: style.getPropertyValue(name).trim() }));
}

/** The line height that goes with a size of type: `--lh-body` with `--fs-body`. */
const lineOf = (name: string): string => name.replace('--fs-', '--lh-');
const is = (pattern: RegExp) => (named: Named) => pattern.test(named.name);

/**
 * The kinds of named value, each drawn its own way. A value is of the first kind that takes it;
 * one that no other kind takes is told by its name and value alone, so that none is left out.
 */
const KINDS: readonly { title: string; takes: (named: Named) => boolean; draw: (name: string) => ReactNode }[] = [
  { title: 'Colours and fills', takes: ({ value }) => CSS.supports('color', value) || CSS.supports('background-image', value), draw: (name) => <span className="demo-swatch" style={{ background: `var(${name})` }} /> },
  { title: 'Sizes of type', takes: is(/^--fs-/), draw: (name) => <p style={{ fontSize: `var(${name})`, lineHeight: `var(${lineOf(name)})` }}>Ask for a ride</p> },
  { title: 'Weights of type', takes: is(/^--fw-/), draw: (name) => <p style={{ fontWeight: `var(${name})` }}>Ask for a ride</p> },
  { title: 'Fonts', takes: is(/^--font-/), draw: (name) => <p style={{ fontFamily: `var(${name})` }}>Hold the fare on the card</p> },
  { title: 'Spaces', takes: is(/^--(space|gap|indent)-/), draw: (name) => <span className="demo-space" style={{ width: `var(${name})` }} /> },
  { title: 'Corner radii', takes: is(/^--radius-/), draw: (name) => <span className="demo-shape" style={{ borderRadius: `var(${name})` }} /> },
  { title: 'Shadows', takes: is(/shadow|glow/), draw: (name) => <span className="demo-shape" style={{ boxShadow: `var(${name})` }} /> },
  { title: 'Dimming', takes: is(/^--opacity-/), draw: (name) => <span className="demo-shape" style={{ opacity: `var(${name})` }} /> },
  { title: 'Other values', takes: () => true, draw: () => null },
];

/** Every named value of the theme, read from the document as it runs, by kind. */
export function Foundations() {
  // While `npm run demo` runs, an edit of a style file is put in at once: the values are read again then.
  const [edits, setEdits] = useState(0);
  useEffect(() => {
    const edited = () => setEdits((count) => count + 1);
    import.meta.hot?.on('vite:afterUpdate', edited);
    return () => import.meta.hot?.off('vite:afterUpdate', edited);
  }, []);
  const values = useMemo(namedValues, [edits]);
  const all = new Map(values.map(({ name, value }) => [name, value]));
  // A line height is told with its size of type, not on its own.
  const shown = values.filter(({ name }) => !(name.startsWith('--lh-') && all.has(name.replace('--lh-', '--fs-'))));
  return (
    <Gallery title="Theme">
      {KINDS.map((kind) => {
        const these = shown.filter((named) => KINDS.find((each) => each.takes(named)) === kind);
        if (these.length === 0) return null;
        return (
          <Group key={kind.title} title={kind.title}>
            {these.map(({ name, value }) => {
              const line = name.startsWith('--fs-') ? all.get(lineOf(name)) : undefined;
              return (
                <Example key={name} name={line !== undefined ? `${name}, ${lineOf(name)}` : name}>
                  {kind.draw(name)}
                  <code className="demo-value">{line !== undefined ? `${value} / ${line}` : value}</code>
                </Example>
              );
            })}
          </Group>
        );
      })}
    </Gallery>
  );
}
