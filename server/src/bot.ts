import { Bot, InlineKeyboard } from 'grammy';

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
      await ctx.reply('Оберіть послугу та зручний час:', { reply_markup: openButton('📅 Записатися', `/b/${slug}`) });
      return;
    }
    await ctx.reply(
      'Вітаю! Це сервіс онлайн-запису для салонів, клінік і приватних майстрів.\n\n' +
        'Налаштуйте послуги й графік за 5 хвилин — і клієнти записуватимуться самі.',
      { reply_markup: openButton('🏢 Створити свій бізнес', '/setup') },
    );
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
    await bot.api.setWebhook(`${PUBLIC_URL}/tg/webhook`, { secret_token: webhookSecret, drop_pending_updates: false });
    console.log(`Бот: вебхук ${PUBLIC_URL}/tg/webhook`);
  } else {
    bot.start({ onStart: (me) => console.log(`Бот @${me.username} запущено (polling)`) });
  }
}
