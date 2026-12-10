// ===== MULTI-THREADED: code that runs INSIDE a Node.js worker thread =====
// Each worker is a separate V8 isolate with its own event loop and its own memory.
// It shares no variables with the main thread — data arrives as COPIED messages (structured clone).

import { parentPort } from 'node:worker_threads';
import { handlers, type FromWorker, type ToWorker } from './tasks.ts';

if (!parentPort) throw new Error('task.worker.ts must be started as a worker thread');
const port = parentPort;

// Отримує задачу від головного потоку, виконує її і відсилає результат (або помилку) назад.
port.on('message', async (msg: ToWorker) => {
  const t0 = performance.now();
  try {
    const result = await (handlers[msg.kind] as (p: unknown) => unknown)(msg.payload); // blocks only THIS thread
    const reply: FromWorker = { kind: 'done', taskId: msg.taskId, result, ms: performance.now() - t0 };
    port.postMessage(reply); // the result is COPIED back to the main thread
  } catch (e) {
    port.postMessage({ kind: 'error', taskId: msg.taskId, error: String(e) } satisfies FromWorker);
  }
});

// Повідомляє пулу, що потік запустився і готовий до роботи.
port.postMessage({ kind: 'ready' } satisfies FromWorker);
