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

/** Одна квітка (5 пелюсток) з центром у (x, y) */
function Bloom({ x, y, s = 1, r = 0 }: { x: number; y: number; s?: number; r?: number }) {
  const petal = 'M0 -3 C -11 -10, -10 -26, 0 -33 C 10 -26, 11 -10, 0 -3';
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} strokeWidth={0.9 / s}>
      {[0, 72, 144, 216, 288].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d={petal} />
          <path d="M0 -5 C -1 -12, -1 -18, 0 -24" strokeWidth={0.5 / s} />
        </g>
      ))}
      <circle r="4" />
      <circle r="1.2" fill="currentColor" stroke="none" />
      {[20, 92, 164, 236, 308].map((a) => (
        <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 7} cy={Math.sin((a * Math.PI) / 180) * 7} r="0.7" fill="currentColor" stroke="none" />
      ))}
    </g>
  );
}

/** Букетик із трьох квіток тонкою чорною лінією (декор шапки) */
export function Flower({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 170" fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* стебла сходяться до стрічки */}
      <path d="M40 66 C 52 88, 70 108, 82 128" />
      <path d="M92 40 C 92 72, 88 102, 86 128" />
      <path d="M130 88 C 116 104, 100 118, 90 128" />
      {/* кінці стебел під стрічкою */}
      <path d="M83 134 C 81 146, 79 156, 76 166" />
      <path d="M86 134 C 86 146, 86 156, 86 166" />
      <path d="M89 134 C 92 146, 94 156, 96 165" />
      {/* листки з прожилками */}
      <path d="M64 98 C 52 94, 40 98, 30 90 C 38 106, 54 108, 64 98 Z" />
      <path d="M64 98 C 52 97, 40 95, 30 90" strokeWidth="0.6" />
      <path d="M104 116 C 116 114, 128 118, 140 108 C 132 125, 114 126, 104 116 Z" />
      <path d="M104 116 C 116 117, 128 114, 140 108" strokeWidth="0.6" />
      {/* стрічка з бантиком */}
      <path d="M79 127 C 84 130, 89 130, 94 126" />
      <path d="M78 134 C 84 137, 89 136, 95 132" />
      <path d="M86 131 C 72 120, 66 138, 85 133" />
      <path d="M87 131 C 102 120, 108 138, 88 133" />
      <path d="M85 133 C 80 140, 76 146, 72 150" />
      <path d="M88 133 C 94 140, 98 145, 103 148" />
      {/* три квітки */}
      <Bloom x={38} y={60} s={0.82} r={-14} />
      <Bloom x={92} y={34} />
      <Bloom x={132} y={82} s={0.76} r={18} />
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
