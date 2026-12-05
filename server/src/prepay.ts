export interface PrepayService {
  price: number | string | null;
  prepay_mode: 'none' | 'fixed' | 'percent' | 'full';
  prepay_value: number | string;
  prepay_new_only: boolean;
}

/**
 * Передоплата вимкнена в MVP (рішення від 2026-12-05): додамо, коли з'являться перші клієнти.
 * Увімкнути: змінна середовища PAYMENTS_ENABLED=true + інтеграція monobank.
 */
export const PAYMENTS_ENABLED = process.env.PAYMENTS_ENABLED === 'true';

/** Сума передоплати в гривнях (0 = не потрібна) */
export function prepayAmount(s: PrepayService, isNewClient: boolean): number {
  if (!PAYMENTS_ENABLED || s.prepay_mode === 'none') return 0;
  if (s.prepay_new_only && !isNewClient) return 0;
  const price = s.price == null ? null : Number(s.price);
  const value = Number(s.prepay_value);
  switch (s.prepay_mode) {
    case 'fixed':
      return round2(value);
    case 'percent':
      return price == null ? 0 : round2((price * value) / 100);
    case 'full':
      return price == null ? 0 : round2(price);
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;
