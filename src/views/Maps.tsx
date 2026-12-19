import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { Modal, toast, useFocusOnMount } from '../components/ui';
import {
  addArea, addNode, areas, maps, nodeChildren, removeArea, removeNode, renameNode, updateArea,
} from '../lib/model';
import { store, useStore } from '../lib/store';
import type { MapNode } from '../lib/types';

const NUM = ['noll', 'en', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv'];
const ideas = (n: number) => (n === 1 ? 'en idé' : `${NUM[n] ?? n} idéer`);

function readArea(): string | null {
  const parts = location.hash.replace(/^#/, '').split('/');
  return parts[0] === 'kartor' && parts[1] ? decodeURIComponent(parts[1]) : null;
}

export function Maps() {
  useStore();
  const [areaId, setAreaId] = useState<string | null>(readArea());
  useEffect(() => {
    const on = () => setAreaId(readArea());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const list = areas();
  const current = areaId && maps().areas?.[areaId] ? areaId : null;

  return (
    <div class="maps-view">
      <div class="map-tabs chips-scroll">
        <a class={`chip ${!current ? 'chip-on' : ''}`} href="#kartor">
          <Icon name="orbit" /> Översikt
        </a>
        {list.map(([id, a], i) => (
          <a class={`chip ${current === id ? 'chip-on' : ''}`} href={`#kartor/${id}`}>
            <span class="map-num">{i + 1}</span> {a.title}
          </a>
        ))}
      </div>
      {current ? <AreaMap key={current} areaId={current} /> : <Overview />}
    </div>
  );
}

// ---------------------------------------------------------------- pan & zoom canvas
interface View { x: number; y: number; k: number }
interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

function fitView(bounds: Bounds, el: HTMLElement | null, pad = 60, maxK = 1.15): View {
  if (!el) return { x: 0, y: 0, k: 1 };
  const w = el.clientWidth;
  const h = el.clientHeight;
  const bw = bounds.maxX - bounds.minX + pad * 2;
  const bh = bounds.maxY - bounds.minY + pad * 2;
  const k = Math.min(maxK, w / bw, h / bh);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return { x: w / 2 - cx * k, y: h / 2 - cy * k, k };
}

function Canvas(props: { bounds: Bounds; children: ComponentChildren; svg?: ComponentChildren; onBackground?: () => void; hint?: string; fitKey?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View | null>(null);
  const viewRef = useRef<View | null>(null);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const fit = () => ref.current && setView(fitView(props.bounds, ref.current));

  useLayoutEffect(() => {
    fit();
  }, [props.fitKey]);
  useEffect(() => {
    const onResize = () => fit();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [props.bounds]);

  const zoomAt = (cx: number, cy: number, factor: number) => {
    const v = viewRef.current;
    if (!v) return;
    const k = Math.max(0.3, Math.min(2.5, v.k * factor));
    const f = k / v.k;
    setView({ k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
  };

  useEffect(() => {
    const el = ref.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.5) {
        zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)));
      } else {
        const v = viewRef.current!;
        setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('.mnode, .mbubble, button, input')) return;
    const el = ref.current!;
    el.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    let moved = false;
    let last = { x: e.clientX, y: e.clientY };
    let lastDist = 0;
    const move = (ev: PointerEvent) => {
      if (!pointers.current.has(ev.pointerId)) return;
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const pts = [...pointers.current.values()];
      const v = viewRef.current!;
      if (pts.length >= 2) {
        const [a, b] = pts;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const r = el.getBoundingClientRect();
        if (lastDist) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, dist / lastDist);
        lastDist = dist;
        moved = true;
        return;
      }
      lastDist = 0;
      const dx = ev.clientX - last.x;
      const dy = ev.clientY - last.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      last = { x: ev.clientX, y: ev.clientY };
      setView({ ...v, x: v.x + dx, y: v.y + dy });
    };
    const up = (ev: PointerEvent) => {
      pointers.current.delete(ev.pointerId);
      if (pointers.current.size === 0) {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        if (!moved) props.onBackground?.();
      } else {
        const p = [...pointers.current.values()][0];
        last = { x: p.x, y: p.y };
        lastDist = 0;
      }
    };
    if (pointers.current.size === 1) {
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }
  };

  const v = view ?? { x: 0, y: 0, k: 1 };
  return (
    <div class="card map-canvas" ref={ref} onPointerDown={onDown as any} style={{ touchAction: 'none' }}>
      <div class="map-world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})`, opacity: view ? 1 : 0 }}>
        <svg class="map-svg" style={{ left: props.bounds.minX - 400, top: props.bounds.minY - 400 }} width={props.bounds.maxX - props.bounds.minX + 800} height={props.bounds.maxY - props.bounds.minY + 800}>
          <g transform={`translate(${-(props.bounds.minX - 400)} ${-(props.bounds.minY - 400)})`}>{props.svg}</g>
        </svg>
        {props.children}
      </div>
      <div class="map-controls">
        <button class="icon-btn" onClick={() => ref.current && zoomAt(ref.current.clientWidth / 2, ref.current.clientHeight / 2, 1 / 1.25)} aria-label="Zooma ut">
          <Icon name="minus" />
        </button>
        <button class="icon-btn" onClick={() => ref.current && zoomAt(ref.current.clientWidth / 2, ref.current.clientHeight / 2, 1.25)} aria-label="Zooma in">
          <Icon name="plus" />
        </button>
        <button class="btn sm" onClick={fit}>
          <Icon name="fit" /> Anpassa
        </button>
      </div>
      {props.hint && <div class="map-hint hint">{props.hint}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- overview
function Overview() {
  const list = areas();
  const m = maps();
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const n = list.length;
  const R = n <= 1 ? 210 : n <= 4 ? 230 : 250;
  const pos = list.map((_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n);
    return { x: Math.cos(a) * R, y: Math.sin(a) * R };
  });
  const bounds: Bounds = { minX: -R - 90, maxX: R + 90, minY: -R - 90, maxY: R + 110 };
  const center = m.center || `Mitt ${2027}`;

  return (
    <>
      <Canvas
        bounds={bounds}
        fitKey={`o${n}`}
        svg={pos.map((p) => (
          <line x1={0} y1={0} x2={p.x} y2={p.y} stroke="rgba(170,180,255,0.35)" stroke-width="1.5" stroke-dasharray="3 6" />
        ))}
        hint="Klicka på ett område för att öppna dess karta. Dra för att flytta runt, scrolla för att zooma."
      >
        <button class="mbubble center" style={{ left: 0, top: 0 }} onClick={() => setRenaming(true)}>
          <span class="display">{center}</span>
          <span class="meta">{ideas(n)}</span>
        </button>
        {list.map(([id, a], i) => {
          const kids = Object.keys(a.nodes ?? {}).length;
          return (
            <a class="mbubble area" href={`#kartor/${id}`} style={{ left: pos[i].x, top: pos[i].y, animationDelay: `${i * 0.06}s` }}>
              <span class="mbadge">{i + 1}</span>
              <span class="area-title">{a.title}</span>
              <span class="meta">{kids ? `${kids} ${kids === 1 ? 'gren' : 'grenar'}` : 'Öppna för att börja'}</span>
            </a>
          );
        })}
        <button class="mbubble add" style={{ left: 0, top: R + 70 }} onClick={() => setAdding(true)}>
          <Icon name="plus" /> Nytt område
        </button>
      </Canvas>
      {renaming && (
        <NameModal
          title="Mittenbubblan"
          value={center}
          onSave={(v) => store.update('maps', { center: v })}
          onClose={() => setRenaming(false)}
        />
      )}
      {adding && (
        <NameModal
          title="Nytt område"
          value=""
          placeholder="t.ex. Resor"
          onSave={(v) => {
            const id = addArea(v);
            location.hash = `kartor/${id}`;
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

function NameModal(props: { title: string; value: string; placeholder?: string; onSave: (v: string) => void; onClose: () => void; onDelete?: () => void }) {
  const [v, setV] = useState(props.value);
  const nameRef = useFocusOnMount<HTMLInputElement>();
  return (
    <Modal onClose={props.onClose}>
      <h3>{props.title}</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) props.onSave(v.trim());
          props.onClose();
        }}
      >
        <input ref={nameRef} class="input" value={v} placeholder={props.placeholder} onInput={(e) => setV((e.target as HTMLInputElement).value)} />
        <div class="row" style={{ marginTop: 14 }}>
          {props.onDelete && (
            <button type="button" class="btn ghost danger" onClick={props.onDelete}>
              <Icon name="trash" /> Ta bort
            </button>
          )}
          <span class="grow" />
          <button class="btn primary">Spara</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- area mind map
const NODE_H = 34;
const V_GAP = 12;
const H_GAP = 56;
const ROOT_R = 66;

let measureCtx: CanvasRenderingContext2D | null = null;
function textW(s: string): number {
  if (!measureCtx) {
    measureCtx = document.createElement('canvas').getContext('2d');
    if (measureCtx) measureCtx.font = '600 13px "Inter Variable", Inter, system-ui, sans-serif';
  }
  return (measureCtx?.measureText(s || ' ').width ?? s.length * 7.4) + 30;
}

interface Placed { id: string; label: string; x: number; y: number; w: number; side: 1 | -1; parent: string | null; depth: number }

function layoutTree(nodes: Record<string, MapNode>): Placed[] {
  const top = nodeChildren(nodes, null);
  const right = top.filter((_, i) => i < Math.ceil(top.length / 2));
  const left = top.filter((_, i) => i >= Math.ceil(top.length / 2));
  const out: Placed[] = [];
  const height = (id: string): number => {
    const kids = nodeChildren(nodes, id);
    if (!kids.length) return NODE_H;
    return Math.max(NODE_H, kids.reduce((a, [k]) => a + height(k), 0) + V_GAP * (kids.length - 1));
  };
  const place = (list: Array<[string, MapNode]>, side: 1 | -1, xEdge: number, yCenter: number, parent: string | null, depth: number) => {
    const hs = list.map(([id]) => height(id));
    const total = hs.reduce((a, b) => a + b, 0) + V_GAP * Math.max(0, list.length - 1);
    let y = yCenter - total / 2;
    list.forEach(([id, n], i) => {
      const w = textW(n.label);
      const cy = y + hs[i] / 2;
      const cx = xEdge + (side * w) / 2;
      out.push({ id, label: n.label, x: cx, y: cy, w, side, parent, depth });
      place(nodeChildren(nodes, id), side, xEdge + side * (w + H_GAP), cy, id, depth + 1);
      y += hs[i] + V_GAP;
    });
  };
  place(right, 1, ROOT_R + H_GAP, 0, null, 1);
  place(left, -1, -ROOT_R - H_GAP, 0, null, 1);
  return out;
}

function AreaMap({ areaId }: { areaId: string }) {
  const area = maps().areas?.[areaId];
  const nodes = area?.nodes ?? {};
  const placed = useMemo(() => layoutTree(nodes), [JSON.stringify(nodes)]);
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [areaEdit, setAreaEdit] = useState(false);
  const byId = new Map(placed.map((p) => [p.id, p]));
  const index = areas().findIndex(([id]) => id === areaId);

  const bounds: Bounds = placed.reduce(
    (b, p) => ({
      minX: Math.min(b.minX, p.x - p.w / 2),
      maxX: Math.max(b.maxX, p.x + p.w / 2),
      minY: Math.min(b.minY, p.y - NODE_H),
      maxY: Math.max(b.maxY, p.y + NODE_H),
    }),
    { minX: -ROOT_R - 40, maxX: ROOT_R + 40, minY: -ROOT_R - 30, maxY: ROOT_R + 50 },
  );

  const add = (parent: string | null) => {
    const id = addNode(areaId, parent, '');
    setSel(id);
    setEditing(id);
  };

  const commit = (id: string, label: string) => {
    const t = label.trim();
    if (!t) removeNode(areaId, id);
    else if (t !== nodes[id]?.label) renameNode(areaId, id, t);
    setEditing(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!sel || editing) return;
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        add(sel);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        add(nodes[sel]?.parent ?? null);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        removeNode(areaId, sel);
        setSel(null);
      } else if (e.key === 'Escape') setSel(null);
      else if (e.key === 'F2' || e.key === ' ') {
        e.preventDefault();
        setEditing(sel);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, editing, JSON.stringify(nodes)]);

  if (!area) return null;

  const curves = placed.map((p) => {
    const par = p.parent ? byId.get(p.parent) : null;
    const x1 = par ? par.x + (p.side * par.w) / 2 : p.side * ROOT_R * 0.92;
    const y1 = par ? par.y : 0;
    const x2 = p.x - (p.side * p.w) / 2;
    const y2 = p.y;
    const mx = (x1 + x2) / 2;
    return <path d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`} fill="none" stroke={p.depth === 1 ? 'rgba(170,180,255,0.5)' : 'rgba(170,180,255,0.3)'} stroke-width={p.depth === 1 ? 1.8 : 1.3} />;
  });

  return (
    <>
      <Canvas
        bounds={bounds}
        fitKey={`${areaId}:${placed.length === 0}`}
        svg={curves}
        onBackground={() => {
          setSel(null);
          setEditing(null);
        }}
        hint="Tab går en nivå djupare, Enter lägger till en syskonbubbla. Klicka på en bubbla för att byta namn eller ta bort den. Dra för att flytta runt, scrolla för att zooma."
      >
        <div class="mroot" style={{ left: 0, top: 0 }}>
          <button class="mbubble center root" onClick={() => setAreaEdit(true)}>
            <span class="display">{area.title}</span>
            {index >= 0 && <span class="meta">område {index + 1}</span>}
          </button>
          <button class="icon-btn primary mroot-add" onClick={() => add(null)} aria-label="Ny gren">
            <Icon name="plus" />
          </button>
        </div>
        {placed.map((p) => (
          <div
            class={`mnode ${sel === p.id ? 'sel' : ''} ${p.depth === 1 ? 'd1' : ''}`}
            style={{ left: p.x, top: p.y, width: p.w }}
            onClick={(e) => {
              e.stopPropagation();
              if (sel === p.id) setEditing(p.id);
              else {
                setSel(p.id);
                setEditing(null);
              }
            }}
          >
            {editing === p.id ? (
              <NodeInput value={p.label} onDone={(v) => commit(p.id, v)} onTab={(v) => { commit(p.id, v); if (v.trim()) add(p.id); }} />
            ) : (
              <span class="mnode-label">{p.label || '…'}</span>
            )}
            {sel === p.id && editing !== p.id && (
              <div class={`mnode-tools ${p.side < 0 ? 'left' : ''}`} onClick={(e) => e.stopPropagation()}>
                <button class="icon-btn sm primary" onClick={() => add(p.id)} aria-label="Lägg till under">
                  <Icon name="plus" />
                </button>
                <button class="icon-btn sm" onClick={() => setEditing(p.id)} aria-label="Byt namn">
                  <Icon name="pencil" />
                </button>
                <button
                  class="icon-btn sm"
                  onClick={() => {
                    removeNode(areaId, p.id);
                    setSel(null);
                  }}
                  aria-label="Ta bort"
                >
                  <Icon name="trash" />
                </button>
              </div>
            )}
          </div>
        ))}
        {placed.length === 0 && (
          <div class="map-empty" style={{ left: 0, top: ROOT_R + 70 }}>
            Tryck på + för att lägga till första grenen.
          </div>
        )}
      </Canvas>
      {areaEdit && (
        <NameModal
          title="Område"
          value={area.title}
          onSave={(v) => updateArea(areaId, { title: v })}
          onClose={() => setAreaEdit(false)}
          onDelete={() => {
            removeArea(areaId);
            setAreaEdit(false);
            location.hash = 'kartor';
            toast(`${area.title} togs bort`);
          }}
        />
      )}
    </>
  );
}

function NodeInput({ value, onDone, onTab }: { value: string; onDone: (v: string) => void; onTab: (v: string) => void }) {
  const [v, setV] = useState(value);
  const done = useRef(false);
  const ref = useFocusOnMount<HTMLInputElement>();
  const finish = (fn: (v: string) => void) => {
    if (done.current) return;
    done.current = true;
    fn(v);
  };
  return (
    <input
      ref={ref}
      class="mnode-input"
      value={v}
      placeholder="Namn…"
      onInput={(e) => setV((e.target as HTMLInputElement).value)}
      onBlur={() => finish(onDone)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(onDone);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          finish(onTab);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(onDone);
        }
      }}
    />
  );
}
