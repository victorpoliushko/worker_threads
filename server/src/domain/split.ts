// Splitting a manuscript into parts at paragraph boundaries, so the parts can be processed
// independently (by one thread one after another, or by several threads at the same time).

export interface TextPart {
  index: number;
  /** Position of the part in the whole text. */
  offset: number;
  text: string;
}

/** Ділить текст на частини приблизно по `targetSize` знаків (по межі абзацу). Склеєні частини дають точно вихідний текст. */
export function splitText(text: string, targetSize = 60_000): TextPart[] {
  const parts: TextPart[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + targetSize);
    if (end < text.length) {
      const para = text.indexOf('\n\n', end);
      end = para === -1 ? text.length : para + 2; // cut right after a blank line
    }
    parts.push({ index: parts.length, offset: start, text: text.slice(start, end) });
    start = end;
  }
  if (parts.length === 0) parts.push({ index: 0, offset: 0, text: '' });
  return parts;
}

/** Ділить текст на `n` (або менше) частин — по одній на потік. */
export function splitIntoN(text: string, n: number): TextPart[] {
  return splitText(text, Math.max(1, Math.ceil(text.length / n)));
}
