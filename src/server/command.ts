import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { ModelAnswer, ModelRead, ModelRecord, Problem } from '../model/answer.ts';
import { fileURLToPath } from 'node:url';
import { asItWouldBe } from '../model/diff.ts';
import { applyChange } from '../model/apply.ts';
import { answerOf, isTaken, notRecords } from '../model/exported.ts';
import { ofModel } from '../model/folders.ts';
import { markerFault } from '../model/read.ts';
import { list as named, quote, some } from '../model/problem.ts';
import { seenInWholeWalk } from '../model/judge.ts';
import { guideText } from '../model/guide.ts';
import { listLines, listed, selectChange } from '../model/list.ts';
import { trace } from '../model/trace.ts';
import type { Selectors } from '../model/trace.ts';
import { removeRecords } from '../model/remove.ts';
import { readRenames, renameRecords } from '../model/rename.ts';
import type { Rename, RenameAccount } from '../model/rename.ts';
import { withModelLock, blockedWrites, newOfRename, readFolder, readForExport, readTexts, removeFiles, writeApplied, writeRenamed } from './files.ts';
import { TEMPLATE, fillTemplate, snapshotOf, writePage } from './export.ts';
import { HOST, startServer } from './server.ts';
import { focusOf, atReview, previewOf, scenarioEdits, walkLines, walkReport } from './report.ts';
import { traceLines } from './trace.ts';
import { ARCHITECTURE, init } from './init.ts';

/** What the command was asked to do. */
export type Options = { server: boolean; check: boolean; json: boolean; open: boolean; workdir: string; scenario?: string; change?: string; against?: string; port: number; failOn: 'error' | 'warning'; allowReview: boolean };

/** Where the command writes its lines. */
export type Io = { out: (line: string) => void; err: (line: string) => void };

/** The port when none is given. A fixed one lets `npm run dev` find the command. */
export const PORT = 4400;

/** The built page, found from this file, so that the command works from any folder. */
const PAGE = fileURLToPath(new URL('../../dist/ui/', import.meta.url));

/** The recipes: common situations written in the format, each a model of its own. The skills take them as their examples. */
const RECIPES = fileURLToPath(new URL('../../recipes/', import.meta.url));

const USAGE = 'run it as "seefore <verb> [<options>]", the verb one of init, check, trace, list, guide, apply, rename, remove, export and --server; see seefore --help';

const APPLY_USAGE = 'run it as "seefore apply <change> [--workdir=<dir>] [--dry-run]"';

const EXPORT_USAGE = 'run it as "seefore export [-o <file>] [--workdir=<dir>] [--no-changes] [--force]"';

const RENAME_USAGE = 'run it as "seefore rename <old> <new> [--workdir=<dir>] [--dry-run]" or "seefore rename --list=<file> [--workdir=<dir>] [--dry-run]"';

/**
 * The model's folder, for every verb that reads one: the folder given with `--workdir`; else the
 * current folder when it holds seefore.yaml; else `architecture/` in it when that holds one; else
 * the same asked of the folder above, and of each above that, so that the model is found from a
 * folder below the repository's top, and from one of its own; else the current folder, which the
 * verb then says is not a model. It looks no further up than the top of a repository, the folder
 * that holds `.git`: a model above that is another's, and would be taken without a word.
 */
export function findModel(cwd: string, workdir?: string): string {
  if (workdir !== undefined) return workdir;
  for (let folder = cwd; ; folder = dirname(folder)) {
    if (existsSync(join(folder, 'seefore.yaml'))) return folder;
    const architecture = join(folder, ARCHITECTURE);
    if (existsSync(join(architecture, 'seefore.yaml'))) return architecture;
    if (existsSync(join(folder, '.git')) || dirname(folder) === folder) return cwd;
  }
}

/**
 * The program that opens an address in a browser, and what it is given: the one `BROWSER` names,
 * where it names one; else the one each system has for it.
 */
export function opener(address: string, platform: string, browser?: string): [string, ...string[]] {
  if (browser !== undefined && browser !== '') return [browser, address];
  if (platform === 'darwin') return ['open', address];
  // `start` takes its first quoted word for a title: an empty word is given, which Node writes as `""`, so that the address is not taken for it.
  if (platform === 'win32') return ['cmd', '/c', 'start', '', address];
  return ['xdg-open', address];
}

/** A verb as `--help` says it: how it is called, what it does, and its options with a few words each. */
type Verb = { verb: string; call: string; what: string; options: readonly (readonly [string, string])[] };

const WORKDIR = ['--workdir=<dir>', 'The model\'s folder. Else the current folder when it holds seefore.yaml, else architecture/ in it, else the nearest folder above that has either, up to the top of the repository'] as const;

