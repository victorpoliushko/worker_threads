// Find & replace across the whole manuscript.

export interface ReplaceOptions {
  find: string;
  replace: string;
  matchCase: boolean;
  wholeWord: boolean;
}

// Будує регулярний вираз для пошуку: екранує спецсимволи, враховує «ціле слово» та регістр.
function buildRegex(o: ReplaceOptions): RegExp {
  const escaped = o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const body = o.wholeWord ? `(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])` : escaped;
  return new RegExp(body, o.matchCase ? 'gu' : 'giu');
}

// Замінює всі збіги в тексті; повертає новий текст, кількість замін і до 5 прикладів.
export function replaceInText(text: string, o: ReplaceOptions): { text: string; count: number; examples: string[] } {
  if (!o.find) return { text, count: 0, examples: [] };
  const re = buildRegex(o);
  let count = 0;
  const examples: string[] = [];
  const out = text.replace(re, (match, offset: number) => {
    count++;
    if (examples.length < 5) {
      const before = text.slice(Math.max(0, offset - 30), offset).replace(/\s+/g, ' ');
      const after = text.slice(offset + match.length, offset + match.length + 30).replace(/\s+/g, ' ');
      const to = !o.matchCase && match[0] !== match[0].toLowerCase() && o.replace ? o.replace[0].toUpperCase() + o.replace.slice(1) : o.replace;
      examples.push(`…${before}[${match} → ${to}]${after}…`);
    }
    // Without "match case", keep a capital letter: «Друкарня» → «Типографія».
    if (!o.matchCase && match[0] !== match[0].toLowerCase() && o.replace) {
      return o.replace[0].toUpperCase() + o.replace.slice(1);
    }
    return o.replace;
  });
  return { text: out, count, examples };
}
