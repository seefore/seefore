import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { skipsChrome, withChrome } from '../scripts/chrome.ts';
import type { Page } from '../scripts/chrome.ts';
import { EXAMPLE, withFault } from '../scripts/example.ts';
import type { Problem } from '../src/model/answer.ts';
import { catalogueOf } from '../src/model/catalogue.ts';
import { describeFinding } from '../src/ui/finding.ts';
import { ruleReplays } from '../src/ui/rule-replays.ts';
import type { SourceFile } from '../src/model/read.ts';
import { run } from '../src/server/command.ts';
import { readTexts } from '../src/server/files.ts';
import { startServer } from '../src/server/server.ts';
import { enteringModel, goldenModel, read, sources } from './golden.ts';

const PAGE = fileURLToPath(new URL('../dist/ui', import.meta.url));
const browser = test.skipIf(skipsChrome());

/** Exercise a browser reload after each edit to a disposable model. */
async function withProblems(files: SourceFile[], check: (page: Page, folder: string, reload: () => Promise<void>) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-problems-'));
  const server = await startServer(folder, PAGE, 0);
  try {
    for (const { path, text } of files) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), text);
    }
    await withChrome(async (page) => {
      const reload = async () => {
        await page.open(`http://127.0.0.1:${(server.address() as AddressInfo).port}/problems`);
        await page.until('document.querySelector(".problems-summary")');
        expect(page.errors()).toEqual([]);
      };
      await reload();
      await check(page, folder, reload);
      expect(page.errors()).toEqual([]);
    });
  } finally {
    server.closeAllConnections();
    server.close();
    await rm(folder, { recursive: true, force: true });
  }
}

const NARROW = { width: 320, height: 800, deviceScaleFactor: 1, mobile: false };
const DOTS = `['a[href="/rules"]', 'a[href="/problems"]', '.drawer-button'].map(selector =>
  document.querySelector(selector + ' .nav-dot')?.classList.contains('nav-dot-broken') ? 'red' :
  document.querySelector(selector + ' .nav-dot') ? 'amber' : null)`;

async function press(page: Page, key: 'Enter' | 'Escape') {
  const event = { key, code: key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27 };
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, ...(key === 'Enter' ? { text: '\r' } : {}) });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

browser('Problems matches check on a faulted model, including open changes and the notes behind the disclosure', async () => {
  const files = await readTexts(EXAMPLE);
  await withProblems(withFault(files), async (page, folder, reload) => {
    const out: string[] = [];
    expect(await run(['check', '--json'], folder, { out: (s) => out.push(s), err: (s) => { throw new Error(s); } })).toBe(1);
    const { problems, errors, warnings, review, infos } = JSON.parse(out[0]!) as { problems: Problem[]; errors: number; warnings: number; review: number; infos: number };
    expect(await page.value('document.querySelector(".problems-summary").textContent')).toBe(`${errors} error · ${warnings} warnings · ${review} journeys awaiting review · ${infos} notes`);
    expect(await page.value('document.querySelector("details").open')).toBe(false);
    await page.send('Emulation.setDeviceMetricsOverride', NARROW);
    await page.until('document.querySelector(".drawer-button")');
    await page.value('document.querySelector("summary").focus()');
    await press(page, 'Enter');
    await page.until('document.querySelector("details").open');
    expect(await page.value('document.documentElement.scrollWidth')).toBe(320);
    const rows = await page.value(`[...document.querySelectorAll('main .problem')].map(row => [
      row.querySelector('.severity').textContent, row.querySelector('.problem-message').textContent,
      row.querySelector('.problem-fix')?.textContent ?? '', row.querySelector('.problem-place').textContent
    ])`);
    const words = { error: 'Error', warning: 'Warning', info: 'Note' };
    expect(rows).toEqual((['error', 'warning', 'info'] as const).flatMap((severity) => problems.filter((p) => p.severity === severity).map((p) => [
      words[severity], p.message.replaceAll('`', ''), p.fix ? 'Mend · ' + p.fix.replaceAll('`', '') : '',
      [`${p.file}:${p.line}:${p.column}`, p.field, p.rule].filter(Boolean).join(' · '),
    ])));
    expect(await page.value(`[...document.querySelectorAll('.problem:first-child a')].slice(0, 2).map(a => a.pathname)`)).toEqual(['/scenarios/scenario-cancel-a-ride', '/rules/rule-no-hold-left']);
    const scenario = files.find((f) => f.path === 'scenarios/scenario-cancel-a-ride.yaml')!;
    await writeFile(join(folder, scenario.path), scenario.text);
    await reload();
    expect(await page.value('document.querySelector("main").innerText')).toContain('No errors or warnings.');
    expect(await page.value(DOTS)).toEqual([null, null, null]);
    await page.send('Emulation.setDeviceMetricsOverride', { ...NARROW, width: 1280 });
    await page.until('!document.querySelector(".drawer-button")');
    await page.value(`document.querySelector('a[href="/rules"]').click()`);
    await page.until('location.pathname === "/rules"');
    await page.value(`document.querySelector('a[href="/problems"]').click()`);
    await page.until('document.querySelector(".problems-summary")');
    expect(await page.value(`performance.getEntriesByName(location.origin + '/api/model').length`)).toBe(1);
  });
}, 60_000);

