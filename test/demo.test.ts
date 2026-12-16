import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { skipsChrome, withChrome } from '../scripts/chrome.ts';
import type { Page } from '../scripts/chrome.ts';
import { serve } from '../scripts/serve.ts';
import { previewOf } from '../src/server/report.ts';
import { applyChange } from '../src/model/apply.ts';
import { courseIn } from '../src/model/follow.ts';
import { endingWords } from '../src/model/reading.ts';
import { SAMPLE, SAMPLE_FILES } from '../src/ui/demo/sample.ts';

// The demo: its sample model, read as the command reads a model; the demo as built into
// dist/demo, served as plain files and opened in the Chrome that is installed (`npm run check`
// builds it first); and the page's own build, which must hold none of it.
const DEMO = fileURLToPath(new URL('../dist/demo', import.meta.url));
const PAGE = fileURLToPath(new URL('../dist/ui', import.meta.url));
// Where there is no Chrome, the tests that open it are skipped; where a machine holds the check (`CI`), they run and fail.
const SKIPPED = skipsChrome();
/** A class of the demo's own style file, which only the demo has. */
const MARK = 'demo-nav-group';

/** Every file under a folder. */
const filesIn = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true }).flatMap((entry) => (entry.isFile() ? [join(entry.parentPath, entry.name)] : []));

/** The files of the example model, by their path in it, as they are on disk. */
const EXAMPLE = fileURLToPath(new URL('../examples/city-rides', import.meta.url));
const onDisk = new Map(filesIn(EXAMPLE).filter(file => file.endsWith('.yaml')).map((file) => [relative(EXAMPLE, file).split(sep).join('/'), readFileSync(file, 'utf8')]));

test('the sample model of the demo is the example as it is on disk, with four files added and two replaced', () => {
  expect(SAMPLE_FILES.filter((file) => onDisk.get(file.path) !== file.text).map((file) => `${onDisk.has(file.path) ? 'replaced' : 'added'} ${file.path}`)).toEqual([
    'added changes/change-cache-sessions.yaml',
    'added flows/flow-refund-no-show.yaml',
    'added reviews/review-cache-sessions.yaml',
    'replaced reviews/review-late-cancel-fee.yaml',
    'replaced scenarios/scenario-cancel-a-ride.yaml',
    'added stores/store-sessions.yaml',
  ]);
  // No file of the example is left out.
  expect([...onDisk.keys()].filter((path) => !SAMPLE_FILES.some((file) => file.path === path))).toEqual([]);
});

