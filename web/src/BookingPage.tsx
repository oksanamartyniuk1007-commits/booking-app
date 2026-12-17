import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, type BusinessPage, type CreatedBooking, type Service, type Slot, type Staff } from './api';
import { addDays, dateTimeIn, dayParts, duration, prepayLabel, price, timeIn, todayIn } from './format';
import { canRequestContact, haptic, openExternal, requestPhone, tg, tgUserName } from './telegram';
import { BottomBar, Hero } from './ui';

type Step = 'service' | 'staff' | 'time' | 'form' | 'done';
const ANY = 'any';
const DAYS_SHOWN = 30;

export default function BookingPage({ slug }: { slug: string }) {
  const [page, setPage] = useState<BusinessPage | null>(null);
  const [loadError, setLoadError] = useState('');

  const [step, setStep] = useState<Step>('service');
  const [service, setService] = useState<Service | null>(null);
  const [staffChoice, setStaffChoice] = useState<string>(ANY); // id або ANY
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsError, setSlotsError] = useState('');
  const [slot, setSlot] = useState<Slot | null>(null);

  const [name, setName] = useState(tgUserName());
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const [answers, setAnswers] = useState<Record<string, string | boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [booking, setBooking] = useState<CreatedBooking | null>(null);

  useEffect(() => {
    api
      .business(slug)
      .then((p) => {
        setPage(p);
        setDate(todayIn(p.business.timezone));
        document.title = `Запис — ${p.business.name}`;
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [slug]);

  // Автозаповнення: ім'я й телефон з попереднього запису цього клієнта в Telegram
  useEffect(() => {
    if (!tg) return;
    api
      .myContact()
      .then((r) => {
        if (r.phone) setPhone((p) => p || r.phone!);
        if (r.name) setName((n) => n || r.name!);
      })
      .catch(() => {});
  }, []);

  async function phoneFromTelegram() {
    const p = await requestPhone();
    if (p) {
      setPhone(p);
      haptic('success');
    }
  }

  const tz = page?.business.timezone ?? 'Europe/Kyiv';
  const staffForService = useMemo<Staff[]>(
    () => (page && service ? page.staff.filter((s) => s.serviceIds.includes(service.id)) : []),
    [page, service],
  );
  const staffId = staffChoice === ANY ? null : staffChoice;

  // Поки клієнтка сама не обрала дату — перестрибуємо на найближчий день з вільним часом (до 14 днів)
  const [autoDate, setAutoDate] = useState(true);

  // Завантаження слотів при зміні дати / спеціаліста
  useEffect(() => {
    if (step !== 'time' || !service || !date) return;
    let cancelled = false;
    setSlots(null);
    setSlotsError('');
    api
      .slots(slug, service.id, staffId, date)
      .then((r) => {
        if (cancelled) return;
        const limit = addDays(todayIn(tz), 14);
        if (autoDate && r.slots.length === 0 && date < limit) setDate(addDays(date, 1));
        else setSlots(r.slots);
      })
      .catch((e: Error) => !cancelled && setSlotsError(e.message));
    return () => {
      cancelled = true;
    };
  }, [step, slug, service, staffId, date, autoDate, tz]);

  // Прокрутити стрічку днів до обраного
  useEffect(() => {
    document.querySelector('.day.active')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [date, slots]);

  const days = useMemo(() => {
    if (!page) return [];
    const start = todayIn(tz);
    const n = Math.min(DAYS_SHOWN, page.business.max_days_ahead + 1);
    return Array.from({ length: n }, (_, i) => addDays(start, i));
  }, [page, tz]);

  if (loadError) return <Centered>😕 {loadError}</Centered>;
  if (!page) return <Centered><div className="spinner" /></Centered>;

  const { business } = page;

  function chooseService(s: Service) {
    setService(s);
    setSlot(null);
    setAutoDate(true);
    setDate(todayIn(tz));
    const staff = page!.staff.filter((st) => st.serviceIds.includes(s.id));
    if (staff.length > 1) {
      setStep('staff');
    } else {
      setStaffChoice(staff[0]?.id ?? ANY);
      setStep('time');
    }
  }

  function back() {
    setFormError('');
    if (step === 'form') setStep('time');
    else if (step === 'time') setStep(staffForService.length > 1 ? 'staff' : 'service');
    else if (step === 'staff') setStep('service');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !slot) return;
    setSubmitting(true);
    setFormError('');
    try {
      const r = await api.book(slug, {
        serviceId: service.id,
        staffId,
        start: slot.start,
        name,
        phone,
        comment: comment || undefined,
        answers,
      });
      setBooking(r.booking);
      setStep('done');
      haptic('success');
    } catch (err) {
      haptic('error');
      setFormError((err as Error).message);
      if (err instanceof ApiError && err.status === 409) {
        // слот зайняли — повертаємо до вибору часу
        setSlot(null);
        setStep('time');
        setSlotsError((err as Error).message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const specialistName = (id: string | undefined) => page.staff.find((s) => s.id === id)?.name;
  const mapUrl = business.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.name}, ${business.address}`)}` : null;

  // Прогрес: послуга → (спеціаліст) → час → дані
  const flow: Step[] = staffForService.length > 1 ? ['service', 'staff', 'time', 'form'] : ['service', 'time', 'form'];
  const stepNo = flow.indexOf(step) + 1;

  function restart() {
    setService(null);
    setSlot(null);
    setBooking(null);
    setStaffChoice(ANY);
    setStep('service');
  }

  return (
    <div className={'page' + (step === 'form' ? ' has-bar' : '')}>
      <Hero name={business.name} url={business.logo_url} subtitle={business.address ? `📍 ${business.address}` : 'Онлайн-запис'} />

      {step === 'service' && (business.description || business.phone || mapUrl) && (
        <div className="about">
          {business.description && <p>{business.description}</p>}
          {(business.phone || mapUrl) && (
            <div className="row">
              {business.phone && (
                <a className="secondary small-btn" href={`tel:${business.phone}`}>
                  📞 Подзвонити
                </a>
              )}
              {mapUrl && (
                <button className="secondary small-btn" onClick={() => openExternal(mapUrl)}>
                  🗺 Як дістатися
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {stepNo > 1 && (
        <div className="stepper">
          <button className="back" onClick={back}>
            ← Назад
          </button>
          <span className="muted small">
            Крок {stepNo} з {flow.length}
          </span>
        </div>
      )}
      {stepNo > 0 && (
        <div className="progress">
          <div style={{ width: `${(stepNo / flow.length) * 100}%` }} />
        </div>
      )}

      {step === 'service' && (
        <section>
          <h2>Оберіть послугу</h2>
          {page.services.length === 0 && <p className="muted">Послуги ще не додано.</p>}
          <ul className="list">
            {page.services.map((s) => {
              const pp = page.paymentsEnabled ? prepayLabel(s) : null;
              return (
                <li key={s.id}>
                  <button className="card" onClick={() => chooseService(s)}>
                    <div className="card-main">
                      <strong>{s.name}</strong>
                      {s.description && <span className="muted small">{s.description}</span>}
                      <div className="meta">
                        <span>⏱ {duration(s.duration_min)}</span>
                        {(s.booking_mode ?? business.booking_mode) === 'request' && <span>· за підтвердженням майстра</span>}
                      </div>
                      {pp && <span className="badge">💳 {pp}</span>}
                    </div>
                    <span className={'card-price' + (s.price == null ? ' muted small' : '')}>
                      {s.price == null ? 'після\nконсультації' : price(s.price)}
                    </span>
                    <span className="chev">›</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {step === 'staff' && service && (
        <section>
          <h2>Оберіть спеціаліста</h2>
          <ul className="list">
            <li>
              <button className="card" onClick={() => { setStaffChoice(ANY); setSlot(null); setStep('time'); }}>
                <div className="card-main">
                  <strong>Будь-який вільний</strong>
                  <span className="muted small">Покажемо найбільше варіантів часу</span>
                </div>
              </button>
            </li>
            {staffForService.map((s) => (
              <li key={s.id}>
                <button className="card" onClick={() => { setStaffChoice(s.id); setSlot(null); setStep('time'); }}>
                  <Avatar staff={s} />
                  <div className="card-main">
                    <strong>{s.name}</strong>
                    {s.title && <span className="muted small">{s.title}</span>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === 'time' && service && (
        <section>
          <h2>Оберіть дату й час</h2>
          <p className="muted small">
            {service.name}
            {staffId && ` · ${specialistName(staffId)}`}
          </p>
          <div className="days">
            {days.map((d) => {
              const p = dayParts(d);
              return (
                <button key={d} className={'day' + (d === date ? ' active' : '')} onClick={() => { setAutoDate(false); setDate(d); setSlot(null); }}>
                  <span className="small">{p.weekday}</span>
                  <strong>{p.day}</strong>
                  <span className="small">{p.month}</span>
                </button>
              );
            })}
          </div>

          {slotsError && <p className="error">{slotsError}</p>}
          {!slots && !slotsError && <div className="spinner" />}
          {slots && slots.length === 0 && <p className="muted center">На цей день вільного часу немає. Оберіть іншу дату.</p>}
          {slots && slots.length > 0 && (
            <div className="slots">
              {slots.map((s) => (
                <button
                  key={s.start}
                  className={'slot' + (slot?.start === s.start ? ' active' : '')}
                  onClick={() => { setSlot(s); setFormError(''); setStep('form'); }}
                >
                  {timeIn(s.start, tz)}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {step === 'form' && service && slot && (
        <section>
          <h2>Ваші дані</h2>
          <div className="summary">
            <strong>{service.name}</strong>
            <span>📅 {dateTimeIn(slot.start, tz)}</span>
            {staffId && <span>👤 {specialistName(staffId)}</span>}
            <span>💰 {price(service.price)}</span>
            {page.paymentsEnabled && prepayLabel(service) && (
              <span className="small">
                💳 {prepayLabel(service)}. Скасування пізніше ніж за {service.refund_hours} год — без повернення.
              </span>
            )}
          </div>
          <form id="booking-form" onSubmit={submit} className="form">
            <label>
              Ім'я
              <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="name" />
            </label>
            <label>
              Телефон
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                type="tel"
                placeholder="+380 67 123 45 67"
                autoComplete="tel"
              />
              {canRequestContact && !phone && (
                <button type="button" className="secondary small-btn phone-share" onClick={phoneFromTelegram}>
                  📱 Підставити мій номер з Telegram
                </button>
              )}
            </label>
            {page.formFields.map((f) =>
              f.kind === 'checkbox' ? (
                <label key={f.id} className="check">
                  <input
                    type="checkbox"
                    checked={answers[f.id] === true}
                    onChange={(e) => setAnswers({ ...answers, [f.id]: e.target.checked })}
                    required={f.required}
                  />
                  {f.label}
                </label>
              ) : (
                <label key={f.id}>
                  {f.label}
                  {!f.required && <span className="muted small opt">необов'язково</span>}
                  {f.kind === 'textarea' ? (
                    <textarea
                      value={(answers[f.id] as string) ?? ''}
                      onChange={(e) => setAnswers({ ...answers, [f.id]: e.target.value })}
                      required={f.required}
                      rows={3}
                    />
                  ) : (
                    <input
                      value={(answers[f.id] as string) ?? ''}
                      onChange={(e) => setAnswers({ ...answers, [f.id]: e.target.value })}
                      required={f.required}
                    />
                  )}
                </label>
              ),
            )}
            <label>
              Коментар <span className="muted small opt">необов'язково</span>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
            </label>
          </form>
          <BottomBar error={formError}>
            <button className="primary" form="booking-form" disabled={submitting}>
              {submitting ? 'Записуємо…' : (service.booking_mode ?? business.booking_mode) === 'request' ? 'Надіслати заявку' : 'Записатися'}
            </button>
          </BottomBar>
        </section>
      )}

      {step === 'done' && booking && service && (
        <section className="done">
          <div className="done-icon">{booking.status === 'confirmed' ? '✅' : booking.status === 'pending' ? '🕐' : '💳'}</div>
          <h2>
            {booking.status === 'confirmed' && 'Ви записані!'}
            {booking.status === 'pending' && 'Заявку надіслано'}
            {booking.status === 'awaiting_payment' && 'Час заброньовано'}
          </h2>
          <div className="summary">
            <strong>{service.name}</strong>
            <span>📅 {dateTimeIn(booking.starts_at, tz)}</span>
            <span>📍 {business.name}{business.address && `, ${business.address}`}</span>
          </div>
          {booking.status === 'pending' && <p className="muted">Ми повідомимо, щойно запис підтвердять.</p>}
          {booking.status === 'awaiting_payment' && (
            <p className="muted">
              Щоб підтвердити запис, потрібна передоплата <strong>{Number(booking.prepay_amount)} грн</strong>.
            </p>
          )}
          {booking.status === 'confirmed' && <p className="muted">Нагадаємо напередодні візиту.</p>}
          <div className="done-actions">
            <button className="secondary" onClick={() => openExternal(calendarUrl(service, booking.starts_at, business))}>
              📅 Додати в календар
            </button>
            {mapUrl && (
              <button className="secondary" onClick={() => openExternal(mapUrl)}>
                🗺 Як дістатися
              </button>
            )}
            <button className="link-btn center-self" onClick={restart}>
              Записатися на ще одну послугу
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

/** Посилання «Додати в Google Календар» (працює і з телефона, і в Telegram) */
function calendarUrl(service: Service, startIso: string, business: BusinessPage['business']) {
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = Date.parse(startIso);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${service.name} — ${business.name}`,
    dates: `${fmt(start)}/${fmt(start + service.duration_min * 60_000)}`,
    details: business.phone ? `Телефон: ${business.phone}` : 'Онлайн-запис',
    ...(business.address ? { location: business.address } : {}),
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

function Avatar({ staff }: { staff: Staff }) {
  if (staff.photo_url) return <img className="avatar" src={staff.photo_url} alt="" />;
  const initials = staff.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  return <div className="avatar">{initials}</div>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="centered">{children}</div>;
}
