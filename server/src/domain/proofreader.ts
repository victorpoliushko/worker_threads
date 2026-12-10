// Proofreading engine: a pure, CPU-bound function.
// It is deliberately written as plain synchronous code: the same function is executed
//   * on the Node.js event-loop thread (single-threaded mode),
//   * inside worker_threads (multi-threaded mode).
// Only WHERE it runs changes — that is the whole point of the comparison.

import { BOOKS, readBook } from './books.ts';
import {
  ISSUE_TYPES,
  type Chapter,
  type ChapterReport,
  type Issue,
  type IssueCounts,
  type IssueType,
  type ProofSummary,
} from './types.ts';


export interface Dictionary {
  words: Set<string>;
  /** Dictionary words grouped by length, most frequent first (so common words win ties). */
  byLength: string[][];
}

export const WORD_RE = /[\p{L}ʼ'’]+/gu;

let cached: Dictionary | null = null;

/**
 * Словник для перевірки орфографії: усі словоформи з оригінальних (опублікованих) демо-книжок.
 * Будується один раз на потік при першому використанні (кожен worker має власну копію у своїй пам'яті).
 */
export function buildDictionary(): Dictionary {
  if (cached) return cached;
  const freq = new Map<string, number>();
  for (const book of BOOKS) {
    for (const m of readBook(book.file).matchAll(WORD_RE)) {
      const w = m[0].toLowerCase();
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const byLength: string[][] = [];
  for (const w of [...freq.keys()].sort((a, b) => freq.get(b)! - freq.get(a)! || (a < b ? -1 : 1))) {
    (byLength[w.length] ??= []).push(w);
  }
  return (cached = { words: new Set(freq.keys()), byLength });
}

// Лічильники помилок усіх типів, заповнені нулями.
export function emptyCounts(): IssueCounts {
  return Object.fromEntries(ISSUE_TYPES.map((t) => [t, 0])) as IssueCounts;
}

// Damerau–Levenshtein (optimal string alignment) distance, but gives up as soon as it is clearly
// larger than `max` (then returns max + 1). Rows are reused to avoid allocations.
let rowA = new Uint16Array(64);
let rowB = new Uint16Array(64);
let rowC = new Uint16Array(64);

// Відстань редагування між словами (вставка, видалення, заміна, перестановка); якщо більше за `max`, повертає max + 1.
function editDistance(a: string, b: string, max: number): number {
  const n = a.length;
  const m = b.length;
  if (rowA.length <= m) {
    rowA = new Uint16Array(m + 1);
    rowB = new Uint16Array(m + 1);
    rowC = new Uint16Array(m + 1);
  }
  let prev2 = rowA; // i-2
  let prev = rowB; // i-1
  let cur = rowC; // i
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let v = prev[j] + 1;
      if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
      if (prev[j - 1] + cost < v) v = prev[j - 1] + cost;
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb && prev2[j - 2] + 1 < v) {
        v = prev2[j - 2] + 1;
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2;
    prev2 = prev;
    prev = cur;
    cur = t;
  }
  return prev[m];
}

/**
 * Варіанти виправлення: невідоме слово порівнюється з кожним словом словника схожої довжини
 * (десятки тисяч слів), і пропонуються 3 найближчі. Це найважча для процесора частина.
 */
function suggest(word: string, dict: Dictionary): string {
  const found: { w: string; d: number }[] = [];
  for (const len of [word.length, word.length - 1, word.length + 1, word.length - 2, word.length + 2]) {
    for (const candidate of dict.byLength[len] ?? []) {
      const d = editDistance(word, candidate, 2);
      if (d <= 2) found.push({ w: candidate, d });
    }
  }
  if (!found.length) return '—';
  // closest first; among equally close ones — the most frequent (stable sort keeps the frequency order of each length)
  found.sort((x, y) => x.d - y.d);
  return found
    .slice(0, 3)
    .map((x) => x.w)
    .join(', ');
}

// Уривок тексту навколо помилки (±18 знаків) для показу користувачу.
function excerpt(text: string, offset: number, length: number): string {
  const start = Math.max(0, offset - 18);
  const end = Math.min(text.length, offset + length + 18);
  return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\n/g, ' ⏎ ') + (end < text.length ? '…' : '');
}

interface Rule {
  type: IssueType;
  regex: RegExp;
  suggestion: (m: RegExpExecArray) => string;
}

const RULES: Rule[] = [
  { type: 'double-space', regex: / {2,}/g, suggestion: () => 'один пробіл' },
  { type: 'space-before-punct', regex: / +[,.;:!?]/g, suggestion: (m) => m[0].trim() },
  { type: 'missing-space-after-punct', regex: /[,;:](?=\p{L})|\.(?=\p{Lu})/gu, suggestion: (m) => m[0] + ' ' },
  { type: 'hyphen-dash', regex: / - /g, suggestion: () => ' — ' },
  { type: 'straight-quotes', regex: /"([^"\n]*)"/g, suggestion: (m) => `«${m[1]}»` },
  { type: 'ellipsis', regex: /\.\.\./g, suggestion: () => '…' },
  {
    type: 'repeated-word',
    regex: /(?<!\p{L})(\p{L}+)\s+\1(?!\p{L})/giu,
    suggestion: (m) => m[1],
  },
];

