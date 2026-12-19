import { useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { Card, EditText, Modal, toast } from '../components/ui';
import { DEFAULT_TARGETS, calendarCfg, profile, setProfile, targets } from '../lib/model';
import { store, useStore } from '../lib/store';
import { clearCache, fetchRange, generateToken } from '../lib/gcal';
import { gcalScript } from '../lib/gcalScript';
import { addIsoDays, todayIso } from '../lib/date';
import type { Session } from '../app';

export function Me({ session }: { session: Session }) {
  useStore();
  return (
    <div class="me-grid">
      <ProfileCard />
      <TargetsCard />
      <CalendarCard />
      <AccountCard session={session} />
      <InstallCard />
      <BackupCard />
    </div>
  );
}

function ProfileCard() {
  const p = profile();
  return (
    <Card class="me-profile" icon="user" title="Profil">
      <label class="field">
        <span>Vad ska appen kalla dig?</span>
        <EditText value={p.name ?? ''} placeholder="Ditt namn" onSave={(v) => setProfile({ name: v.trim() })} />
      </label>
      <label class="field">
        <span>Årets ord</span>
        <EditText value={p.word ?? ''} placeholder="t.ex. FOKUS" onSave={(v) => setProfile({ word: v.trim().toUpperCase() })} />
      </label>
      <label class="field">
        <span>Huvudmål för 2027</span>
        <EditText value={p.goal?.title ?? ''} placeholder="Om du bara gjorde en sak i år…" onSave={(v) => setProfile({ goal: { title: v.trim() } })} />
      </label>
    </Card>
  );
}

function Stepper({ label, value, unit, step, min, max, onChange }: { label: string; value: number; unit: string; step: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div class="lrow">
      <span class="title">{label}</span>
      <button class="icon-btn" onClick={() => onChange(Math.max(min, value - step))} aria-label={`Minska ${label}`}>
        <Icon name="minus" />
      </button>
      <span class="display gold" style={{ fontSize: 24, minWidth: 64, textAlign: 'center' }}>
        {String(value).replace('.', ',')}
        <span class="stepper-unit">{unit}</span>
      </span>
      <button class="icon-btn" onClick={() => onChange(Math.min(max, value + step))} aria-label={`Öka ${label}`}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

function TargetsCard() {
  const t = targets();
  const set = (k: keyof typeof DEFAULT_TARGETS) => (v: number) => setProfile({ targets: { [k]: v } });
  return (
    <Card class="me-targets" icon="target" title="Dagliga mål">
      <Stepper label="Vatten" value={t.water} unit="glas" step={1} min={1} max={20} onChange={set('water')} />
      <Stepper label="Sömn" value={t.sleep} unit="h" step={0.5} min={4} max={12} onChange={set('sleep')} />
      <Stepper label="Rörelse" value={t.move} unit="min" step={5} min={5} max={240} onChange={set('move')} />
      <Stepper label="Läsning" value={t.read} unit="sidor" step={5} min={5} max={200} onChange={set('read')} />
    </Card>
  );
}

function CalendarCard() {
  const cfg = calendarCfg();
  const [url, setUrl] = useState(cfg.url ?? '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [showScript, setShowScript] = useState(false);
  const connected = !!(cfg.url && cfg.token);

  const ensureToken = () => {
    let token = calendarCfg().token;
    if (!token) {
      token = generateToken();
      store.update('calendar', { token });
    }
    return token;
  };

  const copyScript = async () => {
    const token = ensureToken();
    try {
      await navigator.clipboard.writeText(gcalScript(token));
      toast('Skriptet är kopierat.');
    } catch {
      setShowScript(true);
    }
  };

  const test = async () => {
    const u = url.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)) {
      setStatus({ ok: false, text: 'Adressen ska börja med https://script.google.com/macros/s/…' });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const token = ensureToken();
      const t = todayIso();
      const evs = await fetchRange(u, token, t, addIsoDays(t, 7));
      store.update('calendar', { url: u });
      clearCache();
      setStatus({ ok: true, text: `Kopplat! ${evs.length} händelser de kommande 7 dagarna.` });
    } catch (e: any) {
      setStatus({ ok: false, text: String(e?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card class="me-cal" icon="google" title="Google Kalender" right={<span class="meta">{connected ? 'kopplad' : 'inte kopplad'}</span>}>
      <p class="small muted" style={{ marginTop: 0 }}>
        Dina Google-händelser visas i Idag och Vecka (bara läsning). Kopplingen är ett litet skript som körs i ditt eget Google-konto, så ingen annan tjänst behöver tillgång.
      </p>
      <ol class="steps">
        <li>
          <button class="btn sm primary" onClick={copyScript}>
            <Icon name="copy" /> Kopiera skriptet
          </button>{' '}
          <button class="btn sm ghost" onClick={() => { ensureToken(); setShowScript(true); }}>
            Visa
          </button>
          <div class="hint">Skriptet innehåller en hemlig nyckel som bara din app känner till.</div>
        </li>
        <li>
          Öppna <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a> (ny projekt), ta bort allt i rutan och klistra in. Spara (⌘S / Ctrl+S).
        </li>
        <li>
          <b>Distribuera → Ny distribution</b> → kugghjulet → <b>Webbapp</b>. Kör som: <b>Jag</b>. Vem har åtkomst: <b>Alla</b>. Klicka Distribuera och godkänn åtkomsten till kalendern (välj ditt konto → Avancerat → Gå till projektet).
        </li>
        <li>
          Kopiera <b>webbappens URL</b> (slutar på <span class="mono">/exec</span>) och klistra in här:
          <form
            class="row"
            style={{ marginTop: 8, gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              test();
            }}
          >
            <input class="input grow" value={url} placeholder="https://script.google.com/macros/s/…/exec" onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
            <button class="btn primary" disabled={busy || !url.trim()}>
              {busy ? 'Testar…' : 'Koppla'}
            </button>
          </form>
        </li>
      </ol>
      {status && <p class="small" style={{ color: status.ok ? 'var(--ok)' : 'var(--danger)' }}>{status.text}</p>}
      {connected && (
        <button
          class="btn sm ghost danger"
          onClick={() => {
            store.update('calendar', { url: '' });
            setUrl('');
            clearCache();
            setStatus(null);
          }}
        >
          Koppla bort
        </button>
      )}
      {showScript && (
        <Modal onClose={() => setShowScript(false)}>
          <h3>Skriptet</h3>
          <textarea class="textarea mono" style={{ fontSize: 11, height: 300 }} readOnly value={gcalScript(calendarCfg().token ?? '')} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button class="btn primary" onClick={() => setShowScript(false)}>
              Stäng
            </button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function AccountCard({ session }: { session: Session }) {
  const s = useStore();
  const label: Record<string, string> = {
    local: 'Sparas bara på den här enheten',
    connecting: 'Ansluter…',
    synced: 'Synkat med molnet',
    saving: 'Sparar…',
    offline: 'Offline – synkar när nätet är tillbaka',
  };
  return (
    <Card class="me-account" icon="cloud" title="Konto och synk">
      <div class="row" style={{ gap: 10, marginBottom: 12 }}>
        <span class={`sync-dot ${s.sync}`} />
        <span class="small">{label[s.sync]}</span>
      </div>
      {session.mode === 'cloud' ? (
        <>
          <p class="small muted" style={{ marginTop: 0 }}>
            Inloggad som <b style={{ color: 'var(--text)' }}>{session.email}</b>. Logga in med samma konto på iPhone och dator så har du samma plan.
          </p>
          <button
            class="btn"
            onClick={async () => {
              await session.logout?.();
            }}
          >
            <Icon name="logout" /> Logga ut
          </button>
        </>
      ) : session.goToLogin ? (
        <>
          <p class="small muted" style={{ marginTop: 0 }}>Logga in för att synka mellan iPhone och dator. Det du redan sparat här följer med.</p>
          <button class="btn primary" onClick={session.goToLogin}>
            Logga in / skapa konto
          </button>
        </>
      ) : (
        <p class="small muted" style={{ marginTop: 0 }}>Synk är inte konfigurerad i den här versionen. Allt sparas i den här webbläsaren.</p>
      )}
    </Card>
  );
}

function InstallCard() {
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
  return (
    <Card class="me-install" icon="phone" title="Installera">
      {standalone && <p class="small" style={{ color: 'var(--ok)', marginTop: 0 }}>Du kör redan appen installerad. 👌</p>}
      <div class="install-step">
        <Icon name="phone" size={18} />
        <div>
          <b>iPhone</b>
          <div class="small muted">Öppna sidan i Safari → Dela-knappen → <b>Lägg till på hemskärmen</b>. Starta sedan appen från ikonen.</div>
        </div>
      </div>
      <div class="install-step">
        <Icon name="monitor" size={18} />
        <div>
          <b>Windows</b>
          <div class="small muted">
            Öppna sidan i Edge eller Chrome → klicka på installera-ikonen i adressfältet (eller ⋯ → Appar → <b>Installera</b>). Appen hamnar i Start-menyn.
          </div>
        </div>
      </div>
    </Card>
  );
}

function BackupCard() {
  const [confirm, setConfirm] = useState<Record<string, any> | null>(null);
  const exportAll = () => {
    const blob = new Blob([JSON.stringify({ app: 'just-another-planner', version: 1, exported: new Date().toISOString(), docs: store.docs }, null, 2)], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `planner-backup-${todayIso()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importFile = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      if (!data?.docs || typeof data.docs !== 'object') throw new Error();
      setConfirm(data.docs);
    } catch {
      toast('Filen gick inte att läsa.');
    }
  };
  return (
    <Card class="me-backup" icon="download" title="Säkerhetskopia">
      <p class="small muted" style={{ marginTop: 0 }}>Ladda ner allt som en fil, eller läs tillbaka en tidigare kopia.</p>
      <div class="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button class="btn" onClick={exportAll}>
          <Icon name="download" /> Exportera
        </button>
        <label class="btn">
          <Icon name="upload" /> Importera
          <input type="file" accept="application/json,.json" hidden onChange={(e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (f) importFile(f);
            (e.target as HTMLInputElement).value = '';
          }} />
        </label>
      </div>
      {confirm && (
        <Modal onClose={() => setConfirm(null)}>
          <h3>Ersätta allt?</h3>
          <p class="small muted">Det som finns i appen nu ersätts med säkerhetskopian ({Object.keys(confirm).length} delar).</p>
          <div class="row">
            <button class="btn ghost" onClick={() => setConfirm(null)}>
              Avbryt
            </button>
            <span class="grow" />
            <button
              class="btn primary"
              onClick={async () => {
                await store.replaceAll(confirm);
                setConfirm(null);
                toast('Säkerhetskopian är inläst.');
              }}
            >
              Ersätt
            </button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
