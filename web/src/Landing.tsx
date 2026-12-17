import { useEffect, useState } from 'react';
import { Flower } from './ui';

// Головна сторінка сервісу: що це, для кого, як працює, демо і кнопка «Підключити».
const FALLBACK_BOT = 'vikontse_booking_bot';

const FEATURES = [
  { icon: '🕐', title: 'Запис 24/7', text: 'Клієнт сам обирає послугу, майстра і вільний час — навіть уночі чи поки ви працюєте.' },
  { icon: '🔔', title: 'Менше неявок', text: 'Нагадування за 24 і 2 години з кнопками «Підтверджую», «Перенести», «Скасувати».' },
  { icon: '📱', title: 'Без встановлення', text: 'Працює в Telegram і як звичайний сайт. Клієнтам нічого не треба завантажувати.' },
  { icon: '✂️', title: 'Під вашу нішу', text: 'Готові шаблони: перукарня, манікюр, брови, барбершоп, масаж, стоматологія, репетитор.' },
];

const STEPS = [
  { n: '1', title: 'Створіть бізнес у боті', text: 'Оберіть нішу, додайте послуги й графік — це займає близько 10 хвилин.' },
  { n: '2', title: 'Поділіться посиланням', text: 'В Instagram, Google Maps, месенджерах або на рецепції.' },
  { n: '3', title: 'Отримуйте записи', text: 'Нові записи і скасування приходять вам у Telegram, розклад на день — командою /today.' },
];

/** Тонкі лінійні значки в стилі букета з шапки (емодзі на різних пристроях виглядають по-різному) */
function LineIcon({ kind }: { kind: 'hair' | 'nails' | 'dental' }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" {...p}>
      {kind === 'hair' && (
        <>
          {/* ножиці */}
          <circle cx="10" cy="25" r="4" />
          <circle cx="22" cy="25" r="4" />
          <path d="M12.5 21.8 L21 3" />
          <path d="M19.5 21.8 L11 3" />
          <circle cx="16" cy="14" r="1" fill="currentColor" stroke="none" />
        </>
      )}
      {kind === 'nails' && (
        <>
          {/* флакон лаку з пензликом */}
          <rect x="12" y="3" width="8" height="9" rx="1.5" />
          <path d="M8.5 12 h15 v13 a4 4 0 0 1 -4 4 h-7 a4 4 0 0 1 -4 -4 z" />
          <path d="M12 17 v7" />
        </>
      )}
      {kind === 'dental' && (
        <path d="M10 5 C6 5 5 9 5.5 12 C6 15 8 17 8.5 21 C9 25 10 28 11.5 28 C13 28 13.5 24 14 22 C14.5 20 17.5 20 18 22 C18.5 24 19 28 20.5 28 C22 28 23 25 23.5 21 C24 17 26 15 26.5 12 C27 9 26 5 22 5 C19 5 18 7 16 7 C14 7 13 5 10 5 Z" />
      )}
    </svg>
  );
}

const DEMOS = [
  { slug: 'demo-hair', kind: 'hair' as const, title: 'Перукарня' },
  { slug: 'demo-nails', kind: 'nails' as const, title: 'Студія манікюру' },
  { slug: 'demo-dental', kind: 'dental' as const, title: 'Стоматологія' },
];

export default function Landing() {
  const [bot, setBot] = useState(FALLBACK_BOT);

  useEffect(() => {
    document.title = 'Віконце — онлайн-запис для майстрів і салонів';
    fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/info`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.botUsername && setBot(d.botUsername))
      .catch(() => {});
  }, []);

  const botUrl = `https://t.me/${bot}`;

  return (
    <div className="landing">
      <header className="l-hero">
        <div className="l-hero-text">
          <p className="l-brand">Віконце</p>
          <h1>Онлайн-запис у Telegram для майстрів і салонів</h1>
          <p className="l-lead">
            Клієнти записуються самі, бот нагадує про візит — а ви не відповідаєте на «а є віконце на суботу?» між клієнтами.
          </p>
          <div className="l-cta">
            <a className="primary" href={botUrl} target="_blank" rel="noopener">
              Підключити свій бізнес
            </a>
            <a className="secondary" href="#demo">
              Подивитися демо
            </a>
          </div>
        </div>
        <Flower className="l-flower" />
      </header>

      <section className="l-section">
        <h2>Що вміє «Віконце»</h2>
        <div className="l-grid">
          {FEATURES.map((f) => (
            <div className="l-card" key={f.title}>
              <div className="emoji">{f.icon}</div>
              <strong>{f.title}</strong>
              <p className="muted">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="l-section">
        <h2>Як це працює</h2>
        <ol className="l-steps">
          {STEPS.map((s) => (
            <li key={s.n}>
              <span className="l-num">{s.n}</span>
              <div>
                <strong>{s.title}</strong>
                <p className="muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="l-section" id="demo">
        <h2>Спробуйте як клієнт</h2>
        <p className="muted">Демо-сторінки запису з вигаданими послугами — можна пройти весь шлях до підтвердження.</p>
        <div className="l-demo">
          {DEMOS.map((d) => (
            <a className="card" href={`/b/${d.slug}`} key={d.slug}>
              <span className="emoji l-icon">
                <LineIcon kind={d.kind} />
              </span>
              <span className="card-main">
                <strong>{d.title}</strong>
                <span className="muted small">Демо запису</span>
              </span>
              <span className="chev">›</span>
            </a>
          ))}
        </div>
      </section>

      <section className="l-section">
        <div className="l-price">
          <h2>Вартість</h2>
          <p>
            <strong>Зараз — безкоштовно</strong> для перших майстрів і салонів, які допомагають розвивати сервіс.
          </p>
          <p className="muted">Далі — від 149 грн на місяць. Без дорогих систем і функцій, за які ви не користуєтесь.</p>
        </div>
      </section>

      <section className="l-section">
        <div className="l-about">
          <h2>Чому цьому можна довіряти</h2>
          <p>
            «Віконце» створила QA-інженерка — фахівчиня з тестування програм. Кожна функція перевірена на реальних сценаріях,
            щоб запис не «зламався» в найзавантаженіший день.
          </p>
          <p className="muted">
            Наступний крок — AI-помічник, який відповідатиме клієнтам на типові запитання про ціни, послуги й адресу.
          </p>
        </div>
      </section>

      <section className="l-final">
        <h2>Спробуйте на своєму бізнесі</h2>
        <a className="primary" href={botUrl} target="_blank" rel="noopener">
          Відкрити бота @{bot}
        </a>
      </section>

      <footer className="l-footer muted small">«Віконце» — продукт проєкту «Без рутини»: доступна AI-автоматизація для малого бізнесу</footer>
    </div>
  );
}