// Перевіряє один фрагмент: спершу типографічні правила, потім орфографію; повертає лічильники й приклади.
export function proofreadChapter(chapter: Chapter, dict: Dictionary): ChapterReport {
  const { text } = chapter;
  const counts = emptyCounts();
  const samples: Issue[] = [];

  // Враховує помилку; перший приклад кожного типу зберігається.
  const add = (type: IssueType, offset: number, length: number, suggestion: string) => {
    counts[type]++;
    if (counts[type] === 1) {
      // keep the first example of every error type in this chapter
      samples.push({ type, chapter: chapter.index, offset, excerpt: excerpt(text, offset, length), suggestion });
    }
  };

  // 1. Typography rules (cheap, regex based)
  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.regex.exec(text)) !== null) add(rule.type, m.index, m[0].length, rule.suggestion(m));
  }

  // 2. Spelling (expensive: every unknown word is compared with the whole dictionary)
  let words = 0;
  WORD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WORD_RE.exec(text)) !== null) {
    words++;
    const w = m[0].toLowerCase();
    if (!dict.words.has(w)) {
      const s = suggest(w, dict);
      const capital = m[0][0] !== w[0]; // keep a capital letter: «Максис» → «Максим»
      add('spelling', m.index, m[0].length, capital ? s.replace(/(^|, )(\p{L})/gu, (_, p, c: string) => p + c.toUpperCase()) : s);
    }
  }

  return { chapter: chapter.index, words, chars: text.length, counts, samples };
}

// Швидкий хеш FNV-1a рядка — контрольна сума для порівняння результатів.
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Зливає звіти фрагментів в один (крок «reduce» — завжди в головному потоці). */
export function summarize(reports: ChapterReport[]): ProofSummary {
  const sorted = [...reports].sort((a, b) => a.chapter - b.chapter);
  const counts = emptyCounts();
  let words = 0;
  let chars = 0;
  const samples: Issue[] = [];
  for (const r of sorted) {
    words += r.words;
    chars += r.chars;
    for (const t of ISSUE_TYPES) counts[t] += r.counts[t];
    if (samples.length < 80) samples.push(...r.samples);
  }
  const totalIssues = ISSUE_TYPES.reduce((s, t) => s + counts[t], 0);
  const checksum = fnv1a(sorted.map((r) => `${r.chapter}:${ISSUE_TYPES.map((t) => r.counts[t]).join(',')}`).join('|'));
  return { chapters: sorted.length, words, chars, counts, totalIssues, samples: samples.slice(0, 80), checksum };
}
