import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { ServerResponse, request } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { ModelAnswer } from '../src/model/answer.ts';
import { startServer } from '../src/server/server.ts';

/** A small model: its marker alone, since the records of the v1 format are not read yet. */
async function smallModel(name = 'Shop'): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'seefore-'));
  await writeFile(join(folder, 'seefore.yaml'), `format: 2\nname: ${name}\n`);
  return folder;
}
const SMALL = await smallModel();
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

/** Starts a server on a free port and gives its address. */
async function serve(folder: string, page = SMALL): Promise<string> {
  const server = await startServer(folder, page, 0);
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test('/api/model answers with the name, the records and the problems, read anew at each request', async () => {
  const folder = await smallModel();
  const address = await serve(folder);
  const get = async (): Promise<ModelAnswer> => (await fetch(`${address}/api/model`)).json() as Promise<ModelAnswer>;

  expect(await get()).toEqual({ folder: basename(folder), name: 'Shop', records: [], problems: [], walks: {}, rulings: {}, laid: [], held: { endings: { held: 0, of: 0 }, flows: { held: 0, of: 0 }, connections: { held: 0, of: 0 }, facts: { held: 0, of: 0, not: [] } } });
  await writeFile(join(folder, 'seefore.yaml'), 'format: 2\nname: Corner shop\n');
  expect(await get()).toMatchObject({ name: 'Corner shop', problems: [] });
  await writeFile(join(folder, 'seefore.yaml'), 'format: 2\nname: Shop # a note\n');
  expect((await get()).problems.map((problem) => problem.rule)).toEqual(['marker-format']);
});

test('a request sent to another name than this machine is refused', async () => {
  const address = await serve(SMALL);
  const status = (host: string): Promise<number> =>
    new Promise((done, fail) => {
      request(`${address}/api/model`, { headers: { host } }, (response) => {
        response.resume();
        done(response.statusCode ?? 0);
      })
        .on('error', fail)
        .end();
    });
  expect(await status('elsewhere.example')).toBe(403);
  expect(await status('localhost:5173')).toBe(200);
});

test("the page's files are served, and nothing outside them", async () => {
  const base = await mkdtemp(join(tmpdir(), 'seefore-'));
  const page = join(base, 'page');
  await mkdir(join(page, 'assets'), { recursive: true });
  await writeFile(join(base, 'secret.json'), '{}');
  await writeFile(join(page, 'index.html'), '<!doctype html><title>seefore</title>');
  await writeFile(join(page, 'assets', 'page.js'), 'console.log(1);');
  const address = await serve(SMALL, page);

  const index = await fetch(`${address}/`);
  expect(index.headers.get('content-type')).toBe('text/html; charset=utf-8');
  expect(await index.text()).toContain('<title>seefore</title>');
  const script = await fetch(`${address}/assets/page.js`);
  expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
  expect((await fetch(`${address}/missing.js`)).status).toBe(404);
  expect((await fetch(`${address}/..%2fsecret.json`)).status).toBe(404);
});

test('a file of the build is kept by the browser, and the page, the model and what is not there are asked for each time', async () => {
  const page = join(await mkdtemp(join(tmpdir(), 'seefore-')), 'page');
  await mkdir(join(page, 'assets'), { recursive: true });
  await writeFile(join(page, 'index.html'), '<!doctype html><title>seefore</title>');
  await writeFile(join(page, 'top.js'), 'console.log(0);');
  await writeFile(join(page, 'assets', 'page-1a2b3c.js'), 'console.log(1);');
  const address = await serve(SMALL, page);
  const cache = async (path: string) => (await fetch(`${address}${path}`)).headers.get('cache-control');

  expect(await cache('/assets/page-1a2b3c.js')).toBe('max-age=31536000, immutable');
  expect([await cache('/'), await cache('/models/app-order-api'), await cache('/top.js'), await cache('/api/model'), await cache('/assets/missing.js')]).toEqual(['no-store', 'no-store', 'no-store', 'no-store', 'no-store']);
  // A way round through the folder of the build is the page still.
  const round = await new Promise<string | undefined>((done) => request(`${address}/assets/../index.html`, (response) => done(response.headers['cache-control'])).end());
  expect(round).toBe('no-store');
});

test('a font file is served with its type', async () => {
  const page = await mkdtemp(join(tmpdir(), 'seefore-'));
  await mkdir(join(page, 'assets'));
  await writeFile(join(page, 'assets', 'inter.woff2'), 'wOF2');
  await writeFile(join(page, 'assets', 'inter.woff'), 'wOFF');
  const address = await serve(SMALL, page);

  const woff2 = await fetch(`${address}/assets/inter.woff2`);
  expect(woff2.headers.get('content-type')).toBe('font/woff2');
  expect(await woff2.text()).toBe('wOF2');
  expect((await fetch(`${address}/assets/inter.woff`)).headers.get('content-type')).toBe('font/woff');
});

test('an address that names no file gets the page, and a missing file still gets 404', async () => {
  const page = await mkdtemp(join(tmpdir(), 'seefore-'));
  await writeFile(join(page, 'index.html'), '<!doctype html><title>seefore</title>');
  const address = await serve(SMALL, page);

  for (const path of ['/architecture', '/records/app-order-api', '/..%2f..%2fsecret']) {
    const response = await fetch(`${address}${path}`);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await response.text()).toContain('<title>seefore</title>');
  }
  expect((await fetch(`${address}/assets/missing.css`)).status).toBe(404);
  expect((await fetch(`${address}/api/nothing`)).status).toBe(404);
});

