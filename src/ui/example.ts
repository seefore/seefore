// Each standalone page imports only its own example. Vite resolves the paths relative to
// the model folder given as the glob's base.
//
// The tests import this file, and the server's type check reads them, with the types of Node
// alone: the line below gives it those of Vite too, for `import.meta.glob`.
/// <reference types="vite/client" />
import type { SourceFile } from '../model/read.ts';

/** Read the glob's ./ paths in the same order and form as the command reads a model folder. */
export function exampleFiles(sources: Record<string, string>): readonly SourceFile[] {
  return Object.keys(sources).sort().map((path) => ({ path: path.slice(2), text: sources[path] }));
}
