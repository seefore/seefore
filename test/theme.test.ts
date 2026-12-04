// The theme, src/ui/parts/theme.css, is the one place where a value of the look is written: a
// colour, a size or a weight of type, a corner, a space, a shadow, a blur, how far a thing is
// dimmed, the time and the curve of a movement. Every other style file under src/ui, and every
// .tsx file there, takes such a value by its name, as var(--name). This test names the file and
// the line where one is written raw.
//
// What it lets pass, and why:
// - the keywords that are no value of their own: transparent, currentColor, inherit, initial,
//   unset, revert, none and auto; bolder and lighter for a weight, larger and smaller for a size of
//   type, since each says "from the one around it";
// - 0, which needs no name, as a space, a corner or a time; and 0 and 1 as an opacity, which
//   dim nothing;
// - a number with no unit, such as the -1 or the 2 of a calc() built from names;
// - a colour-mix() of names, since its colours are names;
// - every property of the kinds that stay raw, because they are the shape of one part and not a
//   value of the theme: widths, heights and places (width, inset, top, a grid's columns), the
//   width of a border or of an icon's strokes, line-height, letter-spacing, z-index, a transform;
// - in a custom property set outside the theme, all but a colour: its name does not say its kind,
//   and a width such as the sidebar's is set that way;
// - the faces of the fonts, src/ui/parts/fonts.css: a weight there says which file a face is, and
//   gives nothing its look.
// In the code it reads the attributes that give a colour or the width of a line, a style={…},
// and any string that is a colour and nothing else. A number the code needs as a number, for the
// layout or for React Flow, is in no style and is not read.
//
// And the other way round: a name that a style file or the code takes, as var(--name), is one the
// theme has, or one a style file sets for itself, as a tile sets its tone. A name the theme lost,
// or one misspelt, would give nothing, and nothing would say so.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const UI = fileURLToPath(new URL('../src/ui', import.meta.url));
const THEME = join(UI, 'parts', 'theme.css');
/** The faces of the fonts the page ships: which file is which weight. */
const FONTS = join(UI, 'parts', 'fonts.css');

/** Every file under src/ui whose name ends so. */
const filesEnding = (end: string): string[] =>
  readdirSync(UI, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(end))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

// ---- what a raw value looks like

