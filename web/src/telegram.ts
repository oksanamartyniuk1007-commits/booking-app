// Тонка обгортка над Telegram WebApp SDK. Поза Telegram усе працює як звичайний сайт.

interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name: string; last_name?: string } };
  ready(): void;
  expand(): void;
  HapticFeedback?: { notificationOccurred(type: 'success' | 'error' | 'warning'): void };
  openTelegramLink?(url: string): void;
  openLink?(url: string): void;
  showConfirm?(message: string, callback: (ok: boolean) => void): void;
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

export function haptic(type: 'success' | 'error') {
  tg?.HapticFeedback?.notificationOccurred(type);
}