const VERBS: readonly Verb[] = [
  {
    verb: 'init',
    call: 'seefore init [<dir>] --name=<name>',
    what: 'Starts a model by writing only seefore.yaml in the model folder',
    options: [
      ['<dir>', 'The model\'s folder, made when it is not there; architecture when left out'],
      ['--name=<name>', 'The name of the model, needed: one line of 1 to 100 characters'],
    ],
  },
  {
    verb: 'check',
    call: 'seefore check [--workdir=<dir>] [--change=<id> | --against=<dir>] [--scenario=<id>] [--json] [--fail-on=<severity>] [--allow-review]',
    what: 'Checks the model and lists each problem with its mend. Exits with 1 on errors or when a journey in the base model or selected preview ends at review',
    options: [
      WORKDIR,
      ['--change=<id>', 'Preview one open change without applying it. Show scenario endings, walk sizes and each rule’s verdict. Use a bare ID such as change-late-cancel-fee'],
      ['--scenario=<id>', 'Show rule observations from one visible root. Global checks, blockers and exit status still apply'],
      ['--against=<dir>', 'Compare the base model with an earlier folder containing seefore.yaml. Warn about lost starts, guards, exits, checks, operations and outcomes, added request Data and changed rules'],
      ['--json', 'Report problems and counts, journeys at review, endings, walk sizes and rule verdicts on one line. The base report includes coverage and open change previews'],
      ['--fail-on=<severity>', 'Use warning to fail on warnings too. Defaults to error'],
      ['--allow-review', 'Allow unfinished journeys in drafts. Errors still fail the check, as do warnings with --fail-on=warning'],
    ],
  },
  {
    verb: 'trace',
    call: 'seefore trace <scenario> [--change=<id>] [--ending=<id>] [--rule=<id>] [--via=<step|flow|callee>] [--case=<n> --took=<a.b.c>] [--json] [--workdir=<dir>]',
    what: 'Follow one journey and show its facts, operations, rule checks, viewer link and review evidence',
    options: [
      ['<scenario>', 'A visible scenario ID such as scenario-cancel-a-ride'],
      ['--change=<id>', 'Inspect the model with just this open change'],
      ['--ending=<id>', 'Reach this ending of the root scenario, including review'],
      ['--rule=<id>', 'Find a break of this place, state or end rule on the same path'],
      ['--via=<step|flow|callee>', 'Enter this expanded step, flow or called scenario. Skips do not count'],
      ['--case=<n>', 'Replay starting case n, counted from 1. Requires --took'],
      ['--took=<a.b.c>', 'Take exactly these outcomes in order. Use --took= for no choices. Requires --case'],
      ['--json', 'Print one JSON result. Copy its show object into a review point'],
      WORKDIR,
    ],
  },
  {
    verb: 'list',
    call: 'seefore list [<folder>...] [--near=<id>] [--change=<id>] [--json] [--workdir=<dir>]',
    what: 'One line a record: its path, its name, what it is in or its two ends, and its kind',
    options: [
      ['<folder>...', 'The records of those folders alone'],
      ['changes', "One line a change: its path, its name, who is next and its mark, for a review's `read`"],
      ['--near=<id>', 'The record, each record it names and each that names it'],
      ['--change=<id>', 'The model as it would be with the change: + adds, ~ updates, - removes'],
      ['--json', 'One line of JSON in place of the lines: the same records, each whole, with its kind, its id, its file and what it holds; and the files not listed for an error'],
      WORKDIR,
    ],
  },
  {
    verb: 'guide',
    call: 'seefore guide [<topic> | recipes | <recipe>]',
    what: 'The words of the format for a folder or a skill: its keys, limits and one example; or the recipes',
    options: [
      ['<topic>', 'A folder, as apps, or a skill, as model. With none, the topics, a line each'],
      ['recipes', 'The recipes, common modelling patterns and the limits of a walk'],
      ['<recipe>', 'One recipe whole, by its name, as a-lost-reply'],
    ],
  },
  {
    verb: 'apply',
    call: 'seefore apply <change> [--workdir=<dir>] [--dry-run]',
    what: "Lays a change onto the model's files and marks it applied. Refuses errors on the change, missing or stale base marks and newly unfinished paths",
    options: [
      ['<change>', 'The id of the change: the name of its file in changes/'],
      WORKDIR,
      ['--dry-run', 'Prints what it would do and writes nothing'],
    ],
  },
  {
    verb: 'rename',
    call: 'seefore rename (<old> <new> | --list=<file>) [--workdir=<dir>] [--dry-run]',
    what: 'Renames records within their existing folder and rewrites references to them',
    options: [
      ['<old> <new>', 'The id a record has and the id it gets'],
      ['--list=<file>', 'A file of such pairs, a pair a line, in place of <old> <new>'],
      WORKDIR,
      ['--dry-run', 'Prints what it would do and writes nothing'],
    ],
  },
  {
    verb: 'remove',
    call: 'seefore remove <id>... [--workdir=<dir>] [--dry-run]',
    what: 'Removes records, and refuses while another record names one of them',
    options: [
      ['<id>...', 'The records that go, each by its id, or by its folder and id, as stores/store-orders'],
      WORKDIR,
      ['--dry-run', 'Prints what it would do and removes nothing'],
    ],
  },
  {
    verb: 'export',
    call: 'seefore export [-o <file>] [--workdir=<dir>] [--no-changes] [--force]',
    what: 'Writes the model as one HTML file that opens in a browser with no server and no network. As in: seefore export -o architecture.html',
    options: [
      ['--out=<file>', 'The file to write, also as -o <file>: a name that ends in .html or .htm. Left out, the name of the model\'s folder with .html, in the current folder'],
      WORKDIR,
      ['--no-changes', 'Leaves the changes and their reviews out of the file'],
      ['--force', 'Replaces the file where it is there already; without it, a file that is there is kept and nothing is written'],
      ['What is shared', 'The file holds the text of seefore.yaml and of every file in the folders of the model, whether it reads as a record or not, without the words of comments. It holds the path alone of any other YAML file'],
    ],
  },
  {
    verb: '--server',
    call: 'seefore --server [--workdir=<dir>] [--port=<n>] [--open]',
    what: 'Shows the model as a page on this machine',
    options: [
      WORKDIR,
      ['--port=<n>', `The port it listens on; ${PORT} when left out, and with 0 any that is free`],
      ['--open', 'Opens the page in a browser once it is served: the browser of this machine, or the program BROWSER names'],
    ],
  },
];

/**
 * The options that take a value, each to its form in `--help`, as `--workdir` to `--workdir=<dir>`.
 * They are read from the help, where such an option is written with its `=`, so that the two cannot part.
 */
const VALUED = new Map(
  VERBS.flatMap((each) => each.options.map(([form]) => form))
    .filter((form) => /^--[a-z-]+=/.test(form))
    .map((form) => [form.slice(0, form.indexOf('=')), form]),
);

/**
 * The words of the command as every verb reads them: `-h` is `--help`, `-o` is `--out`, and an
 * option that takes a value given after a space, as `--workdir .`, is joined to it, as
 * `--workdir=.`. An option that takes no value never takes the word after it.
 */
function joinValues(args: readonly string[]): string[] | { error: string } {
  const joined: string[] = [];
  const seen = new Set<string>();
  for (let at = 0; at < args.length; at++) {
    const arg = args[at] === '-h' ? '--help' : args[at] === '-o' ? '--out' : (args[at] as string);
    const key = arg.split('=', 1)[0];
    if (VALUED.has(key)) {
      if (seen.has(key)) return { error: `give ${key} only once` };
      seen.add(key);
    }
    const form = VALUED.get(arg);
    if (form === undefined) {
      joined.push(arg);
      continue;
    }
    const value = args[at + 1];
    if (value === undefined || value.startsWith('--') || value === '-h') return { error: `give ${arg} a value, as in ${form}` };
    joined.push(`${arg}=${value}`);
    at++;
  }
  return joined;
}

/** Lines of two columns, the first padded so that the second starts at one place. */
function columns(rows: readonly (readonly [string, string])[]): string[] {
  const width = Math.max(...rows.map(([first]) => first.length));
  return rows.map(([first, second]) => `  ${first.padEnd(width)}  ${second}`);
}

/** What `--help` prints: with no verb, the verbs, a line each; with one, its options, a line each. A verb that is not there gives 1. */
function help(args: readonly string[], io: Io, fail: (message: string) => number): number {
  const asked = args.find((arg) => !arg.startsWith('--')) ?? (args.includes('--server') ? '--server' : undefined);
  if (asked === undefined) {
    io.out('Run it as "seefore <verb> [<options>]", the verb one of these:');
    for (const line of columns(VERBS.map((each) => [each.verb, each.what]))) io.out(line);
    io.out('"seefore <verb> --help" says the options of one.');
    io.out('"seefore --version" says which version of seefore this is.');
    return 0;
  }
  const verb = VERBS.find((each) => each.verb === asked);
  if (verb === undefined) return fail(`there is no verb "${asked}"; see seefore --help`);
  io.out(verb.call);
  io.out(`${verb.what}.`);
  for (const line of columns(verb.options)) io.out(line);
  if (asked === 'rename') {
    io.out('A connection ID follows a renamed endpoint when it contains its name as whole hyphen-separated words. An explicit connection pair in --list wins.');
    io.out('Preview with seefore rename component-dispatcher component-poster --dry-run. Only typed references change. Search prose and external links for the old ID, such as flow-take-order.');
  }
  if (asked === 'check') {
    io.out('JSON records counts all records read. recordCounts splits model, changes and reviews. list returns model records by default. A selected preview counts projected records.');
    io.out('held measures coverage. For example, held.facts = {"held":1,"of":2,"not":["data-order.status"]} means one of two assigned facts is tested and nothing tests data-order.status.');
    io.out('laid lists open changes checked separately. walks[id].configs counts distinct configurations visited for one root. review counts unfinished journeys. See spec/04-held.md and spec/05-reach.md.');
  }
  return 0;
}

