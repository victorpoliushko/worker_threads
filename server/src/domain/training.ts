// "Proofreading training copy": a real book with deliberately inserted mistakes, like an exercise
// for a junior proofreader. The same seed always gives the same mistakes, so results are repeatable.

const ALPHABET = 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя';

/** Простий генератор псевдовипадкових чисел із seed (mulberry32): однаковий seed — однакова послідовність. */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Одна друкарська помилка: неправильна, зайва, пропущена або переставлена літера. Ніколи не дає справжнього слова. */
function makeTypo(word: string, rnd: () => number, known: Set<string>): string | null {
  for (let attempt = 0; attempt < 10; attempt++) {
    const chars = [...word];
    const pos = 1 + Math.floor(rnd() * (chars.length - 1)); // keep the first letter, as real typos usually do
    const op = rnd();
    const letter = ALPHABET[Math.floor(rnd() * ALPHABET.length)];
    if (op < 0.4) chars[pos] = letter; // substitution
    else if (op < 0.7) chars.splice(pos, 0, letter); // insertion
    else if (op < 0.85) chars.splice(pos, 1); // deletion
    else if (pos < chars.length - 1) [chars[pos], chars[pos + 1]] = [chars[pos + 1], chars[pos]]; // swap
    const typo = chars.join('');
    if (typo !== word && !known.has(typo.toLowerCase())) return typo;
  }
  return null;
}

export interface TrainingCopy {
  text: string;
  spelling: number;
  typography: number;
}

/**
 * Вставляє приблизно одну орфографічну помилку на `wordsPerTypo` слів і трохи типографічних:
 * дефіс замість тире, прямі лапки, "..." замість "…", подвійні пробіли.
 */
export function makeTrainingCopy(original: string, seed: number, known: Set<string>, wordsPerTypo = 300): TrainingCopy {
  const rnd = createRandom(seed);
  let spelling = 0;
  let typography = 0;

  let text = original.replace(/\p{L}{5,}/gu, (w) => {
    if (rnd() >= 1 / wordsPerTypo) return w;
    const typo = makeTypo(w, rnd, known);
    if (typo) spelling++;
    return typo ?? w;
  });

  text = text
    .replace(/ — /g, (m) => (rnd() < 0.08 ? (typography++, ' - ') : m))
    .replace(/«([^«»\n]{1,60})»/g, (m, inner: string) => (rnd() < 0.1 ? (typography++, `"${inner}"`) : m))
    .replace(/…/g, (m) => (rnd() < 0.15 ? (typography++, '...') : m))
    .replace(/(\p{L}) (\p{L})/gu, (m, a: string, b: string) => (rnd() < 0.0015 ? (typography++, `${a}  ${b}`) : m));

  return { text, spelling, typography };
}
