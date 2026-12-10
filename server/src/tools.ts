// Every tool is implemented TWO ways:
//   single() — ordinary code on the main thread, one step after another;
//   multi()  — the work is split into parts and handed to a pool of worker threads.
// choose() decides which way is faster for a particular job, based on measurements (see `npm run bench`).

import type { Method, ResultView, ToolId } from '../../shared/api.ts';
import { buildDictionary, summarize } from './domain/proofreader.ts';
import { replaceInText, type ReplaceOptions } from './domain/replace.ts';
import { splitIntoN, splitText } from './domain/split.ts';
import { computeStats, mergeStats, topWords, type TextStats } from './domain/stats.ts';
import { autofix, FIX_RULES, mergeFixCounts, type FixCounts } from './domain/typography.ts';
import type { ChapterReport, IssueType, ProofSummary } from './domain/types.ts';
import type { Manuscript } from './library.ts';
import { proofreadPart } from './pool/tasks.ts';
import type { WorkerPool } from './pool/workerPool.ts';

export interface ToolInput {
  manuscript?: Manuscript;
  library: Manuscript[];
  params: Record<string, unknown>;
}

export interface ToolOutput {
  view: ResultView;
  /** New manuscript text, for tools that change it. */
  newText?: string;
  /** Used to check that both ways give the same result. */
  checksumSource: string;
}

export interface Choice {
  method: Method;
  reason: string;
}

interface Tool {
  // Однопотокова реалізація.
  single(input: ToolInput): ToolOutput;
  // Багатопотокова реалізація через пул.
  multi(input: ToolInput, pool: WorkerPool, threads: number): Promise<ToolOutput>;
  // Вибирає швидший спосіб за розміром тексту.
  choose(chars: number, threads: number): Choice;
}

const formatters = new Map<number, Intl.NumberFormat>(); // creating a formatter is slow, so reuse them
// Форматує число по-українськи (пробіли між розрядами, кома в дробах).
const n = (x: number, digits = 0) => {
  let f = formatters.get(digits);
  if (!f) formatters.set(digits, (f = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: digits, minimumFractionDigits: digits })));
  return f.format(x);
};
// Кількість авторських аркушів (1 аркуш = 40 000 знаків).
const sheets = (chars: number) => n(chars / 40_000, 1);
const dictionary = buildDictionary();

/* ---------- plain-language reasons for the automatic choice ---------- */

const reason = {
  // Пояснення, чому вибрано один потік.
  small: (chars: number) =>
    `Текст невеликий (${n(chars)} знаків). Розподіл роботи між потоками забере більше часу, ніж сама робота, тож швидше виконати все одразу в одному потоці.`,
  // Пояснення, чому вибрано багато потоків.
  big: (chars: number, threads: number) =>
    `Текст великий (${n(chars)} знаків), а роботу можна поділити на незалежні частини. ${threads} потоків опрацьовують їх одночасно, і це в рази швидше.`,
};

/**
 * Вибирає багатопотоковість лише тоді, коли текст має щонайменше `threshold` знаків.
 * Пороги — це точки, де багато потоків почали вигравати в `npm run bench` (Apple M1 Pro, 8 потоків).
 */
const bySize =
  (threshold: number, smallReason: (chars: number) => string = reason.small): Tool['choose'] =>
  (chars, threads) =>
    threads > 1 && chars >= threshold ? { method: 'multi', reason: reason.big(chars, threads) } : { method: 'single', reason: smallReason(chars) };

/* ---------- proofreading ---------- */

const ISSUE_LABELS: Record<IssueType, string> = {
  spelling: 'Орфографія',
  'double-space': 'Подвійні пробіли',
  'space-before-punct': 'Пробіл перед розділовим знаком',
  'missing-space-after-punct': 'Немає пробілу після знака',
  'hyphen-dash': 'Дефіс замість тире',
  'straight-quotes': 'Прямі лапки замість «ялинок»',
  ellipsis: 'Три крапки замість «…»',
  'repeated-word': 'Повтор слова',
};

// Перетворює підсумок коректури на вигляд для клієнта: заголовок, лічильники, приклади помилок.
function proofView(s: ProofSummary): ResultView {
  return {
    headline: `Знайдено ${n(s.totalIssues)} помилок на ${n(s.words)} слів`,
    items: (Object.keys(ISSUE_LABELS) as IssueType[]).map((t) => ({ label: ISSUE_LABELS[t], value: n(s.counts[t]) })),
    table: {
      columns: ['Знак №', 'Помилка', 'Фрагмент', 'Виправлення'],
      rows: (Object.keys(ISSUE_LABELS) as IssueType[]).flatMap((t) =>
        s.samples
          .filter((x) => x.type === t)
          .slice(0, 2)
          .map((x) => [n(x.offset + 1), ISSUE_LABELS[t], x.excerpt, x.suggestion]),
      ),
    },
  };
}

