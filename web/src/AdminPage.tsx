import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  adminApi,
  bookingLinks,
  type AdminBooking,
  type AdminData,
  type EditableService,
  type MyBusiness,
  type ScheduleDay,
  type Slot,
  type TimeOff,
} from './api';
import { ScheduleEditor, ServicesEditor, ShareLinks, validateSchedule, validateServices } from './editors';
import { addDays, dayParts, duration, price, timeIn, todayIn } from './format';
import { confirmAction, haptic, tg } from './telegram';
import { BizLogo, BottomBar, Empty, Hero, resizeImage, Sheet } from './ui';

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
        // останній обраний (або щойно створений) бізнес, інакше перший
        const saved = localStorage.getItem('bizId');
        setBizId(r.businesses.find((b) => b.id === saved)?.id ?? r.businesses[0]?.id ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (!tg) {
    return (
      <div className="centered">
        <Empty icon="📱">
          Кабінет доступний у Telegram.
          <br />
          Відкрийте бота і натисніть «Мій бізнес».
        </Empty>
      </div>
    );
  }
  if (error) return <div className="centered">😕 {error}</div>;
  if (!businesses) return <div className="centered"><div className="spinner" /></div>;
  if (!businesses.length || !bizId) {
    return (
      <div className="centered">
        <div>
          <Empty icon="🏢">У вас ще немає бізнесу в сервісі.</Empty>
          <a className="primary block" href="/setup">
            Створити за 5 хвилин
          </a>
        </div>
      </div>
    );
  }

  const switchBiz = (id: string) => {
    localStorage.setItem('bizId', id);
    setBizId(id);
  };
  return <Dashboard key={bizId} bizId={bizId} businesses={businesses} onSwitch={switchBiz} />;
}

function Dashboard({ bizId, businesses, onSwitch }: { bizId: string; businesses: MyBusiness[]; onSwitch: (id: string) => void }) {
  const [data, setData] = useState<AdminData | null>(null);
  const [tab, setTab] = useState<Tab>('bookings');
  const [error, setError] = useState('');

  const reload = useCallback(() => adminApi.load(bizId).then(setData).catch((e: Error) => setError(e.message)), [bizId]);
  useEffect(() => {
    reload();
  }, [reload]);

  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!data) return <div className="centered"><div className="spinner" /></div>;

  return (
    <div className="page has-bar">
      <Hero name={data.business.name} url={data.business.logo_url} subtitle="Кабінет бізнесу" onEdit={() => setTab('profile')} />
      <div className="biz-switch">
        {businesses.length > 1 && (
          <select className="grow" value={bizId} onChange={(e) => onSwitch(e.target.value)} aria-label="Бізнес">
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <a className="secondary small-btn" href="/setup">
          + Новий бізнес
        </a>
      </div>
      <nav className="tabs">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'bookings' && <BookingsTab data={data} />}
      {tab === 'services' && <ServicesTab bizId={bizId} initial={data.services} onSaved={reload} />}
      {tab === 'schedule' && <ScheduleTab bizId={bizId} initial={data.schedule} onSaved={reload} />}
      {tab === 'profile' && <ProfileTab data={data} onSaved={reload} />}
    </div>
  );
}

// ---------- Записи ----------

