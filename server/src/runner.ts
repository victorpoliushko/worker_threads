// Runs a tool one way, the other way, or both, and measures the time in the same way.

import { methodLabel, type Method, type RunMode, type ToolId, type ToolResponse } from '../../shared/api.ts';
import { fnv1a } from './domain/proofreader.ts';
import { allManuscripts, getManuscript, info, updateText } from './library.ts';
import { WorkerPool } from './pool/workerPool.ts';
import { tools, type ToolInput, type ToolOutput } from './tools.ts';

// Pools of threads are created once and reused (one per thread count).
const pools = new Map<number, WorkerPool>();

export async function getPool(threads: number): Promise<WorkerPool> {
  let pool = pools.get(threads);
  if (!pool) {
    pool = new WorkerPool(threads);
    pools.set(threads, pool);
  }
  await pool.ready;
  return pool;
}

async function runOnce(toolId: ToolId, input: ToolInput, method: Method, threads: number) {
  const tool = tools[toolId];
  const pool = method === 'multi' ? await getPool(threads) : null; // thread start-up is not part of the job
  const t0 = performance.now();
  const output: ToolOutput = method === 'single' ? tool.single(input) : await tool.multi(input, pool!, threads);
  const seconds = (performance.now() - t0) / 1000;
  return { output, run: { method, threads: method === 'single' ? 1 : threads, seconds } };
}

/**
 * Runs every tool both ways a few times on a small text when the server starts, so the JavaScript engine
 * has compiled the code in the main thread and in every helper thread. Otherwise the very first
 * measurement would include this one-time warm-up and look slower than it really is.
 */
export async function warmUp(threads: number) {
  const library = allManuscripts();
  const sample = [...library].sort((a, b) => a.chars - b.chars)[Math.min(1, library.length - 1)];
  if (!sample) return;
  const pool = await getPool(threads);
  for (let i = 0; i < 3; i++) {
    for (const [id, tool] of Object.entries(tools)) {
      if (id === 'library-proofread') continue;
      const input: ToolInput = { manuscript: sample, library: [sample], params: { find: 'се', replace: 'се', wholeWord: true } };
      tool.single(input);
      await tool.multi(input, pool, threads);
    }
  }
}

export async function execute(
  toolId: ToolId,
  manuscriptId: string | null,
  mode: RunMode,
  threads: number,
  params: Record<string, unknown>,
): Promise<ToolResponse> {
  const tool = tools[toolId];
  if (!tool) throw new Error('Невідомий інструмент');
  const library = allManuscripts();
  const manuscript = manuscriptId ? getManuscript(manuscriptId) : undefined;
  if (toolId !== 'library-proofread' && !manuscript) throw new Error('Оберіть рукопис');
  if (toolId === 'library-proofread' && library.length === 0) throw new Error('Бібліотека порожня');

  const chars = manuscript ? manuscript.chars : library.reduce((a, m) => a + m.chars, 0);
  const auto = tool.choose(chars, threads);
  const input: ToolInput = { manuscript, library, params };

  const methods: Method[] = mode === 'compare' ? ['single', 'multi'] : [mode === 'auto' ? auto.method : mode];
  const results = [];
  for (const m of methods) results.push(await runOnce(toolId, input, m, threads));

  const sameResult =
    results.length === 2 ? fnv1a(results[0].output.checksumSource) === fnv1a(results[1].output.checksumSource) : null;
  // Keep the result of the correct (single-threaded) way if the two ever differ.
  const final = results[0].output;
  if (manuscript && final.newText != null) updateText(manuscript, final.newText);

  console.log(
    `[${toolId}] ${manuscript?.title ?? 'бібліотека'}: ` +
      results.map((r) => `${methodLabel(r.run.method, r.run.threads)} ${r.run.seconds.toFixed(3)} с`).join(' | '),
  );

  return {
    tool: toolId,
    manuscriptId: manuscript?.id ?? null,
    auto,
    runs: results.map((r) => r.run),
    sameResult,
    result: final.view,
    manuscript: manuscript && final.newText != null ? info(manuscript) : undefined,
  };
}
