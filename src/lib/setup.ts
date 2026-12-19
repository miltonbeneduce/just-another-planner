// Setup links: https://…/#setup=<base64url JSON>. The personal starter content
// travels in the URL fragment (never sent to the web server, never in the public
// code). It is kept until the store is ready, then merged in without
// overwriting anything that already exists.

import { fillMissing, store } from './store';
import { toast } from '../components/ui';

const PENDING_KEY = 'jap:pendingSetup';

export function encodeSetup(docs: Record<string, any>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(docs));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSetup(s: string): Record<string, any> | null {
  try {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/** Move a #setup=… fragment into localStorage and clean the address bar. */
export function captureSetupFromUrl() {
  const m = location.hash.match(/^#setup=([A-Za-z0-9_-]+)/);
  if (!m) return;
  const data = decodeSetup(m[1]);
  if (data) localStorage.setItem(PENDING_KEY, JSON.stringify(data));
  history.replaceState(null, '', location.pathname + location.search + '#idag');
}

export function hasPendingSetup() {
  return !!localStorage.getItem(PENDING_KEY);
}

/** Apply a pending setup once the store holds server truth. */
export async function applyPendingSetup() {
  const raw = localStorage.getItem(PENDING_KEY);
  if (!raw) return;
  await store.whenReady();
  let data: Record<string, any>;
  try {
    data = JSON.parse(raw);
  } catch {
    localStorage.removeItem(PENDING_KEY);
    return;
  }
  let changed = 0;
  for (const [id, seed] of Object.entries(data)) {
    const patch = fillMissing(store.docs[id], seed);
    if (patch) {
      store.update(id, patch);
      changed++;
    }
  }
  localStorage.removeItem(PENDING_KEY);
  if (changed) toast('Din 2027-plan är inläst.');
}
