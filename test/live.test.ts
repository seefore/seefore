// The live demo: seefore as it is installed, on the example model as it is on disk, built into
// dist/live as plain files, for a website (`npm run check` builds it first). Its model, read as
// the command reads the example; its build, which holds nothing of the demo of the parts and
// carries the notices of what it ships; and the build opened in the Chrome that is installed,
// under a folder of a plain file server, as a website holds it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { skipsChrome, withChrome } from '../scripts/chrome.ts';
import { DEFAULT_EXAMPLE } from '../scripts/example.ts';
import { serve } from '../scripts/serve.ts';
import { readFolder } from '../src/server/files.ts';
import { startServer } from '../src/server/server.ts';
import { liveModel } from '../src/ui/live/model.ts';

const root = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const LIVE = root('dist/live');
const PAGE = root('dist/ui');
// Where there is no Chrome, the tests that open it are skipped; where a machine holds the check (`CI`), they run and fail.
const SKIPPED = skipsChrome();
const skipped = (title: string): string => (!SKIPPED ? title : `${title} (skipped: there is no Chrome)`);

/** Whether the page area shows a page: some text that is not the line of reading, no missing page or record, and a diagram that is drawn. */
const SHOWS = `(() => {
  const main = document.querySelector('#main-content');
  const text = main?.innerText.trim() ?? '';
  const missing = [...(main?.querySelectorAll('.empty-state h2') ?? [])].some((title) => title.textContent.startsWith('No such'));
  const drawn = main?.querySelector('.canvas-frame') === null || main?.querySelector('.react-flow__node, .canvas-empty') !== null;
  return text !== '' && text !== 'Reading…' && !missing && drawn;
})()`;
/** The entries of the navigation, by their names, and the way out at its foot, if there is one. */
const SIDEBAR = `({
  entries: [...document.querySelectorAll('.sidebar-navigation a')].map((link) => ({ title: link.textContent, to: link.getAttribute('href') })),
  out: [...document.querySelectorAll('aside .side-back a')].map((link) => ({ title: link.textContent, leads: new URL(link.href).pathname }))[0] ?? null,
  project: document.querySelector('.brand-project')?.textContent ?? '',
})`;
type Sidebar = { entries: { title: string; to: string }[]; out: { title: string; leads: string } | null; project: string };

test('the live demo and the default development server read the same Studio Pro model', async () => {
  const shown = liveModel();
  expect(shown.name).toBe('Studio Pro');
  expect(shown).toEqual(await readFolder(DEFAULT_EXAMPLE));
  expect(shown.problems.filter((problem) => problem.severity !== 'info')).toEqual([]);
});

test('the build of the live demo holds nothing of the demo of the parts, and carries the licence and the notices of what it ships', () => {
  expect(existsSync(join(LIVE, 'index.html')), 'the live demo is built: run "npm run build:live" first').toBe(true);
  const files = readdirSync(LIVE, { recursive: true, withFileTypes: true }).flatMap((entry) => (entry.isFile() ? [join(entry.parentPath, entry.name)] : []));
  expect(files.filter((file) => /demo-nav-group|scenario-cancel-a-ride/.test(readFileSync(file, 'latin1')))).toEqual([]);
  for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) expect(readFileSync(join(LIVE, file), 'utf8'), file).toBe(readFileSync(root(file), 'utf8'));
  // Its addresses are relative, so that it opens from any folder of a website.
  expect(readFileSync(join(LIVE, 'index.html'), 'utf8')).not.toMatch(/(?:src|href)="\//);
});

test.skipIf(SKIPPED)(
  skipped('the live demo, under a folder of a website: it is seefore on the example, each page of it opens as a load of its own, and a way leads out to the website'),
  async () => {
    expect(existsSync(join(LIVE, 'index.html')), 'the live demo is built: run "npm run build:live" first').toBe(true);
    const server = await serve(LIVE, '/demo/');
    try {
      const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/demo/`;
      await withChrome(async (page) => {
        await page.open(address);
        await page.until(SHOWS);
        const sidebar = await page.value<Sidebar>(SIDEBAR);
        expect(sidebar.project).toBe('Studio Pro');
        expect(sidebar.entries.map((entry) => entry.title)).toEqual(['Architecture', 'Context', 'Features', 'Models', 'Rules', 'Changes', 'Problems']);
        // The way out leads one folder up, to the website the demo stands on.
        expect(sidebar.out).toEqual({ title: 'seefore.dev', leads: '/' });
        // The example has no fault: no rule is broken.
        expect(await page.value<number>(`document.querySelectorAll('.nav-dot').length`)).toBe(0);
        for (const { title, to } of sidebar.entries) {
          // A page away first, so that each entry is a load of its own, as a reload or a shared link is.
          await page.open('about:blank');
          await page.open(`${address}${to}`);
          await page.until(SHOWS).catch(() => undefined);
          expect(await page.value<boolean>(SHOWS), `${title} shows its page`).toBe(true);
          if (title === 'Problems') {
            expect(to).toBe('#/problems');
            expect(await page.value('document.querySelector("main").innerText')).toContain('No errors or warnings.');
            expect(await page.value('document.querySelector(".finding-group").innerText')).toBe('Notes');
            expect(await page.value('[...document.querySelectorAll("section[aria-label=Notes] article")].filter(el => el.checkVisibility()).length')).toBe(10);
          }
          expect(page.errors(), `${title} writes no error`).toEqual([]);
        }
        // A scenario, by its address alone: its steps stand in the sidebar, where the way out is not.
        await page.open('about:blank');
        await page.open(`${address}#/scenarios/scenario-pay-twice`);
        await page.until(`document.querySelector('.journey-bar') !== null && ${SHOWS}`);
        expect((await page.value<Sidebar>(SIDEBAR)).entries).toEqual([]);
        // The hash router restores the exact staged position from the browser address.
        const scenario = `${address}#/scenarios/scenario-upgrade?case=1&at=0`;
        await page.open(scenario);
        await page.until(`document.querySelector('.sidebar-title')?.textContent === 'Pay for Pro'`);
        await page.value(`document.querySelector('[aria-label="Scenario view"] a:last-child').click()`);
        const overview = scenario + '&view=overview';
        await page.until(`document.querySelectorAll('.journey-step').length === 5`);
        expect(await page.value('location.href')).toBe(overview);
        await page.open('about:blank');
        await page.open(overview);
        await page.until(`document.querySelectorAll('.journey-step').length === 5`);
        expect(await page.value('location.href')).toBe(overview);
        expect(page.errors()).toEqual([]);
      });
    } finally {
      await new Promise((done) => server.close(done));
    }
  },
  60_000,
);

test.skipIf(SKIPPED)(
  skipped('the page the command serves has no way out to a website'),
  async () => {
    expect(existsSync(join(PAGE, 'index.html')), 'the page is built: run "npm run build" first').toBe(true);
    const server = await startServer(DEFAULT_EXAMPLE, PAGE, 0);
    try {
      await withChrome(async (page) => {
        await page.open(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
        await page.until(SHOWS);
        const sidebar = await page.value<Sidebar>(SIDEBAR);
        expect(sidebar.project).toBe('Studio Pro');
        expect(sidebar.entries.length).toBe(7);
        expect(sidebar.out).toBeNull();
      });
    } finally {
      await new Promise((done) => server.close(done));
    }
  },
  60_000,
);
