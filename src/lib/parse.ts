// Turns a line typed "the way you'd say it" into an event or a list item.
//   "tandläkare tis 16"            → event, next Tuesday 16:00
//   "gym varje mån ons fre 7"      → repeating event Mon/Wed/Fri 07:00
//   "ring mamma lör 10 i 45 min"   → event, Saturday 10:00, 45 min
//   "köp blommor"                  → list item
// Swedish first, common English forms too ("call Mom thu 11am for 45 min").

import { addDays, fromIso, iso, startOfWeek, weekday } from './date';

export type Parsed =
  | { kind: 'event'; title: string; date: string; time: string | null; dur?: number; repeat?: number[] | null }
  | { kind: 'list'; title: string };

export interface ParseOptions {
  /** Reference "now". */
  now?: Date;
  /** Date to use when the line has a time but no day. Default: today. */
  defaultDate?: string;
}

interface Span { start: number; end: number }

const L = '\\p{L}\\d';
const B = `(?<![${L}])`; // start boundary that understands å, ä, ö
const E = `(?![${L}])`; // end boundary

const DAY_WORDS: Array<[RegExp, number]> = [
  [/^(måndag(ar|en)?|månd?|monday|mon)$/u, 0],
  [/^(tisdag(ar|en)?|tisd?|tuesday|tues?)$/u, 1],
  [/^(onsdag(ar|en)?|onsd?|wednesday|wed)$/u, 2],
  [/^(torsdag(ar|en)?|tors?|thursday|thur?s?|thu)$/u, 3],
  [/^(fredag(ar|en)?|fred?|friday|fri)$/u, 4],
  [/^(lördag(ar|en)?|lörd?|saturday|sat)$/u, 5],
  [/^(söndag(ar|en)?|sönd?|sunday|sun)$/u, 6],
];
const DAY_ALT =
  'måndag(?:ar|en)?|tisdag(?:ar|en)?|onsdag(?:ar|en)?|torsdag(?:ar|en)?|fredag(?:ar|en)?|lördag(?:ar|en)?|söndag(?:ar|en)?|' +
  'monday|tuesday|wednesday|thursday|friday|saturday|sunday|' +
  'månd?|tisd?|onsd?|tors?|fred?|lörd?|sönd?|mon|tues?|wed|thur?s?|thu|fri|sat|sun';

function dayIndex(word: string): number | null {
  for (const [re, i] of DAY_WORDS) if (re.test(word)) return i;
  return null;
}
const isPluralDay = (w: string) => /dagar$/u.test(w);

const MONTHS: Array<[RegExp, number]> = [
  [/^jan(uari|uary)?$/u, 0], [/^feb(ruari|ruary)?$/u, 1], [/^mar(s|ch)?$/u, 2], [/^apr(il)?$/u, 3],
  [/^(maj|may)$/u, 4], [/^jun(i|e)?$/u, 5], [/^jul(i|y)?$/u, 6], [/^aug(usti|ust)?$/u, 7],
  [/^sep(t|tember)?$/u, 8], [/^(okt|oct)(ober)?$/u, 9], [/^nov(ember)?$/u, 10], [/^dec(ember)?$/u, 11],
];
const MONTH_ALT =
  'januari|january|jan|februari|february|feb|mars|march|mar|april|apr|maj|may|juni|june|jun|juli|july|jul|' +
  'augusti|august|aug|september|sept|sep|oktober|october|okt|oct|november|nov|december|dec';
