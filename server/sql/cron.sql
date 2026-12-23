-- زمان‌بند مستقل اعلان ساعت ۹ صبح تهران.
-- پیش‌نیاز: در Supabase از مسیر Database > Extensions افزونه‌های pg_cron و pg_net فعال شوند.
-- مقدارهای داخل <> را جایگزین کنید. رمز زمان‌بند را در Vault نگه دارید و در مخزن عمومی نگذارید.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- اگر قبلاً ساخته شده، نسخهٔ قبلی حذف می‌شود تا دوباره‌سازی امن باشد.
select cron.unschedule(jobid)
from cron.job
where jobname = 'mandegari-due-notification-09-tehran';

-- ساعت ۰۵:۳۰ UTC برابر ساعت ۰۹:۰۰ تهران است.
select cron.schedule(
  'mandegari-due-notification-09-tehran',
  '30 5 * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/mandegari-api',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', '<SUPABASE_ANON_OR_PUBLISHABLE_KEY>',
      'x-cron-secret', '<MANDEGARI_CRON_SECRET>'
    ),
    body := '{"action":"sendDue"}'::jsonb
  );
  $$
);
