import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { findChrome, skipsChrome } from '../scripts/chrome.ts';
import { EXAMPLE } from '../scripts/example.ts';
import { changeMark } from '../src/model/mark.ts';
import { trace } from '../src/model/trace.ts';
import { readTexts } from '../src/server/files.ts';
import { startServer } from '../src/server/server.ts';
import { DIRTY, enteringModel, goldenModel, longJourneyModel, read, recipe, sources } from './golden.ts';
import type { Files } from './golden.ts';
import { SIGNING } from './groups.ts';

// The built page, served by the command, drawn in the Chrome that is installed and driven over
// its debugging protocol. `npm run check` builds the page first. The model is a recipe of
// recipes/, or the golden model of the spec with more records, written as a folder. The tests
// run side by side, each with a Chrome and a server of its own, and click with the mouse events a
// hand makes. Where there is no Chrome they are skipped; where a machine holds the check (`CI`),
// they run and fail.
const CHROME = findChrome();
const PAGE = fileURLToPath(new URL('../dist/ui', import.meta.url));
const SKIPPED = skipsChrome();
/** The recipe whose second scenario forgets to put the voucher back: a rule of end breaks where a journey stops. */
const RECIPE = 'hold-across-an-outside-call.md';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * The port Chrome chose, once it has written it into the profile. It is waited for 30 seconds:
 * on a slower machine, the five started at once have each taken about ten. Each test has a minute
 * or more, for the start and for itself.
 */
async function debugPort(profile: string): Promise<string> {
  for (let tries = 0; tries < 300; tries++) {
    const text = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const port = text.split('\n')[0];
    if (port) return port;
    await pause(100);
  }
  throw new Error('Chrome did not start in 30 seconds.');
}

/** Sends one command over the debugging protocol and gives its answer. */
type Send = (method: string, params?: object) => Promise<{ result?: { result?: { value?: unknown } } }>;

/** Records written as a model folder: the marker, and each record in its file. */
async function modelFolder(records: Files, name: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-recipe-'));
  for (const file of sources(records, `format: 3\nname: ${name}\n`)) {
    await mkdir(dirname(join(folder, file.path)), { recursive: true });
    await writeFile(join(folder, file.path), file.text);
  }
  return folder;
}

/**
 * Serves a model with the built page, the recipe's unless another is given, starts Chrome, and
 * gives `run` a way to send it commands and the page's address. Chrome, the server and the folder
 * go whatever happens.
 */
async function inChrome(run: (send: Send, address: string) => Promise<void>, model: { records: Files; name: string } = { records: recipe(RECIPE).records, name: RECIPE.replace(/\.md$/, '') }) {
  expect(existsSync(join(PAGE, 'index.html')), 'the page is built: run "npm run build" first').toBe(true);
  if (CHROME === undefined) throw new Error('Chrome is not found: install it, or name it in CHROME.');
  const profile = await mkdtemp(join(tmpdir(), 'seefore-chrome-'));
  const folder = await modelFolder(model.records, model.name);
  let server: Server | undefined;
  let chrome: ChildProcess | undefined;
  let socket: WebSocket | undefined;
  try {
    server = await startServer(folder, PAGE, 0);
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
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
    type Answer = { id?: number; result?: { result?: { value?: unknown } } };
    let last = 0;
    const waiting = new Map<number, (answer: Answer) => void>();
    open.addEventListener('message', (message) => {
      const answer = JSON.parse(String(message.data)) as Answer;
      if (answer.id !== undefined) waiting.get(answer.id)?.(answer);
    });
    const send: Send = (method, params = {}) =>
      new Promise<Answer>((done) => {
        last += 1;
        waiting.set(last, done);
        open.send(JSON.stringify({ id: last, method, params }));
      });
    await send('Page.enable');
    await run(send, address);
  } finally {
    socket?.close();
    if (chrome !== undefined && chrome.exitCode === null && chrome.signalCode === null) {
      const ended = new Promise((done) => {
        chrome?.once('exit', done);
        chrome?.once('error', done);
      });
      chrome.kill('SIGKILL');
      await ended;
    }
    await new Promise((done) => (server ? server.close(done) : done(undefined)));
    // Chrome's helpers may still write to the profile for a moment after it is killed.
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    await rm(folder, { recursive: true, force: true });
  }
}

