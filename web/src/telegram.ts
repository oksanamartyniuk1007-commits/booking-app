// Тонка обгортка над Telegram WebApp SDK. Поза Telegram усе працює як звичайний сайт.

interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { user?: { id: number; first_name: string; last_name?: string } };
  ready(): void;
  expand(): void;
  HapticFeedback?: { notificationOccurred(type: 'success' | 'error' | 'warning'): void };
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

export function haptic(type: 'success' | 'error') {
  tg?.HapticFeedback?.notificationOccurred(type);
}
