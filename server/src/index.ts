import 'dotenv/config'; // має бути першим імпортом
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { webhookCallback } from 'grammy';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { api } from './api.js';
import { bot, PUBLIC_URL, setupBot, startBot } from './bot.js';

const PORT = Number(process.env.PORT ?? 3000);
const WEBHOOK_SECRET = process.env.TG_WEBHOOK_SECRET;

setupBot();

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
  api.get('*', (c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'Не знайдено' }, 404) : c.html(indexHtml)));
  console.log(`Веб-частина: ${webDist}`);
}

serve({ fetch: api.fetch, port: PORT });
console.log(`Сервер: http://localhost:${PORT}`);

startBot(WEBHOOK_SECRET).catch((e) => console.error('Не вдалося запустити бота:', e));