/** The value of an expression in the page, once it is not empty, or the last one after five seconds. */
async function waitFor(send: Send, expression: string): Promise<unknown> {
  let value: unknown;
  for (let tries = 0; tries < 50; tries++) {
    value = (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;
    if (value) return value;
    await pause(100);
  }
  return value;
}

type Point = { x: number; y: number };

/** The centre of what a selector finds, once two readings a tenth of a second apart agree, so that a click lands on it. */
async function centreOf(send: Send, selector: string): Promise<Point> {
  const expression = `(() => {
    const found = document.querySelector(${JSON.stringify(selector)});
    if (found === null) return null;
    // The middle of a bent line's bounding box can be empty. Click on the path itself.
    if (found instanceof SVGPathElement) {
      const point = found.getPointAtLength(found.getTotalLength() / 2).matrixTransform(found.getScreenCTM());
      return { x: point.x, y: point.y };
    }
    const box = found.getBoundingClientRect();
    return box.width > 0 ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
  })()`;
  let last = '';
  for (let tries = 0; tries < 50; tries++) {
    const value = (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;
    const text = JSON.stringify(value ?? null);
    if (value && text === last) return value as Point;
    last = text;
    await pause(100);
  }
  throw new Error(`Nothing to click: ${selector}`);
}

/** A click as a hand makes it: the mouse moves there, is pressed and is let go. */
async function click(send: Send, selector: string) {
  const { x, y } = await centreOf(send, selector);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}

/** A value of the page once `holds` holds of it, or the last one after five seconds, for the test to say what differs. */
async function until<T>(send: Send, expression: string, holds: (value: T) => boolean): Promise<T> {
  let value: unknown;
  for (let tries = 0; tries < 50; tries++) {
    value = (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;
    if (value !== null && value !== undefined && holds(value as T)) return value as T;
    await pause(100);
  }
  return value as T;
}

/** Clicks the first of what a selector finds that has the words given, as a hand does. */
async function clickOn(send: Send, selector: string, words = '') {
  const found = await waitFor(send, `(() => { const found = [...document.querySelectorAll(${JSON.stringify(selector)})].find((each) => each.textContent.includes(${JSON.stringify(words)})); if (found === undefined) return false; document.querySelectorAll('[data-click]').forEach((each) => each.removeAttribute('data-click')); found.setAttribute('data-click', ''); return true; })()`);
  if (found !== true) throw new Error(`Nothing to click: ${selector} with ${words}`);
  await click(send, '[data-click]');
}

/** A click on the empty field of the diagram: a point near its top where nothing is drawn. */
async function clickField(send: Send) {
  const at = (await waitFor(
    send,
    `(() => { const pane = document.querySelector('.react-flow__pane')?.getBoundingClientRect(); if (!pane) return null; for (const x of [12, 60, 120, 240, 360]) for (const y of [12, 40]) { const point = { x: pane.left + x, y: pane.top + y }; if (document.elementFromPoint(point.x, point.y)?.classList.contains('react-flow__pane')) return point; } return null; })()`,
  )) as Point | null;
  if (at === null) throw new Error('No empty place on the field.');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 });
}

/** A key pressed and let go. */
async function press(send: Send, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'Escape') {
  const code = { ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40, Home: 36, End: 35, Escape: 27 }[key];
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
}

/**
 * What the page of a scenario says, once its bar and its diagram are there: the bar's title, its
 * sentences, its results, each with what is under it, `-` before one disabled and `*` before the one
 * taken, and its lines as `label: value`; the rows of the sidebar, `>` before the current one, `-`
 * before one that takes no click, `!` before one with a red dot; the line or box lit; the address.
 */
const READ = `(() => {
  const bar = document.querySelector('section[aria-label="Where the journey stands"]');
  if (bar === null || document.querySelector('.react-flow__node') === null) return null;
  const text = (node) => node?.textContent ?? '';
  return {
    title: [...bar.querySelectorAll('.journey-bar-title > span')].map(text).join(' '),
    says: [...bar.querySelectorAll(':scope > .bar-text')].map(text),
    captions: [...bar.querySelectorAll('h3.bar-caption')].map(text),
    results: [...bar.querySelectorAll('.result')].map((button) => (button.disabled ? '- ' : '') + (button.getAttribute('aria-pressed') === 'true' ? '* ' : '') + text(button.querySelector('.result-caption')) + ' / ' + text(button.querySelector('.result-lead, .result-why'))),
    lines: [...bar.querySelectorAll('.journey-line')].map((line) => text(line.querySelector('.journey-label')) + ': ' + text(line.querySelector('.journey-value'))),
    rows: [...document.querySelectorAll('nav[aria-label="Steps"] .journey-row')].map((row) => (row.getAttribute('aria-current') ? '> ' : '') + (row.disabled ? '- ' : '') + (row.querySelector('.journey-dot') ? '! ' : '') + [...row.querySelectorAll('.journey-step-number, .journey-end-label, .journey-step-flow, .journey-end-text, .journey-step-result, .journey-step-why')].map(text).join(' · ')),
    lit: document.querySelector('.react-flow__edge.picked, .react-flow__node.picked')?.getAttribute('data-id') ?? null,
    search: location.search,
  };
})()`;
type Page = { title: string; says: string[]; captions: string[]; results: string[]; lines: string[]; rows: string[]; lit: string | null; search: string };
/** The page once `holds` holds of it. */
const page = (send: Send, holds: (read: Page) => boolean = () => true) => until<Page>(send, READ, holds);

/** A row of a store's box by its key, as its look and what marks it: "stored changed". */
const ROW = (key: string) => `(() => { const row = document.querySelector('[data-item="${key}"]'); return row && [row.getAttribute('data-look'), ...['is-lit', 'is-changed', 'is-picked'].filter((mark) => row.classList.contains(mark)).map((mark) => mark.slice(3))].join(' '); })()`;

/** What the side panel says: its head, its facts as `label: value`, each section's title and its rows, a group of a Data's states as `group tag`. */
const PANEL = `(() => {
  const panel = document.querySelector('aside.side-panel');
  if (panel === null) return 'closed';
  const text = (node) => node?.textContent ?? '';
  return {
    back: panel.querySelector('.panel-back') !== null,
    head: [text(panel.querySelector('.panel-name')), text(panel.querySelector('.panel-kind'))].filter((each) => each !== '').join(', '),
    facts: [...panel.querySelectorAll('dl.facts > div')].map((fact) => text(fact.querySelector('dt')) + ': ' + text(fact.querySelector('dd'))),
    sections: [...panel.querySelectorAll('.panel-section')].map((section) => [text(section.querySelector('.panel-section-title')), ...[...section.querySelectorAll('.panel-step, .panel-conn, .state-lines > div')].map((row) => (row.getAttribute('aria-current') ? '> ' : '') + (row.classList.contains('panel-conn') ? text(row.firstChild) + ' ' + text(row.querySelector('.panel-conn-sub')) : row.parentElement.classList.contains('state-lines') ? text(row.querySelector('dt')) + ' ' + text(row.querySelector('dd')) : [...row.querySelectorAll('.journey-step-number, .panel-step-name, .panel-step-sub')].map(text).join(' ')))]),
    entries: [...panel.querySelectorAll('.facts-entry')].map((entry) => [...entry.querySelectorAll('.fact-name, .fact-group, .fact-value-text, .facts-where')].map(text).filter((each) => each !== '').join(' ')),
    open: panel.querySelector('.panel-open')?.getAttribute('href') ?? null,
  };
})()`;
type Panel = { back: boolean; head: string; facts: string[]; sections: string[][]; entries: string[]; open: string | null };
const panel = (send: Send, holds: (read: Panel | 'closed') => boolean) => until<Panel | 'closed'>(send, PANEL, holds);

const unpaid = 'ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok.ok.ok.ok.ok.ok';
const holdEntry = '.facts-entry[data-data="data-hold"]';
const visibleText = (send: Send, selector: string) => waitFor(send, `document.querySelector(${JSON.stringify(selector)})?.innerText`);

/** Long journeys and histories can put the desired row outside the visible part of the list. */
async function scrollAndClick(send: Send, selector: string, words = '') {
  const found = await waitFor(send, `(() => {
    const row = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.includes(${JSON.stringify(words)}));
    if (!row) return false;
    row.scrollIntoView({ block: 'center' });
    const box = row.getBoundingClientRect();
    return row.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  })()`);
  expect(found, `${selector} ${words}`).toBe(true);
  await clickOn(send, selector, words);
}

test.skipIf(SKIPPED).concurrent('Need places the change status above the request and separates answers, assumptions and checks', async () => {
  const request = { name: 'Refunds', prompt: 'Agree on a deadline.' };
  const records = {
    ...enteringModel(),
    'change-refund': { ...request, given: ['Fourteen days.'], assumed: ['Count calendar days.'] },
    'change-applied': { ...request, status: 'applied' },
    'change-rejected': { ...request, status: 'rejected', why: 'Keep the existing policy.' },
    'change-broken': { ...request, update: { 'apps/app-missing': { name: 'Missing' } } },
  };
  await inChrome(async (send, address) => {
    const visit = async (id: string, status: string) => {
      await send('Page.navigate', { url: address + '/changes/change-' + id });
      expect(await visibleText(send, 'article.change-article .record-marks')).toBe('Change · ' + status);
      expect(await visibleText(send, '.article-intro .panel-text')).toBe(request.prompt);
    };
    await visit('refund', 'Open');
    expect(await visibleText(send, '[aria-label="From the requester"] li')).toBe('Fourteen days.');
    expect(await visibleText(send, '[aria-label="Assumptions"] li')).toBe('Count calendar days.');
    expect(await visibleText(send, '[aria-label="Model check"]')).toContain('No new problems');
    for (const width of [1280, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, `(() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const label = bounds('article section h2'), body = bounds('article section .panel');
        return document.documentElement.scrollWidth === ${width} && bounds('.record-marks').bottom <= bounds('main h1').top
          && (${width} < 530 ? label.bottom <= body.top : label.right <= body.left);
      })()`)).toBe(true);
    }
    await visit('applied', 'Applied');
    expect(await visibleText(send, '[aria-label="Model check"]')).toContain('Only the change file was checked.');
    expect(await visibleText(send, '[aria-label="Review"]')).toContain('Not reviewed yet');
    await visit('rejected', 'Rejected');
    expect(await visibleText(send, '[aria-label="Reason for rejection"]')).toContain('Keep the existing policy.');
    await visit('broken', 'Open');
    expect(await visibleText(send, '[aria-label="Model check"]')).toContain('Preview unavailable');
    expect(await visibleText(send, '[aria-label="Model check"] .problem-place')).toContain('change-broken.yaml');
    expect(await waitFor(send, 'document.documentElement.scrollWidth')).toBe(320);
  }, { name: 'Shop', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Review distinguishes unreadable files and missing addresses from a decision that needs another reading', async () => {
  const change = { name: 'Refunds', prompt: 'Agree on a deadline.', update: { 'flows/flow-pay-back': { name: 'Return the money' } } };
  const question = { name: 'Refund limit', severity: 'question', finding: 'The refund has no deadline.', recommendation: 'How long?', about: ['need'] };
  const answer = { ...question, status: 'settled', comments: [{ by: 'person', say: 'Fourteen days.' }] };
  const draft = { name: 'Delivery', prompt: 'Add a delivery.' };
  const records = {
    ...enteringModel(),
    'change-refund': { ...change, given: ['Fourteen days.'] },
    'review-refund': { read: changeMark(change), points: { window: answer } },
    'change-bad': draft,
    'review-bad': { read: changeMark(draft), points: { lost: { ...question, severity: 'note', about: ['flows/flow-gone'] } } },
    'change-unreadable': { name: 'Unreadable', prompt: 'Draft a change.' },
    'review-unreadable': 'read: [',
  };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/changes' });
    expect(await waitFor(send, `[...document.querySelectorAll('main .row-list-heading span')].map(head => head.textContent).join(' | ')`)).toBe('Change | Status');
    for (const id of ['bad', 'unreadable', 'refund']) {
      expect(await waitFor(send, `[...document.querySelectorAll('a[href="/changes/change-${id}"] .row-cell')].map(cell => cell.textContent).join(' | ')`)).toBe('Open');
    }
    await click(send, 'a[href="/changes/change-refund"]');
    expect(await visibleText(send, 'section[aria-label="Review"]')).toContain('Needs another reading');
    await click(send, 'nav[aria-label="The change"] a[href="/changes/change-refund/review"]');
    expect(await visibleText(send, '.review-progress')).toContain('Needs another reading');
    expect(await waitFor(send, `document.querySelector('.point-toggle')?.getAttribute('aria-expanded')`)).toBe('false');
    await click(send, '.point-toggle');
    expect(await visibleText(send, '.point-thread')).toContain('Person Fourteen days.');
    for (const id of ['bad', 'unreadable']) {
      await send('Page.navigate', { url: address + '/changes/change-' + id + '/review' });
      expect(await waitFor(send, `document.querySelector('main')?.textContent.includes('Invalid review')`)).toBe(true);
    }
  }, { name: 'Shop', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Review opens the first flow inside a call, even when another proposed scenario cannot be read', async () => {
  const change = {
    name: 'Refunds', prompt: 'Check the release.',
    update: { 'flows/flow-release': { name: 'Release the reserved order' } },
    add: { 'scenarios/scenario-check': { feature: 'feature-refund', steps: [{ flow: 'flow-hold', on: { ok: 'done' } }], ends: { done: { name: 'Checked.' } } } },
  };
  const points = {
    release: { name: 'Release', severity: 'block', finding: 'An order may stay held.', recommendation: 'Show who releases it.', about: ['scenarios/scenario-refund#scenario-roll-back'] },
    check: { name: 'Check', severity: 'question', finding: 'The order is held.', recommendation: 'How long?', about: ['scenarios/scenario-check#done'], show: { kind: 'trace', scenario: 'scenario-check', took: ['ok'], ending: 'done' } },
  };
  const records = { ...enteringModel(), 'change-refund': change, 'review-refund': { read: changeMark(change), points } };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/changes/change-refund/review' });
    expect(await waitFor(send, `[...document.querySelectorAll('.points h2')].map(heading => heading.innerText).join(' | ')`)).toBe('To fix | Needs your decision');
    await scrollAndClick(send, '.point-toggle', 'Check');
    expect(await visibleText(send, '.review-evidence')).toContain('Walk unavailable. Check scenario-check.');
    await scrollAndClick(send, '.point-toggle', 'Release');
    await scrollAndClick(send, '.point-about a[href$="#scenario-roll-back"]');
    const landed = await page(send, (state) => state.title === 'Release the reserved order' && state.search.includes('&at=2'));
    expect(landed.search).toBe('?case=1&took=ok.ok.ok&at=2');
  }, { name: 'Shop', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Review opens a removed step on the baseline when the only saved journey skips it', async () => {
  const finish = { flow: 'flow-pay-back', on: { ok: 'done' } };
  const scenario = {
    name: 'Refund after shipping', feature: 'feature-refund', init: { 'data-order': { status: ['shipped', 'reserved'] } },
    steps: [{ stage: 'Ship' }, { flow: 'flow-ship', when: { 'data-order': { status: 'reserved' } } }, finish],
    ends: { done: { name: 'Refunded.' } },
  };
  const change = { name: 'Refunds', prompt: 'Allow refunds before shipping.', update: { 'scenarios/scenario-ship': { steps: [finish] } } };
  const point = {
    name: 'Shipping', severity: 'question', finding: 'A refund used to require shipping.', recommendation: 'Can we refund a reservation?',
    about: ['scenarios/scenario-ship#flow-ship'], show: { kind: 'trace', model: 'before', scenario: 'scenario-ship', case: 2, took: ['ok', 'ok'], at: 1, ending: 'done' },
  };
  const records = {
    ...enteringModel(), 'flow-ship': DIRTY['flow-ship'], 'scenario-ship': scenario,
    'change-refund': change, 'review-refund': { read: changeMark(change), points: { shipping: point } },
  };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/changes/change-refund/review' });
    await click(send, '.point-toggle');
    expect(await visibleText(send, '.review-evidence > [aria-live]')).toContain('Ship the order');
    await scrollAndClick(send, '.point-about a[href$="#flow-ship"]');
    const landed = await page(send, (state) => state.title === 'Ship the order' && state.search === '?case=2');
    expect(landed.title).toBe('Ship the order');
    expect(landed.search).toBe('?case=2');
    expect(await waitFor(send, 'location.pathname')).toBe('/scenarios/scenario-ship');
  }, { name: 'Shop', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Review shows the edited group badge in the diagram without a second label below it', async () => {
  const change = { name: 'Signing', prompt: 'Name the corporate group.', update: { 'groups/group-corporate-crypto': { name: 'Corporate crypto' } } };
  const point = {
    name: 'Key ownership', severity: 'question', about: ['components/component-kms'], finding: 'Keys are shared.', recommendation: 'Who owns them?',
    show: { kind: 'diagram', focus: ['component-kms'] },
  };
  const records = { ...SIGNING, 'change-signing': change, 'review-signing': { read: changeMark(change), points: { keys: point } } };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/changes/change-signing/review' });
    await click(send, '.point-toggle');
    expect(await visibleText(send, '.review-evidence .react-flow__nodes')).toContain('Corporate crypto');
    expect(await visibleText(send, '.review-evidence')).not.toContain('~ Corporate crypto');
    expect(await waitFor(send, `!document.querySelector('.review-evidence .review-actions')`)).toBe(true);
  }, { name: 'Signing', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('A silent or failed layout worker can be replaced without reloading the page', async () => {
  await inChrome(async (send, address) => {
    // Drop the first request, fail the replacement, then let the real worker run.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const RealWorker = window.Worker;
      window.started = 0;
      window.stopped = 0;
      window.Worker = class {
        constructor(url) {
          window.started++;
          if (started === 2) setTimeout(() => this.onerror(new ErrorEvent('error')), 0);
          if (started > 2) return new RealWorker(url);
        }
        postMessage() {}
        terminate() { window.stopped++; }
      };` });
    await send('Page.navigate', { url: address + '/?depth=containers' });
    expect(await waitFor(send, 'window.started')).toBe(1);
    await pause(1000);
    for (const count of [1, 2]) {
      expect(await waitFor(send, `window.stopped === ${count} && !!document.querySelector('[role=alert] .canvas-caption')`)).toBe(true);
      await click(send, '.diagram-retry button');
    }
    expect(await waitFor(send, `window.started === 3 && !!document.querySelector('.react-flow__edge-path')`)).toBe(true);
    expect(await waitFor(send, 'location.search')).toBe('?depth=containers');
  });
}, 60_000);

test.skipIf(SKIPPED).concurrent('A connection at Fit keeps its pointer target in screen pixels', async () => {
  await inChrome(async (send, address) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 680, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: address + '/' });
    const path = '.react-flow__edge-path';
    const { x, y } = await centreOf(send, path);
    const zoom = await waitFor(send, `document.querySelector('${path}').getScreenCTM().a`);
    expect(Number(zoom) * 12).toBeLessThan(8);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y: y + 8, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    }
    expect(await waitFor(send, `document.querySelector('.panel-open')?.pathname`)).toBe('/connections/connection-order');
  }, { name: 'Orders', records: {
    'systems/system-shop.yaml': 'name: Shop',
    'systems/system-courier.yaml': 'name: Courier\nexternal: true',
    'connections/connection-order.yaml': 'from: system-shop\nto: system-courier',
  } });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Architecture adjusts labels to zoom and keeps the selected path, depth and scope visible', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/?depth=containers' });
    const billing = '[data-id="app-billing"] .architecture-node';
    const graph = `(() => {
      const zoom = [...document.querySelectorAll('.react-flow__controls button')].map(button => button.getBoundingClientRect());
      return zoom.length === 3 && getComputedStyle(document.querySelector('.react-flow__controls')).boxShadow === 'none' &&
        zoom.every((button, i) => button.left === zoom[0].left &&
        button.bottom <= innerHeight && (!i || button.top >= zoom[i - 1].bottom)) &&
        !!document.querySelector('.react-flow__background pattern circle') && !document.querySelector('.react-flow__minimap');
    })()`;
    expect(await waitFor(send, graph)).toBe(true);
    const label = `(() => {
      const node = document.querySelector('${billing}');
      const name = node.querySelector('strong'), icon = node.querySelector('.tile');
      return [getComputedStyle(name).fontSize, icon.offsetWidth, getComputedStyle(node).borderWidth, getComputedStyle(node).borderRadius];
    })()`;
    expect(await waitFor(send, `document.querySelector('.zoom-overview') && ${label}`)).toEqual(['16px', 0, '1px', '8px']);
    await click(send, '.react-flow__controls-zoomin');
    expect(await waitFor(send, `!document.querySelector('.zoom-overview') && ${label}`)).toEqual(['13px', 18, '1px', '8px']);
    expect(await waitFor(send, `(() => {
      const icon = document.querySelector('${billing} .tile');
      const style = getComputedStyle(icon);
      return [style.color, style.backgroundColor];
    })()`)).toEqual(['rgb(224, 175, 104)', 'rgba(0, 0, 0, 0)']);
    await click(send, '.react-flow__controls [aria-label="Fit"]');
    expect(await waitFor(send, `!!document.querySelector('.zoom-overview')`)).toBe(true);
    expect(await waitFor(send, `(() => {
      const bar = document.querySelector('.top-header');
      const tabs = bar.querySelector('.tabs-pill').getBoundingClientRect();
      const bounds = bar.getBoundingClientRect();
      return Math.abs(tabs.left + tabs.right - bounds.left - bounds.right) < 1 &&
        !bar.querySelector('[aria-label="Go back"], [aria-label="Go forward"]');
    })()`)).toBe(true);
    await click(send, billing);
    expect(await visibleText(send, '.panel-name')).toBe('Billing service');
    const outline = `(() => {
      const card = document.querySelector('.graph-inspector .inspector-card');
      const action = card.querySelector('.panel-open');
      return Boolean(card.querySelector('.tile svg')) && getComputedStyle(card).textAlign === 'center' &&
        !action.querySelector('svg') && action.pathname === '/models/app-billing' &&
        getComputedStyle(action).backgroundColor === getComputedStyle(card.closest('aside')).backgroundColor &&
        getComputedStyle(action).borderColor !== getComputedStyle(action).backgroundColor &&
        card.scrollWidth === card.clientWidth;
    })()`;
    expect(await waitFor(send, outline)).toBe(true);
    expect(await waitFor(send, `[...document.querySelectorAll('.inspector-card > :not(.tile)')].map(el => el.textContent)`)).toEqual([
      'Billing service', 'App · service', "Holds the fare on the rider's card, then charges it or releases it.", 'Open full model',
    ]);
    expect(await waitFor(send, graph)).toBe(true);
    expect(await waitFor(send, `getComputedStyle(document.querySelector('${billing}')).borderWidth`)).toBe('2px');
    const path = (state: string) => `(() => {
      const line = document.querySelector('.react-flow__edge.${state} .react-flow__edge-path');
      if (line) return [getComputedStyle(line).stroke, getComputedStyle(line).strokeWidth];
    })()`;
    expect(await waitFor(send, path('lit'))).toEqual(['rgb(255, 255, 255)', '2.2px']);
    expect(await waitFor(send, path('faded'))).toEqual([expect.any(String), '1.6px']);

    for (const width of [390, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, graph)).toBe(true);
      expect(await waitFor(send, outline)).toBe(true);
      expect(await waitFor(send, `(() => {
        const bounds = selector => document.querySelector(selector)?.getBoundingClientRect();
        const rider = bounds('[data-id="person-rider"] .architecture-node');
        const node = bounds('${billing}'), sheet = bounds('.side-panel-sheet');
        return rider && node && sheet && rider.bottom < node.top && node.bottom <= sheet.top && node.left >= 0 && node.right <= innerWidth;
      })()`)).toBe(true);
      expect(await waitFor(send, `(() => {
        const tabs = document.querySelector('.top-header .tabs-pill').getBoundingClientRect();
        const scope = document.querySelector('.top-header .menu-button').getBoundingClientRect();
        return document.documentElement.scrollWidth === ${width} && scope.right <= ${width} && tabs.top >= scope.bottom;
      })()`)).toBe(true);
    }

    // On a short scenario sheet the description must scroll past the close button.
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 680, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: address + '/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.ok.ok.ok.ok.no-answer' });
    await click(send, billing);
    expect(await waitFor(send, outline)).toBe(true);
    expect(await waitFor(send, `(() => {
      const sheet = document.querySelector('.side-panel-sheet');
      const close = sheet.querySelector('.inspector-close').getBoundingClientRect();
      const copy = sheet.querySelector('.panel-text').getBoundingClientRect();
      return copy.right <= close.left;
    })()`)).toBe(true);
    await scrollAndClick(send, '.panel-open');
    expect(await waitFor(send, "location.pathname === '/models/app-billing'")).toBe(true);

    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: address + '/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok.ok.ok.ok' });
    expect(await waitFor(send, `document.querySelectorAll('.outcome-values strong').length === 4 && document.fonts.status === 'loaded'`)).toBe(true);
    expect(await visibleText(send, '.outcome-status')).toBe('Checks passed');
    expect(await waitFor(send, `[...document.querySelectorAll('.outcome-values strong')].map(node => node.innerText)`)).toEqual(['cancelled', 'free', 'release-due', 'sent']);
    expect(await waitFor(send, `document.querySelector('.outcome-details:not([open])') !== null`)).toBe(true);
    await click(send, '.outcome-details summary');
    expect(await waitFor(send, `document.querySelectorAll('.outcome-details[open] .outcome-row').length === 4`)).toBe(true);
    await click(send, '.scenario-views a:last-child');
    expect(await waitFor(send, `location.search.includes('view=overview') && !!document.querySelector('.outcome-details:not([open])')`)).toBe(true);
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect(await waitFor(send, `!location.search.includes('view=overview') && !!document.querySelector('.outcome-details[open]')`)).toBe(true);
    expect(await waitFor(send, `[...document.querySelectorAll('.outcome-row')].find(row => row.querySelector('strong').innerText === 'release-due')?.querySelector('.outcome-allowed').innerText`)).toBe('released or expired or release-due');
    expect(await waitFor(send, `(() => {
      const current = document.querySelector('.journey-end[aria-current=step]')?.getBoundingClientRect();
      const list = document.querySelector('.journey-steps').getBoundingClientRect();
      return current && current.top >= list.top && current.bottom <= list.bottom;
    })()`)).toBe(true);
    for (const width of [1280, 390, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, graph)).toBe(true);
      expect(await waitFor(send, `[...document.querySelectorAll('.outcome-row')].every(row => {
        const text = selector => {
          const range = document.createRange();
          range.selectNodeContents(row.querySelector(selector));
          return range.getBoundingClientRect();
        };
        const a = text('.outcome-actual'), b = text('.outcome-allowed');
        const mark = row.querySelector('.outcome-check').getBoundingClientRect();
        return a.width && b.width && mark.width && a.right <= mark.left &&
          (a.right <= b.left && b.right <= mark.left || a.bottom <= b.top && mark.bottom <= b.top);
      })`)).toBe(true);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 1, mobile: false });
    await scrollAndClick(send, '.outcome-details summary');
    await scrollAndClick(send, '.outcome-details summary');
    expect(await waitFor(send, `(() => {
      const bar = document.querySelector('.journey-bar').getBoundingClientRect();
      const first = document.querySelector('.outcome-details[open] .outcome-row')?.getBoundingClientRect();
      return first && first.top >= bar.top && first.bottom <= bar.bottom;
    })()`)).toBe(true);
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('A short scenario window keeps the zoom column and the focused hold in view', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    // The CSS viewport of a 1280 by 800 browser at 200% zoom.
    await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 2, mobile: false });
    const url = address + '/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok.ok.ok.ok';
    const controls = `(() => {
      const field = document.querySelector('.canvas-frame')?.getBoundingClientRect();
      const zoom = document.querySelector('.react-flow__controls')?.getBoundingClientRect();
      return zoom && field && zoom.top >= field.top && zoom.bottom <= Math.min(field.bottom, innerHeight);
    })()`;
    await send('Page.navigate', { url });
    expect(await waitFor(send, controls)).toBe(true);
    await send('Page.navigate', { url: url + '&at=10' });
    await clickOn(send, 'button.journey-control', 'Facts');
    expect(await visibleText(send, holdEntry)).toContain('Recorded result · updated · Step 9');
    expect(await waitFor(send, `(() => {
      const body = document.querySelector('.panel-body').getBoundingClientRect();
      const card = document.querySelector('${holdEntry}');
      card.focus();
      const box = card.getBoundingClientRect();
      return box.top >= body.top && box.bottom <= body.bottom && body.bottom <= innerHeight;
    })()`)).toBe(true);
    expect(await waitFor(send, controls)).toBe(true);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, `!!document.querySelector('.side-panel-sheet') && ${controls}`)).toBe(true);
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Opening a step from an expanded ending matches a reload and Back restores the Steps control', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const url = address + '/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok.ok.ok.ok';
    const transform = `document.querySelector('.react-flow__viewport')?.style.transform`;
    const draw = `document.fonts.status === 'loaded' && document.querySelector('.react-flow__edge-path')`;
    const row = '.journey-step[data-position="10"]';
    const frame = () => send('Runtime.evaluate', {
      expression: 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))',
      awaitPromise: true,
    });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    for (const width of [1280, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url });
      expect(await waitFor(send, `!!(${draw})`)).toBe(true);
      // Reloading the same history entry at the next width can keep it open.
      if (await waitFor(send, `document.querySelector('.outcome-details')?.open ? 'open' : 'closed'`) === 'closed') {
        await scrollAndClick(send, '.outcome-details summary');
      }
      expect(await waitFor(send, `!!document.querySelector('.outcome-details[open]')`)).toBe(true);
      await frame();
      const ending = await waitFor(send, transform);
      if (width === 390) await click(send, '.drawer-button');
      await scrollAndClick(send, row);
      expect(await waitFor(send, `location.search.endsWith('&at=10') && ${transform} !== '${ending}'`)).toBe(true);
      await frame();
      const step = await waitFor(send, transform);
      const started = await waitFor(send, 'performance.timeOrigin');
      await send('Page.reload');
      expect(await waitFor(send, `performance.timeOrigin !== ${started} && !!(${draw})`)).toBe(true);
      await frame();
      expect(await waitFor(send, transform), `Step at ${width}px, starting from ${ending}`).toBe(step);
      await send('Runtime.evaluate', { expression: 'history.back()' });
      expect(await waitFor(send, `location.href === '${url}' && !!document.querySelector('.outcome-details[open]') &&
        document.activeElement.matches('${width === 390 ? '.drawer-button' : row}')`)).toBe(true);
    }
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Architecture restores the inspected record and manual viewport per browser history entry', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    const go = (direction: 'back' | 'forward') => send('Runtime.evaluate', { expression: `history.${direction}()` });
    const transform = `document.querySelector('.react-flow__viewport')?.style.transform`;
    const snapshot = `document.querySelector('.react-flow__edge-path') && [
      location.href, document.querySelector('.tabs-pill [aria-current]')?.innerText,
      document.querySelector('.top-header .menu-button')?.innerText,
      document.querySelector('.react-flow__node.picked,.react-flow__edge.picked')?.dataset.id,
      document.querySelector('.panel-open')?.pathname, document.querySelector('.inspector-pages span')?.innerText, ${transform}
    ]`;
    const url = address + '/?depth=containers&focus=system-rides';
    await send('Page.navigate', { url: address + '/?depth=containers' });
    await centreOf(send, '[data-id="app-billing"] .architecture-node');
    const fit = await waitFor(send, transform);
    await click(send, '[data-id="app-billing"] .architecture-node');
    expect(await waitFor(send, `${transform} !== '${fit}'`)).toBe(true);
    await click(send, '.inspector-close');
    expect(await waitFor(send, `${transform} === '${fit}'`)).toBe(true);
    await send('Page.navigate', { url });
    await click(send, '[data-id="app-billing"] .architecture-node');
    expect(await visibleText(send, '.panel-name')).toBe('Billing service');
    const before = await waitFor(send, transform);
    await click(send, '.react-flow__controls-zoomin');
    const zoomed = await waitFor(send, `${transform} !== '${before}' && ${transform}`);
    expect(zoomed).toBeTruthy();

    // Pan after opening the panel. Reopening it must not move the drawing again.
    const { x, y } = await centreOf(send, '.react-flow__pane');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 110, y: y + 85, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 110, y: y + 85, button: 'left', buttons: 0, clickCount: 1 });
    const panned = await waitFor(send, `${transform} !== '${zoomed}' && ${transform}`);
    expect(panned).toBeTruthy();
    const billing = [url, 'Containers', 'City rides', 'app-billing', '/models/app-billing', null, panned];
    expect(await waitFor(send, snapshot)).toEqual(billing);
    // A width change need not fire a move. The inspector should still save this exact view.
    await send('Emulation.setDeviceMetricsOverride', { width: 1240, height: 800, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, snapshot)).toEqual(billing);
    await click(send, '.panel-open');
    expect(await visibleText(send, '.model-article h1')).toBe('Billing service');
    await go('back');
    expect(await waitFor(send, snapshot)).toEqual(billing);

    await clickOn(send, '.tabs-pill a', 'Systems');
    const line = 'system-push->system-rides';
    await centreOf(send, `.react-flow__edge[data-id="${line}"] .react-flow__edge-path`);
    const systemFit = await waitFor(send, transform);
    await click(send, `.react-flow__edge[data-id="${line}"] .react-flow__edge-path`);
    await click(send, '[aria-label="Next connection"]');
    await click(send, '[aria-label="Next connection"]');
    const path = '/connections/connection-notifier-push';
    const shared = [address + '/', 'Systems', null, line, path, '3 of 3', await waitFor(send, transform)];
    expect(await waitFor(send, snapshot)).toEqual(shared);
    await click(send, '.panel-open');
    expect(await waitFor(send, `location.pathname === '${path}'`)).toBe(true);
    await send('Page.reload');
    expect(await waitFor(send, `performance.getEntriesByType('navigation')[0]?.type === 'reload' && !!document.querySelector('h1')`)).toBe(true);
    await go('back');
    expect(await waitFor(send, snapshot)).toEqual(shared);
    await centreOf(send, '.react-flow__node-box');
    expect(await waitFor(send, snapshot)).toEqual(shared);

    // Picks, paging and moving the canvas must not introduce their own Back stops.
    await go('back');
    expect(await waitFor(send, `location.href === '${url}' && ${snapshot}`)).toEqual(billing);
    await go('forward');
    expect(await waitFor(send, `location.search === '' && ${snapshot}`)).toEqual(shared);
    await press(send, 'Escape');
    expect(await waitFor(send, `!document.querySelector('.graph-inspector')`)).toBe(true);
    expect(await waitFor(send, `${transform} === '${systemFit}'`)).toBe(true);
    await go('forward');
    expect(await waitFor(send, `location.pathname === '${path}'`)).toBe(true);
    await go('back');
    expect(await waitFor(send, snapshot)).toEqual([address + '/', 'Systems', null, null, null, null, systemFit]);
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('A diagram has one Tab stop and returns keyboard focus to the inspected box, connection or store row', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const active = 'document.activeElement';
    const focus = (selector: string) => send('Runtime.evaluate', { expression: `document.querySelector('${selector}').focus()` });
    const id = () => waitFor(send, active + '.dataset.id');
    const stops = `[...document.querySelectorAll('.react-flow [tabindex="0"], .react-flow button')].filter(el =>
      el.tabIndex === 0 && !el.closest('.react-flow__controls')).length`;
    const billing = async () => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'b', code: 'KeyB', windowsVirtualKeyCode: 66, text: 'b' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'b', code: 'KeyB', windowsVirtualKeyCode: 66 });
      expect(await id()).toBe('app-billing');
    };
    await send('Page.navigate', { url: address + '/?depth=containers' });
    expect(await waitFor(send, `document.querySelector('.react-flow__edge-path') && ${stops}`)).toBe(1);
    const matching = await centreOf(send, '[data-id="app-matching"] .architecture-node');
    const pointerLine = `!!document.querySelector('.react-flow__edge.lit[data-id="app-api->app-matching"]')`;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...matching });
    expect(await waitFor(send, pointerLine)).toBe(true);
    await focus('.menu-button');
    await key(send, 'Tab');
    expect(await id()).toBe('person-driver');
    await press(send, 'ArrowRight');
    expect(await id()).toBe('person-rider');
    await billing();
    expect(await waitFor(send, `!(${pointerLine}) && !!document.querySelector('.react-flow__edge.lit[data-id="app-api->app-billing"]')`)).toBe(true);
    await key(send, 'Enter');
    expect(await visibleText(send, '.panel-name')).toBe('Billing service');
    expect(await waitFor(send, `${active}.matches('.graph-inspector')`)).toBe(true);
    await press(send, 'Escape');
    expect(await id()).toBe('app-billing');
    await press(send, 'ArrowDown');
    const line = 'app-api->app-billing';
    expect(await id()).toBe(line);
    expect(await waitFor(send, `${active}.getAttribute('aria-label')`)).toBe('Ride API to Billing service');
    expect(await visibleText(send, '.diagram-keys strong')).toBe('Ride API → Billing service');
    expect(await waitFor(send, `document.querySelectorAll('.react-flow__edge.lit').length`)).toBe(1);
    await press(send, 'ArrowDown');
    expect(await id()).toBe('app-billing->system-payment');
    await press(send, 'ArrowUp');
    expect(await id()).toBe(line);
    await key(send, 'Enter');
    expect(await waitFor(send, `${active}.matches('.graph-inspector')`)).toBe(true);
    for (let i = 0; i < 5 && await waitFor(send, active + '.tagName') !== 'A'; i++) await key(send, 'Tab');
    expect(await waitFor(send, `${active}.matches('.panel-open')`)).toBe(true);
    await key(send, 'Enter');
    expect(await waitFor(send, `location.pathname.startsWith('/connections/')`)).toBe(true);
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect(await waitFor(send, `${active}.matches('.panel-open')`)).toBe(true);
    await press(send, 'Escape');
    expect(await id()).toBe(line);
    // Crossing the portrait breakpoint replaces the whole drawing,
    // including the focused SVG line. Wait for the new copy.
    await send('Runtime.evaluate', { expression: 'window.previousLine = document.activeElement' });
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, `!window.previousLine.isConnected && ${active}.dataset.id`)).toBe(line);
    await press(send, 'ArrowUp');
    expect(await id()).toBe('app-billing');
    await key(send, 'Tab');
    expect(await waitFor(send, `${active}.matches('.react-flow__controls-zoomin') && !document.querySelector('.diagram-keys')`)).toBe(true);

    // At a narrow width, a dimmed connection can still take focus. Arrows
    // in the drawing must never take a result or undo a step of the journey.
    const url = address + '/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.ok.ok.ok.ok.no-answer';
    await send('Page.navigate', { url });
    // Store buttons can mount before React Flow's onInit sets the single tab stop.
    expect(await waitFor(send, `document.querySelector('.diagram-row') && document.querySelector('.react-flow__edge-path') && ${stops} === 1`)).toBe(true);
    await focus('.react-flow [tabindex="0"]');
    await press(send, 'ArrowLeft');
    await billing();
    await press(send, 'ArrowDown');
    expect(await id()).toBe(line);
    expect(await waitFor(send, `getComputedStyle(${active}.querySelector('.react-flow__edge-path')).strokeWidth`)).toBe('3px');
    await key(send, ' ');
    expect(await waitFor(send, `${active}.matches('.graph-inspector.side-panel-sheet')`)).toBe(true);
    await press(send, 'Escape');
    expect(await id()).toBe(line);
    await press(send, 'Home');
    const rowIndex = await waitFor(send, `[...document.querySelectorAll('.react-flow__node-box, .react-flow__node-frame, .diagram-group, .diagram-row')].findIndex(el => el.matches('.diagram-row'))`);
    for (let i = 0; i < Number(rowIndex); i++) await press(send, 'ArrowRight');
    const row = await waitFor(send, active + '.dataset.item');
    expect(row).toBeTruthy();
    await key(send, 'Enter');
    expect(await waitFor(send, `${active}.matches('.side-panel-sheet')`)).toBe(true);
    await press(send, 'Escape');
    expect(await waitFor(send, active + '.dataset.item')).toBe(row);
    expect(await waitFor(send, stops)).toBe(1);
    expect(await waitFor(send, 'location.href')).toBe(url);
  }, { name: 'City rides', records });
}, 60_000);

// Chrome reports the new width before the media query has folded the sidebar.
// Measure only once the intended page and its available column width agree.
const listReady = (path: string, width: number) => `location.pathname === '${path}' && innerWidth === ${width} &&
  document.querySelector('.app-shell')?.classList.contains('app-shell-folded') === ${width < 1000} && document.fonts.status === 'loaded'`;

test.skipIf(SKIPPED).concurrent('List details follow the column heading on desktop and the full name at every depth on phones', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    for (const page of ['models', 'features', 'connections', 'rules', 'changes']) {
      await send('Page.navigate', { url: address + '/' + page });
      for (const width of [1280, 390, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        const misplaced = await waitFor(send, `${listReady('/' + page, width)} && document.querySelector('.row-grid .row-cell') &&
          [...document.querySelectorAll('.row-grid')].filter(row => {
            const name = row.querySelector('.row-name');
            const detail = row.querySelector('.row-cell');
            if (row.clientHeight < 44 || name.scrollWidth > name.clientWidth + 1 || detail.scrollWidth > detail.clientWidth + 1) return true;
            if (!detail.textContent) return false;
            const label = name.getBoundingClientRect();
            const value = detail.getBoundingClientRect();
            if (innerWidth <= 390) return value.top < label.bottom || Math.abs(value.left - label.left) > 1;
            const heading = row.closest('.panel').querySelector('.row-list-heading > :last-child');
            return Math.abs(value.left - heading.getBoundingClientRect().left) > 1 || Math.abs(value.top - label.top) > 1;
          }).map(row => row.innerText)`);
        expect(misplaced, page + ' at ' + width).toEqual([]);
      }
    }
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Article and change rows keep icons beside the first line and expanded text under the name', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const change = '/changes/change-late-cancel-fee/';
    for (const [path, selector, body] of [
      ['/models/app-billing', '.row-grid'],
      ['/features/feature-take-a-ride', '.row-grid'],
      [change + 'records', '.written-toggle', '.written-path'],
      [change + 'review', 'button.point-toggle', '.point-line'],
      [change + 'scenarios', '.scenario-link'],
    ] as const) {
      await send('Page.navigate', { url: address + path });
      if (body) await click(send, selector);
      for (const width of [1280, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        const misplaced = await waitFor(send, `${listReady(path, width)} && document.querySelector('${body ?? selector}') &&
          [...document.querySelectorAll('${selector}')].filter(row => {
            const name = row.querySelector('.row-name, .written-name, .point-name, .scenario-name');
            const label = name.getBoundingClientRect();
            const icon = row.querySelector('.tile, :scope > svg').getBoundingClientRect();
            const line = parseFloat(getComputedStyle(name).lineHeight);
            if (Math.abs(icon.top + icon.height / 2 - label.top - line / 2) > 1) return true;
            if (row.getAttribute('aria-expanded') !== 'true') return false;
            const text = document.getElementById(row.getAttribute('aria-controls')).querySelector('${body}');
            return Math.abs(text.getBoundingClientRect().left - label.left) > 1;
          }).map(row => row.innerText)`);
        expect(misplaced, path + ' at ' + width).toEqual([]);
      }
    }
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Records groups edits and shows source links and full files only in expanded rows', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const url = address + '/changes/change-late-cancel-fee/records';
    await send('Page.navigate', { url });
    expect(await visibleText(send, '.records-article .record-title')).toBe('Records');
    expect(await waitFor(send, `[...document.querySelectorAll('.written-group')].map(group => [group.getAttribute('aria-label'), group.querySelectorAll('button[aria-expanded=false]').length])`))
      .toEqual([['Added', 6], ['Changed', 4], ['Removed', 1]]);
    expect(await waitFor(send, `!document.querySelector('.written-path, .written-name a, .written-lines, .written-all')`)).toBe(true);

    const flow = '#flow-check-late';
    await click(send, flow + ' .written-name');
    expect(await visibleText(send, flow + ' .written-path a')).toBe('flows/flow-check-late');
    expect(await waitFor(send, 'location.href')).toBe(url);
    await click(send, flow + ' .written-path a');
    expect(await waitFor(send, `location.hash === '${flow}' && !!document.querySelector('${flow} .written-lines')`)).toBe(true);
    await click(send, flow + ' .written-toggle');
    expect(await waitFor(send, `!document.querySelector('.written-path, .written-lines')`)).toBe(true);

    await send('Page.navigate', { url: url + '#flow-charge-fee' });
    expect(await visibleText(send, '#flow-charge-fee .written-lines')).toContain('No answer from the Payment service');
    expect(await waitFor(send, `document.querySelectorAll('.written-path').length`)).toBe(1);
    await send('Runtime.evaluate', { expression: `document.querySelectorAll('.written-toggle[aria-expanded=false]').forEach(button => button.click())` });
    expect(await waitFor(send, `document.querySelectorAll('.written-path a').length === 11 && document.querySelectorAll('.written-lines').length`)).toBe(7);
    expect(await waitFor(send, `document.querySelectorAll('.written-key').length`)).toBe(6);
    expect(await waitFor(send, `!document.querySelector('.written-body button')`)).toBe(true);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, 'document.documentElement.scrollWidth <= 320')).toBe(true);
    await scrollAndClick(send, '#app-billing .written-path a');
    expect(await visibleText(send, '.model-article h1')).toBe('Billing service');
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect(await waitFor(send, `document.querySelector('#flow-charge-fee .written-toggle')?.ariaExpanded`)).toBe('true');
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Need links to the block, Back restores its citation, and proposed records stay in the change', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const change = '/changes/change-late-cancel-fee';
    const enter = async (selector: string) => {
      expect(await waitFor(send, `document.querySelector('${selector}')?.focus() === undefined && document.activeElement.matches('${selector}')`)).toBe(true);
      await key(send, 'Enter');
    };
    const back = () => send('Runtime.evaluate', { expression: 'history.back()' });
    const focus = (selector: string) => waitFor(send, `document.activeElement.matches('${selector}')`);
    const source = '.point-about a[href*="outcome=ok#flow-charge-fee"]';
    const ending = '.point-about a[href$="#cancelled-with-fee"]';
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.navigate', { url: address + change });
    expect(await visibleText(send, '[aria-label="Model check"]')).toContain('No new problems');
    expect(await visibleText(send, 'section[aria-label="Review"]')).toContain('2 unresolved blocks');
    await enter('.change-article a[href*="/review#"]');
    expect(await focus('.point-toggle[aria-expanded=true]')).toBe(true);
    expect(await visibleText(send, '.change-name')).toContain('Charge a fee');
    await enter(source);
    expect(await focus('.written-citation')).toBe(true);
    expect(await visibleText(send, '#flow-charge-fee .written-citation')).toContain('The fee is taken');
    await back();
    expect(await focus(source)).toBe(true);
    await send('Runtime.evaluate', { expression: 'history.forward()' });
    expect(await focus('.written-citation')).toBe(true);
    await back();
    expect(await focus(source)).toBe(true);
    await enter(ending);
    expect(await waitFor(send, 'document.querySelector(".proposal-link")?.hash')).toBe('#point-fee-never-reaches-driver');
    await back();
    expect(await focus(ending)).toBe(true);
    await enter(ending);
    await click(send, '[data-id="app-billing"] .architecture-node');
    expect(await visibleText(send, '.graph-inspector .panel-text')).toContain('takes the fee');
    expect(await visibleText(send, '.panel-open')).toBe('Open proposed edit');
    await enter('.panel-open');
    expect(await focus('#app-billing .written-toggle[aria-expanded=true]')).toBe(true);
    expect(await visibleText(send, '#app-billing .written-path')).toContain('Current model');
    await enter('#app-billing .written-path a');
    expect(await visibleText(send, '.model-article .record-marks')).toContain('Current model');
    await back();
    expect(await focus('#app-billing .written-path a')).toBe(true);
    await back();
    expect(await focus('.graph-inspector .panel-open')).toBe(true);
    expect(await waitFor(send, `document.activeElement.getBoundingClientRect().bottom + 4 <=
      document.querySelector('.inspector-scroll').getBoundingClientRect().bottom`)).toBe(true);
    expect(await visibleText(send, '.graph-inspector .panel-text')).toContain('takes the fee');
    await enter('.proposal-link');
    expect(await focus('.point-toggle[aria-expanded=true]')).toBe(true);
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Review shows the checked journey, real storage, and links to the correct side', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  const file = 'reviews/review-late-cancel-fee.yaml';
  records[file] = records[file].replace('      - "need"', '      - "scenarios/scenario-cancel-a-ride#flow-ask-release"');
  await inChrome(async (send, address) => {
    const url = address + '/changes/change-late-cancel-fee/review';
    await send('Page.navigate', { url });
    expect(await visibleText(send, '.review-article h1')).toBe('Review');
    expect(await visibleText(send, '.review-article .record-marks')).toBe('Open');
    expect(await visibleText(send, '.review-rules summary')).toBe('5 of 5 rules hold');
    expect(await waitFor(send, `!document.querySelector('.review-progress, .points .written-all, .review-evidence')`)).toBe(true);
    expect(await waitFor(send, `[...document.querySelectorAll('.points')].map(group => [group.getAttribute('aria-label'), group.querySelectorAll('button[aria-expanded=false]').length])`))
      .toEqual([['To fix', 2], ['Needs your decision', 5], ['Notes', 3]]);
    await click(send, '.review-rules summary');
    expect(await waitFor(send, `document.querySelectorAll('.review-rules[open] li .mark').length`)).toBe(5);
    expect(await waitFor(send, `getComputedStyle(document.querySelector('.review-rules li')).listStyleType`)).toBe('disc');
    expect(await waitFor(send, `getComputedStyle(document.querySelector('.review-rules ul')).backgroundColor`)).toBe('rgba(0, 0, 0, 0)');
    await click(send, '.review-rules summary');
    await scrollAndClick(send, '.point-toggle', 'Nothing takes the fee');
    await scrollAndClick(send, '.point-toggle', 'No store keeps the fee');
    await scrollAndClick(send, '.point-toggle', 'A declined fee');
    expect(await waitFor(send, `document.querySelectorAll('.point-toggle[aria-expanded=true]').length`)).toBe(3);
    expect(await visibleText(send, '.review-evidence > [aria-live]')).toContain('Step 8');
    expect(await waitFor(send, `document.querySelector('.review-evidence a')?.getAttribute('href')`)).toBe('/changes/change-late-cancel-fee/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.late.ok.ok.ok.ok.declined.ok.ok.ok.ok.ok.ok&at=8');
    expect(await waitFor(send, `document.querySelector('a[href^="/scenarios/scenario-cancel-a-ride?step="]')?.hash`)).toBe('#flow-ask-release');
    const feeLinks = `[...document.querySelectorAll('a[href*="/records?outcome="][href$="#flow-charge-fee"]')].map(a => a.textContent)`;
    expect(await waitFor(send, feeLinks)).toEqual(expect.arrayContaining(['Take the fee from the hold · ok', 'Take the fee from the hold · declined']));
    expect(await waitFor(send, BOXES('store-db'))).toEqual(expect.arrayContaining(['system-rides', 'app-billing', 'store-db']));
    expect(await visibleText(send, '.review-evidence [data-item="resource-holds"]')).toContain('Card holds');
    expect(await visibleText(send, '.review-evidence')).not.toContain('~ Billing service');
    expect(await waitFor(send, `document.querySelectorAll('.review-actions').length`)).toBe(1);
    expect(await waitFor(send, `document.querySelectorAll('.review-evidence .react-flow__edge').length`)).toBe(1);
    await send('Runtime.evaluate', { expression: `document.querySelector('.review-evidence button[aria-label="Next step"]').click()` });
    expect(await waitFor(send, `document.querySelector('.review-evidence a')?.search.endsWith('&at=9')`)).toBe(true);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, `document.documentElement.scrollWidth <= 320 && document.querySelector('.review-evidence').getBoundingClientRect().right <= 320`)).toBe(true);
    await send('Runtime.evaluate', { expression: `document.querySelector('a[href$="/records#data-fee"]').click()` });
    expect(await waitFor(send, `document.querySelector('#data-fee .written-toggle')?.getAttribute('aria-expanded')`)).toBe('true');
  }, { name: 'City rides', records });
}, 90_000);

test.skipIf(SKIPPED).concurrent('an obsolete suffix or position never gets a pass for the shorter cancellation', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const path = '/scenarios/scenario-cancel-a-ride';
    const release = '?case=1&took=ok.ok.ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok.ok.ok.ok';
    const fee = '?case=1&took=ok.ok.late.ok.ok.ok.ok.ok.ok.ok.ok.ok.ok';
    for (const [prefix, issue] of [
      [path + release, '.obsolete'], [path + release, '&at=99'],
      [path + '#' + release.slice(1), '.obsolete'], ['/changes/change-late-cancel-fee' + path + fee, '.obsolete'],
    ]) {
      const url = address + prefix + issue;
      await send('Page.navigate', { url });
      expect(await visibleText(send, '.bar-text')).toContain(issue === '.obsolete' ? 'obsolete' : 'Position 99');
      await press(send, 'ArrowRight');
      expect(await waitFor(send, 'location.href')).toBe(url);
      expect(await waitFor(send, '!document.querySelector(".outcome-status, .result")')).toBe(true);
      await click(send, '.overview-link');
      expect(await visibleText(send, '.outcome-status')).toBe('Checks passed');
      expect(await waitFor(send, 'location.href')).toBe(address + prefix.replace('#', '?'));
    }
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Facts follows the same City Rides choices and keyboard focus, separating the decision from the save', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const url = `${address}/scenarios/scenario-finish-and-pay`;
    const run = async (open: boolean) => {
      await send('Page.navigate', { url });
      await page(send, (read) => read.search === '' && read.results.length === 1);
      expect(await waitFor(send, "[...document.querySelectorAll('.journey-stage')].map(h => h.textContent)")).toEqual(['Finish the ride', 'Collect the fare', 'Free the driver', 'Send the update']);
      if (open) {
        await clickOn(send, 'button.journey-control', 'Facts');
        expect(await visibleText(send, '.panel-head')).toBe('Fact');
      }
      await send('Runtime.evaluate', { expression: `document.querySelector('.result').focus()` });
      const trail = [];
      const outcomes = unpaid.split('.');
      for (const [i, id] of ['start', ...outcomes].entries()) {
        if (id === 'no-answer') await clickOn(send, '.result', 'No answer from the Payment service');
        else if (id === 'exhausted') await clickOn(send, '.result', 'The tries are used up');
        else if (i === outcomes.length) await clickOn(send, '.result', 'The Push service accepts');
        else await press(send, 'ArrowRight');
        const search = '?case=1' + (i ? `&took=${outcomes.slice(0, i).join('.')}` : '');
        const step = [1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10, 11, 12, 14, 'Ends'][i];
        const read = await page(send, (read) => read.search === search && read.rows.some((row) => row.startsWith(`> ${step} ·`)) && (i !== 5 || read.results.length === 5));
        expect(read.search).toBe(search);
        // The new row can paint before useFocusKept moves focus off the document body.
        const focus = await waitFor(send, `document.activeElement?.className`);
        expect(focus).toBeTruthy();
        trail.push([read.title, read.results, read.lines, focus]);
        const state = await waitFor(send, `document.querySelector('.side-panel') ? 'open' : 'closed'`);
        expect(state).toBe(open ? 'open' : 'closed');
        if (!open || i < 6 || i > 8) continue;
        const hold = await visibleText(send, holdEntry);
        expect(hold).toContain(i === 6 ? 'held' : 'charge-due');
        expect(hold).toContain(i === 6 ? 'Assumed · Case 1' : 'Billing service · Step 6 · ok');
        expect(hold).toContain(i < 8 ? 'only read · Step 4' : 'updated · Step 7');
        expect(await visibleText(send, '.panel-body')).not.toMatch(/Latest result|Checks on this path/);
      }
      return trail;
    };
    const closed = await run(false);
    expect(await run(true)).toEqual(closed);
    expect(closed.at(-1)?.[0]).toContain('The ride is finished');
    for (const [at, step] of [[7, 'Leave the charge'], [8, 'Save how the hold ended'], [9, 'Return the status of the hold'], [10, 'Ask the Matching service']] as const) {
      await scrollAndClick(send, '.journey-row', step);
      const read = await page(send, (each) => each.search.endsWith(`&at=${at}`) && each.title.startsWith(step));
      expect(read.search).toBe(`?case=1&took=${unpaid}&at=${at}`);
      expect(await visibleText(send, '.panel-head')).toBe('Fact');
      expect(await visibleText(send, holdEntry)).toContain(at === 7 ? 'held' : 'Billing service · Step 6');
      expect(await visibleText(send, holdEntry)).toContain(at >= 9 ? 'updated · Step 7' : 'only read · Step 4');
      if (at === 8) {
        expect(await visibleText(send, holdEntry)).toContain('Before step 7 · only read · Step 4');
        expect(await visibleText(send, holdEntry)).toContain('Recorded result · updated · Step 7');
      }
      expect(await visibleText(send, '[aria-label="Chosen here · after entry"]')).toContain(`Step ${at - 1}`);
      expect(await visibleText(send, '.panel-body')).not.toMatch(/Latest result|Checks on this path/);
    }
    await scrollAndClick(send, holdEntry);
    expect(await visibleText(send, '.path-scope')).toContain('Case 1');
    const history = await visibleText(send, '[aria-label="History on this path"]');
    for (const word of ['Source · Step 6', 'held → charge-due', 'connection-billing-holds']) expect(history).toContain(word);
    expect(await visibleText(send, '[aria-label="Next use on this path"]')).toContain('Step 11');
    await click(send, '.panel-back');
    expect(await visibleText(send, holdEntry)).toContain('updated · Step 7');
    await scrollAndClick(send, '.journey-row', 'Charge the fare from the hold');
    await clickOn(send, '.result', 'The fare is charged');
    expect((await page(send, (read) => read.title === 'Save how the hold ended')).search).toBe('?case=1&took=ok.ok.ok.ok.ok');
    expect(await visibleText(send, holdEntry)).toContain('Billing service · Step 5 · Attempt 1');
    expect(await visibleText(send, holdEntry)).not.toContain('charge-due');
    expect(await visibleText(send, holdEntry)).not.toContain('Recorded result');
    expect(await visibleText(send, holdEntry)).toContain('only read · Step 4');
    await press(send, 'ArrowLeft');
    await page(send, (read) => read.search.endsWith('&at=5') && read.title === 'Charge the fare from the hold');
    expect(await visibleText(send, holdEntry)).toContain('Assumed · Case 1');
    await click(send, 'button[aria-label="Restart at step 0"]');
    await page(send, (read) => read.search === '' && read.results[0]?.startsWith('Start'));
    expect(await visibleText(send, '.panel-head')).toBe('Fact');
    expect(await visibleText(send, '.panel-body')).not.toMatch(/Latest result|Checks on this path/);
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('a long trace survives Skip to content, reloading and switching scenario views', async () => {
  const records = longJourneyModel();
  const result = trace(read(records), 'scenario-refund', {});
  if (!('show' in result)) throw new Error(JSON.stringify(result));
  const end = 'Ends All refunds paid.';
  await inChrome(async (send, address) => {
    const url = address + result.url;
    await send('Page.navigate', { url });
    expect((await page(send)).title).toBe(end);
    await key(send, 'Tab');
    expect(await waitFor(send, `document.activeElement?.matches('a.skip-link')`)).toBe(true);
    await key(send, 'Enter');
    expect(await waitFor(send, 'document.activeElement?.id')).toBe('main-content');
    expect(await waitFor(send, `location.href === ${JSON.stringify(url)}`)).toBe(true);
    expect((await page(send)).title).toBe(end);
    await clickOn(send, '.scenario-views a', 'Overview');
    expect(await waitFor(send, `location.href === ${JSON.stringify(url + '&view=overview')}`)).toBe(true);
    await send('Page.reload');
    expect(await waitFor(send, `performance.getEntriesByType('navigation')[0]?.type === 'reload'`)).toBe(true);
    expect((await page(send)).title).toBe(end);
    await clickOn(send, '.scenario-views a', 'Full');
    expect(await waitFor(send, `location.href === ${JSON.stringify(url)}`)).toBe(true);
    expect((await page(send)).title).toBe(end);
  }, { records, name: 'Refunds' });
}, 60000);

test.skipIf(SKIPPED).concurrent('a source opens the exact retry on the chosen change route even outside the saved journeys', () =>
  inChrome(async (send, address) => {
    const route = '/changes/change-refund/scenarios/scenario-pay?case=1&took=ok.ok.timeout.timeout.ok.ok.ok';
    await send('Page.navigate', { url: `${address}${route}&at=6` });
    await page(send, (read) => read.search.endsWith('&at=6'));
    await clickOn(send, 'button.journey-control', 'Facts');
    await scrollAndClick(send, '.facts-entry[data-data="data-voucher"]');
    expect(await visibleText(send, '[aria-label="History on this path"]')).toContain('Source · Step 3 · Attempt 3');
    await scrollAndClick(send, 'button.evidence-title', 'Source · Step 3 · Attempt 3');
    expect((await page(send, (read) => read.title === 'Lock the voucher')).search).toMatch(/&at=5$/);
    expect(await waitFor(send, 'location.pathname + location.search')).toBe(`${route}&at=5`);
    await click(send, '.panel-back');
    expect(await visibleText(send, '.facts-entry[data-data="data-voucher"]')).toContain('not set yet');
  }, refundModel()), 60_000);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'the built page, served by the command, draws the parts of a recipe and their connections in Chrome' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/?depth=containers` });
      const drawn = await waitFor(send, `(() => { const names = [...document.querySelectorAll('.react-flow__node[data-id]')].map((node) => node.getAttribute('data-id')); const arrows = document.querySelectorAll('.react-flow__edge').length; return arrows > 0 && { names, arrows }; })()`);
      expect(drawn).toEqual({ names: expect.arrayContaining(['system-shop', 'app-engine', 'store-db', 'system-payment']), arrows: 2 });
      // A box shows its name alone; its kind is in its label.
      expect(await waitFor(send, `(() => { const box = document.querySelector('.react-flow__node[data-id="store-db"] .architecture-node'); return box && box.textContent + ' | ' + box.getAttribute('aria-label'); })()`)).toBe('Shop database | Shop database, Store · database');
    }),
  60_000,
);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'a person follows a recipe result by result, the step lit on the diagram, to an ending that breaks a rule, and sees the break; a step the path passes says why' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/scenarios/scenario-forget-the-restore` });
      // Step 0: the scenario has no trigger; one starting case, and nothing reached yet.
      let read = await page(send, (each) => each.results.length > 0);
      expect(read).toMatchObject({ title: 'Pay with a voucher, forgetting the restore', says: [], results: ['Start / Lock the voucher'], search: '' });
      expect(read.captions).not.toContain('Across the model');
      expect(read.lines).toEqual([]);
      expect(read.rows).toEqual(['> 0 · Pay with a voucher, forgetting the restore', '- 1 · Lock the voucher', '- 2 · Ask the payment service', '- 3 · Burn the voucher']);
      await clickOn(send, '.result', 'Start');
      read = await page(send, (each) => each.title === 'Lock the voucher' && each.lit !== null);
      expect(read).toMatchObject({ says: ['Engine updates in Vouchers.'], results: ['Voucher is locked / Ask the payment service', 'Another sale holds the voucher / Ends: The journey stops.'], lit: 'app-engine->store-db', search: '?case=1' });
      // The voucher's row in the database is not touched yet, and this step acts on it.
      expect(await waitFor(send, ROW('resource-vouchers|data-voucher'))).toBe('untouched lit');
      await clickOn(send, '.result', 'Voucher is locked');
      read = await page(send, (each) => each.title === 'Ask the payment service' && each.lit === 'app-engine->system-payment');
      expect(read.says).toEqual(['Engine sends to Payment service.']);
      expect(read.captions).not.toContain('Across the model');
      expect(read.lines).toEqual([]);
      expect(await until<string>(send, ROW('resource-vouchers|data-voucher'), (look) => look.startsWith('stored'))).toBe('stored changed');
      await clickOn(send, '.result', 'Payment is declined');
      read = await page(send, (each) => each.title.startsWith('Ends') && each.lit === null);
      expect(read).toMatchObject({ title: 'Ends The journey stops.', says: ['After step 2, Ask the payment service: Payment is declined.'], results: [], lit: null, search: '?case=1&took=ok.declined' });
      // The ending names the rule this path breaks once. The full diagnostics live on Problems.
      expect(read.captions).not.toContain('Across the model');
      expect(read.lines).toEqual(['Rule: No journey ends with a locked voucher, unless a person has the case']);
      expect(await visibleText(send, '.outcome-status')).toBe('Rule broken');
      expect(await waitFor(send, `document.querySelectorAll('.outcome-status[data-tone=danger] > svg[aria-hidden="true"]').length`)).toBe(1);
      expect(await waitFor(send, `[...document.querySelectorAll('.journey-value')].every((value) => getComputedStyle(value).color === getComputedStyle(document.querySelector('.outcome-group')).color)`)).toBe(true);
      // The ending bears the dot; each step taken says the result taken; the step never reached is quiet.
      expect(read.rows).toEqual([
        '0 · Pay with a voucher, forgetting the restore',
        '1 · Lock the voucher · Voucher is locked',
        '2 · Ask the payment service · Payment is declined',
        '- 3 · Burn the voucher',
        '> ! Ends · The journey stops.',
      ]);
      // Back at a step taken, the result taken is marked; another drops what followed.
      await clickOn(send, 'nav[aria-label="Steps"] .journey-row', 'Ask the payment service');
      read = await page(send, (each) => each.title === 'Ask the payment service');
      expect(read.results).toEqual(['Payment is approved / Burn the voucher', '* Payment is declined / Ends: The journey stops.', 'The payment service does not answer / Ends: The journey stops.']);
      expect(read.search).toBe('?case=1&took=ok.declined&at=2');
      await clickOn(send, '.result', 'Payment is approved');
      read = await page(send, (each) => each.title === 'Burn the voucher');
      expect(read.rows.at(-1)).toBe('> 3 · Burn the voucher');
      // A step the path passes says why: after a declined payment the burn is skipped.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-pay-with-a-voucher?case=1&took=ok.declined` });
      read = await page(send, (each) => each.title === 'Put the voucher back');
      expect(read.rows[3]).toBe('- 3 · Burn the voucher · Skipped: needs Payment to be approved; it is declined.');
    }),
  60_000,
);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? "a broken rule's page leads to the journey that breaks it, opened where it does, and the older link to it still opens it there" : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/rules` });
      expect(await waitFor(send, `document.querySelector('a[href="/rules"] .nav-dot-broken') !== null`)).toBe(true);
      expect(await waitFor(send, `document.querySelector('a[href="/problems"] .nav-dot-broken') !== null`)).toBe(true);
      await click(send, 'a[href="/rules/rule-no-voucher-left-locked"]');
      expect(await visibleText(send, 'main .rule-article .record-marks')).toBe('Broken');
      expect(await waitFor(send, `!document.querySelector('.top-header, .breadcrumb')`)).toBe(true);
      expect(await waitFor(send, `document.querySelector('section[aria-label="Evidence"] .rule-replay')?.getAttribute('href')`)).toBe('/scenarios/scenario-forget-the-restore?case=1&took=ok.declined');
      expect(await waitFor(send, `document.querySelector('.rule-example h3 a')?.getAttribute('href')`)).toBe('/scenarios/scenario-forget-the-restore');
      expect(await visibleText(send, '.rule-replay')).toBe('Open failing ending');
      expect(await visibleText(send, '.rule-actual')).toContain('locked');
      expect(await waitFor(send, `document.querySelectorAll('.rule-example').length === 1 && !document.querySelector('section[aria-label="What breaks it"]')`)).toBe(true);
      await click(send, '.rule-replay');
      let read = await page(send, (each) => each.title.startsWith('Ends'));
      expect(read.title).toBe('Ends The journey stops.');
      expect(read.lines).toContain('Rule: No journey ends with a locked voucher, unless a person has the case');
      // The older address of that journey, at its end, is written anew.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-forget-the-restore?journey=3&at=3` });
      read = await page(send, (each) => each.title.startsWith('Ends'));
      expect(read).toMatchObject({ title: 'Ends The journey stops.', search: '?case=1&took=ok.declined' });
      // And at a move of it.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-forget-the-restore?journey=3&at=2` });
      read = await page(send, (each) => each.title === 'Ask the payment service');
      expect(read.search).toBe('?case=1&took=ok.declined&at=2');
    }),
  60_000,
);

