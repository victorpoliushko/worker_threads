// The manuscript library, kept in server memory.

import type { ManuscriptInfo } from '../../shared/api.ts';
import { BOOKS, readBook } from './domain/books.ts';
import { buildDictionary } from './domain/proofreader.ts';
import { makeTrainingCopy } from './domain/training.ts';

export interface Manuscript extends ManuscriptInfo {
  text: string;
  /** The text as published / uploaded. */
  original: string;
  /** Demo books only: the copy with deliberate mistakes. */
  training?: string;
}

const store = new Map<string, Manuscript>();
let seq = 1;

// Дані про рукопис без самих текстів (для відповіді клієнту).
export function info(m: Manuscript): ManuscriptInfo {
  const { text: _t, original: _o, training: _tr, ...rest } = m;
  return rest;
}

// Додає рукопис у бібліотеку: нормалізує перенесення рядків і видає новий id.
export function addManuscript(title: string, author: string, text: string, source: 'demo' | 'upload'): Manuscript {
  const clean = text.replace(/\r\n?/g, '\n');
  const m: Manuscript = {
    id: String(seq++),
    title,
    author,
    text: clean,
    original: clean,
    chars: clean.length,
    source,
    version: 'original',
    trainingMistakes: 0,
  };
  store.set(m.id, m);
  return m;
}

/** Додає демо-книжки, яких ще немає. Кожна починається як навчальна копія з помилками. */
export function loadDemos() {
  const known = buildDictionary().words;
  for (const book of BOOKS) {
    if ([...store.values()].some((m) => m.source === 'demo' && m.title === book.title)) continue;
    const m = addManuscript(book.title, book.author, readBook(book.file), 'demo');
    const copy = makeTrainingCopy(m.original, book.seed, known);
    m.training = copy.text;
    m.trainingMistakes = copy.spelling + copy.typography;
    m.sourceNote = book.source;
    updateText(m, copy.text);
  }
}

// Список рукописів без текстів.
export const listManuscripts = () => [...store.values()].map(info);
// Рукопис за id.
export const getManuscript = (id: string) => store.get(id);
// Усі рукописи разом із текстами.
export const allManuscripts = () => [...store.values()];

// Замінює текст рукопису й оновлює кількість знаків та версію (оригінал / навчальна / змінена).
export function updateText(m: Manuscript, text: string) {
  m.text = text;
  m.chars = text.length;
  m.version = text === m.original ? 'original' : text === m.training ? 'training' : 'edited';
}

/** Повертає опублікований текст або (для демо-книжок) навчальну копію з помилками. */
export function restore(m: Manuscript, to: 'original' | 'training') {
  updateText(m, to === 'training' && m.training != null ? m.training : m.original);
}

// Видаляє рукопис.
export const removeManuscript = (id: string) => store.delete(id);