test('one rule failing at two endings gives each finding its own replay and never substitutes another ending', () => {
  const model = read({
    ...goldenModel(),
    'rule-expired': { kind: 'end', name: 'End with an expired card', must: { 'data-card': { status: 'expired' } } },
  });
  const catalogue = catalogueOf(model.records);
  const problems = model.problems.filter(p => p.rule === 'rules/rule-expired');
  const links = () => problems.map(p => describeFinding(model, catalogue, p, 'Broken rule').action?.to);
  expect(links()).toEqual(['/scenarios/scenario-pay?case=1&took=ok.ok.ok.ok.ok', '/scenarios/scenario-pay?case=1&took=ok.ok.duplicate']);
  const traces = () => [...ruleReplays(model, catalogue, catalogue.record('rule-expired')!, model.rulings!['rule-expired']!.breaks)];
  expect(traces().map(item => item.to)).toEqual(links());
  expect(traces().map(item => item.location)).toEqual(['paid', 'stopped']);
  const walk = model.walks!['scenario-pay']!;
  walk.journeys = walk.journeys.filter(j => j.ending !== 'paid');
  expect(links()).toEqual([undefined, '/scenarios/scenario-pay?case=1&took=ok.ok.duplicate']);
  expect(traces().map(item => item.location)).toEqual(['stopped']);
});

test('rule evidence uses the value at the check and opens the move that changed it', () => {
  const model = read({
    ...goldenModel(),
    'rule-before-burn': {
      name: 'Already burned', kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned',
      must: { 'data-voucher': { status: 'burned' } },
    },
  });
  const catalogue = catalogueOf(model.records);
  const rule = catalogue.record('rule-before-burn')!;
  const traces = () => [...ruleReplays(model, catalogue, rule, model.rulings![rule.id]!.breaks)];
  expect(traces()).toMatchObject([{
    step: 5, subject: 'flow-burn', to: '/scenarios/scenario-pay?case=1&took=ok.ok.ok.ok.ok&at=5',
    rows: [{ fact: 'data-voucher.status', actual: 'locked', value: 'burned' }],
  }]);
  // Keep the saved journey but change the check. A stale report cannot supply evidence.
  rule.fields.must = { 'data-voucher': { status: 'locked' } };
  expect(traces()).toEqual([]);
});

