// Firebase login and Firestore sync. Loaded only when a Firebase config exists.

import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteField,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { isDel, type Backend, type Patch } from './store';

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

export function initCloud(config: Record<string, string>) {
  if (app) return;
  app = initializeApp(config);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
}

export function watchUser(cb: (u: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function login(email: string, password: string) {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function register(email: string, password: string) {
  await createUserWithEmailAndPassword(auth, email.trim(), password);
}

export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logout() {
  await signOut(auth);
}

export function currentEmail(): string | null {
  return auth?.currentUser?.email ?? null;
}

/** Swedish message for a Firebase auth error code. */
export function authErrorText(e: any): string {
  const code: string = e?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': 'E-postadressen ser inte rätt ut.',
    'auth/missing-password': 'Skriv ett lösenord.',
    'auth/weak-password': 'Lösenordet måste vara minst 6 tecken.',
    'auth/email-already-in-use': 'Det finns redan ett konto med den adressen. Logga in i stället.',
    'auth/invalid-credential': 'Fel e-post eller lösenord.',
    'auth/wrong-password': 'Fel e-post eller lösenord.',
    'auth/user-not-found': 'Inget konto med den adressen.',
    'auth/too-many-requests': 'För många försök. Vänta en stund och försök igen.',
    'auth/network-request-failed': 'Ingen anslutning. Kontrollera nätet.',
    'auth/operation-not-allowed': 'Inloggning med e-post är inte påslagen i Firebase.',
    'auth/admin-restricted-operation': 'Nya konton är avstängda för den här appen.',
  };
  return map[code] ?? `Något gick fel (${code || e?.message || 'okänt fel'}).`;
}

function toFirestore(patch: Patch): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (isDel(v)) out[k] = deleteField();
    else if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = toFirestore(v as Patch);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

export class CloudBackend implements Backend {
  private unsub: (() => void) | null = null;
  constructor(private uid: string) {}

  private col() {
    return collection(db, 'users', this.uid, 'docs');
  }

  start(emit: Parameters<Backend['start']>[0]) {
    let docs: Record<string, any> = {};
    this.unsub = onSnapshot(
      this.col(),
      { includeMetadataChanges: true },
      (snap) => {
        const next: Record<string, any> = { ...docs };
        for (const ch of snap.docChanges({ includeMetadataChanges: false })) {
          if (ch.type === 'removed') delete next[ch.doc.id];
          else next[ch.doc.id] = ch.doc.data();
        }
        docs = next;
        emit(docs, { fromServer: !snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
      },
      (err) => {
        console.error('Synkfel', err);
        emit(docs, { fromServer: false, pending: false });
      },
    );
  }

  write(id: string, patch: Patch) {
    setDoc(doc(this.col(), id), toFirestore(patch), { merge: true }).catch((e) => console.error('Kunde inte spara', e));
  }

  async writeAll(all: Record<string, any>) {
    const batch = writeBatch(db);
    for (const [id, data] of Object.entries(all)) batch.set(doc(this.col(), id), data);
    await batch.commit();
  }

  stop() {
    this.unsub?.();
    this.unsub = null;
  }
}
