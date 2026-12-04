import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import type { ModelAnswer } from '../model/answer.ts';
import { readFolder } from './files.ts';

/** The only address the server listens on: this machine. */
export const HOST = '127.0.0.1';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/**
 * Serves `/api/model` for the folder, and the built page from `page`, on this machine at the
 * port. It fails as Node does, as when the port is taken. Port 0 takes a free one.
 */
export function startServer(folder: string, page: string, port: number): Promise<Server> {
  const server = createServer((request, response) => {
    if (!fromHere(request.headers.host)) {
      send(response, 403, 'text/plain; charset=utf-8', 'Not from this machine.\n');
      return;
    }
    // The server only reads: a method that would change something is not taken for a GET.
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      send(response, 405, 'text/plain; charset=utf-8', 'Only GET and HEAD are answered.\n');
      return;
    }
    answer(folder, page, request.url ?? '/', response).catch(() => {
      // Once the head is sent, a 500 can no longer be: the answer is cut off instead.
      if (response.headersSent) response.destroy();
      else send(response, 500, 'text/plain; charset=utf-8', 'Something went wrong.\n');
    });
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, HOST, () => {
      server.off('error', fail);
      done(server);
    });
  });
}

/**
 * Whether a request was sent to a name of this machine. A page from elsewhere can point a name
 * of its own at 127.0.0.1 and so read the model as if it were its own; its requests carry
 * that name, and are refused.
 */
function fromHere(host: string | undefined): boolean {
  const name = (host ?? '').replace(/:[0-9]+$/, '');
  return name === HOST || name === 'localhost';
}

/**
 * How long a file may be kept by the browser. A file of the build under `assets/` has the hash of
 * what it holds in its name, so it never changes and is kept for a year; the page names them
 * anew after each build. Everything else, the page and the model among it, is asked for each time.
 */
const FRESH = 'no-store';
const KEPT = 'max-age=31536000, immutable';

async function answer(folder: string, page: string, url: string, response: ServerResponse): Promise<void> {
  let path: string;
  try {
    path = decodeURIComponent(url.split('?')[0] ?? '/');
  } catch {
    // A broken %-code, as in /%E0%A4%A, is the asker's fault, not the server's.
    send(response, 400, 'text/plain; charset=utf-8', 'The address is not encoded right.\n');
    return;
  }
  if (path === '/api/model') await model(folder, response);
  else if (path.startsWith('/api/')) send(response, 404, 'text/plain; charset=utf-8', 'Not found.\n');
  // An address that names no file is a page of the app, so that a reload on it works.
  else await file(page, extname(path) === '' ? '/index.html' : path, response);
}

async function model(folder: string, response: ServerResponse): Promise<void> {
  let answer: ModelAnswer;
  try {
    answer = await readFolder(folder);
  } catch {
    send(response, 500, 'text/plain; charset=utf-8', `Cannot read the folder "${folder}".\n`);
    return;
  }
  send(response, 200, 'application/json; charset=utf-8', JSON.stringify(answer));
}

/** A file of the built page; nothing outside `page` is served. */
async function file(page: string, path: string, response: ServerResponse): Promise<void> {
  const root = resolve(page);
  const wanted = resolve(join(root, path));
  const type = TYPES[extname(wanted)];
  if (!wanted.startsWith(root + sep) || type === undefined) {
    send(response, 404, 'text/plain; charset=utf-8', 'Not found.\n');
    return;
  }
  let body: Buffer;
  try {
    body = await readFile(wanted);
  } catch {
    send(response, 404, 'text/plain; charset=utf-8', 'Not found.\n');
    return;
  }
  send(response, 200, type, body, wanted.startsWith(join(root, 'assets') + sep) ? KEPT : FRESH);
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer, cache = FRESH): void {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  response.end(body);
}
