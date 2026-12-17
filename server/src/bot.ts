import { Bot, InlineKeyboard } from 'grammy';
import { db } from './db.js';
import { todayIn, zonedToUtc, addDays } from './time.js';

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

function openButton(text: string, path: string) {
  const url = `${WEB_APP_URL}${path}`;
  return canUseWebApp ? new InlineKeyboard().webApp(text, url) : new InlineKeyboard().url(text, url);
}

/** Реєструє команди бота (без запуску) */
export function setupBot() {
  if (!bot) {
    console.warn('BOT_TOKEN не задано — бот вимкнений. Заповніть server/.env');
    return;
  }

  bot.command('start', async (ctx) => {
    const slug = ctx.match; // t.me/<bot>?start=<slug> — запис до конкретного бізнесу
    if (slug) {
      const { data: biz } = await db.from('businesses').select('name, address').eq('slug', slug).maybeSingle();
      const head = biz
        ? `Вітаємо! 👋 Це онлайн-запис до <b>${escapeHtml(biz.name)}</b>${biz.address ? `\n📍 ${escapeHtml(biz.address)}` : ''}\n\n`
        : '';
      await ctx.reply(`${head}Оберіть послугу та зручний час — це займе хвилину. Ми нагадаємо про візит напередодні.`, {
        parse_mode: 'HTML',
        reply_markup: openButton('📅 Записатися', `/b/${slug}`),
      });
      return;
    }
    const { count } = await db
      .from('staff')
      .select('id', { count: 'exact', head: true })
      .eq('tg_user_id', ctx.from!.id)
      .in('role', ['owner', 'admin']);
    if (count) {
      await ctx.reply('З поверненням! 👋\n\nКабінет бізнесу — кнопкою нижче, розклад на сьогодні — /today', {
        reply_markup: openButton('🏢 Мій бізнес', '/admin'),
      });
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
        // Кнопка меню біля поля вводу + список команд
        await bot.api
          .setChatMenuButton({ menu_button: { type: 'web_app', text: 'Мій бізнес', web_app: { url: `${PUBLIC_URL}/admin` } } })
          .catch((e) => console.warn('Menu button:', e.message));
        await bot.api
          .setMyCommands([
            { command: 'start', description: 'Головне меню' },
            { command: 'today', description: 'Записи на сьогодні' },
          ])
          .catch((e) => console.warn('Commands:', e.message));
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
