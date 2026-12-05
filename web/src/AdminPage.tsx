import { useCallback, useEffect, useState } from 'react';
import { adminApi, bookingLinks, type AdminBooking, type AdminData, type EditableService, type MyBusiness, type ScheduleDay } from './api';
import { ScheduleEditor, ServicesEditor, ShareLinks, validateSchedule, validateServices } from './editors';
import { dateTimeIn, timeIn } from './format';
import { confirmAction, haptic, tg } from './telegram';

type Tab = 'bookings' | 'services' | 'schedule' | 'profile';
const TABS: [Tab, string][] = [
  ['bookings', 'Записи'],
  ['services', 'Послуги'],
  ['schedule', 'Графік'],
  ['profile', 'Профіль'],
];

export default function AdminPage() {
  const [businesses, setBusinesses] = useState<MyBusiness[] | null>(null);
  const [bizId, setBizId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!tg) return;
    adminApi
      .myBusinesses()
      .then((r) => {
        setBusinesses(r.businesses);
        setBizId(r.businesses[0]?.id ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (!tg) {
    return (
      <div className="centered">
        <p>Кабінет доступний у Telegram.<br />Відкрийте бота і натисніть «Мій бізнес».</p>
      </div>
    );
  }
  if (error) return <div className="centered">😕 {error}</div>;
  if (!businesses) return <div className="centered"><div className="spinner" /></div>;
  if (!businesses.length || !bizId) {
    return (
      <div className="centered">
        <div>
          <p>У вас ще немає бізнесу в сервісі.</p>
          <a className="primary block" href="/setup">
            Створити за 5 хвилин
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      {businesses.length > 1 && (
        <select className="biz-select" value={bizId} onChange={(e) => setBizId(e.target.value)}>
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      <Dashboard key={bizId} bizId={bizId} />
    </div>
  );
}

function Dashboard({ bizId }: { bizId: string }) {
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<Tab>('bookings');
  const [error, setError] = useState('');

  const reload = useCallback(() => adminApi.load(bizId).then(setData).catch((e: Error) => setError(e.message)), [bizId]);
  useEffect(() => {
    reload();
  }, [reload]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <div className="spinner" />;

  return (
    <>
      <header className="biz">
        <h1>{data.business.name}</h1>
      </header>
      <nav className="tabs">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'bookings' && <BookingsTab bizId={bizId} tz={data.business.timezone} />}
      {tab === 'services' && <ServicesTab bizId={bizId} initial={data.services} onSaved={reload} />}
      {tab === 'schedule' && <ScheduleTab bizId={bizId} initial={data.schedule} onSaved={reload} />}
      {tab === 'profile' && <ProfileTab data={data} onSaved={reload} />}
    </>
  );
}

// ---------- Записи ----------

function BookingsTab({ bizId, tz }: { bizId: string; tz: string }) {
  const [list, setList] = useState<AdminBooking[] | null>(null);
  const [fields, setFields] = useState<{ id: string; label: string }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(
    () =>
      adminApi
        .bookings(bizId)
        .then((r) => {
          setList(r.bookings);
          setFields(r.formFields);
        })
        .catch((e: Error) => setError(e.message)),
    [bizId],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function act(b: AdminBooking, action: 'confirm' | 'cancel') {
    if (action === 'cancel' && !(await confirmAction(`Скасувати запис ${b.client.name}? Клієнт отримає повідомлення.`))) return;
    setBusy(b.id);
    try {
      await (action === 'confirm' ? adminApi.confirmBooking(bizId, b.id) : adminApi.cancelBooking(bizId, b.id));
      haptic('success');
      await load();
    } catch (e) {
      haptic('error');
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!list) return <div className="spinner" />;
  if (!list.length) return <p className="muted center">Найближчим часом записів немає.<br />Поділіться посиланням у вкладці «Профіль».</p>;

  // групуємо за днями
  const groups = new Map<string, AdminBooking[]>();
  for (const b of list) {
    const day = new Intl.DateTimeFormat('uk-UA', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(b.starts_at));
    groups.set(day, [...(groups.get(day) ?? []), b]);
  }

  return (
    <div>
      {[...groups.entries()].map(([day, items]) => (
        <section key={day} className="day-group">
          <h3>{day}</h3>
          <ul className="list">
            {items.map((b) => (
              <li key={b.id} className="booking">
                <div className="booking-time">{timeIn(b.starts_at, tz)}</div>
                <div className="card-main">
                  <strong>{b.service.name}</strong>
                  <span>
                    {b.client.name}
                    {b.client.phone && (
                      <>
                        {' · '}
                        <a href={`tel:${b.client.phone}`}>{b.client.phone}</a>
                      </>
                    )}
                  </span>
                  <span className="muted small">👤 {b.staff.name}</span>
                  {fields
                    .filter((f) => b.answers?.[f.id] !== undefined && b.answers[f.id] !== '' && b.answers[f.id] !== false)
                    .map((f) => (
                      <span key={f.id} className="muted small">
                        {f.label}: {b.answers[f.id] === true ? 'так' : String(b.answers[f.id])}
                      </span>
                    ))}
                  {b.client_comment && <span className="muted small">💬 {b.client_comment}</span>}
                  {b.status === 'pending' ? (
                    <span className="badge warn">🕐 Чекає на ваше підтвердження</span>
                  ) : b.client_confirmed_at ? (
                    <span className="badge ok">✅ Клієнт підтвердив візит</span>
                  ) : null}
                  <div className="row actions">
                    {b.status === 'pending' && (
                      <button className="primary small-btn" disabled={busy === b.id} onClick={() => act(b, 'confirm')}>
                        Підтвердити
                      </button>
                    )}
                    <button className="secondary small-btn" disabled={busy === b.id} onClick={() => act(b, 'cancel')}>
                      Скасувати
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="muted small center">Показано записи на 30 днів уперед · {dateTimeIn(new Date().toISOString(), tz)}</p>
    </div>
  );
}

// ---------- Збереження з кнопкою ----------

function SaveBar({ onSave, saving, saved, error }: { onSave: () => void; saving: boolean; saved: boolean; error: string }) {
  return (
    <>
      {error && <p className="error">{error}</p>}
      <button className="primary sticky" onClick={onSave} disabled={saving}>
        {saving ? 'Зберігаємо…' : saved ? '✓ Збережено' : 'Зберегти'}
      </button>
    </>
  );
}

function useSaver(save: () => Promise<unknown>, validate: () => string | null, onSaved: () => void) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    const err = validate();
    if (err) return setError(err);
    setSaving(true);
    setError('');
    try {
      await save();
      setSaved(true);
      haptic('success');
      setTimeout(() => setSaved(false), 2000);
      onSaved();
    } catch (e) {
      haptic('error');
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return { run, saving, saved, error };
}

function ServicesTab({ bizId, initial, onSaved }: { bizId: string; initial: EditableService[]; onSaved: () => void }) {
  const [services, setServices] = useState(initial);
  const s = useSaver(() => adminApi.saveServices(bizId, services), () => validateServices(services), onSaved);
  return (
    <section>
      <ServicesEditor value={services} onChange={setServices} />
      <SaveBar onSave={s.run} saving={s.saving} saved={s.saved} error={s.error} />
    </section>
  );
}

function ScheduleTab({ bizId, initial, onSaved }: { bizId: string; initial: ScheduleDay[]; onSaved: () => void }) {
  const [schedule, setSchedule] = useState(initial);
  const s = useSaver(() => adminApi.saveSchedule(bizId, schedule), () => validateSchedule(schedule), onSaved);
  return (
    <section>
      <p className="muted small">Зміни не впливають на вже створені записи.</p>
      <ScheduleEditor value={schedule} onChange={setSchedule} />
      <SaveBar onSave={s.run} saving={s.saving} saved={s.saved} error={s.error} />
    </section>
  );
}

function ProfileTab({ data, onSaved }: { data: AdminData; onSaved: () => void }) {
  const [name, setName] = useState(data.business.name);
  const [address, setAddress] = useState(data.business.address ?? '');
  const [phone, setPhone] = useState(data.business.phone ?? '');
  const s = useSaver(
    () => adminApi.saveProfile(data.business.id, { name: name.trim(), address: address.trim(), phone: phone.trim() }),
    () => (name.trim().length < 2 ? 'Вкажіть назву' : null),
    onSaved,
  );
  return (
    <section>
      <h2>Посилання для запису</h2>
      <ShareLinks links={bookingLinks(data.business.slug, data.botUsername)} name={data.business.name} />
      <h2 className="mt">Дані бізнесу</h2>
      <div className="form">
        <label>
          Назва
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Адреса
          <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <label>
          Телефон
          <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" />
        </label>
        <SaveBar onSave={s.run} saving={s.saving} saved={s.saved} error={s.error} />
      </div>
    </section>
  );
}
