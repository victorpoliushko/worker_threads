// Manuscript statistics: characters, words, sentences, author's sheets, most frequent words.

export interface TextStats {
  chars: number;
  charsNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  /** Word → count (lower case, words of 4+ letters). */
  freq: Map<string, number>;
}

const WORD_RE = /[\p{L}ʼ'’]+/gu;

// Рахує знаки, слова, речення, абзаци й частоту слів (від 4 літер).
export function computeStats(text: string): TextStats {
  let words = 0;
  const freq = new Map<string, number>();
  WORD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WORD_RE.exec(text)) !== null) {
    words++;
    if (m[0].length >= 4) {
      const w = m[0].toLowerCase();
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  let spaces = 0;
  let sentences = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 10 || c === 9 || c === 13) spaces++;
    else if (c === 46 /* . */ || c === 33 /* ! */ || c === 63 /* ? */ || c === 0x2026 /* … */) {
      const next = text.charCodeAt(i + 1);
      if (next !== 46) sentences++; // "..." counts once
    }
  }
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length;
  return { chars: text.length, charsNoSpaces: text.length - spaces, words, sentences, paragraphs, freq };
}

// Складає статистику частин в одну загальну.
export function mergeStats(parts: TextStats[]): TextStats {
  const total: TextStats = { chars: 0, charsNoSpaces: 0, words: 0, sentences: 0, paragraphs: 0, freq: new Map<string, number>() };
  for (const p of parts) {
    total.chars += p.chars;
    total.charsNoSpaces += p.charsNoSpaces;
    total.words += p.words;
    total.sentences += p.sentences;
    total.paragraphs += p.paragraphs;
    for (const [w, c] of p.freq) total.freq.set(w, (total.freq.get(w) ?? 0) + c);
  }
  return total;
}

// N найчастіших слів (за однакової частоти — за алфавітом).
export function topWords(freq: Map<string, number>, n = 10): [string, number][] {
  return [...freq]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n);
}