/** What `seefore rename` was asked to do: the old id and the new, or a list of such lines in a file. */
export type RenameOptions = { workdir: string; dryRun: boolean; ids: string[]; list?: string };

/** Reads the options of `seefore rename`, the verb among them, or says what is wrong with them. */
export function readRenameOptions(args: readonly string[], cwd: string): RenameOptions | { error: string } {
  const options: RenameOptions = { workdir: cwd, dryRun: false, ids: [] };
  let verb = false;
  let workdir: string | undefined;
  for (const arg of args) {
    if (arg === 'rename' && !verb) verb = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg.startsWith('--workdir=')) {
      workdir = arg.slice('--workdir='.length);
      if (workdir === '') return { error: 'give a folder, as in --workdir=<dir>' };
    } else if (arg.startsWith('--list=')) {
      options.list = arg.slice('--list='.length);
      if (options.list === '') return { error: 'give a file, as in --list=<file>' };
    } else if (arg.startsWith('--')) return { error: `"${arg}" does not go with "rename"` };
    else options.ids.push(arg);
  }
  if (options.list !== undefined && options.ids.length > 0) return { error: 'give "<old> <new>" or "--list=<file>", not both' };
  if (options.list === undefined && options.ids.length !== 2) return { error: RENAME_USAGE };
  options.workdir = findModel(cwd, workdir);
  return options;
}

/** Reject paths and extensions here. Let the lookup explain typos and misnamed files. */
function changeOption(arg: string, previous?: string): { id: string } | { error: string } {
  if (previous !== undefined) return { error: 'give --change only once' };
  const id = arg.slice('--change='.length);
  return /^[^\s./\\]+$/.test(id) ? { id } : { error: 'give a bare change id, as in --change=change-late-cancel-fee' };
}

/** Reads the options, or says what is wrong with them. `cwd` is the folder without `--workdir`. */
export function readOptions(args: readonly string[], cwd: string): Options | { error: string } {
  const options: Options = { server: false, check: false, json: false, open: false, workdir: cwd, port: PORT, failOn: 'error', allowReview: false };
  let workdir: string | undefined;
  for (const arg of args) {
    if (arg === '--server') {
      options.server = true;
    } else if (arg === 'check') {
      options.check = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--allow-review') {
      options.allowReview = true;
    } else if (arg.startsWith('--change=')) {
      const change = changeOption(arg, options.change);
      if ('error' in change) return change;
      options.change = change.id;
    } else if (arg.startsWith('--scenario=')) {
      options.scenario = arg.slice('--scenario='.length);
      if (!options.scenario) return { error: 'give a visible scenario, as in --scenario=scenario-pay' };
    } else if (arg.startsWith('--against=')) {
      const folder = arg.slice('--against='.length);
      if (!folder) return { error: 'give a reference folder, as in --against=<dir>' };
      options.against = resolve(cwd, folder);
    } else if (arg === '--open') {
      options.open = true;
    } else if (arg.startsWith('--workdir=')) {
      workdir = arg.slice('--workdir='.length);
      if (workdir === '') return { error: 'give a folder, as in --workdir=<dir>' };
    } else if (arg.startsWith('--port=')) {
      const text = arg.slice('--port='.length);
      const port = Number(text);
      // 0 is any free port: the line that says the address says which was taken.
      if (!/^[0-9]+$/.test(text) || port > 65535) {
        return { error: `the port must be a number from 0 to 65535, not "${text}"` };
      }
      options.port = port;
    } else if (arg.startsWith('--fail-on=')) {
      const text = arg.slice('--fail-on='.length);
      if (text !== 'error' && text !== 'warning') return { error: `--fail-on must be error or warning, not "${text}"` };
      options.failOn = text;
    } else {
      return { error: `unknown option "${arg}"` };
    }
  }
  options.workdir = findModel(cwd, workdir);
  return options;
}

/**
 * Runs the command. It gives 1 when something is wrong, said in one line. Else it gives 0
 * once the server listens, and the server keeps running until the person stops it.
 */
export async function run(given: readonly string[], directory: string | (() => string), io: Io): Promise<number> {
  const fail = (message: string): number => {
    // A quoted argument or path can itself contain a line break.
    io.err(`seefore: ${message.replaceAll('\r', '\\r').replaceAll('\n', '\\n')}`);
    return 1;
  };
  const args = joinValues(given);
  if ('error' in args) return fail(args.error);
  if (args.includes('--help')) return help(args, io, fail);
  if (args.includes('--version')) {
    const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    io.out(`seefore ${version}`);
    return 0;
  }
  const verb = args.find((arg) => !arg.startsWith('--'));
  if (verb === 'guide') return guide(args, io, fail);
  if (verb && !verb.startsWith('-') && !VERBS.some(item => item.verb === verb))
    return fail(`unknown command "${verb}". ${verb === 'server' ? 'Use --server.' : 'Choose ' + VERBS.map(item => item.verb).join(', ') + '.'}`);

  // Absolute paths and commands without a model work even if the shell's
  // directory has disappeared. Never resolve a relative path against a fallback.
  const path = (key: string) => args.find(a => a.startsWith(key + '='))?.slice(key.length + 1);
  const target = verb === 'init' ? args.find(a => !a.startsWith('--') && a !== 'init') : path('--workdir');
  let cwd: string;
  try { cwd = typeof directory === 'string' ? directory : directory(); }
  catch {
    if (verb === 'init') return target && isAbsolute(target)
      ? init(args, undefined, io, fail)
      : fail('The current folder is unavailable. Change to an existing folder or give init an absolute target folder.');
    const out = path('--out');
    if (!target || !isAbsolute(target) || [path('--against'), path('--list'), out].some(p => p && !isAbsolute(p)) || (verb === 'export' && !out))
      return fail('The current folder is unavailable. Change to an existing folder or supply absolute paths with --workdir.');
    cwd = dirname(target);
  }
  if (verb === 'init') return init(args, cwd, io, fail);
  if (verb === 'rename') return rename(args, cwd, io, fail);
  if (verb === 'remove') return remove(args, cwd, io, fail);
  if (verb === 'apply') return apply(args, cwd, io, fail);
  if (verb === 'trace') return inspect(args, cwd, io, fail);
  if (verb === 'list') return list(args, cwd, io, fail);
  if (verb === 'export') return exportPage(args, cwd, io, fail);
  const options = readOptions(args, cwd);
  if ('error' in options) return fail(options.error);
  if (options.server === options.check) return fail(USAGE);
  if (options.json && !options.check) return fail('--json goes with "check", "trace" and "list"');
  if (options.failOn !== 'error' && !options.check) return fail('--fail-on goes with "check"');
  if (options.allowReview && !options.check) return fail('--allow-review goes with "check"');
  if (options.change && !options.check) return fail('--change goes with "check", "trace" and "list"');
  if (options.change && options.against) return fail('--change and --against cannot be used together. --against compares base models.');
  if (options.scenario && !options.check) return fail('--scenario goes with "check"');
  if (options.against && !options.check) return fail('--against goes with "check"');
  if (options.open && !options.server) return fail('--open goes with "--server"');

  let reference;
  if (options.against) {
    try {
      reference = { folder: options.against, files: await readTexts(options.against) };
    } catch (error) {
      return readFailure(io, options.json, error, options.against, true);
    }
  }
  let model: ModelAnswer;
  try {
    model = await readFolder(options.workdir, reference);
  } catch (error) {
    return readFailure(io, options.json, error, options.workdir);
  }
  if (!existsSync(join(options.workdir, 'seefore.yaml'))) return fail(`"${options.workdir}" is not a model: it has no seefore.yaml`);
  if (options.check) {
    // A bad marker leaves no records to select from. Report it in the requested output mode.
    if (!options.change || model.walks === undefined) return check(model, options, io);
    const selected = selectChange(model, options.change);
    if ('error' in selected) return fail(selected.error);
    return check(previewOf(model, selected.change), options, io, selected.change);
  }
  if (!existsSync(join(PAGE, 'index.html'))) return fail('the page is not built; run "npm run build"');

  let address: string;
  try {
    // With port 0 the system gives a free one: the address says the port that was taken.
    const server = await startServer(options.workdir, PAGE, options.port);
    address = `http://${HOST}:${(server.address() as AddressInfo).port}`;
  } catch (cause) {
    const code = cause instanceof Error && 'code' in cause ? cause.code : undefined;
    if (code === 'EADDRINUSE') return fail(`port ${options.port} is taken`);
    return fail(`cannot listen on port ${options.port}`);
  }
  io.out(`seefore: ${model.records.length} ${model.records.length === 1 ? 'record' : 'records'} read from ${options.workdir}`);
  if (model.problems.length) {
    const { errors, warnings, infos } = counts(model);
    io.out(`seefore: ${many(errors, 'error')}, ${many(warnings, 'warning')}, ${many(infos, 'info')}. Run "seefore check" for details.`);
  }
  io.out(`seefore: ${address}`);
  if (options.open) open(address, io);
  return 0;
}

