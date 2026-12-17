// Тонка обгортка над Telegram WebApp SDK. Поза Telegram усе працює як звичайний сайт.

interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name: string; last_name?: string } };
  ready(): void;
  expand(): void;
  HapticFeedback?: { notificationOccurred(type: 'success' | 'error' | 'warning'): void };
  openTelegramLink?(url: string): void;
  openLink?(url: string): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  setBottomBarColor?(color: string): void;
  showConfirm?(message: string, callback: (ok: boolean) => void): void;
  requestContact?(
    callback: (shared: boolean, response?: { responseUnsafe?: { contact?: { phone_number?: string } } }) => void,
  ): void;
  isVersionAtLeast?(version: string): boolean;
}

declare global {
  interface Window {
    Telegram?: { WebApp: TelegramWebApp };
  }
}

const wa = window.Telegram?.WebApp;
export const tg = wa && wa.initData ? wa : null; // null = відкрито не в Telegram

export function initTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  // Шапка й фон Telegram — у тон пастельної палітри
  try {
    tg.setHeaderColor?.('#fffdfb');
    tg.setBackgroundColor?.('#faf7f4');
    tg.setBottomBarColor?.('#ffffff');
  } catch {
    /* старі версії Telegram не підтримують — не критично */
  }
  document.documentElement.classList.add('in-telegram');
}

export function tgUserName(): string {
  const u = tg?.initDataUnsafe.user;
  return u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '';
}

/** Підтвердження дії: нативний діалог Telegram або звичайний confirm у браузері */
export function confirmAction(message: string): Promise<boolean> {
  if (tg?.showConfirm) return new Promise((resolve) => tg!.showConfirm!(message, resolve));
  return Promise.resolve(window.confirm(message));
}

export function shareLink(url: string, text: string) {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) tg.openTelegramLink(share);
  else window.open(share, '_blank');
}

/** Зовнішнє посилання (карти, календар): у Telegram — через openLink, інакше нова вкладка */
export function openExternal(url: string) {
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

/** Чи можна попросити номер телефону з Telegram (кнопка «Поділитися номером») */
export const canRequestContact = !!tg?.requestContact && (tg.isVersionAtLeast?.('6.9') ?? false);

/** Попросити номер телефону з Telegram. Повертає номер або null, якщо клієнт відмовився */
export function requestPhone(): Promise<string | null> {
  if (!canRequestContact) return Promise.resolve(null);
  return new Promise((resolve) =>
    tg!.requestContact!((shared, response) => {
      const p = shared ? response?.responseUnsafe?.contact?.phone_number : undefined;
      resolve(p ? (p.startsWith('+') ? p : `+${p}`) : null);
    }),
  );
}

export function haptic(type: 'success' | 'error') {
  tg?.HapticFeedback?.notificationOccurred(type);
}
