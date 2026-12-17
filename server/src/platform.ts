// Інструменти для власниці сервісу «Віконце»: статистика використання і сповіщення про нові реєстрації.
// Доступ — лише для Telegram ID зі змінної PLATFORM_ADMIN_IDS (через кому), напр. PLATFORM_ADMIN_IDS=123456789
import type { Bot } from 'grammy';
import { db } from './db.js';
import { notify, escapeHtml } from './bot.js';
import { NICHES } from './templates.js';

const ADMIN_IDS = new Set(
  (process.env.PLATFORM_ADMIN_IDS ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter(Boolean),
);

const DAY = 24 * 3600 * 1000;

/** Повідомлення власниці сервісу (не падає, якщо ID не задано) */
export async function notifyPlatformAdmins(text: string) {
  await Promise.all([...ADMIN_IDS].map((id) => notify(id, text)));
}

/** Сповіщення про нову реєстрацію бізнесу */
export async function announceNewBusiness(b: { name: string; slug: string; niche: string; ownerName: string; services: number; username?: string }) {
  await notifyPlatformAdmins(
    `🆕 <b>Новий бізнес зареєстровано</b>\n\n` +
      `<b>${escapeHtml(b.name)}</b> (${escapeHtml(b.niche)})\n` +
      `👤 ${escapeHtml(b.ownerName)}${b.username ? ` · @${escapeHtml(b.username)}` : ''}\n` +
      `💅 Послуг: ${b.services}\n` +
      `🔗 /b/${escapeHtml(b.slug)}\n\nУсього — /stats`,
  );
}

function dateUk(iso: string) {
  return new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit' }).format(new Date(iso));
}

export async function buildStats(): Promise<string> {
  const since30 = new Date(Date.now() - 30 * DAY).toISOString();
  const since7 = Date.now() - 7 * DAY;

  const [bizRes, bkRes] = await Promise.all([
    db.from('businesses').select('id, name, niche, slug, created_at').order('created_at', { ascending: false }),
    db.from('bookings').select('business_id, created_at').gte('created_at', since30),
  ]);
  if (bizRes.error) throw bizRes.error;
  if (bkRes.error) throw bkRes.error;
  const businesses = bizRes.data ?? [];
  const bookings = bkRes.data ?? [];

  const per = new Map<string, { d7: number; d30: number; last: string | null }>();
  for (const b of businesses) per.set(b.id, { d7: 0, d30: 0, last: null });
  for (const bk of bookings) {
    const p = per.get(bk.business_id);
    if (!p) continue;
    p.d30++;
    if (Date.parse(bk.created_at) >= since7) p.d7++;
    if (!p.last || bk.created_at > p.last) p.last = bk.created_at;
  }

  const total7 = [...per.values()].reduce((s, p) => s + p.d7, 0);
  const total30 = bookings.length;
  const new7 = businesses.filter((b) => Date.parse(b.created_at) >= since7).length;
  const active7 = [...per.values()].filter((p) => p.d7 > 0).length;

  const rows = [...businesses]
    .sort((a, b) => per.get(b.id)!.d7 - per.get(a.id)!.d7 || per.get(b.id)!.d30 - per.get(a.id)!.d30)
    .map((b) => {
      const p = per.get(b.id)!;
      const icon = p.d7 > 0 ? '🟢' : p.d30 > 0 ? '🟡' : '⚪';
      const last = p.last ? `останній ${dateUk(p.last)}` : 'записів немає';
      const niche = NICHES.find((n) => n.key === b.niche)?.label ?? b.niche;
      return `${icon} <b>${escapeHtml(b.name)}</b> — 7 дн: ${p.d7} · 30 дн: ${p.d30} · ${last}\n      створено ${dateUk(b.created_at)}, ${escapeHtml(niche)}`;
    });

  let text =
    `📊 <b>Статистика «Віконце»</b>\n\n` +
    `Бізнесів: <b>${businesses.length}</b> (нових за 7 днів: ${new7})\n` +
    `Активних за 7 днів: <b>${active7}</b>\n` +
    `Записів: 7 днів — <b>${total7}</b>, 30 днів — <b>${total30}</b>\n\n` +
    `🟢 є записи за тиждень · 🟡 лише за місяць · ⚪ немає записів\n\n`;
  for (const r of rows) {
    if (text.length + r.length > 3900) {
      text += `…і ще ${rows.length - rows.indexOf(r)}`;
      break;
    }
    text += r + '\n';
  }
  return text;
}

export function registerPlatformCommands(bot: Bot) {
  bot.command('stats', async (ctx) => {
    const id = ctx.from?.id;
    if (!id || !ADMIN_IDS.has(id)) {
      // Іншим користувачам команда не відповідає нічого особливого
      return ctx.reply('Команда недоступна.');
    }
    await ctx.reply(await buildStats(), { parse_mode: 'HTML' });
  });
}
