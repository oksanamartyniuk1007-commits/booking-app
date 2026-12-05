import { InlineKeyboard, type Bot } from 'grammy';
import { db } from './db.js';
import { notify, escapeHtml, PUBLIC_URL } from './bot.js';
import { formatUk } from './time.js';

const HOUR = 3600_000;

const BOOKING_DETAILS = `
  id, starts_at, created_at, status, prepay_amount, payment_status, staff_id,
  service:services(name, refund_hours),
  business:businesses(id, name, address, timezone, slug),
  staff:staff(name),
  client:clients!inner(tg_user_id, name, phone)
`;

interface BookingRow {
  id: string;
  starts_at: string;
  created_at: string;
  status: string;
  prepay_amount: number;
  payment_status: string;
  staff_id: string;
  service: { name: string; refund_hours: number };
  business: { id: string; name: string; address: string | null; timezone: string; slug: string };
  staff: { name: string } | null;
  client: { tg_user_id: number | null; name: string; phone: string | null };
}

function details(b: BookingRow) {
  return (
    `<b>${escapeHtml(b.service.name)}</b>\n` +
    `📅 ${formatUk(b.starts_at, b.business.timezone)}\n` +
    `📍 ${escapeHtml(b.business.name)}${b.business.address ? ', ' + escapeHtml(b.business.address) : ''}` +
    (b.staff ? `\n👤 ${escapeHtml(b.staff.name)}` : '')
  );
}

// ---------- Розсилка нагадувань (викликається кожні 5 хв з /cron/tick) ----------

type Kind = '24h' | '2h';

async function sendReminders(kind: Kind): Promise<number> {
  const now = Date.now();
  const column = kind === '24h' ? 'reminded_24h_at' : 'reminded_2h_at';
  // вікно: запис почнеться протягом 24 год (але не раніше ніж за 2 год) / протягом 2 год
  const from = kind === '24h' ? now + 2 * HOUR : now;
  const to = kind === '24h' ? now + 24 * HOUR : now + 2 * HOUR;
  // якщо клієнт записався незадовго до візиту — це нагадування не потрібне
  const minLead = kind === '24h' ? 23 * HOUR : 3 * HOUR;

  const { data, error } = await db
    .from('bookings')
    .select(BOOKING_DETAILS)
    .eq('status', 'confirmed')
    .is(column, null)
    .gt('starts_at', new Date(from).toISOString())
    .lte('starts_at', new Date(to).toISOString())
    .limit(200);
  if (error) throw error;

  let sent = 0;
  for (const b of data as unknown as BookingRow[]) {
    // «Захоплюємо» запис атомарно, щоб паралельні запуски не надіслали нагадування двічі
    const { data: claimed } = await db
      .from('bookings')
      .update({ [column]: new Date().toISOString() })
      .eq('id', b.id)
      .is(column, null)
      .select('id');
    if (!claimed?.length) continue;

    const lead = Date.parse(b.starts_at) - Date.parse(b.created_at);
    if (lead < minLead || !b.client.tg_user_id) continue;

    if (kind === '24h') {
      const kb = new InlineKeyboard()
        .text('✅ Підтверджую', `bk:ok:${b.id}`)
        .row()
        .text('🔁 Перенести', `bk:move:${b.id}`)
        .text('❌ Скасувати', `bk:cancel:${b.id}`);
      await notify(b.client.tg_user_id, `⏰ <b>Нагадування про запис</b>\n\n${details(b)}\n\nПідтвердіть, будь ласка, що прийдете 🙏`, kb);
    } else {
      const kb = new InlineKeyboard().text('✅ Буду', `bk:ok:${b.id}`).text('❌ Не зможу', `bk:cancel:${b.id}`);
      await notify(b.client.tg_user_id, `⏰ <b>Через 2 години чекаємо на вас!</b>\n\n${details(b)}`, kb);
    }
    sent++;
  }
  return sent;
}

export async function tick() {
  const [r24, r2] = await Promise.all([sendReminders('24h'), sendReminders('2h')]);
  return { reminders24h: r24, reminders2h: r2 };
}

// ---------- Кнопки під нагадуваннями ----------

async function loadForClient(bookingId: string, tgUserId: number): Promise<BookingRow | null> {
  const { data } = await db.from('bookings').select(BOOKING_DETAILS).eq('id', bookingId).maybeSingle();
  const b = data as unknown as BookingRow | null;
  return b && Number(b.client.tg_user_id) === tgUserId ? b : null; // кнопку може натиснути лише сам клієнт
}

