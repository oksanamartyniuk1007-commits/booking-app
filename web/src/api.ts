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
  logo_url?: string | null;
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
  /** Є, якщо записались через сайт: посилання, щоб отримувати сповіщення в Telegram */
  telegramLink?: string | null;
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

// ---------- Кабінет і реєстрація ----------

export interface EditableService {
  id?: string;
  name: string;
  description?: string | null;
  duration_min: number;
  buffer_min: number;
  price: number | null;
  requires_confirmation: boolean;
}

export interface ScheduleDay {
  weekday: number; // 1 = пн
  enabled: boolean;
  start: string;
  end: string;
  breakStart: string | null;
  breakEnd: string | null;
}

export interface NicheTemplate {
  key: string;
  label: string;
  emoji: string;
  services: EditableService[];
}

export interface MyBusiness {
  id: string;
  slug: string;
  name: string;
  niche: string;
}

export interface AdminData {
  business: MyBusiness & {
    address: string | null;
    phone: string | null;
    description: string | null;
    timezone: string;
    logo_url: string | null;
  };
  logoSupported: boolean;
  botUsername: string | null;
  services: EditableService[];
  schedule: ScheduleDay[];
}

export interface TimeOff {
  id: string;
  from: string; // YYYY-MM-DD, включно
  to: string;
  reason: string | null;
}

export interface AdminBooking {
  id: string;
  starts_at: string;
  status: 'pending' | 'awaiting_payment' | 'confirmed';
  client_comment: string | null;
  answers: Record<string, string | boolean>;
  client_confirmed_at: string | null;
  service: { name: string; duration_min: number };
  staff: { name: string };
  client: { name: string; phone: string | null };
}

export const adminApi = {
  templates: () => request<NicheTemplate[]>('/api/templates'),
  slugAvailable: (slug: string) =>
    request<{ available: boolean; reason?: string }>(`/api/slug-available?slug=${encodeURIComponent(slug)}`),
  setup: (input: Record<string, unknown>) =>
    request<{ id: string; slug: string; botUsername: string | null }>('/api/setup', { method: 'POST', body: JSON.stringify(input) }),
  myBusinesses: () => request<{ businesses: MyBusiness[]; botUsername: string | null }>('/api/me/businesses'),
  load: (id: string) => request<AdminData>(`/api/admin/${id}`),
  bookings: (id: string) =>
    request<{ bookings: AdminBooking[]; formFields: { id: string; label: string }[] }>(`/api/admin/${id}/bookings`),
  timeOff: (id: string) => request<{ items: TimeOff[] }>(`/api/admin/${id}/time-off`),
  addTimeOff: (id: string, body: { from: string; to: string; reason?: string }) =>
    request<{ ok: true; conflicts: number }>(`/api/admin/${id}/time-off`, { method: 'POST', body: JSON.stringify(body) }),
  deleteTimeOff: (id: string, timeOffId: string) => request(`/api/admin/${id}/time-off/${timeOffId}`, { method: 'DELETE' }),
  saveProfile: (id: string, body: { name: string; address?: string; phone?: string; description?: string }) =>
    request(`/api/admin/${id}/profile`, { method: 'PUT', body: JSON.stringify(body) }),
  saveServices: (id: string, services: EditableService[]) =>
    request(`/api/admin/${id}/services`, { method: 'PUT', body: JSON.stringify(services) }),
  saveSchedule: (id: string, schedule: ScheduleDay[]) =>
    request(`/api/admin/${id}/schedule`, { method: 'PUT', body: JSON.stringify(schedule) }),
  confirmBooking: (id: string, bookingId: string) => request(`/api/admin/${id}/bookings/${bookingId}/confirm`, { method: 'POST' }),
  cancelBooking: (id: string, bookingId: string) => request(`/api/admin/${id}/bookings/${bookingId}/cancel`, { method: 'POST' }),
  slots: (id: string, serviceId: string, date: string) =>
    request<{ slots: Slot[] }>(`/api/admin/${id}/slots?` + new URLSearchParams({ service: serviceId, date })),
  createBooking: (
    id: string,
    body: { serviceId: string; start: string; name: string; phone?: string; comment?: string; force?: boolean },
  ) => request<{ id: string }>(`/api/admin/${id}/bookings`, { method: 'POST', body: JSON.stringify(body) }),
  uploadLogo: (id: string, dataUrl: string) =>
    request<{ logo_url: string }>(`/api/admin/${id}/logo`, { method: 'PUT', body: JSON.stringify({ dataUrl }) }),
  deleteLogo: (id: string) => request(`/api/admin/${id}/logo`, { method: 'DELETE' }),
};

export function bookingLinks(slug: string, botUsername: string | null) {
  return {
    telegram: botUsername ? `https://t.me/${botUsername}?start=${slug}` : null,
    web: `${window.location.origin}/b/${slug}`,
  };
}

export const api = {
  business: (slug: string) => request<BusinessPage>(`/api/b/${encodeURIComponent(slug)}`),
  slots: (slug: string, serviceId: string, staffId: string | null, date: string) =>
    request<{ slots: Slot[] }>(
      `/api/b/${encodeURIComponent(slug)}/slots?` +
        new URLSearchParams({ service: serviceId, date, ...(staffId ? { staff: staffId } : {}) }),
    ),
  myContact: () => request<{ name: string | null; phone: string | null }>('/api/me/contact'),
  book: (slug: string, input: Record<string, unknown>) =>
    request<{ booking: CreatedBooking }>(`/api/b/${encodeURIComponent(slug)}/bookings`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
};
