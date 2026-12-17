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
    <svg className={className} viewBox="0 0 160 180" fill="none" stroke="currentColor" strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* плавні стебла, що сходяться до бантика */}
      <path d="M42 64 C 44 86, 66 96, 70 112 S 78 130, 80 137" />
      <path d="M96 42 C 98 70, 82 92, 84 112 S 82 128, 82 137" />
      <path d="M132 92 C 118 100, 98 104, 92 118 S 86 130, 84 137" />
      <path d="M80 141 C 77 154, 71 165, 64 176" />
      <path d="M82 141 C 82 155, 80 166, 80 178" />
      <path d="M84 141 C 88 154, 94 164, 100 174" />
      {/* вигнуті листки з прожилками */}
      <path d="M57 91 C 50 80, 36 78, 22 84 C 32 94, 46 98, 57 91 Z" />
      <path d="M57 91 C 46 85, 34 83, 22 84" strokeWidth="0.5" />
      <path d="M86 100 C 88 88, 100 78, 116 78 C 110 90, 100 98, 86 100 Z" />
      <path d="M86 100 C 94 90, 104 82, 116 78" strokeWidth="0.5" />
      <path d="M101 110 C 114 106, 128 112, 138 124 C 124 128, 110 122, 101 110 Z" />
      <path d="M101 110 C 114 112, 127 117, 138 124" strokeWidth="0.5" />
      <path d="M76 125 C 68 117, 56 117, 48 124 C 58 131, 68 131, 76 125 Z" />
      <path d="M76 125 C 66 122, 56 122, 48 124" strokeWidth="0.5" />
      {/* вусики */}
      <path d="M117 103 C 123 96, 132 99, 129 105 C 127 109, 122 107, 124 104" />
      <path d="M67 106 C 60 104, 54 108, 52 112 C 50 116, 55 117, 56 114" />
      {/* гілочка дрібних квіточок */}
      <path d="M80 106 C 74 92, 70 84, 68 74" strokeWidth="0.6" />
      <path d="M72 86 C 68 84, 65 82, 62 78" strokeWidth="0.5" />
      <path d="M75 95 C 77 90, 79 86, 82 82" strokeWidth="0.5" />
      <path d="M70 80 C 72 78, 74 76, 76 72" strokeWidth="0.5" />
      <circle cx="68" cy="73" r="1.6" />
      <circle cx="61.5" cy="77" r="1.4" />
      <circle cx="82.5" cy="81" r="1.4" />
      <circle cx="76.5" cy="71" r="1.3" />
      <g fill="currentColor" stroke="none">
        <circle cx="65" cy="83" r="0.8" />
        <circle cx="65" cy="73" r="0.8" />
        <circle cx="79" cy="88" r="0.8" />
        <circle cx="73" cy="76" r="0.7" />
      </g>
      {/* бантик зі стрічками */}
      <path d="M76 136 C 80 139.5, 85 139.5, 89 135" />
      <path d="M82 138 C 70 128, 62 141, 81 139.5" />
      <path d="M83 138 C 96 127, 104 141, 84 139.5" />
      <path d="M81 140 C 77 147, 67 150, 70 158" />
      <path d="M84 140 C 92 146, 100 152, 96 160" />
      <circle cx="82.5" cy="138.6" r="1.7" />
      {/* три квітки */}
      <Bloom x={40} y={58} s={0.78} r={-18} />
      <Bloom x={96} y={36} s={0.95} />
      <Bloom x={134} y={86} s={0.7} r={20} />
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
