import { db, ACTIVE_STATUSES } from './db.js';
import { zonedToUtc, isoWeekday, todayIn, addDays } from './time.js';

export interface Slot {
  start: string; // ISO UTC
  staffIds: string[]; // хто з спеціалістів вільний у цей час
}

interface Business {
  id: string;
  timezone: string;
  slot_step_min: number;
  min_notice_min: number;
  max_days_ahead: number;
}

interface Service {
  id: string;
  duration_min: number;
  buffer_min: number;
}

type Range = [number, number]; // ms

const overlaps = (a: Range, b: Range) => a[0] < b[1] && b[0] < a[1];

/** Спеціалісти, які виконують послугу (і активні) */
export async function staffForService(businessId: string, serviceId: string): Promise<string[]> {
  const { data, error } = await db
    .from('staff_services')
    .select('staff_id, staff!inner(id, is_active, business_id)')
    .eq('service_id', serviceId)
    .eq('staff.is_active', true)
    .eq('staff.business_id', businessId);
  if (error) throw error;
  return data.map((r) => r.staff_id);
}

/**
 * Вільні слоти на конкретну локальну дату.
 * staffIds — кандидати (один обраний спеціаліст або всі, хто виконує послугу).
 */
export async function getSlots(
  business: Business,
  service: Service,
  staffIds: string[],
  date: string,
  now = new Date(),
): Promise<Slot[]> {
  if (staffIds.length === 0) return [];
  const tz = business.timezone;
  const today = todayIn(tz, now);
  if (date < today || date > addDays(today, business.max_days_ahead)) return [];

  const dayStart = zonedToUtc(date, '00:00', tz);
  const dayEnd = zonedToUtc(addDays(date, 1), '00:00', tz);

  const [hoursRes, bookingsRes, offRes] = await Promise.all([
    db.from('working_hours').select('staff_id, start_time, end_time').in('staff_id', staffIds).eq('weekday', isoWeekday(date)),
    db
      .from('bookings')
      .select('staff_id, starts_at, ends_at')
      .in('staff_id', staffIds)
      .in('status', ACTIVE_STATUSES as unknown as string[])
      .lt('starts_at', dayEnd.toISOString())
      .gt('ends_at', dayStart.toISOString()),
    db
      .from('time_off')
      .select('staff_id, starts_at, ends_at')
      .in('staff_id', staffIds)
      .lt('starts_at', dayEnd.toISOString())
      .gt('ends_at', dayStart.toISOString()),
  ]);
  for (const r of [hoursRes, bookingsRes, offRes]) if (r.error) throw r.error;

  const busy = new Map<string, Range[]>();
  for (const b of [...bookingsRes.data!, ...offRes.data!]) {
    const list = busy.get(b.staff_id) ?? [];
    list.push([Date.parse(b.starts_at), Date.parse(b.ends_at)]);
    busy.set(b.staff_id, list);
  }

  const stepMs = business.slot_step_min * 60_000;
  const durMs = service.duration_min * 60_000;
  const occupyMs = (service.duration_min + service.buffer_min) * 60_000;
  const earliest = now.getTime() + business.min_notice_min * 60_000;

  const byStart = new Map<number, string[]>();
  for (const wh of hoursRes.data!) {
    const winStart = zonedToUtc(date, wh.start_time, tz).getTime();
    const winEnd = zonedToUtc(date, wh.end_time, tz).getTime();
    const staffBusy = busy.get(wh.staff_id) ?? [];
    for (let t = winStart; t + durMs <= winEnd; t += stepMs) {
      if (t < earliest) continue;
      const occupied: Range = [t, t + occupyMs];
      if (staffBusy.some((r) => overlaps(r, occupied))) continue;
      const list = byStart.get(t) ?? [];
      list.push(wh.staff_id);
      byStart.set(t, list);
    }
  }

  return [...byStart.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, ids]) => ({ start: new Date(t).toISOString(), staffIds: ids }));
}
