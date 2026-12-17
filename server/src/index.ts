import 'dotenv/config'; // має бути першим імпортом
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { webhookCallback } from 'grammy';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { api } from './api.js';
import { registerBookingActions, tick } from './reminders.js';
import { bot, PUBLIC_URL, setupBot, startBot } from './bot.js';
import { registerPlatformCommands } from './platform.js';

const PORT = Number(process.env.PORT ?? 3000);
// Telegram дозволяє в секреті лише A-Z a-z 0-9 _ -, а згенерований Render-ом може містити + / =.
// Тому використовуємо sha256-хеш (hex) від заданого значення.
const WEBHOOK_SECRET = process.env.TG_WEBHOOK_SECRET
  ? createHash('sha256').update(process.env.TG_WEBHOOK_SECRET).digest('hex')
  : undefined;

setupBot();
if (bot) {
  registerBookingActions(bot);
  registerPlatformCommands(bot); // /stats для власниці сервісу
}

// ---------- Планувальник: Supabase pg_cron викликає кожні 5 хв ----------
// Безпечно викликати будь-коли: надсилає лише ті нагадування, яким настав час, і лише один раз.
let tickRunning = false;
api.get('/cron/tick', async (c) => {
  if (tickRunning) return c.json({ skipped: 'already running' });
  tickRunning = true;
  try {
    return c.json(await tick());
  } finally {
    tickRunning = false;
  }
});

// ---------- Вебхук Telegram (лише на сервері; локально — polling) ----------
if (bot && PUBLIC_URL) {
  api.post('/tg/webhook', webhookCallback(bot, 'hono', { secretToken: WEBHOOK_SECRET }));
}

// ---------- Веб-частина (зібраний React) ----------
// server/src або server/dist → ../../web/dist
const webDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(webDist)) {
  const root = path.relative(process.cwd(), webDist) || '.';
  const indexHtml = readFileSync(path.join(webDist, 'index.html'), 'utf8');
  api.use('/assets/*', serveStatic({ root }));
  api.use('/favicon.svg', serveStatic({ root }));
  // Усі інші сторінки (/b/<slug>, /setup ...) — це React-застосунок
  // index.html не кешуємо (Telegram інакше показує стару версію); файли в /assets мають хеш у назві
  api.get('*', (c) =>
    c.req.path.startsWith('/api/')
      ? c.json({ error: 'Не знайдено' }, 404)
      : c.html(indexHtml, 200, { 'Cache-Control': 'no-cache, no-store, must-revalidate' }),
  );
  console.log(`Веб-частина: ${webDist}`);
}

serve({ fetch: api.fetch, port: PORT });
console.log(`Сервер: http://localhost:${PORT}`);

startBot(WEBHOOK_SECRET).catch((e) => console.error('Не вдалося запустити бота:', e));
