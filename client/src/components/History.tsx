import { methodLabel, TOOLS, type ToolResponse } from '../../../shared/api.ts';
import { fmtSec } from '../lib/format';

export interface HistoryEntry {
  id: number;
  at: Date;
  manuscriptTitle: string;
  response: ToolResponse;
}

export function History({ entries, onClear }: { entries: HistoryEntry[]; onClear: () => void }) {
  return (
    <section className="card">
      <div className="row-between">
        <h2>Журнал роботи</h2>
        {entries.length > 0 && (
          <button className="ghost" onClick={onClear}>
            Очистити
          </button>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="muted">Тут з’являтиметься кожна виконана дія: що, з яким рукописом, яким способом і за скільки секунд.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Час</th>
                <th>Дія</th>
                <th>Рукопис</th>
                <th>Один потік</th>
                <th>Багато потоків</th>
                <th>Використано</th>
              </tr>
            </thead>
            <tbody>
              {[...entries].reverse().map((e) => {
                const r = e.response;
                const single = r.runs.find((x) => x.method === 'single');
                const multi = r.runs.find((x) => x.method === 'multi');
                const best = r.runs.length === 2 ? (single!.seconds <= multi!.seconds ? 'single' : 'multi') : r.runs[0].method;
                return (
                  <tr key={e.id}>
                    <td className="muted">{e.at.toLocaleTimeString('uk-UA')}</td>
                    <td>{TOOLS.find((t) => t.id === r.tool)?.title}</td>
                    <td>{e.manuscriptTitle}</td>
                    <td className={`num ${best === 'single' ? 'best' : ''}`}>{single ? fmtSec(single.seconds) : '—'}</td>
                    <td className={`num ${best === 'multi' ? 'best' : ''}`}>{multi ? fmtSec(multi.seconds) : '—'}</td>
                    <td>
                      {r.runs.length === 2 ? (
                        <span className="muted">порівняння</span>
                      ) : (
                        <span className={`method-chip ${r.runs[0].method}`}>{methodLabel(r.runs[0].method, r.runs[0].threads)}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
