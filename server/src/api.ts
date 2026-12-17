import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { db } from './db.js';
import { getSlots, staffForService } from './slots.js';
import { verifyInitData, type TgUser } from './telegram-auth.js';
import { prepayAmount, PAYMENTS_ENABLED } from './prepay.js';
import { notify, escapeHtml } from './bot.js';
import { formatUk, todayIn } from './time.js';
import { admin, getBotUsername } from './admin.js';
import { normalizePhone } from './phone.js';

const BOT_TOKEN = process.env.BOT_TOKEN ?? '';

export const api = new Hono();
api.use('/api/*', cors());
api.route('/', admin);

api.get('/health', (c) => c.json({ ok: true }));

// Для головної сторінки (лендінгу): ім'я бота, щоб кнопки вели в правильного бота
api.get('/api/info', async (c) => c.json({ botUsername: await getBotUsername().catch(() => null) }));

const BUSINESS_PUBLIC =
  'id, slug, name, niche, description, address, phone, timezone, booking_mode, slot_step_min, min_notice_min, max_days_ahead';

interface PublicBusiness {
  id: string;
  slug: string;
  name: string;
  niche: string;
  description: string | null;
  address: string | null;
  phone: string | null;
  timezone: string;
  booking_mode: 'instant' | 'request';
  slot_step_min: number;
  min_notice_min: number;
  max_days_ahead: number;
  logo_url?: string | null;
}

async function loadBusiness(slug: string): Promise<PublicBusiness | null> {
  const r = await db.from('businesses').select(`${BUSINESS_PUBLIC}, logo_url`).eq('slug', slug).maybeSingle();
  // 42703 = колонки ще немає (міграцію 0004 не запущено) — працюємо без логотипу
  if (r.error?.code === '42703') {
    const fallback = await db.from('businesses').select(BUSINESS_PUBLIC).eq('slug', slug).maybeSingle();
    if (fallback.error) throw fallback.error;
    return fallback.data as PublicBusiness | null;
  }
  if (r.error) throw r.error;
  return r.data as PublicBusiness | null;
}

function tgUserFrom(header: string | undefined): TgUser | null {
  return header && BOT_TOKEN ? verifyInitData(header, BOT_TOKEN) : null;
}

// ---------- Публічна сторінка бізнесу ----------
api.get('/api/b/:slug', async (c) => {
  const business = await loadBusiness(c.req.param('slug'));
  if (!business) return c.json({ error: 'Бізнес не знайдено' }, 404);

  const [services, staff, links, fields] = await Promise.all([
    db
      .from('services')
      .select('id, name, description, duration_min, price, prepay_mode, prepay_value, prepay_new_only, refund_hours, booking_mode')
      .eq('business_id', business.id)
      .eq('is_active', true)
      .order('position'),
    db.from('staff').select('id, name, title, photo_url').eq('business_id', business.id).eq('is_active', true).order('created_at'),
    db.from('staff_services').select('staff_id, service_id, staff!inner(business_id)').eq('staff.business_id', business.id),
    db.from('form_fields').select('id, label, kind, required').eq('business_id', business.id).order('position'),
  ]);
  for (const r of [services, staff, links, fields]) if (r.error) throw r.error;

  const staffWithServices = staff.data!.map((s) => ({
    ...s,
    serviceIds: links.data!.filter((l) => l.staff_id === s.id).map((l) => l.service_id),
  }));

  return c.json({
    business,
    services: services.data,
    staff: staffWithServices,
    formFields: fields.data,
    paymentsEnabled: PAYMENTS_ENABLED,
  });
});

