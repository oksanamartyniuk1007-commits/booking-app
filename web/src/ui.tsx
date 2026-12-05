import { useEffect, type ReactNode } from 'react';

/** Закріплена нижня панель для головної дії. Сторінка має мати клас has-bar. */
export function BottomBar({ children, error }: { children: ReactNode; error?: string }) {
  return (
    <div className="bottom-bar">
      <div className="bottom-bar-inner">
        {error && <p className="error">{error}</p>}
        {children}
      </div>
    </div>
  );
}

export function initials(name: string) {
  return name
    .replace(/[«»"']/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/** Логотип бізнесу або ініціали */
export function BizLogo({ name, url }: { name: string; url?: string | null }) {
  return url ? <img className="hero-logo" src={url} alt="" /> : <div className="hero-logo">{initials(name)}</div>;
}

/** Кольорова шапка з логотипом */
export function Hero({ name, url, subtitle }: { name: string; url?: string | null; subtitle?: ReactNode }) {
  return (
    <header className="hero">
      <BizLogo name={name} url={url} />
      <div>
        <h1>{name}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </header>
  );
}

/** Нижній лист (модальне вікно знизу) */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-inner">
          <div className="sheet-handle" />
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Закрити">
              ✕
            </button>
          </div>
          {children}
        </div>
      </div>
    </>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      {children}
    </div>
  );
}

/** Стискає зображення до квадрата 512×512 (JPEG) перед завантаженням */
export function resizeImage(file: File, size = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      const s = Math.min(img.width, img.height); // обрізаємо по центру до квадрата
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('Не вдалося прочитати зображення'));
    img.src = URL.createObjectURL(file);
  });
}
