-- Права доступу для серверного ключа (service_role).
-- Нові проєкти Supabase не видають їх автоматично для таблиць, створених через SQL.
-- Публічні ролі (anon, authenticated) доступу не отримують: усе йде через наш сервер.

grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines  in schema public to service_role;

alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines  to service_role;
