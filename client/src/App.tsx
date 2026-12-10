import { useCallback, useEffect, useRef, useState } from 'react';
import { TOOLS, type ManuscriptInfo, type ToolResponse } from '../../shared/api.ts';
import { History, type HistoryEntry } from './components/History';
import { HowItWorks } from './components/HowItWorks';
import { Library, VersionTag } from './components/Library';
import { ToolCard } from './components/ToolCard';
import { api, type ServerInfo } from './lib/api';
import { fmtInt } from './lib/format';

export default function App() {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [offline, setOffline] = useState(false);
  const [threads, setThreads] = useState(8);
  const [library, setLibrary] = useState<ManuscriptInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const nextId = useRef(1);

  const refreshLibrary = useCallback(async () => {
    const list = await api.list();
    setLibrary(list);
    setSelectedId((id) => (id && list.some((m) => m.id === id) ? id : (list[0]?.id ?? null)));
  }, []);

  useEffect(() => {
    api
      .info()
      .then((i) => {
        setInfo(i);
        setThreads(i.defaultThreads);
        return refreshLibrary();
      })
      .catch(() => setOffline(true));
  }, [refreshLibrary]);

  const selected = library.find((m) => m.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return setPreview('');
    api.preview(selected.id).then((p) => setPreview(p.text));
  }, [selected?.id, selected?.chars, selected?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  function onToolDone(r: ToolResponse) {
    const title = r.manuscriptId ? (library.find((m) => m.id === r.manuscriptId)?.title ?? '') : 'Уся бібліотека';
    setHistory((h) => [...h, { id: nextId.current++, at: new Date(), manuscriptTitle: title, response: r }]);
    if (r.manuscript) setLibrary((list) => list.map((m) => (m.id === r.manuscript!.id ? r.manuscript! : m)));
  }

  async function restore(to: 'original' | 'training') {
    if (!selected) return;
    const m = await api.restore(selected.id, to);
    setLibrary((list) => list.map((x) => (x.id === m.id ? m : x)));
  }

  return (
    <div className="page">
      <header className="masthead">
        <div>
          <div className="kicker">Видавництво · робочий стіл редактора</div>
          <h1>Редакторський стіл</h1>
          <p className="lede">
            Завантажте рукопис або відкрийте класику з бібліотеки й виконайте потрібну дію: статистика, коректура, виправлення, заміна. Кожна
            дія може виконуватися <b>в одному потоці</b> або <b>в кількох потоках паралельно</b>. Програма обирає
            швидший спосіб і показує, скільки секунд це зайняло.
          </p>
        </div>
        <div className="settings">
          <label>
            Потоків для паралельної роботи
            <span className="threads">
              <input type="range" min={2} max={info?.cpus ?? 8} value={threads} disabled={busy} onChange={(e) => setThreads(+e.target.value)} />
              <b>{threads}</b>
            </span>
          </label>
          {info && (
            <div className="muted small">
              Сервер: {info.cpus} ядер · {info.cpuModel}
            </div>
          )}
        </div>
      </header>

      {offline && <div className="card error">Сервер недоступний. Запустіть його командою npm run dev і оновіть сторінку.</div>}

      <div className="layout">
        <aside>
          <Library items={library} selectedId={selectedId} onSelect={setSelectedId} onChanged={refreshLibrary} busy={busy} />
        </aside>

        <main>
          {selected ? (
            <section className="card manuscript">
              <div className="row-between">
                <div>
                  <h2>{selected.title}</h2>
                  <div className="muted">
                    {selected.author} · {fmtInt(selected.chars)} знаків
                    <VersionTag m={selected} />
                  </div>
                  {selected.sourceNote && <div className="muted small">{selected.sourceNote}</div>}
                </div>
                <div className="manuscript-actions">
                  <a className="ghost button" href={api.downloadUrl(selected.id)}>
                    ⬇ Завантажити .txt
                  </a>
                  {selected.version !== 'original' && (
                    <button className="ghost" onClick={() => restore('original')} disabled={busy}>
                      ↺ {selected.source === 'demo' ? 'Оригінал без помилок' : 'Повернути оригінал'}
                    </button>
                  )}
                  {selected.trainingMistakes > 0 && selected.version !== 'training' && (
                    <button className="ghost" onClick={() => restore('training')} disabled={busy}>
                      ✎ Навчальна копія з помилками
                    </button>
                  )}
                </div>
              </div>
              {selected.version === 'training' && (
                <p className="training-note">
                  Це <b>навчальна копія</b>: у справжній текст книги навмисно внесено {fmtInt(selected.trainingMistakes)}{' '}
                  помилок (друкарські помилки, дефіси замість тире, прямі лапки тощо), щоб було що знайти коректурою.
                </p>
              )}
              <pre className="preview">{preview}</pre>
            </section>
          ) : (
            <section className="card">
              <p className="muted">Завантажте рукопис або додайте демо-рукописи.</p>
            </section>
          )}

          <div className="tools">
            {TOOLS.map((t) => (
              <ToolCard key={t.id} tool={t} manuscript={selected} threads={threads} busy={busy} setBusy={setBusy} onDone={onToolDone} />
            ))}
          </div>

          <History entries={history} onClear={() => setHistory([])} />
          <HowItWorks />
        </main>
      </div>
    </div>
  );
}
