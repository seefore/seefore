import ELK from 'elkjs/lib/elk-api.js';
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';
import type { Engine } from './layout.ts';

const TIMEOUT = 5000;
let shared: ReturnType<typeof start> | undefined;

/** Diagrams share the worker. If it stops responding, none of its callers
 * will see a reply. Reject them together so their layouts can be retried. */
function start() {
  const worker = new Worker(workerUrl);
  const elk = new ELK({ workerFactory: () => worker });
  const waiting = new Set<(reason: Error) => void>();
  function stop() {
    if (shared?.worker !== worker) return;
    shared = undefined;
    worker.terminate();
    for (const reject of waiting) reject(new Error('Diagram worker unavailable'));
    waiting.clear();
  }
  worker.onerror = event => {
    event.preventDefault();
    stop();
  };
  worker.onmessageerror = stop;
  return { worker, elk, waiting, stop };
}

/** Start the worker lazily, including on the first attempt after a failure.
 * A rejected graph alone does not invalidate other requests on the worker. */
export const engine: Engine = {
  async layout(graph, options) {
    const run = shared ??= start();
    const stopped = Promise.withResolvers<never>();
    run.waiting.add(stopped.reject);
    const timer = setTimeout(run.stop, TIMEOUT);
    try {
      return await Promise.race([run.elk.layout(graph, options), stopped.promise]);
    } finally {
      clearTimeout(timer);
      run.waiting.delete(stopped.reject);
    }
  },
};
