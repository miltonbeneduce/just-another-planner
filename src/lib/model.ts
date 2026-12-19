// Selectors and actions on top of the store. Views call these instead of
// touching document shapes directly.

import { store, uid, DEL } from './store';
import { addIsoDays, daysBetween, fromIso, hhmmToMinutes, iso, monthKey, todayIso, weekday } from './date';
import type {
  CalendarCfg, DayLog, Habit, Items, ListItem, Maps, MapNode, Note, PlanEvent, Profile, Streak, Wheel,
} from './types';

export const DEFAULT_TARGETS = { water: 8, sleep: 8, move: 30, read: 20 };

// ---------- profile ----------
export const profile = () => store.get<Profile>('profile');
export const targets = () => ({ ...DEFAULT_TARGETS, ...(profile().targets ?? {}) });
export function setProfile(patch: Partial<Profile> | Record<string, any>) {
  store.update('profile', patch as any);
}

// ---------- days ----------
const monthDocId = (date: string) => `m-${monthKey(date)}`;
export function day(date: string): DayLog {
  const m = store.get<Record<string, DayLog>>(monthDocId(date));
  return m[date.slice(8, 10)] ?? {};
}
export function setDay(date: string, patch: Record<string, any>) {
  store.update(monthDocId(date), { [date.slice(8, 10)]: patch });
}
/** All logged days of a year, keyed by YYYY-MM-DD. */
export function daysOfYear(year: number): Record<string, DayLog> {
  const out: Record<string, DayLog> = {};
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    const doc = store.get<Record<string, DayLog>>(`m-${key}`);
    for (const [dd, log] of Object.entries(doc)) out[`${key}-${dd}`] = log;
  }
  return out;
}

// ---------- generic item collections ----------
function items<T>(id: string): Record<string, T> {
  return store.get<Items<T>>(id).items ?? {};
}
function sorted<T extends { order?: number; created?: number }>(rec: Record<string, T>): Array<[string, T]> {
  return Object.entries(rec).sort(
    (a, b) => (a[1].order ?? a[1].created ?? 0) - (b[1].order ?? b[1].created ?? 0),
  );
}
function nextOrder(rec: Record<string, { order?: number }>): number {
  return Math.max(0, ...Object.values(rec).map((v) => v.order ?? 0)) + 1;
}

// ---------- habits ----------
export const habits = () => sorted(items<Habit>('habits'));
export function addHabit(name: string) {
  const all = items<Habit>('habits');
  store.update('habits', { items: { [uid()]: { name, order: nextOrder(all) } } });
}
export function renameHabit(id: string, name: string) {
  store.update('habits', { items: { [id]: { name } } });
}
export function removeHabit(id: string) {
  store.update('habits', { items: { [id]: DEL } });
}
export function toggleHabit(id: string, date: string) {
  const done = !!day(date).habits?.[id];
  setDay(date, { habits: { [id]: done ? DEL : true } });
}
/** Consecutive days done, counting back from `date` (today counts only if done). */
export function habitStreak(id: string, date: string): number {
  let n = 0;
  let d = date;
  if (!day(d).habits?.[id]) d = addIsoDays(d, -1);
  while (day(d).habits?.[id]) {
    n++;
    d = addIsoDays(d, -1);
  }
  return n;
}

// ---------- streaks ("days since") ----------
export const MILESTONES = [1, 3, 7, 14, 21, 30, 60, 90, 100, 180, 365, 500, 1000];
export const streaks = () => sorted(items<Streak>('streaks'));
export function streakDays(s: Streak, today = todayIso()): number {
  return daysBetween(s.start, today);
}
export function nextMilestone(n: number): number {
  return MILESTONES.find((m) => m > n) ?? n + 100;
}
export function addStreak(name: string, start = todayIso()) {
  const all = items<Streak>('streaks');
  store.update('streaks', { items: { [uid()]: { name, start, best: 0, order: nextOrder(all) } } });
}
export function slipStreak(id: string) {
  const s = items<Streak>('streaks')[id];
  if (!s) return;
  const cur = Math.max(0, streakDays(s));
  store.update('streaks', { items: { [id]: { start: todayIso(), best: Math.max(s.best ?? 0, cur) } } });
}
export function updateStreak(id: string, patch: Partial<Streak>) {
  store.update('streaks', { items: { [id]: patch } });
}
export function removeStreak(id: string) {
  store.update('streaks', { items: { [id]: DEL } });
}

