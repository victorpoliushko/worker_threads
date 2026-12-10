import { useRef, useState } from 'react';
import type { ManuscriptInfo } from '../../../shared/api.ts';
import { api, readTextFile } from '../lib/api';
import { fmtInt } from '../lib/format';

interface Props {
  items: ManuscriptInfo[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => void;
  busy: boolean;
}

export function Library({ items, selectedId, onSelect, onChanged, busy }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    setUploading(true);
    try {
      let last: ManuscriptInfo | null = null;
      for (const f of Array.from(files)) {
        const text = await readTextFile(f);
        last = await api.upload(f.name.replace(/\.txt$/i, ''), text);
      }
      onChanged();
      if (last) onSelect(last.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function remove(m: ManuscriptInfo) {
    if (!confirm(`Видалити «${m.title}» з бібліотеки?`)) return;
    await api.remove(m.id);
    onChanged();
  }

  return (
    <section className="card library">
      <h2>Бібліотека рукописів</h2>
      <ul className="books">
        {items.map((m) => (
          <li key={m.id} className={m.id === selectedId ? 'active' : ''}>
            <button className="book" onClick={() => onSelect(m.id)} disabled={busy}>
              <span className="book-title">{m.title}</span>
              <span className="book-meta">
                {m.author} · {fmtInt(m.chars)} знаків
              </span>
              <span className="tags">
                <span className={`tag ${m.source}`}>{m.source === 'demo' ? 'демо' : 'ваш файл'}</span>
                <VersionTag m={m} />
              </span>
            </button>
            <button className="icon" title="Видалити" onClick={() => remove(m)} disabled={busy}>
              ×
            </button>
          </li>
        ))}
        {items.length === 0 && <li className="empty">Бібліотека порожня</li>}
      </ul>
      <input ref={fileRef} type="file" accept=".txt,text/plain" multiple hidden onChange={(e) => upload(e.target.files)} />
      <div className="library-actions">
        <button className="primary" onClick={() => fileRef.current?.click()} disabled={busy || uploading}>
          {uploading ? 'Завантаження…' : '+ Завантажити .txt'}
        </button>
        <button
          className="ghost"
          onClick={async () => {
            await api.loadDemos();
            onChanged();
          }}
          disabled={busy}
        >
          Додати демо-рукописи
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

export function VersionTag({ m }: { m: ManuscriptInfo }) {
  if (m.version === 'training') return <span className="tag training">навчальна копія</span>;
  if (m.version === 'edited') return <span className="tag modified">змінено</span>;
  return m.source === 'demo' ? <span className="tag original">оригінал</span> : null;
}