/**
 * Opens an address in a browser, and leaves the browser to itself: it is not waited for, and goes
 * on when the command is stopped. Where the program that opens it is not there, or starts and ends
 * with a fault, as `xdg-open` does on a machine with no screen, one line says so, and the server
 * goes on. One that a signal ends says nothing: it was stopped, and did not fail.
 */
function open(address: string, io: Io): void {
  const [program, ...args] = opener(address, process.platform, process.env['BROWSER']);
  // Said once: a program that is not there may tell of it twice, as a fault and as an end.
  let said = false;
  const cannot = () => {
    if (!said) io.err(`seefore: cannot open a browser with "${program}"; open ${address} yourself`);
    said = true;
  };
  const child = spawn(program, args, { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', cannot);
  child.on('exit', (code) => {
    if (code !== null && code !== 0) cannot();
  });
  child.unref();
}

/** The pattern table has a header, a separator and one row per problem. Its last cell can link to any number of recipes. */
export function recipePatternLines(section: string): string[] {
  const rows = section.split('\n').filter((line) => line.trimStart().startsWith('|'));
  return rows.slice(2).map((row) => {
    const [, problem, approach, links = ''] = row.split('|').map((cell) => cell.trim());
    const names = [...links.matchAll(/\]\(([a-z0-9-]+)\.md\)/g)].map(([, name]) => name);
    return `- ${problem} — ${approach}${names.length ? ` (${names.join(', ')})` : ''}`;
  });
}

/**
 * Prints the words of the format for a folder or a skill, or the topics when none is named; with
 * `recipes`, the index with its patterns and limits, and with the name of one, that recipe whole. It reads no model.
 */
function guide(args: readonly string[], io: Io, fail: (message: string) => number): number {
  const rest = args.filter((arg) => arg !== 'guide');
  const option = rest.find((arg) => arg.startsWith('--'));
  if (option !== undefined) return fail(`unknown option "${option}"`);
  if (rest.length > 1) return fail('name one topic, as in "seefore guide apps"');
  // Sorted: a folder is read in the order its system keeps, and the nearest of two as near is the first.
  const recipes = existsSync(RECIPES) ? readdirSync(RECIPES).filter((name) => name.endsWith('.md') && name !== 'README.md').map((name) => name.slice(0, -'.md'.length)).sort() : [];
  if (rest[0] === 'recipes') {
    // Each recipe with what it shows, as the recipes' own index has it.
    const index = existsSync(join(RECIPES, 'README.md')) ? readFileSync(join(RECIPES, 'README.md'), 'utf8') : '';
    const shows = new Map([...index.matchAll(/^\| \[([a-z0-9-]+)\.md\]\([^)]*\) \| (.+?) \|$/gm)].map((row) => [row[1] as string, row[2] as string]));
    io.out('seefore guide <recipe>: a common situation written in the format, with what the check says of it.');
    io.out('');
    const assertions = index.match(/^In recipe tests, .+$/m);
    if (assertions) io.out(assertions[0]);
    const width = Math.max(...recipes.map((name) => name.length)) + 2;
    for (const name of [...recipes].sort((a, b) => [...shows.keys()].indexOf(a) - [...shows.keys()].indexOf(b) || (a < b ? -1 : 1))) io.out(`  ${name.padEnd(width)}${shows.get(name) ?? ''}`);
    // Summarize the modeling limits and include the application tests in full.
    const [patterns, limits] = index.split(/^## Said to be impossible, and how it is said$/m)[1]?.split(/^## What seefore leaves out$/m) ?? [];
    if (patterns && limits) {
      io.out('');
      io.out('Said to be impossible, and how it is said');
      for (const line of recipePatternLines(patterns)) io.out(line);
      io.out('');
      io.out('What seefore leaves out');
      for (const [, limit] of limits.matchAll(/^\*\*(.+?)\*\*.*$/gm)) io.out(`- ${limit}`);
      for (const section of limits.split(/^### (?=Test )/m).slice(1)) {
        io.out('');
        for (const line of section.trim().split('\n')) io.out(line);
      }
    }
    return 0;
  }
  const recipe = rest[0]?.replace(/\.md$/, '');
  if (recipe !== undefined && recipes.includes(recipe)) {
    for (const line of readFileSync(join(RECIPES, `${recipe}.md`), 'utf8').replace(/\n$/, '').split('\n')) io.out(line);
    return 0;
  }
  const said = guideText(rest[0], ['recipes', ...recipes]);
  if ('error' in said) return fail(said.error);
  for (const line of said.text.replace(/\n$/, '').split('\n')) io.out(line);
  return 0;
}

async function inspect(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  const selectors: Selectors = {};
  const options = new Set<string>();
  const words: string[] = [];
  let workdir: string | undefined;
  let change: string | undefined;
  for (const arg of args) {
    if (!arg.startsWith('--')) {
      words.push(arg);
      continue;
    }
    const equals = arg.indexOf('=');
    const key = equals < 0 ? arg : arg.slice(0, equals);
    if (options.has(key)) return fail(`give ${key} only once`);
    options.add(key);
    if (arg === '--json') continue;
    if (equals < 0 || !VALUED.has(key)) return fail(`unknown option "${arg}"`);
    const value = arg.slice(equals + 1);
    if (!value && key !== '--took') return fail(`give ${key} a value, as in ${VALUED.get(key)}`);
    if (key === '--change') {
      const selected = changeOption(arg, change);
      if ('error' in selected) return fail(selected.error);
      change = selected.id;
    } else if (key === '--workdir') workdir = value;
    else if (key === '--ending') selectors.ending = value;
    else if (key === '--via') selectors.via = value;
    else if (key === '--rule') selectors.rule = value;
    else if (key === '--case') {
      const n = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < 1) return fail('give --case a positive whole number, starting at 1');
      selectors.case = n;
    } else if (key === '--took') {
      selectors.took = value === '' ? [] : value.split('.');
      if (selectors.took.includes('')) return fail('separate outcomes with one dot, as in --took=ok.started');
    } else return fail(`"${key}" does not go with "trace"`);
  }
  if (words.length !== 2) return fail('give one scenario, as in "seefore trace scenario-cancel-a-ride"');
  if ((selectors.case === undefined) !== (selectors.took === undefined)) return fail('give --case and --took together');
  const folder = findModel(cwd, workdir);
  let model: ModelAnswer;
  try {
    model = await readFolder(folder);
  } catch (error) {
    return readFailure(io, options.has('--json'), error, folder);
  }
  if (!existsSync(join(folder, 'seefore.yaml'))) return fail(`"${folder}" is not a model: it has no seefore.yaml`);
  const result = trace(model, words[1], selectors, change);
  if ('error' in result) return fail(result.error);
  if (options.has('--json')) io.out(JSON.stringify(result));
  else for (const line of traceLines(result)) io.out(line);
  return 'show' in result ? 0 : 1;
}

/**
 * Prints one line a record: all of them, those of the folders named, those near one record, or
 * the model as it would be with a change; and with `changes`, one line a change with who is next and its mark.
 */
async function list(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  const asked: { folders: string[]; near?: string; change?: string } = { folders: [] };
  let workdir: string | undefined;
  let verb = false;
  let json = false;
  for (const arg of args) {
    if (arg === 'list' && !verb) verb = true;
    else if (arg === '--json') json = true;
    else if (arg.startsWith('--near=')) asked.near = arg.slice('--near='.length);
    else if (arg.startsWith('--change=')) {
      const change = changeOption(arg, asked.change);
      if ('error' in change) return fail(change.error);
      asked.change = change.id;
    } else if (arg.startsWith('--workdir=')) workdir = arg.slice('--workdir='.length);
    else if (arg.startsWith('--')) return fail(`unknown option "${arg}"`);
    else asked.folders.push(arg);
  }
  if (workdir === '') return fail('give a folder, as in --workdir=<dir>');
  if (asked.near === '') return fail('give an id, as in --near=app-gateway');
  const folder = findModel(cwd, workdir);
  let model: ModelAnswer;
  try {
    model = await readFolder(folder);
  } catch (error) {
    return readFailure(io, json, error, folder);
  }
  if (!existsSync(join(folder, 'seefore.yaml'))) return fail(`"${folder}" is not a model: it has no seefore.yaml`);
  const marker = model.problems.find(p => p.file === 'seefore.yaml' && p.severity === 'error' && !model.walks);
  if (marker) {
    if (!json) return fail(`${marker.file}: ${marker.rule}: ${marker.message} ${marker.fix}`);
    io.out(JSON.stringify({ error: marker }));
    return 1;
  }
  const { folders, ...rest } = asked;
  const wanted = { ...rest, ...(folders.length > 0 ? { folders } : {}) };
  // Match omissions to the selected side. Discovery notices belong to the folder
  // and persist across previews, including links skipped at the folder boundary.
  const side = asked.change ? asItWouldBe(model, asked.change) ?? model : model;
  const among = (file: string) => {
    const kind = file.split('/')[0]!;
    return folders.length ? folders.includes(kind) : ofModel(kind);
  };
  const visible = new Set(side.records.map(record => record.file));
  const missing = [...new Set(side.problems.filter(p => p.severity === 'error' && p.file.includes('/') && among(p.file) && !visible.has(p.file)).map(p => p.file))];
  const skipped = model.problems.filter(p => p.rule === 'record-skipped' && among(p.file) && !visible.has(p.file));
  const left = [...new Set([...missing, ...skipped.map(p => p.file)])].sort();
  if (json) {
    const whole = listed(model, wanted);
    if ('error' in whole) return fail(whole.error);
    io.out(JSON.stringify({ folder: model.folder, name: model.name, ...whole, notListed: left }));
    return 0;
  }
  const said = listLines(model, wanted);
  if ('error' in said) return fail(said.error);
  // A model with nothing to list says so: a skill must tell an empty model from one that is not there.
  if (!left.length && said.lines.length === 0) io.out(folders.length === 1 && folders[0] === 'changes' ? 'No changes yet.' : 'No records yet.');
  for (const line of said.lines) io.out(line);
  if (missing.length) {
    const check = asked.change ? `seefore check --change=${asked.change}` : 'seefore check';
    io.out(`Not listed, since ${missing.length === 1 ? 'it has' : 'they have'} an error: ${missing.join(', ')}. \`${check}\` says what.`);
  }
  for (const problem of skipped) io.out(`${problem.message} ${problem.fix}`);
  return 0;
}

/** A path as a line of the command says it: from the current folder where it lies in it, else whole. */
function shown(cwd: string, path: string): string {
  const from = relative(cwd, path);
  return from === '' || from.startsWith('..') || isAbsolute(from) ? path : from;
}

/**
 * Writes the model as one HTML file: the built page with the files of the model in it, which the
 * page reads as the command does. What the command says of the model here, it says of the very
 * files it writes into the page, so the two agree. A model with problems is exported with them,
 * and the command gives 0: `seefore check` is what fails a build.
 */
async function exportPage(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  let verb = false;
  let workdir: string | undefined;
  let out: string | undefined;
  let force = false;
  let withoutChanges = false;
  for (const arg of args) {
    if (arg === 'export' && !verb) verb = true;
    else if (arg === '--force') force = true;
    else if (arg === '--no-changes') withoutChanges = true;
    else if (arg.startsWith('--out=')) out = arg.slice('--out='.length);
    else if (arg.startsWith('--workdir=')) workdir = arg.slice('--workdir='.length);
    else if (arg.startsWith('--')) return fail(`"${arg}" does not go with "export"`);
    else return fail(EXPORT_USAGE);
  }
  if (workdir === '') return fail('give a folder, as in --workdir=<dir>');
  if (out === '') return fail('give a file, as in --out=<file>');
  const folder = resolve(cwd, findModel(cwd, workdir));
  const target = resolve(cwd, out ?? `${basename(folder)}.html`);
  // Only a page's own name is written to, in any case of its letters: no spelling of a model's file can be the target.
  if (!/\.html?$/i.test(target)) return fail(`"${shown(cwd, target)}" is no name for a page: give one that ends in .html or .htm`);
  const taken = `"${shown(cwd, target)}" is there already; give --force to replace it`;
  if (!force && (await lstat(target).then(() => true, () => false))) return fail(taken);
  if (!existsSync(TEMPLATE)) return fail('the page to export is not built; run "npm run build:export"');

  // One list of files, made once: the page holds it, and the lines below are said of it. Only what the page holds is read.
  const skipped: Problem[] = [];
  let files: Awaited<ReturnType<typeof readForExport>>;
  try {
    files = await readForExport(folder, withoutChanges, skipped);
  } catch (error) {
    return readFailure(io, false, error, folder);
  }
  if (!files.some((file) => file.path === 'seefore.yaml')) return fail(`"${folder}" is not a model: it has no seefore.yaml`);
  const fault = markerFault(files, 'nothing is exported');
  if (fault !== undefined) return fail(fault);

  const passed = skipped.filter((problem) => isTaken(problem.file, withoutChanges));
  const model = answerOf(basename(folder), files, passed);
  const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
  let page: string;
  try {
    page = fillTemplate(await readFile(TEMPLATE, 'utf8'), { folder: model.folder, files, skipped: passed, snapshot: await snapshotOf(folder, version, withoutChanges, files.map((file) => file.path)) });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'cannot read the page to export');
  }
  try {
    await writePage(target, page, force);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    return fail(err.code === 'EEXIST' ? taken : `cannot write "${shown(cwd, target)}": ${err.message}`);
  }

  const review = atReview(model);
  io.out(`seefore: ${summaryLine(model, review)}${review > 0 ? ` ${many(review, 'journey')} at review.` : ''}${withoutChanges ? ' Changes and reviews are left out.' : ''}`);
  const strangers = notRecords(files, model);
  if (strangers.length > 0) io.err(`seefore: the page holds the whole text of ${named(strangers)}, though ${strangers.length === 1 ? 'it does' : 'they do'} not read as ${strangers.length === 1 ? 'a record' : 'records'}: a page shares every file in the folders of the model`);
  io.out(`seefore: wrote ${shown(cwd, target)}, ${Buffer.byteLength(page).toLocaleString('en-US')} bytes`);
  return 0;
}