// ---------- Збережені дані клієнта (для автозаповнення форми) ----------
// Лише для перевіреного користувача Telegram і лише його власні дані: ім'я й телефон з останнього запису
api.get('/api/me/contact', async (c) => {
  const tgUser = tgUserFrom(c.req.header('X-Telegram-Init-Data'));
  if (!tgUser) return c.json({ name: null, phone: null });
  const { data } = await db
    .from('clients')
    .select('name, phone')
    .eq('tg_user_id', tgUser.id)
    .not('phone', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return c.json({ name: data?.name ?? null, phone: data?.phone ?? null });
});

// ---------- Вільні слоти ----------
api.get('/api/b/:slug/slots', async (c) => {
  const { service: serviceId, staff: staffId, date } = c.req.query();
  if (!serviceId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: 'Потрібні service і date' }, 400);

  const business = await loadBusiness(c.req.param('slug'));
  if (!business) return c.json({ error: 'Бізнес не знайдено' }, 404);

  const { data: service } = await db
    .from('services')
    .select('id, duration_min, buffer_min')
    .eq('id', serviceId)
    .eq('business_id', business.id)
    .eq('is_active', true)
    .maybeSingle();
  if (!service) return c.json({ error: 'Послугу не знайдено' }, 404);

  let candidates = await staffForService(business.id, service.id);
  if (staffId) candidates = candidates.filter((id) => id === staffId);

  const slots = await getSlots(business, service, candidates, date);
  return c.json({ slots });
});

// ---------- Створення запису ----------
const BookingInput = z.object({
  serviceId: z.string().uuid(),
  staffId: z.string().uuid().nullable().optional(), // null = «будь-який спеціаліст»
  start: z.string().datetime(),
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(10).max(20),
  comment: z.string().trim().max(1000).optional(),
  answers: z.record(z.string(), z.union([z.string().max(2000), z.boolean()])).optional(),
});


