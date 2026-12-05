-- Booking App: початкова схема
-- Запуск: Supabase Dashboard → SQL Editor → вставити й виконати

create extension if not exists btree_gist;

-- ---------- Довідники ----------
create type booking_mode   as enum ('instant', 'request');
create type prepay_mode    as enum ('none', 'fixed', 'percent', 'full');
create type booking_status as enum ('pending', 'awaiting_payment', 'confirmed', 'cancelled', 'completed', 'no_show');
create type payment_status as enum ('not_required', 'pending', 'paid', 'refunded', 'failed');
create type staff_role     as enum ('owner', 'admin', 'specialist');

-- ---------- Бізнес ----------
create table businesses (
  id              uuid primary key default gen_random_uuid(),
  slug            text unique not null check (slug ~ '^[a-z0-9-]{3,40}$'),
  name            text not null,
  niche           text not null default 'other',          -- dental | nails | brows | barber | massage | tutor | other
  description     text,
  address         text,
  phone           text,
  timezone        text not null default 'Europe/Kyiv',
  booking_mode    booking_mode not null default 'instant',
  slot_step_min   int  not null default 15 check (slot_step_min in (5, 10, 15, 20, 30, 60)),
  min_notice_min  int  not null default 60,                 -- мінімум часу до запису
  max_days_ahead  int  not null default 60,
  mono_token      text,                                     -- токен monobank acquiring (null = оплата недоступна)
  trial_until     timestamptz not null default now() + interval '30 days',
  created_at      timestamptz not null default now()
);

-- Додаткові поля анкети клієнта (напр. «Скарги», «Перший візит?»)
create table form_fields (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  label        text not null,
  kind         text not null default 'text' check (kind in ('text', 'textarea', 'checkbox')),
  required     boolean not null default false,
  position     int not null default 0
);

-- ---------- Спеціалісти ----------
create table staff (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  name         text not null,
  title        text,                                        -- «Лікар-терапевт», «Топ-майстер»
  photo_url    text,
  tg_user_id   bigint,                                      -- для сповіщень і доступу
  role         staff_role not null default 'specialist',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);
create index on staff (tg_user_id);

-- Графік роботи: день тижня (1 = пн ... 7 = нд), інтервали (можна кілька на день — перерва)
create table working_hours (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references staff(id) on delete cascade,
  weekday    smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time   time not null check (end_time > start_time)
);

-- Вихідні, відпустки, лікарняні
create table time_off (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references staff(id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null check (ends_at > starts_at),
  reason     text
);

-- ---------- Послуги ----------
create table services (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references businesses(id) on delete cascade,
  name              text not null,
  description       text,
  duration_min      int not null check (duration_min > 0),
  buffer_min        int not null default 0 check (buffer_min >= 0),   -- прибирання/стерилізація після
  price             numeric(10,2),                                    -- null = «ціна після консультації»
  prepay_mode       prepay_mode not null default 'none',
  prepay_value      numeric(10,2) not null default 0,                 -- сума (fixed) або % (percent)
  prepay_new_only   boolean not null default false,                   -- лише для нових клієнтів
  refund_hours      int not null default 24,                          -- скасування пізніше — без повернення
  booking_mode      booking_mode,                                     -- null = як у бізнесу
  is_active         boolean not null default true,
  position          int not null default 0,
  check (prepay_mode <> 'percent' or prepay_value between 1 and 100)
);

create table staff_services (
  staff_id   uuid not null references staff(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  primary key (staff_id, service_id)
);

-- ---------- Клієнти ----------
create table clients (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  tg_user_id   bigint,
  name         text not null,
  phone        text,
  notes        text,
  created_at   timestamptz not null default now(),
  unique (business_id, tg_user_id),
  unique (business_id, phone)
);

-- ---------- Записи ----------
create table bookings (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references businesses(id) on delete cascade,
  staff_id         uuid not null references staff(id),
  service_id       uuid not null references services(id),
  client_id        uuid not null references clients(id),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null check (ends_at > starts_at),  -- включно з буфером
  status           booking_status not null default 'pending',
  price            numeric(10,2),
  prepay_amount    numeric(10,2) not null default 0,
  payment_status   payment_status not null default 'not_required',
  answers          jsonb not null default '{}',                       -- відповіді на form_fields
  client_comment   text,
  reminded_24h_at  timestamptz,
  reminded_2h_at   timestamptz,
  created_at       timestamptz not null default now(),

  -- Захист від подвійного запису на один і той самий час до одного спеціаліста
  constraint no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status in ('pending', 'awaiting_payment', 'confirmed'))
);
create index on bookings (business_id, starts_at);
create index on bookings (status, starts_at);

-- ---------- Оплати ----------
create table payments (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references bookings(id) on delete cascade,
  provider     text not null default 'monobank',
  invoice_id   text unique,
  amount       numeric(10,2) not null,
  status       payment_status not null default 'pending',
  raw          jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Безпека: увесь доступ іде через бекенд (service_role key), тож вмикаємо RLS без публічних політик
alter table businesses     enable row level security;
alter table form_fields    enable row level security;
alter table staff          enable row level security;
alter table working_hours  enable row level security;
alter table time_off       enable row level security;
alter table services       enable row level security;
alter table staff_services enable row level security;
alter table clients        enable row level security;
alter table bookings       enable row level security;
alter table payments       enable row level security;
