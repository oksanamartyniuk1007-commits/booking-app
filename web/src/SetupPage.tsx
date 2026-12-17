import { useEffect, useState } from 'react';
import { adminApi, bookingLinks, type EditableService, type NicheTemplate, type ScheduleDay } from './api';
import { defaultSchedule, ScheduleEditor, ServicesEditor, ShareLinks, validateSchedule, validateServices } from './editors';
import { haptic, tg, tgUserName } from './telegram';
import { slugify } from './translit';
import { BottomBar } from './ui';

type Step = 'niche' | 'profile' | 'services' | 'schedule' | 'done';
const STEPS: Step[] = ['niche', 'profile', 'services', 'schedule'];

export default function SetupPage() {
  const [templates, setTemplates] = useState<NicheTemplate[] | null>(null);
  const [step, setStep] = useState<Step>('niche');
  const [niche, setNiche] = useState<NicheTemplate | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<{ available: boolean; reason?: string } | null>(null);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [ownerName, setOwnerName] = useState(tgUserName());

  const [services, setServices] = useState<EditableService[]>([]);
  const [schedule, setSchedule] = useState<ScheduleDay[]>(defaultSchedule());

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ slug: string; botUsername: string | null } | null>(null);

  useEffect(() => {
    adminApi.templates().then(setTemplates).catch((e: Error) => setError(e.message));
  }, []);

  // Посилання генерується з назви, поки користувач не змінив його вручну
  useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  useEffect(() => {
    if (slug.length < 3) return setSlugStatus(null);
    const t = setTimeout(() => adminApi.slugAvailable(slug).then(setSlugStatus).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [slug]);

  if (!tg) {
    return (
      <div className="centered">
        <p>Реєстрація бізнесу доступна в Telegram.<br />Відкрийте бота і натисніть «Створити свій бізнес».</p>
      </div>
    );
  }

  function next() {
    setError('');
    if (step === 'profile') {
      if (name.trim().length < 2) return setError('Вкажіть назву бізнесу');
      if (ownerName.trim().length < 2) return setError("Вкажіть ваше ім'я");
      if (!slugStatus?.available) return setError(slugStatus?.reason ?? 'Це посилання вже зайняте, оберіть інше');
      setStep('services');
    } else if (step === 'services') {
      const err = validateServices(services);
      if (err) return setError(err);
      setStep('schedule');
    }
    window.scrollTo(0, 0);
  }

  function back() {
    setError('');
    const i = STEPS.indexOf(step);
    if (i > 0) setStep(STEPS[i - 1]);
  }

  async function finish() {
    const err = validateSchedule(schedule);
    if (err) return setError(err);
    setSaving(true);
    setError('');
    try {
      const r = await adminApi.setup({
        niche: niche!.key,
        name: name.trim(),
        slug,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        ownerName: ownerName.trim(),
        services,
        schedule,
      });
      localStorage.setItem('bizId', r.id); // кабінет одразу відкриє новий бізнес
      setResult(r);
      setStep('done');
      haptic('success');
    } catch (e) {
      haptic('error');
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const stepNo = STEPS.indexOf(step) + 1;

  return (
    <div className={'page' + (step !== 'niche' && step !== 'done' ? ' has-bar' : '')}>
      {step !== 'done' && (
        <>
          <div className="progress">
            <div style={{ width: `${(stepNo / STEPS.length) * 100}%` }} />
          </div>
          <p className="muted small">Крок {stepNo} з {STEPS.length}</p>
          {step !== 'niche' && (
            <button className="back" onClick={back}>
              ← Назад
            </button>
          )}
        </>
      )}

      {step === 'niche' && (
        <section>
          <h2>Чим ви займаєтесь?</h2>
          <p className="muted small">Підготуємо типові послуги — далі зможете їх змінити.</p>
          {!templates && !error && <div className="spinner" />}
          <ul className="list">
            {templates?.map((t) => (
              <li key={t.key}>
                <button
                  className="card"
                  onClick={() => {
                    setNiche(t);
                    setServices(t.services.map((s) => ({ ...s })));
                    setStep('profile');
                  }}
                >
                  <span className="emoji">{t.emoji}</span>
                  <div className="card-main">
                    <strong>{t.label}</strong>
                    <span className="muted small">{t.services.length} типових послуг</span>
                  </div>
                  <span className="chev">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === 'profile' && (
        <section className="form">
          <h2>Про ваш бізнес</h2>
          <label>
            Назва
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр. Студія манікюру «Лілія»" />
          </label>
          <label>
            Посилання для клієнтів
            <div className="slug-input">
              <span className="muted">…/b/</span>
              <input
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                }}
                placeholder="liliia-nails"
              />
            </div>
            {slugStatus && (
              <span className={'small ' + (slugStatus.available ? 'ok' : 'error')}>
                {slugStatus.available ? '✓ Вільне' : (slugStatus.reason ?? '✕ Уже зайняте')}
              </span>
            )}
          </label>
          <label>
            Ваше ім'я <span className="muted small">(бачитимуть клієнти)</span>
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          </label>
          <label>
            Адреса <span className="muted small opt">необов'язково</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="вул. Шевченка, 10, Львів" />
          </label>
          <label>
            Телефон <span className="muted small opt">необов'язково</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="+380 67 123 45 67" />
          </label>
        </section>
      )}

      {step === 'services' && (
        <section>
          <h2>Ваші послуги</h2>
          <ServicesEditor value={services} onChange={setServices} />
        </section>
      )}

      {step === 'schedule' && (
        <section>
          <h2>Графік роботи</h2>
          <ScheduleEditor value={schedule} onChange={setSchedule} />
        </section>
      )}

      {step === 'done' && result && (
        <section className="done">
          <div className="done-icon">🎉</div>
          <h2>Готово! Ви можете приймати записи</h2>
          <p className="muted">Нові записи надходитимуть вам у цей чат. Розклад на сьогодні — команда /today.</p>
          <ShareLinks links={bookingLinks(result.slug, result.botUsername)} name={name} />
          <a className="secondary block" href="/admin" style={{ marginTop: 4 }}>
            Перейти в кабінет
          </a>
        </section>
      )}

      {(step === 'niche' || step === 'done') && error && <p className="error">{error}</p>}

      {(step === 'profile' || step === 'services') && (
        <BottomBar error={error}>
          <button className="primary" onClick={next}>
            Далі
          </button>
        </BottomBar>
      )}
      {step === 'schedule' && (
        <BottomBar error={error}>
          <button className="primary" onClick={finish} disabled={saving}>
            {saving ? 'Створюємо…' : 'Створити бізнес'}
          </button>
        </BottomBar>
      )}
    </div>
  );
}
