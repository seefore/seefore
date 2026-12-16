// How the layout engine's worker is started in the exported page: its code stands in the page
// itself, and the worker is started from a Blob of it. vite.export.config.ts puts this file in
// the place of ../elk-worker.ts, so the page holds the engine once.
import InlineWorker from 'elkjs/lib/elk-worker.min.js?worker&inline';

export const startWorker = (): Worker => new InlineWorker();
