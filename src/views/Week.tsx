import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { Card, Modal, toast, useNow } from '../components/ui';
import { EventEditor } from '../components/EventEditor';
import {
  DAYS_SHORT, MONTHS_SHORT, addDays, addIsoDays, formatDuration, fromIso, iso, minutesToHHMM, shortDay,
  startOfWeek, weekNumber,
} from '../lib/date';
import { addEvent, addListItem, day, eventsOn, habits, moveOccurrence, type Occurrence } from '../lib/model';
import { parseLine } from '../lib/parse';
import { gEventsOn, gcalError, refresh, useGcal, type GOccurrence } from '../lib/gcal';
import { useStore } from '../lib/store';
import { MOODS } from './Today';

const START_H = 6;
const END_H = 24;
const HOUR = 46; // px per hour
const SNAP = 15;

interface Block {
  key: string;
  title: string;
  start: number;
  dur: number;
  date: string;
  done: boolean;
  occ?: Occurrence;
  g?: GOccurrence;
  lane: number;
  lanes: number;
}

function layoutDay(items: Array<Omit<Block, 'lane' | 'lanes'>>): Block[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.dur - a.dur);
  const out: Block[] = [];
  let cluster: Block[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const n = Math.max(1, ...cluster.map((b) => b.lane + 1));
    cluster.forEach((b) => (b.lanes = n));
    out.push(...cluster);
    cluster = [];
  };
  for (const it of sorted) {
    const end = it.start + Math.max(it.dur, 20);
    if (it.start >= clusterEnd && cluster.length) flush();
    const laneEnds: number[] = [];
    for (const b of cluster) laneEnds[b.lane] = Math.max(laneEnds[b.lane] ?? 0, b.start + Math.max(b.dur, 20));
    let lane = 0;
    while (laneEnds[lane] !== undefined && laneEnds[lane] > it.start) lane++;
    cluster.push({ ...it, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, end);
  }
  if (cluster.length) flush();
  return out;
}

interface Drag {
  id: string;
  from: string;
  dur: number;
  title: string;
  offsetMin: number;
  date: string;
  start: number;
  moved: boolean;
}