test.skipIf(SKIPPED).concurrent('the scenario toolbar keeps view, replay and Facts controls while the sidebar links home', async () => {
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/scenarios/scenario-pay-with-a-voucher' });
    await page(send, (each) => each.results.length > 0);
    for (const width of [1280, 390, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      const folded = width < 1000;
      expect(await waitFor(send, `!!document.querySelector('.drawer-button') === ${folded}`)).toBe(true);
      for (const view of ['Overview', 'Full']) {
        await clickOn(send, '.scenario-views a', view);
        expect(await waitFor(send, `document.querySelector('.scenario-views [aria-current]')?.textContent === '${view}'`)).toBe(true);
        expect(await waitFor(send, `[...document.querySelectorAll('.top-header :is(a, button):not(.drawer-button)')].map(e => e.textContent)`))
          .toEqual(['Full', 'Overview', 'Undo', 'Restart', 'Facts']);
        expect(await waitFor(send, `(() => {
          const first = document.querySelector('.scenario-views').getBoundingClientRect();
          const facts = document.querySelector('.top-header .journey-control[aria-pressed]').getBoundingClientRect();
          return facts.top < first.bottom && facts.right <= document.documentElement.clientWidth &&
            document.documentElement.scrollWidth === document.documentElement.clientWidth;
        })()`)).toBe(true);
      }
    }
    await click(send, '.drawer-button');
    await click(send, '.sidebar-drawer a.brand');
    expect(await waitFor(send, `location.pathname === '/' && !!document.querySelector('nav[aria-label="Depth"]')`)).toBe(true);
  });
}, 30_000);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'an outcome not offered says what it needs; the keys take the one result offered and undo; Facts stays open, opens a Data and leads back; the address keeps the place after a reload; Undo and Restart' : 'skipped: there is no Chrome',
  () =>
    inChrome(
      async (send, address) => {
        await send('Page.navigate', { url: `${address}/scenarios/scenario-ask-and-ask-again` });
        let read = await page(send, (each) => each.results.length > 0);
        expect(read.title).toBe('Ask for a configuration, and fetch it once it is built');
        expect(await waitFor(send, `document.querySelector('button[aria-label="Undo the last choice"]').disabled && document.querySelector('button[aria-label="Restart at step 0"]').disabled`)).toBe(true);
        // A button that cannot be used is not dimmed: its words are in the faint ink, at full strength.
        expect(await waitFor(send, `(() => { const undo = getComputedStyle(document.querySelector('button[aria-label="Undo the last choice"]')); return undo.opacity + ' ' + undo.color; })()`)).toBe('1 rgb(115, 115, 125)');
        // The right arrow takes the one result offered: here, Start.
        await press(send, 'ArrowRight');
        read = await page(send, (each) => each.title === 'Ask for the configuration');
        expect(read.results).toEqual(['The server says it is not ready yet / Start building the configuration', 'The server does not answer / Ends: The server did not answer, and the client has no configuration.']);
        // Facts, open while the results are taken.
        await clickOn(send, 'button[aria-pressed]', 'Facts');
        // Under the head of where it is kept: here no store keeps it.
        expect(await panel(send, (each) => each !== 'closed')).toMatchObject({ head: 'Fact', sections: [], entries: ['Configuration answer not set yet build not set yet No store in this scenario'] });
        expect(await waitFor(send, `document.querySelector('button.journey-control[aria-pressed="true"]')?.textContent`)).toBe('Facts');
        // Two results can be taken: the right arrow takes none.
        await press(send, 'ArrowRight');
        await clickOn(send, '.result', 'The server says it is not ready yet');
        await page(send, (each) => each.title === 'Start building the configuration');
        await press(send, 'ArrowRight');
        await page(send, (each) => each.title === 'Finish building the configuration');
        // The build may be slow: two results, so the right arrow takes none here either.
        await clickOn(send, '.result', 'The configuration is built');
        read = await page(send, (each) => each.title === 'Ask again and take the configuration');
        expect(read.results).toEqual(['The server hands over the finished configuration / Apply the configuration', '- The server is still building / Needs Configuration build to be started; it is done.']);
        expect(read.search).toBe('?case=1&took=ok.ok.ok');
        // The tag the last result set is the bright one.
        expect(await panel(send, (each) => each !== 'closed' && each.entries[0] !== 'Configuration answer not set yet build not set yet No store in this scenario')).toMatchObject({ entries: ['Configuration answer pending build done No store in this scenario'] });
        expect(await waitFor(send, `document.querySelector('.facts-entry .is-now')?.textContent`)).toBe('done');
        // An entry opens its Data, which leads back to Facts. Its two groups stand under State, each on a line.
        await clickOn(send, '.facts-entry', 'Configuration');
        expect(await panel(send, (each) => each !== 'closed' && each.head !== 'Fact')).toMatchObject({
          back: true,
          head: 'Configuration, Data',
          facts: ['In: No store in this scenario'],
          sections: [['State', 'answer pending', 'build done']],
        });
        const history = await waitFor(send, `document.querySelector('[aria-label="History on this path"]')?.innerText`);
        expect(history).toContain('Source · Step 3');
        expect(history).toContain('Configuration build expected started, saw done');
        expect(history).not.toContain('Apply the configuration');
        await clickOn(send, '.panel-back', 'Facts');
        expect(await panel(send, (each) => each !== 'closed' && each.head === 'Fact')).toMatchObject({ back: false, head: 'Fact' });
        // A reload keeps the place, and what Undo takes back.
        await send('Page.reload');
        read = await page(send, (each) => each.title === 'Ask again and take the configuration');
        expect(read.search).toBe('?case=1&took=ok.ok.ok');
        expect(read.rows.at(4)).toBe('> 4 · Ask again and take the configuration');
        await click(send, 'button[aria-label="Undo the last choice"]');
        read = await page(send, (each) => each.title === 'Finish building the configuration');
        expect(read.search).toBe('?case=1&took=ok.ok');
        // The left arrow is Undo too.
        await press(send, 'ArrowLeft');
        await page(send, (each) => each.title === 'Start building the configuration');
        await click(send, 'button[aria-label="Restart at step 0"]');
        read = await page(send, (each) => each.title === 'Ask for a configuration, and fetch it once it is built');
        expect(read).toMatchObject({ search: '', results: ['Start / Ask for the configuration'] });
        // Restart is taken back as any change.
        await click(send, 'button[aria-label="Undo the last choice"]');
        expect(await page(send, (each) => each.title === 'Start building the configuration')).toMatchObject({ search: '?case=1&took=ok' });
      },
      { records: recipe('an-answer-that-comes-later.md').records, name: 'an-answer-that-comes-later' },
    ),
  60_000,
);