api.post('/api/b/:slug/bookings', async (c) => {
  const parsed = BookingInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Перевірте правильність заповнення форми', details: parsed.error.issues }, 400);
  const input = parsed.data;

  const phone = normalizePhone(input.phone);
  if (!phone) return c.json({ error: 'Невірний номер телефону' }, 400);

  const tgUser = tgUserFrom(c.req.header('X-Telegram-Init-Data'));

  const business = await loadBusiness(c.req.param('slug'));
  if (!business) return c.json({ error: 'Бізнес не знайдено' }, 404);

  const { data: service } = await db
    .from('services')
    .select('*')
    .eq('id', input.serviceId)
    .eq('business_id', business.id)
    .eq('is_active', true)
    .maybeSingle();
  if (!service) return c.json({ error: 'Послугу не знайдено' }, 404);

  // Обов'язкові поля анкети
  const { data: fields } = await db.from('form_fields').select('id, label, required').eq('business_id', business.id);
  for (const f of fields ?? []) {
    const v = input.answers?.[f.id];
    if (f.required && (v === undefined || v === '' || v === false)) {
      return c.json({ error: `Заповніть поле «${f.label}»` }, 400);
    }
  }

  // Повторна перевірка, що слот досі вільний
  const date = todayIn(business.timezone, new Date(input.start));
  let candidates = await staffForService(business.id, service.id);
  if (input.staffId) candidates = candidates.filter((id) => id === input.staffId);
  const slots = await getSlots(business, service, candidates, date);
  const slot = slots.find((s) => s.start === new Date(input.start).toISOString());
  if (!slot) return c.json({ error: 'Цей час щойно зайняли. Оберіть, будь ласка, інший.' }, 409);
  const staffId = slot.staffIds[0];

  // Клієнт: шукаємо за Telegram ID, потім за телефоном
  let client: { id: string } | null = null;
  if (tgUser) {
    client = (await db.from('clients').select('id').eq('business_id', business.id).eq('tg_user_id', tgUser.id).maybeSingle()).data;
  }
  if (!client) {
    client = (await db.from('clients').select('id').eq('business_id', business.id).eq('phone', phone).maybeSingle()).data;
  }
  if (client) {
    await db
      .from('clients')
      .update({ name: input.name, phone, ...(tgUser ? { tg_user_id: tgUser.id } : {}) })
      .eq('id', client.id);
  } else {
    const ins = await db
      .from('clients')
      .insert({ business_id: business.id, name: input.name, phone, tg_user_id: tgUser?.id ?? null })
      .select('id')
      .single();
    if (ins.error) throw ins.error;
    client = ins.data;
  }

  const { count: pastVisits } = await db
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', client.id)
    .in('status', ['confirmed', 'completed']);
  const isNewClient = !pastVisits;

  const mode = service.booking_mode ?? business.booking_mode;
  const prepay = prepayAmount(service, isNewClient);
  const status = mode === 'request' ? 'pending' : prepay > 0 ? 'awaiting_payment' : 'confirmed';

  const startsAt = new Date(input.start);
  const endsAt = new Date(startsAt.getTime() + (service.duration_min + service.buffer_min) * 60_000);

  const ins = await db
    .from('bookings')
    .insert({
      business_id: business.id,
      staff_id: staffId,
      service_id: service.id,
      client_id: client.id,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status,
      price: service.price,
      prepay_amount: prepay,
      payment_status: prepay > 0 ? 'pending' : 'not_required',
      answers: input.answers ?? {},
      client_comment: input.comment ?? null,
    })
    .select('id, status, starts_at, prepay_amount')
    .single();
  if (ins.error) {
    if (ins.error.code === '23P01') return c.json({ error: 'Цей час щойно зайняли. Оберіть, будь ласка, інший.' }, 409);
    throw ins.error;
  }
  const booking = ins.data;

  // ---------- Сповіщення ----------
  const when = formatUk(startsAt, business.timezone);
  const { data: team } = await db
    .from('staff')
    .select('id, name, tg_user_id, role')
    .eq('business_id', business.id)
    .not('tg_user_id', 'is', null);
  const specialist = (team ?? []).find((s) => s.id === staffId);
  const recipients = new Set(
    (team ?? []).filter((s) => s.id === staffId || s.role === 'owner' || s.role === 'admin').map((s) => s.tg_user_id),
  );
  const answersText = (fields ?? [])
    .filter((f) => input.answers?.[f.id] !== undefined && input.answers?.[f.id] !== '')
    .map((f) => `${escapeHtml(f.label)}: ${input.answers![f.id] === true ? 'так' : escapeHtml(String(input.answers![f.id]))}`)
    .join('\n');
  const statusLine = {
    pending: '🕐 Потребує підтвердження',
    awaiting_payment: `💳 Очікує передоплату ${prepay} грн`,
    confirmed: '✅ Підтверджено',
  }[status];

  const teamMsg =
    `🆕 <b>Новий запис</b>${isNewClient ? ' (новий клієнт)' : ''}\n\n` +
    `<b>${escapeHtml(service.name)}</b>\n📅 ${when}\n` +
    (specialist ? `👤 Спеціаліст: ${escapeHtml(specialist.name)}\n` : '') +
    `🙋 ${escapeHtml(input.name)}, ${phone}\n` +
    (answersText ? `\n${answersText}\n` : '') +
    (input.comment ? `💬 ${escapeHtml(input.comment)}\n` : '') +
    `\n${statusLine}`;
  await Promise.all([...recipients].map((id) => notify(id, teamMsg)));

  if (tgUser) {
    const clientMsg =
      status === 'pending'
        ? `🕐 Заявку надіслано!\n\n<b>${escapeHtml(service.name)}</b>\n📅 ${when}\n📍 ${escapeHtml(business.name)}\n\nМи повідомимо, щойно її підтвердять.`
        : status === 'awaiting_payment'
          ? `💳 Час заброньовано. Залишилось внести передоплату <b>${prepay} грн</b>, щоб підтвердити запис.\n\n<b>${escapeHtml(service.name)}</b>\n📅 ${when}`
          : `✅ Ви записані!\n\n<b>${escapeHtml(service.name)}</b>\n📅 ${when}\n📍 ${escapeHtml(business.name)}${business.address ? ', ' + escapeHtml(business.address) : ''}\n\nНагадаємо напередодні.`;
    await notify(tgUser.id, clientMsg);
  }

  // Записались через сайт (не з Telegram) — даємо посилання, щоб прив'язати запис до Telegram і отримувати сповіщення
  const username = tgUser ? null : await getBotUsername().catch(() => null);
  const telegramLink = username ? `https://t.me/${username}?start=bk_${booking.id.replace(/-/g, '')}` : null;

  return c.json({ booking: { ...booking, telegramLink } }, 201);
});

api.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Внутрішня помилка сервера' }, 500);
});
