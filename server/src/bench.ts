// Console benchmark (npm run bench): every tool, both ways, on small / medium / large manuscripts.
// The automatic choice in tools.ts is based on these measurements. Best of 3 runs is reported.
import os from 'node:os';
import { TOOLS, type Method, type ToolId } from '../../shared/api.ts';
import { allManuscripts, loadDemos } from './library.ts';
import { getPool } from './runner.ts';
import { tools } from './tools.ts';

const threads = Number(process.argv[2]) || Math.min(os.availableParallelism(), 8);
console.log(`CPU: ${os.cpus()[0]?.model}, ядер: ${os.availableParallelism()}, потоків: ${threads}\n`);
loadDemos();
const pool = await getPool(threads);
const params: Partial<Record<ToolId, Record<string, unknown>>> = {
  replace: { find: 'се', replace: 'це', wholeWord: true },
};

// Найкращий із 3 запусків час (у секундах) для інструмента, способу й рукопису.
async function time(toolId: ToolId, method: Method, manuscriptIndex: number) {
  const library = allManuscripts();
  const input = { manuscript: library[manuscriptIndex], library, params: params[toolId] ?? {} };
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    if (method === 'single') tools[toolId].single(input);
    else await tools[toolId].multi(input, pool, threads);
    best = Math.min(best, performance.now() - t0);
  }
  return best / 1000;
}

const library = allManuscripts();
for (const t of TOOLS) {
  console.log(t.title);
  const targets = t.scope === 'library' ? [0] : library.map((_, i) => i);
  for (const i of targets) {
    const name = t.scope === 'library' ? 'вся бібліотека' : `${library[i].title} (${library[i].chars.toLocaleString('uk-UA')} знаків)`;
    const s = await time(t.id, 'single', i);
    const m = await time(t.id, 'multi', i);
    const chars = t.scope === 'library' ? library.reduce((a, x) => a + x.chars, 0) : library[i].chars;
    const auto = tools[t.id].choose(chars, threads).method;
    const faster: Method = s <= m ? 'single' : 'multi';
    console.log(
      `  ${name.padEnd(58)} 1 потік ${s.toFixed(4)} с | ${threads} потоків ${m.toFixed(4)} с | швидше: ${faster === 'single' ? '1 потік' : 'багато'} ×${(Math.max(s, m) / Math.min(s, m)).toFixed(1)} | авто: ${auto === faster ? 'вірно' : 'НЕ ТЕ'}`,
    );
  }
}
process.exit(0);