// ---------- the list ----------
export const listItems = () =>
  Object.entries(items<ListItem>('list')).sort((a, b) => a[1].created - b[1].created);
export function addListItem(title: string): string {
  const id = uid();
  store.update('list', { items: { [id]: { title, created: Date.now() } } });
  return id;
}
export function toggleListItem(id: string) {
  const it = items<ListItem>('list')[id];
  if (!it) return;
  store.update('list', { items: { [id]: it.done ? { done: false, doneAt: DEL } : { done: true, doneAt: todayIso() } } });
}
export function removeListItem(id: string) {
  store.update('list', { items: { [id]: DEL } });
}

// ---------- events ----------
export const allEvents = () => items<PlanEvent>('events');
export function occursOn(ev: PlanEvent, date: string): boolean {
  if (ev.skip?.[date]) return false;
  if (!ev.repeat || ev.repeat.length === 0) return ev.date === date;
  if (date < ev.date) return false;
  if (ev.until && date > ev.until) return false;
  return ev.repeat.includes(weekday(fromIso(date)));
}
export interface Occurrence { id: string; ev: PlanEvent; date: string; start: number | null; dur: number; done: boolean }
export function eventsOn(date: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (const [id, ev] of Object.entries(allEvents())) {
    if (!occursOn(ev, date)) continue;
    out.push({
      id, ev, date,
      start: ev.time ? hhmmToMinutes(ev.time) : null,
      dur: ev.dur ?? 60,
      done: !!ev.done?.[date],
    });
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1) || a.ev.title.localeCompare(b.ev.title));
}
export function addEvent(e: Omit<PlanEvent, 'created'>): string {
  const id = uid();
  const clean: Record<string, any> = { ...e, created: Date.now() };
  for (const k of Object.keys(clean)) if (clean[k] === undefined || clean[k] === null) delete clean[k];
  store.update('events', { items: { [id]: clean } });
  return id;
}
export function updateEvent(id: string, patch: Record<string, any>) {
  store.update('events', { items: { [id]: patch } });
}
export function removeEvent(id: string) {
  store.update('events', { items: { [id]: DEL } });
}
export function toggleEventDone(id: string, date: string) {
  const ev = allEvents()[id];
  if (!ev) return;
  updateEvent(id, { done: { [date]: ev.done?.[date] ? DEL : true } });
}
/** Remove one occurrence of a repeating event. */
export function skipOccurrence(id: string, date: string) {
  updateEvent(id, { skip: { [date]: true } });
}
/** Move one occurrence. One-off events move; a repeating event gets a one-off copy. */
export function moveOccurrence(id: string, fromDate: string, toDate: string, time: string | null) {
  const ev = allEvents()[id];
  if (!ev) return;
  if (!ev.repeat || ev.repeat.length === 0) {
    updateEvent(id, { date: toDate, time: time ?? DEL });
    return;
  }
  skipOccurrence(id, fromDate);
  addEvent({ title: ev.title, date: toDate, time, dur: ev.dur, done: ev.done?.[fromDate] ? { [toDate]: true } : undefined });
}