browser('Problems links misnamed records when their IDs still lead to the right page', async () => {
  const files = sources({
    'systems/shop.yaml': { name: 'Shop' },
    'systems/system-Shop.yaml': { name: 'Sales' },
    'systems/shop#branch.yaml': { name: 'Branch' },
    'systems/shop.backup.yaml': { name: 'Backup' },
  });
  await withProblems(files, async (page) => {
    // A fragment would lead to Shop, and a dotted name would request a static file on reload.
    const links = await page.value<string[]>(`[...document.querySelectorAll('main .problem-heading a')].map(a => a.href)`);
    expect(links.map((link) => new URL(link).pathname)).toEqual(['/models/shop', '/models/system-Shop']);
    await page.value(`document.querySelector('a[href="/models/shop"]').click()`);
    await page.until(`document.querySelector('main .problem-place')?.textContent === 'systems/shop.yaml:1 · system-id'`);
    await page.open(links[1]!);
    await page.until(`document.querySelector('main .problem-place')?.textContent === 'systems/system-Shop.yaml:1 · system-id'`);
  });
}, 60_000);

browser('Problems resolves each side of an ID collision by file and opens a review only on its own change', async () => {
  const review = { read: '00000000' };
  const files = sources({
    'system-shop': { name: 'Shop' },
    'app-api': { name: 'API', in: 'system-shop', kind: 'service' },
    'stores/app-api.yaml': { name: 'Store', in: 'system-shop', kind: 'database' },
    'change-name': { name: 'Rename', prompt: 'New name.', update: { 'systems/system-shop': { name: 'Market' } } },
    'review-name': review, 'review-missing': review, 'reviews/bad-review.yaml': review,
  });
  await withProblems(files, async (page, folder, reload) => {
    const links = `[...document.querySelectorAll('main .problem')].map(row => ({
      place: row.querySelector('.problem-place').textContent,
      record: row.querySelector('.problem-heading a')?.pathname, related: row.querySelector('.problem-place a')?.pathname
    }))`;
    for (const broken of [false, true]) {
      if (broken) {
        await writeFile(join(folder, 'stores/app-api.yaml'), 'name: Store\\nname: Twice\\n');
        await reload();
      }
      const rows = await page.value<{ place: string; record?: string; related?: string }[]>(links);
      expect(rows.filter((r) => r.place.endsWith('id-unique'))).toEqual([
        { place: 'apps/app-api.yaml:1:1 · id-unique', record: '/models/app-api' },
        { place: 'stores/app-api.yaml:1:1 · id-unique', related: '/models/app-api' },
      ]);
      expect(rows.filter((r) => r.place.startsWith('stores/')).some((r) => r.record)).toBe(false);
      expect(rows.filter((r) => r.place.startsWith('reviews/')).map((r) => r.record)).toEqual([undefined, undefined, '/changes/change-name/review']);
    }
    await page.value(`document.querySelector('a[href="/changes/change-name/review"]').click()`);
    await page.until(`document.querySelector('main').textContent.includes('review-behind')`);
  });
}, 60_000);

