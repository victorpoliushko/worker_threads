// Jobs that a worker thread can do. The pool sends { kind, payload }, and the worker calls handlers[kind](payload).
// Each handler is ordinary code — exactly the same functions the single-threaded mode calls directly.

import { buildDictionary, proofreadChapter, type Dictionary } from '../domain/proofreader.ts';
import { replaceInText, type ReplaceOptions } from '../domain/replace.ts';
import type { TextPart } from '../domain/split.ts';
import { computeStats } from '../domain/stats.ts';
import { autofix } from '../domain/typography.ts';

let dictionary: Dictionary | null = null; // built once per thread, on first use

// Перевіряє один фрагмент і переводить позиції помилок у позиції всього рукопису.
export function proofreadPart(part: TextPart, dict: Dictionary) {
  const report = proofreadChapter({ index: part.index, title: '', text: part.text }, dict);
  for (const s of report.samples) s.offset += part.offset; // position in the whole manuscript
  return report;
}

export const handlers = {
  // Коректура фрагмента (словник будується один раз на потік).
  proofread: (part: TextPart) => proofreadPart(part, (dictionary ??= buildDictionary())),
  // Статистика частини тексту.
  stats: (text: string) => computeStats(text),
  // Автовиправлення типографіки в частині тексту.
  autofix: (text: string) => autofix(text),
  // Пошук і заміна в частині тексту.
  replace: (p: { text: string; options: ReplaceOptions }) => replaceInText(p.text, p.options),
};

export type Handlers = typeof handlers;
export type TaskKind = keyof Handlers;
export type TaskPayload<K extends TaskKind> = Parameters<Handlers[K]>[0];
export type TaskResult<K extends TaskKind> = Awaited<ReturnType<Handlers[K]>>;

export type ToWorker = { taskId: number; kind: TaskKind; payload: unknown };
export type FromWorker =
  | { kind: 'ready' }
  | { kind: 'done'; taskId: number; result: unknown; ms: number }
  | { kind: 'error'; taskId: number; error: string };