const proofread: Tool = {
  // Один потік: перевіряє фрагменти тексту один за одним.
  single({ manuscript }) {
    const reports = splitText(manuscript!.text).map((p) => proofreadPart(p, dictionary)); // fragments one after another
    const s = summarize(reports);
    return { view: proofView(s), checksumSource: s.checksum };
  },
  // Багато потоків: фрагменти перевіряються одночасно в пулі.
  async multi({ manuscript }, pool) {
    const reports = await pool.runAll('proofread', splitText(manuscript!.text)); // fragments at the same time
    const s = summarize(reports);
    return { view: proofView(s), checksumSource: s.checksum };
  },
  // Багато потоків — від 50 000 знаків.
  choose: bySize(50_000, (chars) =>
    chars <= 60_000
      ? `Текст невеликий (${n(chars)} знаків): він перевіряється одним фрагментом, і ділити нема чого. Один потік зробить це без зайвих витрат.`
      : reason.small(chars),
  ),
};

/* ---------- statistics ---------- */

// Формує вигляд статистики: лічильники та 10 найчастіших слів.
function statsView(s: TextStats): ResultView {
  const top = topWords(s.freq, 10);
  return {
    headline: `${n(s.words)} слів · ${sheets(s.chars)} авторських аркушів`,
    items: [
      { label: 'Знаків з пробілами', value: n(s.chars) },
      { label: 'Знаків без пробілів', value: n(s.charsNoSpaces) },
      { label: 'Слів', value: n(s.words) },
      { label: 'Речень', value: n(s.sentences) },
      { label: 'Абзаців', value: n(s.paragraphs) },
      { label: 'Авторських аркушів (40 000 знаків)', value: sheets(s.chars) },
      { label: 'Час читання (200 слів/хв)', value: `${n(s.words / 200 / 60, 1)} год` },
    ],
    table: { columns: ['Слово', 'Разів'], rows: top.map(([w, c]) => [w, n(c)]) },
  };
}

// Рядок для перевірки, що обидва способи дали однакову статистику.
const statsChecksum = (s: TextStats) =>
  JSON.stringify([s.chars, s.charsNoSpaces, s.words, s.sentences, s.paragraphs, topWords(s.freq, 10)]);

const stats: Tool = {
  // Один потік: рахує статистику всього тексту одразу.
  single({ manuscript }) {
    const s = computeStats(manuscript!.text);
    return { view: statsView(s), checksumSource: statsChecksum(s) };
  },
  // Багато потоків: текст ділиться на N частин, кожен потік рахує свою, потім результати зливаються.
  async multi({ manuscript }, pool, threads) {
    const parts = splitIntoN(manuscript!.text, threads);
    const s = mergeStats(await pool.runAll('stats', parts.map((p) => p.text)));
    return { view: statsView(s), checksumSource: statsChecksum(s) };
  },
  // Багато потоків — від 10 000 знаків.
  choose: bySize(10_000),
};

/* ---------- typography autofix ---------- */

// Формує вигляд результату автовиправлення: скільки місць виправлено за кожним правилом.
function fixView(counts: FixCounts): ResultView {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    headline: `Виправлено ${n(total)} місць`,
    items: FIX_RULES.map((r) => ({ label: r.label, value: n(counts[r.id] ?? 0) })),
  };
}

const autofixTool: Tool = {
  // Один потік: виправляє весь текст одразу.
  single({ manuscript }) {
    const r = autofix(manuscript!.text);
    return { view: fixView(r.counts), newText: r.text, checksumSource: r.text };
  },
  // Багато потоків: кожен виправляє свою частину, потім частини склеюються.
  async multi({ manuscript }, pool, threads) {
    const results = await pool.runAll('autofix', splitIntoN(manuscript!.text, threads).map((p) => p.text));
    const text = results.map((r) => r.text).join('');
    return { view: fixView(mergeFixCounts(results.map((r) => r.counts))), newText: text, checksumSource: text };
  },
  // Багато потоків — від 50 000 знаків.
  choose: bySize(50_000),
};

/* ---------- find & replace ---------- */

// Перевіряє й читає параметри пошуку із запиту.
function replaceOptions(params: Record<string, unknown>): ReplaceOptions {
  const find = String(params.find ?? '');
  if (!find.trim()) throw new Error('Вкажіть, що шукати');
  if (find.includes('\n')) throw new Error('Пошуковий текст не може містити перенесення рядка');
  return { find, replace: String(params.replace ?? ''), matchCase: Boolean(params.matchCase), wholeWord: Boolean(params.wholeWord) };
}

