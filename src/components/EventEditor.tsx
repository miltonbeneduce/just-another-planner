import { useState } from 'preact/hooks';
import { Modal } from './ui';
import { DAYS_SHORT, formatDuration, shortDate } from '../lib/date';
import { allEvents, removeEvent, skipOccurrence, toggleEventDone, updateEvent } from '../lib/model';
import { DEL } from '../lib/store';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];

/** Edit one planner event. `date` is the occurrence that was clicked. */
export function EventEditor({ id, date, onClose }: { id: string; date: string; onClose: () => void }) {
  const ev = allEvents()[id];
  const [title, setTitle] = useState(ev?.title ?? '');
  const [d, setD] = useState(ev?.repeat?.length ? ev.date : (ev?.date ?? date));
  const [time, setTime] = useState(ev?.time ?? '');
  const [dur, setDur] = useState(ev?.dur ?? 60);
  const [repeat, setRepeat] = useState<number[]>(ev?.repeat ?? []);
  if (!ev) return null;
  const isSeries = (ev.repeat?.length ?? 0) > 0;
  const done = !!ev.done?.[date];

  const save = () => {
    updateEvent(id, {
      title: title.trim() || ev.title,
      date: d,
      time: time || DEL,
      dur,
      repeat: repeat.length ? repeat : DEL,
    });
    onClose();
  };

  return (
    <Modal onClose={onClose}>
      <h3>Ändra</h3>
      <label class="field">
        <span>Vad</span>
        <input class="input" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
      </label>
      <div class="row" style={{ gap: 10 }}>
        <label class="field grow">
          <span>{repeat.length ? 'Från' : 'Dag'}</span>
          <input class="input" type="date" value={d} onInput={(e) => setD((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field" style={{ width: 120 }}>
          <span>Tid</span>
          <input class="input" type="time" value={time} onInput={(e) => setTime((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      <label class="field">
        <span>Längd</span>
        <div class="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {DURATIONS.map((m) => (
            <button class={`chip ${dur === m ? 'chip-on' : ''}`} onClick={() => setDur(m)} type="button">
              {formatDuration(m)}
            </button>
          ))}
        </div>
      </label>
      <label class="field">
        <span>Upprepa</span>
        <div class="row" style={{ gap: 6 }}>
          {DAYS_SHORT.map((n, i) => (
            <button
              type="button"
              class={`chip day-chip ${repeat.includes(i) ? 'chip-on' : ''}`}
              onClick={() => setRepeat(repeat.includes(i) ? repeat.filter((x) => x !== i) : [...repeat, i].sort())}
            >
              {n}
            </button>
          ))}
        </div>
      </label>
      <div class="row" style={{ marginTop: 16, flexWrap: 'wrap' }}>
        <button
          class="btn"
          onClick={() => {
            toggleEventDone(id, date);
            onClose();
          }}
        >
          {done ? 'Markera som ej klar' : `Klar ${shortDate(date)}`}
        </button>
        <span class="grow" />
        <button class="btn primary" onClick={save}>
          Spara
        </button>
      </div>
      <div class="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        {isSeries && (
          <button
            class="btn ghost danger sm"
            onClick={() => {
              skipOccurrence(id, date);
              onClose();
            }}
          >
            Ta bort bara {shortDate(date)}
          </button>
        )}
        <button
          class="btn ghost danger sm"
          onClick={() => {
            removeEvent(id);
            onClose();
          }}
        >
          {isSeries ? 'Ta bort alla' : 'Ta bort'}
        </button>
      </div>
    </Modal>
  );
}
