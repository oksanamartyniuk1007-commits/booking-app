// Реєстрація бізнесу і кабінет власника. Доступ — лише з Telegram (перевірений initData).
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { db, ACTIVE_STATUSES } from './db.js';
import { verifyInitData, type TgUser } from './telegram-auth.js';
import { NICHES } from './templates.js';
import { bot, notify, escapeHtml } from './bot.js';
import { formatUk, todayIn, zonedToUtc, addDays } from './time.js';

const BOT_TOKEN = process.env.BOT_TOKEN ?? '';
export const admin = new Hono();

// ---------- Допоміжне ----------

function tgUser(c: Context): TgUser | null {
  const h = c.req.header('X-Telegram-Init-Data');
  return h && BOT_TOKEN ? verifyInitData(h, BOT_TOKEN) : null;
}

const NOT_TG = { error: 'Відкрийте кабінет через Telegram-бота' };

/** Повертає бізнес, якщо користувач — його власник або адміністратор */
async function manageable(bizId: string, tgId: number) {
  const { data } = await db
    .from('staff')
    .select('id, role, business:businesses(id, slug, name, niche, address, phone, timezone, booking_mode)')
    .eq('business_id', bizId)
    .eq('tg_user_id', tgId)
    .in('role', ['owner', 'admin'])
    .maybeSingle();
  return data as unknown as {
    id: string;
    role: string;
    business: { id: string; slug: string; name: string; niche: string; address: string | null; phone: string | null; timezone: string; booking_mode: string };
  } | null;
}

let botUsername: string | null = null;
async function getBotUsername() {
  if (!botUsername && bot) botUsername = (await bot.api.getMe()).username ?? null;
  return botUsername;
}

// ---------- Графік: 7 днів, у кожного — час роботи і необов'язкова перерва ----------

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const DaySchema = z
  .object({
    weekday: z.number().int().min(1).max(7),
    enabled: z.boolean(),
    start: Time,
    end: Time,
    breakStart: Time.nullable().optional(),
    breakEnd: Time.nullable().optional(),
  })
  .refine((d) => !d.enabled || d.start < d.end, { message: 'Початок роботи має бути раніше за кінець' })
  .refine((d) => !d.enabled || !d.breakStart || !d.breakEnd || (d.start < d.breakStart && d.breakStart < d.breakEnd && d.breakEnd < d.end), {
    message: 'Перерва має бути в межах робочого дня',
  });
const ScheduleSchema = z.array(DaySchema).length(7);
type Day = z.infer<typeof DaySchema>;

function scheduleToRows(staffId: string, days: Day[]) {
  return days
    .filter((d) => d.enabled)
    .flatMap((d) =>
      d.breakStart && d.breakEnd
        ? [
            { staff_id: staffId, weekday: d.weekday, start_time: d.start, end_time: d.breakStart },
            { staff_id: staffId, weekday: d.weekday, start_time: d.breakEnd, end_time: d.end },
          ]
        : [{ staff_id: staffId, weekday: d.weekday, start_time: d.start, end_time: d.end }],
    );
}

function rowsToSchedule(rows: { weekday: number; start_time: string; end_time: string }[]): Day[] {
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const r = rows.filter((x) => x.weekday === weekday).sort((a, b) => a.start_time.localeCompare(b.start_time));
    const hhmm = (t: string) => t.slice(0, 5);
    if (!r.length) return { weekday, enabled: false, start: '09:00', end: '18:00', breakStart: null, breakEnd: null };
    return {
      weekday,
      enabled: true,
      start: hhmm(r[0].start_time),
      end: hhmm(r[r.length - 1].end_time),
      breakStart: r.length > 1 ? hhmm(r[0].end_time) : null,
      breakEnd: r.length > 1 ? hhmm(r[1].start_time) : null,
    };
  });
}

// ---------- Послуги ----------

const ServiceSchema = z.object({
  id: z.string().uuid().optional(), // немає id = нова послуга
  name: z.string().trim().min(2).max(100),
  duration_min: z.number().int().min(5).max(720),
  buffer_min: z.number().int().min(0).max(240).default(0),
  price: z.number().min(0).max(1_000_000).nullable(),
  requires_confirmation: z.boolean().default(false),
});
const ServicesSchema = z.array(ServiceSchema).min(1, 'Додайте хоча б одну послугу').max(50);

// ---------- Шаблони ніш ----------

admin.get('/api/templates', (c) =>
  c.json(
    NICHES.map((n) => ({
      key: n.key,
      label: n.label,
      emoji: n.emoji,
      services: n.services.map((s) => ({
        name: s.name,
        duration_min: s.duration_min,
        buffer_min: s.buffer_min ?? 0,
        price: s.price,
        requires_confirmation: (s.booking_mode ?? n.booking_mode) === 'request',
      })),
    })),
  ),
);

