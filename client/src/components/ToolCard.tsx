import { useState } from 'react';
import type { ManuscriptInfo, RunMode, ToolInfo, ToolResponse } from '../../../shared/api.ts';
import { api } from '../lib/api';
import { RunSummary } from './RunSummary';

interface Props {
  tool: ToolInfo;
  manuscript: ManuscriptInfo | null;
  threads: number;
  busy: boolean;
  setBusy: (b: boolean) => void;
  onDone: (r: ToolResponse) => void;
}

export function ToolCard({ tool, manuscript, threads, busy, setBusy, onDone }: Props) {
  const [result, setResult] = useState<ToolResponse | null>(null);
  const [running, setRunning] = useState<RunMode | null>(null);
  const [error, setError] = useState('');
  const [params, setParams] = useState<Record<string, unknown>>(defaultParams(tool.id));

  const needsManuscript = tool.scope === 'manuscript';
  const disabled = busy || (needsManuscript && !manuscript);

  async function run(mode: RunMode) {
    setBusy(true);
    setRunning(mode);
    setError('');
    try {
      const r = await api.runTool(tool.id, needsManuscript ? manuscript!.id : null, mode, threads, params);
      setResult(r);
      onDone(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setRunning(null);
    setBusy(false);
  }

  const set = (k: string, v: unknown) => setParams((p) => ({ ...p, [k]: v }));

  return (
    <section className={`card tool ${tool.scope}`}>
      <h3 className="tool-title">{tool.title}</h3>
      <p className="tool-desc">{tool.description}</p>

      {tool.id === 'replace' && (
        <div className="form">
          <label>
            Знайти
            <input value={String(params.find)} onChange={(e) => set('find', e.target.value)} />
          </label>
          <label>
            Замінити на
            <input value={String(params.replace)} onChange={(e) => set('replace', e.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(params.wholeWord)} onChange={(e) => set('wholeWord', e.target.checked)} /> лише ціле слово
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(params.matchCase)} onChange={(e) => set('matchCase', e.target.checked)} /> враховувати регістр
          </label>
        </div>
      )}

      <div className="tool-actions">
        <button className="primary" disabled={disabled} onClick={() => run('auto')}>
          {running === 'auto' ? 'Виконується…' : 'Виконати'}
        </button>
        <button className="ghost" disabled={disabled} onClick={() => run('compare')}>
          {running === 'compare' ? 'Порівнюю…' : 'Порівняти обидва способи'}
        </button>
      </div>
      {needsManuscript && !manuscript && <p className="muted small">Оберіть рукопис у бібліотеці.</p>}
      {error && <p className="error">{error}</p>}

      {result && (
        <div className="tool-result">
          <RunSummary r={result} />
          <div className="headline">{result.result.headline}</div>
          <dl className="items">
            {result.result.items.map((i) => (
              <div key={i.label}>
                <dt>{i.label}</dt>
                <dd>{i.value}</dd>
              </div>
            ))}
          </dl>
          {result.result.table && result.result.table.rows.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {result.result.table.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.result.table.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <details className="how">
        <summary>Як це робиться двома способами</summary>
        <p>
          <b>Один потік:</b> {tool.single}
        </p>
        <p>
          <b>Багато потоків:</b> {tool.multi}
        </p>
      </details>
    </section>
  );
}

function defaultParams(id: string): Record<string, unknown> {
  if (id === 'replace') return { find: 'се', replace: 'це', wholeWord: true, matchCase: false };
  return {};
}

