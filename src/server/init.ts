import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { MarkerSchema, NAME_MAX } from '../model/records.ts';
import { parseText } from '../model/yaml.ts';
import type { Io } from './command.ts';

/** The folder of the model when `seefore init` is given none. */
export const ARCHITECTURE = 'architecture';

const NO_NAME = 'give the model a name, as in seefore init --name=Shop, or --name="Corner shop" for one with a space';

/** What `seefore init` was asked to do: the model's folder, as given, and its name. */
export type InitOptions = { dir: string; name?: string };

/** Reads the options of `seefore init`, the verb among them, or says what is wrong with them. */
export function readInitOptions(args: readonly string[]): InitOptions | { error: string } {
  const options: InitOptions = { dir: ARCHITECTURE };
  let verb = false;
  let dir = false;
  for (const arg of args) {
    if (arg === 'init' && !verb) verb = true;
    else if (arg.startsWith('--name=')) {
      const name = arg.slice('--name='.length);
      if (name !== '') options.name = name;
    } else if (arg.startsWith('--')) return { error: `"${arg}" does not go with "init"` };
    else if (dir) return { error: 'give one folder, as in seefore init architecture --name=Shop' };
    else {
      options.dir = arg;
      dir = true;
    }
  }
  return options;
}

/** The text of the marker. A name that YAML would read as something else, or not at all, is written in double quotes. */
export function markerText(name: string): string {
  const plain = `format: 3\nname: ${name}\n`;
  const doc = parseText(plain);
  if (doc.errors.length === 0 && doc.warnings.length === 0 && doc.get('name') === name) return plain;
  return `format: 3\nname: ${JSON.stringify(name)}\n`;
}

/** Starts a model by writing only `<dir>/seefore.yaml`. Refuses if the current or target folder already holds a model. */
export async function init(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  const options = readInitOptions(args);
  if ('error' in options) return fail(options.error);
  if (options.name === undefined) return fail(NO_NAME);
  const name = options.name;
  const held = MarkerSchema.safeParse({ format: 3, name });
  if (!held.success) {
    const issue = held.error.issues[0];
    const says = issue?.code === 'custom' ? issue.params?.['says'] : undefined;
    const why = issue === undefined || issue.code === 'too_big' ? `The name is longer than ${NAME_MAX} characters.` : typeof says === 'string' ? `\`name\` ${says}` : issue.message;
    return fail(`${why} Nothing is written.`);
  }

  const folder = resolve(cwd, options.dir);
  // The folder as the person reads it: from the current folder, with `/` between its parts.
  const shown = relative(cwd, folder).split(sep).join('/');
  const marker = shown === '' ? 'seefore.yaml' : `${shown}/seefore.yaml`;
  if (existsSync(join(cwd, 'seefore.yaml'))) return fail('this folder is a model already: it has seefore.yaml. Nothing is written.');
  if (existsSync(join(folder, 'seefore.yaml'))) return fail(`"${options.dir}" is a model already: it has seefore.yaml. Nothing is written.`);

  try {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'seefore.yaml'), markerText(name), { flag: 'wx' });
  } catch {
    return fail(`cannot write ${marker}. Nothing is written.`);
  }
  io.out(`Wrote ${marker}, the marker of the model "${name}".`);
  return 0;
}
