-- Логотип бізнесу (показується на сторінці запису і в кабінеті)
alter table businesses add column if not exists logo_url text;
