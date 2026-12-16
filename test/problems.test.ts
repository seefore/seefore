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
        await page.until('document.querySelector(".problems-page")');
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

async function press(page: Page, key: 'Enter' | 'Escape' | 'Space') {
  const event = { key: key === 'Space' ? ' ' : key, code: key, windowsVirtualKeyCode: { Enter: 13, Escape: 27, Space: 32 }[key] };
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, ...(key === 'Escape' ? {} : { text: key === 'Enter' ? '\r' : ' ' }) });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

browser('Problems shows every check message and fix, including open changes and always-visible notes', async () => {
  const files = await readTexts(EXAMPLE);
  await withProblems(withFault(files), async (page, folder, reload) => {
    const out: string[] = [];
    expect(await run(['check', '--json'], folder, { out: (s) => out.push(s), err: (s) => { throw new Error(s); } })).toBe(1);
    const { problems, errors, warnings, review, infos } = JSON.parse(out[0]!) as { problems: Problem[]; errors: number; warnings: number; review: number; infos: number };
    const text = await page.value<string>('document.querySelector(".problems-page").innerText');
    expect(text).not.toContain(`${errors} error · ${warnings} warnings`);
    expect(text).not.toMatch(/\.yaml:\d+:\d+/);
    expect(await page.value(`[...document.querySelectorAll('.problems-page section h2')].map(el => el.textContent)`)).toEqual([
      errors && 'Errors', warnings && 'Warnings', infos && 'Notes', review && `Awaiting review (${review})`,
    ].filter(Boolean));
    expect(await page.value('document.querySelector("details .finding, .finding details[open]")')).toBeNull();
    await page.send('Emulation.setDeviceMetricsOverride', NARROW);
    await page.until('document.querySelector(".drawer-button")');
    expect(await page.value('document.documentElement.scrollWidth')).toBe(320);
    const labels = await page.value(`[...document.querySelectorAll('.finding:first-of-type dt')].map(el => el.innerText)`);
    expect(labels).toContain('Guidance');
    expect(await page.value(`[...document.querySelector('.finding').querySelectorAll('dt')].map(el => el.innerText)`))
      .toEqual(['What happened', 'Where', 'Rule', 'Next step']);
    expect(await page.value(`document.querySelector('.finding-message').innerText`)).toBe('The ride is cancelled. Billing still shows the fare as held.');
    expect(await page.value(`document.querySelector('.finding').innerText`)).not.toContain('rule-no-hold-left');
    await page.value(`document.querySelector('.finding-original summary').focus()`);
    await press(page, 'Enter');
    await page.until(`document.querySelector('.finding-original[open]').innerText.includes('rule-no-hold-left')`);
    const rows = await page.value(`[...document.querySelectorAll('main .finding')].filter(row => row.querySelector('.finding-guide').checkVisibility()).map(row => {
      const original = row.querySelectorAll('.finding-original p');
      return [row.closest('section').getAttribute('aria-label'),
        (original[0] ?? row.querySelector('.finding-message')).textContent,
        (original[1] ?? row.querySelector('.finding-fix'))?.textContent ?? ''];
    })`);
    const words = { error: 'Errors', warning: 'Warnings', info: 'Notes' };
    expect(rows).toEqual((['error', 'warning', 'info'] as const).flatMap((severity) => problems.filter((p) => p.severity === severity).map((p) => [
      words[severity], p.message.replaceAll('`', ''), p.fix.replaceAll('`', ''),
    ])));
    expect(await page.value(`[...document.querySelector('.finding').querySelectorAll('a')].map(a => a.getAttribute('href'))`)).toEqual([
      '/scenarios/scenario-cancel-a-ride', '/rules/rule-no-hold-left',
      '/scenarios/scenario-cancel-a-ride?case=1&took=ok.ok.ok.ok.ok.ok.no-answer.exhausted',
    ]);
    await page.value(`document.querySelector('.finding-action').focus()`);
    await press(page, 'Enter');
    await page.until(`document.querySelector('.journey-bar-title')?.innerText.includes('Billing still shows the fare as held.')`);
    expect(await page.value(`document.querySelector('.journey-line a').pathname`)).toBe('/rules/rule-no-hold-left');
    expect(await page.value(`document.querySelector('.outcome-status').innerText`)).toBe('Rule broken');
    expect(await page.value(`[...document.querySelectorAll('.outcome-values strong')].map(node => node.innerText)`)).toEqual(['held', 'cancelled']);
    await page.value(`document.querySelector('.outcome-details summary').focus()`);
    await press(page, 'Enter');
    await page.until(`document.querySelectorAll('.outcome-details[open] .outcome-row[data-unmet=true]').length === 2`);
    expect(await page.value(`document.querySelector('.outcome-details').innerText`)).toContain('matched or started');
    await press(page, 'Space');
    await page.until(`document.querySelector('.outcome-details:not([open])')`);
    await page.value('history.back()');
    await page.until('document.activeElement.matches(".finding-action") && document.querySelector(".finding-original[open]")');
    await page.value(`document.querySelector('.finding-action[href*="/records#"]').click()`);
    await page.until(`document.querySelector('#scenario-cancel-a-ride .written-toggle[aria-expanded=true]')`);
    const scenario = files.find((f) => f.path === 'scenarios/scenario-cancel-a-ride.yaml')!;
    await writeFile(join(folder, scenario.path), scenario.text);
    await reload();
    expect(await page.value('document.querySelector("main").innerText')).toContain('No errors or warnings.');
    expect(await page.value('document.querySelector(".problems-page").innerText')).not.toContain('0 errors');
    expect(await page.value(DOTS)).toEqual([null, null, null]);
    await page.send('Emulation.setDeviceMetricsOverride', { ...NARROW, width: 1280 });
    await page.until('!document.querySelector(".drawer-button")');
    await page.value(`document.querySelector('a[href="/rules"]').click()`);
    await page.until('location.pathname === "/rules"');
    await page.value(`document.querySelector('a[href="/problems"]').click()`);
    await page.until('document.querySelector(".problems-page")');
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

browser('Problems opens a broken step in the same model that produced the finding', async () => {
  const rule = { name: 'Keep the voucher', kind: 'state', change: { 'data-voucher': 'status' }, to: 'burned', must: { 'data-card': { status: 'expired' } } };
  for (const proposed of [false, true]) {
    const files = sources({
      ...goldenModel(),
      ...(proposed ? { 'change-check': { name: 'Check the voucher', prompt: 'Check before charging.', add: { 'rules/rule-no-burn': rule } } } : { 'rule-no-burn': rule }),
    });
    await withProblems(files, async page => {
      const path = (proposed ? '/changes/change-check' : '') + '/scenarios/scenario-pay?case=1&took=ok.ok.ok.ok.ok&at=5';
      expect(await page.value(`document.querySelector('.finding-action')?.getAttribute('href')`)).toBe(path);
      await page.value(`document.querySelector('.finding-action').click()`);
      await page.until(`document.querySelector('.journey-bar-title')?.innerText.includes('Burn the voucher')`);
      expect(await page.value(`document.querySelector('.journey-line')?.innerText`)).toContain('Keep the voucher');
      expect(await page.value(`!!document.querySelector('.proposal-link')`)).toBe(proposed);
    });
  }
}, 60_000);

browser('Problems links misnamed records when their IDs still lead to the right page', async () => {
  const files = sources({
    'systems/shop.yaml': { name: 'Shop' },
    'systems/system-Shop.yaml': { name: 'Sales' },
    'systems/shop#branch.yaml': { name: 'Branch' },
    'systems/shop.backup.yaml': { name: 'Backup' },
  });
  await withProblems(files, async (page) => {
    // A fragment would lead to Shop, and a dotted name would request a static file on reload.
    const links = await page.value<string[]>(`[...document.querySelectorAll('main .finding-record > a')].map(a => a.href)`);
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
    const links = `[...document.querySelectorAll('main .finding')].map(row => ({
      title: row.querySelector('h3').textContent, names: row.querySelector('.finding-record').textContent,
      record: row.querySelector('.finding-record > a')?.pathname, related: row.querySelector('.finding-record span a')?.pathname
    }))`;
    for (const broken of [false, true]) {
      if (broken) {
        await writeFile(join(folder, 'stores/app-api.yaml'), 'name: Store\\nname: Twice\\n');
        await reload();
      }
      const rows = await page.value<{ title: string; names: string; record?: string; related?: string }[]>(links);
      expect(rows.filter((r) => r.title === 'Duplicate record ID')).toEqual([
        { title: 'Duplicate record ID', names: 'API · Related stores/app-api.yaml', record: '/models/app-api' },
        { title: 'Duplicate record ID', names: 'stores/app-api.yaml · Related API', related: '/models/app-api' },
      ]);
      expect(rows.filter((r) => r.names.startsWith('stores/')).some((r) => r.record)).toBe(false);
      expect(rows.filter((r) => r.title.startsWith('review-')).map((r) => r.record)).toEqual([undefined, undefined, '/changes/change-name/review']);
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
    expect(await page.value(`[...document.querySelectorAll('section[aria-label=Notes] h3')].filter(el => el.innerText === 'Scenario not walked').length`)).toBe(1);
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
    expect(await page.value('document.querySelector(".finding-group").textContent')).toBe('Errors');
    expect(await page.value('document.querySelector("main").innerText')).toMatch(/Walk results unavailable[\s\S]*marker-format[\s\S]*seefore\.yaml/);
    expect(await page.value('document.documentElement.scrollWidth')).toBe(320);
  });
}, 60_000);

browser('Shown in names both walks when a caller also exposes a fault, and omits the scenario alone', async () => {
  const model = enteringModel();
  delete model['scenario-roll-back']!.hidden;
  model['scenario-roll-back']!.feature = 'feature-refund';
  await withProblems(sources(model), async (page, folder, reload) => {
    const fault = `[...document.querySelectorAll('main .finding')].find(row => row.querySelector('h3').textContent === 'run-no-outcome')`;
    expect(await page.value(`${fault}.textContent`)).not.toContain('Shown in');
    // On the second rollback, the caller has already released the order.
    const steps = model['scenario-refund']!.steps as unknown[];
    steps.splice(2, 0, { scenario: 'scenario-roll-back', id: 'again', on: { undone: 'next', stuck: 'refund-stuck' } });
    const changed = sources(model).find((file) => file.path === 'scenarios/scenario-refund.yaml')!;
    await writeFile(join(folder, changed.path), changed.text);
    await reload();
    expect(await page.value(`[...${fault}.querySelectorAll('.finding-record span a')].map(a => a.pathname)`)).toEqual(['/scenarios/scenario-refund', '/scenarios/scenario-roll-back']);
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
    expect(await page.value(`[...document.querySelectorAll('section[aria-label=Notes] a')].map(a => a.pathname)`)).toContain('/scenarios/scenario-refund');
  });
}, 60_000);