/** The ids of the boxes of the diagram, once it has a box with the id given; and of those picked. */
const BOXES = (id: string) => `(() => { const ids = [...document.querySelectorAll('.react-flow__node[data-id]')].map((node) => node.getAttribute('data-id')); return ids.includes(${JSON.stringify(id)}) && ids; })()`;
const PICKED = `(() => { const ids = [...document.querySelectorAll('.react-flow__node.picked')].map((node) => node.getAttribute('data-id')).sort(); return ids.length > 0 && ids; })()`;
/** Whether a box is drawn within a frame, as the eye sees it. */
const WITHIN = (inner: string, outer: string) => `(() => {
  const rect = (id) => document.querySelector('.react-flow__node[data-id="' + id + '"]')?.getBoundingClientRect();
  const a = rect(${JSON.stringify(inner)});
  const b = rect(${JSON.stringify(outer)});
  return a !== undefined && b !== undefined && a.width > 0 && a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
})()`;
/** How often a box was drawn. */
const DRAWN = (id: string) => `Number(document.querySelector('.react-flow__node[data-id="${id}"] .architecture-node')?.getAttribute('data-drawn'))`;
const SHARED = { records: recipe('one-module-in-two-apps.md').records, name: 'one-module-in-two-apps' };

test.skipIf(SKIPPED).concurrent('A shared component keeps the chosen host across clicks, keyboard inspection and browser Back', async () => {
  await inChrome(async (send, address) => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const url = address + '/?depth=components';
    const server = 'component-locks@app-server';
    const worker = 'component-locks@app-worker';
    const box = (id: string) => `.react-flow__node[data-id="${id}"]`;
    const current = `document.querySelector('.picked-instance[aria-current="true"]')?.dataset.id`;
    const placement = async (id: string, both = true) => {
      expect(await until<string>(send, current, value => value === id)).toBe(id);
      expect(await waitFor(send, PICKED)).toEqual(both ? [server, worker] : [id]);
      expect(await waitFor(send, `document.querySelectorAll('.react-flow__node[aria-current="true"]').length`)).toBe(1);
      expect(await visibleText(send, '.inspector-placement')).toBe(id === worker
        ? 'Selected in Event worker\nAlso in Server' : 'Selected in Server\nAlso in Event worker');
      expect(await waitFor(send, `document.querySelector('.panel-open')?.pathname`)).toBe('/models/component-locks');
    };
    const back = async () => {
      expect(await waitFor(send, `location.pathname === '/models/component-locks'`)).toBe(true);
      await send('Runtime.evaluate', { expression: 'history.back()' });
    };
    await send('Page.navigate', { url });
    await click(send, box(worker));
    await placement(worker);
    await click(send, box(server));
    await placement(server);
    await click(send, '.panel-open');
    await back();
    await placement(server);
    await press(send, 'Escape');
    await send('Runtime.evaluate', { expression: `document.querySelector('${box(worker)}').focus()` });
    await key(send, 'Enter');
    await placement(worker);
    await key(send, 'Tab');
    await key(send, 'Tab');
    await key(send, 'Enter');
    await back();
    await placement(worker);
    expect(await waitFor(send, `document.activeElement.matches('.panel-open')`)).toBe(true);
    await press(send, 'Escape');
    expect(await waitFor(send, 'document.activeElement.dataset.id')).toBe(worker);

    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: url + '&focus=app-worker' });
    await click(send, box(worker));
    await placement(worker, false);
    expect(await waitFor(send, `!document.querySelector('${box(server)}')`)).toBe(true);
    await click(send, '.panel-open');
    await back();
    await placement(worker, false);
    expect(await waitFor(send, 'location.search')).toBe('?depth=components&focus=app-worker');
  }, SHARED);
}, 60_000);

