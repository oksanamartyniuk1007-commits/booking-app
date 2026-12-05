# Як відновити роботу над проєктом

Сервіс **не залежить** від акаунта Claude: усе працює на особистих акаунтах власниці.

| Що | Де | Як зайти |
|---|---|---|
| Код, план (`PLAN.md`) | GitHub: `oksanamartyniuk1007-commits/booking-app` | особистий GitHub |
| Сервер (сайт + бот + API) | Render, сервіс `vikontse` → https://vikontse.onrender.com | render.com → вхід через GitHub |
| База даних, логотипи | Supabase | supabase.com |
| Telegram-бот @vikontse_booking_bot | @BotFather | ваш Telegram |

Render автоматично оновлює сервер після кожного `git push` у гілку `main`.

---

## 1. Секрети (зберегти ЗАРАЗ)

Файл `server/.env` **не потрапляє на GitHub** (так і має бути). Збережіть його вміст
у менеджер паролів (Bitwarden, 1Password, Google Password Manager) або в нотатку з паролем.

Якщо файл загубився — значення можна взяти знову:
- `BOT_TOKEN` — @BotFather → `/mybots` → бот → **API Token**
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — Supabase → Project Settings → API Keys (secret key)
- Ці ж значення лежать у Render → сервіс `vikontse` → **Environment**

## 2. Продовжити розробку з Claude на новому акаунті

1. Оформіть особисту підписку Claude (Pro або Max) на claude.ai.
2. Встановіть (якщо комп'ютер новий):
   - Node.js 22+ — https://nodejs.org
   - Git — https://git-scm.com
   - Claude Code: `npm install -g @anthropic-ai/claude-code`
3. Завантажте код:
   ```
   git clone https://github.com/oksanamartyniuk1007-commits/booking-app.git
   cd booking-app
   ```
4. Створіть `server/.env` за зразком `server/.env.example` (див. розділ 1).
5. Встановіть залежності: `npm ci --prefix server` і `npm ci --prefix web`
6. Запустіть `claude`, увійдіть в особистий акаунт і напишіть:
   > Прочитай PLAN.md і RECOVERY.md і продовжуй з розділу «Статус».

## 3. Локальна розробка — ВАЖЛИВО

`npm run dev` у папці `server` запускає бота в режимі polling і **відключає бота на Render**.
Для локальних експериментів створіть окремого тестового бота в @BotFather (`/newbot`)
і вкажіть його токен у `server/.env`. Робочий токен залишається лише в Render.

Якщо робочий бот перестав відповідати — відкрийте Render → **Manual Deploy → Deploy latest commit**:
при запуску сервер знову підключить бота.

## 4. База даних

Міграції лежать у `supabase/migrations/` і вже виконані (0001–0004).
Нова міграція = новий файл `0005_....sql` → вставити в Supabase → SQL Editor → Run.

Нагадування запускає Supabase (pg_cron) кожні 5 хв, звертаючись до `/cron/tick`.
Перевірити: `select status, start_time from cron.job_run_details order by start_time desc limit 5;`

## 5. Якщо змінилась адреса сервера (напр. новий сервіс на Render)

Оновіть адресу в розкладі нагадувань (Supabase → SQL Editor):
```sql
select cron.unschedule('vikontse-tick');
select cron.schedule('vikontse-tick', '*/5 * * * *',
  $$ select net.http_get('https://НОВА-АДРЕСА/cron/tick', timeout_milliseconds := 60000) $$);
```

## 6. Безпека

Токен бота один раз потрапив у переписку з Claude на робочому акаунті. Рекомендовано замінити:
1. @BotFather → `/revoke` → оберіть бота → отримаєте новий токен
2. Render → `vikontse` → Environment → `BOT_TOKEN` = новий токен → Save (сервер перезапуститься сам)
3. Оновіть `BOT_TOKEN` у локальному `server/.env` і в менеджері паролів
