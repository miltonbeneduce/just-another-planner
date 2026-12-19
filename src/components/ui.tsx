import type { ComponentChildren, InputHTMLAttributes } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon';

export function Card(props: {
  icon?: string;
  title?: string;
  right?: ComponentChildren;
  children: ComponentChildren;
  class?: string;
  style?: any;
  tint?: boolean;
}) {
  return (
    <section class={`card ${props.tint ? 'tint' : ''} ${props.class ?? ''}`} style={props.style}>
      {props.title && (
        <header class="card-head">
          {props.icon && (
            <span class="icon-chip">
              <Icon name={props.icon} />
            </span>
          )}
          <span class="label">{props.title}</span>
          {props.right && <div class="right">{props.right}</div>}
        </header>
      )}
      {props.children}
    </section>
  );
}

export function Check({ on, onClick, label }: { on: boolean; onClick: () => void; label?: string }) {
  return (
    <button class={`check ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} aria-label={label ?? (on ? 'Klar' : 'Inte klar')}>
      <Icon name="check" stroke={2.6} />
    </button>
  );
}

export function Ring({ value, size = 84, stroke = 7, children }: { value: number; size?: number; stroke?: number; children?: ComponentChildren }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#c3caff" />
            <stop offset="1" stop-color="#6f7cf0" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" stroke-width={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          stroke-width={stroke}
          stroke-linecap="round"
          stroke-dasharray={c}
          stroke-dashoffset={c * (1 - v)}
          style={{ transition: 'stroke-dashoffset 0.7s cubic-bezier(.2,.8,.2,1)', filter: 'drop-shadow(0 0 6px rgba(125,140,255,0.55))' }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>{children}</div>
    </div>
  );
}

/** Number that ticks toward its target when it changes. */
export function Ticker({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    const b = value;
    if (a === b) return;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 380);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (b - a) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = b;
    };
  }, [value]);
  const s = shown.toFixed(decimals);
  return <>{decimals ? s.replace('.', ',') : s}</>;
}

export function Modal({ onClose, children }: { onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

// ---------- focus ----------
/** Focus an element right after it mounts. Runs inside the tap's task, so iOS opens the keyboard. */
export function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

// ---------- toast ----------
type ToastMsg = { text: string; action?: { label: string; run: () => void } };
let pushToast: ((t: ToastMsg) => void) | null = null;
let queued: ToastMsg | null = null; // sent before a Toaster was mounted
export function toast(text: string, action?: ToastMsg['action']) {
  if (pushToast) pushToast({ text, action });
  else queued = { text, action };
}
export function Toaster() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    pushToast = (t) => {
      setMsg(t);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setMsg(null), t.action ? 6000 : 3200);
    };
    if (queued) {
      pushToast(queued);
      queued = null;
    }
    return () => {
      pushToast = null;
    };
  }, []);
  if (!msg) return null;
  return (
    <div class="toast" role="status">
      <span>{msg.text}</span>
      {msg.action && (
        <button
          class="btn sm primary"
          onClick={() => {
            msg.action!.run();
            setMsg(null);
          }}
        >
          {msg.action.label}
        </button>
      )}
    </div>
  );
}

/** Current time, refreshed every 20 s (and when the app comes back to the foreground). */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, 20000);
    const vis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);
  return now;
}

/** Text input that commits on Enter and clears itself. */
function FocusedInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const ref = useFocusOnMount<HTMLInputElement>();
  return <input ref={ref} {...props} />;
}

export function AddInput({ placeholder, onAdd, class: cls, focus }: { placeholder: string; onAdd: (v: string) => void; class?: string; focus?: boolean }) {
  const [v, setV] = useState('');
  const Field = focus ? FocusedInput : 'input';
  return (
    <form
      class={cls}
      onSubmit={(e) => {
        e.preventDefault();
        const t = v.trim();
        if (t) {
          onAdd(t);
          setV('');
        }
      }}
    >
      <Field class="input" value={v} placeholder={placeholder} onInput={(e: Event) => setV((e.target as HTMLInputElement).value)} enterKeyHint="done" />
    </form>
  );
}

/** Input that edits a stored value and saves on blur/Enter. */
export function EditText(props: { value: string; onSave: (v: string) => void; placeholder?: string; class?: string; multiline?: boolean; rows?: number }) {
  const [v, setV] = useState(props.value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setV(props.value);
  }, [props.value]);
  const save = () => {
    focused.current = false;
    if (v !== props.value) props.onSave(v);
  };
  if (props.multiline)
    return (
      <textarea
        class={props.class ?? 'textarea'}
        rows={props.rows ?? 3}
        value={v}
        placeholder={props.placeholder}
        onFocus={() => (focused.current = true)}
        onInput={(e) => setV((e.target as HTMLTextAreaElement).value)}
        onBlur={save}
      />
    );
  return (
    <input
      class={props.class ?? 'input'}
      value={v}
      placeholder={props.placeholder}
      onFocus={() => (focused.current = true)}
      onInput={(e) => setV((e.target as HTMLInputElement).value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}