export function Week() {
  useStore();
  const now = useNow();
  const today = iso(now);
  const [offset, setOffset] = useState(0);
  const weekStart = addDays(startOfWeek(now), offset * 7);
  const days = Array.from({ length: 7 }, (_, i) => iso(addDays(weekStart, i)));
  useGcal(days[0], days[6]);
  const [editing, setEditing] = useState<{ id: string; date: string } | null>(null);
  const [gInfo, setGInfo] = useState<GOccurrence | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const colsRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  // Scroll to the morning (or now) and bring today's column into view.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const focus = offset === 0 ? Math.max(7 * 60, nowMin - 90) : 7 * 60;
    el.scrollTop = ((focus - START_H * 60) / 60) * HOUR;
    const ti = days.indexOf(today);
    if (ti > 0 && el.scrollWidth > el.clientWidth) {
      const colW = (el.scrollWidth - 52) / 7;
      el.scrollLeft = Math.max(0, colW * (ti - 0.3));
    }
  }, [offset]);

  // While dragging on touch screens, stop the page from scrolling.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const block = (e: TouchEvent) => {
      if (dragRef.current) e.preventDefault();
    };
    el.addEventListener('touchmove', block, { passive: false });
    return () => el.removeEventListener('touchmove', block);
  }, []);

  const pointToSlot = (x: number, y: number) => {
    const r = colsRef.current!.getBoundingClientRect();
    const col = Math.max(0, Math.min(6, Math.floor(((x - r.left) / r.width) * 7)));
    const min = START_H * 60 + ((y - r.top) / HOUR) * 60;
    return { date: days[col], min };
  };

  const startDrag = (e: PointerEvent, o: Occurrence) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.currentTarget as HTMLElement;
    const sx = e.clientX;
    const sy = e.clientY;
    const slot = pointToSlot(sx, sy);
    const offsetMin = slot.min - (o.start ?? 0);
    let active = e.pointerType === 'mouse';
    let longPress: number | undefined;
    const pid = e.pointerId;
    const begin = () => {
      active = true;
      try {
        target.setPointerCapture(pid);
      } catch {
        /* pointer already gone */
      }
      setDrag({ id: o.id, from: o.date, dur: o.dur, title: o.ev.title, offsetMin, date: o.date, start: o.start ?? 0, moved: false });
      if (e.pointerType !== 'mouse') navigator.vibrate?.(10);
    };
    if (!active) longPress = window.setTimeout(begin, 280);
    else target.setPointerCapture(pid);

    const move = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) cleanup();
        return;
      }
      const moved = Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4;
      if (!moved && !dragRef.current?.moved) return;
      const s = pointToSlot(ev.clientX, ev.clientY);
      let start = Math.round((s.min - offsetMin) / SNAP) * SNAP;
      start = Math.max(START_H * 60 - 60, Math.min(END_H * 60 - SNAP, start));
      setDrag((d) =>
        d
          ? { ...d, date: s.date, start, moved: true }
          : { id: o.id, from: o.date, dur: o.dur, title: o.ev.title, offsetMin, date: s.date, start, moved: true },
      );
    };
    const up = () => {
      const d = dragRef.current;
      const wasActive = active;
      cleanup();
      if (d && d.moved) {
        if (d.date !== d.from || d.start !== (o.start ?? 0)) {
          moveOccurrence(o.id, d.from, d.date, minutesToHHMM(d.start));
          toast(`${o.ev.title} → ${shortDay(d.date)} ${minutesToHHMM(d.start)}`);
        }
      } else if (wasActive || e.pointerType !== 'mouse') {
        setEditing({ id: o.id, date: o.date });
      }
      setDrag(null);
    };
    const cleanup = () => {
      clearTimeout(longPress);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancel);
      window.removeEventListener('pointerup', up);
    };
    const cancel = () => {
      cleanup();
      setDrag(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', cancel);
    window.addEventListener('pointerup', up);
  };

  const hours = Array.from({ length: END_H - START_H }, (_, i) => START_H + i);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const rangeLabel = `${fromIso(days[0]).getDate()} ${MONTHS_SHORT[fromIso(days[0]).getMonth()]} – ${fromIso(days[6]).getDate()} ${MONTHS_SHORT[fromIso(days[6]).getMonth()]}`;

  return (
    <div class="week-view">
      <WeekHead
        offset={offset}
        setOffset={setOffset}
        title={offset === 0 ? 'Den här veckan' : offset === 1 ? 'Nästa vecka' : offset === -1 ? 'Förra veckan' : `Vecka ${weekNumber(weekStart)}`}
        sub={`v. ${weekNumber(weekStart)} · ${rangeLabel}`}
        today={today}
      />

      <Card class="wk-card">
        <div class="wk-scroll" ref={scrollRef}>
          <div class="wk-inner">
            <div class="wk-head">
              <div class="wk-corner" />
              {days.map((d, i) => (
                <div class={`wk-day ${d === today ? 'today' : ''} ${d < today ? 'past' : ''}`}>
                  <span class="meta">{DAYS_SHORT[i]}</span>
                  <span class="display">{fromIso(d).getDate()}</span>
                </div>
              ))}
            </div>
            <div class="wk-allday">
              <div class="wk-corner meta">hela</div>
              {days.map((d) => {
                const untimed = eventsOn(d).filter((o) => o.start === null);
                const gAll = gEventsOn(d).filter((g) => g.start === null);
                return (
                  <div class={`wk-allday-cell ${d === today ? 'today' : ''}`}>
                    {untimed.map((o) => (
                      <button class={`wk-chip ${o.done ? 'done' : ''}`} onClick={() => setEditing({ id: o.id, date: d })}>
                        {o.ev.title}
                      </button>
                    ))}
                    {gAll.map((g) => (
                      <button class="wk-chip g" style={{ '--c': g.color || 'var(--peri)' } as any} onClick={() => setGInfo(g)}>
                        {g.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
            <div class="wk-body">
              <div class="wk-gutter">
                {hours.map((h) => (
                  <div class="wk-hour" style={{ height: HOUR }}>
                    <span>{String(h).padStart(2, '0')}</span>
                  </div>
                ))}
              </div>
              <div class="wk-cols" ref={colsRef} style={{ height: hours.length * HOUR }}>
                {days.map((d) => {
                  const items: Array<Omit<Block, 'lane' | 'lanes'>> = [];
                  for (const o of eventsOn(d)) {
                    if (o.start === null) continue;
                    items.push({ key: o.id, title: o.ev.title, start: o.start, dur: o.dur, date: d, done: o.done, occ: o });
                  }
                  for (const g of gEventsOn(d)) {
                    if (g.start === null) continue;
                    items.push({ key: 'g' + g.id, title: g.title, start: g.start, dur: g.dur, date: d, done: !!day(d).gdone?.[g.id.replace(/[.~*/[\]]/g, '_')], g });
                  }
                  const blocks = layoutDay(items);
                  return (
                    <div class={`wk-col ${d === today ? 'today' : ''}`} style={{ backgroundSize: `100% ${HOUR}px` }}>
                      {blocks.map((b) => {
                        const top = ((Math.max(b.start, START_H * 60 - 30) - START_H * 60) / 60) * HOUR;
                        const h = Math.max(22, (b.dur / 60) * HOUR - 3);
                        const isDragged = drag?.moved && b.occ && drag.id === b.occ.id && drag.from === d;
                        const style: any = {
                          top: Math.max(0, top),
                          height: h,
                          left: `calc(${(b.lane / b.lanes) * 100}% + 3px)`,
                          width: `calc(${100 / b.lanes}% - 6px)`,
                        };
                        if (b.g) style['--c'] = b.g.color || 'var(--peri)';
                        return (
                          <div
                            class={`wk-ev ${b.g ? 'g' : ''} ${b.done ? 'done' : ''} ${isDragged ? 'origin' : ''} ${h < 34 ? 'tight' : ''}`}
                            style={style}
                            onPointerDown={b.occ ? (e) => startDrag(e as unknown as PointerEvent, b.occ!) : undefined}
                            onClick={b.g ? () => setGInfo(b.g!) : undefined}
                            onContextMenu={(e) => e.preventDefault()}
                          >
                            <span class="wk-ev-title">{b.title}</span>
                            <span class="wk-ev-time">{minutesToHHMM(b.start)}</span>
                          </div>
                        );
                      })}
                      {drag?.moved && drag.date === d && (
                        <div
                          class="wk-ev ghost"
                          style={{
                            top: ((drag.start - START_H * 60) / 60) * HOUR,
                            height: Math.max(22, (drag.dur / 60) * HOUR - 3),
                            left: 3,
                            right: 3,
                          }}
                        >
                          <span class="wk-ev-title">{drag.title}</span>
                          <span class="wk-ev-time">{minutesToHHMM(drag.start)}</span>
                        </div>
                      )}
                      {d === today && nowMin >= START_H * 60 && (
                        <div class="wk-now" style={{ top: ((nowMin - START_H * 60) / 60) * HOUR }} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <div class="hint" style={{ padding: '10px 4px 0' }}>
          Klicka på en plan för att ändra den. Dra för att flytta den{matchMedia('(hover: none)').matches ? ' (håll in först)' : ''}.
        </div>
      </Card>

      <WeekNumbers days={days} today={today} />

      {editing && <EventEditor id={editing.id} date={editing.date} onClose={() => setEditing(null)} />}
      {gInfo && (
        <Modal onClose={() => setGInfo(null)}>
          <div class="row" style={{ gap: 8, marginBottom: 8 }}>
            <span class="plan-dot" style={{ background: gInfo.color || 'var(--peri)' }} />
            <span class="meta">{gInfo.calendar || 'Google Kalender'}</span>
          </div>
          <h3>{gInfo.title}</h3>
          <p class="small muted">
            {shortDay(gInfo.date)} · {gInfo.start === null ? 'hela dagen' : `${minutesToHHMM(gInfo.start)} · ${formatDuration(gInfo.dur)}`}
            {gInfo.location ? ` · ${gInfo.location}` : ''}
          </p>
          <p class="hint">Händelser från Google Kalender ändrar du i Google Kalender.</p>
          <div class="row" style={{ justifyContent: 'flex-end' }}>
            <button class="btn primary" onClick={() => setGInfo(null)}>
              Okej
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function WeekHead(props: { offset: number; setOffset: (n: number) => void; title: string; sub: string; today: string }) {
  const [v, setV] = useState('');
  const err = gcalError();
  const submit = (e: Event) => {
    e.preventDefault();
    const p = parseLine(v, { defaultDate: props.today });
    if (!p) return;
    if (p.kind === 'list') {
      addListItem(p.title);
      toast(`Ingen dag eller tid – “${p.title}” lades i Listan.`);
    } else {
      addEvent({ title: p.title, date: p.date, time: p.time, dur: p.dur ?? 60, repeat: p.repeat });
      toast(`${p.title} → ${shortDay(p.date)}${p.time ? ' ' + p.time : ''}`);
      // jump to the week of the new event
      const target = startOfWeek(fromIso(p.date));
      const cur = startOfWeek(new Date());
      props.setOffset(Math.round((target.getTime() - cur.getTime()) / (7 * 86400000)));
    }
    setV('');
  };
  return (
    <Card class="wk-top">
      <div class="wk-top-row">
        <div class="row" style={{ gap: 6 }}>
          <button class="icon-btn" onClick={() => props.setOffset(props.offset - 1)} aria-label="Förra veckan">
            <Icon name="chevLeft" />
          </button>
          <div class="wk-title">
            <div class="display gold" style={{ fontSize: 28 }}>{props.title}</div>
            <div class="meta">{props.sub}</div>
          </div>
          <button class="icon-btn" onClick={() => props.setOffset(props.offset + 1)} aria-label="Nästa vecka">
            <Icon name="chevRight" />
          </button>
          {props.offset !== 0 && (
            <button class="btn sm" onClick={() => props.setOffset(0)}>
              Idag
            </button>
          )}
        </div>
        <form class="wk-nl" onSubmit={submit}>
          <Icon name="sparkle" size={16} />
          <input class="input" value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} placeholder="Skriv som du skulle säga det: tandläkare tis 16" enterKeyHint="send" />
        </form>
      </div>
      <div class="chips-scroll" style={{ marginTop: 10 }}>
        {['ring mamma tor 11 i 45 min', 'dejt lör 19:30', 'träning varje mån ons fre 17', 'mattetenta 15 jan'].map((c) => (
          <button class="chip" onClick={() => setV(c)}>
            {c}
          </button>
        ))}
        {err && (
          <button class="chip" style={{ color: 'var(--danger)' }} onClick={() => refresh(props.today, addIsoDays(props.today, 7), true)} title={err}>
            <Icon name="refresh" /> Google Kalender: {err.length > 40 ? err.slice(0, 40) + '…' : err}
          </button>
        )}
      </div>
    </Card>
  );
}

function WeekNumbers({ days, today }: { days: string[]; today: string }) {
  const upto = days.filter((d) => d <= today);
  const occ = days.flatMap((d) => eventsOn(d));
  const doneOcc = occ.filter((o) => o.done).length;
  const plannedMin = occ.reduce((a, o) => a + (o.start !== null ? o.dur : 0), 0);
  const logs = upto.map((d) => day(d));
  const avg = (xs: Array<number | undefined>) => {
    const v = xs.filter((x): x is number => typeof x === 'number');
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const water = avg(logs.map((l) => l.water));
  const sleep = avg(logs.map((l) => l.sleep));
  const move = logs.reduce((a, l) => a + (l.move ?? 0), 0);
  const read = logs.reduce((a, l) => a + (l.read ?? 0), 0);
  const hs = habits();
  const habitPct = hs.length && upto.length ? (logs.reduce((a, l) => a + hs.filter(([id]) => l.habits?.[id]).length, 0) / (hs.length * upto.length)) * 100 : null;
  const mood = avg(logs.map((l) => l.mood));
  const fmt = (n: number | null, d = 1) => (n === null ? '–' : n.toFixed(d).replace('.', ','));
  const stats: Array<[string, string, string]> = [
    [String(occ.length), 'planerat', plannedMin ? `${Math.round(plannedMin / 60)} h i kalendern` : 'inget med tid'],
    [`${doneOcc}/${occ.length}`, 'klart', 'av planerat'],
    [fmt(water), 'glas vatten', 'snitt per dag'],
    [fmt(sleep), 'h sömn', 'snitt per natt'],
    [String(move), 'min rörelse', 'totalt'],
    [habitPct === null ? '–' : `${Math.round(habitPct)}%`, 'vanor', 'avbockade'],
    [String(read), 'sidor', 'lästa'],
    [mood === null ? '–' : MOODS[Math.round(mood) - 1], 'humör', 'i snitt'],
  ];
  return (
    <Card icon="pulse" title="Veckan i siffror">
      <div class="wk-stats">
        {stats.map(([v, l, s]) => (
          <div class="wk-stat">
            <div class="display gold">{v}</div>
            <div class="small" style={{ fontWeight: 600 }}>{l}</div>
            <div class="meta">{s}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