function readFailure(io: Io, json: boolean, error: unknown, folder: string, reference = false): number {
  const err = error as NodeJS.ErrnoException;
  const file = err.path ?? folder;
  const message = err.message && (err.code !== 'ENOENT' || err.path !== folder)
    ? `cannot read ${file}: ${err.message}`
    : `cannot read the ${reference ? 'reference ' : ''}folder "${folder}"`;
  if (json) io.out(JSON.stringify({ error: { file, message } }));
  else io.err(`seefore: ${message}`);
  return 1;
}

async function editModel(folder: string, preview: boolean, fail: (message: string) => number,
  edit: (files: Awaited<ReturnType<typeof readTexts>>) => Promise<number>): Promise<number> {
  if (!existsSync(folder)) return fail(`cannot read the folder "${folder}"`);
  if (!existsSync(join(folder, 'seefore.yaml'))) return fail(`"${folder}" is not a model: it has no seefore.yaml`);
  try {
    return await withModelLock(folder, preview, async () => edit(await readTexts(folder)));
  } catch (error) {
    return fail(error instanceof Error ? error.message : `cannot edit the model in "${folder}"`);
  }
}

/**
 * Removes records: takes their files away and prints each. It refuses, and removes nothing,
 * while a record that stays names one of them. With `--dry-run` it prints the same and removes nothing.
 */