function monthIndex(w: string): number | null {
  for (const [re, i] of MONTHS) if (re.test(w)) return i;
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function parseLine(input: string, opts: ParseOptions = {}): Parsed | null {
  const raw = input.replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const low = raw.toLowerCase();
  const now = opts.now ?? new Date();
  const today = iso(now);
  const spans: Span[] = [];
  const dayTokens: Span[] = [];

  let date: string | null = null;
  let time: string | null = null;
  let dur: number | undefined;
  let repeat: number[] | null = null;
  let eveningDefault = false;

  const overlaps = (s: number, e: number) => spans.some((sp) => s < sp.end && e > sp.start);
  const each = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void, track = false) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(low))) {
      const s = m.index;
      const e = s + m[0].length;
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      if (overlaps(s, e) || fn(m) === false) {
        re.lastIndex = s + 1; // retry from the next character
        continue;
      }
      spans.push({ start: s, end: e });
      if (track) dayTokens.push({ start: s, end: e });
    }
  };

  // 1. Repeats
  each(new RegExp(`${B}(?:varje dag|alla dagar|dagligen|every day|everyday|daily)${E}`, 'gu'), () => {
    repeat = [0, 1, 2, 3, 4, 5, 6];
  }, true);
  each(new RegExp(`${B}(?:varje vardag|alla vardagar|vardagar|every weekday|weekdays)${E}`, 'gu'), () => {
    repeat = [0, 1, 2, 3, 4];
  }, true);
  each(new RegExp(`${B}(?:varje helg|helger|every weekend|weekends)${E}`, 'gu'), () => {
    repeat = [5, 6];
  }, true);
  const listRe = `(?:${DAY_ALT})(?:(?:\\s*,\\s*|\\s*/\\s*|\\s+och\\s+|\\s+and\\s+|\\s+&\\s+|\\s+)(?:${DAY_ALT}))*`;
  each(new RegExp(`${B}(?:varje|every|alla)\\s+(${listRe})${E}`, 'gu'), (m) => {
    const days = daysIn(m[1]);
    if (!days.length) return false;
    repeat = days;
  }, true);
  // Plural day names ("måndagar och torsdagar") also mean "every".
  each(new RegExp(`${B}(${listRe})${E}`, 'gu'), (m) => {
    const words = m[1].split(/[\s,/&]+|och|and/u).filter(Boolean);
    if (!words.some(isPluralDay)) return false;
    repeat = daysIn(m[1]);
  }, true);

  // 2. Relative days
  each(new RegExp(`${B}(?:i\\s*dag|idag|today)${E}`, 'gu'), () => {
    date = today;
  }, true);
  each(new RegExp(`${B}(?:i\\s*kväll|ikväll|tonight|i\\s*afton)${E}`, 'gu'), () => {
    date = today;
    eveningDefault = true;
  }, true);
  each(new RegExp(`${B}(?:i\\s*övermorgon|övermorgon)${E}`, 'gu'), () => {
    date = iso(addDays(now, 2));
  }, true);
  each(new RegExp(`${B}(?:i\\s*morgon|imorgon|imorrn|tomorrow)${E}`, 'gu'), () => {
    date = iso(addDays(now, 1));
  }, true);
  each(new RegExp(`${B}(?:nästa vecka|next week)${E}`, 'gu'), () => {
    date = iso(addDays(startOfWeek(now), 7));
  }, true);

  // 3. Absolute dates
  each(/(?<![\d])(\d{4})-(\d{1,2})-(\d{1,2})(?![\d])/gu, (m) => {
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getMonth() !== +m[2] - 1) return false;
    date = iso(d);
  }, true);
  each(new RegExp(`${B}(?:den\\s+)?(\\d{1,2})(?::e|:a)?\\s+(${MONTH_ALT})\\.?(?:\\s+(\\d{4}))?${E}`, 'gu'), (m) => {
    const mi = monthIndex(m[2]);
    if (mi === null) return false;
    const r = makeDate(+m[1], mi, m[3] ? +m[3] : null, now);
    if (!r) return false;
    date = r;
  }, true);
  each(new RegExp(`${B}(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${E}`, 'gu'), (m) => {
    const mi = monthIndex(m[1]);
    if (mi === null) return false;
    const r = makeDate(+m[2], mi, null, now);
    if (!r) return false;
    date = r;
  }, true);
  each(/(?<![\d.:/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d/])/gu, (m) => {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null;
    const r = makeDate(+m[1], +m[2] - 1, y, now);
    if (!r) return false;
    date = r;
  }, true);

  // 4. Single weekday ("tis", "på torsdag", "nästa fredag")
  each(new RegExp(`${B}(?:(nästa|next)\\s+)?(?:(?:på|on)\\s+)?(${DAY_ALT})${E}`, 'gu'), (m) => {
    const idx = dayIndex(m[2]);
    if (idx === null) return false;
    if (repeat) return false;
    const wd = weekday(now);
    let delta = (idx - wd + 7) % 7;
    if (m[1]) delta = 7 - wd + idx; // a day in next week
    date = iso(addDays(now, delta));
  }, true);

  // 5. Times
  const setTime = (h: number, min: number) => {
    if (h > 23 || min > 59) return false;
    time = `${pad(h)}:${pad(min)}`;
    return true;
  };
  const ampm = (h: number, mer: string) => (mer === 'pm' && h < 12 ? h + 12 : mer === 'am' && h === 12 ? 0 : h);
  // Ranges: "16-17", "kl 9–10:30", "16:00-17:30"
  each(/(?<![\p{L}\d:.])(?:kl\.?\s*|klockan\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?(?![\d])/gu, (m) => {
    const h1 = +m[1], m1 = +(m[2] ?? 0), h2 = +m[3], m2 = +(m[4] ?? 0);
    if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return false;
    const a = h1 * 60 + m1, b = h2 * 60 + m2;
    if (b <= a) return false;
    setTime(h1, m1);
    dur = b - a;
  });
  // 12-hour clock: "4pm", "7:30 am"
  each(/(?<![\p{L}\d:.])(?:at\s+|@\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?![\p{L}])/gu, (m) => {
    const h = +m[1];
    if (h < 1 || h > 12) return false;
    return setTime(ampm(h, m[3]), +(m[2] ?? 0));
  });
  // "kl 16", "kl. 7.30", "klockan 18", "at 9", "@ 9"
  each(/(?<![\p{L}\d])(?:kl\.?|klockan|at|@)\s*(\d{1,2})(?:[:.](\d{2}))?(?![\d])/gu, (m) => setTime(+m[1], +(m[2] ?? 0)));
  // "16:30", "7.45"
  each(/(?<![\d:.,/])(\d{1,2})[:.](\d{2})(?![\d])/gu, (m) => setTime(+m[1], +m[2]));

  // 6. Durations: "i 2h", "1,5 h", "45 min", "för 45 min", "for 2 hours"
  each(
    /(?<![\p{L}\d])(?:(?:i|för|for|in)\s+)?(\d+(?:[.,]\d+)?)\s*(h|tim|timme|timmar|hour|hours|hrs?|min|minuter|minutes|mins?)(?![\p{L}])/gu,
    (m) => {
      const n = parseFloat(m[1].replace(',', '.'));
      if (!(n > 0)) return false;
      const isHours = /^(h|tim|timme|timmar|hour|hours|hrs?)$/u.test(m[2]);
      dur = Math.round(isHours ? n * 60 : n);
    },
  );

  // 7. A bare hour next to a day word ("tis 16", "varje dag 18") or ending the line ("lunch med Sam 13").
  if (!time) {
    each(/(?<![\p{L}\d.,:/-])(\d{1,2})(?![\p{L}\d.,:/%-])/gu, (m) => {
      const h = +m[1];
      if (h > 23) return false;
      const s = m.index, e = s + m[0].length;
      const between = (a: number, b: number) => /^\s*$/u.test(low.slice(a, b));
      const nextToDay = dayTokens.some((t) => (t.end <= s && between(t.end, s)) || (e <= t.start && between(e, t.start)));
      const atEnd = /^\s*$/u.test(low.slice(e)) && h >= 6;
      const afterPrep = /(?:^|\s)(?:vid|runt|ca)\s*$/u.test(low.slice(0, s));
      if (!(nextToDay || atEnd || afterPrep)) return false;
      if (time) return false;
      setTime(h, 0);
    });
  }

  if (!time && eveningDefault) time = '19:00';

  const isEvent = date !== null || time !== null || repeat !== null;
  const title = cleanTitle(raw, spans);
  if (!title) return null;
  if (!isEvent) return { kind: 'list', title };

  let d: string = date ?? opts.defaultDate ?? today;
  if (repeat) {
    // Start the series on its first matching day from today (or the given date).
    const start = date ?? today;
    const rep: number[] = repeat;
    let probe = fromIso(start);
    for (let i = 0; i < 7 && !rep.includes(weekday(probe)); i++) probe = addDays(probe, 1);
    d = iso(probe);
  }
  return { kind: 'event', title, date: d, time, dur, repeat };
}