admin.get('/api/slug-available', async (c) => {
  const slug = c.req.query('slug') ?? '';
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return c.json({ available: false, reason: 'Лише латинські літери, цифри й дефіс, 3–40 символів' });
  const { data } = await db.from('businesses').select('id').eq('slug', slug).maybeSingle();
  return c.json({ available: !data });
});

// ---------- Реєстрація ----------

const SetupSchema = z.object({
  niche: z.string(),
  name: z.string().trim().min(2).max(100),
  slug: z.string().regex(/^[a-z0-9-]{3,40}$/),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  ownerName: z.string().trim().min(2).max(100),
  services: ServicesSchema,
  schedule: ScheduleSchema,
});

admin.post('/api/setup', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const parsed = SetupSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Перевірте дані' }, 400);
  const input = parsed.data;
  const niche = NICHES.find((n) => n.key === input.niche) ?? NICHES.find((n) => n.key === 'other')!;

  const { data: taken } = await db.from('businesses').select('id').eq('slug', input.slug).maybeSingle();
  if (taken) return c.json({ error: 'Це посилання вже зайняте, оберіть інше' }, 409);

  const { data: biz, error } = await db
    .from('businesses')
    .insert({
      slug: input.slug,
      name: input.name,
      niche: niche.key,
      address: input.address || null,
      phone: input.phone || null,
      booking_mode: 'instant',
    })
    .select('id, slug')
    .single();
  if (error) {
    if (error.code === '23505') return c.json({ error: 'Це посилання вже зайняте, оберіть інше' }, 409);
    throw error;
  }

  try {
    const { data: owner, error: e1 } = await db
      .from('staff')
      .insert({ business_id: biz.id, name: input.ownerName, title: niche.staffTitle, role: 'owner', tg_user_id: user.id })
      .select('id')
      .single();
    if (e1) throw e1;

    const { data: services, error: e2 } = await db
      .from('services')
      .insert(input.services.map((s, i) => serviceRow(biz.id, s, i)))
      .select('id');
    if (e2) throw e2;

    const results = await Promise.all([
      db.from('staff_services').insert(services.map((s) => ({ staff_id: owner.id, service_id: s.id }))),
      db.from('working_hours').insert(scheduleToRows(owner.id, input.schedule)),
      niche.formFields.length
        ? db.from('form_fields').insert(
            niche.formFields.map((f, i) => ({ business_id: biz.id, label: f.label, kind: f.kind, required: f.required ?? false, position: i })),
          )
        : Promise.resolve({ error: null }),
    ]);
    for (const r of results) if (r.error) throw r.error;
  } catch (e) {
    await db.from('businesses').delete().eq('id', biz.id); // відкат: каскадно видалить усе створене
    throw e;
  }

  return c.json({ id: biz.id, slug: biz.slug, botUsername: await getBotUsername() }, 201);
});

function serviceRow(businessId: string, s: z.infer<typeof ServiceSchema>, position: number) {
  return {
    business_id: businessId,
    name: s.name,
    duration_min: s.duration_min,
    buffer_min: s.buffer_min,
    price: s.price,
    booking_mode: s.requires_confirmation ? 'request' : null,
    position,
    is_active: true,
  };
}

// ---------- Кабінет ----------

admin.get('/api/me/businesses', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const { data, error } = await db
    .from('staff')
    .select('role, business:businesses(id, slug, name, niche)')
    .eq('tg_user_id', user.id)
    .in('role', ['owner', 'admin']);
  if (error) throw error;
  return c.json({ businesses: data.map((r) => r.business), botUsername: await getBotUsername() });
});

admin.get('/api/admin/:bizId', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);

  const [services, hours] = await Promise.all([
    db
      .from('services')
      .select('id, name, duration_min, buffer_min, price, booking_mode')
      .eq('business_id', m.business.id)
      .eq('is_active', true)
      .order('position'),
    db.from('working_hours').select('weekday, start_time, end_time').eq('staff_id', m.id),
  ]);
  if (services.error) throw services.error;
  if (hours.error) throw hours.error;

  return c.json({
    business: m.business,
    botUsername: await getBotUsername(),
    services: services.data.map((s) => ({ ...s, price: s.price == null ? null : Number(s.price), requires_confirmation: s.booking_mode === 'request' })),
    schedule: rowsToSchedule(hours.data),
  });
});

const ProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
});

admin.put('/api/admin/:bizId/profile', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);
  const parsed = ProfileSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Перевірте дані' }, 400);
  const { error } = await db
    .from('businesses')
    .update({ name: parsed.data.name, address: parsed.data.address || null, phone: parsed.data.phone || null })
    .eq('id', m.business.id);
  if (error) throw error;
  return c.json({ ok: true });
});

