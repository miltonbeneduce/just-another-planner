import { useEffect, useState } from 'preact/hooks';
import { Icon } from './components/Icon';
import { Toaster, toast, useNow } from './components/ui';
import { firebaseConfig } from './config';
import { DAYS_SHORT, MONTHS_SHORT, minutesToHHMM, weekday } from './lib/date';
import { clearLocalDocs, readLocalDocs, store, useStore } from './lib/store';
import { applyPendingSetup, captureSetupFromUrl } from './lib/setup';
import { Today } from './views/Today';
import { Week } from './views/Week';
import { Year } from './views/Year';
import { Maps } from './views/Maps';
import { Notes } from './views/Notes';
import { Me } from './views/Me';
import { Login, type AuthApi } from './views/Login';

export const TABS = [
  { id: 'idag', label: 'Idag', short: 'Idag', icon: 'sun' },
  { id: 'vecka', label: 'Vecka', short: 'Vecka', icon: 'calendar' },
  { id: '2027', label: '2027', short: '2027', icon: 'orbit' },
  { id: 'kartor', label: 'Kartor', short: 'Kartor', icon: 'map' },
  { id: 'anteckningar', label: 'Anteckningar', short: 'Noter', icon: 'notes' },
  { id: 'jag', label: 'Jag', short: 'Jag', icon: 'user' },
] as const;
type TabId = (typeof TABS)[number]['id'];

function readTab(): TabId {
  const h = decodeURIComponent(location.hash.replace(/^#/, '').split('/')[0]);
  return (TABS.find((t) => t.id === h)?.id ?? 'idag') as TabId;
}

const MODE_KEY = 'jap:mode';

type AuthState = 'loading' | 'login' | 'in' | 'local';

export interface Session {
  mode: 'local' | 'cloud';
  email: string | null;
  logout?: () => Promise<void>;
  goToLogin?: () => void;
}

export function App() {
  const s = useStore();
  const [auth, setAuth] = useState<AuthState>('loading');
  const [api, setApi] = useState<(AuthApi & { logout: () => Promise<void>; email: () => string | null }) | null>(null);
  const [tab, setTab] = useState<TabId>(readTab());

  useEffect(() => {
    const onHash = () => {
      setTab(readTab());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    captureSetupFromUrl();
    if (!firebaseConfig || localStorage.getItem(MODE_KEY) === 'local') {
      store.useLocal();
      setAuth('local');
      applyPendingSetup();
      return;
    }
    let unsub: (() => void) | undefined;
    (async () => {
      const cloud = await import('./lib/cloud');
      cloud.initCloud(firebaseConfig!);
      setApi({
        login: cloud.login,
        register: cloud.register,
        reset: cloud.resetPassword,
        errorText: cloud.authErrorText,
        logout: cloud.logout,
        email: cloud.currentEmail,
      });
      unsub = cloud.watchUser(async (u) => {
        if (!u) {
          store.detach();
          setAuth('login');
          return;
        }
        store.attach(new cloud.CloudBackend(u.uid), 'cloud');
        setAuth('in');
        await store.whenReady();
        // First sign-in on a device that was used without an account: bring that data along.
        const local = readLocalDocs();
        if (Object.keys(store.docs).length === 0 && Object.keys(local).length > 0) {
          await store.replaceAll(local);
          toast('Det du sparat på den här enheten finns nu i ditt konto.');
        }
        clearLocalDocs();
        applyPendingSetup();
      });
    })().catch((e) => {
      console.error(e);
      store.useLocal();
      setAuth('local');
    });
    return () => unsub?.();
  }, []);

  if (auth === 'loading' || (auth !== 'login' && !s.loaded)) {
    return (
      <div class="splash">
        <div class="display gold">Planner</div>
      </div>
    );
  }

  if (auth === 'login' && api) {
    return (
      <>
        <Login
          api={api}
          onLocal={() => {
            localStorage.setItem(MODE_KEY, 'local');
            store.useLocal();
            setAuth('local');
            applyPendingSetup();
          }}
        />
        <Toaster />
      </>
    );
  }

  const session: Session = {
    mode: auth === 'in' ? 'cloud' : 'local',
    email: api?.email() ?? null,
    logout: api ? () => api.logout() : undefined,
    goToLogin: firebaseConfig
      ? () => {
          localStorage.removeItem(MODE_KEY);
          location.reload();
        }
      : undefined,
  };

  return (
    <div class="app">
      <TopBar tab={tab} />
      <main key={tab}>
        {tab === 'idag' && <Today />}
        {tab === 'vecka' && <Week />}
        {tab === '2027' && <Year />}
        {tab === 'kartor' && <Maps />}
        {tab === 'anteckningar' && <Notes />}
        {tab === 'jag' && <Me session={session} />}
      </main>
      <nav class="bottom-nav" aria-label="Flikar">
        {TABS.map((t) => (
          <button class={tab === t.id ? 'active' : ''} onClick={() => (location.hash = t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.short}
          </button>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}

function TopBar({ tab }: { tab: TabId }) {
  const now = useNow();
  const s = useStore();
  const syncText: Record<string, string> = {
    local: 'Sparas på den här enheten',
    connecting: 'Ansluter…',
    synced: 'Synkat',
    saving: 'Sparar…',
    offline: 'Offline – synkar när nätet är tillbaka',
  };
  return (
    <header class="topbar">
      <a class="brand" href="#idag" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span class="brand-mark">
          <Icon name="star" size={15} />
        </span>
        <span class="brand-name">Just Another Planner</span>
      </a>
      <nav class="tabs" aria-label="Flikar">
        {TABS.map((t) => (
          <a class={`tab ${tab === t.id ? 'active' : ''}`} href={`#${t.id}`} style={{ textDecoration: 'none' }}>
            <Icon name={t.icon} />
            {t.label}
          </a>
        ))}
      </nav>
      <div class="clock">
        <div>
          <div class="clock-time">{minutesToHHMM(now.getHours() * 60 + now.getMinutes())}</div>
          <div class="clock-date">
            {DAYS_SHORT[weekday(now)]} {now.getDate()} {MONTHS_SHORT[now.getMonth()]}
          </div>
        </div>
        <span class={`sync-dot ${s.sync}`} title={syncText[s.sync]} aria-label={syncText[s.sync]} />
      </div>
    </header>
  );
}
