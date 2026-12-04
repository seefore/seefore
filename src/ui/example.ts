// The example model of the repository, examples/city-rides, as its files are on disk when a page
// is built: for the two builds that show a model with no command behind them, the live demo,
// src/ui/live, which shows it as it is, and the demo of the parts, src/ui/demo, which lays faults
// over it. The page the command serves reads none of this.
//
// The tests import this file, and the server's type check reads them, with the types of Node
// alone: the line below gives it those of Vite too, for `import.meta.glob`.
/// <reference types="vite/client" />
import type { ModelAnswer } from '../model/answer.ts';
import { readModel } from '../model/read.ts';
import type { SourceFile } from '../model/read.ts';

/** Where the example is, from here. */
const FOLDER = '../../examples/city-rides/';
/** The files of the example, by their path from here, each as its text. */
const ON_DISK = import.meta.glob<string>('../../examples/city-rides/**/*.yaml', { query: '?raw', import: 'default', eager: true });

/** The files of the example, as a model folder holds them, in the order of their paths. */
export const EXAMPLE_FILES: readonly SourceFile[] = Object.entries(ON_DISK)
  .map(([path, text]): SourceFile => ({ path: path.slice(FOLDER.length), text }))
  .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

/** What the page would get from `/api/model` for some files of a model in the example's folder, read here in the browser. */
export const answerOf = (files: readonly SourceFile[]): ModelAnswer => ({ ...readModel(files), folder: 'city-rides' });
