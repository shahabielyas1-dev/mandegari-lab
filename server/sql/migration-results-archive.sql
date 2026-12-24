-- ماندگاری: نتیجهٔ آزمون و بایگانی برگه‌ها (۲۴ دسامبر ۲۰۲۶)
-- این فایل را یک‌بار در SQL Editor پروژهٔ Supabase (mandegari-lab) اجرا کنید.
-- idempotent است؛ اجرای دوباره‌اش بی‌ضرر است و داده‌ای حذف نمی‌شود.
-- completed_at موجود همان زمان انجام تست است و ستون تازه‌ای برای آن ساخته نمی‌شود.

alter table public.mandegari_tests
  add column if not exists ph numeric(4,2)
    check (ph is null or (ph >= 0 and ph <= 14)),
  add column if not exists acidity numeric(6,3)
    check (acidity is null or (acidity >= 0 and acidity <= 5)),
  add column if not exists taste_ok boolean,
  add column if not exists texture_ok boolean,
  add column if not exists tester_name text
    check (tester_name is null or char_length(trim(tester_name)) between 1 and 80),
  add column if not exists notes text
    check (notes is null or char_length(notes) <= 500),
  add column if not exists archived_at timestamptz;

create index if not exists mandegari_tests_archived_idx
  on public.mandegari_tests (interval_key, archived_at);
