import { useState } from 'preact/hooks';
import { Icon } from '../components/Icon';

export interface AuthApi {
  login(email: string, pw: string): Promise<void>;
  register(email: string, pw: string): Promise<void>;
  reset(email: string): Promise<void>;
  errorText(e: unknown): string;
}

export function Login({ api, onLocal }: { api: AuthApi; onLocal: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === 'login') await api.login(email, pw);
      else await api.register(email, pw);
    } catch (err) {
      setMsg({ text: api.errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!email.trim()) {
      setMsg({ text: 'Skriv din e-post först, så skickar vi en länk.' });
      return;
    }
    try {
      await api.reset(email);
      setMsg({ text: 'Kolla din mejl för en länk att byta lösenord.', ok: true });
    } catch (err) {
      setMsg({ text: api.errorText(err) });
    }
  };

  return (
    <div class="login-wrap">
      <form class="card tint login" onSubmit={submit}>
        <div class="brand" style={{ marginBottom: 22 }}>
          <span class="brand-mark">
            <Icon name="star" size={15} />
          </span>
          <span class="brand-name">Just Another Planner</span>
        </div>
        <div class="display gold" style={{ fontSize: 54, marginBottom: 6 }}>
          {mode === 'login' ? 'Välkommen' : 'Nytt konto'}
        </div>
        <p class="muted small" style={{ margin: '0 0 18px' }}>
          {mode === 'login' ? 'Logga in så synkas allt mellan iPhone och dator.' : 'Ett konto, samma plan på alla dina enheter.'}
        </p>
        <label class="field">
          <span>E-post</span>
          <input class="input" type="email" autoComplete="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} required />
        </label>
        <label class="field">
          <span>Lösenord</span>
          <input
            class="input"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={pw}
            onInput={(e) => setPw((e.target as HTMLInputElement).value)}
            required
            minLength={6}
          />
        </label>
        {msg && (
          <p class="small" style={{ color: msg.ok ? 'var(--ok)' : 'var(--danger)', margin: '4px 0 10px' }}>
            {msg.text}
          </p>
        )}
        <button class="btn primary block" style={{ height: 42, marginTop: 6 }} disabled={busy}>
          {busy ? 'Vänta…' : mode === 'login' ? 'Logga in' : 'Skapa konto'}
        </button>
        <div class="row between" style={{ marginTop: 14 }}>
          <button type="button" class="btn ghost sm" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Skapa konto' : 'Har redan konto'}
          </button>
          {mode === 'login' && (
            <button type="button" class="btn ghost sm" onClick={reset}>
              Glömt lösenordet?
            </button>
          )}
        </div>
        <div class="divider" />
        <button type="button" class="btn ghost sm block muted" onClick={onLocal}>
          Fortsätt utan konto (sparas bara på den här enheten)
        </button>
      </form>
    </div>
  );
}