function daysIn(list: string): number[] {
  const words = list.split(/[\s,/&]+/u).filter((w) => w && w !== 'och' && w !== 'and');
  const out = new Set<number>();
  for (const w of words) {
    const i = dayIndex(w);
    if (i !== null) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

function makeDate(day: number, month: number, year: number | null, now: Date): string | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  let y = year ?? now.getFullYear();
  let d = new Date(y, month, day);
  if (d.getMonth() !== month) return null;
  if (year === null) {
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (d < todayMid) {
      y += 1;
      d = new Date(y, month, day);
    }
  }
  return iso(d);
}

const DANGLING = new Set(['på', 'kl', 'kl.', 'klockan', 'den', 'at', 'on', 'for', 'för', 'i', 'om', 'vid', 'från', 'till', 'and', 'och', 'every', 'varje', '-', '–', ',', '@']);

function cleanTitle(raw: string, spans: Span[]): string {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  for (const sp of sorted) {
    if (sp.start < pos) continue;
    out += raw.slice(pos, sp.start) + ' ';
    pos = sp.end;
  }
  out += raw.slice(pos);
  let words = out.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  // Drop prepositions left dangling at either end or doubled in the middle.
  while (words.length && DANGLING.has(words[words.length - 1].toLowerCase())) words.pop();
  while (words.length && DANGLING.has(words[0].toLowerCase())) words.shift();
  words = words.filter((w, i) => !(DANGLING.has(w.toLowerCase()) && i > 0 && DANGLING.has(words[i - 1].toLowerCase())));
  let t = words.join(' ').replace(/\s+([,.!?])/g, '$1').replace(/^[,.\s]+|[,\s]+$/g, '');
  if (t) t = t[0].toUpperCase() + t.slice(1);
  return t;
}

/** Split a brain dump into lines and parse each. */
export function parseDump(text: string, opts: ParseOptions = {}): Parsed[] {
  return text
    .split(/\n|;/)
    .map((l) => l.replace(/^[\s\-•*–]+/, ''))
    .map((l) => parseLine(l, opts))
    .filter((p): p is Parsed => p !== null);
}

/** Human summary: "tis 16:00 · upprepas mån ons fre". */
export function describeRepeat(days: number[]): string {
  const names = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
  if (days.length === 7) return 'varje dag';
  if (days.join() === '0,1,2,3,4') return 'vardagar';
  if (days.join() === '5,6') return 'helger';
  return 'varje ' + days.map((d) => names[d]).join(' ');
}