async function remove(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  const ids: string[] = [];
  let workdir: string | undefined;
  let dryRun = false;
  let verb = false;
  for (const arg of args) {
    if (arg === 'remove' && !verb) verb = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--workdir=')) workdir = arg.slice('--workdir='.length);
    else if (arg.startsWith('--')) return fail(`unknown option "${arg}"`);
    else ids.push(arg);
  }
  if (workdir === '') return fail('give a folder, as in --workdir=<dir>');
  if (ids.length === 0) return fail('run it as "seefore remove <id>... [--workdir=<dir>] [--dry-run]"');
  const folder = findModel(cwd, workdir);
  return editModel(folder, dryRun, fail, async (files) => {
    const done = removeRecords(files, ids);
    if ('refusals' in done) {
      for (const refusal of done.refusals) io.err(`seefore: ${refusal}`);
      io.err('seefore: nothing is removed');
      return 1;
    }
    if (!dryRun) await removeFiles(folder, done.files);
    for (const file of done.files) io.out(file);
    io.out(`${many(done.files.length, 'record')} ${dryRun ? 'would be removed' : 'removed'}.`);
    if (dryRun) io.out('A dry run: nothing is removed.');
    return 0;
  });
}

/**
 * Lays one change onto the model's files and marks it applied. It prints a line a record, what it
 * says and applies all the same, then the outcome and the last line of the check on the model as
 * it is afterwards. With `--dry-run` it prints the same and writes nothing. A refusal prints its
 * lines, writes nothing, and gives 1.
 */
async function apply(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  const ids: string[] = [];
  let workdir: string | undefined;
  let dryRun = false;
  let verb = false;
  for (const arg of args) {
    if (arg === 'apply' && !verb) verb = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--workdir=')) workdir = arg.slice('--workdir='.length);
    else if (arg.startsWith('--')) return fail(`unknown option "${arg}"`);
    else ids.push(arg);
  }
  if (workdir === '') return fail('give a folder, as in --workdir=<dir>');
  if (ids.length !== 1) return fail(APPLY_USAGE);
  const folder = findModel(cwd, workdir);
  return editModel(folder, dryRun, fail, async (files) => {
    const done = applyChange(files, ids[0] as string);
    if ('refusals' in done) {
      for (const refusal of done.refusals) io.err(`seefore: ${refusal}`);
      for (const problem of done.faults) for (const line of problemLines(problem)) io.err(line);
      io.err('seefore: nothing is applied');
      return 1;
    }
    // A record the change adds is a new file: looked at before anything is written, and on a dry run too.
    let blocked: string[];
    try {
      blocked = await blockedWrites(folder, done.fresh);
    } catch {
      return fail(`cannot read the folder "${folder}"`);
    }
    if (blocked.length > 0) {
      for (const line of blocked) io.err(`seefore: ${line}`);
      io.err('seefore: nothing is applied');
      return 1;
    }
    for (const line of done.lines) io.out(line);
    for (const problem of done.warnings) for (const line of problemLines(problem)) io.out(line);
    for (const line of done.said) io.out(line);
    const counts = `${done.added} added, ${done.updated} updated, ${done.removed} removed.`;
    if (dryRun) {
      io.out(`Would apply: ${counts}`);
      io.out(summaryLine(done.after));
      io.out('A dry run: nothing is written.');
      return 0;
    }
    await writeApplied(folder, done.written, done.gone, done.change, done.fresh);
    io.out(`Applied: ${counts} \`status: applied\` is written.`);
    io.out(summaryLine(done.after));
    return 0;
  });
}

