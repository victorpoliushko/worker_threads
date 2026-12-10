// Shows how long the job took and which method was used (or both, when comparing).

import { methodLabel, type ToolResponse } from '../../../shared/api.ts';
import { fmtRatio, fmtSec } from '../lib/format';

export function RunSummary({ r }: { r: ToolResponse }) {
  if (r.runs.length === 1) {
    const run = r.runs[0];
    return (
      <div className={`run-summary ${run.method}`}>
        <div className="done">
          Готово за <b>{fmtSec(run.seconds)}</b>
        </div>
        <div className="method">
          Спосіб: <span className={`method-chip ${run.method}`}>{methodLabel(run.method, run.threads)}</span>
          {run.method === r.auto.method ? <span className="muted"> (обрано автоматично)</span> : <span className="muted"> (обрано вручну)</span>}
        </div>
        {run.method === r.auto.method && <p className="why">{r.auto.reason}</p>}
      </div>
    );
  }

  const [a, b] = r.runs;
  const faster = a.seconds <= b.seconds ? a : b;
  const slower = faster === a ? b : a;
  const max = Math.max(a.seconds, b.seconds);
  const ratio = slower.seconds / Math.max(faster.seconds, 1e-9);
  const autoRight = r.auto.method === faster.method || ratio < 1.15;

  return (
    <div className="run-summary compare">
      {r.runs.map((run) => (
        <div key={run.method} className={`bar-row ${run === faster ? 'winner' : ''}`}>
          <span className={`method-chip ${run.method}`}>{methodLabel(run.method, run.threads)}</span>
          <span className="bar">
            <span className={run.method} style={{ width: `${Math.max(1.5, (run.seconds / max) * 100)}%` }} />
          </span>
          <b className="sec">{fmtSec(run.seconds)}</b>
        </div>
      ))}
      <div className="compare-verdict">
        {ratio < 1.15 ? (
          <>Обидва способи практично однаково швидкі.</>
        ) : (
          <>
            Швидше: <b>{faster.method === 'single' ? 'один потік' : 'багато потоків'}</b>, у {fmtRatio(ratio)} раза.
          </>
        )}{' '}
        {r.sameResult === true && <span className="ok">Результати однакові ✔</span>}
        {r.sameResult === false && <span className="bad">Результати різні ✘</span>}
      </div>
      <p className="why">
        Автоматичний вибір: <b>{r.auto.method === 'single' ? 'один потік' : 'багато потоків'}</b>
        {autoRight ? ' ✔' : ''}. {r.auto.reason}
      </p>
    </div>
  );
}
