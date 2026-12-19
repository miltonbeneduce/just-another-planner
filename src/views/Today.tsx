import { useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { AddInput, Card, Check, EditText, Modal, Ring, Ticker, toast, useNow } from '../components/ui';
import { EventEditor } from '../components/EventEditor';
import {
  DAYS_LETTER, MONTHS, MONTHS_SHORT, addIsoDays, capitalize, dayOfYear, daysBetween, daysInYear, formatDuration,
  greeting, iso, minutesToHHMM, shortDate, shortDay, weekNumber, weekday, DAYS, fromIso,
} from '../lib/date';
import {
  addEvent, addHabit, addListItem, addStreak, day, eventsOn, habitStreak, habits, listItems, milestones,
  nextMilestone, MILESTONES, profile, removeEvent, removeHabit, removeListItem, removeStreak, renameHabit, setDay,
  setProfile, slipStreak, streakDays, streaks, targets, toggleEventDone, toggleHabit, toggleListItem,
  toggleMilestone, updateStreak,
} from '../lib/model';
import { describeRepeat, parseDump, parseLine } from '../lib/parse';
import { gEventsOn, useGcal } from '../lib/gcal';
import { DEL, useStore } from '../lib/store';
import type { Streak } from '../lib/types';

export function Today() {
  useStore();
  const now = useNow();
  const today = iso(now);
  useGcal(today, addIsoDays(today, 7));
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div class="today-grid">
      <Hero now={now} today={today} />
      <Dump today={today} />
      <Top3 today={today} />
      <Plan today={today} now={now} onEdit={setEditing} />
      <Water today={today} />
      <Sleep today={today} />
      <Move today={today} />
      <Habits today={today} />
      <Reading today={today} />
      <CheckIn today={today} />
      <Streaks today={today} />
      <TheList today={today} />
      <OneLine today={today} />
      <YearCard />
      {editing && <EventEditor id={editing} date={today} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- progress
function todayProgress(today: string): number {
  const t = targets();
  const d = day(today);
  const parts: number[] = [];
  parts.push(Math.min(1, (d.water ?? 0) / t.water));
  parts.push(Math.min(1, (d.move ?? 0) / t.move));
  if (d.sleep !== undefined) parts.push(Math.min(1, d.sleep / t.sleep));
  const hs = habits();
  if (hs.length) parts.push(hs.filter(([id]) => d.habits?.[id]).length / hs.length);
  const evs = eventsOn(today);
  if (evs.length) parts.push(evs.filter((e) => e.done).length / evs.length);
  const top = [1, 2, 3].map((i) => d.top3?.[i]).filter((x) => x?.text);
  if (top.length) parts.push(top.filter((x) => x?.done).length / top.length);
  if (profile().reading?.title) parts.push(Math.min(1, (d.read ?? 0) / t.read));
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
}

interface PlanRow {
  key: string;
  title: string;
  start: number | null;
  sub: string;
  done: boolean;
  google?: boolean;
  color?: string;
  toggle: () => void;
  open?: () => void;
}

function planRows(today: string, onEdit?: (id: string) => void): PlanRow[] {
  const rows: PlanRow[] = [];
  for (const o of eventsOn(today)) {
    const bits: string[] = [];
    if (o.ev.time) bits.push(formatDuration(o.dur));
    if (o.ev.repeat?.length) bits.push(o.ev.repeat.length === 7 ? 'varje dag' : 'upprepas');
    rows.push({
      key: o.id, title: o.ev.title, start: o.start, sub: bits.join(' · '), done: o.done,
      toggle: () => toggleEventDone(o.id, today), open: onEdit ? () => onEdit(o.id) : undefined,
    });
  }
  const gdone = day(today).gdone ?? {};
  for (const g of gEventsOn(today)) {
    const k = g.id.replace(/[.~*/[\]]/g, '_');
    rows.push({
      key: 'g' + g.id, title: g.title, start: g.start,
      sub: [g.start !== null ? formatDuration(g.dur) : 'heldag', g.calendar].filter(Boolean).join(' · '),
      done: !!gdone[k], google: true, color: g.color,
      toggle: () => setDay(today, { gdone: { [k]: gdone[k] ? DEL : true } }),
    });
  }
  return rows.sort((a, b) => (a.start ?? -1) - (b.start ?? -1));
}

// ---------------------------------------------------------------- hero
function Hero({ now, today }: { now: Date; today: string }) {
  const p = profile();
  const pct = Math.round(todayProgress(today) * 100);
  const year = now.getFullYear();
  const target = 2027;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const next = planRows(today).find((r) => r.start !== null && r.start >= nowMin && !r.done);
  let countdown: string;
  let progress: number;
  if (year < target) {
    const left = daysBetween(today, `${target}-01-01`);
    countdown = `${left} ${left === 1 ? 'dag' : 'dagar'} till ${target}`;
    progress = dayOfYear(now) / daysInYear(year);
  } else {
    countdown = `Dag ${dayOfYear(now)} av ${daysInYear(year)}`;
    progress = dayOfYear(now) / daysInYear(year);
  }
  return (
    <Card class="area-hero hero" tint>
      <div class="row between" style={{ alignItems: 'flex-start' }}>
        <div class="stack" style={{ gap: 2 }}>
          <span class="meta">{capitalize(DAYS[weekday(now)])} · vecka {weekNumber(now)}</span>
          <div class="hero-date display">
            <span class="gold">{MONTHS_SHORT[now.getMonth()]}</span>
            <span class="hero-day">{now.getDate()}</span>
          </div>
        </div>
        <Ring value={pct / 100} size={86} stroke={7}>
          <div>
            <div class="display gold" style={{ fontSize: 24 }}>
              <Ticker value={pct} />
              <span style={{ fontSize: 13 }}>%</span>
            </div>
            <div class="meta" style={{ fontSize: 9.5 }}>idag</div>
          </div>
        </Ring>
      </div>
      <div class="hero-greet">
        {greeting(now)}
        {p.name ? `, ${p.name}` : ''}.
      </div>
      <div class="muted small">
        {next ? (
          <>
            Härnäst: <span style={{ color: 'var(--text)' }}>{next.title}</span> kl {minutesToHHMM(next.start!)}.
          </>
        ) : (
          'Inget mer inplanerat idag.'
        )}
      </div>
      <div class="row between" style={{ marginTop: 14, marginBottom: 7 }}>
        <span class="meta">{countdown}</span>
        <span class="meta">
          {capitalize(MONTHS[now.getMonth()])} {year}
        </span>
      </div>
      <div class="bar">
        <i style={{ width: `${progress * 100}%` }} />
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- clear your head
function Dump({ today }: { today: string }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ lines: string[]; undo: () => void } | null>(null);
  const [listening, setListening] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  const sort = () => {
    const parsed = parseDump(text, { defaultDate: today });
    if (!parsed.length) return;
    const created: Array<() => void> = [];
    const lines: string[] = [];
    for (const p of parsed) {
      if (p.kind === 'list') {
        const id = addListItem(p.title);
        created.push(() => removeListItem(id));
        lines.push(`${p.title} → Listan`);
      } else {
        const id = addEvent({ title: p.title, date: p.date, time: p.time, dur: p.dur ?? 60, repeat: p.repeat });
        created.push(() => removeEvent(id));
        const when = p.repeat ? `${describeRepeat(p.repeat)}${p.time ? ' ' + p.time : ''}` : `${p.date === today ? 'idag' : shortDay(p.date)}${p.time ? ' ' + p.time : ''}`;
        lines.push(`${p.title} → ${when}`);
      }
    }
    setText('');
    setResult({ lines, undo: () => created.forEach((f) => f()) });
  };

  const listen = () => {
    if (!SR || listening) return;
    const r = new SR();
    r.lang = 'sv-SE';
    r.interimResults = false;
    r.onresult = (e: any) => {
      const said = Array.from(e.results as ArrayLike<any>).map((x: any) => x[0].transcript).join(' ');
      setText((t) => (t.trim() ? t.replace(/\s*$/, '\n') : '') + said);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    setListening(true);
    r.start();
  };

  const add = (s: string) => {
    setText((t) => (t.trim() ? t.replace(/\s*$/, '\n') : '') + s);
    ref.current?.focus();
  };

  return (
    <Card class="area-dump" icon="sparkle" title="Rensa huvudet" right={<span class="meta">en tanke per rad</span>}>
      <textarea
        ref={ref}
        class="textarea"
        rows={3}
        value={text}
        placeholder={'tandläkare tis 16\ngym varje mån ons fre 7\nköp blommor'}
        onInput={(e) => {
          setText((e.target as HTMLTextAreaElement).value);
          setResult(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) sort();
        }}
      />
      {result ? (
        <div class="dump-result">
          {result.lines.map((l) => (
            <div class="tiny mono" style={{ color: 'var(--text-2)' }}>
              <Icon name="check" size={11} stroke={2.4} /> {l}
            </div>
          ))}
          <button
            class="btn sm ghost"
            onClick={() => {
              result.undo();
              setResult(null);
            }}
          >
            <Icon name="undo" /> Ångra
          </button>
        </div>
      ) : (
        <div class="row" style={{ marginTop: 10, gap: 6 }}>
          {SR && (
            <button class={`icon-btn ${listening ? 'primary' : ''}`} onClick={listen} aria-label="Prata in">
              <Icon name="mic" />
            </button>
          )}
          <div class="chips-scroll grow">
            <button class="chip" onClick={() => add('ring mamma lör 10')}>ring mamma lör 10</button>
            <button class="chip" onClick={() => add('promenad varje dag 18')}>promenad varje dag 18</button>
          </div>
          <button class="btn primary" disabled={!text.trim()} onClick={sort}>
            Sortera <Icon name="arrowRight" />
          </button>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- top 3
function Top3({ today }: { today: string }) {
  const t = day(today).top3 ?? {};
  const ph = ['Det viktigaste idag', 'Sen det här', 'Och det här'];
  const done = [1, 2, 3].filter((i) => t[i]?.done).length;
  return (
    <Card class="area-top" icon="target" title="Topp 3" right={<span class="meta">{done}/3</span>}>
      <div>
        {[1, 2, 3].map((i) => (
          <div class="lrow" key={i}>
            <Check on={!!t[i]?.done} onClick={() => setDay(today, { top3: { [i]: { done: !t[i]?.done } } })} />
            <EditText
              class={`input bare grow ${t[i]?.done ? 'strike' : ''}`}
              value={t[i]?.text ?? ''}
              placeholder={ph[i - 1]}
              onSave={(v) => setDay(today, { top3: { [i]: { text: v } } })}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- plan
function Plan({ today, now, onEdit }: { today: string; now: Date; onEdit: (id: string) => void }) {
  const rows = planRows(today, onEdit);
  const done = rows.filter((r) => r.done).length;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const groups: Array<[string, PlanRow[]]> = [
    ['Hela dagen', rows.filter((r) => r.start === null)],
    ['Morgon', rows.filter((r) => r.start !== null && r.start < 12 * 60)],
    ['Eftermiddag', rows.filter((r) => r.start !== null && r.start >= 12 * 60 && r.start < 17 * 60)],
    ['Kväll', rows.filter((r) => r.start !== null && r.start >= 17 * 60)],
  ];
  return (
    <Card class="area-plan plan" icon="clock" title="Dagens plan" right={<span class="meta">{done} av {rows.length}</span>}>
      <div class="plan-body">
        {rows.length === 0 && <div class="empty">Inget planerat ännu. Skriv nedan, eller i Rensa huvudet.</div>}
        {groups.map(([name, list]) =>
          list.length ? (
            <div class="plan-group" key={name}>
              <div class="plan-group-name">{name}</div>
              {list.map((r) => {
                const past = r.start !== null && r.start + 30 < nowMin;
                return (
                  <div class={`plan-row ${r.done ? 'done' : ''} ${past && !r.done ? 'past' : ''}`} key={r.key}>
                    <span class="plan-time mono">{r.start === null ? '' : minutesToHHMM(r.start)}</span>
                    <span class="plan-dot" style={r.google && r.color ? { background: r.color, boxShadow: `0 0 8px ${r.color}` } : undefined} />
                    <button class="plan-title" onClick={r.open} disabled={!r.open} style={{ cursor: r.open ? 'pointer' : 'default' }}>
                      <span class={r.done ? 'strike' : ''}>{r.title}</span>
                      {r.sub && <span class="plan-sub">{r.google && <Icon name="google" size={11} />} {r.sub}</span>}
                    </button>
                    <Check on={r.done} onClick={r.toggle} />
                  </div>
                );
              })}
            </div>
          ) : null,
        )}
      </div>
      <AddInput
        class="plan-add"
        placeholder="Lägg till idag: lunch med Sam 13"
        onAdd={(v) => {
          const p = parseLine(v, { defaultDate: today });
          if (!p) return;
          if (p.kind === 'list') addEvent({ title: p.title, date: today, dur: 30 });
          else addEvent({ title: p.title, date: p.date, time: p.time, dur: p.dur ?? 60, repeat: p.repeat });
          if (p.kind === 'event' && p.date !== today) toast(`${p.title} lades på ${shortDay(p.date)}`);
        }}
      />
    </Card>
  );
}

// ---------------------------------------------------------------- water
function Glass({ level }: { level: number }) {
  const l = Math.max(0, Math.min(1, level));
  const top = 14 + (1 - l) * 70;
  return (
    <svg class="glass" viewBox="0 0 64 92" width="64" height="92" aria-hidden="true">
      <defs>
        <clipPath id="glassClip">
          <path d="M9 8 L55 8 L50 84 Q49.5 88 45 88 L19 88 Q14.5 88 14 84 Z" />
        </clipPath>
        <linearGradient id="waterGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#e7ebff" />
          <stop offset="1" stop-color="#9aa6ff" />
        </linearGradient>
      </defs>
      <g clip-path="url(#glassClip)">
        <rect x="0" y="0" width="64" height="92" fill="rgba(255,255,255,0.04)" />
        <g style={{ transform: `translateY(${top}px)`, transition: 'transform 0.8s cubic-bezier(.2,.8,.2,1)' }}>
          <path class="wave" d="M-64 4 Q-48 0 -32 4 T0 4 T32 4 T64 4 T96 4 T128 4 V100 H-64 Z" fill="url(#waterGrad)" opacity="0.95" />
        </g>
      </g>
      <path d="M9 8 L55 8 L50 84 Q49.5 88 45 88 L19 88 Q14.5 88 14 84 Z" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.6" />
      <path d="M15 14 L13.5 60" stroke="rgba(255,255,255,0.25)" stroke-width="2.5" stroke-linecap="round" />
    </svg>
  );
}

function Water({ today }: { today: string }) {
  const goal = targets().water;
  const w = day(today).water ?? 0;
  const set = (n: number) => setDay(today, { water: Math.max(0, Math.min(30, n)) });
  return (
    <Card class="area-water" icon="drop" title="Vatten">
      <div class="water">
        <Glass level={w / goal} />
        <div class="stack" style={{ gap: 8 }}>
          <div class="display gold big-num">
            <Ticker value={w} />
            <span class="per">/{goal}</span>
          </div>
          <div class="dots">
            {Array.from({ length: goal }, (_, i) => (
              <i class={i < w ? 'on' : ''} />
            ))}
          </div>
          <div class="row" style={{ gap: 6 }}>
            <button class="icon-btn" onClick={() => set(w - 1)} aria-label="Ett glas mindre">
              <Icon name="minus" />
            </button>
            <button class="icon-btn primary" onClick={() => set(w + 1)} aria-label="Ett glas till">
              <Icon name="plus" />
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- sleep
function Sleep({ today }: { today: string }) {
  const goal = targets().sleep;
  const s = day(today).sleep;
  const days = Array.from({ length: 7 }, (_, i) => addIsoDays(today, i - 6));
  const vals = days.map((d) => day(d).sleep);
  const logged = vals.filter((v): v is number => v !== undefined);
  const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
  const set = (v: number) => setDay(today, { sleep: Math.max(0, Math.min(14, Math.round(v * 2) / 2)) });
  const max = Math.max(goal + 2, ...logged);
  return (
    <Card
      class="area-sleep"
      icon="moon"
      title="Sömn"
      right={<span class="meta">{avg !== null ? `${logged.length} nätter snitt ${avg.toFixed(1).replace('.', ',')} h` : `mål ${goal} h`}</span>}
    >
      <div class="row between">
        <div class="display gold big-num">
          {s === undefined ? '–' : <Ticker value={s} decimals={s % 1 ? 1 : 0} />}
          <span class="per">h</span>
        </div>
        <div class="row" style={{ gap: 6 }}>
          <button class="icon-btn" onClick={() => set(s === undefined ? goal - 0.5 : s - 0.5)} aria-label="Mindre sömn">
            <Icon name="minus" />
          </button>
          <button class="icon-btn primary" onClick={() => set(s === undefined ? goal : s + 0.5)} aria-label="Mer sömn">
            <Icon name="plus" />
          </button>
        </div>
      </div>
      <div class="sleep-bars">
        <div class="goal-line" style={{ bottom: `${(goal / max) * 100}%` }} />
        {days.map((d, i) => (
          <div class="sleep-col">
            <div class="sleep-track">
              <i
                class={`${d === today ? 'today' : ''} ${vals[i] !== undefined && vals[i]! >= goal ? 'met' : ''}`}
                style={{ height: `${((vals[i] ?? 0) / max) * 100}%` }}
                title={vals[i] !== undefined ? `${vals[i]} h` : 'ej loggat'}
              />
            </div>
            <span class="meta">{DAYS_LETTER[weekday(fromIso(d))]}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- move
function Move({ today }: { today: string }) {
  const goal = targets().move;
  const m = day(today).move ?? 0;
  const set = (n: number) => setDay(today, { move: Math.max(0, Math.min(600, n)) });
  return (
    <Card class="area-move" icon="move" title="Rörelse" right={<span class="meta">mål {goal} min</span>}>
      <div class="move">
        <Ring value={m / goal} size={92} stroke={7}>
          <div>
            <div class="display gold" style={{ fontSize: 28 }}>
              <Ticker value={m} />
            </div>
            <div class="meta" style={{ fontSize: 10 }}>min</div>
          </div>
        </Ring>
        <div class="move-btns">
          <button class="btn primary" onClick={() => set(m + 10)}>+ 10</button>
          <button class="btn" onClick={() => set(m + 5)}>+ 5</button>
          <div class="row" style={{ gap: 6 }}>
            <button class="btn sm grow" onClick={() => set(m - 10)}>−10</button>
            <button class="btn sm grow" onClick={() => set(m - 5)}>−5</button>
          </div>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- habits
function Habits({ today }: { today: string }) {
  const hs = habits();
  const d = day(today);
  const done = hs.filter(([id]) => d.habits?.[id]).length;
  const week = Array.from({ length: 7 }, (_, i) => addIsoDays(today, i - 6));
  const [edit, setEdit] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <Card
      class="area-habits"
      icon="repeat"
      title="Vanor"
      right={
        <>
          <span class="meta">{done}/{hs.length} idag</span>
          <button class="icon-btn sm" onClick={() => setAdding(!adding)} aria-label="Ny vana">
            <Icon name="plus" />
          </button>
        </>
      }
    >
      {hs.length === 0 && !adding && <div class="empty">Inga vanor än. Tryck + för att lägga till en.</div>}
      {hs.map(([id, h]) => {
        const on = !!d.habits?.[id];
        const st = habitStreak(id, today);
        return (
          <div class="lrow" key={id}>
            <Check on={on} onClick={() => toggleHabit(id, today)} />
            <button class={`title ellipsis habit-name ${on ? 'strike' : ''}`} onClick={() => setEdit(id)}>
              {h.name}
            </button>
            <div class="week-dots" title="Senaste 7 dagarna">
              {week.map((w) => (
                <i class={`${day(w).habits?.[id] ? 'on' : ''} ${w === today ? 'today' : ''}`} />
              ))}
            </div>
            <span class="meta streak-n">{st ? `${st}d` : ''}</span>
          </div>
        );
      })}
      {adding && (
        <AddInput
          class="add-inline"
          focus
          placeholder="Ny vana, t.ex. Plugga 30 min"
          onAdd={(v) => {
            addHabit(v);
            setAdding(false);
          }}
        />
      )}
      {edit && (
        <Modal onClose={() => setEdit(null)}>
          <h3>Vana</h3>
          <label class="field">
            <span>Namn</span>
            <EditText value={hs.find(([i]) => i === edit)?.[1].name ?? ''} onSave={(v) => v.trim() && renameHabit(edit, v.trim())} />
          </label>
          <div class="row">
            <button
              class="btn ghost danger"
              onClick={() => {
                removeHabit(edit);
                setEdit(null);
              }}
            >
              <Icon name="trash" /> Ta bort vanan
            </button>
            <span class="grow" />
            <button class="btn primary" onClick={() => setEdit(null)}>
              Klar
            </button>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- reading
function Reading({ today }: { today: string }) {
  const goal = targets().read;
  const r = day(today).read ?? 0;
  const title = profile().reading?.title ?? '';
  const wkStart = addIsoDays(today, -weekday(fromIso(today)));
  let week = 0;
  for (let i = 0; i < 7; i++) {
    const d = addIsoDays(wkStart, i);
    if (d > today) break;
    week += day(d).read ?? 0;
  }
  const set = (n: number) => setDay(today, { read: Math.max(0, Math.min(2000, n)) });
  return (
    <Card class="area-read" icon="book" title="Läsning" right={<span class="meta">idag</span>}>
      <EditText class="input bare book-title" value={title} placeholder="Vilken bok läser du?" onSave={(v) => setProfile({ reading: { title: v } })} />
      <div class="row" style={{ alignItems: 'baseline', gap: 8, margin: '6px 0 10px' }}>
        <span class="display gold big-num">
          <Ticker value={r} />
        </span>
        <span class="muted small">/ {goal} sidor</span>
      </div>
      <div class="bar">
        <i style={{ width: `${Math.min(1, r / goal) * 100}%` }} />
      </div>
      <div class="meta" style={{ margin: '8px 0 10px' }}>
        {Math.max(0, goal - r)} kvar · {week} denna vecka
      </div>
      <div class="row" style={{ gap: 6 }}>
        <button class="btn sm grow" onClick={() => set(r - 5)}>−5</button>
        <button class="btn sm grow" onClick={() => set(r - 1)}>−1</button>
        <button class="btn sm grow primary" onClick={() => set(r + 1)}>+1</button>
        <button class="btn sm grow primary" onClick={() => set(r + 5)}>+5</button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- check-in
export const MOODS = ['Tungt', 'Lågt', 'Okej', 'Bra', 'Toppen'];
export const ENERGY = ['Tom', 'Låg', 'Stabil', 'Hög', 'Full'];

function Signal({ n }: { n: number }) {
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <rect x={i * 4.5} y={12 - (i + 1) * 2.4} width="3" height={(i + 1) * 2.4} rx="1" fill="currentColor" opacity={i < n ? 1 : 0.25} />
      ))}
    </svg>
  );
}

function CheckIn({ today }: { today: string }) {
  const d = day(today);
  const pick = (key: 'mood' | 'energy', v: number) => setDay(today, { [key]: d[key] === v ? DEL : v });
  return (
    <Card class="area-check" icon="pulse" title="Incheckning">
      <div class="meta" style={{ marginBottom: 7 }}>Humör</div>
      <div class="seg">
        {MOODS.map((m, i) => (
          <button class={d.mood === i + 1 ? 'on' : ''} onClick={() => pick('mood', i + 1)}>
            <Signal n={i + 1} />
            {m}
          </button>
        ))}
      </div>
      <div class="meta" style={{ margin: '12px 0 7px' }}>Energi</div>
      <div class="seg">
        {ENERGY.map((m, i) => (
          <button class={d.energy === i + 1 ? 'on' : ''} onClick={() => pick('energy', i + 1)}>
            <Signal n={i + 1} />
            {m}
          </button>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- streaks
function prevMilestone(n: number) {
  return [0, ...MILESTONES].filter((m) => m <= n).at(-1) ?? 0;
}

function StreakRow({ id, s, today }: { id: string; s: Streak; today: string }) {
  const [confirm, setConfirm] = useState(false);
  const [edit, setEdit] = useState(false);
  const n = streakDays(s, today);
  const future = n < 0;
  const next = nextMilestone(Math.max(0, n));
  const prev = prevMilestone(Math.max(0, n));
  const frac = future ? 0 : (n - prev) / (next - prev);
  return (
    <div class="streak">
      <div class="streak-n">
        <span class="display gold">{future ? -n : n}</span>
        <span class="meta">{future ? (n === -1 ? 'dag kvar' : 'dagar kvar') : n === 1 ? 'dag' : 'dagar'}</span>
      </div>
      <div class="grow" style={{ minWidth: 0 }}>
        <button class="streak-name ellipsis" onClick={() => setEdit(true)}>
          {s.name}
        </button>
        <div class="meta">
          {future ? `Startar ${shortDate(s.start)}` : `${next - n} kvar till ${next}${s.best ? ` · bäst ${Math.max(s.best, n)}` : ''}`}
        </div>
        <div class="bar" style={{ marginTop: 7 }}>
          <i style={{ width: `${frac * 100}%` }} />
        </div>
      </div>
      {!future &&
        (confirm ? (
          <div class="stack" style={{ gap: 4 }}>
            <button
              class="btn sm danger"
              onClick={() => {
                slipStreak(id);
                setConfirm(false);
                toast('Nollställd. Ny start idag – det räknas också.');
              }}
            >
              Ja, nollställ
            </button>
            <button class="btn sm ghost" onClick={() => setConfirm(false)}>
              Avbryt
            </button>
          </div>
        ) : (
          <button class="btn sm" onClick={() => setConfirm(true)}>
            Snedsteg
          </button>
        ))}
      {edit && (
        <Modal onClose={() => setEdit(false)}>
          <h3>Streak</h3>
          <label class="field">
            <span>Namn</span>
            <EditText value={s.name} onSave={(v) => v.trim() && updateStreak(id, { name: v.trim() })} />
          </label>
          <label class="field">
            <span>Räknas från</span>
            <input class="input" type="date" value={s.start} onChange={(e) => updateStreak(id, { start: (e.target as HTMLInputElement).value })} />
          </label>
          <div class="row">
            <button
              class="btn ghost danger"
              onClick={() => {
                removeStreak(id);
                setEdit(false);
              }}
            >
              <Icon name="trash" /> Ta bort
            </button>
            <span class="grow" />
            <button class="btn primary" onClick={() => setEdit(false)}>
              Klar
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Streaks({ today }: { today: string }) {
  const list = streaks();
  return (
    <Card class="area-streak" icon="flame" title="Streaks" right={<span class="meta">dagar sedan</span>}>
      <div class="stack" style={{ gap: 14 }}>
        {list.map(([id, s]) => (
          <StreakRow key={id} id={id} s={s} today={today} />
        ))}
        {list.length === 0 && <div class="empty">Något du vill sluta med? Starta en streak.</div>}
      </div>
      <AddInput class="add-inline" placeholder="Starta en: inget socker, inga energidrycker…" onAdd={(v) => addStreak(v)} />
    </Card>
  );
}

// ---------------------------------------------------------------- the list
function TheList({ today }: { today: string }) {
  const items = listItems();
  const visible = items.filter(([, it]) => !it.done || it.doneAt === today);
  const open = items.filter(([, it]) => !it.done).length;
  const doneToday = items.filter(([, it]) => it.done && it.doneAt === today).length;
  return (
    <Card class="area-list" icon="list" title="Listan" right={<span class="meta">{open} öppna · {doneToday} klara</span>}>
      <AddInput placeholder="Lägg till något utan tid" onAdd={(v) => addListItem(v)} />
      <div style={{ marginTop: 6 }}>
        {visible.map(([id, it]) => (
          <div class="lrow" key={id}>
            <Check on={!!it.done} onClick={() => toggleListItem(id)} />
            <span class={`title ${it.done ? 'strike' : ''}`}>{it.title}</span>
            {it.done ? (
              <button class="chip undo-chip" onClick={() => toggleListItem(id)}>
                ÅNGRA
              </button>
            ) : (
              <div class="actions">
                <button
                  class="icon-btn sm bare"
                  title="Till dagens plan"
                  onClick={() => {
                    addEvent({ title: it.title, date: today, dur: 30 });
                    removeListItem(id);
                    toast(`${it.title} ligger nu i dagens plan`);
                  }}
                >
                  <Icon name="arrowRight" />
                </button>
                <button class="icon-btn sm bare" title="Ta bort" onClick={() => removeListItem(id)}>
                  <Icon name="x" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- one line a day
function OneLine({ today }: { today: string }) {
  const past = useMemo(() => {
    const out: Array<[string, string]> = [];
    for (let i = 1; i <= 60 && out.length < 3; i++) {
      const d = addIsoDays(today, -i);
      const l = day(d).line;
      if (l) out.push([d, l]);
    }
    return out;
  }, [today, day(addIsoDays(today, -1)).line]);
  return (
    <Card class="area-line" icon="pencil" title="En rad om dagen">
      <EditText multiline rows={2} value={day(today).line ?? ''} placeholder="Vad är värt att minnas från idag?" onSave={(v) => setDay(today, { line: v.trim() ? v.trim() : DEL })} />
      <div class="stack" style={{ gap: 8, marginTop: 12 }}>
        {past.map(([d, l]) => (
          <div class="small" style={{ color: 'var(--text-2)' }}>
            <span class="mono tiny" style={{ color: 'var(--gold)', marginRight: 8 }}>
              {capitalize(shortDay(d))}
            </span>
            {l}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- 2027 card
function YearCard() {
  const p = profile();
  const next = milestones().find(([, m]) => !m.done);
  return (
    <Card class="area-year yearcard" icon="star" title="2027">
      <a href="#2027" class="yearcard-link">
        <div class="display gold year-word">{p.word || 'Ditt ord'}</div>
        <div class="small" style={{ color: 'var(--text)', marginTop: 4 }}>{p.goal?.title || 'Sätt ditt mål för året'}</div>
      </a>
      {next && (
        <div class="row" style={{ marginTop: 12, gap: 9 }}>
          <Check on={false} onClick={() => toggleMilestone(next[0])} />
          <span class="small" style={{ color: 'var(--text-2)' }}>{next[1].title}</span>
        </div>
      )}
    </Card>
  );
}