async function notifyTeam(b: BookingRow, text: string) {
  const { data: team } = await db
    .from('staff')
    .select('id, tg_user_id, role')
    .eq('business_id', b.business.id)
    .not('tg_user_id', 'is', null);
  const ids = new Set((team ?? []).filter((s) => s.id === b.staff_id || s.role !== 'specialist').map((s) => s.tg_user_id));
  await Promise.all([...ids].map((id) => notify(id, text)));
}

function clientLine(b: BookingRow) {
  return `🙋 ${escapeHtml(b.client.name)}${b.client.phone ? ', ' + b.client.phone : ''}`;
}

export function registerBookingActions(bot: Bot) {
  bot.callbackQuery(/^bk:(ok|move|cancel|cancel!|move!):([0-9a-f-]{36})$/, async (ctx) => {
    const [, action, id] = ctx.match;
    const b = await loadForClient(id, ctx.from.id);
    if (!b) return ctx.answerCallbackQuery({ text: 'Запис не знайдено' });

    if (b.status === 'cancelled') {
      await ctx.answerCallbackQuery({ text: 'Цей запис уже скасовано' });
      return ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {});
    }
    if (Date.parse(b.starts_at) < Date.now()) {
      return ctx.answerCallbackQuery({ text: 'Час візиту вже минув' });
    }

    // ✅ Підтвердження
    if (action === 'ok') {
      await db.from('bookings').update({ client_confirmed_at: new Date().toISOString() }).eq('id', id);
      await ctx.editMessageText(`✅ <b>Дякуємо, чекаємо на вас!</b>\n\n${details(b)}`, { parse_mode: 'HTML' });
      await ctx.answerCallbackQuery({ text: 'Підтверджено' });
      await notifyTeam(b, `✅ <b>Клієнт підтвердив візит</b>\n\n${details(b)}\n${clientLine(b)}`);
      return;
    }

    // Перший натиск «Скасувати/Перенести» — перепитуємо, щоб не скасувати випадково
    if (action === 'cancel' || action === 'move') {
      const hoursLeft = (Date.parse(b.starts_at) - Date.now()) / HOUR;
      const prepayWarning =
        b.payment_status === 'paid' && Number(b.prepay_amount) > 0 && hoursLeft < b.service.refund_hours
          ? `\n\n⚠️ До візиту менше ${b.service.refund_hours} год — передоплата ${Number(b.prepay_amount)} грн не повертається.`
          : '';
      const question = action === 'move' ? 'Перенести запис? Поточний час звільниться, і ви зможете обрати новий.' : 'Точно скасувати запис?';
      const kb = new InlineKeyboard()
        .text(action === 'move' ? '🔁 Так, перенести' : '❌ Так, скасувати', `bk:${action}!:${id}`)
        .row()
        .text('← Ні, залишити', `bk:ok:${id}`);
      await ctx.editMessageText(`${question}\n\n${details(b)}${prepayWarning}`, { parse_mode: 'HTML', reply_markup: kb });
      return ctx.answerCallbackQuery();
    }

    // Підтверджене скасування / перенесення
    const { data: updated } = await db
      .from('bookings')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), cancelled_by: 'client' })
      .eq('id', id)
      .neq('status', 'cancelled')
      .select('id');
    if (!updated?.length) return ctx.answerCallbackQuery({ text: 'Цей запис уже скасовано' });

    const moving = action === 'move!';
    const bookUrl = `${PUBLIC_URL}/b/${b.business.slug}`;
    const kb = PUBLIC_URL.startsWith('https://')
      ? new InlineKeyboard().webApp('📅 Обрати новий час', bookUrl)
      : new InlineKeyboard().url('📅 Обрати новий час', bookUrl);
    await ctx.editMessageText(
      moving ? `🔁 Попередній запис скасовано. Оберіть новий зручний час:` : `❌ Запис скасовано.\n\n${details(b)}\n\nБудемо раді бачити вас іншим разом!`,
      { parse_mode: 'HTML', reply_markup: kb },
    );
    await ctx.answerCallbackQuery({ text: moving ? 'Оберіть новий час' : 'Скасовано' });
    await notifyTeam(
      b,
      `❌ <b>Клієнт ${moving ? 'переносить' : 'скасував'} запис</b> — час звільнився\n\n${details(b)}\n${clientLine(b)}`,
    );
  });
}
