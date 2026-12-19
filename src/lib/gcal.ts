// Read-only Google Calendar, via a small Apps Script web app that runs under
// the user's own Google account (see apps-script/Code.gs). The script URL and
// its secret key are stored in the synced "calendar" document; fetched events
// are cached per device in localStorage.

import { useEffect, useState } from 'preact/hooks';
import { calendarCfg } from './model';
import { addIsoDays, iso, minutesToHHMM } from './date';

export interface GEvent {
  id: string;
  title: string;
  start: string; // ISO date-time (UTC) or YYYY-MM-DD for all-day
  end: string;
  allDay: boolean;
  calendar?: string;
  color?: string;
  location?: string;
}

export interface GOccurrence {
  id: string;
  title: string;
  date: string;
  start: number | null; // minutes from midnight, null = all day
  dur: number;
  color?: string;
  calendar?: string;
  location?: string;
}

const CACHE_KEY = 'jap:gcal:v1';
const TTL = 5 * 60 * 1000;

interface Cache { url: string; from: string; to: string; at: number; events: GEvent[] }

function readCache(): Cache | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
  } catch {
    return null;
  }
}

let memo: Cache | null = null;
const listeners = new Set<() => void>();
let inflight: Promise<void> | null = null;
let lastError: string | null = null;

export function gcalError() {
  return lastError;
}

export function generateToken(): string {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 28);
}

export async function fetchRange(url: string, token: string, from: string, to: string): Promise<GEvent[]> {
  const u = `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}&from=${from}&to=${to}`;
  const res = await fetch(u, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Skriptet svarade inte med data. Kontrollera att det är publicerat som webbapp med åtkomst för "Alla".');
  }
  if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Fel nyckel. Kopiera skriptet igen från appen.' : data.error || 'Okänt fel');
  return data.events as GEvent[];
}

/** Ensure events for [from, to] are cached; refreshes at most every 5 minutes. */
export async function refresh(from: string, to: string, force = false) {
  const cfg = calendarCfg();
  if (!cfg.url || !cfg.token) return;
  memo = memo ?? readCache();
  const covered = memo && memo.url === cfg.url && memo.from <= from && memo.to >= to;
  if (covered && !force && Date.now() - memo!.at < TTL) return;
  if (inflight) return inflight;
  // Fetch a comfortable window around what is asked for.
  const f = from < iso(new Date()) ? from : addIsoDays(iso(new Date()), -7);
  const t = addIsoDays(to, 21);
  inflight = fetchRange(cfg.url, cfg.token, f, t)
    .then((events) => {
      memo = { url: cfg.url!, from: f, to: t, at: Date.now(), events };
      lastError = null;
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(memo));
      } catch {
        /* storage full: keep in memory */
      }
    })
    .catch((e) => {
      lastError = String(e?.message ?? e);
    })
    .finally(() => {
      inflight = null;
      listeners.forEach((l) => l());
    });
  return inflight;
}

export function clearCache() {
  memo = null;
  localStorage.removeItem(CACHE_KEY);
  listeners.forEach((l) => l());
}

/** Google events that touch `date`, split into per-day occurrences. */
export function gEventsOn(date: string): GOccurrence[] {
  memo = memo ?? readCache();
  const cfg = calendarCfg();
  if (!memo || !cfg.url || memo.url !== cfg.url) return [];
  const out: GOccurrence[] = [];
  for (const e of memo.events) {
    if (e.allDay) {
      // all-day: end date is exclusive
      if (e.start <= date && date < (e.end || addIsoDays(e.start, 1))) {
        out.push({ id: e.id, title: e.title, date, start: null, dur: 0, color: e.color, calendar: e.calendar, location: e.location });
      }
      continue;
    }
    const s = new Date(e.start);
    const en = new Date(e.end);
    const dayStart = new Date(date + 'T00:00:00');
    const dayEnd = new Date(dayStart.getTime() + 86400000);
    if (en <= dayStart || s >= dayEnd) continue;
    const from = s < dayStart ? dayStart : s;
    const to = en > dayEnd ? dayEnd : en;
    const startMin = (from.getTime() - dayStart.getTime()) / 60000;
    out.push({
      id: e.id,
      title: e.title,
      date,
      start: Math.round(startMin),
      dur: Math.max(15, Math.round((to.getTime() - from.getTime()) / 60000)),
      color: e.color,
      calendar: e.calendar,
      location: e.location,
    });
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1));
}

export function gTimeLabel(o: GOccurrence): string {
  return o.start === null ? 'heldag' : minutesToHHMM(o.start);
}

/** Re-render when the calendar cache changes, and refresh the range on mount / focus. */
export function useGcal(from: string, to: string) {
  const [, setV] = useState(0);
  useEffect(() => {
    const l = () => setV((v) => v + 1);
    listeners.add(l);
    refresh(from, to);
    const onVis = () => document.visibilityState === 'visible' && refresh(from, to);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      listeners.delete(l);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [from, to, calendarCfg().url, calendarCfg().token]);
}