/**
 * Renames records in the model's files, moves the files of those renamed and prints what it did.
 * With `--dry-run` it prints the same and writes nothing. A refusal prints its lines, and gives 1.
 */
async function rename(args: readonly string[], cwd: string, io: Io, fail: (message: string) => number): Promise<number> {
  const options = readRenameOptions(args, cwd);
  if ('error' in options) return fail(options.error);
  let renames: Rename[];
  if (options.list === undefined) renames = [{ old: options.ids[0] as string, new: options.ids[1] as string }];
  else {
    let text: string;
    try {
      text = await readFile(resolve(cwd, options.list), 'utf8');
    } catch {
      return fail(`cannot read the list "${options.list}"`);
    }
    const read = readRenames(text);
    if ('refusals' in read) return refuse(read.refusals, io);
    renames = read;
  }
  return editModel(options.workdir, options.dryRun, fail, async (files) => {
    const done = renameRecords(files, renames);
    if ('refusals' in done) return refuse(done.refusals, io);
    let blocked: string[];
    try {
      blocked = await blockedWrites(options.workdir, newOfRename(done.account.files));
    } catch {
      return fail(`cannot read the folder "${options.workdir}"`);
    }
    if (blocked.length > 0) return refuse(blocked, io);
    if (!options.dryRun) await writeRenamed(options.workdir, done.files, done.account.files);
    for (const line of renameLines(done.account, options.dryRun)) io.out(line);
    if (options.dryRun) {
      io.out('A dry run: nothing is written.');
      return 0;
    }
    return 0;
  });
}

/** Prints why a rename is refused, and gives 1. */
function refuse(refusals: readonly string[], io: Io): number {
  for (const refusal of refusals) io.err(`seefore: ${refusal}`);
  io.err('seefore: nothing is renamed');
  return 1;
}

/** What a rename did, in short lines: each record, each file with how many places were rewritten in it, what was left, and the prose. */
export function renameLines(account: RenameAccount, dryRun = false): string[] {
  const lines: string[] = [];
  const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
  for (const each of account.renamed) lines.push(`${each.old} -> ${each.new}${each.follows !== undefined ? `, with its end ${each.follows}` : ''}`);
  for (const file of account.files) lines.push(`${file.from === file.to ? file.to : `${file.from} -> ${file.to}`}${file.places > 0 ? `: ${places(file.places)}` : ''}`);
  for (const each of account.left) lines.push(`${each.id} is left as it is: ${each.would} names its end, but ${each.why}`);
  for (const each of account.unsure) lines.push(`${each.file}:${each.line}: ${each.id} is left as it is: two records have that id`);
  for (const each of account.prose) lines.push(`${each.file}:${each.line}: in prose, left as it is: ${each.text}`);
  const rewritten = account.files.reduce((sum, file) => sum + file.places, 0);
  const records = account.renamed.length;
  lines.push(`${records} ${records === 1 ? 'record' : 'records'} ${dryRun ? 'would be ' : ''}renamed, ${places(rewritten)} rewritten in ${account.files.length} ${account.files.length === 1 ? 'file' : 'files'}.`);
  return lines;
}

