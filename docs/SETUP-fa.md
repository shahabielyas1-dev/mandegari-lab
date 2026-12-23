<div dir="rtl">

# راهنمای راه‌اندازی و انتشار

این برنامه از نیما مستقل است. برای کار واقعی به یک پروژهٔ Supabase و یک میزبان HTTPS برای فایل‌های رابط نیاز دارد. می‌توان از یک پروژهٔ Supabase موجود هم استفاده کرد، چون جدول‌ها پیشوند اختصاصی `mandegari_` دارند؛ پروژهٔ جدا، مدیریت و پشتیبان‌گیری را تمیزتر می‌کند.

## ۱. ساخت جدول‌ها

در Supabase وارد **SQL Editor** شوید و تمام محتوای فایل زیر را اجرا کنید:

```text
server/sql/schema.sql
```

## ۲. ساخت رازهای سرور

روی رایانه‌ای که Node.js دارد، در پوشهٔ پروژه اجرا کنید:

```bash
node scripts/make-secrets.mjs
node scripts/make-password-hash.mjs
```

خروجی هر دو دستور را فقط در **Supabase > Edge Functions > Secrets** وارد کنید. رمز خام و خروجی این دستورها را در GitHub یا چت نگذارید.

رازهای لازم:

```text
MANDEGARI_PASSWORD_HASH
MANDEGARI_TOKEN_SECRET
MANDEGARI_VAPID_PUBLIC_KEY
MANDEGARI_VAPID_PRIVATE_KEY
MANDEGARI_VAPID_SUBJECT
MANDEGARI_CRON_SECRET
MANDEGARI_ALLOWED_ORIGINS
```

- مقدار `MANDEGARI_VAPID_SUBJECT` باید شبیه `mailto:admin@example.com` باشد.
- مقدار `MANDEGARI_ALLOWED_ORIGINS` فقط مبدأ دقیق سایت برنامه است؛ برای GitHub Pages شبیه `https://USERNAME.github.io` و بدون مسیر مخزن.
- `SUPABASE_URL` و `SUPABASE_SERVICE_ROLE_KEY` در محیط Edge Function در دسترس‌اند و نباید در فایل‌های رابط قرار بگیرند.

## ۳. انتشار تابع سروری

با Supabase CLI وارد حساب شوید، پروژه را پیوند دهید و تابع را بدون بررسی JWT خود Supabase منتشر کنید؛ چون این برنامه توکن اختصاصی رمز مشترک را خودش بررسی می‌کند:

```bash
supabase functions deploy mandegari-api --no-verify-jwt
```

نام پوشه و تابع باید `mandegari-api` بماند، مگر اینکه مقدار `functionName` در `config.js` هم عوض شود.

## ۴. تنظیم رابط

در `config.js` فقط نشانی پروژه و کلید عمومی Supabase را بگذارید:

```js
window.MANDEGARI_CONFIG = {
  supabaseUrl: 'https://PROJECT_REF.supabase.co',
  supabaseAnonKey: 'کلید عمومی یا publishable پروژه',
  functionName: 'mandegari-api'
};
```

کلید `service_role`، رمز مشترک، هش رمز و کلید خصوصی اعلان هرگز در این فایل قرار نمی‌گیرند.

## ۵. زمان‌بند اعلان ساعت ۹

در Supabase از مسیر **Database > Extensions** افزونه‌های `pg_cron` و `pg_net` را فعال کنید. سپس مقدارهای جایگزین در فایل زیر را کامل و آن را در SQL Editor اجرا کنید:

```text
server/sql/cron.sql
```

زمان‌بند هر روز ساعت ۰۵:۳۰ UTC اجرا می‌شود که برابر ساعت ۰۹:۰۰ تهران است. فقط تست‌های انجام‌نشدهٔ همان روز اعلان می‌گیرند و برای هر دستگاه و هر تست، ارسال تکراری با جدول تحویل جلوگیری می‌شود.

## ۶. انتشار رابط

فایل‌های ریشهٔ پروژه را روی GitHub Pages یا میزبان ایستای HTTPS دیگری منتشر کنید. پس از انتشار:

1. با رمز مشترک وارد شوید.
2. یک محصول آزمایشی ثبت کنید و هر پنج سررسید را بررسی کنید.
3. هر پنج فرم را در پیش‌نمایش چاپ ببینید؛ کاغذ A4، جهت عمودی، مقیاس ۱۰۰٪ و حاشیهٔ مرورگر «هیچ‌کدام» باشد.
4. روی هر دستگاه دکمهٔ «فعال‌کردن اعلان‌ها» را بزنید و اجازهٔ اعلان مرورگر را بدهید.
5. محصول آزمایشی را حذف کنید.

## نکتهٔ اعلان

اعلان وب به اجازهٔ هر دستگاه و پشتیبانی مرورگر وابسته است. روی آیفون، برنامه باید به صفحهٔ اصلی اضافه و از همان‌جا باز شود تا اعلان وب فعال شود. اگر دستگاه خاموش یا بدون اینترنت باشد، تحویل اعلان به رفتار سرویس اعلان مرورگر وابسته است.

## تغییر رمز مشترک

با دستور ساخت هش، هش تازه بسازید و فقط مقدار `MANDEGARI_PASSWORD_HASH` را در Supabase عوض کنید. برای باطل‌کردن همهٔ نشست‌های قبلی، `MANDEGARI_TOKEN_SECRET` را هم با یک مقدار تصادفی تازه جایگزین کنید.

</div>