test('the demo has a broken rule and unused parts, and the late fee mends the rule while changing two endings', () => {
  expect(SAMPLE.name).toBe('City rides');
  expect(SAMPLE.records).toHaveLength(102);
  expect(SAMPLE.problems.map((problem) => `${problem.severity} ${problem.rule} ${problem.file}`)).toEqual([
    ...Array(2).fill('warning change-behind changes/change-late-cancel-fee.yaml'),
    'warning change-journey changes/change-late-cancel-fee.yaml',
    'warning change-behind changes/change-late-cancel-fee.yaml',
    'warning change-ending changes/change-late-cancel-fee.yaml',
    'warning change-ending changes/change-late-cancel-fee.yaml',
    'warning flow-unused flows/flow-refund-no-show.yaml',
    ...Array(2).fill('info run-unanswered scenarios/scenario-ask-for-a-ride.yaml'),
    'info scenario-assumes scenarios/scenario-cancel-a-ride.yaml',
    'error rules/rule-no-hold-left scenarios/scenario-cancel-a-ride.yaml',
    'info run-unanswered scenarios/scenario-cancel-a-ride.yaml',
    'info scenario-assumes scenarios/scenario-finish-and-pay.yaml',
    'info scenario-assumes scenarios/scenario-start-the-ride.yaml',
    'info part-alone stores/store-sessions.yaml',
  ]);
  expect(Object.fromEntries(Object.entries(SAMPLE.rulings ?? {}).map(([id, ruling]) => [id, ruling.state]))).toEqual({
    'rule-card-not-to-drivers': 'holds',
    'rule-charge-only-held': 'holds',
    'rule-no-hold-left': 'broken',
    'rule-payment-through-billing': 'holds',
  });
  expect(SAMPLE.walks?.['scenario-cancel-a-ride']?.endings).toEqual({ cancelled: 2, 'too-late': 1, untold: 2, 'hold-left': 1 });
  const cancel = courseIn(SAMPLE, 'scenario-cancel-a-ride');
  expect(endingWords(cancel, 'cancelled')).toContain('The Push service accepted the message for the driver.');
  expect(endingWords(cancel, 'untold')).toContain('The Push service did not confirm the message for the driver.');
  expect(endingWords(cancel, 'hold-left')).toBe('The ride is cancelled. Billing still shows the fare as held.');
  // The demo's broken base differs from the example. The proposal removes its extra ending and permits a later release.
  expect(SAMPLE.laid?.map((laid) => laid.change)).toEqual(['change-cache-sessions', 'change-late-cancel-fee']);
  const warnings = SAMPLE.problems.filter((problem) => problem.file.startsWith('changes/'));
  expect(warnings.filter((p) => p.rule === 'change-behind').map((p) => p.message)).toEqual(
    ['description', 'steps', 'ends'].map((key) => expect.stringContaining(`\`${key}\` on \`scenarios/scenario-cancel-a-ride\``)),
  );
  expect(warnings.map((problem) => problem.message)).toEqual(expect.arrayContaining([expect.stringMatching(/#cancelled.*release-due/), expect.stringContaining('#hold-left')]));
  // The model as the fuller one would make it has no error: the rule that today's model breaks holds there, and the scenario it rewrites ends no more with the card held.
  expect(applyChange(SAMPLE_FILES, 'change-late-cancel-fee')).toHaveProperty('refusals');
  const fee = previewOf(SAMPLE, SAMPLE.records.find(record => record.id === 'change-late-cancel-fee')!);
  expect(fee.problems.filter(p => p.file.startsWith('changes/'))).toEqual(warnings);
  expect(fee.problems.filter((problem) => problem.severity === 'error')).toEqual([]);
  expect(fee.rulings?.['rule-no-hold-left']?.state).toBe('holds');
  expect(fee.walks?.['scenario-cancel-a-ride']?.endings).toEqual({ cancelled: 6, 'cancelled-with-fee': 1, 'fee-later': 1, 'too-late': 1, untold: 8 });
});

test('the build of the page holds nothing of the demo, and the build of the demo is apart from it', () => {
  expect(existsSync(join(PAGE, 'index.html')), 'the page is built: run "npm run build" first').toBe(true);
  expect(existsSync(join(DEMO, 'index.html')), 'the demo is built: run "npm run build:demo" first').toBe(true);
  expect(filesIn(DEMO).some((file) => readFileSync(file, 'latin1').includes(MARK))).toBe(true);
  expect(filesIn(PAGE).filter((file) => readFileSync(file, 'latin1').includes(MARK))).toEqual([]);
});

/** Whether the page area shows a page: some text that is not the line of reading, no missing page or record but in an example, and a diagram that is drawn. */
const SHOWS = `(() => {
  const main = document.querySelector('#main-content');
  const text = main?.innerText.trim() ?? '';
  const missing = [...(main?.querySelectorAll('.empty-state h2') ?? [])].some((title) => title.closest('.demo-example') === null && title.textContent.startsWith('No such'));
  const drawn = main?.querySelector('.canvas-frame') === null || main?.querySelector('.react-flow__node, .canvas-empty') !== null;
  return text !== '' && text !== 'Reading…' && !missing && drawn;
})()`;

test.skipIf(SKIPPED)(
  !SKIPPED
    ? "each entry of the demo's sidebar, opened afresh from plain files in Chrome, shows its page, and nothing is written to the console as an error or thrown"
    : 'skipped: there is no Chrome',
  async () => {
    expect(existsSync(join(DEMO, 'index.html')), 'the demo is built: run "npm run build:demo" first').toBe(true);
    const server = await serve(DEMO);
    try {
      const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      await withChrome(async (page) => {
        await page.open(address);
        await page.until(`document.querySelector('.sidebar-navigation a') !== null`);
        const entries = await page.value<string[]>(`[...document.querySelectorAll('.sidebar-navigation a')].map((link) => link.getAttribute('href'))`);
        expect(entries.length).toBeGreaterThanOrEqual(10);
        expect(await page.value<string>('location.hash'), 'an address with no page opens the first entry').toBe(entries[0]);
        for (const entry of entries) {
          // A page away first, so that each entry is a load of its own, as a reload is.
          await page.open('about:blank');
          await page.open(`${address}${entry}`);
          await page.until(SHOWS).catch(() => undefined);
          expect(await page.value<boolean>(SHOWS), `${entry} shows its page`).toBe(true);
          expect(page.errors(), `${entry} writes no error`).toEqual([]);
          if (entry === '#/parts/states') {
            // Several findings share a file and rule. The sample list keeps every message in order.
            const lists = await page.value<string[][]>(`[...document.querySelectorAll('main .problems')].map(list =>
              [...list.querySelectorAll('.problem-message')].map(row => row.textContent))`);
            expect(lists).toContainEqual(SAMPLE.problems.map(problem => problem.message.replaceAll('`', '')));
          }
        }
        for (const width of [390, 320]) {
          await page.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
          for (const entry of ['/parts/kinds', '/diagram/parts', '/parts/side-panel']) {
            await page.open('about:blank');
            await page.open(address + '#' + entry);
            await page.until(SHOWS);
            expect(await page.value('document.documentElement.scrollWidth'), entry).toBe(width);
          }
          expect(await page.value('document.querySelector(".graph-inspector .panel-open").innerText')).toBe('Open full model');
          expect(await page.value('document.querySelector(".panel-foot .panel-open").innerText')).toBe('Open its page');
        }
      });
    } finally {
      await new Promise((done) => server.close(done));
    }
  },
  120_000,
);

/** What has the focus: its role or its tag, and its words; `[checked]` after the chosen entry of a menu. */
const FOCUSED = `(() => {
  const found = document.activeElement;
  if (found === null || found === document.body) return 'nothing';
  const words = (found.getAttribute('aria-label') ?? found.querySelector('.menu-name')?.textContent ?? found.textContent).trim();
  return (found.getAttribute('role') ?? found.tagName.toLowerCase()) + ' ' + words + (found.getAttribute('aria-checked') === 'true' ? ' [checked]' : '');
})()`;

/** The keys a test presses, as Chrome names them. */
const KEYS: Record<string, { code: string; key: number; text?: string }> = {
  Enter: { code: 'Enter', key: 13, text: '\r' },
  ' ': { code: 'Space', key: 32, text: ' ' },
  ArrowDown: { code: 'ArrowDown', key: 40 },
  ArrowUp: { code: 'ArrowUp', key: 38 },
  ArrowLeft: { code: 'ArrowLeft', key: 37 },
  ArrowRight: { code: 'ArrowRight', key: 39 },
  Home: { code: 'Home', key: 36 },
  End: { code: 'End', key: 35 },
  Escape: { code: 'Escape', key: 27 },
  Tab: { code: 'Tab', key: 9 },
};

/** A key pressed and let go in a page, as a hand does, and what has the focus after it. */
const pressIn =
  (page: Page) =>
  async (name: string): Promise<string> => {
    const { code, key, text } = KEYS[name] as { code: string; key: number; text?: string };
    await page.send('Input.dispatchKeyEvent', { type: text === undefined ? 'rawKeyDown' : 'keyDown', key: name, code, windowsVirtualKeyCode: key, ...(text === undefined ? {} : { text }) });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: key });
    await new Promise((done) => setTimeout(done, 100));
    return page.value<string>(FOCUSED);
  };

/** Whether the list of a menu is open, by its name, and whether its button says so. */
const openList = (label: string) =>
  `(() => { const list = document.querySelector('[role="menu"][aria-label="${label}"]'); const button = list === null ? null : document.querySelector('[aria-controls="' + list.id + '"]'); return list !== null && button?.getAttribute('aria-expanded') === 'true' && button.getAttribute('aria-haspopup') === 'menu'; })()`;

test.skipIf(SKIPPED)(
  !SKIPPED
    ? 'a menu of the demo, by the keys alone: Enter, Space or the down arrow opens it on the chosen entry, the arrows, Home and End move, Enter picks, Escape and Tab close it, and the focus goes back to its button'
    : 'skipped: there is no Chrome',
  async () => {
    expect(existsSync(join(DEMO, 'index.html')), 'the demo is built: run "npm run build:demo" first').toBe(true);
    const server = await serve(DEMO);
    try {
      const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      await withChrome(async (page) => {
        const press = pressIn(page);
        await page.open(`${address}#/parts/buttons`);
        await page.until(`!!document.querySelector('button[aria-haspopup="menu"]')`);

        // A menu of links: this page is chosen.
        await page.value(`[...document.querySelectorAll('button[aria-haspopup="menu"]')].find((button) => button.textContent === 'Parts').focus()`);
        expect(await press('Enter')).toBe('menuitemradio Buttons and groups [checked]');
        expect(await page.value<boolean>(openList('Pages'))).toBe(true);
        expect(await press('ArrowDown')).toBe('menuitemradio The bar');
        expect(await press('End')).toBe('menuitemradio The frame');
        expect(await press('ArrowDown')).toBe('menuitemradio Buttons and groups [checked]');
        expect(await press('ArrowUp')).toBe('menuitemradio The frame');
        expect(await press('Home')).toBe('menuitemradio Buttons and groups [checked]');
        expect(await press('Escape')).toBe('button Parts');
        expect(await page.value<boolean>(`document.querySelector('[role="menu"]') === null`)).toBe(true);
        expect(await page.value<string>('location.hash')).toBe('#/parts/buttons');
        expect(await press(' ')).toBe('menuitemradio Buttons and groups [checked]');
        // Tab closes the menu and moves to the next control.
        expect(await press('Tab')).toBe('button Facts');
        expect(await page.value<boolean>(`document.querySelector('[role="menu"]') === null`)).toBe(true);

        // A link of the menu of links is followed by the keys too, which leaves this page.
        await page.value(`[...document.querySelectorAll('button[aria-haspopup="menu"]')].find((button) => button.textContent === 'Parts').focus()`);
        expect(await press('ArrowDown')).toBe('menuitemradio Buttons and groups [checked]');
        expect(await press('ArrowDown')).toBe('menuitemradio The bar');
        await press('Enter');
        expect(await page.value<string>('location.hash')).toBe('#/parts/bar');
        expect(page.errors()).toEqual([]);
      });
    } finally {
      await new Promise((done) => server.close(done));
    }
  },
  60_000,
);

/**
 * Presses the left arrow, and again in the instant the page has drawn what the first press did,
 * before anything else can run; then says where the journey stands.
 */
const TWO_PRESSES = `new Promise((done) => {
  const title = document.querySelector('.journey-bar-title');
  const press = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
  const drawn = new MutationObserver(() => {
    drawn.disconnect();
    press();
    setTimeout(() => done(title.textContent), 500);
  });
  drawn.observe(document.querySelector('section[aria-label="Where the journey stands"]'), { subtree: true, childList: true, characterData: true });
  press();
})`;

test.skipIf(SKIPPED)(
  !SKIPPED ? 'on the page of a scenario, a key pressed in the instant a step is drawn counts: two presses of Undo go two steps back' : 'skipped: there is no Chrome',
  async () => {
    expect(existsSync(join(DEMO, 'index.html')), 'the demo is built: run "npm run build:demo" first').toBe(true);
    const server = await serve(DEMO);
    try {
      const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      await withChrome(async (page) => {
        const TITLE = `document.querySelector('.journey-bar-title')?.textContent ?? ''`;
        await page.open(`${address}#/scenarios/scenario-cancel-a-ride`);
        await page.until(`document.querySelector('.result:not(:disabled)') !== null`);
        // Three results taken, one after the other: the title of each step on the way.
        const titles = [await page.value<string>(TITLE)];
        for (let step = 0; step < 3; step++) {
          await page.value(`document.querySelector('.result:not(:disabled)').click()`);
          await page.until(`(${TITLE}) !== ${JSON.stringify(titles.at(-1))}`);
          titles.push(await page.value<string>(TITLE));
        }
        expect(new Set(titles).size).toBe(4);
        const { result } = (await page.send('Runtime.evaluate', { expression: TWO_PRESSES, awaitPromise: true, returnByValue: true })) as { result: { value: string } };
        expect(result.value).toBe(titles[1]);
        expect(page.errors()).toEqual([]);
      });
    } finally {
      await new Promise((done) => server.close(done));
    }
  },
  60_000,
);

/** The pages of the product the demo shows, under Pages in its sidebar. */
const PRODUCT = ['#/', '#/models', '#/models/app-matching', '#/scenarios/scenario-cancel-a-ride', '#/rules', '#/problems', '#/changes/change-cache-sessions', '#/changes/change-late-cancel-fee', '#/changes/change-late-cancel-fee/scenarios/scenario-cancel-a-ride'];

/** How the frame stands: how far the page runs out of the window, whether the sidebar is drawn, whether the page behind it can be used, and what the button says. */
const FRAME = `(() => {
  const sidebar = document.querySelector('.desktop-sidebar');
  const button = document.querySelector('.drawer-button');
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    sidebar: sidebar !== null && getComputedStyle(sidebar).display !== 'none',
    inert: document.querySelector('.app-inset').inert,
    button: button === null ? 'none' : button.getAttribute('aria-label') + (button.getAttribute('aria-expanded') === 'true' ? ', open' : ''),
  };
})()`;

/** Whether what has the focus is in the sidebar. */
const IN_SIDEBAR = `document.querySelector('.desktop-sidebar').contains(document.activeElement)`;
/** The title of the bar of a scenario. */
const BAR = `document.querySelector('.journey-bar-title')?.textContent ?? ''`;

test.skipIf(SKIPPED)(
  !SKIPPED
    ? 'in a window 720 wide the sidebar is folded away: no page of the product is wider than the window; its button opens it over the page with the focus in it, Escape or a click beside it closes it with the focus back on the button, and an entry or a step picked closes it; the bar of a scenario says at which step the reader stands, and made wide again the sidebar is in its place'
    : 'skipped: there is no Chrome',
  async () => {
    expect(existsSync(join(DEMO, 'index.html')), 'the demo is built: run "npm run build:demo" first').toBe(true);
    const server = await serve(DEMO);
    try {
      const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      await withChrome(
        async (page) => {
          const press = pressIn(page);
          for (const entry of PRODUCT) {
            await page.open('about:blank');
            await page.open(`${address}${entry}`);
            await page.until(SHOWS).catch(() => undefined);
            expect(await page.value<boolean>(SHOWS), `${entry} shows its page`).toBe(true);
            expect(await page.value(FRAME), `${entry} is folded, and no wider than the window`).toEqual({ over: 0, sidebar: false, inert: false, button: entry.includes('/scenarios/') ? 'Open the steps' : 'Open the sidebar' });
            if (entry === '#/problems') {
              // Two findings share one place and rule. Keep both messages, in order.
              const endings = SAMPLE.problems.filter((p) => p.rule === 'change-ending');
              expect(await page.value(`[...document.querySelectorAll('main .finding')]
                .filter(row => ['The proposal removes an ending', 'Scenario ending changed'].includes(row.querySelector('h3').textContent))
                .map(row => (row.querySelector('.finding-original p') ?? row.querySelector('.finding-message')).textContent)`))
                .toEqual(endings.map((p) => p.message.replaceAll('`', '')));
              expect(await page.value(`document.querySelector('.drawer-button .nav-dot')`)).toBeNull();
              expect(page.errors()).toEqual([]);
            }
          }

          // By the keys: the focus goes onto the entry of the page, and Escape gives it back to the button.
          await page.open(`${address}#/models`);
          await page.until(SHOWS);
          await page.value(`document.querySelector('.drawer-button').focus()`);
          expect(await press('Enter')).toBe('a Software');
          expect(await page.value(FRAME)).toEqual({ over: 0, sidebar: true, inert: true, button: 'Open the sidebar, open' });
          expect(await page.value<boolean>(IN_SIDEBAR)).toBe(true);
          expect(await press('Escape')).toBe('button Open the sidebar');
          expect(await page.value(FRAME)).toEqual({ over: 0, sidebar: false, inert: false, button: 'Open the sidebar' });

          // The sidebar of a change opens the same way, the focus on the entry of its page.
          await page.open(`${address}#/changes/change-late-cancel-fee/review`);
          await page.until(SHOWS);
          await page.value(`document.querySelector('.drawer-button').focus()`);
          expect(await press('Enter')).toBe('a Review');
          expect(await page.value<string[]>(`[...document.querySelectorAll('.desktop-sidebar a')].map((link) => link.textContent)`)).toEqual(['seefore.', 'Need', 'Records', 'Scenarios', 'Review', 'Back to Changes']);
          expect(await press('Escape')).toBe('button Open the sidebar');
          await page.open(`${address}#/models`);
          await page.until(SHOWS);

          // A click beside it closes it; an entry picked goes to its page and closes it.
          await page.value(`document.querySelector('.drawer-button').click()`);
          await page.until(IN_SIDEBAR);
          await page.value(`document.querySelector('.sidebar-scrim').click()`);
          await page.until(`document.querySelector('.sidebar-scrim') === null`);
          expect(await page.value<string>(FOCUSED)).toBe('button Open the sidebar');
          await page.value(`document.querySelector('.drawer-button').click()`);
          await page.until(IN_SIDEBAR);
          await page.value(`document.querySelector('.desktop-sidebar a[href="#/rules"]').click()`);
          await page.until(`location.hash === '#/rules' && document.querySelector('.sidebar-scrim') === null`);
          expect(await page.value(FRAME)).toEqual({ over: 0, sidebar: false, inert: false, button: 'Open the sidebar' });
          expect(await page.value<string>(FOCUSED)).toBe('button Open the sidebar');

          // On the page of a scenario the bar says where the reader stands, and the results and the arrows still move along the journey.
          // This scenario has one starting case, which the right arrow takes again at step 0; where there are several, the reader picks one.
          await page.open(`${address}#/scenarios/scenario-ask-for-a-ride`);
          await page.until(`document.querySelector('.result:not(:disabled)') !== null`);
          expect(await page.value<string>(BAR)).toMatch(/^Step 0 of 25/);
          await page.value(`document.querySelector('.result:not(:disabled)').click()`);
          await page.until(`(${BAR}).startsWith('Step 1 of 25')`);
          await press('ArrowLeft');
          await page.until(`(${BAR}).startsWith('Step 0 of 25')`);
          await press('ArrowRight');
          await page.until(`(${BAR}).startsWith('Step 1 of 25')`);
          // The steps open from the same button, the focus on the step the reader stands at; a step picked goes there and closes them.
          await page.value(`document.querySelector('.drawer-button').click()`);
          await page.until(IN_SIDEBAR);
          expect(await page.value<string | null>(`document.activeElement.getAttribute('aria-current')`)).toBe('step');
          await page.value(`document.querySelector('.journey-steps .journey-step').click()`);
          await page.until(`(${BAR}).startsWith('Step 0 of 25') && document.querySelector('.sidebar-scrim') === null`);
          expect(await page.value<string>(FOCUSED)).toBe('button Open the steps');
          // Overview uses the same controls. A match skips the cancellation stage.
          await page.value(`document.querySelector('[aria-label="Scenario view"] a:last-child').click()`);
          await page.until(`(${BAR}).startsWith('Step 0 of 5')`);
          await press('ArrowRight');
          await page.until(`(${BAR}).includes('Price the ride')`);
          for (const result of ['The route and the price are found', 'The fare is held', 'The driver takes the ride']) {
            const button = `[...document.querySelectorAll('.result')].find(b => b.textContent.includes(${JSON.stringify(result)}))`;
            await page.until(`!!${button}`);
            await page.value(`${button}.click()`);
          }
          await page.until(`(${BAR}).startsWith('Step 4 of 4') && (${BAR}).includes('Send the update')`);
          // At an ending its word says where the reader stands: here the card is refused.
          await page.open(`${address}#/scenarios/scenario-ask-for-a-ride?case=1&took=ok.ok.ok.refused`);
          await page.until(`(${BAR}).startsWith('Ends')`);

          // Made wide again while it is open, the sidebar is in its place, and the bar no longer says the step.
          await page.value(`document.querySelector('.drawer-button').click()`);
          await page.until(IN_SIDEBAR);
          await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
          await page.until(`document.querySelector('.drawer-button') === null`);
          expect(await page.value(FRAME)).toEqual({ over: 0, sidebar: true, inert: false, button: 'none' });
          expect(await page.value<boolean>(`document.querySelector('.sidebar-scrim') === null`)).toBe(true);
          await page.value(`document.querySelector('.journey-steps .journey-step').click()`);
          await page.until(`(${BAR}) !== '' && !(${BAR}).startsWith('Ends')`);
          expect(await page.value<string>(BAR)).not.toMatch(/^Step/);
          expect(page.errors()).toEqual([]);
        },
        { width: 720, height: 900 },
      );
    } finally {
      await new Promise((done) => server.close(done));
    }
  },
  120_000,
);