test.skipIf(SKIPPED).concurrent('A shared component inside matching group names uses the app behind the selected connection endpoint', async () => {
  const records = {
    ...SIGNING,
    'connection-fetch': { name: 'Fetches keys', from: 'component-auth', to: 'component-kms' },
    'connection-return': { name: 'Returns keys', from: 'component-kms', to: 'component-auth' },
  };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/?depth=components' });
    const line = '.react-flow__edge[data-id="component-auth->component-kms@app-corporate"]';
    await click(send, line + ' .react-flow__edge-path');
    await click(send, '[aria-label="Next connection"]');
    expect(await visibleText(send, '.panel-name')).toBe('Returns keys');
    await clickOn(send, '.inspector-direction button', 'Keys');
    expect(await visibleText(send, '.inspector-placement')).toBe('Selected in Corporate\nAlso in Person');
    expect(await waitFor(send, `document.querySelector('.picked-instance')?.getAttribute('aria-label')`)).toBe('Keys in Corporate, Component');
  }, { name: 'Signing', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? "a component in two apps is drawn in each, is picked as one with its panel, and on a scenario stands in the app its step names; a store's row changes its look as results are taken, and is taken out" : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/?depth=components` });
      const boxes = (await waitFor(send, BOXES('component-locks@app-worker'))) as string[];
      expect(boxes).toEqual(expect.arrayContaining(['component-locks@app-server', 'component-locks@app-worker']));
      expect(await waitFor(send, `${WITHIN('component-locks@app-server', 'app-server')} && ${WITHIN('component-locks@app-worker', 'app-worker')}`)).toBe(true);
      expect(await waitFor(send, `(() => { const ids = [...document.querySelectorAll('.react-flow__edge')].map((edge) => edge.getAttribute('data-id')).sort(); return ids.length > 0 && ids; })()`)).toEqual([
        'component-locks@app-server->store-cache',
        'component-locks@app-worker->store-cache',
      ]);
      // A click on one of its boxes picks the record: both boxes are picked, and the panel says what the model says of it.
      await click(send, '.react-flow__node[data-id="component-locks@app-worker"]');
      expect(await waitFor(send, PICKED)).toEqual(['component-locks@app-server', 'component-locks@app-worker']);
      expect(await panel(send, (each) => each !== 'closed')).toEqual({
        back: false,
        head: 'Locking module, Component',
        facts: [],
        sections: [],
        entries: [],
        open: '/models/component-locks',
      });
      // An unnamed connection uses its endpoints as its title. Its full record holds the details.
      await press(send, 'Escape');
      expect(await panel(send, (each) => each === 'closed')).toBe('closed');
      await click(send, '.react-flow__edge[data-id="component-locks@app-worker->store-cache"] .react-flow__edge-path');
      expect(await panel(send, (each) => each !== 'closed')).toMatchObject({
        head: 'Locking module → Cart locks, Connection · Writes', open: '/connections/connection-locks-cart-locks', facts: [], sections: [],
      });
      expect(await waitFor(send, PICKED)).toBe(false);
      await click(send, '.panel-open');
      expect(await waitFor(send, `location.pathname === '/connections/connection-locks-cart-locks' && document.querySelector('h1 .connection-direction') &&
        [...document.querySelectorAll('.connection-end')].map(end => [end.firstElementChild.textContent, end.querySelector('a').textContent, end.querySelector('a').pathname])`)).toEqual([
        ['From', 'Locking module', '/models/component-locks'],
        ['To', 'Cart locks', '/models/resource-cart-locks'],
      ]);
      expect(await waitFor(send, `document.querySelectorAll('main .connection-direction').length`)).toBe(1);
      expect(await waitFor(send, `[...document.querySelectorAll('dl.facts > div')].map(row => row.querySelector('dt').textContent + ': ' + row.querySelector('dd').textContent)`)).toEqual([
        'Access: Writes', 'Data: Lock on a cart',
      ]);

      // The journey of the server: the module stands in the server alone, and its first step lights the line from there.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-check-out?case=1` });
      let read = await page(send, (each) => each.title === 'Take the lock on the cart' && each.lit !== null);
      expect(read).toMatchObject({ says: ['Server creates in Cart locks.'], lit: 'component-locks@app-server->store-cache' });
      expect(await waitFor(send, BOXES('component-locks@app-server'))).not.toContain('component-locks@app-worker');
      expect(await waitFor(send, WITHIN('component-locks@app-server', 'app-server'))).toBe(true);
      // The store's box holds a row for the lock, which this step acts on.
      const KEY = 'resource-cart-locks|data-cart-lock';
      expect(await waitFor(send, ROW(KEY))).toBe('untouched lit');
      const drawn = { box: (await waitFor(send, DRAWN('component-locks@app-server'))) as number, store: (await waitFor(send, DRAWN('store-cache'))) as number };
      await clickOn(send, '.result', 'The lock is held');
      await page(send, (each) => each.title === 'Complete the checkout');
      expect(await until<string>(send, ROW(KEY), (look) => look.startsWith('stored'))).toBe('stored changed');
      // A box whose rows did not change is not drawn again; the store's is.
      expect(await waitFor(send, DRAWN('component-locks@app-server'))).toBe(drawn.box);
      expect(await waitFor(send, DRAWN('store-cache'))).toBeGreaterThan(drawn.store);
      await clickOn(send, '.result', 'The cart is completed under the lock');
      await page(send, (each) => each.title === 'Release the lock on the cart');
      expect(await until<string>(send, ROW(KEY), (look) => look === 'stored lit')).toBe('stored lit');
      await clickOn(send, '.result', 'The lock is released');
      read = await page(send, (each) => each.title.startsWith('Ends'));
      expect(read.title).toBe('Ends The cart is completed and the lock is released.');
      expect(await until<string>(send, ROW(KEY), (look) => look.startsWith('taken-out'))).toBe('taken-out changed');
      expect(await waitFor(send, END_CHECKS)).toEqual(['Cart completed completed Met', 'Lock on a cart released released Met']);
      // The store's panel, and its row's.
      await click(send, '.react-flow__node[data-id="store-cache"] .architecture-node-heading');
      expect(await panel(send, (each) => each !== 'closed')).toMatchObject({
        head: 'Cache, Store · kv', open: '/models/store-cache', facts: [], sections: [],
      });
      await click(send, `[data-item="${KEY}"]`);
      expect(await panel(send, (each) => each !== 'closed' && each.head.startsWith('Lock on a cart'))).toMatchObject({
        head: 'Lock on a cart, Data',
        facts: ['In: Cache › Cart locks', 'This path: deleted · Step 3', 'State: released'],
        sections: [['Steps that act on it here', '1 Take the lock on the cart creates in Cart locks', '3 Release the lock on the cart deletes from Cart locks']],
      });
      expect(await waitFor(send, ROW(KEY))).toBe('taken-out changed picked');
      // A click on the empty field clears the pick.
      await clickField(send);
      expect(await panel(send, (each) => each === 'closed')).toBe('closed');

      // Where the lock is taken in one app and released in the other, it stands in both, and each step lights its own.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-use-a-lock-the-other-app-took?case=1&took=ok.ok` });
      expect(await page(send, (each) => each.title === 'Release the lock on the cart' && each.lit !== null)).toMatchObject({ lit: 'component-locks@app-worker->store-cache' });
      expect(await waitFor(send, BOXES('component-locks@app-worker'))).toContain('component-locks@app-server');
      await click(send, '.react-flow__node[data-id="component-locks@app-server"]');
      expect(await visibleText(send, '.inspector-placement')).toBe('Selected in Server\nAlso in Event worker');
      await click(send, '.panel-open');
      expect(await waitFor(send, `location.pathname === '/models/component-locks'`)).toBe(true);
      await send('Runtime.evaluate', { expression: 'history.back()' });
      expect(await visibleText(send, '.inspector-placement')).toBe('Selected in Server\nAlso in Event worker');
      expect(await waitFor(send, 'location.search')).toBe('?case=1&took=ok.ok');
      await press(send, 'Escape');
      expect(await page(send, each => each.lit === 'component-locks@app-worker->store-cache')).toMatchObject({ title: 'Release the lock on the cart' });
      // An ending says what it keeps as at the start, and that it holds.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-check-out?case=1&took=busy` });
      await page(send, (each) => each.title.startsWith('Ends'));
      expect(await waitFor(send, END_CHECKS)).toEqual(['Cart unchanged as at the start Met', 'Lock on a cart unchanged as at the start Met']);
      // Its record has one page, with a separate link for each app in model order.
      await send('Page.navigate', { url: `${address}/models/component-locks` });
      expect(await visibleText(send, 'main .facts dt')).toBe('In');
      expect(await waitFor(send, `[...document.querySelectorAll('main .facts dd a')].map(a => [a.textContent, a.pathname])`)).toEqual([
        ['Server', '/models/app-server'],
        ['Event worker', '/models/app-worker'],
      ]);
      expect(await waitFor(send, `(() => {
        const [first, second] = [...document.querySelectorAll('main .facts dd a')].map(a => a.getBoundingClientRect());
        return first.left === second.left && first.bottom < second.top;
      })()`)).toBe(true);
    }, SHARED),
  90_000,
);

/** Each comparison includes the name, actual value, expectation and accessible verdict. */
const END_CHECKS = `[...document.querySelectorAll('.outcome-row, .outcome-or')].map(row => {
  if (row.matches('.outcome-or')) return row.textContent;
  return [row.children[0].textContent, row.children[1].textContent, row.children[2].lastChild.textContent,
    row.querySelector('.outcome-check').getAttribute('aria-label')].join(' ');
})`;

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'ending comparisons separate alternatives with "or" and distinguish unused alternatives from failures' : 'skipped: there is no Chrome',
  () =>
    inChrome(
      async (send, address) => {
        // The followed endpoint never takes the message: the first map of the list holds, and the second, of the other endpoints, does not.
        await send('Page.navigate', { url: `${address}/scenarios/scenario-deliver-a-message?case=1&took=failed.ok.failed.exhausted.waits` });
        const read = await page(send, (each) => each.title.startsWith('Ends'));
        expect(read.title).toBe('Ends The tries are used up, and an endpoint still waits.');
        await click(send, '.outcome-details summary');
        expect(await visibleText(send, '.outcome-any')).toBe('Any one of these conditions is enough');
        expect(await waitFor(send, END_CHECKS)).toEqual(['Message followed pending pending Met', 'or', 'Message others delivered pending Unused alternative']);
        expect(await waitFor(send, `document.querySelectorAll('.outcome-row[data-unmet=true]').length === 0`)).toBe(true);
        expect(await visibleText(send, '.outcome-status')).toBe('Checks passed');
        // Where every endpoint took the message, the result under a `when` that is a list cannot happen, and says what each of its maps needs.
        await send('Page.navigate', { url: `${address}/scenarios/scenario-deliver-a-message?case=1&took=ok.ok` });
        const decides = await page(send, (each) => each.title.includes('See which endpoints still wait'));
        expect(decides.results).toEqual(['Every endpoint has the message / Ends: Every endpoint has the message.', '- An endpoint still waits / Needs Message followed to be pending; it is delivered, or Message others to be pending; it is delivered.']);
        // The page of the flow says the list as it reads.
        await send('Page.navigate', { url: `${address}/flows/flow-see-what-waits` });
        expect(await until<string[]>(send, `[...new Set([...document.querySelectorAll('.state-words')].map((each) => each.parentElement.textContent))]`, (said) => said.length > 0)).toEqual([
          'WhenMessage followed delivered, Message others delivered',
          'WhenMessage followed pending; or Message others pending',
        ]);
        // It has no verb and names no `data`: what its results test is said where a reader looks for it.
        expect(await waitFor(send, `[...document.querySelectorAll('dl.facts > div')].map((row) => row.querySelector('dt').textContent + ': ' + row.querySelector('dd').textContent).join(' | ')`)).toBe('At: Worker | Does: Decides | Tests: Message');
      },
      { records: recipe('a-batch-tried-again-whole.md').records, name: 'a-batch-tried-again-whole' },
    ),
  90_000,
);