test('an address with a broken %-code gets 400 and a line that says so, not 500', async () => {
  const address = await serve(SMALL);
  const response = await fetch(`${address}/%E0%A4%A`);
  expect(response.status).toBe(400);
  expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
  expect(await response.text()).toBe('The address is not encoded right.\n');
});

test('a method other than GET or HEAD gets 405 with the methods that are answered, after the check that it comes from this machine', async () => {
  const address = await serve(SMALL);
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    const response = await fetch(`${address}/api/model`, { method });
    expect([response.status, response.headers.get('allow')], method).toEqual([405, 'GET, HEAD']);
  }
  expect((await fetch(`${address}/api/model`, { method: 'HEAD' })).status).toBe(200);
  const elsewhere = await new Promise<number>((done, fail) => {
    request(`${address}/api/model`, { method: 'POST', headers: { host: 'elsewhere.example' } }, (response) => {
      response.resume();
      done(response.statusCode ?? 0);
    })
      .on('error', fail)
      .end();
  });
  expect(elsewhere).toBe(403);
});

test('a fault after the head of the answer is sent ends the answer, and the server answers the next request', async () => {
  const address = await serve(SMALL);
  // The body fails once the head is written, so a 500 can no longer be sent.
  const end = vi.spyOn(ServerResponse.prototype, 'end').mockImplementationOnce(() => {
    throw new Error('the body failed');
  });
  try {
    await expect(fetch(`${address}/api/model`)).rejects.toThrow();
  } finally {
    end.mockRestore();
  }
  expect((await fetch(`${address}/api/model`)).status).toBe(200);
});

test('every answer tells the browser not to guess its type', async () => {
  const page = await mkdtemp(join(tmpdir(), 'seefore-'));
  await writeFile(join(page, 'index.html'), '<!doctype html><title>seefore</title>');
  const address = await serve(SMALL, page);
  for (const [path, method] of [['/', 'GET'], ['/api/model', 'GET'], ['/api/nothing', 'GET'], ['/missing.js', 'GET'], ['/%E0%A4%A', 'GET'], ['/', 'POST']] as const) {
    expect((await fetch(`${address}${path}`, { method })).headers.get('x-content-type-options'), `${method} ${path}`).toBe('nosniff');
  }
  const elsewhere = await new Promise<string | undefined>((done) => request(`${address}/`, { headers: { host: 'elsewhere.example' } }, (response) => done(response.headers['x-content-type-options'] as string | undefined)).end());
  expect(elsewhere).toBe('nosniff');
});
