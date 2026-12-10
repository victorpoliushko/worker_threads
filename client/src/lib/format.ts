const intl = new Map<number, Intl.NumberFormat>();
function num(x: number, digits: number): string {
  let f = intl.get(digits);
  if (!f) intl.set(digits, (f = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f.format(x);
}

/** Time in seconds, with enough decimals to see small numbers: 3,86 с · 0,546 с · 0,0012 с */
export function fmtSec(s: number): string {
  if (s >= 1) return `${num(s, 2)} с`;
  if (s >= 0.01) return `${num(s, 3)} с`;
  if (s >= 0.0001) return `${num(s, 4)} с`;
  return '< 0,0001 с';
}

export const fmtInt = (n: number) => num(n, 0);
export const fmtRatio = (r: number) => num(r, 1);