/** The golden model of the spec with a till that starts the scenario too, over the far half of a line both ways; and a change whose block is fixed. */
function tillModel(): { records: Files; name: string } {
  const records: Files = goldenModel();
  records['app-till'] = { name: 'Till', in: 'system-shop', kind: 'service' };
  records['connection-till-gateway'] = { from: 'app-till', to: 'app-gateway', data: ['data-card', 'data-voucher'] };
  records['connection-gateway-till'] = { from: 'app-gateway', to: 'app-till' };
  records['flow-tell-till'] = { name: 'Tell the till', at: 'app-gateway', send: { 'connection-gateway-till': [] } };
  const pay = records['scenario-pay'] as { trigger: unknown; steps: unknown[] };
  pay.trigger = [{ name: 'The till sends a sale', by: 'app-till', over: 'connection-till-gateway', data: ['data-card', 'data-voucher'] }, pay.trigger];
  pay.steps.splice(1, 0, 'flow-tell-till');
  records['changes/change-refund.yaml'] = { name: 'Refunds', prompt: 'Let a shopper get the money back.' };
  records['reviews/review-refund.yaml'] = {
    read: '1e9035db',
    points: { 'no-window': { name: 'No refund window is said', severity: 'block', about: ['need'], finding: 'The need names no window.', recommendation: 'Enforce the thirty-day window.', status: 'fixed', comments: [{ by: 'author', say: 'Added the agreed thirty-day limit.' }] } },
  };
  return { records, name: 'till' };
}

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'a scenario with two triggers offers a start for each, and stands at step 0 with its own, lit though it is the far half of a line both ways' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/scenarios/scenario-pay` });
      let read = await page(send, (each) => each.lit !== null);
      expect(read).toMatchObject({
        title: 'The till sends a sale',
        says: ['Till starts it over Till → Gateway. It brings Card and Voucher to Gateway.'],
        results: ['The till sends a sale / Verify the card', 'A shopper pays / Verify the card'],
        lit: 'app-gateway->app-till',
      });
      expect(read.rows[0]).toBe('> 0 · The till sends a sale');
      await clickOn(send, '.result', 'A shopper pays');
      await page(send, (each) => each.title === 'Verify the card');
      await clickOn(send, 'nav[aria-label="Steps"] .journey-row', 'A shopper pays');
      read = await page(send, (each) => each.title === 'A shopper pays' && each.lit === 'person-shopper->app-gateway');
      expect(read).toMatchObject({ results: ['The till sends a sale / Verify the card', '* A shopper pays / Verify the card'], lit: 'person-shopper->app-gateway', search: '?case=2&at=0' });
      expect(read.rows[0]).toBe('> 0 · A shopper pays');
    }, tillModel()),
  60_000,
);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'Models lists keep their tabs and headings, and a flow article shows each outcome name before its id' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      // A list of one column: the title of every list of Models, the tab lit, and a row of heads.
      await send('Page.navigate', { url: `${address}/data` });
      expect(
        await waitFor(
          send,
          `(() => { const rows = document.querySelectorAll('main .row-list a').length; return rows > 0 && [document.querySelector('main h1.large-title')?.textContent, document.querySelector('main nav[aria-label="Models"] a[aria-current="page"]')?.textContent, [...document.querySelectorAll('main .row-list-heading span')].map((head) => head.textContent).join(',')].join(' | '); })()`,
        ),
      ).toBe('Models | Data | Name');
      await send('Page.navigate', { url: `${address}/flows/flow-lock` });
      expect(await visibleText(send, 'main article h1')).toBe('Lock the voucher');
      expect(await waitFor(send, `!document.querySelector('main nav[aria-label="Models"], .breadcrumb, .top-header')`)).toBe(true);
      // Each outcome says its name first, as the results of a step do, and its id after it.
      expect(await waitFor(send, `[...document.querySelectorAll('main .outcome-head')].map((head) => [...head.children].map((each) => each.textContent).join(' ')).join(' | ')`)).toBe('Locked ok | Already locked duplicate | No answer timeout');
    }, tillModel()),
  60_000,
);

/** Enter pressed and let go, as on a button that has the focus. */
async function enter(send: Send) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
}

/** Where the focus is: the label of what has it, or its words, or BODY where it fell to the page. */
const FOCUS = `(() => { const at = document.activeElement; return at === null || at === document.body ? 'BODY' : (at.getAttribute('aria-label') ?? at.textContent.trim()); })()`;

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'the focus is kept at the keyboard: on the bar after a result is taken and after Undo has nothing left, on the side panel when a fact replaces the list, and back on what opened the panel when it closes' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/scenarios/scenario-pay` });
      await page(send, (each) => each.lit !== null);
      const focus = (on: (at: string) => boolean) => until<string>(send, FOCUS, on);
      // The result that is taken is gone at the next step: the bar takes the focus.
      await send('Runtime.evaluate', { expression: `[...document.querySelectorAll('.result')].find((each) => each.textContent.includes('A shopper pays')).focus()` });
      await enter(send);
      await page(send, (each) => each.title === 'Verify the card');
      expect(await focus((at) => at !== 'BODY')).toBe('Where the journey stands');
      // Undo is switched off once it has taken the one choice back: the bar again.
      await send('Runtime.evaluate', { expression: `document.querySelector('button[aria-label="Undo the last choice"]').focus()` });
      await enter(send);
      await page(send, (each) => each.title !== 'Verify the card');
      expect(await focus((at) => at !== 'Undo the last choice')).toBe('Where the journey stands');
      // Facts opens the panel and keeps the focus; a fact replaces the list, and its button is gone: the panel takes it.
      await send('Runtime.evaluate', { expression: `[...document.querySelectorAll('button')].find((each) => each.textContent.trim() === 'Facts').focus()` });
      await enter(send);
      expect(await waitFor(send, `document.querySelector('.side-panel .panel-body button') !== null`)).toBe(true);
      expect(await focus(() => true)).toBe('Facts');
      await send('Runtime.evaluate', { expression: `document.querySelector('.side-panel .panel-body button').focus()` });
      await enter(send);
      expect(await waitFor(send, `document.querySelector('.side-panel .panel-back') !== null`)).toBe(true);
      expect(await focus((at) => at !== 'BODY')).toBe('Details of what is picked');
      // Escape closes the panel: the focus goes back to Facts, which opened it.
      await press(send, 'Escape');
      expect(await waitFor(send, `document.querySelector('.side-panel') === null`)).toBe(true);
      expect(await focus((at) => at !== 'BODY')).toBe('Facts');
    }, tillModel()),
  60_000,
);

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'an unknown address shows a missing page and a change’s Review shows what needs verification' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/no-such-page` });
      expect(await waitFor(send, `document.querySelector('main .empty-state h2')?.textContent`)).toBe('No such page.');
      await click(send, 'main .empty-state a[href="/"]');
      expect(await waitFor(send, `document.querySelector('.react-flow__node[data-id="system-shop"]') !== null`)).toBe(true);
      await send('Page.navigate', { url: `${address}/changes` });
      await click(send, 'a[href="/changes/change-refund"]');
      await click(send, 'nav[aria-label="The change"] a[href="/changes/change-refund/review"]');
      expect(await visibleText(send, '.points h2')).toBe('To verify');
      expect(await visibleText(send, '.point-toggle .marks')).toBe('Block · Fixed');
    }, tillModel()),
  60_000,
);

/** A key pressed and let go, as a hand does. */
async function key(send: Send, name: 'Tab' | 'Enter' | ' ') {
  const keys: Record<string, { code: string; which: number; text?: string }> = { Tab: { code: 'Tab', which: 9 }, Enter: { code: 'Enter', which: 13, text: '\r' }, ' ': { code: 'Space', which: 32, text: ' ' } };
  const { code, which, text } = keys[name] as { code: string; which: number; text?: string };
  await send('Input.dispatchKeyEvent', { type: text === undefined ? 'rawKeyDown' : 'keyDown', key: name, code, windowsVirtualKeyCode: which, ...(text !== undefined ? { text } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: which });
}

/**
 * The golden model of the spec, where the payment can also be answered late, with an open change,
 * Refunds, and its review. The change adds a flow that gives the money back and a scenario that
 * runs it; it renames the payment, changes one of its outcomes, adds one and takes the late answer
 * out; and it renames the scenario of paying and routes the new outcome there. Of the review's
 * three points, the first in its file is fixed, the next open and the last reopened.
 */
function refundModel(): { records: Files; name: string } {
  const records = goldenModel();
  const steps = (pay: unknown) => (records['scenario-pay']['steps'] as unknown[]).map((step) => (typeof step === 'object' && step !== null && (step as { flow?: unknown }).flow === 'flow-pay' ? { flow: 'flow-pay', on: pay } : step));
  const outcomes = records['flow-pay']['outcomes'] as Record<string, Record<string, unknown>>;
  records['flow-pay']['outcomes'] = { ...outcomes, later: { name: 'Answered later' } };
  records['scenario-pay']['steps'] = steps({ declined: 'next', later: 'stopped' });
  const change = {
    name: 'Refunds',
    prompt: 'Let a shopper get the money back.',
    add: {
      'flows/flow-refund': { name: 'Give the money back', at: 'app-engine', send: { 'connection-engine-payment': ['data-card'] }, outcomes: { ok: { name: 'Given back' } } },
      'scenarios/scenario-refund': { name: 'Get the money back', feature: 'feature-pay', trigger: { name: 'A shopper asks for the money back', by: 'person-shopper' }, steps: [{ flow: 'flow-refund', on: { ok: 'refunded' } }], ends: { refunded: { name: 'The money is back.' } } },
    },
    update: {
      'flows/flow-pay': { name: 'Charge the card', outcomes: { ok: outcomes['ok'], declined: { ...outcomes['declined'], name: 'Declined by the bank' }, 'no-answer': { name: 'No answer' } } },
      'scenarios/scenario-pay': { name: 'Pay, and try again on no answer', steps: steps({ declined: 'next', 'no-answer': 'retry' }) },
    },
  };
  const point = (name: string, severity: string, status?: string) => ({ name, severity, about: ['flows/flow-pay'], finding: `${name} The finding.`, recommendation: 'Clarify the window.', ...(status !== undefined ? { status, comments: [{ by: 'author', say: `${status} once.` }, ...(status === 'reopened' ? [{ by: 'reviewer', say: 'Still unanswered.' }] : [])] } : {}) });
  return {
    records: {
      ...records,
      'changes/change-refund.yaml': change,
      'reviews/review-refund.yaml': { read: changeMark(change), points: { twice: point('A refund could be paid twice.', 'note', 'fixed'), window: point('No refund window is said.', 'block'), late: point('A late answer is lost.', 'block', 'reopened') } },
    },
    name: 'refund',
  };
}

/** The entries of the sidebar of a change, `*` before the one lit, and the way back. */
const CHANGE_SIDE = `(() => {
  const nav = document.querySelector('.desktop-sidebar nav[aria-label="The change"]');
  return nav !== null && {
    head: document.querySelector('.desktop-sidebar .sidebar-title')?.textContent,
    entries: [...nav.querySelectorAll('a')].map((link) => (link.getAttribute('aria-current') ? '* ' : '') + link.textContent + ' ' + link.getAttribute('href')),
    back: [...document.querySelectorAll('.desktop-sidebar .side-back a')].map((link) => link.textContent + ' ' + link.getAttribute('href')),
    main: document.querySelector('nav[aria-label="Main navigation"]') !== null,
    home: document.querySelector('.desktop-sidebar .brand')?.getAttribute('href') ?? null,
    toolbar: document.querySelector('.top-header, .app-fade') !== null,
  };
})()`;

test.skipIf(SKIPPED).concurrent(
  !SKIPPED
    ? 'a change has four sidebar pages, proposed scenarios, flow sources in Records and keyboard controls for its review'
    : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      await send('Page.navigate', { url: `${address}/changes/change-refund` });
      expect(await waitFor(send, CHANGE_SIDE)).toEqual({
        head: 'Refunds',
        entries: ['* Need /changes/change-refund', 'Records /changes/change-refund/records', 'Scenarios /changes/change-refund/scenarios', 'Review /changes/change-refund/review'],
        back: ['Back to Changes /changes'],
        main: false,
        home: '/',
        toolbar: false,
      });
      expect(await waitFor(send, `document.querySelectorAll('h1').length === 1 && document.querySelector('main .record-title h1')?.textContent`)).toBe('Refunds');

      // Scenarios: those the change adds and updates, each with what it does; a row opens the scenario as it would be.
      await click(send, 'nav[aria-label="The change"] a[href="/changes/change-refund/scenarios"]');
      expect(await visibleText(send, '.change-scenarios .record-title')).toBe('Scenarios');
      expect(await waitFor(send, `[...document.querySelectorAll('.change-scenarios .scenario-link')].map(a =>
        [a.closest('section').getAttribute('aria-label'), a.querySelector('.scenario-name').textContent, a.getAttribute('href')])`))
        .toEqual([
          ['Added', 'Get the money back', '/changes/change-refund/scenarios/scenario-refund'],
          ['Changed', 'Pay, and try again on no answer', '/changes/change-refund/scenarios/scenario-pay'],
        ]);
      expect(await visibleText(send, '.scenario-count')).toBe('1 journey');
      expect(await waitFor(send, `!document.querySelector('.row-list-heading')`)).toBe(true);
      await click(send, 'main a[href="/changes/change-refund/scenarios/scenario-pay"]');
      let read = await page(send, (each) => each.results.length > 0);
      expect(read.title).toBe('A shopper pays');
      expect(await waitFor(send, `!document.querySelector('.top-header [aria-haspopup="menu"], .top-header [aria-label="Home"]')`)).toBe(true);
      expect(read.rows).toEqual(['> 0 · A shopper pays', '- 1 · Verify the card', '- 2 · Pass both to the engine', '- 3 · Lock the voucher', '- 4 · Charge the card', '- 5 · Burn the voucher', '- 6 · Put the voucher back']);
      expect(await waitFor(send, `document.querySelector('.desktop-sidebar .sidebar-title')?.textContent`)).toBe('Pay, and try again on no answer');
      // The byline names the proposal. The steps describe its effect and keep the same way back.
      expect(await visibleText(send, '.proposal-label')).toBe('Proposal');
      expect(await visibleText(send, '.proposal-name')).toBe('Refunds');
      expect(await visibleText(send, '.sidebar-under')).toBe('Changed in this proposal');
      expect(await visibleText(send, '.side-back a')).toBe('Back to Scenarios');
      expect(await waitFor(send, `[...document.querySelectorAll('.side-back a, .proposal-link')].map(a => a.pathname)`))
        .toEqual(['/changes/change-refund/scenarios', '/changes/change-refund/scenarios']);
      // A scenario the change adds says so.
      await send('Page.navigate', { url: `${address}/changes/change-refund/scenarios/scenario-refund` });
      expect(await visibleText(send, '.sidebar-under')).toBe('Added in this proposal');
      expect(await visibleText(send, '.proposal-name')).toBe('Refunds');
      // At the payment, the results are those of the flow as it would be.
      await send('Page.navigate', { url: `${address}/changes/change-refund/scenarios/scenario-pay?case=1&took=ok.ok.ok` });
      read = await page(send, (each) => each.title === 'Charge the card');
      expect(read.results.map((result) => result.split(' / ')[0])).toEqual(['Approved', 'Declined by the bank', 'No answer']);

      // Old bookmarks open the proposed edits in Records, including links to a specific outcome.
      await send('Page.navigate', { url: `${address}/changes/change-refund/flows/flow-pay#declined` });
      expect(await waitFor(send, `document.querySelector('main #flow-pay .written-toggle[aria-expanded=true]') && location.pathname + location.hash`)).toBe('/changes/change-refund/records#flow-pay');
      expect(await waitFor(send, `document.querySelector('nav[aria-label="The change"] a[aria-current]')?.textContent`)).toBe('Records');
      expect(await visibleText(send, '#flow-pay')).toContain('Declined by the bank');
      expect(await waitFor(send, `document.activeElement.matches('.written-citation') && location.search`)).toBe('?outcome=declined');
      expect(await waitFor(send, `document.querySelector('#flow-pay .written-path a')?.getAttribute('href')`)).toBe('/flows/flow-pay');
      expect(await waitFor(send, `!document.querySelector('main a[href*="/changes/change-refund/flows/"], .breadcrumb')`)).toBe(true);

      // Start with the open blocker. Tab to a fixed finding, open it with Enter and close it with Space.
      await click(send, 'nav[aria-label="The change"] a[href="/changes/change-refund/review"]');
      const POINTS = `(() => { const rows = [...document.querySelectorAll('main .point-row')]; return rows.length > 0 && rows.map((row) => { const toggle = row.querySelector('.point-toggle'); const body = row.querySelector('.point-body'); return toggle.querySelector('.point-name').textContent + ' | ' + toggle.querySelector('.marks').textContent + ' | ' + toggle.getAttribute('aria-expanded') + ' | ' + (body !== null && !body.hidden); }); })()`;
      expect(await waitFor(send, POINTS)).toEqual(['No refund window is said. | Block · Open | false | false', 'A late answer is lost. | Block · Reopened | false | false', 'A refund could be paid twice. | Note · Fixed | false | false']);
      await send('Runtime.evaluate', { expression: `document.querySelector('main .point-row .point-toggle').focus()` });
      const focused = `document.activeElement.closest('.point-row')?.querySelector('.point-name')?.textContent ?? document.activeElement.textContent`;
      for (let tries = 0; tries < 6 && (await waitFor(send, focused)) !== 'A refund could be paid twice.'; tries++) await key(send, 'Tab');
      expect(await waitFor(send, focused)).toBe('A refund could be paid twice.');
      await key(send, 'Enter');
      expect(await until<string[]>(send, POINTS, (rows) => rows[2]?.endsWith('true | true') === true)).toContain('A refund could be paid twice. | Note · Fixed | true | true');
      expect(await waitFor(send, `[...document.querySelectorAll('main .point-row')][2].querySelector('.point-thread')?.textContent`)).toBe('Author fixed once.');
      await key(send, ' ');
      expect(await until<string[]>(send, POINTS, (rows) => rows[2]?.endsWith('false | false') === true)).toContain('A refund could be paid twice. | Note · Fixed | false | false');
    }, refundModel()),
  60_000,
);

/** The recipe of a rollback that two journeys run, with an ending of the rollback that nothing reaches, a rule that a step inside it breaks, and a change that renames the rollback. */
function rollbackModel(): { records: Files; name: string } {
  const records: Files = { ...recipe('a-rollback-that-two-journeys-run.md').records };
  // This fixture isolates the original two callers. The interruption
  // examples add two more, with their own ordering of the same operations.
  for (const id of ['scenario-cancel-before-release', 'scenario-cancel-after-release', 'scenario-open-return', 'flow-take-late-cancel']) delete records[id];
  const rollback = records['scenario-give-back-stock'] as { ends: Record<string, unknown> };
  records['scenario-give-back-stock'] = { ...rollback, ends: { ...rollback.ends, gone: { name: 'The stock is gone.' } } };
  records['rule-free-only-when-cancelled'] = { kind: 'state', name: 'Stock is freed only for an order that is cancelled', change: { 'data-stock': 'status' }, to: 'free', must: { 'data-order': { status: 'cancelled' } } };
  records['changes/change-name-the-rollback.yaml'] = { name: 'Name the rollback', prompt: 'Say that the stock is freed.', update: { 'scenarios/scenario-give-back-stock': { name: 'Free the stock an order holds' } } };
  return { records, name: 'a-rollback-that-two-journeys-run' };
}

/** What the bar says where a journey comes out of a scenario it entered: its quiet sentences, and each list of an ending with its rows. */
const LEFT = `(() => { const bar = document.querySelector('section[aria-label="Where the journey stands"]'); return bar && { quiet: [...bar.querySelectorAll('.bar-quiet')].map((each) => each.textContent), lists: [...bar.querySelectorAll('.end-list')].map((list) => list.querySelector('.bar-caption').textContent + ': ' + [...list.querySelectorAll('.end-row')].map((row) => [...row.children].map((each) => each.textContent).join(' ')).join(' | ')) }; })()`;