// ---------- maps ----------
export const maps = () => store.get<Maps>('maps');
export const areas = () => sorted(maps().areas ?? {});
export function addArea(title: string): string {
  const id = uid();
  store.update('maps', { areas: { [id]: { title, order: nextOrder(maps().areas ?? {}) } } });
  return id;
}
export function updateArea(id: string, patch: Record<string, any>) {
  store.update('maps', { areas: { [id]: patch } });
}
export function removeArea(id: string) {
  store.update('maps', { areas: { [id]: DEL } });
}
export function addNode(areaId: string, parent: string | null, label: string): string {
  const id = uid();
  const nodes = maps().areas?.[areaId]?.nodes ?? {};
  const siblings = Object.values(nodes).filter((n) => n.parent === parent);
  const order = Math.max(0, ...siblings.map((n) => n.order)) + 1;
  store.update('maps', { areas: { [areaId]: { nodes: { [id]: { label, parent, order } } } } });
  return id;
}
export function renameNode(areaId: string, nodeId: string, label: string) {
  store.update('maps', { areas: { [areaId]: { nodes: { [nodeId]: { label } } } } });
}
export function removeNode(areaId: string, nodeId: string) {
  const nodes = maps().areas?.[areaId]?.nodes ?? {};
  const doomed = new Set<string>([nodeId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, n] of Object.entries(nodes)) {
      if (n.parent && doomed.has(n.parent) && !doomed.has(id)) {
        doomed.add(id);
        grew = true;
      }
    }
  }
  const patch: Record<string, any> = {};
  doomed.forEach((id) => (patch[id] = DEL));
  store.update('maps', { areas: { [areaId]: { nodes: patch } } });
}
export function nodeChildren(nodes: Record<string, MapNode>, parent: string | null): Array<[string, MapNode]> {
  return Object.entries(nodes).filter(([, n]) => n.parent === parent).sort((a, b) => a[1].order - b[1].order);
}

// ---------- notes ----------
export const notes = () => Object.entries(items<Note>('notes')).sort((a, b) => b[1].updated - a[1].updated);
export function addNote(): string {
  const id = uid();
  const now = Date.now();
  store.update('notes', { items: { [id]: { title: '', body: '', created: now, updated: now } } });
  return id;
}
export function updateNote(id: string, patch: Partial<Note>) {
  store.update('notes', { items: { [id]: { ...patch, updated: Date.now() } } });
}
export function removeNote(id: string) {
  store.update('notes', { items: { [id]: DEL } });
}

// ---------- wheel ----------
export const WHEEL_AREAS: Array<{ key: string; label: string }> = [
  { key: 'body', label: 'Kropp' },
  { key: 'mind', label: 'Sinne' },
  { key: 'work', label: 'Skola/jobb' },
  { key: 'money', label: 'Pengar' },
  { key: 'love', label: 'Kärlek' },
  { key: 'family', label: 'Familj' },
  { key: 'fun', label: 'Kul' },
  { key: 'growth', label: 'Utveckling' },
];
export function wheel(): Record<string, number> {
  const r = store.get<Wheel>('wheel').ratings ?? {};
  const out: Record<string, number> = {};
  for (const a of WHEEL_AREAS) out[a.key] = r[a.key] ?? 5;
  return out;
}
export const wheelRated = () => Object.keys(store.get<Wheel>('wheel').ratings ?? {}).length > 0;
export function setRating(key: string, v: number) {
  store.update('wheel', { ratings: { [key]: Math.max(0, Math.min(10, Math.round(v))) } });
}

// ---------- calendar config ----------
export const calendarCfg = () => store.get<CalendarCfg>('calendar');

// ---------- goal milestones ----------
export function milestones() {
  return Object.entries(profile().goal?.milestones ?? {}).sort((a, b) => a[1].order - b[1].order);
}
export function addMilestone(title: string) {
  const ms = profile().goal?.milestones ?? {};
  setProfile({ goal: { milestones: { [uid()]: { title, order: nextOrder(ms) } } } });
}
export function toggleMilestone(id: string) {
  const m = profile().goal?.milestones?.[id];
  if (m) setProfile({ goal: { milestones: { [id]: { done: !m.done } } } });
}
export function removeMilestone(id: string) {
  setProfile({ goal: { milestones: { [id]: DEL } } });
}

export const todayKey = () => iso(new Date());
