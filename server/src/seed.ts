// Створює демо-бізнеси для перевірки: npm run seed -- <ваш_telegram_id>
// Лише один бізнес (інші не чіпаються): npm run seed -- --only=demo-hair [<telegram_id>]
// Telegram ID можна дізнатися командою /myid у боті. Без ID сповіщення не надходитимуть.
import 'dotenv/config';
import { db } from './db.js';
import { NICHES } from './templates.js';

const args = process.argv.slice(2);
const idArg = args.find((a) => /^\d+$/.test(a));
const ownerTgId = idArg ? Number(idArg) : null;
const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length);

// Пн–Пт 09:00–18:00 з обідньою перервою, Сб 10:00–15:00
const HOURS = [
  ...[1, 2, 3, 4, 5].flatMap((weekday) => [
    { weekday, start_time: '09:00', end_time: '13:00' },
    { weekday, start_time: '14:00', end_time: '18:00' },
  ]),
  { weekday: 6, start_time: '10:00', end_time: '15:00' },
];

async function createBusiness(slug: string, name: string, nicheKey: string, staffNames: string[], extra: Record<string, unknown> = {}) {
  if (only && only !== slug) return;
  const niche = NICHES.find((n) => n.key === nicheKey)!;
  await db.from('businesses').delete().eq('slug', slug); // перезапуск сіду

  const { data: biz, error } = await db
    .from('businesses')
    .insert({ slug, name, niche: niche.key, booking_mode: niche.booking_mode, ...extra })
    .select('id')
    .single();
  if (error) throw error;

  const { data: services, error: sErr } = await db
    .from('services')
    // При масовій вставці відсутні ключі стають NULL (а не DEFAULT), тож задаємо всі поля явно
    .insert(
      niche.services.map((s, i) => ({
        business_id: biz.id,
        position: i,
        name: s.name,
        description: s.description ?? null,
        duration_min: s.duration_min,
        buffer_min: s.buffer_min ?? 0,
        price: s.price,
        prepay_mode: s.prepay_mode ?? 'none',
        prepay_value: s.prepay_value ?? 0,
        prepay_new_only: s.prepay_new_only ?? false,
        booking_mode: s.booking_mode ?? null,
      })),
    )
    .select('id');
  if (sErr) throw sErr;

  const { data: staff, error: stErr } = await db
    .from('staff')
    .insert(
      staffNames.map((n, i) => ({
        business_id: biz.id,
        name: n,
        title: niche.staffTitle,
        role: i === 0 ? 'owner' : 'specialist',
        tg_user_id: i === 0 ? ownerTgId : null,
      })),
    )
    .select('id');
  if (stErr) throw stErr;

  const r1 = await db.from('working_hours').insert(staff.flatMap((st) => HOURS.map((h) => ({ ...h, staff_id: st.id }))));
  const r2 = await db.from('staff_services').insert(staff.flatMap((st) => services.map((s) => ({ staff_id: st.id, service_id: s.id }))));
  const r3 = niche.formFields.length
    ? await db.from('form_fields').insert(niche.formFields.map((f, i) => ({ label: f.label, kind: f.kind, required: f.required ?? false, business_id: biz.id, position: i })))
    : { error: null };
  for (const r of [r1, r2, r3]) if (r.error) throw r.error;

  console.log(`✓ ${name} → /b/${slug}`);
}

await createBusiness('demo-dental', 'Стоматологія «Посмішка»', 'dental', ['Олена Коваль', 'Андрій Мельник'], {
  address: 'вул. Хрещатик, 1, Київ',
});
await createBusiness('demo-nails', 'Nail Studio Марини', 'nails', ['Марина']);
await createBusiness('demo-hair', 'Перукарня «Локон»', 'hair', ['Ірина', 'Оксана'], {
  address: 'вул. Сагайдачного, 12, Київ',
  description: 'Стрижки, укладки та фарбування. Працюємо з усіма типами волосся.',
});
if (!ownerTgId) console.log('\n⚠ Telegram ID не передано — сповіщення про записи не надходитимуть.');
