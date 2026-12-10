// ===== MULTI-THREADED: a pool of worker_threads with a shared task queue =====
// Like a print shop with several presses: tasks wait in a queue and every free press (worker)
// takes the next one. Workers are created once and reused, because starting a thread
// (new V8 isolate + loading modules) costs tens of milliseconds.

import { Worker } from 'node:worker_threads';
import type { FromWorker, TaskKind, TaskPayload, TaskResult, ToWorker } from './tasks.ts';

export interface WorkerStat {
  worker: string;
  tasks: number;
  busyMs: number;
}

interface Slot {
  worker: Worker;
  label: string;
  busy: boolean;
  stat: WorkerStat;
}

interface Job {
  kind: TaskKind;
  payload: unknown;
  resolve: (r: unknown) => void;
  reject: (e: unknown) => void;
}

export class WorkerPool {
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private pending = new Map<number, Job>();
  private nextTaskId = 1;
  readonly ready: Promise<void>;
  startupMs = 0;

  // Запускає `size` потоків; `ready` виконується, коли всі вони повідомили, що готові.
  constructor(readonly size: number) {
    const t0 = performance.now();
    const readies: Promise<void>[] = [];
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('./task.worker.ts', import.meta.url), {
        execArgv: [...process.execArgv, '--disable-warning=ExperimentalWarning'],
      });
      const label = `worker_thread #${i + 1}`;
      const slot: Slot = { worker, label, busy: true, stat: { worker: label, tasks: 0, busyMs: 0 } };
      this.slots.push(slot);
      readies.push(
        new Promise<void>((resolve, reject) => {
          worker.once('error', reject);
          // Відповідь потоку: звільняємо слот, віддаємо результат і роздаємо наступні задачі з черги.
          worker.on('message', (msg: FromWorker) => {
            if (msg.kind === 'ready') {
              slot.busy = false;
              resolve();
            } else {
              const job = this.pending.get(msg.taskId);
              this.pending.delete(msg.taskId);
              slot.busy = false;
              if (msg.kind === 'done') {
                slot.stat.tasks++;
                slot.stat.busyMs += msg.ms;
                job?.resolve(msg.result);
              } else job?.reject(new Error(msg.error));
            }
            this.dispatch();
          });
        }),
      );
    }
    this.ready = Promise.all(readies).then(() => {
      this.startupMs = performance.now() - t0;
    });
  }

  // Роздає задачі з черги всім вільним потокам.
  private dispatch() {
    for (const slot of this.slots) {
      if (slot.busy) continue;
      const job = this.queue.shift();
      if (!job) return;
      const taskId = this.nextTaskId++;
      slot.busy = true;
      this.pending.set(taskId, job);
      // postMessage COPIES the payload into the worker (structured clone) — part of the overhead.
      slot.worker.postMessage({ taskId, kind: job.kind, payload: job.payload } satisfies ToWorker);
    }
  }

  /** Виконує одну задачу на наступному вільному потоці. */
  run<K extends TaskKind>(kind: K, payload: TaskPayload<K>): Promise<TaskResult<K>> {
    return new Promise((resolve, reject) => {
      this.queue.push({ kind, payload, resolve: resolve as (r: unknown) => void, reject });
      this.dispatch();
    });
  }

  /** Виконує багато задач паралельно; результати йдуть у тому ж порядку, що й вхідні дані. */
  runAll<K extends TaskKind>(kind: K, payloads: TaskPayload<K>[]): Promise<TaskResult<K>[]> {
    return Promise.all(payloads.map((p) => this.run(kind, p)));
  }

  // Обнуляє статистику роботи потоків.
  resetStats() {
    for (const s of this.slots) s.stat = { worker: s.label, tasks: 0, busyMs: 0 };
  }

  // Копія статистики: скільки задач і скільки часу виконав кожен потік.
  stats(): WorkerStat[] {
    return this.slots.map((s) => ({ ...s.stat }));
  }

  // Зупиняє всі потоки пулу.
  async destroy() {
    await Promise.all(this.slots.map((s) => s.worker.terminate()));
  }
}
