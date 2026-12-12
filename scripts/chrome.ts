// Chrome as it is installed, started without a window and driven over its debugging protocol:
// for a script that takes pictures of the page, and for a test that opens one.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Where Chrome is on this machine: what `CHROME` names and nowhere else, where it names a place;
 * else the place it has on a Mac or on Linux. None where it is not found.
 */
export function findChrome(): string | undefined {
  const named = process.env['CHROME'];
  if (named !== undefined && named !== '') return existsSync(named) ? named : undefined;
  return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((place) => existsSync(place));
}

/**
 * Whether a test that opens Chrome is skipped: where none is found, and no machine holds the
 * check. Where one does (`CI` is set, as Vitest reads it), the test runs, and fails without Chrome.
 */
export function skipsChrome(): boolean {
  return findChrome() === undefined && !process.env['CI'];
}

/** Sends one command of the protocol and gives its result. */
export type Send = (method: string, params?: object) => Promise<Record<string, unknown>>;

/** A page of Chrome: commands to it, the value of an expression in it, a wait, a picture, and what went wrong in it so far. */
export type Page = {
  send: Send;
  /** The value of an expression in the page; a promise is awaited. */
  value: <T = unknown>(expression: string) => Promise<T>;
  /** Opens an address and waits until the page has loaded; one that differs only after its `#` is gone to at once. */
  open: (address: string) => Promise<void>;
  /** Waits until an expression is true in the page; throws after `ms`, 10 seconds unless said. */
  until: (expression: string, ms?: number) => Promise<void>;
  /** A picture of the window, as a PNG. */
  picture: () => Promise<Buffer>;
  /** Each error written to the console and each exception nobody caught, since the page was opened. */
  errors: () => string[];
};

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * The port Chrome chose, once it has written it into its profile. It is waited for 30 seconds:
 * on a slower machine, several started at once have each taken about ten.
 */
async function debugPort(profile: string): Promise<string> {
  for (let tries = 0; tries < 300; tries++) {
    const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
    if (port) return port;
    await pause(100);
  }
  throw new Error('Chrome did not start in 30 seconds.');
}

/**
 * Starts Chrome with one page of the size given, hands the page to `run`, and gives what `run`
 * gives. Chrome and its profile go whatever happens.
 */
export async function withChrome<T>(run: (page: Page) => Promise<T>, size: { width: number; height: number } = { width: 1440, height: 900 }): Promise<T> {
  const chrome = findChrome();
  if (chrome === undefined) throw new Error('Chrome is not found: install it, or name it in CHROME.');
  const profile = await mkdtemp(join(tmpdir(), 'seefore-chrome-'));
  const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', `--user-data-dir=${profile}`, '--remote-debugging-port=0', `--window-size=${size.width},${size.height}`, 'about:blank'], { stdio: 'ignore' });
  let socket: WebSocket | undefined;
  try {
    const port = await debugPort(profile);
    const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const target = targets.find((each) => each.type === 'page');
    if (target === undefined) throw new Error('Chrome has no page open.');
    const open = new WebSocket(target.webSocketDebuggerUrl);
    socket = open;
    await new Promise((done, fail) => {
      open.addEventListener('open', done);
      open.addEventListener('error', fail);
    });
    type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string } };
    let last = 0;
    const waiting = new Map<number, { done: (result: Record<string, unknown>) => void; fail: (cause: Error) => void }>();
    const heard = new Map<string, (() => void)[]>();
    const wrong: string[] = [];
    open.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.id !== undefined) {
        const asked = waiting.get(message.id);
        waiting.delete(message.id);
        if (message.error !== undefined) asked?.fail(new Error(message.error.message));
        else asked?.done(message.result ?? {});
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = (message.params?.['exceptionDetails'] ?? {}) as { text?: string; exception?: { description?: string } };
        wrong.push(details.exception?.description ?? details.text ?? 'An exception.');
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params?.['type'] === 'error') {
        const args = (message.params['args'] ?? []) as { value?: unknown; description?: string }[];
        wrong.push(args.map((each) => String(each.value ?? each.description ?? '')).join(' '));
      }
      for (const told of heard.get(message.method ?? '') ?? []) told();
      heard.delete(message.method ?? '');
    });
    const send: Send = (method, params = {}) =>
      new Promise((done, fail) => {
        last += 1;
        waiting.set(last, { done, fail });
        open.send(JSON.stringify({ id: last, method, params }));
      });
    /** The next time Chrome says a thing happened. */
    const next = (method: string): Promise<void> => new Promise((done) => heard.set(method, [...(heard.get(method) ?? []), done]));
    const value = async <V>(expression: string): Promise<V> => {
      const answer = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })) as { result?: { value?: unknown }; exceptionDetails?: { text?: string; exception?: { description?: string } } };
      if (answer.exceptionDetails !== undefined) throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text ?? 'The expression threw.');
      return answer.result?.value as V;
    };
    const page: Page = {
      send,
      value,
      open: async (address) => {
        wrong.length = 0;
        const loaded = next('Page.loadEventFired');
        const went = await send('Page.navigate', { url: address });
        // An address that differs only after its `#` loads nothing anew: Chrome then names no loader, and there is no load to wait for.
        if (went['loaderId'] !== undefined) await loaded;
      },
      until: async (expression, ms = 10_000) => {
        for (const start = Date.now(); Date.now() - start < ms; await pause(50)) if (await value<boolean>(`Boolean(${expression})`).catch(() => false)) return;
        throw new Error(`Waited ${ms} ms, and this did not come true in the page: ${expression}`);
      },
      picture: async () => Buffer.from(String((await send('Page.captureScreenshot', { format: 'png' }))['data']), 'base64'),
      errors: () => [...wrong],
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
    return await run(page);
  } finally {
    socket?.close();
    if (child.exitCode === null && child.signalCode === null) {
      const ended = new Promise((done) => {
        child.once('exit', done);
        child.once('error', done);
      });
      child.kill('SIGKILL');
      await ended;
    }
    // Chrome's helpers may still write to the profile for a moment after it is killed.
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}
