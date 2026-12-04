// A plain file server on this machine, as a website's host is: for a test that opens what was
// built as plain files, and for looking at it by hand.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff', '.woff2': 'font/woff2', '.md': 'text/markdown' };

/**
 * Serves the files of a folder on a port of its own, at `under`, which begins and ends with `/`:
 * a folder's address gives its index.html, and an address outside `under` or with no file gives 404.
 */
export async function serve(folder: string, under = '/'): Promise<Server> {
  const server = createServer((request, response) => {
    const asked = decodeURIComponent(new URL(request.url ?? '/', 'http://here').pathname);
    const path = asked.startsWith(under) ? `/${asked.slice(under.length)}` : undefined;
    const file = path !== undefined ? resolve(folder, `.${path.endsWith('/') ? `${path}index.html` : path}`) : '';
    const found = file.startsWith(folder + sep) ? readFile(file) : Promise.reject(new Error('Outside the folder.'));
    found.then(
      (body) => response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return server;
}
