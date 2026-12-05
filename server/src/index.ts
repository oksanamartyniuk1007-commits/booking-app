import 'dotenv/config'; // має бути першим імпортом
import { serve } from '@hono/node-server';
import { api } from './api.js';
import { setupBot } from './bot.js';

const PORT = Number(process.env.PORT ?? 3000);

serve({ fetch: api.fetch, port: PORT });
console.log(`API: http://localhost:${PORT}`);

setupBot();