function BookingsTab({ data }: { data: AdminData }) {
  const bizId = data.business.id;
  const tz = data.business.timezone;
  const [list, setList] = useState<AdminBooking[] | null>(null);
  const [fields, setFields] = useState<{ id: string; label: string }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [creating, setCreating] = useState(false);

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

  const today = todayIn(tz);
  const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
  const groups = useMemo(() => {
    const g = new Map<string, AdminBooking[]>();
    for (const b of list ?? []) g.set(dayKey(b.starts_at), [...(g.get(dayKey(b.starts_at)) ?? []), b]);
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, tz]);

  const dayTitle = (d: string) => {
    if (d === today) return 'Сьогодні';
    if (d === addDays(today, 1)) return 'Завтра';
    const [y, m, dd] = d.split('-').map(Number);
    return new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(Date.UTC(y, m - 1, dd)));
  };

  const todayCount = groups.get(today)?.length ?? 0;
  const pendingCount = (list ?? []).filter((b) => b.status === 'pending').length;

  return (
    <>
      {error && <p className="error">{error}</p>}
      {!list && !error && <div className="spinner" />}
      {list && (
        <>
          <div className="stats">
            <div className="stat">
              <strong>{todayCount}</strong>
              <span className="muted small">сьогодні</span>
            </div>
            <div className="stat">
              <strong>{pendingCount || list.length}</strong>
              <span className="muted small">{pendingCount ? 'чекають підтвердження' : 'на 30 днів'}</span>
            </div>
          </div>
          {!list.length && (
            <Empty icon="🗓">
              Записів поки немає.
              <br />
              Поділіться посиланням у вкладці «Профіль» або додайте запис вручну.
            </Empty>
          )}
          {[...groups.entries()].map(([day, items]) => (
            <section key={day}>
              <h3>{dayTitle(day)}</h3>
              <ul className="list">
                {items.map((b) => (
                  <li key={b.id} className="booking">
                    <div className="booking-time">
                      {timeIn(b.starts_at, tz)}
                      <span>{duration(b.service.duration_min)}</span>
                    </div>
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
                        <span className="badge warn">Чекає на ваше підтвердження</span>
                      ) : b.client_confirmed_at ? (
                        <span className="badge ok">✓ Клієнт підтвердив</span>
                      ) : null}
                      <div className="row actions">
                        {b.status === 'pending' && (
                          <button className="primary small-btn" disabled={busy === b.id} onClick={() => act(b, 'confirm')}>
                            Підтвердити
                          </button>
                        )}
                        <button className="ghost-danger small-btn" disabled={busy === b.id} onClick={() => act(b, 'cancel')}>
                          Скасувати
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      <BottomBar>
        <button className="primary" onClick={() => setCreating(true)}>
          + Новий запис
        </button>
      </BottomBar>
      {creating && (
        <ManualBookingSheet
          data={data}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load();
          }}
        />
      )}
    </>
  );
}

// ---------- Ручний запис ----------

function ManualBookingSheet({ data, onClose, onCreated }: { data: AdminData; onClose: () => void; onCreated: () => void }) {
  const bizId = data.business.id;
  const tz = data.business.timezone;
  const [serviceId, setServiceId] = useState(data.services[0]?.id ?? '');
  const [date, setDate] = useState(todayIn(tz));
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [customTime, setCustomTime] = useState(false);
  const [time, setTime] = useState('10:00');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const days = useMemo(() => Array.from({ length: 30 }, (_, i) => addDays(todayIn(tz), i)), [tz]);

  useEffect(() => {
    if (!serviceId || customTime) return;
    let cancelled = false;
    setSlots(null);
    setStart(null);
    adminApi
      .slots(bizId, serviceId, date)
      .then((r) => !cancelled && setSlots(r.slots))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [bizId, serviceId, date, customTime]);

  /** Локальний час бізнесу → ISO UTC (через зсув поясу, отриманий з Intl) */
  function localToIso(d: string, t: string) {
    const [y, m, dd] = d.split('-').map(Number);
    const [hh, mm] = t.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, dd, hh, mm);
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(guess));
    const g = (k: string) => Number(parts.find((p) => p.type === k)!.value);
    const offset = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - guess;
    return new Date(guess - offset).toISOString();
  }

  async function save() {
    setError('');
    const chosen = customTime ? localToIso(date, time) : start;
    if (!serviceId) return setError('Оберіть послугу');
    if (!chosen) return setError('Оберіть час');
    if (name.trim().length < 2) return setError("Вкажіть ім'я клієнта");
    setSaving(true);
    try {
      await adminApi.createBooking(bizId, {
        serviceId,
        start: chosen,
        name: name.trim(),
        phone: phone.trim() || undefined,
        comment: comment.trim() || undefined,
        force: customTime,
      });
      haptic('success');
      onCreated();
    } catch (e) {
      haptic('error');
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const service = data.services.find((s) => s.id === serviceId);

  return (
    <Sheet title="Новий запис" onClose={onClose}>
      <div className="form">
        <label>
          Послуга
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {data.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {duration(s.duration_min)} · {price(s.price)}
              </option>
            ))}
          </select>
        </label>

        <div className="field">
          Дата
          <div className="days">
            {days.map((d) => {
              const p = dayParts(d);
              return (
                <button key={d} type="button" className={'day' + (d === date ? ' active' : '')} onClick={() => setDate(d)}>
                  <span className="small">{p.weekday}</span>
                  <strong>{p.day}</strong>
                  <span className="small">{p.month}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="field">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span>Час</span>
            <button type="button" className="link-btn small" onClick={() => setCustomTime(!customTime)}>
              {customTime ? 'Показати вільні слоти' : 'Вказати інший час'}
            </button>
          </div>
          {customTime ? (
            <>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              <span className="muted small">Можна записати поза графіком. Накладок з іншими записами система не допустить.</span>
            </>
          ) : !slots ? (
            <div className="spinner" />
          ) : slots.length === 0 ? (
            <span className="muted small">На цей день вільних слотів немає — оберіть іншу дату або вкажіть інший час.</span>
          ) : (
            <div className="slots">
              {slots.map((s) => (
                <button key={s.start} type="button" className={'slot' + (start === s.start ? ' active' : '')} onClick={() => setStart(s.start)}>
                  {timeIn(s.start, tz)}
                </button>
              ))}
            </div>
          )}
        </div>

        <label>
          Ім'я клієнта
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Олена" />
        </label>
        <label>
          Телефон <span className="muted small opt">необов'язково</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="+380 67 123 45 67" />
        </label>
        <label>
          Коментар <span className="muted small opt">необов'язково</span>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
        </label>
      </div>
      <BottomBar error={error}>
        <button className="primary" onClick={save} disabled={saving}>
          {saving ? 'Зберігаємо…' : service ? `Записати на «${service.name}»` : 'Записати'}
        </button>
      </BottomBar>
    </Sheet>
  );
}

// ---------- Збереження ----------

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

function SaveBar({ s }: { s: ReturnType<typeof useSaver> }) {
  return (
    <BottomBar error={s.error}>
      <button className="primary" onClick={s.run} disabled={s.saving}>
        {s.saving ? 'Зберігаємо…' : s.saved ? '✓ Збережено' : 'Зберегти'}
      </button>
    </BottomBar>
  );
}

function ServicesTab({ bizId, initial, onSaved }: { bizId: string; initial: EditableService[]; onSaved: () => void }) {
  const [services, setServices] = useState(initial);
  const s = useSaver(() => adminApi.saveServices(bizId, services), () => validateServices(services), onSaved);
  return (
    <section>
      <ServicesEditor value={services} onChange={setServices} />
      <SaveBar s={s} />
    </section>
  );
}

function ScheduleTab({ bizId, initial, onSaved }: { bizId: string; initial: ScheduleDay[]; onSaved: () => void }) {
  const [schedule, setSchedule] = useState(initial);
  const s = useSaver(() => adminApi.saveSchedule(bizId, schedule), () => validateSchedule(schedule), onSaved);
  return (
    <section>
      <TimeOffSection bizId={bizId} />
      <h2 className="mt">Робочий тиждень</h2>
      <p className="muted small">Зміни не впливають на вже створені записи.</p>
      <ScheduleEditor value={schedule} onChange={setSchedule} />
      <SaveBar s={s} />
    </section>
  );
}

// ---------- Вихідні та відпустки ----------

function fmtRange(from: string, to: string) {
  const f = (d: string, withMonth: boolean) => {
    const [y, m, dd] = d.split('-').map(Number);
    return new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', day: 'numeric', ...(withMonth ? { month: 'long' } : {}) }).format(
      new Date(Date.UTC(y, m - 1, dd)),
    );
  };
  if (from === to) return f(from, true);
  return from.slice(0, 7) === to.slice(0, 7) ? `${f(from, false)}–${f(to, true)}` : `${f(from, true)} – ${f(to, true)}`;
}

const REASONS = ['Відпустка', 'Вихідний', 'Лікарняний', 'Навчання'];

function TimeOffSection({ bizId }: { bizId: string }) {
  const [items, setItems] = useState<TimeOff[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => adminApi.timeOff(bizId).then((r) => setItems(r.items)).catch((e: Error) => setError(e.message)), [bizId]);
  useEffect(() => {
    load();
  }, [load]);

  async function remove(t: TimeOff) {
    if (!(await confirmAction(`Прибрати «${t.reason ?? 'Вихідний'}» ${fmtRange(t.from, t.to)}? Ці дні знову стануть доступні для запису.`))) return;
    try {
      await adminApi.deleteTimeOff(bizId, t.id);
      haptic('success');
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <h2>Вихідні та відпустки</h2>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
      {!items && !error && <div className="spinner" />}
      {items && (
        <ul className="list">
          {items.map((t) => (
            <li key={t.id} className="timeoff">
              <span className="timeoff-icon">{t.reason === 'Лікарняний' ? '🤒' : t.reason === 'Навчання' ? '🎓' : '🌴'}</span>
              <div className="card-main">
                <strong>{fmtRange(t.from, t.to)}</strong>
                <span className="muted small">{t.reason ?? 'Вихідний'} · запис закрито</span>
              </div>
              <button className="icon-btn" onClick={() => remove(t)} aria-label="Прибрати">
                ✕
              </button>
            </li>
          ))}
          <li>
            <button className="add-btn block" onClick={() => { setNotice(''); setAdding(true); }}>
              + Додати вихідний або відпустку
            </button>
          </li>
        </ul>
      )}
      {adding && (
        <TimeOffSheet
          bizId={bizId}
          onClose={() => setAdding(false)}
          onAdded={(conflicts) => {
            setAdding(false);
            setNotice(
              conflicts
                ? `⚠️ На ці дні вже є записи (${conflicts}). Вони не скасовуються автоматично — перенесіть їх у вкладці «Записи».`
                : '✓ Додано. Клієнтки не зможуть записатися на ці дні.',
            );
            load();
          }}
        />
      )}
    </>
  );
}

function TimeOffSheet({ bizId, onClose, onAdded }: { bizId: string; onClose: () => void; onAdded: (conflicts: number) => void }) {
  const today = todayIn('Europe/Kyiv');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState(REASONS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (to < from) return setError('Дата завершення має бути не раніше за дату початку');
    setSaving(true);
    setError('');
    try {
      const r = await adminApi.addTimeOff(bizId, { from, to, reason });
      haptic('success');
      onAdded(r.conflicts);
    } catch (e) {
      haptic('error');
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet title="Вихідний / відпустка" onClose={onClose}>
      <div className="form">
        <div className="field">
          Причина
          <div className="chips">
            {REASONS.map((r) => (
              <button key={r} type="button" className={'chip' + (r === reason ? ' active' : '')} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <label className="mini">
            З дати
            <input
              type="date"
              value={from}
              min={today}
              onChange={(e) => {
                setFrom(e.target.value);
                if (to < e.target.value) setTo(e.target.value);
              }}
            />
          </label>
          <label className="mini">
            По дату (включно)
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <p className="muted small">На ці дні клієнтки не бачитимуть вільного часу.</p>
      </div>
      <BottomBar error={error}>
        <button className="primary" onClick={save} disabled={saving}>
          {saving ? 'Зберігаємо…' : `Закрити запис: ${fmtRange(from, to < from ? from : to)}`}
        </button>
      </BottomBar>
    </Sheet>
  );
}

function ProfileTab({ data, onSaved }: { data: AdminData; onSaved: () => void }) {
  const [name, setName] = useState(data.business.name);
  const [address, setAddress] = useState(data.business.address ?? '');
  const [phone, setPhone] = useState(data.business.phone ?? '');
  const [about, setAbout] = useState(data.business.description ?? '');
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const s = useSaver(
    () =>
      adminApi.saveProfile(data.business.id, { name: name.trim(), address: address.trim(), phone: phone.trim(), description: about.trim() }),
    () => (name.trim().length < 2 ? 'Вкажіть назву' : null),
    onSaved,
  );

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    setLogoBusy(true);
    setLogoError('');
    try {
      await adminApi.uploadLogo(data.business.id, await resizeImage(file));
      haptic('success');
      onSaved();
    } catch (e) {
      haptic('error');
      setLogoError((e as Error).message);
    } finally {
      setLogoBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeLogo() {
    if (!(await confirmAction('Видалити логотип?'))) return;
    setLogoBusy(true);
    try {
      await adminApi.deleteLogo(data.business.id);
      onSaved();
    } finally {
      setLogoBusy(false);
    }
  }

  return (
    <section>
      <h2>Посилання для запису</h2>
      <ShareLinks links={bookingLinks(data.business.slug, data.botUsername)} name={data.business.name} />

      <h2 className="mt">Логотип</h2>
      <div className="logo-edit">
        <BizLogo name={data.business.name} url={data.business.logo_url} />
        <div className="card-main">
          <span className="muted small">Показується клієнтам на сторінці запису. Квадратне фото або лого.</span>
          {data.logoSupported ? (
            <div className="row">
              <button className="secondary small-btn" disabled={logoBusy} onClick={() => fileRef.current?.click()}>
                {logoBusy ? 'Завантаження…' : data.business.logo_url ? 'Змінити' : 'Завантажити'}
              </button>
              {data.business.logo_url && (
                <button className="ghost-danger small-btn" disabled={logoBusy} onClick={removeLogo}>
                  Видалити
                </button>
              )}
            </div>
          ) : (
            <span className="error small">Тимчасово недоступно</span>
          )}
          {logoError && <span className="error small">{logoError}</span>}
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => uploadLogo(e.target.files?.[0])} />
      </div>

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
          <span className="muted small">Клієнтки зможуть подзвонити одним дотиком зі сторінки запису.</span>
        </label>
        <label>
          Про вас <span className="muted small opt">необов'язково</span>
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Напр.: Затишна студія в центрі. 8 років досвіду, працюю з професійною косметикою. Кава в подарунок ☕"
          />
        </label>
      </div>
      <SaveBar s={s} />
    </section>
  );
}
