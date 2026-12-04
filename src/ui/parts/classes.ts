// The one helper the parts share: their class names, joined.

/** Class names joined by spaces, those that are not there left out. */
export function join(...names: (string | false | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