admin.put('/api/admin/:bizId/services', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);
  const parsed = ServicesSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Перевірте дані' }, 400);
  const bizId = m.business.id;

  const { data: existing } = await db.from('services').select('id').eq('business_id', bizId).eq('is_active', true);
  const keepIds = new Set(parsed.data.filter((s) => s.id).map((s) => s.id!));

  // Видалені послуги лише деактивуємо: на них можуть посилатися старі записи
  const removed = (existing ?? []).map((s) => s.id).filter((id) => !keepIds.has(id));
  if (removed.length) await db.from('services').update({ is_active: false }).in('id', removed);

  for (const [i, s] of parsed.data.entries()) {
    const row = serviceRow(bizId, s, i);
    if (s.id) {
      const { error } = await db.from('services').update(row).eq('id', s.id).eq('business_id', bizId);
      if (error) throw error;
    } else {
      const { data: created, error } = await db.from('services').insert(row).select('id').single();
      if (error) throw error;
      // нову послугу одразу призначаємо всім активним спеціалістам
      const { data: staff } = await db.from('staff').select('id').eq('business_id', bizId).eq('is_active', true);
      if (staff?.length) await db.from('staff_services').insert(staff.map((st) => ({ staff_id: st.id, service_id: created.id })));
    }
  }
  return c.json({ ok: true });
});

admin.put('/api/admin/:bizId/schedule', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);
  const parsed = ScheduleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Перевірте графік' }, 400);

  const del = await db.from('working_hours').delete().eq('staff_id', m.id);
  if (del.error) throw del.error;
  const rows = scheduleToRows(m.id, parsed.data);
  if (rows.length) {
    const ins = await db.from('working_hours').insert(rows);
    if (ins.error) throw ins.error;
  }
  return c.json({ ok: true });
});

// ---------- Записи ----------

const BOOKING_FIELDS = `
  id, starts_at, status, client_comment, answers, client_confirmed_at,
  service:services(name, duration_min),
  staff:staff(name),
  client:clients(name, phone, tg_user_id)
`;

admin.get('/api/admin/:bizId/bookings', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);
  const tz = m.business.timezone;
  const from = zonedToUtc(todayIn(tz), '00:00', tz);
  const to = zonedToUtc(addDays(todayIn(tz), 31), '00:00', tz);

  const [bookings, fields] = await Promise.all([
    db
      .from('bookings')
      .select(BOOKING_FIELDS)
      .eq('business_id', m.business.id)
      .in('status', ACTIVE_STATUSES as unknown as string[])
      .gte('starts_at', from.toISOString())
      .lt('starts_at', to.toISOString())
      .order('starts_at')
      .limit(300),
    db.from('form_fields').select('id, label').eq('business_id', m.business.id),
  ]);
  if (bookings.error) throw bookings.error;
  return c.json({ bookings: bookings.data, formFields: fields.data ?? [] });
});

async function bookingForBusiness(id: string, bizId: string) {
  const { data } = await db
    .from('bookings')
    .select(`${BOOKING_FIELDS}, business_id`)
    .eq('id', id)
    .eq('business_id', bizId)
    .maybeSingle();
  return data as unknown as {
    id: string;
    starts_at: string;
    status: string;
    service: { name: string };
    client: { name: string; tg_user_id: number | null };
  } | null;
}

admin.post('/api/admin/:bizId/bookings/:id/confirm', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);
  const b = await bookingForBusiness(c.req.param('id'), m.business.id);
  if (!b) return c.json({ error: 'Запис не знайдено' }, 404);
  if (b.status !== 'pending') return c.json({ error: 'Запис уже підтверджено або скасовано' }, 409);

  await db.from('bookings').update({ status: 'confirmed' }).eq('id', b.id);
  await notify(
    b.client.tg_user_id,
    `✅ <b>Ваш запис підтверджено!</b>\n\n<b>${escapeHtml(b.service.name)}</b>\n📅 ${formatUk(b.starts_at, m.business.timezone)}\n📍 ${escapeHtml(m.business.name)}${m.business.address ? ', ' + escapeHtml(m.business.address) : ''}\n\nНагадаємо напередодні.`,
  );
  return c.json({ ok: true });
});

admin.post('/api/admin/:bizId/bookings/:id/cancel', async (c) => {
  const user = tgUser(c);
  if (!user) return c.json(NOT_TG, 401);
  const m = await manageable(c.req.param('bizId'), user.id);
  if (!m) return c.json({ error: 'Немає доступу' }, 403);
  const b = await bookingForBusiness(c.req.param('id'), m.business.id);
  if (!b) return c.json({ error: 'Запис не знайдено' }, 404);
  if (b.status === 'cancelled') return c.json({ ok: true });

  await db.from('bookings').update({ status: 'cancelled', cancelled_at: new Date().toISOString(), cancelled_by: 'business' }).eq('id', b.id);
  const username = await getBotUsername();
  await notify(
    b.client.tg_user_id,
    `❌ <b>Ваш запис скасовано</b>\n\n<b>${escapeHtml(b.service.name)}</b>\n📅 ${formatUk(b.starts_at, m.business.timezone)}\n📍 ${escapeHtml(m.business.name)}\n\n` +
      `Вибачте за незручності.` +
      (username ? ` <a href="https://t.me/${username}?start=${m.business.slug}">Обрати інший час</a>` : ''),
  );
  return c.json({ ok: true });
});
