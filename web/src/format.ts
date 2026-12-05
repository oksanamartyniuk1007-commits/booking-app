import type { Service } from './api';

export function todayIn(tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Для календарної стрічки: { weekday: 'пн', day: '8', month: 'груд.' } */
export function dayParts(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', ...o }).format(dt);
  return { weekday: f({ weekday: 'short' }), day: String(d), month: f({ month: 'short' }) };
}

export function timeIn(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('uk-UA', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function dateTimeIn(iso: string, tz: string): string {
  const dt = new Date(iso);
  const day = new Intl.DateTimeFormat('uk-UA', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(dt);
  return `${day}, ${timeIn(iso, tz)}`;
}

export function duration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} год` : '', m ? `${m} хв` : ''].filter(Boolean).join(' ');
}

export function price(p: number | null): string {
  if (p == null) return 'Ціна після консультації';
  if (Number(p) === 0) return 'Безкоштовно';
  return `${Number(p).toLocaleString('uk-UA')} грн`;
}

/** Текст про передоплату для картки послуги, або null */
export function prepayLabel(s: Service): string | null {
  const v = Number(s.prepay_value);
  let text: string | null = null;
  if (s.prepay_mode === 'fixed') text = `Передоплата ${v} грн`;
  else if (s.prepay_mode === 'percent') text = `Передоплата ${v}%`;
  else if (s.prepay_mode === 'full') text = 'Оплата онлайн при записі';
  if (text && s.prepay_new_only) text += ' (для нових клієнтів)';
  return text;
}