test.skipIf(SKIPPED).concurrent(
  !SKIPPED
    ? 'a journey goes into a scenario it enters and comes out: the step that enters names it, a link to its page, with its steps set in under it, and where the journey comes out the bar says at which ending and what that ending asks; the hidden scenario has a page of its own that says who enters it; a change to it touches both journeys'
    : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      // Out of the rollback at `stuck`, on to the step that hands the stock to a person.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-pay-for-an-order?case=1&took=ok.declined.failed` });
      let read = await page(send, (each) => each.title === 'Hand the stock to a person' && each.lit !== null);
      expect(read).toMatchObject({ says: ['Order service creates in Cases for a person.'], results: ['The case is on record for a person / Ends: The payment is declined, and a person has the stock to free.'], lit: 'app-orders->store-db' });
      expect(read.rows).toEqual([
        '0 · Pay for an order',
        '1 · Hold the stock for the order',
        '2 · Take the payment · The payment is declined',
        '- 3 · Mark the order paid · Skipped: needs Payment to be approved; it is declined.',
        '4 · Give back the stock an order holds · The stock is still held.',
        '5 · Release the stock · The stock table does not answer',
        '> 6 · Hand the stock to a person',
      ]);
      expect(await waitFor(send, LEFT)).toEqual({ quiet: ['Give back the stock an order holds ends: The stock is still held.'], lists: ['Unchanged: Stock held for the order as when entered holds'] });
      // The step that enters is no button, and its name is the link; the step inside is set in, the others not.
      expect(await waitFor(send, `[...document.querySelectorAll('nav[aria-label="Steps"] .journey-step')].map((row) => row.tagName.toLowerCase() + ' ' + getComputedStyle(row).marginLeft + (row.querySelector('a') ? ' ' + row.querySelector('a').getAttribute('href') : '')).join(' | ')`)).toBe(
        'button 0px | button 0px | button 0px | button 0px | div 0px /scenarios/scenario-give-back-stock | button 24px | button 0px',
      );
      // Back at the step inside: it is lit, and its results lead out of the rollback, where the step that entered it routes them.
      await clickOn(send, 'nav[aria-label="Steps"] .journey-row', 'Release the stock');
      read = await page(send, (each) => each.title === 'Release the stock');
      expect(read).toMatchObject({ results: ['The stock is free again / Ends: The payment is declined, and the stock is free again.', '* The stock table does not answer / Hand the stock to a person'], lit: 'app-orders->store-db', search: '?case=1&took=ok.declined.failed&at=3' });
      expect(await waitFor(send, LEFT)).toEqual({ quiet: [], lists: [] });

      // The rollback's own page: its steps, no journeys of its own, and the scenarios that enter it.
      await click(send, 'nav[aria-label="Steps"] a[href="/scenarios/scenario-give-back-stock"]');
      read = await page(send, (each) => each.title === 'Give back the stock an order holds');
      // A problem in it is told on it.
      expect(read.captions).not.toContain('Across the model');
      expect(read).toMatchObject({
        results: [],
        lines: ['Warning: No route names the ending gone.', 'Entered from: Cancel an order, Pay for an order'],
        rows: ['> 0 · Give back the stock an order holds', '- 1 · Release the stock'],
        search: '',
      });
      expect(await waitFor(send, `!document.querySelector('.top-header [aria-haspopup="menu"], .top-header [aria-label="Home"]')`)).toBe(true);
      await click(send, 'section[aria-label="Where the journey stands"] a[href="/scenarios/scenario-cancel-an-order"]');
      read = await page(send, (each) => each.title === 'Cancel an order');

      // A rule broken by a step inside it is broken where that step stands in the journey.
      await send('Page.navigate', { url: `${address}/rules/rule-free-only-when-cancelled` });
      expect(await waitFor(send, `(() => {
        const trace = document.querySelector('.rule-example');
        return trace && [trace.querySelector('h3').textContent, trace.querySelector('.rule-reason a').textContent, trace.querySelector('.rule-replay').getAttribute('href')];
      })()`)).toEqual(['Pay for an order', 'Release the stock', '/scenarios/scenario-pay-for-an-order?case=1&took=ok.declined.ok&at=3']);

      // Features lists it under no feature, with the scenarios that enter it in place of journeys.
      await send('Page.navigate', { url: `${address}/features` });
      expect(await waitFor(send, `document.querySelector('main a[href="/scenarios/scenario-give-back-stock"]')?.textContent`)).toBe('Give back the stock an order holdsEntered from 2 scenarios');

      // A change that renames it touches both journeys that enter it; under the change, the step that enters leads to its page there.
      await send('Page.navigate', { url: `${address}/changes/change-name-the-rollback/scenarios` });
      expect(await visibleText(send, '.change-scenarios .scenario-count')).toBe('Entered from 2 scenarios');
      expect(await waitFor(send, `[...document.querySelectorAll('.change-scenarios .scenario-link')].map(row => row.querySelector('.scenario-name').textContent + ' ' + row.getAttribute('href'))`)).toEqual([
        'Free the stock an order holds /changes/change-name-the-rollback/scenarios/scenario-give-back-stock',
        'Cancel an order /changes/change-name-the-rollback/scenarios/scenario-cancel-an-order',
        'Pay for an order /changes/change-name-the-rollback/scenarios/scenario-pay-for-an-order',
      ]);
      await click(send, 'main a[href="/changes/change-name-the-rollback/scenarios/scenario-cancel-an-order"]');
      read = await page(send, (each) => each.title === 'Cancel an order' && each.rows.length > 2);
      expect(read.rows.slice(1)).toEqual(['- 1 · Mark the order cancelled', '2 · Free the stock an order holds', '- 3 · Release the stock']);
      expect(await visibleText(send, '.sidebar-under')).toBe('Changed in this proposal');
      expect(await visibleText(send, '.proposal-name')).toBe('Name the rollback');
      expect(await waitFor(send, `document.querySelector('nav[aria-label="Steps"] div.journey-row a')?.getAttribute('href')`)).toBe('/changes/change-name-the-rollback/scenarios/scenario-give-back-stock');
    }, rollbackModel()),
  60_000,
);

test.skipIf(SKIPPED).concurrent('a scenario with its own blocking error shows the problem without a model-wide heading', async () => {
  const records = goldenModel();
  records['scenario-pay'].steps = [{ flow: 'flow-verify', on: { ok: 'undeclared', expired: 'stopped' } }];
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: `${address}/scenarios/scenario-pay` });
    const read = await page(send, (each) => each.says.length > 0);
    expect(read.says).toEqual(['Not walked: it has an error of its own.']);
    expect(read.lines).toContainEqual(expect.stringMatching(/^Error: .*undeclared/));
    expect(read.captions).not.toContain('Across the model');
    await clickOn(send, '.scenario-views a', 'Overview');
    const blocked = await page(send, (r) => r.search === '?view=overview');
    expect(blocked.says).toEqual(read.says);
    expect(blocked.results).toEqual([]);
  }, { name: 'Shop', records });
}, 60_000);

/** The golden model with a second scenario that only verifies the card, a rule of state on the card, and the file of the payment service left open: `scenario-pay` needs it, `scenario-check` does not. */
function faultyModel(): { records: Files; name: string } {
  return {
    records: {
      ...goldenModel(),
      'scenario-check': { name: 'Check a card', feature: 'feature-pay', steps: [{ flow: 'flow-verify', on: { ok: 'fine', expired: 'refused' } }], ends: { fine: { name: 'The card is fine.' }, refused: { name: 'The card is refused.' } } },
      'rule-card-set-once': { kind: 'state', name: 'The status of a card is set once', change: { 'data-card': 'status' }, must: { 'data-card': { status: 'unset' } } },
      'system-payment': 'name: "Payment service\nexternal: true\n',
    },
    name: 'Shop',
  };
}

test.skipIf(SKIPPED).concurrent(
  !SKIPPED ? 'one record has an error: the scenario that needs it says what it waits for, the other is followed to its ending, and a rule says what it was not judged in' : 'skipped: there is no Chrome',
  () =>
    inChrome(async (send, address) => {
      // The scenario that needs the record is not walked, and names it.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-pay` });
      let read = await page(send, (each) => each.says.length > 0);
      expect(read).toMatchObject({ title: 'Pay with a card and a voucher', says: ['Not walked: it needs system-payment, where the check found an error. seefore check says what to mend.'], results: [] });

      // The scenario that does not need it is walked, and followed result by result to an ending.
      await send('Page.navigate', { url: `${address}/scenarios/scenario-check` });
      read = await page(send, (each) => each.results.length > 0);
      expect(read.says).toEqual([]);
      await clickOn(send, '.result');
      read = await page(send, (each) => each.title === 'Verify the card');
      expect(read.results.map((result) => result.split(' / ')[0])).toEqual(['Card is active', 'Card is expired']);
      await clickOn(send, '.result', 'Card is expired');
      read = await page(send, (each) => each.title.includes('The card is refused.'));
      expect(read.title).toBe('Ends The card is refused.');

      // The list says which is walked.
      await send('Page.navigate', { url: `${address}/features` });
      expect(await waitFor(send, `(() => { const rows = [...document.querySelectorAll('main a[href^="/scenarios/"]')]; return rows.length === 2 && rows.map((row) => row.textContent); })()`)).toEqual(['Check a card2 journeys', 'Pay with a card and a voucherNot walked']);

      // The rule is not judged, and says what it found and what it waits for.
      await send('Page.navigate', { url: `${address}/rules/rule-card-set-once` });
      expect(await visibleText(send, 'main .rule-article .record-marks')).toBe('Not judged');
      expect(await waitFor(send, `document.querySelector('.facts a')?.pathname`)).toBe('/scenarios/scenario-pay');
      expect(await waitFor(send, `(() => { const facts = [...document.querySelectorAll('main dl.facts > div')]; return facts.length > 0 && facts.map((fact) => fact.querySelector('dt').textContent + ': ' + fact.querySelector('dd').textContent); })()`)).toEqual([
        'Kind: State: a fact getting another tag',
        'Looked at: 2 things',
        'Not judged in: Pay with a card and a voucher · 1 of 2 scenarios walked whole',
      ]);
    }, faultyModel()),
  60_000,
);

test.skipIf(SKIPPED)('group badges on open and closed boxes, frames and record links are separate picks', async () => {
  const records = {
    'system-shop': { name: 'Shop' },
    'group-platform': { name: 'Platform', in: 'system-shop' },
    'app-core': { name: 'Core', in: 'group-platform', kind: 'service' },
    'group-kernel': { name: 'Kernel', in: 'app-core' },
    'component-decide': { name: 'Decide', in: 'group-kernel' },
    'component-egress': { name: 'Egress', in: 'group-kernel' },
    'group-entry': { name: 'Entry', in: 'app-core' },
    'component-start': { name: 'External Payment Egress Proxy', in: 'group-entry' },
    'connection-check': { from: 'component-start', to: 'component-decide' },
    'context-entry': { must: 'Keep one owner.', why: 'Support needs one contact.', about: 'group-entry' },
  };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: `${address}/?depth=components` });
    await waitFor(send, BOXES('component-start'));
    expect(await waitFor(send, `(() => {
      const box = document.querySelector('.architecture-node[data-id="component-start"]');
      const title = box.querySelector('strong');
      const style = getComputedStyle(box);
      const room = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      return { wrapped: title.offsetHeight > parseFloat(getComputedStyle(title).lineHeight), fits: box.querySelector('.architecture-node-heading').offsetHeight <= room };
    })()`)).toEqual({ wrapped: true, fits: true });
    const pick = async (selector: string, id: string) => {
      await click(send, selector);
      const open = `/models/${id}`;
      const details = await panel(send, (p) => p !== 'closed' && p.open === open);
      expect(details).toMatchObject({ open });
      return details;
    };
    await pick('.architecture-boundary [data-group="group-platform"]', 'group-platform');
    await pick('[data-id="app-core"] .architecture-node-heading strong', 'app-core');
    expect(await pick('[data-id="group-kernel"] .architecture-node-heading strong', 'group-kernel')).toMatchObject({ head: 'Kernel, Group', sections: [] });
    await pick('[data-id="component-start"] .architecture-node-heading strong', 'component-start');
    expect(await pick('[data-group="group-entry"]', 'group-entry')).toMatchObject({ head: 'Entry, Group', sections: [] });
    await click(send, '.panel-open');
    expect(await waitFor(send, `location.pathname === '/models/group-entry' && ['app-core', 'component-start'].every(id => document.querySelector('a[href="/models/' + id + '"]')) && !!document.querySelector('a[href="/context/context-entry"]')`)).toBe(true);
    await click(send, 'a[href="/context/context-entry"]');
    expect(await waitFor(send, `document.querySelector('main h1')?.textContent === 'Keep one owner.' && !document.querySelector('.top-header')`)).toBe(true);
    expect(await visibleText(send, 'main .panel-text')).toBe('Support needs one contact.');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, `!!document.querySelector('.top-header .drawer-button') && !document.querySelector('.header-slot, .breadcrumb')`)).toBe(true);
    await click(send, '.drawer-button');
    await click(send, '.sidebar-navigation a[href="/context"]');
    expect(await visibleText(send, 'main .large-title')).toBe('Context');
  }, { name: 'Groups', records });
}, 30000);

test.skipIf(SKIPPED).concurrent('Context puts the mark above the sentence and lists one About link per row', async () => {
  const records = {
    'person-rider': { name: 'Rider' },
    'system-rides': { name: 'Ride booking and cancellation service' },
    'context-cancel': { prefer: 'Allow free cancellation before the ride starts.', why: 'Riders can change their minds.', about: ['person-rider', 'system-rides'] },
    'context-basic': { must: 'Keep one contact.', why: 'Support needs one owner.' },
  };
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/context/context-cancel' });
    expect(await visibleText(send, 'main .record-marks')).toBe('Prefer');
    for (const width of [1280, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, `(() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const first = bounds('.facts a[href="/actors/person-rider"]');
        const second = bounds('.facts a[href="/models/system-rides"]');
        return bounds('.record-marks').bottom < bounds('main h1').top &&
          bounds('.facts dt').top === first.top && first.left === second.left && first.bottom < second.top &&
          document.querySelectorAll('main .facts a .tile').length === 2 && document.documentElement.scrollWidth === ${width};
      })()`)).toBe(true);
    }
    await click(send, 'main .facts a[href="/models/system-rides"]');
    expect(await visibleText(send, 'main .model-article h1')).toBe('Ride booking and cancellation service');
    expect(await waitFor(send, `!document.querySelector('.header-slot, .breadcrumb')`)).toBe(true);
    await send('Page.navigate', { url: address + '/context/context-basic' });
    expect(await visibleText(send, 'main .record-marks')).toBe('Must');
    expect(await waitFor(send, `!document.querySelector('main .facts, .breadcrumb')`)).toBe(true);
  }, { name: 'Context', records });
}, 30_000);

test.skipIf(SKIPPED).concurrent('Features lists journey counts and only marks broken journeys on the feature article', async () => {
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/features' });
    expect(await visibleText(send, 'main a[href="/scenarios/scenario-forget-the-restore"] .row-cell')).toBe('5 journeys');
    expect(await waitFor(send, `!document.querySelector('main .journey-dot')`)).toBe(true);
    await click(send, 'main a[href="/features/feature-voucher-payment"]');
    expect(await visibleText(send, 'main .feature-article h1')).toBe('Voucher payment');
    expect(await visibleText(send, 'main .record-marks')).toBe('Feature');
    expect(await waitFor(send, `[...document.querySelectorAll('main .row-grid')].map(a =>
      [a.pathname, a.querySelector('.row-cell').textContent, !!a.querySelector('.journey-dot')])`)).toEqual([
      ['/scenarios/scenario-pay-with-a-voucher', '6 journeys', false],
      ['/scenarios/scenario-forget-the-restore', '5 journeys', true],
    ]);
    for (const width of [1280, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, `(() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const name = bounds('.row-grid-name:has(.journey-dot) .row-name');
        const count = bounds('.row-grid:has(.journey-dot) .row-cell');
        return !document.querySelector('.breadcrumb, .header-slot') && bounds('.record-marks').bottom < bounds('main h1').top &&
          [...document.querySelectorAll('main .row-name, main .row-cell')].every(e => e.scrollWidth <= e.clientWidth + 1) &&
          (innerWidth > 320 ? !document.querySelector('.top-header') && name.right <= count.left
            : !!document.querySelector('.drawer-button') && name.bottom <= count.top && name.left === count.left);
      })()`)).toBe(true);
    }
    await click(send, 'main a[href="/scenarios/scenario-forget-the-restore"]');
    expect(await waitFor(send, `location.pathname === '/scenarios/scenario-forget-the-restore' && !!document.querySelector('.journey-bar-title')`)).toBe(true);
  });
}, 30_000);

test.skipIf(SKIPPED).concurrent('the connection diagram points from source to destination when the endpoint links stack', async () => {
  const records = goldenModel();
  records['system-payment'].name = 'Payment authorization and settlement service';
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/connections/connection-engine-payment' });
    expect(await waitFor(send, `document.querySelector('h1 .connection-direction') &&
      [...document.querySelectorAll('.connection-end a')].map(a => a.pathname)`)).toEqual(['/models/app-engine', '/models/system-payment']);
    for (const width of [1280, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, `(() => {
        const [from, to] = [...document.querySelectorAll('.connection-end a')].map(a => a.getBoundingClientRect());
        const arrow = document.querySelector('.connection-arrow').getBoundingClientRect();
        const stacked = innerWidth === 320;
        return document.documentElement.scrollWidth === document.documentElement.clientWidth &&
          document.querySelectorAll('.connection-end a .tile').length === 2 &&
          (stacked ? from.bottom <= arrow.top && arrow.bottom <= to.top && arrow.left >= to.left && arrow.right <= to.right
            : from.right <= arrow.left && arrow.right <= to.left && from.width === to.width);
      })()`)).toBe(true);
    }
    await click(send, '.connection-end a[href="/models/app-engine"]');
    expect(await waitFor(send, `location.pathname === '/models/app-engine' && !!document.querySelector('main article h1')`)).toBe(true);
  }, { name: 'Payments', records });
}, 30_000);

test.skipIf(SKIPPED).concurrent('a rule article puts the verdict above the statement and keeps its scope and definition readable', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    await send('Page.navigate', { url: address + '/rules/rule-no-hold-left' });
    expect(await visibleText(send, 'main .rule-article .record-marks')).toBe('Holds');
    expect(await visibleText(send, 'main h1')).toContain('No journey ends with the card still held');
    expect(await visibleText(send, 'main .panel-text')).toContain('A hold that nobody charges');
    expect(await visibleText(send, 'main .rule-text')).toContain('kind: end');
    for (const width of [1280, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      expect(await waitFor(send, `(() => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const source = bounds('main pre');
        const label = bounds('main .section-label');
        return !document.querySelector('.breadcrumb, .header-slot') &&
          bounds('.record-marks').bottom < bounds('main h1').top &&
          document.querySelectorAll('main h1').length === 1 &&
          document.documentElement.scrollWidth === document.documentElement.clientWidth &&
          (innerWidth > 320
            ? !document.querySelector('.top-header') && bounds('main .facts dd').left === source.left
            : !!document.querySelector('.drawer-button') && label.bottom <= source.top);
      })()`)).toBe(true);
    }
    await click(send, '.drawer-button');
    await click(send, '.sidebar-navigation a[href="/rules"]');
    expect(await visibleText(send, 'main .large-title')).toBe('Rules');
  }, { name: 'City rides', records });
}, 30_000);