/** A problem as the check prints it: where it is and what, then how to mend it. */
function problemLines(problem: Problem): string[] {
  const lines = [`${problem.file}:${problem.line}:${problem.column}: ${problem.severity}: ${problem.message}`, `  Mend: ${problem.fix}`];
  if (problem.projected) lines.splice(1, 0, `  Projected record: ${problem.projected.file}${problem.projected.field ? ' · ' + problem.projected.field : ''}`);
  const [first, ...others] = problem.examples ?? [];
  if (first) {
    const change = first.change ? ` --change=${first.change}` : '';
    lines.push(`  Replay${first.step ? ' at ' + first.step : ''}${others.length ? ' (+' + others.length + ' more)' : ''}: seefore trace ${first.scenario}${change} --case=${first.case} --took=${first.took.join('.')}`);
  }
  return lines;
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function recordCounts(model: ModelRead) {
  const changes = model.records.filter(r => r.kind === 'changes').length;
  const reviews = model.records.filter(r => r.kind === 'reviews').length;
  return { model: model.records.length - changes - reviews, changes, reviews };
}

/**
 * The line the check ends its problems with: how many records were read, and how many errors and
 * warnings.
 */
function summaryLine(model: ModelRead, review = atReview(model)): string {
  const { errors, warnings, infos } = counts(model);
  const said = errors + warnings === 0 && review === 0 ? 'No problem.' : `${many(errors, 'error')}, ${many(warnings, 'warning')}.`;
  return `${many(model.records.length, 'record')} read. ${said}${infos > 0 ? ` ${infos} for information.` : ''}`;
}

/** The line that says what the rules of the team came to, by state, as `4 rules: 2 hold, 1 broken, 1 looks at nothing.`; none when the model has no rule. */
function rulesLine(model: ModelRead): string | undefined {
  const states = Object.values(model.rulings ?? {}).map((ruling) => ruling.state);
  if (states.length === 0) return undefined;
  const of = (state: string) => states.filter((each) => each === state).length;
  const withDebt = Object.values(model.rulings ?? {}).filter(r => r.state === 'holds' && r.debt.length).length;
  const words: [number, string, string][] = [
    [of('holds') - withDebt, 'holds', 'hold'],
    [withDebt, 'holds with debt', 'hold with debt'],
    [of('broken'), 'broken', 'broken'],
    [of('nothing'), 'looks at nothing', 'look at nothing'],
    [of('not-judged'), 'not judged', 'not judged'],
  ];
  const said = words.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  // A rule that waits for a scenario was judged in the others: say how many found no break there, so that "not judged" is not read as "nothing is known".
  const partly = model.records.filter(record => record.kind === 'rules').flatMap(({ id, fields }) => {
    const ruling = model.rulings?.[id];
    return ruling?.state === 'not-judged' && (ruling.waits?.walked ?? 0) > 0
      && seenInWholeWalk(model.walks ?? {}, id, fields.never === true) ? [ruling] : [];
  });
  // Only fully explored roots count toward a global pass.
  const cut = partly.some((ruling) => ruling.waits?.scenarios.some((id) => model.notWalked?.[id] === undefined));
  const sofar = partly.length === 0 ? '' : ` Of those not judged, ${partly.length} found no break in the scenarios that were walked${cut ? ' whole' : ''}.`;
  return `${states.length} ${states.length === 1 ? 'rule' : 'rules'}: ${said.join(', ')}.${sofar}`;
}

/**
 * The line that names the scenarios not walked because a record they need has an error,
 * `spec/05-reach.md`: the first three, each with the first three records it waits for. None where there is
 * no such scenario.
 */
function notWalkedLine(model: ModelRead): string | undefined {
  const kept = Object.entries(model.notWalked ?? {});
  if (kept.length === 0) return undefined;
  const one = ([id, lacking]: [string, string[]]): string => {
    const others = lacking.filter((each) => each !== id);
    return others.length === 0 ? `${quote(id)}, which has an error of its own` : `${quote(id)}, which needs ${some(others)}`;
  };
  const more = kept.length - 3;
  return `Not walked: ${kept.slice(0, 3).map(one).join('; ')}${more > 0 ? `; and ${more} more` : ''}.`;
}

/**
 * The line that says how much of the model is held to something, `spec/04-held.md`: each count
 * that falls short, and the facts that nothing asks, the first three by name. None where every
 * count is whole, so that a model with no such gap says what it said.
 */
export function heldLine(model: ModelRead): string | undefined {
  const held = model.held;
  if (held === undefined) return undefined;
  const said: string[] = [];
  const short = (count: { held: number; of: number }, what: string) => {
    if (count.held < count.of) said.push(`${what}: ${count.held} of ${count.of}`);
  };
  short(held.endings, 'Endings that ask something');
  short(held.flows, 'Flows that do something');
  short(held.connections, 'Connections in use that list their data');
  if (held.facts.not.length > 0) {
    said.push(`Facts that something asks: ${held.facts.held} of ${held.facts.of}; nothing asks ${some(held.facts.not)}`);
  }
  return said.length === 0 ? undefined : `${said.join('. ')}.`;
}

/** How many problems of each severity a model has. */
function counts(model: ModelRead): { errors: number; warnings: number; infos: number } {
  const of = (severity: Problem['severity']) => model.problems.filter((problem) => problem.severity === severity).length;
  return { errors: of('error'), warnings: of('warning'), infos: of('info') };
}

/** Only the reported model's walks count towards completion. */
function check(model: ModelAnswer, { json, failOn, allowReview, scenario }: Options, io: Io, change?: ModelRecord): number {
  const { errors, warnings, infos } = counts(model);
  const report = walkReport(model);
  const { review } = report;
  const recordsRead = recordCounts(model);
  const edits = change && scenarioEdits(change);
  const focus = scenario && model.walks ? focusOf(model, scenario) : undefined;
  if (focus && 'error' in focus) {
    io.err(`seefore: ${focus.error}`);
    return 1;
  }
  const failed = errors > 0 || (failOn === 'warning' && warnings > 0) || (review > 0 && !allowReview) ? 1 : 0;
  if (json) {
    const { folder, name, records, problems, walks, held } = model;
    const changes = new Map(records.filter((r) => r.kind === 'changes').map((r) => [r.id, r]));
    const laid = model.laid?.map((side) => ({ ...scenarioEdits(changes.get(side.change)!), ...walkReport(side) }));
    io.out(JSON.stringify({ folder, name, records: records.length, recordCounts: change ? { projected: recordsRead.model } : recordsRead, reviewPolicy: allowReview ? 'allow' : 'fail', errors, warnings, infos, problems, ...edits, ...(focus && { focus }), ...(walks && report), held, laid }));
    return failed;
  }
  if (change) io.out(`Preview of ${change.id}`);
  for (const problem of model.problems) {
    const lines = problemLines(problem);
    if (change && problem.file !== change.file) lines[0] = `Preview: ${lines[0]}`;
    for (const line of lines) io.out(line);
  }
  if (model.problems.length > 0) io.out('');
  io.out(summaryLine(model, review));
  if (change) io.out(`${many(recordsRead.model, 'projected record')}.`);
  else if (recordsRead.changes || recordsRead.reviews)
    io.out(`${many(recordsRead.model, 'model record')}, ${many(recordsRead.changes, 'change')}, ${many(recordsRead.reviews, 'review')}.`);
  // Each open change is laid over the model and read with it. A clean check that says nothing of it leaves its writer unsure that the change was held.
  const open = model.records.filter((record) => record.kind === 'changes' && record.fields.status === undefined).length;
  const laid = model.laid?.length ?? 0;
  if (open > 0) io.out(laid === open ? `Open changes: ${open}, each laid over the model alone and held with it.` : `Open changes: ${open}. ${laid} laid over the model, each alone, and held with it; ${open - laid} not laid, for the errors above.`);
  // A scenario that is not walked says nothing of itself: say which and why, so that silence is not taken for a clean walk. A hidden one is walked only inside the scenarios that enter it; one whose file does not read is no record, and is counted all the same.
  const scenarios = new Set([...model.records.filter((record) => record.kind === 'scenarios' && record.fields.hidden !== true).map((record) => record.id), ...Object.keys(model.notWalked ?? {})]).size;
  // One that is too large to walk has no walk, and its error says why.
  const cut = Object.values(model.walks ?? {}).filter(walk => walk.cut).length + Object.keys(report.tooLarge ?? {}).length;
  const walked = Object.values(model.walks ?? {}).filter(walk => !walk.cut).length;
  if (focus) {
    io.out(`Observations in ${focus.scenario} (${focus.complete ? 'complete walk' : 'incomplete walk'}). Global verdicts still apply.`);
    for (const [id, seen] of Object.entries(focus.rules))
      io.out(`  ${id}  looked ${seen.looked}, breaks ${seen.breaks.join(', ') || 'none'}, debt ${seen.debt.join(', ') || 'none'}`);
  }
  if (edits) {
    const hidden = new Set(model.records.filter((r) => r.kind === 'scenarios' && r.fields.hidden === true).map((r) => r.id));
    for (const id of edits.addedScenarios) io.out(`${id}  added${hidden.has(id) ? ' (hidden)' : ''}`);
    for (const id of edits.removedScenarios) io.out(`${id}  removed`);
  }
  for (const line of walkLines(report, change !== undefined)) io.out(line);
  const undecided = review === 0 ? '' : ` ${review} ${review === 1 ? 'journey ends' : 'journeys end'} at \`review\`.`;
  if (model.walks !== undefined && scenarios > 0) io.out(`${walked === scenarios ? `${scenarios} ${scenarios === 1 ? 'scenario' : 'scenarios'} walked.` : `${walked} of ${scenarios} scenarios walked.${cut ? ' ' + cut + ' cut short, ' + Object.keys(model.notWalked ?? {}).length + ' blocked.' : ''}`}${undecided}`);
  if (review > 0) {
    // One reason can leave several journeys unfinished, even in different callers of a hidden scenario.
    for (const [id, walk] of Object.entries(model.walks ?? {})) {
      const count = walk.endings['review'] ?? 0;
      if (count === 0) continue;
      io.out(`  ${quote(id)} (${count} ${count === 1 ? 'journey' : 'journeys'})`);
      for (const reason of walk.review) io.out(`    ${reason}`);
    }
    io.out(allowReview ? 'Unfinished journeys permitted for this draft.' : 'Check failed on unfinished journeys. Use `--allow-review` while drafting.');
  }
  const kept = change ? undefined : notWalkedLine(model);
  if (kept !== undefined) io.out(kept);
  if (change) for (const [id, ruling] of Object.entries(model.rulings ?? {})) io.out(`${id}  ${ruling.state}`);
  const rules = rulesLine(model);
  if (rules !== undefined) io.out(rules);
  // A clean check that says nothing of what asks nothing reads as a model that is held throughout.
  const held = heldLine(model);
  if (held !== undefined) io.out(held);
  return failed;
}
