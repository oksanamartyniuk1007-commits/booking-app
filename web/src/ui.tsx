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

/** Квітка тонкою чорною лінією (декор шапки) */
export function Flower({ className }: { className?: string }) {
  const petal = 'M0 -3 C -11 -10, -10 -26, 0 -33 C 10 -26, 11 -10, 0 -3';
  return (
    <svg className={className} viewBox="0 0 120 150" fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* стебло */}
      <path d="M70 47 C 67 74, 63 102, 50 148" />
      {/* листки з прожилками */}
      <path d="M65 94 C 77 84, 93 84, 104 74 C 96 93, 80 99, 65 94 Z" />
      <path d="M65 94 C 79 89, 92 82, 104 74" strokeWidth="0.6" />
      <path d="M58 116 C 46 108, 33 109, 22 99 C 28 116, 44 122, 58 116 Z" />
      <path d="M58 116 C 46 111, 33 106, 22 99" strokeWidth="0.6" />
      {/* бутон */}
      <path d="M67 76 C 78 72, 88 68, 97 60" />
      <path d="M97 60 C 94 53, 97 46, 104 43 C 107 50, 105 57, 97 60 Z" />
      <path d="M97 60 C 99 54, 101 48, 104 43" strokeWidth="0.6" />
      {/* квітка */}
      <g transform="translate(70 40)">
        {[0, 72, 144, 216, 288].map((a) => (
          <g key={a} transform={`rotate(${a})`}>
            <path d={petal} />
            <path d="M0 -5 C -1 -12, -1 -18, 0 -24" strokeWidth="0.5" />
          </g>
        ))}
        <circle r="4" />
        <circle r="1.2" fill="currentColor" stroke="none" />
        {[20, 92, 164, 236, 308].map((a) => (
          <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 7} cy={Math.sin((a * Math.PI) / 180) * 7} r="0.7" fill="currentColor" stroke="none" />
        ))}
      </g>
    </svg>
  );
}

/** Шапка з логотипом і квіткою */
export function Hero({ name, url, subtitle, onEdit }: { name: string; url?: string | null; subtitle?: ReactNode; onEdit?: () => void }) {
  return (
    <header className="hero">
      <BizLogo name={name} url={url} />
      <div>
        <h1>{name}</h1>
        {subtitle && <p>{subtitle}</p>}
        {onEdit && (
          <button className="hero-edit" onClick={onEdit}>
            ✎ Змінити назву і фото
          </button>
        )}
      </div>
      <Flower className="hero-flower" />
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
