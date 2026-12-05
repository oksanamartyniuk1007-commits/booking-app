-- Нагадування: підтвердження/скасування клієнтом + розклад запуску кожні 5 хвилин

alter table bookings add column if not exists client_confirmed_at timestamptz;
alter table bookings add column if not exists cancelled_at        timestamptz;
alter table bookings add column if not exists cancelled_by        text check (cancelled_by in ('client', 'business'));

-- Індекси для швидкого пошуку записів, яким час надсилати нагадування
create index if not exists bookings_remind_24h on bookings (starts_at) where status = 'confirmed' and reminded_24h_at is null;
create index if not exists bookings_remind_2h  on bookings (starts_at) where status = 'confirmed' and reminded_2h_at  is null;

-- Планувальник: кожні 5 хвилин викликаємо сервер (нагадування + сервер не «засинає» на Render)
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('vikontse-tick') where exists (select 1 from cron.job where jobname = 'vikontse-tick');
select cron.schedule(
  'vikontse-tick',
  '*/5 * * * *',
  $$ select net.http_get('https://vikontse.onrender.com/cron/tick', timeout_milliseconds := 60000) $$
);
