-- برنامهٔ فرم‌های ماندگاری آزمایشگاه
-- این فایل را یک‌بار در SQL Editor پروژهٔ Supabase اجرا کنید.
-- هیچ سیاستی برای anon/authenticated ساخته نمی‌شود؛ دسترسی داده فقط از Edge Function با service_role است.

create extension if not exists pgcrypto;

create table if not exists public.mandegari_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  size text not null check (char_length(trim(size)) between 1 and 60),
  production_start_jalali text not null check (production_start_jalali ~ '^[0-9]{4}/[0-9]{2}/[0-9]{2}$'),
  production_end_jalali text not null check (production_end_jalali ~ '^[0-9]{4}/[0-9]{2}/[0-9]{2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mandegari_tests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.mandegari_products(id) on delete cascade,
  interval_key text not null check (interval_key in ('2w', '1m', '2m', '4m', '6m')),
  interval_label text not null,
  due_jalali text not null check (due_jalali ~ '^[0-9]{4}/[0-9]{2}/[0-9]{2}$'),
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  completed_at timestamptz,
  -- نتیجهٔ آزمون (هنگام «انجام شد» ثبت می‌شود؛ همه اختیاری و nullable)
  ph numeric(4,2) check (ph is null or (ph >= 0 and ph <= 14)),
  acidity numeric(6,3) check (acidity is null or (acidity >= 0 and acidity <= 5)),
  taste_ok boolean,
  texture_ok boolean,
  tester_name text check (tester_name is null or char_length(trim(tester_name)) between 1 and 80),
  notes text check (notes is null or char_length(notes) <= 500),
  -- زمان انتقال برگهٔ چاپ‌شده به بایگانی؛ ردیف حذف نمی‌شود
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, interval_key)
);

create index if not exists mandegari_tests_due_idx
  on public.mandegari_tests (due_date, status);
create index if not exists mandegari_tests_product_idx
  on public.mandegari_tests (product_id);

create table if not exists public.mandegari_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  user_agent text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mandegari_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.mandegari_push_subscriptions(id) on delete cascade,
  test_id uuid not null references public.mandegari_tests(id) on delete cascade,
  local_day date not null,
  sent_at timestamptz not null default now(),
  unique (subscription_id, test_id, local_day)
);

create table if not exists public.mandegari_login_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  succeeded boolean not null default false,
  attempted_at timestamptz not null default now()
);
create index if not exists mandegari_login_attempts_idx
  on public.mandegari_login_attempts (ip_hash, attempted_at desc);

create table if not exists public.mandegari_settings (
  key text primary key,
  value text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mandegari_products enable row level security;
alter table public.mandegari_tests enable row level security;
alter table public.mandegari_push_subscriptions enable row level security;
alter table public.mandegari_push_deliveries enable row level security;
alter table public.mandegari_login_attempts enable row level security;
alter table public.mandegari_settings enable row level security;

revoke all on table public.mandegari_products from anon, authenticated;
revoke all on table public.mandegari_tests from anon, authenticated;
revoke all on table public.mandegari_push_subscriptions from anon, authenticated;
revoke all on table public.mandegari_push_deliveries from anon, authenticated;
revoke all on table public.mandegari_login_attempts from anon, authenticated;
revoke all on table public.mandegari_settings from anon, authenticated;

-- ستون‌های نتیجه و بایگانی برای پایگاه‌های موجود (idempotent)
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
