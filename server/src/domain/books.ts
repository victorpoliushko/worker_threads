// The demo library: real Ukrainian classics (public domain), stored as plain text in server/data/books.
// Texts come from Ukrainian Wikisource (uk.wikisource.org), see server/data/books/README.md.

import { readFileSync } from 'node:fs';

export interface Book {
  file: string;
  title: string;
  author: string;
  /** Where the text comes from — shown in the interface. */
  source: string;
  /** Seed for the deliberate typos of the proofreading training copy (same seed → same typos). */
  seed: number;
}

export const BOOKS: Book[] = [
  {
    file: 'intermezzo.txt',
    title: '«Intermezzo»',
    author: 'Михайло Коцюбинський',
    source: 'Новела, 1908. Текст: Коцюбинський М. Твори, т. 2 (1955), Вікіджерела.',
    seed: 7,
  },
  {
    file: 'tini.txt',
    title: '«Тіні забутих предків»',
    author: 'Михайло Коцюбинський',
    source: 'Повість, 1911. Текст: Коцюбинський М. Твори, т. 2 (1955), Вікіджерела.',
    seed: 9,
  },
  {
    file: 'zakhar-berkut.txt',
    title: '«Захар Беркут»',
    author: 'Іван Франко',
    source: 'Повість, 1883. Текст: Франко І. Твори, т. 13 (1956–1962), Вікіджерела.',
    seed: 11,
  },
  {
    file: 'franko-prose.txt',
    title: 'Повісті та оповідання (78 творів)',
    author: 'Іван Франко',
    source: 'Від «Вугляра» до «Борислав сміється». Текст: Франко І. Твори (1956–1962), т. 1, 2, 4, 5, 6, 10, Вікіджерела.',
    seed: 42,
  },
];

const DATA_DIR = new URL('../../data/books/', import.meta.url);
const cache = new Map<string, string>();

/** Оригінальний текст книжки, як його опубліковано (читається з диска один раз і кешується). */
export function readBook(file: string): string {
  let text = cache.get(file);
  if (text == null) {
    text = readFileSync(new URL(file, DATA_DIR), 'utf8').replace(/\r\n?/g, '\n');
    cache.set(file, text);
  }
  return text;
}