browser('Unreadable files, skipped scenarios and both drawer indicators survive a reload at 320px', async () => {
  await withProblems(await readTexts(EXAMPLE), async (page, folder, reload) => {
    await page.send('Emulation.setDeviceMetricsOverride', NARROW);
    const blocked = `document.querySelector('section[aria-label^="Not walked"]')`;
    const duplicate = 'name: First\\nname: Second\\n';
    await writeFile(join(folder, 'flows/flow-ask-cancel.yaml'), duplicate);
    await reload();
    expect(await page.value(DOTS)).toEqual(['amber', 'red', 'red']);
    expect(await page.value(`${blocked}.innerText`)).toContain('flow-ask-cancel');
    expect(await page.value(`[...${blocked}.querySelectorAll('a')].map(a => a.pathname)`)).toEqual(['/scenarios/scenario-cancel-a-ride']);
    expect(await page.value(`[...document.querySelectorAll('details .problem-place')].filter(el => el.textContent.endsWith('scenario-not-walked')).length`)).toBe(1);
    const button = 'document.querySelector(".drawer-button")';
    expect(await page.value(`document.getElementById(${button}.getAttribute('aria-describedby')).firstElementChild.getAttribute('aria-label')`)).toMatch(/errors.*rule is not judged/);
    await page.value(`${button}.focus()`);
    await press(page, 'Enter');
    await page.until(`document.activeElement.getAttribute('href') === '/problems'`);
    await press(page, 'Escape');
    await page.until(`document.activeElement === ${button}`);
    await writeFile(join(folder, 'scenarios/scenario-cancel-a-ride.yaml'), duplicate);
    await reload();
    expect(await page.value(`${blocked}.innerText`)).toContain('scenario-cancel-a-ride · Has an error of its own');
    expect(await page.value(`${blocked}.querySelectorAll('a').length`)).toBe(0);
    await writeFile(join(folder, 'seefore.yaml'), 'format: 2\\nname: Earlier\\n');
    await reload();
    expect(await page.value(DOTS)).toEqual([null, 'red', 'red']);
    expect(await page.value('document.querySelector(".problem-heading").textContent')).toBe('Error');
    expect(await page.value('document.querySelector("main").innerText')).toMatch(/Walk results unavailable[\s\S]*seefore.yaml.*marker-format/);
    expect(await page.value('document.documentElement.scrollWidth')).toBe(320);
  });
}, 60_000);

browser('Shown in names both walks when a caller also exposes a fault, and omits the scenario alone', async () => {
  const model = enteringModel();
  delete model['scenario-roll-back']!.hidden;
  model['scenario-roll-back']!.feature = 'feature-refund';
  await withProblems(sources(model), async (page, folder, reload) => {
    const fault = `[...document.querySelectorAll('main .problem')].find(row => row.textContent.includes('run-no-outcome'))`;
    expect(await page.value(`${fault}.textContent`)).not.toContain('Shown in');
    // On the second rollback, the caller has already released the order.
    const steps = model['scenario-refund']!.steps as unknown[];
    steps.splice(2, 0, { scenario: 'scenario-roll-back', id: 'again', on: { undone: 'next', stuck: 'refund-stuck' } });
    const changed = sources(model).find((file) => file.path === 'scenarios/scenario-refund.yaml')!;
    await writeFile(join(folder, changed.path), changed.text);
    await reload();
    expect(await page.value(`[...${fault}.querySelectorAll('.problem-place a')].map(a => a.pathname)`)).toEqual(['/scenarios/scenario-refund', '/scenarios/scenario-roll-back']);
  });
}, 60_000);

browser('Two unfinished journeys with one reason give Problems an amber dot independently of Rules', async () => {
  const model = enteringModel();
  const outcomes = model['flow-release']!.outcomes as Record<string, unknown>;
  outcomes.timeout = { name: 'No answer' };
  model['data-channel'] = { name: 'Channel', states: { source: ['online', 'store'] } };
  model['scenario-refund']!.init = { 'data-channel': { source: ['online', 'store'] } };
  await withProblems(sources(model), async (page) => {
    await page.send('Emulation.setDeviceMetricsOverride', NARROW);
    await page.until('document.querySelector(".drawer-button")');
    expect(await page.value(DOTS)).toEqual([null, 'amber', 'amber']);
    const section = `document.querySelector('section[aria-label="Awaiting review (2)"]')`;
    expect(await page.value(`${section}.querySelector('a').pathname`)).toBe('/scenarios/scenario-refund');
    expect(await page.value(`${section}.querySelector('li').innerText`)).toBe('Refund an order · 2 journeys\nscenario-roll-back/flow-release.timeout');
    expect(await page.value('document.querySelector("main").innerText')).not.toContain('No errors or warnings.');
    expect(await page.value(`[...document.querySelectorAll('details .problem-place a')].map(a => a.pathname)`)).toContain('/scenarios/scenario-refund');
  });
}, 60_000);
