// Спільні редактори для реєстрації і кабінету: послуги, графік, посилання для клієнтів
import { useState } from 'react';
import type { EditableService, ScheduleDay } from './api';
import { shareLink } from './telegram';

// ---------- Послуги ----------

export function ServicesEditor({ value, onChange }: { value: EditableService[]; onChange: (v: EditableService[]) => void }) {
  const update = (i: number, patch: Partial<EditableService>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = () => onChange([...value, { name: '', duration_min: 60, buffer_min: 0, price: null, requires_confirmation: false }]);

  return (
    <div className="editor">
      {value.map((s, i) => (
        <div key={s.id ?? `new-${i}`} className="edit-card">
          <div className="row">
            <input className="grow" placeholder="Назва послуги" value={s.name} onChange={(e) => update(i, { name: e.target.value })} />
            <button type="button" className="icon-btn" onClick={() => remove(i)} aria-label="Видалити">
              🗑
            </button>
          </div>
          <input
            placeholder="Короткий опис для клієнтів (необов'язково)"
            value={s.description ?? ''}
            maxLength={300}
            onChange={(e) => update(i, { description: e.target.value })}
          />
          <div className="row">
            <label className="mini">
              Тривалість, хв
              <input
                type="number"
                inputMode="numeric"
                min={5}
                step={5}
                value={s.duration_min}
                onChange={(e) => update(i, { duration_min: Number(e.target.value) })}
              />
            </label>
            <label className="mini">
              Ціна, грн
              <input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="—"
                value={s.price ?? ''}
                onChange={(e) => update(i, { price: e.target.value === '' ? null : Number(e.target.value) })}
              />
            </label>
            <label className="mini">
              Перерва, хв
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
                value={s.buffer_min}
                onChange={(e) => update(i, { buffer_min: Number(e.target.value) })}
              />
            </label>
          </div>
          <label className="check small">
            <input type="checkbox" checked={s.requires_confirmation} onChange={(e) => update(i, { requires_confirmation: e.target.checked })} />
            Запис лише після мого підтвердження
          </label>
        </div>
      ))}
      <button type="button" className="add-btn" onClick={add}>
        + Додати послугу
      </button>
      <p className="muted small">
        Порожня ціна = «ціна після консультації». Перерва після — час на прибирання чи стерилізацію. Якщо тривалість залежить від
        клієнтки (напр. фарбування), увімкніть «Запис лише після мого підтвердження».
      </p>
    </div>
  );
}

export function validateServices(services: EditableService[]): string | null {
  if (!services.length) return 'Додайте хоча б одну послугу';
  for (const s of services) {
    if (s.name.trim().length < 2) return 'Вкажіть назву для кожної послуги';
    if (!s.duration_min || s.duration_min < 5) return `Перевірте тривалість послуги «${s.name}»`;
  }
  return null;
}

// ---------- Графік ----------

const WEEKDAYS = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', "П'ятниця", 'Субота', 'Неділя'];

export function defaultSchedule(): ScheduleDay[] {
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    enabled: weekday <= 5,
    start: '09:00',
    end: '18:00',
    breakStart: null,
    breakEnd: null,
  }));
}

export function ScheduleEditor({ value, onChange }: { value: ScheduleDay[]; onChange: (v: ScheduleDay[]) => void }) {
  const update = (i: number, patch: Partial<ScheduleDay>) => onChange(value.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const copyToAll = (i: number) => {
    const src = value[i];
    onChange(value.map((d) => (d.enabled ? { ...d, start: src.start, end: src.end, breakStart: src.breakStart, breakEnd: src.breakEnd } : d)));
  };

  return (
    <div className="editor">
      {value.map((d, i) => (
        <div key={d.weekday} className={'edit-card' + (d.enabled ? '' : ' off')}>
          <label className="check">
            <input type="checkbox" checked={d.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
            <strong>{WEEKDAYS[i]}</strong>
            {!d.enabled && <span className="muted small">вихідний</span>}
          </label>
          {d.enabled && (
            <>
              <div className="row">
                <input type="time" value={d.start} onChange={(e) => update(i, { start: e.target.value })} />
                <span>—</span>
                <input type="time" value={d.end} onChange={(e) => update(i, { end: e.target.value })} />
              </div>
              {d.breakStart !== null ? (
                <div className="row">
                  <span className="muted small">Перерва</span>
                  <input type="time" value={d.breakStart} onChange={(e) => update(i, { breakStart: e.target.value })} />
                  <span>—</span>
                  <input type="time" value={d.breakEnd ?? ''} onChange={(e) => update(i, { breakEnd: e.target.value })} />
                  <button type="button" className="icon-btn" onClick={() => update(i, { breakStart: null, breakEnd: null })} aria-label="Прибрати перерву">
                    ✕
                  </button>
                </div>
              ) : (
                <button type="button" className="link-btn small" onClick={() => update(i, { breakStart: '13:00', breakEnd: '14:00' })}>
                  + перерва
                </button>
              )}
              <button type="button" className="link-btn small" onClick={() => copyToAll(i)}>
                Застосувати до всіх робочих днів
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function validateSchedule(days: ScheduleDay[]): string | null {
  const names = WEEKDAYS;
  if (!days.some((d) => d.enabled)) return 'Оберіть хоча б один робочий день';
  for (const d of days) {
    if (!d.enabled) continue;
    const n = names[d.weekday - 1];
    if (!(d.start < d.end)) return `${n}: початок має бути раніше за кінець`;
    if (d.breakStart !== null) {
      if (!d.breakEnd || !(d.start < d.breakStart && d.breakStart < d.breakEnd && d.breakEnd < d.end)) return `${n}: перерва має бути в межах робочого дня`;
    }
  }
  return null;
}

// ---------- Посилання для клієнтів ----------

export function ShareLinks({ links, name }: { links: { telegram: string | null; web: string }; name: string }) {
  const [copied, setCopied] = useState('');
  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(url);
    setTimeout(() => setCopied(''), 1500);
  };
  const main = links.telegram ?? links.web;

  return (
    <div className="share">
      {[links.telegram, links.web].filter(Boolean).map((url) => (
        <div key={url} className="share-row">
          <span className="muted small">{url === links.telegram ? 'Через Telegram' : 'Сайт (для тих, хто без Telegram)'}</span>
          <div className="row">
            <code className="grow">{url!.replace(/^https:\/\//, '')}</code>
            <button type="button" className="secondary small-btn" onClick={() => copy(url!)}>
              {copied === url ? '✓' : 'Копіювати'}
            </button>
          </div>
        </div>
      ))}
      <button type="button" className="primary" onClick={() => shareLink(main, `Онлайн-запис: ${name}`)}>
        Поділитися посиланням
      </button>
      <p className="muted small">Додайте посилання в профіль Instagram, Google Maps, на сайт або роздрукуйте на рецепції.</p>
    </div>
  );
}