const COLOUR_FUNCTION = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
/** The named colours of CSS. */
const NAMED_COLOURS = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet
  brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue
  darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange
  darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise
  darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen
  fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred
  indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen
  lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
  maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue
  mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin
  navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
  paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
  rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
  slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white
  whitesmoke yellow yellowgreen`.split(/\s+/),
);
/** A colour written raw: in a function, as hex or by its name. */
const hasColour = (text: string): boolean =>
  COLOUR_FUNCTION.test(text) || (text.replace(/(['"]).*?\1/g, '').match(/[a-z]+/gi) ?? []).some((word) => NAMED_COLOURS.has(word.toLowerCase()));
/** A length: a number with a unit, but zero. */
const hasLength = (text: string): boolean => (text.match(/-?\d*\.?\d+(?:[a-z]+|%)/gi) ?? []).some((length) => !/^-?0*\.?0+[a-z%]*$/i.test(length));
/** What is left of a value when its names, its keywords and !important are taken out. */
const rest = (value: string, keywords: string[] = []): string => {
  let left = value.replace(/!important/i, ' ');
  // A name, and a name with a fallback that is itself a name: var(--a), var(--a, var(--b)).
  for (let before = ''; before !== left; ) [before, left] = [left, left.replace(/var\(\s*--[\w-]+\s*(?:,\s*)?\)/g, ' ')];
  const words = ['inherit', 'initial', 'unset', 'revert', 'none', ...keywords];
  return left
    .split(/\s+/)
    .filter((word) => word !== '' && !words.includes(word.toLowerCase()))
    .join(' ');
};

// ---- the rules for the style files: for each kind of value, the properties that hold it

const SPACE = /^(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?$|^(?:gap|row-gap|column-gap|grid-gap|grid-row-gap|grid-column-gap)$/;
const CORNER = /^border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius$/;
const MOVEMENT = /^(?:transition|animation)(?:-(?:duration|delay|timing-function))?$/;
const CURVE = /\b(?:ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)\b|\b(?:cubic-bezier|steps|linear)\(/i;

/** What is raw in one declaration of a style file, as words for the message; none if nothing is. */
function rawInDeclaration(property: string, value: string): string[] {
  const found: string[] = [];
  const left = rest(value);
  if (hasColour(left)) found.push('a colour');
  if (property.startsWith('--')) return found;
  const plain = property.replace(/^-(?:webkit|moz)-/, '');
  if (plain === 'font-size' && rest(value, ['larger', 'smaller']) !== '') found.push('a size of type');
  if (plain === 'font-weight' && rest(value, ['bolder', 'lighter']) !== '') found.push('a weight');
  if (plain === 'font' && /\d/.test(left)) found.push('a size or a weight of type');
  if (CORNER.test(plain) && hasLength(left)) found.push('a corner');
  if (SPACE.test(plain) && hasLength(left)) found.push('a space');
  if (/^(?:box-shadow|text-shadow|filter|backdrop-filter)$/.test(plain) && left.replace(/,/g, '').trim() !== '') found.push('a shadow or a blur');
  if (plain === 'opacity' && !/^(?:|0|1|0%|100%)$/.test(left)) found.push('a dimming');
  if (MOVEMENT.test(plain) && ((left.match(/\d*\.?\d+m?s\b/g) ?? []).some((time) => !/^0+m?s$/.test(time)) || CURVE.test(left))) found.push('a time or a curve');
  return found;
}

/** Each declaration of a style file, with the line it starts on. Comments are blanked first. */
function declarations(text: string): { line: number; property: string; value: string }[] {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  const found: { line: number; property: string; value: string }[] = [];
  let start = 0;
  for (let at = 0; at < bare.length; at++) {
    const char = bare[at];
    if (char === '{') start = at + 1;
    else if (char === ';' || char === '}') {
      const text = bare.slice(start, at);
      const colon = text.indexOf(':');
      if (colon > 0) {
        const lead = text.length - text.trimStart().length;
        found.push({ line: bare.slice(0, start + lead).split('\n').length, property: text.slice(0, colon).trim().toLowerCase(), value: text.slice(colon + 1).trim() });
      }
      start = at + 1;
    }
  }
  return found;
}

/** Every raw value in the style files but the theme, as `file:line: what, in property: value`. */
function rawInStyles(): string[] {
  const found: string[] = [];
  for (const file of filesEnding('.css')) {
    if (file === THEME || file === FONTS) continue;
    for (const { line, property, value } of declarations(readFileSync(file, 'utf8')))
      for (const what of rawInDeclaration(property, value)) found.push(`${relative(UI, file)}:${line}: ${what}, in ${property}: ${value.replace(/\s+/g, ' ')}`);
  }
  return found;
}

// ---- the rules for the code

/** The attributes that give a colour or the width of a line. */
const ATTRIBUTE = /\b(fill|stroke|color|stopColor|floodColor|lightingColor|strokeWidth|opacity|fillOpacity|strokeOpacity)=(?:"([^"]*)"|'([^']*)'|\{([^{}]*)\})/g;
/** The keys of a style that hold a value of the theme. */
const STYLE_KEY =
  /\b(color|background\w*|border\w*|outline\w*|fill|stroke\w*|caretColor|textDecorationColor|fontSize|fontWeight|padding\w*|margin\w*|gap|rowGap|columnGap|boxShadow|textShadow|filter|backdropFilter|opacity|transition\w*|animation\w*)\s*:\s*((?:\$\{[^}]*\}|[^,}])+)/g;
/** A value written in the code is raw if a number or a colour is left once its names are out. */
const rawInCode = (key: string, value: string): boolean => {
  const left = value.replace(/\$\{[^}]*\}/g, ' ').replace(/var\(\s*--[\w-]+\s*\)/g, ' ');
  const numbers = (left.match(/\d*\.?\d+/g) ?? []).filter((number) => !(number === '0' || (/opacity/i.test(key) && number === '1')));
  return numbers.length > 0 || hasColour(left.replace(/^['"`]|['"`]$/g, ''));
};
/** The text of each style={…} and style: {…}, from its brace to the one that closes it. */
function styles(text: string): { at: number; body: string }[] {
  const found: { at: number; body: string }[] = [];
  for (const match of text.matchAll(/\bstyle(?:=\{|:\s*\{)/g)) {
    let depth = 0;
    const open = text.indexOf('{', match.index);
    for (let at = open; at < text.length; at++) {
      if (text[at] === '{') depth++;
      else if (text[at] === '}' && --depth === 0) {
        found.push({ at: open, body: text.slice(open, at + 1) });
        break;
      }
    }
  }
  return found;
}

/** Every raw value in the .tsx files under src/ui, as `file:line: what, in text`. */
function rawInTsx(): string[] {
  const found: string[] = [];
  for (const file of filesEnding('.tsx')) {
    const text = readFileSync(file, 'utf8');
    const lineOf = (at: number) => text.slice(0, at).split('\n').length;
    const say = (at: number, what: string, written: string) => found.push(`${relative(UI, file)}:${lineOf(at)}: ${what}, in ${written.replace(/\s+/g, ' ')}`);
    // A string that is a colour and nothing else, wherever it stands.
    for (const match of text.matchAll(/(['"`])([^'"`\n]*)\1/g)) {
      const words = (match[2] ?? '').trim();
      if (COLOUR_FUNCTION.test(words) ? /^(?:#[0-9a-f]{3,8}|[a-z]+\(.*\))$/i.test(words) : NAMED_COLOURS.has(words.toLowerCase())) say(match.index, 'a colour', match[0]);
    }
    for (const match of text.matchAll(ATTRIBUTE)) {
      const [written, key = '', double, single, braces] = match;
      const value = double ?? single ?? braces ?? '';
      // An expression is read only when it is a number or a string; a variable says nothing here.
      if (braces !== undefined && !/^\s*(?:-?\d*\.?\d+|(['"`]).*\1)\s*$/.test(braces)) continue;
      if (rawInCode(key, value)) say(match.index, 'a colour or a width of a line', written);
    }
    for (const style of styles(text))
      for (const match of style.body.matchAll(STYLE_KEY)) {
        const [written, key = '', value = ''] = match;
        if (rawInCode(key, value)) say(style.at + match.index, 'a value of the theme', written);
      }
  }
  return found;
}

test('the style files take every colour, size, weight, corner, space, shadow, dimming and movement by its name', () => {
  expect(rawInStyles()).toEqual([]);
});

test('the code of the page writes no colour, width of a line or other value of the theme raw', () => {
  expect(rawInTsx()).toEqual([]);
});

// ---- the names that are taken

/** The names a style file sets: every custom property it declares. */
const namesSetIn = (file: string): string[] => declarations(readFileSync(file, 'utf8')).flatMap(({ property }) => (property.startsWith('--') ? [property] : []));

/** Each name taken as var(--name) under src/ui that neither the theme nor any style file sets, with its file and line. */
function namesNoOneSets(): string[] {
  const set = new Set(filesEnding('.css').flatMap(namesSetIn));
  const found: string[] = [];
  for (const file of [...filesEnding('.css'), ...filesEnding('.tsx'), ...filesEnding('.ts')])
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((text, index) => {
        for (const [, name] of text.matchAll(/var\(\s*(--[\w-]+)/g)) if (name !== undefined && !set.has(name)) found.push(`${relative(UI, file)}:${index + 1}: ${name}`);
      });
  return found;
}

test('every name that is taken is one the theme has, or one a style file sets for itself', () => {
  expect(namesSetIn(THEME).length).toBeGreaterThan(100);
  expect(namesNoOneSets()).toEqual([]);
});
