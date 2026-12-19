import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { Card, toast } from '../components/ui';
import { addNote, notes, removeNote, updateNote } from '../lib/model';
import { useStore } from '../lib/store';
import { MONTHS_SHORT } from '../lib/date';

function when(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `idag ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}

export function Notes() {
  useStore();
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const all = notes();
  const shown = q.trim()
    ? all.filter(([, n]) => (n.title + ' ' + n.body).toLowerCase().includes(q.trim().toLowerCase()))
    : all;
  const current = openId && all.find(([id]) => id === openId) ? openId : null;
  const desktop = typeof window !== 'undefined' && window.innerWidth >= 760;
  const active = current ?? (desktop ? shown[0]?.[0] ?? null : null);

  const create = () => {
    const id = addNote();
    setOpenId(id);
    setQ('');
  };

  return (
    <div class={`notes-view ${current ? 'has-open' : ''}`}>
      <Card class="notes-list" icon="notes" title="Anteckningar" right={<button class="icon-btn primary sm" onClick={create} aria-label="Ny anteckning"><Icon name="plus" /></button>}>
        <div class="notes-search">
          <Icon name="search" size={15} />
          <input class="input" value={q} placeholder="Sök" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
        <div class="notes-items">
          {shown.map(([id, n]) => (
            <button class={`note-item ${active === id ? 'active' : ''}`} onClick={() => setOpenId(id)}>
              <span class="note-title ellipsis">{n.title || 'Utan titel'}</span>
              <span class="note-preview ellipsis">{n.body.split('\n').find((l) => l.trim()) || ' '}</span>
              <span class="meta">{when(n.updated)}</span>
            </button>
          ))}
          {all.length === 0 && (
            <div class="empty">
              Inga anteckningar än.{' '}
              <button class="btn sm" style={{ marginTop: 8 }} onClick={create}>
                <Icon name="plus" /> Skriv den första
              </button>
            </div>
          )}
        </div>
      </Card>
      {active ? (
        <Editor key={active} id={active} onBack={() => setOpenId(null)} />
      ) : (
        <Card class="note-editor empty-editor">
          <div class="muted small">Välj en anteckning eller skapa en ny.</div>
        </Card>
      )}
    </div>
  );
}

function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const n = notes().find(([i]) => i === id)?.[1];
  const [title, setTitle] = useState(n?.title ?? '');
  const [body, setBody] = useState(n?.body ?? '');
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<{ title?: string; body?: string }>({});
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const flush = () => {
    clearTimeout(timer.current);
    if (Object.keys(pending.current).length) {
      updateNote(id, pending.current);
      pending.current = {};
    }
  };
  const queue = (patch: { title?: string; body?: string }) => {
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  };
  useEffect(() => () => flush(), []);
  useEffect(() => {
    const el = bodyRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.max(320, el.scrollHeight) + 'px';
    }
  }, [body]);

  if (!n) return null;
  return (
    <Card class="note-editor">
      <div class="row" style={{ marginBottom: 8 }}>
        <button class="btn sm ghost note-back" onClick={() => { flush(); onBack(); }}>
          <Icon name="chevLeft" /> Alla
        </button>
        <span class="meta grow">Sparas automatiskt · {when(n.updated)}</span>
        <button
          class="icon-btn bare"
          aria-label="Ta bort anteckningen"
          onClick={() => {
            clearTimeout(timer.current);
            pending.current = {};
            removeNote(id);
            onBack();
            toast('Anteckningen togs bort');
          }}
        >
          <Icon name="trash" />
        </button>
      </div>
      <input
        class="input bare note-title-input display"
        value={title}
        placeholder="RUBRIK"
        onInput={(e) => {
          const v = (e.target as HTMLInputElement).value;
          setTitle(v);
          queue({ title: v });
        }}
        onBlur={flush}
      />
      <textarea
        ref={bodyRef}
        class="textarea note-body"
        value={body}
        placeholder="Skriv…"
        onInput={(e) => {
          const v = (e.target as HTMLTextAreaElement).value;
          setBody(v);
          queue({ body: v });
        }}
        onBlur={flush}
      />
    </Card>
  );
}