// Формує вигляд результату заміни з прикладами.
function replaceView(o: ReplaceOptions, count: number, examples: string[]): ResultView {
  return {
    headline: count ? `Замінено ${n(count)} разів: «${o.find}» → «${o.replace}»` : `«${o.find}» не знайдено`,
    items: [
      { label: 'Знайдено й замінено', value: n(count) },
      { label: 'Враховувати регістр', value: o.matchCase ? 'так' : 'ні' },
      { label: 'Лише ціле слово', value: o.wholeWord ? 'так' : 'ні' },
    ],
    table: examples.length ? { columns: ['Приклади замін'], rows: examples.map((e) => [e]) } : undefined,
  };
}

const replace: Tool = {
  // Один потік: заміна в усьому тексті.
  single({ manuscript, params }) {
    const o = replaceOptions(params);
    const r = replaceInText(manuscript!.text, o);
    return { view: replaceView(o, r.count, r.examples), newText: r.text, checksumSource: r.text };
  },
  // Багато потоків: заміна в частинах паралельно, потім частини склеюються, а кількості замін додаються.
  async multi({ manuscript, params }, pool, threads) {
    const o = replaceOptions(params);
    const parts = splitIntoN(manuscript!.text, threads);
    const results = await pool.runAll('replace', parts.map((p) => ({ text: p.text, options: o })));
    const text = results.map((r) => r.text).join('');
    const count = results.reduce((a, r) => a + r.count, 0);
    return { view: replaceView(o, count, results.flatMap((r) => r.examples).slice(0, 5)), newText: text, checksumSource: text };
  },
  // Багато потоків — лише від 1 000 000 знаків: заміна надто швидка, щоб ділити менші тексти.
  choose: bySize(
    1_000_000,
    (chars) =>
      `Пошук і заміна — дуже швидка операція. Для тексту на ${n(chars)} знаків поділ між потоками й склеювання частин забирають більше часу, ніж сама заміна.`,
  ),
};

/* ---------- whole library ---------- */

// Ділить кожен рукопис бібліотеки на фрагменти й запам'ятовує, якому рукопису належить фрагмент.
function libraryParts(library: Manuscript[]) {
  return library.flatMap((m, mi) => splitText(m.text).map((part) => ({ mi, part })));
}

// Формує таблицю результатів по кожному рукопису бібліотеки.
function libraryView(library: Manuscript[], tagged: { mi: number }[], reports: ChapterReport[]): ResultView {
  const per = library.map((m, mi) => summarize(reports.filter((_, i) => tagged[i].mi === mi)));
  const total = per.reduce((a, s) => a + s.totalIssues, 0);
  return {
    headline: `Перевірено ${library.length} рукописів: знайдено ${n(total)} помилок`,
    items: [
      { label: 'Рукописів', value: n(library.length) },
      { label: 'Знаків загалом', value: n(library.reduce((a, m) => a + m.chars, 0)) },
      { label: 'Помилок загалом', value: n(total) },
    ],
    table: {
      columns: ['Рукопис', 'Знаків', 'Орфографія', 'Типографіка', 'Усього', 'На 1000 слів'],
      rows: library.map((m, i) => {
        const s = per[i];
        return [m.title, n(m.chars), n(s.counts.spelling), n(s.totalIssues - s.counts.spelling), n(s.totalIssues), n((s.totalIssues / Math.max(1, s.words)) * 1000, 1)];
      }),
    },
  };
}

const libraryProofread: Tool = {
  // Один потік: усі фрагменти всіх рукописів по черзі.
  single({ library }) {
    const tagged = libraryParts(library);
    const reports = tagged.map((t) => proofreadPart(t.part, dictionary));
    return { view: libraryView(library, tagged, reports), checksumSource: summarize(reports).checksum };
  },
  // Багато потоків: усі фрагменти всієї бібліотеки йдуть у спільну чергу пулу.
  async multi({ library }, pool) {
    const tagged = libraryParts(library);
    const reports = await pool.runAll('proofread', tagged.map((t) => t.part));
    return { view: libraryView(library, tagged, reports), checksumSource: summarize(reports).checksum };
  },
  // Багато потоків — від 100 000 знаків (сумарно по бібліотеці).
  choose: bySize(100_000),
};

export const tools: Record<ToolId, Tool> = {
  stats,
  proofread,
  autofix: autofixTool,
  replace,
  'library-proofread': libraryProofread,
};
