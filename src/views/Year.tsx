import { useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { AddInput, Card, Check, EditText, Modal, toast, useNow } from '../components/ui';
import { MONTHS_SHORT, addIsoDays, capitalize, daysInYear, fromIso, iso, shortDate, weekday, DAYS } from '../lib/date';
import {
  WHEEL_AREAS, addMilestone, areas, day, daysOfYear, habits, maps, milestones, nodeChildren, profile,
  removeMilestone, setDay, setProfile, setRating, streaks, toggleMilestone, wheel, wheelRated,
} from '../lib/model';
import { DEL, useStore } from '../lib/store';
import { ENERGY, MOODS } from './Today';

const YEAR = 2027;

export function Year() {
  useStore();
  return (
    <div class="year-grid">
      <Intro />
      <Radar />
      <Bars />
      <Pixels />
    </div>
  );
}

function lowest(r: Record<string, number>) {
  let best = WHEEL_AREAS[0];
  for (const a of WHEEL_AREAS) if (r[a.key] < r[best.key]) best = a;
  return best;
}

function claudePrompt(): string {
  const p = profile();
  const r = wheel();
  const low = lowest(r);
  const ms = milestones().map(([, m]) => `- [${m.done ? 'x' : ' '}] ${m.title}`);
  const focus = areas().map(([, a]) => {
    const kids = nodeChildren(a.nodes ?? {}, null).map(([, n]) => n.label);
    return `- ${a.title}${kids.length ? ': ' + kids.join(', ') : ''}`;
  });
  const hs = habits().map(([, h]) => h.name);
  const st = streaks().map(([, s]) => s.name);
  return [
    `Det här är min plan för ${YEAR}, från min planner.`,
    '',
    `Årets ord: ${p.word || '(inte valt)'}`,
    `Huvudmål: ${p.goal?.title || '(inte valt)'}`,
    ms.length ? `Delmål:\n${ms.join('\n')}` : '',
    focus.length ? `Fokusområden (${maps().center || 'mitt ' + YEAR}):\n${focus.join('\n')}` : '',
    `Livshjulet (0–10): ${WHEEL_AREAS.map((a) => `${a.label} ${r[a.key]}`).join(', ')}. Lägst just nu: ${low.label}.`,
    hs.length ? `Dagliga vanor: ${hs.join(', ')}.` : '',
    st.length ? `Saker jag slutar med: ${st.join(', ')}.` : '',
    '',
    `Hjälp mig göra det här till en konkret plan för ${YEAR}. Ställ en fråga i taget, börja med ${low.label.toLowerCase()} och huvudmålet. ` +
      'När du vet nog: ge mig 3 delmål per fokusområde, en vecka-för-vecka-start för januari och vilka vanor jag ska bocka av varje dag.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

function Intro() {
  const p = profile();
  const ms = milestones();
  return (
    <Card class="ya-intro" tint>
      <div class="row between" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div class="grow" style={{ minWidth: 220 }}>
          <span class="label">Årets ord</span>
          <EditText class="input bare display gold year-word-input" value={p.word ?? ''} placeholder="ETT ORD" onSave={(v) => setProfile({ word: v.trim().toUpperCase() })} />
          <span class="label" style={{ display: 'block', marginTop: 10 }}>Huvudmål {YEAR}</span>
          <EditText class="input bare goal-input" value={p.goal?.title ?? ''} placeholder="Om du bara gjorde en sak i år…" onSave={(v) => setProfile({ goal: { title: v.trim() } })} />
        </div>
        <div class="ya-milestones">
          <span class="label">Delmål</span>
          <div style={{ marginTop: 4 }}>
            {ms.map(([id, m]) => (
              <div class="lrow" key={id}>
                <Check on={!!m.done} onClick={() => toggleMilestone(id)} />
                <span class={`title ${m.done ? 'strike' : ''}`}>{m.title}</span>
                <div class="actions">
                  <button class="icon-btn sm bare" onClick={() => removeMilestone(id)} aria-label="Ta bort">
                    <Icon name="x" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <AddInput class="add-inline" placeholder="Nytt delmål" onAdd={addMilestone} />
        </div>
      </div>
      <div class="divider" />
      <div class="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <p class="small muted grow" style={{ margin: 0, minWidth: 220 }}>
          Kopiera ditt livshjul och dina mål. Klistra in i Claude så ställer den resten av frågorna.
        </p>
        <button
          class="btn primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(claudePrompt());
              toast('Kopierat. Klistra in i Claude.');
            } catch {
              toast('Kunde inte kopiera – din webbläsare tillät det inte.');
            }
          }}
        >
          <Icon name="copy" /> Kopiera till Claude
        </button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- radar
function Radar() {
  const r = wheel();
  const rated = wheelRated();
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const S = 320;
  const C = S / 2;
  const R = 100;
  const n = WHEEL_AREAS.length;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number) => [C + Math.cos(ang(i)) * (R * v) / 10, C + Math.sin(ang(i)) * (R * v) / 10];
  const poly = WHEEL_AREAS.map((a, i) => pt(i, r[a.key]).join(',')).join(' ');
  const avg = WHEEL_AREAS.reduce((s, a) => s + r[a.key], 0) / n;
  const low = lowest(r);

  const valueAt = (i: number, clientX: number, clientY: number) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const k = S / rect.width;
    const x = (clientX - rect.left) * k - C;
    const y = (clientY - rect.top) * k - C;
    const proj = x * Math.cos(ang(i)) + y * Math.sin(ang(i));
    return Math.max(0, Math.min(10, Math.round((proj / R) * 10)));
  };

  const onDown = (i: number, key: string) => (e: PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDragKey(key);
    const move = (ev: PointerEvent) => {
      const v = valueAt(i, ev.clientX, ev.clientY);
      if (v !== wheel()[key]) setRating(key, v);
    };
    const up = () => {
      setDragKey(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <Card class="ya-radar" icon="target" title="Livshjulet" right={<span class="meta">snitt {avg.toFixed(1).replace('.', ',')}</span>}>
      <svg ref={svgRef} viewBox={`0 0 ${S} ${S}`} class="radar" style={{ touchAction: 'none' }}>
        <defs>
          <radialGradient id="radarFill" cx="50%" cy="50%" r="50%">
            <stop offset="0" stop-color="#a7b0ff" stop-opacity="0.55" />
            <stop offset="1" stop-color="#6f7cf0" stop-opacity="0.35" />
          </radialGradient>
        </defs>
        {[2, 4, 6, 8, 10].map((lv) => (
          <polygon
            points={WHEEL_AREAS.map((_, i) => pt(i, lv).join(',')).join(' ')}
            fill="none"
            stroke={lv === 10 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)'}
            stroke-width="1"
          />
        ))}
        {WHEEL_AREAS.map((_, i) => {
          const [x, y] = pt(i, 10);
          return <line x1={C} y1={C} x2={x} y2={y} stroke="rgba(255,255,255,0.07)" />;
        })}
        <polygon points={poly} fill="url(#radarFill)" stroke="#b5bdff" stroke-width="1.6" style={{ filter: 'drop-shadow(0 0 12px rgba(125,140,255,0.5))', transition: dragKey ? 'none' : 'all 0.4s' }} />
        {WHEEL_AREAS.map((a, i) => {
          const [x, y] = pt(i, r[a.key]);
          const [lx, ly] = pt(i, 12.6);
          const isLow = rated && a.key === low.key;
          return (
            <g>
              <text
                x={lx}
                y={ly}
                text-anchor={Math.abs(lx - C) < 8 ? 'middle' : lx > C ? 'start' : 'end'}
                dominant-baseline="middle"
                class={`radar-label ${isLow ? 'low' : ''}`}
              >
                {a.label.toUpperCase()} {r[a.key]}
              </text>
              <circle cx={x} cy={y} r="16" fill="transparent" style={{ cursor: 'grab' }} onPointerDown={onDown(i, a.key) as any} />
              <circle cx={x} cy={y} r={dragKey === a.key ? 7 : 5} fill={isLow ? '#f4dfaa' : '#eef0ff'} stroke="#6f7cf0" stroke-width="2" style={{ pointerEvents: 'none' }} />
            </g>
          );
        })}
      </svg>
      <div class="small" style={{ marginTop: 4 }}>
        {rated ? (
          <>
            Lägst just nu: <b class="gold" style={{ fontWeight: 700 }}>{low.label}</b>. Börja där.
          </>
        ) : (
          <span class="muted">Dra i punkterna eller staplarna: hur nöjd är du med varje område just nu, 0–10?</span>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- bars
function Bars() {
  const r = wheel();
  const setFromPointer = (key: string, el: HTMLElement, clientX: number) => {
    const rect = el.getBoundingClientRect();
    const v = Math.max(0, Math.min(10, Math.ceil(((clientX - rect.left) / rect.width) * 10)));
    if (v !== wheel()[key]) setRating(key, v);
  };
  return (
    <Card class="ya-bars" icon="pulse" title="Områden" right={<span class="meta">dra i en stapel eller i hjulet</span>}>
      <div class="ya-bars-grid">
        {WHEEL_AREAS.map((a) => (
          <div class="ya-bar">
            <div class="row between">
              <span style={{ fontWeight: 650 }}>{a.label}</span>
              <span class="display gold" style={{ fontSize: 22 }}>{r[a.key]}</span>
            </div>
            <div
              class="segbar"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                const el = e.currentTarget as HTMLElement;
                el.setPointerCapture(e.pointerId);
                setFromPointer(a.key, el, e.clientX);
                const move = (ev: PointerEvent) => setFromPointer(a.key, el, ev.clientX);
                const up = () => {
                  el.removeEventListener('pointermove', move);
                  el.removeEventListener('pointerup', up);
                };
                el.addEventListener('pointermove', move);
                el.addEventListener('pointerup', up);
              }}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <i class={i < r[a.key] ? 'on' : ''} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- year in pixels
const MOOD_COLORS = ['#353a68', '#4f5aa8', '#7f8bf6', '#b4bcff', '#f4dfaa'];

function Pixels() {
  const now = useNow();
  const today = iso(now);
  const logs = daysOfYear(YEAR);
  const logged = Object.values(logs).filter((l) => l.mood).length;
  const [open, setOpen] = useState<string | null>(null);
  const narrow = typeof window !== 'undefined' && window.innerWidth < 760;
  const first = `${YEAR}-01-01`;
  const lead = weekday(fromIso(first)); // empty cells before 1 Jan (Monday-first)
  const total = daysInYear(YEAR);
  const all = Array.from({ length: total }, (_, i) => addIsoDays(first, i));

  const cell = (d: string) => {
    const mood = logs[d]?.mood;
    const style: any = mood ? { background: MOOD_COLORS[mood - 1], boxShadow: mood >= 4 ? `0 0 8px ${MOOD_COLORS[mood - 1]}66` : undefined } : undefined;
    return (
      <button
        class={`px ${d === today ? 'today' : ''} ${d > today ? 'future' : ''} ${mood ? 'on' : ''}`}
        style={style}
        title={`${shortDate(d)}${mood ? ' · ' + MOODS[mood - 1] : ''}`}
        onClick={() => d <= today && setOpen(d)}
        aria-label={shortDate(d)}
      />
    );
  };

  return (
    <Card class="ya-pixels" icon="calendar" title={`Året i pixlar`} right={<span class="meta">{logged} loggade</span>}>
      {today < first && <p class="small muted" style={{ marginTop: -4 }}>Startar 1 januari. Varje dag du checkar in ditt humör blir en pixel.</p>}
      {narrow ? (
        <div class="px-months">
          {MONTHS_SHORT.map((m, mi) => {
            const ds = all.filter((d) => fromIso(d).getMonth() === mi);
            return (
              <div class="px-month">
                <span class="meta">{m}</span>
                <div class="px-row">{ds.map(cell)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div class="px-weeks-wrap">
          <div class="px-weeks">
            {Array.from({ length: lead }, () => (
              <span class="px blank" />
            ))}
            {all.map(cell)}
          </div>
          <div class="px-month-labels">
            {MONTHS_SHORT.map((m) => (
              <span>{m}</span>
            ))}
          </div>
        </div>
      )}
      <div class="row" style={{ gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
        {MOODS.map((m, i) => (
          <span class="row meta" style={{ gap: 5 }}>
            <i class="px" style={{ background: MOOD_COLORS[i], width: 10, height: 10 }} />
            {m}
          </span>
        ))}
        <span class="meta grow" style={{ textAlign: 'right' }}>Ett humör per dag.</span>
      </div>
      {open && <DayModal date={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function DayModal({ date, onClose }: { date: string; onClose: () => void }) {
  const d = day(date);
  return (
    <Modal onClose={onClose}>
      <span class="meta">{capitalize(DAYS[weekday(fromIso(date))])}</span>
      <h3>{shortDate(date)}</h3>
      <div class="meta" style={{ marginBottom: 7 }}>Humör</div>
      <div class="seg">
        {MOODS.map((m, i) => (
          <button class={d.mood === i + 1 ? 'on' : ''} onClick={() => setDay(date, { mood: d.mood === i + 1 ? DEL : i + 1 })}>
            {m}
          </button>
        ))}
      </div>
      <div class="meta" style={{ margin: '12px 0 7px' }}>Energi</div>
      <div class="seg">
        {ENERGY.map((m, i) => (
          <button class={d.energy === i + 1 ? 'on' : ''} onClick={() => setDay(date, { energy: d.energy === i + 1 ? DEL : i + 1 })}>
            {m}
          </button>
        ))}
      </div>
      <div class="meta" style={{ margin: '12px 0 7px' }}>En rad</div>
      <EditText multiline rows={2} value={d.line ?? ''} placeholder="Vad är värt att minnas?" onSave={(v) => setDay(date, { line: v.trim() ? v.trim() : DEL })} />
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button class="btn primary" onClick={onClose}>
          Klar
        </button>
      </div>
    </Modal>
  );
}
