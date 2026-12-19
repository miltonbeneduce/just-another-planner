// A small document store. Every piece of data lives in one of a handful of
// documents (profile, habits, events, m-2027-01 …). Writes are deep-merge
// patches, so two devices editing different fields never overwrite each other.
// Local mode keeps the documents in localStorage; cloud mode mirrors them to
// Firestore (users/{uid}/docs/{docId}) through ./cloud.ts.

import { useEffect, useState } from 'preact/hooks';

export const DEL = { __delete: true } as const;
export type Patch = { [k: string]: unknown };

export type SyncState = 'local' | 'connecting' | 'synced' | 'saving' | 'offline';

export interface Backend {
  start(emit: (docs: Record<string, any>, meta: { fromServer: boolean; pending: boolean }) => void): void;
  write(id: string, patch: Patch): void;
  writeAll(docs: Record<string, any>): Promise<void>;
  stop(): void;
}

const LOCAL_KEY = 'jap:v1:docs';

export function isDel(v: unknown): boolean {
  return !!v && typeof v === 'object' && (v as any).__delete === true;
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v) && !isDel(v);
}

/** Returns a new object: `base` with `patch` deep-merged in. DEL removes keys. */
export function deepMerge(base: any, patch: Patch): any {
  const out: Record<string, any> = isPlainObject(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (isDel(v)) delete out[k];
    else if (isPlainObject(v)) out[k] = deepMerge(out[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Patch that adds only what `existing` lacks (empty strings count as missing). */
export function fillMissing(existing: any, seed: any): Patch | null {
  if (!isPlainObject(seed)) return null;
  const out: Patch = {};
  let any = false;
  for (const [k, v] of Object.entries(seed)) {
    const cur = isPlainObject(existing) ? existing[k] : undefined;
    if (cur === undefined || cur === null || cur === '') {
      out[k] = v;
      any = true;
    } else if (isPlainObject(v) && isPlainObject(cur)) {
      const sub = fillMissing(cur, v);
      if (sub) {
        out[k] = sub;
        any = true;
      }
    }
  }
  return any ? out : null;
}

class LocalBackend implements Backend {
  private docs: Record<string, any> = {};
  private timer: number | undefined;
  start(emit: Parameters<Backend['start']>[0]) {
    try {
      this.docs = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
    } catch {
      this.docs = {};
    }
    emit(this.docs, { fromServer: true, pending: false });
  }
  write(id: string, patch: Patch) {
    this.docs = { ...this.docs, [id]: deepMerge(this.docs[id], patch) };
    this.save();
  }
  async writeAll(docs: Record<string, any>) {
    this.docs = { ...docs };
    this.save();
  }
  private save() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(this.docs));
      } catch (e) {
        console.error('Kunde inte spara lokalt', e);
      }
    }, 120);
  }
  flush() {
    clearTimeout(this.timer);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(this.docs));
  }
  stop() {
    this.flush();
  }
}

export function readLocalDocs(): Record<string, any> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
  } catch {
    return {};
  }
}

export function clearLocalDocs() {
  localStorage.removeItem(LOCAL_KEY);
}

type Listener = () => void;

class Store {
  docs: Record<string, any> = {};
  /** Server truth has arrived (or local mode). Seeding and migration wait for this. */
  ready = false;
  /** Something can be shown: cached data, server data, or the wait timed out. */
  loaded = false;
  private loadTimer: number | undefined;
  sync: SyncState = 'local';
  mode: 'local' | 'cloud' = 'local';
  private backend: Backend | null = null;
  private listeners = new Set<Listener>();
  private readyWaiters: Array<() => void> = [];

  get<T = any>(id: string): T {
    return (this.docs[id] ?? {}) as T;
  }

  has(id: string): boolean {
    return this.docs[id] !== undefined && Object.keys(this.docs[id] ?? {}).length > 0;
  }

  update(id: string, patch: Patch) {
    this.docs = { ...this.docs, [id]: deepMerge(this.docs[id], patch) };
    this.backend?.write(id, patch);
    this.emit();
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  whenReady(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return new Promise((r) => this.readyWaiters.push(r));
  }

  useLocal() {
    this.attach(new LocalBackend(), 'local');
  }

  attach(backend: Backend, mode: 'local' | 'cloud') {
    this.backend?.stop();
    this.backend = backend;
    this.mode = mode;
    this.ready = false;
    this.loaded = false;
    this.docs = {};
    this.sync = mode === 'local' ? 'local' : 'connecting';
    this.emit();
    clearTimeout(this.loadTimer);
    this.loadTimer = window.setTimeout(() => {
      if (!this.loaded) {
        this.loaded = true;
        this.emit();
      }
    }, 3500);
    backend.start((docs, meta) => {
      this.docs = docs;
      if (meta.fromServer || Object.keys(docs).length > 0) this.loaded = true;
      if (mode === 'cloud') this.sync = meta.pending ? 'saving' : meta.fromServer ? 'synced' : 'offline';
      if (!this.ready && meta.fromServer) {
        this.ready = true;
        this.readyWaiters.splice(0).forEach((r) => r());
      }
      this.emit();
    });
  }

  detach() {
    this.backend?.stop();
    this.backend = null;
    this.docs = {};
    this.ready = false;
    this.loaded = false;
    this.emit();
  }

  async replaceAll(docs: Record<string, any>) {
    if (!this.backend) return;
    await this.backend.writeAll(docs);
    this.docs = { ...docs };
    this.emit();
  }

  setSync(s: SyncState) {
    this.sync = s;
    this.emit();
  }

  emit() {
    this.listeners.forEach((l) => l());
  }
}

export const store = new Store();

/** Re-render the calling component whenever the store changes. */
export function useStore(): Store {
  const [, setV] = useState(0);
  useEffect(() => {
    const unsub = store.subscribe(() => setV((v) => v + 1));
    return () => {
      unsub();
    };
  }, []);
  return store;
}

export function uid(): string {
  return Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 8);
}
