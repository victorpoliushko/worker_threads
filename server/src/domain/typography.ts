// Automatic typography fixes, as a typesetter would do before printing.

export interface FixRule {
  id: string;
  label: string;
  find: RegExp;
  replace: string;
}

export const FIX_RULES: FixRule[] = [
  { id: 'ellipsis', label: 'Три крапки → «…»', find: /\.\.\./g, replace: '…' },
  { id: 'quotes', label: 'Прямі лапки → «ялинки»', find: /"([^"\n]*)"/g, replace: '«$1»' },
  { id: 'dash', label: 'Дефіс між словами → тире', find: / - /g, replace: ' — ' },
  { id: 'double-space', label: 'Подвійні пробіли', find: / {2,}/g, replace: ' ' },
  { id: 'space-before', label: 'Пробіл перед розділовим знаком', find: / +([,.;:!?])/g, replace: '$1' },
  { id: 'space-after', label: 'Пропущений пробіл після знака', find: /([,;:])(?=\p{L})|([.…])(?=\p{Lu})/gu, replace: '$1$2 ' },
];

export type FixCounts = Record<string, number>;

// Застосовує всі правила по черзі й рахує, скільки виправлень зробило кожне.
export function autofix(text: string): { text: string; counts: FixCounts } {
  const counts: FixCounts = {};
  let out = text;
  for (const rule of FIX_RULES) {
    let n = 0;
    out = out.replace(rule.find, (...args) => {
      n++;
      const groups = args.slice(1, -2) as (string | undefined)[];
      return rule.replace.replace(/\$(\d)/g, (_, i) => groups[Number(i) - 1] ?? '');
    });
    counts[rule.id] = n;
  }
  return { text: out, counts };
}

// Складає лічильники виправлень з усіх частин.
export function mergeFixCounts(parts: FixCounts[]): FixCounts {
  const total: FixCounts = {};
  for (const p of parts) for (const k in p) total[k] = (total[k] ?? 0) + p[k];
  return total;
}
