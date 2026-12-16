// How the layout engine's worker is started: from a file of its own beside the page, which a
// server hands out. The exported page has no file beside it, and its build puts
// export/elk-worker.ts in the place of this file.
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';

export const startWorker = (): Worker => new Worker(workerUrl);
