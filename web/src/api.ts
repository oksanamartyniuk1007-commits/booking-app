import { tg } from './telegram';

const BASE = import.meta.env.VITE_API_URL ?? '';

export type PrepayMode = 'none' | 'fixed' | 'percent' | 'full';

export interface Business {
  id: string;
  slug: string;
  name: string;
  niche: string;
  description: string | null;
  address: string | null;
  phone: string | null;
  timezone: string;
  booking_mode: 'instant' | 'request';
  max_days_ahead: number;
}

export interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_min: number;
  price: number | null;
  prepay_mode: PrepayMode;
  prepay_value: number;
  prepay_new_only: boolean;
  refund_hours: number;
  booking_mode: 'instant' | 'request' | null;
}

export interface Staff {
  id: string;
  name: string;
  title: string | null;
  photo_url: string | null;
  serviceIds: string[];
}

export interface FormField {
  id: string;
  label: string;
  kind: 'text' | 'textarea' | 'checkbox';
  required: boolean;
}

export interface BusinessPage {
  business: Business;
  services: Service[];
  staff: Staff[];
  formFields: FormField[];
  paymentsEnabled: boolean;
}

export interface Slot {
  start: string;
  staffIds: string[];
}

export interface CreatedBooking {
  id: string;
  status: 'pending' | 'awaiting_payment' | 'confirmed';
  starts_at: string;
  prepay_amount: number;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(tg ? { 'X-Telegram-Init-Data': tg.initData } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError('Немає з’єднання. Перевірте інтернет і спробуйте ще раз.', 0);
  }
  if (res.status >= 502 && res.status <= 504) {
    throw new ApiError('Сервер тимчасово недоступний. Спробуйте за хвилину.', res.status);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? 'Щось пішло не так. Спробуйте ще раз.', res.status);
  return body as T;
}

export const api = {
  business: (slug: string) => request<BusinessPage>(`/api/b/${encodeURIComponent(slug)}`),
  slots: (slug: string, serviceId: string, staffId: string | null, date: string) =>
    request<{ slots: Slot[] }>(
      `/api/b/${encodeURIComponent(slug)}/slots?` +
        new URLSearchParams({ service: serviceId, date, ...(staffId ? { staff: staffId } : {}) }),
    ),
  book: (slug: string, input: Record<string, unknown>) =>
    request<{ booking: CreatedBooking }>(`/api/b/${encodeURIComponent(slug)}/bookings`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
};
