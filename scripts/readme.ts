// `npm run readme:pictures`: takes the two pictures of the readme anew from the page as it is
// built now, in Chrome with no window, and writes them into docs/. The still is the diagram of
// the example. The clip is one journey of "Cancel a ride" on the example with one line changed,
// result by result, to the ending that breaks a rule: the release gets no answer, is entered
// again, and its tries are used up. Run `npm run build` first. The WebP files
// are made by `cwebp` and `img2webp` of the WebP tools; where those are not installed, the PNGs
// are left in a folder that it names.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTexts } from '../src/server/files.ts';
import { startServer } from '../src/server/server.ts';
import { withChrome } from './chrome.ts';
import type { Page } from './chrome.ts';
import { EXAMPLE, withFault } from './example.ts';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const PAGE = here('../dist/ui');
const DOCS = here('../docs');
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

if (!existsSync(join(PAGE, 'index.html'))) {
  console.error('The page is not built: run "npm run build" first.');
  process.exit(1);
}

/** Runs `run` with a server of a model's folder, and closes the server whatever happens. */
async function served(folder: string, run: (address: string) => Promise<void>): Promise<void> {
  const server = await startServer(folder, PAGE, 0);
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise((done) => server.close(done));
  }
}

const drawn = `document.querySelector('.react-flow__node') !== null`;
/** Waits until the fonts are there and the diagram has come to rest, with the pointer in a corner. */
async function rest(page: Page, corner: { x: number; y: number }): Promise<void> {
  await page.value(`document.fonts.ready.then(() => true)`);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...corner });
  await pause(1000);
}

const work = await mkdtemp(join(tmpdir(), 'seefore-readme-'));
const frames: string[] = [];
try {
  // ---- the still: the diagram of the example at Containers, twice as sharp as the window
  await served(EXAMPLE, (address) =>
    withChrome(
      async (page) => {
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 600, deviceScaleFactor: 2, mobile: false });
        await page.open(`${address}/?depth=containers`);
        await page.until(drawn, 20_000);
        await rest(page, { x: 5, y: 595 });
        await writeFile(join(work, 'architecture.png'), await page.picture());
      },
      { width: 1280, height: 600 },
    ),
  );

  // ---- the clip: the example with one line changed, and one journey of the cancel followed
  const faulty = join(work, 'faulty');
  for (const file of withFault(await readTexts(EXAMPLE))) {
    await mkdir(dirname(join(faulty, file.path)), { recursive: true });
    await writeFile(join(faulty, file.path), file.text);
  }
  await served(faulty, (address) =>
    withChrome(
      async (page) => {
        await page.open(`${address}/scenarios/scenario-cancel-a-ride`);
        await page.until(`document.querySelector('.journey-bar') !== null && ${drawn}`, 20_000);
        // Where the journey stands: the title of the bar and the address, since a step entered again keeps its title.
        const read = () => page.value<{ title: string; place: string; results: string[] }>(`({ title: document.querySelector('.journey-bar-title')?.textContent ?? '', place: (document.querySelector('.journey-bar-title')?.textContent ?? '') + location.search, results: [...document.querySelectorAll('.result')].map((each) => each.textContent ?? '') })`);
        const shot = async () => {
          await rest(page, { x: 1095, y: 645 });
          const frame = join(work, `frame-${String(frames.length + 1).padStart(2, '0')}.png`);
          await writeFile(frame, await page.picture());
          frames.push(frame);
        };
        await shot();
        for (let move = 0; move < 20; move++) {
          const now = await read();
          if (now.results.length === 0) break;
          // It starts from a ride that is matched; at the release the Payment service does not answer, and entered again its tries are used up; else the first result.
          const used = now.results.findIndex((text) => /The tries are used up/.test(text));
          const silent = now.results.findIndex((text) => /No answer/.test(text) && /Release/.test(now.title));
          const start = now.results.findIndex((text) => /Ride is matched/.test(text));
          await page.value(`document.querySelectorAll('.result')[${used >= 0 ? used : silent >= 0 ? silent : start >= 0 ? start : 0}].click()`);
          await page.until(`((document.querySelector('.journey-bar-title')?.textContent ?? '') + location.search) !== ${JSON.stringify(now.place)}`, 10_000);
          await shot();
        }
        const end = await read();
        if (!/Billing still shows the fare as held/.test(end.title)) throw new Error(`The journey did not end where the rule breaks: it stands at "${end.title}".`);
      },
      { width: 1100, height: 650 },
    ),
  );

  // ---- the two WebP files
  const ran = (tool: string, args: string[]) => spawnSync(tool, args, { stdio: 'ignore' }).status === 0;
  // Each frame stays a little over a second; the release, where no answer comes and where the tries are used up, a little longer; and the ending long enough to read.
  const timed = frames.flatMap((frame, index) => ['-d', index === frames.length - 1 ? '4200' : index >= frames.length - 3 ? '1700' : index === 0 ? '1300' : '1100', frame]);
  const made = ran('cwebp', ['-quiet', '-q', '84', join(work, 'architecture.png'), '-o', join(DOCS, 'architecture.webp')]) && ran('img2webp', ['-loop', '0', '-lossy', '-q', '78', '-m', '4', ...timed, '-o', join(DOCS, 'cancel-a-ride.webp')]);
  if (made) console.log(`docs/architecture.webp and docs/cancel-a-ride.webp are written, the clip from ${frames.length} frames.`);
  else console.error(`cwebp and img2webp are needed to write the WebP files, and one of them did not run. The PNGs are in ${work}.`);
  if (!made) process.exitCode = 1;
} finally {
  if (process.exitCode !== 1) await rm(work, { recursive: true, force: true });
}