test.skipIf(SKIPPED).concurrent('model articles show one title and keep related records readable on phones', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    for (const [path, title, link] of [
      ['/models/app-billing', 'Billing service', '/technologies/tech-go'],
      ['/actors/person-rider', 'Rider', '/connections/connection-rider-phone'],
      ['/connections/connection-billing-payment', 'Holds, charges and releases the card at', '/flows/flow-hold-card'],
      ['/technologies/tech-postgresql', 'PostgreSQL', '/models/store-db'],
      ['/data/data-driver', 'Driver', '/flows/flow-find-driver'],
      ['/data/data-card', 'Card', '/flows/flow-hold-card'],
      ['/flows/flow-hold-card', 'Hold the fare on the card', '/scenarios/scenario-ask-for-a-ride?step=4'],
      ['/repositories/repo-services', 'rides-services', '/models/app-billing'],
      ['/technologies/tech-go', 'Go', '/models/app-billing'],
    ] as const) {
      await send('Page.navigate', { url: address + path });
      expect(await visibleText(send, 'main .model-article h1')).toBe(title);
      for (const width of [1280, 320]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        const toolbar = width === 320 ? "!!document.querySelector('.top-header .drawer-button')" : "!document.querySelector('.top-header')";
        expect(await waitFor(send, toolbar), `${path} at ${width}px`).toBe(true);
        expect(await waitFor(send, `(() => {
          const article = document.querySelector('main article');
          const bounds = selector => article.querySelector(selector).getBoundingClientRect();
          return {
            breadcrumb: !!document.querySelector('.header-slot, .breadcrumb'),
            markAboveTitle: bounds('.record-marks').bottom < bounds('h1').top,
            linked: !!article.querySelector('a[href="${link}"]'),
            clipped: [...article.querySelectorAll('.row-name, .row-cell, .facts a, .mono, .state-tags dd, .outcome')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        })()`), `${path} at ${width}px`).toEqual({ breadcrumb: false, markAboveTitle: true, linked: true, clipped: [], overflow: 0 });
      }
    }
    await click(send, 'main a[href="/models/app-billing"]');
    expect(await visibleText(send, '.model-article .facts a[href="/technologies/tech-go"]')).toBe('Go');
    await scrollAndClick(send, '.facts a[href="/repositories/repo-services"]');
    expect(await visibleText(send, '.model-article .facts .mono')).toBe('https://example.com/city-rides/rides-services.git');
    await send('Page.navigate', { url: address + '/data/data-hold' });
    await scrollAndClick(send, '.state-tags a[href="/flows/flow-hold-card"]');
    expect(await visibleText(send, '#outcome-refused .state-words a')).toBe('Card hold');
    await scrollAndClick(send, '.flow-operation a[href="/connections/connection-billing-payment"]');
    expect(await waitFor(send, `document.querySelector('.connection-direction') &&
      [...document.querySelectorAll('.connection-end a')].map(a => a.pathname)`)).toEqual(['/models/app-billing', '/models/system-payment']);
    expect(await visibleText(send, '.facts a[href="/data/data-card"]')).toBe('Card');
    await click(send, '.connection-end a[href="/models/system-payment"]');
    expect(await waitFor(send, `document.querySelector('main article h1')?.textContent === 'Payment service'`)).toBe(true);
  }, { name: 'City rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('stage headings leave the steps, skipped branches and a rule break at their original positions', async () => {
  const records = goldenModel();
  const steps = records['scenario-pay']['steps'] as unknown[];
  steps.splice(5, 0, { stage: 'Restore' });
  steps.splice(4, 0, { stage: 'Redeem' });
  steps.unshift({ stage: 'Check' });
  records['rule-no-burn'] = { name: 'Keep the voucher', kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-card': { status: 'expired' } } };
  await inChrome(async (send, address) => {
    const url = `${address}/scenarios/scenario-pay`;
    const headings = `[...document.querySelectorAll('nav[aria-label="Steps"] h2')].map(h => [h.textContent, h.tabIndex, h.nextElementSibling.querySelector('.journey-step-number').textContent])`;
    const expected = [['Check', -1, '1'], ['Redeem', -1, '5'], ['Restore', -1, '6']];
    await send('Page.navigate', { url });
    const first = await page(send);
    expect(first.rows).toHaveLength(7);
    expect(await waitFor(send, headings)).toEqual(expected);
    expect(await waitFor(send, "document.querySelector('.journey-stage').previousElementSibling.querySelector('.journey-step-number').textContent")).toBe('0');
    await send('Page.navigate', { url: `${url}?case=1&took=ok.ok.ok.declined` });
    const skipped = await page(send, (read) => read.title === 'Put the voucher back');
    expect(skipped.rows[5]).toContain('Skipped');
    expect(await waitFor(send, headings)).toEqual(expected);

    await send('Page.navigate', { url: `${address}/rules/rule-no-burn` });
    const link = 'section[aria-label="Evidence"] .rule-replay';
    expect(await visibleText(send, link)).toBe('Open failing step');
    expect(await visibleText(send, '.rule-reason')).toContain('Burn the voucher');
    expect(await visibleText(send, '.rule-actual')).toContain('active');
    await click(send, '.rule-trace summary');
    expect(await visibleText(send, '.rule-expected')).toContain('expired');
    await click(send, link);
    const broken = await page(send, (read) => read.title === 'Burn the voucher');
    expect(broken.search).toBe('?case=1&took=ok.ok.ok.ok.ok&at=5');
    expect(await waitFor(send, headings)).toEqual(expected);
  }, { records, name: 'Staged payments' });
}, 60_000);

test.skipIf(SKIPPED).concurrent('Overview walks four City Rides stages in the same bar and switches to Full at the exact retry', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const url = `${address}/scenarios/scenario-finish-and-pay`;
    await send('Page.navigate', { url });
    expect((await page(send)).rows).toHaveLength(15);
    await clickOn(send, '.scenario-views a', 'Overview');
    const start = await page(send, (r) => r.rows.length === 5 && r.search === '?view=overview');
    expect(start.title).toBe('A driver ends the ride');
    expect(start.rows.slice(1)).toEqual(['- 1 · Finish the ride', '- 2 · Collect the fare', '- 3 · Free the driver', '- 4 · Send the update']);
    expect(start.results).toEqual(['Start / Finish the ride']);
    await press(send, 'ArrowRight');
    expect((await page(send, (r) => r.title === 'Finish the ride')).search).toBe('?case=1&view=overview');
    await clickOn(send, '.result', 'The ride is finished');
    const fare = await page(send, (r) => r.title === 'Collect the fare');
    expect(fare.search).toBe('?case=1&took=ok.ok&view=overview');
    expect(fare.results).toHaveLength(4);
    expect(fare.results.every((line) => line.endsWith(' / Free the driver'))).toBe(true);
    expect(await waitFor(send, `!/Waiting for a choice|Explore in Full|Steps in this stage|Copy Overview link|Saved examples/.test(document.body.innerText)`)).toBe(true);
    await scrollAndClick(send, '.result', 'No answer from the Payment service');
    const free = await page(send, (r) => r.title === 'Free the driver');
    expect(free.search).toBe('?case=1&took=ok.ok.ok.ok.no-answer.exhausted.ok.ok.ok&view=overview');
    expect(free.rows[2]).toContain('The charge is left to a later try');
    await press(send, 'ArrowRight');
    const update = await page(send, (r) => r.title === 'Send the update');
    expect(update.results).toEqual([
      expect.stringMatching(/^The Push service accepts.* \/ Ends · .*accepted the message/),
      expect.stringMatching(/^No answer.* \/ Ends · .*did not confirm the message/),
    ]);
    await clickOn(send, '.result', 'The Push service accepts');
    const end = await page(send, (r) => r.title.includes('no confirmed charge'));
    expect(end.search).toBe(`?case=1&took=${unpaid}&view=overview`);

    const chosen = `${url}?case=1&took=${unpaid}&at=6`;
    await send('Page.navigate', { url: chosen + '&view=overview' });
    const retry = await page(send, (r) => r.title === 'Collect the fare');
    expect(retry.rows[2]).toMatch(/^> 2 · Collect the fare.*The tries are used up/);
    expect(await waitFor(send, `!document.querySelector('[data-item]')`)).toBe(true);
    await clickOn(send, '.journey-step', 'Collect the fare');
    await clickOn(send, '.scenario-views a', 'Full');
    const full = await page(send, (r) => r.rows.length === 16 && r.title === 'Charge the fare from the hold');
    expect(full.search).toBe(`?case=1&took=${unpaid}&at=6`);
    expect(full.results).toContainEqual(expect.stringContaining('* The tries are used up'));
    expect(await waitFor(send, `!document.body.innerText.includes('Saved examples')`)).toBe(true);
    expect(await waitFor(send, `!document.querySelector('.top-header :is([aria-label="Home"], [aria-label="Go back"], [aria-label="Go forward"], [aria-haspopup="menu"])')`)).toBe(true);
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect((await page(send, (r) => r.title === 'Collect the fare')).search).toBe(retry.search);
    await send('Runtime.evaluate', { expression: 'history.forward()' });
    expect((await page(send, (r) => r.title === 'Charge the fare from the hold')).search).toBe(full.search);
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect((await page(send, (r) => r.title === 'Collect the fare')).search).toBe(retry.search);

    await scrollAndClick(send, '.journey-step', 'Send the update');
    const notify = await page(send, (r) => r.title === 'Send the update');
    expect(notify.search).toBe(`?case=1&took=${unpaid}&at=12&view=overview`);
    await scrollAndClick(send, '.result', 'No answer from the Push service');
    const changed = `?case=1&took=${unpaid.split('.').slice(0, -1).join('.')}.no-answer.exhausted&view=overview`;
    expect((await page(send, (r) => r.title.includes('did not confirm'))).search).toBe(changed);
    expect(await visibleText(send, '.journey-steps')).toContain('The charge is left to a later try');
    await press(send, 'ArrowLeft');
    expect((await page(send, (r) => r.title === 'Send the update')).search).toBe(notify.search);
    await press(send, 'ArrowRight');
    expect((await page(send, (r) => r.title.includes('no confirmed charge'))).search).toBe(end.search);
  }, { name: 'Rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('a proposed replay names its change above the step and inside the steps drawer', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const change = address + '/changes/change-late-cancel-fee';
    const scenario = '/scenarios/scenario-cancel-a-ride?case=1&view=overview';
    const name = 'Charge a fee when a rider cancels late';
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: change + scenario });
    expect(await visibleText(send, '.proposal-name')).toBe(name);
    expect(await waitFor(send, `(() => {
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      const link = bounds('.proposal-link');
      return link.top >= bounds('.top-header').bottom && link.bottom <= bounds('.journey-bar').top &&
        link.height > 0 && link.left >= 0 && link.right <= innerWidth && document.documentElement.scrollWidth === innerWidth;
    })()`)).toBe(true);
    await click(send, '.drawer-button');
    expect(await visibleText(send, '.sidebar-drawer .sidebar-under')).toBe('Changed by ' + name);
    await press(send, 'Escape');
    await click(send, '.proposal-link');
    expect(await waitFor(send, `document.querySelector('.change-scenarios') && location.href`)).toBe(change + '/scenarios');
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect(await waitFor(send, `document.querySelector('.proposal-link') && location.href`)).toBe(change + scenario);
    await send('Page.navigate', { url: address + scenario });
    expect(await waitFor(send, `!!document.querySelector('.journey-bar') && !document.querySelector('.proposal-link')`)).toBe(true);
  }, { name: 'Rides', records });
}, 30_000);

test.skipIf(SKIPPED).concurrent('Change Scenarios counts proposed journeys and keeps removed scenarios out of the replay', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter(file => file.path !== 'seefore.yaml').map(file => [file.path, file.text]));
  records['changes/change-retire.yaml'] = JSON.stringify({
    name: 'Retire a scenario', prompt: 'Retire the start scenario.', remove: ['scenarios/scenario-start-the-ride'],
  });
  await inChrome(async (send, address) => {
    const list = address + '/changes/change-late-cancel-fee/scenarios';
    await send('Page.navigate', { url: list });
    expect(await visibleText(send, '.change-scenarios .scenario-count')).toBe('17 journeys');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
    expect(await waitFor(send, `document.documentElement.scrollWidth <= 320 &&
      document.querySelector('.scenario-count').getBoundingClientRect().top >= document.querySelector('.scenario-name').getBoundingClientRect().bottom`)).toBe(true);
    await click(send, '.scenario-link');
    expect(await waitFor(send, `document.querySelector('.result') && location.pathname`)).toBe('/changes/change-late-cancel-fee/scenarios/scenario-cancel-a-ride');
    await send('Runtime.evaluate', { expression: 'history.back()' });
    expect(await waitFor(send, `document.querySelector('.scenario-link') && location.href`)).toBe(list);
    await send('Page.navigate', { url: address + '/changes/change-retire/scenarios' });
    expect(await visibleText(send, '.scenario-removed .scenario-name')).toBe('Start the ride');
    expect(await waitFor(send, `!document.querySelector('.change-scenarios a, .change-scenarios .scenario-count')`)).toBe(true);
  }, { name: 'Rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('without stages both views show the same steps, choices and diagram under a change, including custom retries', async () => {
  await inChrome(async (send, address) => {
    const route = `${address}/changes/change-refund/scenarios/scenario-pay`;
    const custom = `${route}?case=1&took=ok.ok.timeout.timeout.ok.ok.ok&at=5`;
    await send('Page.navigate', { url: custom });
    const full = await page(send, (r) => r.title === 'Lock the voucher' && !!r.lit);
    expect(full.search).toMatch(/&at=5$/);
    await clickOn(send, '.scenario-views a', 'Overview');
    const query = full.search + '&view=overview';
    const overview = await page(send, (r) => r.search === query && !!r.lit);
    expect(overview).toEqual({ ...full, search: query });
    await send('Page.navigate', { url: 'about:blank' });
    await waitFor(send, 'location.href === "about:blank"');
    await send('Page.navigate', { url: custom + '&view=overview' });
    expect(await page(send, (r) => r.title === 'Lock the voucher' && !!r.lit)).toEqual(overview);
    expect(await visibleText(send, '.proposal-name')).toBe('Refunds');
    await clickOn(send, '.scenario-views a', 'Full');
    expect(await page(send, (r) => r.search === full.search && !!r.lit)).toEqual(full);

    const prefix = `${route}?case=1&took=ok.ok.ok.ok`;
    const stale = prefix + '.obsolete&view=overview';
    await send('Page.navigate', { url: prefix + '.obsolete' });
    expect(await visibleText(send, '.bar-text')).toContain('Choice 5 (obsolete)');
    expect(await waitFor(send, 'location.href')).toBe(prefix + '.obsolete');
    await clickOn(send, '.scenario-views a', 'Overview');
    expect(await visibleText(send, '.bar-text')).toContain('Choice 5 (obsolete)');
    expect(await waitFor(send, 'location.href')).toBe(stale);
    await clickOn(send, '.journey-bar a', 'Open the valid part in Full');
    expect((await page(send, (r) => r.title === 'Burn the voucher')).search).toBe('?case=1&took=ok.ok.ok.ok');
    await send('Page.navigate', { url: route + '?case=9&view=overview' });
    expect(await visibleText(send, '.bar-text')).toContain('Case 9 is unavailable');
    await send('Page.navigate', { url: route + '?case=1&at=8&view=overview' });
    expect(await waitFor(send, `document.querySelector('.bar-text')?.innerText.includes('Position 8 is outside')`)).toBe(true);
  }, refundModel());
}, 60_000);

test.skipIf(SKIPPED).concurrent('revisiting Find a driver shows just the driver choices and closes a hidden connection while keeping Facts', async () => {
  const records = Object.fromEntries((await readTexts(EXAMPLE)).filter((file) => file.path !== 'seefore.yaml').map((file) => [file.path, file.text]));
  await inChrome(async (send, address) => {
    const matched = '?case=1&took=' + Array(16).fill('ok').join('.') + '&at=8';
    await send('Page.navigate', { url: address + '/scenarios/scenario-ask-for-a-ride' + matched });
    await click(send, '.react-flow__edge[data-id="component-finder->store-cache"] .react-flow__edge-path');
    expect(await panel(send, (p) => p !== 'closed' && p.head.endsWith('Reads and writes'))).toMatchObject({ head: 'Finds and marks drivers in, Connection · Reads and writes' });
    await clickOn(send, '.scenario-views a', 'Overview');
    const driver = await page(send, (r) => r.title === 'Find a driver' && r.search === matched + '&view=overview');
    expect(await panel(send, (p) => p === 'closed')).toBe('closed');
    expect(driver.results).toHaveLength(4);
    expect(driver.results.filter((r) => r.includes('No free driver is near'))).toHaveLength(1);
    expect(driver.results[3]).toContain('The driver does not answer in time');
    await clickOn(send, '.result', 'The driver turns the ride down');
    const cancel = await page(send, (r) => r.title === 'Cancel an unmatched ride');
    expect(cancel.search).toBe('?case=1&took=ok.ok.ok.ok.ok.ok.ok.ok.ok.turned-down.exhausted&view=overview');
    expect(cancel.results).toHaveLength(3);
    await press(send, 'ArrowLeft');
    expect((await page(send, (r) => r.title === 'Find a driver')).search).toBe(driver.search);
    await clickOn(send, 'button.journey-control', 'Facts');
    expect(await visibleText(send, '.panel-name')).toBe('Fact');
    await clickOn(send, '.scenario-views a', 'Full');
    expect((await page(send, (r) => r.search === matched && r.rows.length === 27)).search).toBe(matched);
    expect(await visibleText(send, '.panel-name')).toBe('Fact');
  }, { name: 'Rides', records });
}, 60_000);

test.skipIf(SKIPPED).concurrent('replay shows the reply on the request arrow and distinguishes a broken transfer from receipt', () =>
  inChrome(async (send, address) => {
    const url = `${address}/scenarios/scenario-fetch?case=1&took=ok.ok`;
    await send('Page.navigate', { url });
    const read = await page(send, (each) => each.title === 'Return the file' && each.lit !== null);
    expect(read).toMatchObject({ says: ['Library API replies to Reader.'], lit: 'app-client->app-api' });
    await clickOn(send, '.result', 'Transfer interrupted');
    await page(send, (each) => each.title.startsWith('Ends'));
    await clickOn(send, 'button.journey-control', 'Facts');
    const file = '.facts-entry[data-data="data-file"]';
    const history = '[aria-label="History on this path"]';
    await scrollAndClick(send, file);
    expect(await visibleText(send, history)).toContain('no confirmed receipt');
    await send('Page.navigate', { url: `${url}.ok` });
    await page(send, (each) => each.title === 'Confirm receipt');
    await clickOn(send, 'button.journey-control', 'Facts');
    await scrollAndClick(send, file);
    expect(await visibleText(send, history)).toContain('Returned to Reader');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `${address}/flows/flow-request` });
    expect(await visibleText(send, '.outcomes')).toContain('Later');
    expect(await visibleText(send, '.facts')).toContain('No Data');
    expect(await waitFor(send, 'document.documentElement.scrollWidth === document.documentElement.clientWidth')).toBe(true);
  }, { name: 'Files', records: recipe('follow-a-download.md').records }), 60_000);
