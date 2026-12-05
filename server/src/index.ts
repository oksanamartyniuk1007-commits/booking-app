import 'dotenv/config';
import { Bot, InlineKeyboard } from 'grammy';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';

const { BOT_TOKEN, WEB_APP_URL = 'http://localhost:5173', PORT = '3000' } = process.env;

// ---------- HTTP API (для Mini App і веб-версії) ----------
const app = new Hono();
app.get('/health', (c) => c.json({ ok: true }));
serve({ fetch: app.fetch, port: Number(PORT) });
console.log(`API: http://localhost:${PORT}`);

// ---------- Telegram-бот ----------
if (!BOT_TOKEN) {
  console.warn('BOT_TOKEN не задано — бот не запущено. Заповніть server/.env');
} else {
  const bot = new Bot(BOT_TOKEN);

  bot.command('start', async (ctx) => {
    const slug = ctx.match; // t.me/<bot>?start=<slug> — запис до конкретного бізнесу
    if (slug) {
      const kb = new InlineKeyboard().webApp('📅 Записатися', `${WEB_APP_URL}/b/${slug}`);
      await ctx.reply('Оберіть послугу та зручний час:', { reply_markup: kb });
      return;
    }
    const kb = new InlineKeyboard().webApp('🏢 Створити свій бізнес', `${WEB_APP_URL}/setup`);
    await ctx.reply(
      'Вітаю! Це сервіс онлайн-запису для салонів, клінік і приватних майстрів.\n\n' +
        'Налаштуйте послуги й графік за 5 хвилин — і клієнти записуватимуться самі.',
      { reply_markup: kb },
    );
  });

  bot.catch((err) => console.error('Bot error:', err));
  bot.start();
  console.log('Бот запущено');
}
