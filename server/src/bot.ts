import { Bot, InlineKeyboard } from 'grammy';
import { db } from './db.js';
import { todayIn, zonedToUtc, addDays, formatUk } from './time.js';

const { BOT_TOKEN } = process.env;
// На Render адреса сервісу приходить у RENDER_EXTERNAL_URL автоматично
export const PUBLIC_URL = process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? '';
const WEB_APP_URL = process.env.WEB_APP_URL ?? (PUBLIC_URL || 'http://localhost:5173');

export const bot = BOT_TOKEN ? new Bot(BOT_TOKEN) : null;

/** Надіслати повідомлення, не падаючи, якщо користувач не запускав бота або заблокував його */
export async function notify(tgUserId: number | string | null | undefined, text: string, kb?: InlineKeyboard) {
  if (!bot || !tgUserId) return;
  try {
    await bot.api.sendMessage(Number(tgUserId), text, { parse_mode: 'HTML', reply_markup: kb });
  } catch (e) {
    console.warn(`Не вдалося надіслати повідомлення ${tgUserId}:`, (e as Error).message);
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Web App-кнопки в Telegram працюють лише з https-адресами
const canUseWebApp = WEB_APP_URL.startsWith('https://');

export function openButton(text: string, path: string) {
  const url = `${WEB_APP_URL}${path}`;
  return canUseWebApp ? new InlineKeyboard().webApp(text, url) : new InlineKeyboard().url(text, url);
}

// ---------- Кнопка меню: окремо для власників і для клієнтів ----------
// За замовчуванням (для всіх) — звичайне меню команд. «Мій бізнес» бачать лише власники/адміни,
// клієнт бачить «Записатися» до того бізнесу, за посиланням якого прийшов.

const OWNER_COMMANDS = [
  { command: 'start', description: 'Головне меню' },
  { command: 'today', description: 'Записи на сьогодні' },
];

export async function setOwnerMenu(chatId: number) {
  if (!bot || !canUseWebApp) return;
  await bot.api
    .setChatMenuButton({ chat_id: chatId, menu_button: { type: 'web_app', text: 'Мій бізнес', web_app: { url: `${WEB_APP_URL}/admin` } } })
    .catch((e) => console.warn('Owner menu:', e.message));
  await bot.api.setMyCommands(OWNER_COMMANDS, { scope: { type: 'chat', chat_id: chatId } }).catch(() => {});
}

async function setClientMenu(chatId: number, slug: string) {
  if (!bot || !canUseWebApp) return;
  await bot.api
    .setChatMenuButton({ chat_id: chatId, menu_button: { type: 'web_app', text: 'Записатися', web_app: { url: `${WEB_APP_URL}/b/${slug}` } } })
    .catch((e) => console.warn('Client menu:', e.message));
}

async function isOwner(tgId: number) {
  const { count } = await db.from('staff').select('id', { count: 'exact', head: true }).eq('tg_user_id', tgId).in('role', ['owner', 'admin']);
  return !!count;
}

/**
 * Клієнт записався через сайт і натиснув «Отримувати сповіщення в Telegram» (t.me/<bot>?start=bk_<id>).
 * Прив'язуємо клієнта до його Telegram, щоб приходили підтвердження, нагадування і скасування.
 */
async function linkBooking(tgId: number, hex: string, reply: (text: string) => Promise<unknown>) {
  if (!/^[0-9a-f]{32}$/.test(hex)) return reply('Посилання недійсне.');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const { data } = await db
    .from('bookings')
    .select('id, status, starts_at, business_id, client:clients(id, tg_user_id), service:services(name), business:businesses(name, slug, address, timezone)')
    .eq('id', id)
    .maybeSingle();
  const b = data as unknown as {
    id: string;
    status: string;
    starts_at: string;
    business_id: string;
    client: { id: string; tg_user_id: number | null } | null;
    service: { name: string } | null;
    business: { name: string; slug: string; address: string | null; timezone: string } | null;
  } | null;
  if (!b?.client || !b.business) return reply('Запис не знайдено.');
  // Запис уже прив'язаний до іншого акаунта — нічого не показуємо
  if (b.client.tg_user_id && Number(b.client.tg_user_id) !== tgId) return reply('Цей запис уже прив\'язаний до іншого акаунта Telegram.');

  if (!b.client.tg_user_id) {
    const upd = await db.from('clients').update({ tg_user_id: tgId }).eq('id', b.client.id);
    if (upd.error) {
      // У цьому бізнесі вже є картка клієнта з цим Telegram — переносимо запис на неї
      const { data: existing } = await db.from('clients').select('id').eq('business_id', b.business_id).eq('tg_user_id', tgId).maybeSingle();
      if (!existing) return reply('Не вдалося підключити сповіщення. Спробуйте пізніше.');
      await db.from('bookings').update({ client_id: existing.id }).eq('id', b.id);
    }
  }

  const when = formatUk(b.starts_at, b.business.timezone);
  const head =
    b.status === 'pending' ? '🕐 Заявку отримано — повідомимо, щойно її підтвердять.' :
    b.status === 'cancelled' ? '❌ Цей запис скасовано.' :
    b.status === 'awaiting_payment' ? '💳 Час заброньовано, очікуємо передоплату.' :
    '✅ Ви записані!';
  await reply(
    `${head}\n\n<b>${escapeHtml(b.service?.name ?? '')}</b>\n📅 ${when}\n📍 ${escapeHtml(b.business.name)}` +
      `${b.business.address ? ', ' + escapeHtml(b.business.address) : ''}\n\nСповіщення про цей запис тепер приходитимуть сюди.`,
  );
  if (!(await isOwner(tgId))) await setClientMenu(tgId, b.business.slug);
}

/** Реєструє команди бота (без запуску) */
export function setupBot() {
  if (!bot) {
    console.warn('BOT_TOKEN не задано — бот вимкнений. Заповніть server/.env');
    return;
  }

  bot.command('start', async (ctx) => {
    const slug = ctx.match; // t.me/<bot>?start=<slug> — запис до конкретного бізнесу
    if (slug.startsWith('bk_')) {
      await linkBooking(ctx.from!.id, slug.slice(3), (text) => ctx.reply(text, { parse_mode: 'HTML' }));
      return;
    }
    if (slug) {
      const { data: biz } = await db.from('businesses').select('name, address').eq('slug', slug).maybeSingle();
      const head = biz
        ? `Вітаємо! 👋 Це онлайн-запис до <b>${escapeHtml(biz.name)}</b>${biz.address ? `\n📍 ${escapeHtml(biz.address)}` : ''}\n\n`
        : '';
      await ctx.reply(`${head}Оберіть послугу та зручний час — це займе хвилину. Ми нагадаємо про візит напередодні.`, {
        parse_mode: 'HTML',
        reply_markup: openButton('📅 Записатися', `/b/${slug}`),
      });
      if (biz && !(await isOwner(ctx.from!.id))) await setClientMenu(ctx.from!.id, slug);
      return;
    }
    if (await isOwner(ctx.from!.id)) {
      await setOwnerMenu(ctx.from!.id);
      await ctx.reply('З поверненням! 👋\n\nКабінет бізнесу — кнопкою нижче, розклад на сьогодні — /today', {
        reply_markup: openButton('🏢 Мій бізнес', '/admin'),
      });
      return;
    }
    // Клієнт без посилання: показуємо салони, де він уже записувався
    const { data: visits } = await db.from('clients').select('business:businesses(name, slug)').eq('tg_user_id', ctx.from!.id);
    const mine = ((visits ?? []) as unknown as { business: { name: string; slug: string } | null }[])
      .map((v) => v.business)
      .filter((b): b is { name: string; slug: string } => !!b);
    if (mine.length) {
      const kb = new InlineKeyboard();
      for (const b of mine.slice(0, 10)) {
        const url = `${WEB_APP_URL}/b/${b.slug}`;
        (canUseWebApp ? kb.webApp(`📅 ${b.name}`, url) : kb.url(`📅 ${b.name}`, url)).row();
      }
      await ctx.reply('Вітаю! 👋 Куди записуємось?', { reply_markup: kb });
      return;
    }
    await ctx.reply(
      'Вітаю! Це сервіс онлайн-запису для салонів, клінік і приватних майстрів.\n\n' +
        'Налаштуйте послуги й графік за 5 хвилин — і клієнти записуватимуться самі, а бот нагадуватиме їм про візит.',
      { reply_markup: openButton('🏢 Створити свій бізнес', '/setup') },
    );
  });

  // Розклад на сьогодні для власника / адміністратора / спеціаліста
  bot.command('today', async (ctx) => {
    const { data: roles } = await db
      .from('staff')
      .select('id, role, business:businesses(id, name, timezone)')
      .eq('tg_user_id', ctx.from!.id);
    if (!roles?.length) return ctx.reply('Ви ще не підключені до жодного бізнесу. Створіть свій: /start');

    const parts: string[] = [];
    for (const r of roles as unknown as { id: string; role: string; business: { id: string; name: string; timezone: string } }[]) {
      const tz = r.business.timezone;
      const day = todayIn(tz);
      let q = db
        .from('bookings')
        .select('starts_at, status, service:services(name), staff:staff(name), client:clients(name, phone)')
        .eq('business_id', r.business.id)
        .in('status', ['pending', 'confirmed'])
        .gte('starts_at', zonedToUtc(day, '00:00', tz).toISOString())
        .lt('starts_at', zonedToUtc(addDays(day, 1), '00:00', tz).toISOString())
        .order('starts_at');
      if (r.role === 'specialist') q = q.eq('staff_id', r.id);
      const { data } = await q;
      const rows = (data ?? []) as unknown as {
        starts_at: string;
        status: string;
        service: { name: string };
        staff: { name: string };
        client: { name: string; phone: string | null };
      }[];
      const time = (iso: string) => new Intl.DateTimeFormat('uk-UA', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
      parts.push(
        `<b>${escapeHtml(r.business.name)}</b> — ${rows.length ? `${rows.length} запис(ів)` : 'записів немає'}\n` +
          rows
            .map(
              (b) =>
                `${time(b.starts_at)} ${b.status === 'pending' ? '🕐' : '✅'} ${escapeHtml(b.service.name)} — ${escapeHtml(b.client.name)}` +
                `${b.client.phone ? ' ' + b.client.phone : ''}${r.role !== 'specialist' ? ` (${escapeHtml(b.staff.name)})` : ''}`,
            )
            .join('\n'),
      );
    }
    await ctx.reply(`📅 <b>Сьогодні</b>\n\n${parts.join('\n\n')}`, { parse_mode: 'HTML' });
  });

  // Допоміжна команда: дізнатися свій Telegram ID (для прив'язки спеціаліста)
  bot.command('myid', (ctx) => ctx.reply(`Ваш Telegram ID: <code>${ctx.from?.id}</code>`, { parse_mode: 'HTML' }));

  bot.catch((err) => console.error('Bot error:', err));
}

/**
 * Локально — long polling. На сервері (є PUBLIC_URL) — вебхук: Telegram сам будить сервіс.
 * УВАГА: polling видаляє вебхук. Не запускайте локально того ж бота, що працює на сервері —
 * для розробки створіть окремого тестового бота в @BotFather.
 */
export async function startBot(webhookSecret: string | undefined) {
  if (!bot) return;
  if (PUBLIC_URL) {
    const url = `${PUBLIC_URL}/tg/webhook`;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        await bot.api.setWebhook(url, { secret_token: webhookSecret, drop_pending_updates: false });
        console.log(`Бот: вебхук встановлено ${url}`);
        // Для всіх — звичайне меню (без кабінету); власникам — персональна кнопка «Мій бізнес»
        await bot.api.setChatMenuButton({ menu_button: { type: 'commands' } }).catch((e) => console.warn('Menu button:', e.message));
        await bot.api.setMyCommands([{ command: 'start', description: 'Записатися' }]).catch((e) => console.warn('Commands:', e.message));
        const { data: owners } = await db.from('staff').select('tg_user_id').in('role', ['owner', 'admin']).not('tg_user_id', 'is', null);
        for (const id of new Set((owners ?? []).map((o) => Number(o.tg_user_id)))) await setOwnerMenu(id);
        return;
      } catch (e) {
        console.error(`Бот: не вдалося встановити вебхук (спроба ${attempt}/5):`, (e as Error).message);
        await new Promise((r) => setTimeout(r, attempt * 5000));
      }
    }
  } else {
    bot.start({ onStart: (me) => console.log(`Бот @${me.username} запущено (polling)`) });
  }
}
