// Types and texts shared by the server and the React client.

export type Method = 'single' | 'multi';
/** auto = the app picks the method; compare = run both ways; single/multi = force one. */
export type RunMode = 'auto' | 'compare' | Method;

export type ToolId = 'stats' | 'proofread' | 'autofix' | 'replace' | 'library-proofread';

export interface ManuscriptInfo {
  id: string;
  title: string;
  author: string;
  chars: number;
  source: 'demo' | 'upload';
  /** Where a demo book comes from (edition, Wikisource). */
  sourceNote?: string;
  /**
   * original — the text as published (or as uploaded);
   * training — a demo book with deliberately inserted mistakes, for proofreading practice;
   * edited   — changed by a tool (autofix / replace).
   */
  version: 'original' | 'training' | 'edited';
  /** How many mistakes the training copy contains (0 for uploads). */
  trainingMistakes: number;
}

export interface Run {
  method: Method;
  threads: number;
  seconds: number;
}

export interface ResultView {
  headline: string;
  items: { label: string; value: string }[];
  table?: { columns: string[]; rows: string[][] };
}

export interface ToolResponse {
  tool: ToolId;
  manuscriptId: string | null;
  /** What the app chooses automatically for this job, and why (plain language). */
  auto: { method: Method; reason: string };
  /** One run (auto / forced) or two runs (compare). */
  runs: Run[];
  /** For compare: do both ways give exactly the same result? */
  sameResult: boolean | null;
  result: ResultView;
  /** Updated manuscript, if the tool changed the text. */
  manuscript?: ManuscriptInfo;
}

export interface ToolInfo {
  id: ToolId;
  title: string;
  description: string;
  /** How the work is done in one thread / many threads — plain words. */
  single: string;
  multi: string;
  scope: 'manuscript' | 'library';
  changesText: boolean;
}

export const TOOLS: ToolInfo[] = [
  {
    id: 'stats',
    title: 'Статистика рукопису',
    description: 'Кількість знаків, слів і речень, обсяг в авторських аркушах, час читання, найчастіші слова.',
    single: 'Один потік рахує весь текст від початку до кінця.',
    multi: 'Текст ділиться на частини. Кожен потік рахує свою частину, потім результати додаються.',
    scope: 'manuscript',
    changesText: false,
  },
  {
    id: 'proofread',
    title: 'Коректура',
    description: 'Пошук орфографічних помилок (з варіантами виправлення) і типографічних огріхів: пробіли, лапки, тире, повтори слів.',
    single: 'Один потік перевіряє фрагменти тексту по черзі.',
    multi: 'Фрагменти розподіляються між потоками, які перевіряють їх одночасно.',
    scope: 'manuscript',
    changesText: false,
  },
  {
    id: 'autofix',
    title: 'Автовиправлення типографіки',
    description: 'Замінює прямі лапки на «ялинки», дефіс між словами на тире, «...» на «…», прибирає зайві пробіли.',
    single: 'Один потік проходить увесь текст і виправляє його.',
    multi: 'Кожен потік виправляє свою частину тексту, потім частини склеюються.',
    scope: 'manuscript',
    changesText: true,
  },
  {
    id: 'replace',
    title: 'Знайти й замінити',
    description: 'Замінює слово чи фразу в усьому рукописі (наприклад, ім’я героя чи застарілий термін).',
    single: 'Один потік шукає й замінює в усьому тексті.',
    multi: 'Текст ділиться між потоками, кожен замінює у своїй частині, потім частини склеюються.',
    scope: 'manuscript',
    changesText: true,
  },
  {
    id: 'library-proofread',
    title: 'Перевірити всю бібліотеку',
    description: 'Коректура всіх рукописів бібліотеки одразу і зведена таблиця помилок по кожному.',
    single: 'Один потік перевіряє рукописи один за одним.',
    multi: 'Фрагменти всіх рукописів розподіляються між потоками, які працюють одночасно.',
    scope: 'library',
    changesText: false,
  },
];

export function methodLabel(method: Method, threads: number): string {
  return method === 'single' ? 'Один потік' : `${threads} потоків паралельно`;
}
