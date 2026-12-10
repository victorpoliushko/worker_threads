import express from 'express';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunMode, ToolId } from '../../shared/api.ts';
import {
  addManuscript,
  getManuscript,
  info,
  listManuscripts,
  loadDemos,
  removeManuscript,
  restore,
} from './library.ts';
import { execute, getPool, warmUp } from './runner.ts';

const app = express();
app.use(express.json({ limit: '100mb' }));

const PORT = Number(process.env.PORT ?? 3001);
const CPU_COUNT = os.availableParallelism();
const DEFAULT_THREADS = Math.min(CPU_COUNT, 8);

app.get('/api/info', (_req, res) => {
  res.json({ cpus: CPU_COUNT, defaultThreads: DEFAULT_THREADS, cpuModel: os.cpus()[0]?.model, node: process.version });
});

/* ---------- library ---------- */

app.get('/api/manuscripts', (_req, res) => res.json(listManuscripts()));

app.post('/api/manuscripts', (req, res) => {
  const { title, author, text } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'Файл порожній' });
  const m = addManuscript(String(title || 'Без назви'), String(author || '—'), text, 'upload');
  res.json(info(m));
});

app.post('/api/manuscripts/demo', (_req, res) => {
  loadDemos();
  res.json(listManuscripts());
});

app.get('/api/manuscripts/:id/text', (req, res) => {
  const m = getManuscript(req.params.id);
  if (!m) return res.status(404).json({ error: 'Рукопис не знайдено' });
  res.json({ text: m.text.slice(0, Number(req.query.limit ?? 3000)) });
});

app.get('/api/manuscripts/:id/download', (req, res) => {
  const m = getManuscript(req.params.id);
  if (!m) return res.status(404).end();
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(m.title)}.txt`);
  res.send(m.text);
});

app.post('/api/manuscripts/:id/restore', (req, res) => {
  const m = getManuscript(req.params.id);
  if (!m) return res.status(404).json({ error: 'Рукопис не знайдено' });
  restore(m, req.body?.to === 'training' ? 'training' : 'original');
  res.json(info(m));
});

app.delete('/api/manuscripts/:id', (req, res) => {
  removeManuscript(req.params.id);
  res.json({ ok: true });
});

/* ---------- tools ---------- */

app.post('/api/tools/:tool', async (req, res) => {
  const { manuscriptId = null, mode = 'auto', threads = DEFAULT_THREADS, params = {} } = req.body ?? {};
  if (!['auto', 'compare', 'single', 'multi'].includes(mode)) return res.status(400).json({ error: 'Невідомий режим' });
  const n = Math.max(1, Math.min(Number(threads) || 1, CPU_COUNT));
  try {
    res.json(await execute(req.params.tool as ToolId, manuscriptId, mode as RunMode, n, params));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

// In production, serve the built React app.
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
app.use(express.static(clientDist));

loadDemos();
await getPool(DEFAULT_THREADS); // start the helper threads in advance, so the first job does not wait for them
await warmUp(DEFAULT_THREADS);
app.listen(PORT, () => {
  console.log(`Робочий стіл редактора: http://localhost:${PORT}  (ядер: ${CPU_COUNT}, потоків за замовчуванням: ${DEFAULT_THREADS})`);
});
