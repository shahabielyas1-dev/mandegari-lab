// برنامهٔ فرم‌های ماندگاری — API مستقل روی Supabase Edge Functions
// Secrets لازم در Supabase:
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// MANDEGARI_PASSWORD_HASH, MANDEGARI_TOKEN_SECRET
// MANDEGARI_ALLOWED_ORIGINS (جدا با ویرگول)
// MANDEGARI_VAPID_PUBLIC_KEY, MANDEGARI_VAPID_PRIVATE_KEY, MANDEGARI_VAPID_SUBJECT
// MANDEGARI_CRON_SECRET, MANDEGARI_SETUP_TOKEN (فقط برای تعیین اولیهٔ رمز)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const INTERVALS = [
  { key: '2w', label: 'دو هفته', days: 14, months: 0 },
  { key: '1m', label: 'یک ماه', days: 0, months: 1 },
  { key: '2m', label: 'دو ماه', days: 0, months: 2 },
  { key: '4m', label: 'چهار ماه', days: 0, months: 4 },
  { key: '6m', label: 'شش ماه', days: 0, months: 6 }
];

function env(name: string) { return Deno.env.get(name) || ''; }
function allowedOrigin(req: Request) {
  const origin = req.headers.get('origin') || '';
  const allowed = env('MANDEGARI_ALLOWED_ORIGINS').split(',').map(x => x.trim()).filter(Boolean);
  return allowed.includes(origin) ? origin : '';
}
function corsHeaders(req: Request) {
  const origin = allowedOrigin(req);
  return {
    ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, apikey, x-mandegari-token, x-cron-secret',
    'access-control-max-age': '86400'
  };
}
function json(req: Request, status: number, value: unknown) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders(req), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}
function fail(req: Request, status: number, message: string) {
  return json(req, status, { message });
}
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function base64UrlToBytes(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), ch => ch.charCodeAt(0));
}
async function hmac(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))));
}
async function makeToken() {
  const secret = env('MANDEGARI_TOKEN_SECRET');
  if (secret.length < 32) throw new Error('TOKEN_SECRET_NOT_CONFIGURED');
  const payload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
    scope: 'mandegari-lab',
    exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60
  })));
  return `${payload}.${await hmac(secret, payload)}`;
}
async function verifyToken(token: string) {
  const [payload, signature] = String(token || '').split('.');
  const secret = env('MANDEGARI_TOKEN_SECRET');
  if (!payload || !signature || secret.length < 32) return false;
  if (!safeEqual(signature, await hmac(secret, payload))) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
    return data.scope === 'mandegari-lab' && Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
async function storedPasswordHash(admin: any) {
  const fromEnv = env('MANDEGARI_PASSWORD_HASH');
  if (fromEnv) return fromEnv;
  const { data, error } = await admin.from('mandegari_settings')
    .select('value').eq('key', 'password_hash').maybeSingle();
  if (error) throw error;
  return data?.value || '';
}
async function hashPassword(password: string) {
  const iterations = 210000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256
  );
  return `pbkdf2$${iterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(new Uint8Array(bits))}`;
}
async function verifyPassword(password: string, encoded: string) {
  const parts = encoded.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000) return false;
  const salt = base64UrlToBytes(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256
  );
  return safeEqual(bytesToBase64Url(new Uint8Array(bits)), expected);
}
async function ipHash(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || req.headers.get('cf-connecting-ip') || 'unknown';
  return hmac(env('MANDEGARI_TOKEN_SECRET') || 'mandegari', ip);
}

// محاسبهٔ جلالی سمت سرور؛ سررسید از ورودی کاربر پذیرفته نمی‌شود.
function div(a: number, b: number) { return Math.trunc(a / b); }
function mod(a: number, b: number) { return a - div(a, b) * b; }
function jalCal(jy: number) {
  const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  const gy = jy + 621;
  let leapJ = -14, jp = breaks[0], jump = 0;
  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i]; jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4); jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ++;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}
function g2d(gy: number, gm: number, gd: number) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
    + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
}
function d2g(jdn: number) {
  let j = 4 * jdn + 139361631;
  j += div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}
function j2d(jy: number, jm: number, jd: number) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}
function d2j(jdn: number) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  let k = jdn - g2d(gy, 3, r.march);
  if (k >= 0) {
    if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy--; k += 179;
    if (r.leap === 1) k++;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}
type JDate = { jy: number; jm: number; jd: number };
function monthLength(jy: number, jm: number) {
  return jm <= 6 ? 31 : jm <= 11 ? 30 : jalCal(jy).leap === 0 ? 30 : 29;
}
function parseJalali(value: unknown): JDate | null {
  const m = String(value || '').match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
  if (!m) return null;
  const date = { jy: Number(m[1]), jm: Number(m[2]), jd: Number(m[3]) };
  return date.jy >= 1300 && date.jy <= 1500 && date.jm >= 1 && date.jm <= 12
    && date.jd >= 1 && date.jd <= monthLength(date.jy, date.jm) ? date : null;
}
function formatJalali(date: JDate) {
  return `${date.jy}/${String(date.jm).padStart(2, '0')}/${String(date.jd).padStart(2, '0')}`;
}
function gregorianIso(date: JDate) {
  const g = d2g(j2d(date.jy, date.jm, date.jd));
  return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
}
function addDays(date: JDate, days: number) { return d2j(j2d(date.jy, date.jm, date.jd) + days); }
function addMonths(date: JDate, months: number) {
  const total = date.jy * 12 + date.jm - 1 + months;
  const jy = Math.floor(total / 12), jm = total % 12 + 1;
  return { jy, jm, jd: Math.min(date.jd, monthLength(jy, jm)) };
}
function dueRows(productId: string, end: JDate) {
  return INTERVALS.map(interval => {
    const due = interval.days ? addDays(end, interval.days) : addMonths(end, interval.months);
    return {
      product_id: productId,
      interval_key: interval.key,
      interval_label: interval.label,
      due_jalali: formatJalali(due),
      due_date: gregorianIso(due),
      updated_at: new Date().toISOString()
    };
  });
}
function tehranToday() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function adminClient() {
  const url = env('SUPABASE_URL'), role = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !role) throw new Error('SUPABASE_NOT_CONFIGURED');
  return createClient(url, role, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function listProducts(admin: any) {
  const { data: products, error } = await admin
    .from('mandegari_products').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  const { data: tests, error: testsError } = await admin
    .from('mandegari_tests').select('*').order('due_date', { ascending: true });
  if (testsError) throw testsError;
  return (products || []).map((product: any) => ({
    ...product,
    tests: (tests || []).filter((test: any) => test.product_id === product.id)
      .sort((a: any, b: any) => INTERVALS.findIndex(i => i.key === a.interval_key)
        - INTERVALS.findIndex(i => i.key === b.interval_key))
  }));
}

async function sendDue(req: Request, admin: any) {
  const cronSecret = env('MANDEGARI_CRON_SECRET');
  if (cronSecret.length < 32 || !safeEqual(req.headers.get('x-cron-secret') || '', cronSecret)) {
    return fail(req, 401, 'دسترسی زمان‌بند معتبر نیست.');
  }
  const vapidPublic = env('MANDEGARI_VAPID_PUBLIC_KEY');
  const vapidPrivate = env('MANDEGARI_VAPID_PRIVATE_KEY');
  const subject = env('MANDEGARI_VAPID_SUBJECT');
  if (!vapidPublic || !vapidPrivate || !/^mailto:[^@\s]+@[^@\s]+$/.test(subject)) {
    return fail(req, 503, 'تنظیمات اعلان روی سرور کامل نیست.');
  }
  webpush.setVapidDetails(subject, vapidPublic, vapidPrivate);
  const today = tehranToday();
  const { data: tests, error } = await admin
    .from('mandegari_tests')
    .select('id, interval_label, due_jalali, product:mandegari_products(name, size)')
    .eq('due_date', today).eq('status', 'pending');
  if (error) throw error;
  if (!tests?.length) return json(req, 200, { ok: true, due: 0, sent: 0 });
  const { data: subscriptions, error: subError } = await admin
    .from('mandegari_push_subscriptions').select('*').eq('enabled', true);
  if (subError) throw subError;

  let sent = 0, skipped = 0, expired = 0, errors = 0;
  for (const sub of subscriptions || []) {
    const claims: string[] = [];
    const claimedTests: any[] = [];
    for (const test of tests) {
      const { data: claim, error: claimError } = await admin
        .from('mandegari_push_deliveries')
        .insert({ subscription_id: sub.id, test_id: test.id, local_day: today })
        .select('id').single();
      if (!claimError && claim) { claims.push(claim.id); claimedTests.push(test); }
      else if (claimError?.code === '23505') skipped++;
      else errors++;
    }
    if (!claimedTests.length) continue;
    const lines = claimedTests.slice(0, 3).map((test: any) =>
      `${test.product?.name || 'محصول'} ${test.product?.size || ''} — تست ${test.interval_label}`);
    if (claimedTests.length > 3) lines.push(`و ${claimedTests.length - 3} تست دیگر`);
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
        JSON.stringify({
          title: 'فرم‌های ماندگاری | سررسید تست امروز',
          body: `امروز باید تست این محصول گرفته شود: ${lines.join('؛ ')}`,
          tag: `mandegari-${today}`
        }),
        { TTL: 12 * 60 * 60, urgency: 'high' }
      );
      sent++;
    } catch (error: any) {
      await admin.from('mandegari_push_deliveries').delete().in('id', claims);
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await admin.from('mandegari_push_subscriptions').delete().eq('id', sub.id);
        expired++;
      } else errors++;
    }
  }
  return json(req, 200, { ok: true, due: tests.length, sent, skipped, expired, errors });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return fail(req, 405, 'روش درخواست معتبر نیست.');
  let body: any;
  try { body = await req.json(); }
  catch { return fail(req, 400, 'درخواست خوانا نیست.'); }
  const action = String(body.action || '');
  if (action !== 'sendDue' && !allowedOrigin(req)) return fail(req, 403, 'مبدأ برنامه مجاز نیست.');

  try {
    const admin = adminClient();

    if (action === 'sendDue') return await sendDue(req, admin);

    if (action === 'setupPassword') {
      const setupToken = env('MANDEGARI_SETUP_TOKEN');
      if (setupToken.length < 32 || !safeEqual(String(body.setupToken || ''), setupToken)) {
        return fail(req, 403, 'لینک تعیین رمز معتبر نیست.');
      }
      if (typeof body.password !== 'string' || body.password.length < 4 || body.password.length > 256) {
        return fail(req, 400, 'رمز مشترک باید دست‌کم چهار نویسه باشد.');
      }
      if (await storedPasswordHash(admin)) return fail(req, 409, 'رمز مشترک قبلاً تعیین شده است.');
      const { error } = await admin.from('mandegari_settings').insert({
        key: 'password_hash', value: await hashPassword(body.password)
      });
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    if (action === 'login') {
      const hash = await ipHash(req);
      const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const { count } = await admin.from('mandegari_login_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('ip_hash', hash).eq('succeeded', false).gte('attempted_at', since);
      if ((count || 0) >= 10) return fail(req, 429, 'تلاش ناموفق زیاد بوده است؛ پانزده دقیقه بعد دوباره تلاش کنید.');
      const ok = typeof body.password === 'string' && body.password.length <= 256
        && await verifyPassword(body.password, await storedPasswordHash(admin));
      await admin.from('mandegari_login_attempts').insert({ ip_hash: hash, succeeded: ok });
      if (!ok) return fail(req, 401, 'رمز مشترک آزمایشگاه درست نیست.');
      return json(req, 200, { token: await makeToken() });
    }

    if (!await verifyToken(req.headers.get('x-mandegari-token') || '')) {
      return fail(req, 401, 'نشست شما تمام شده است؛ دوباره وارد شوید.');
    }

    if (action === 'list') return json(req, 200, { products: await listProducts(admin) });

    if (action === 'saveProduct') {
      const input = body.product || {};
      const name = String(input.name || '').trim();
      const size = String(input.size || '').trim();
      const start = parseJalali(input.production_start_jalali);
      const end = parseJalali(input.production_end_jalali);
      if (!name || name.length > 120 || !['200', '1000'].includes(size) || !start || !end) {
        return fail(req, 400, 'نام محصول، سایز یا تاریخ‌های تولید معتبر نیست.');
      }
      if (j2d(start.jy, start.jm, start.jd) > j2d(end.jy, end.jm, end.jd)) {
        return fail(req, 400, 'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.');
      }
      const values = {
        name, size,
        production_start_jalali: formatJalali(start),
        production_end_jalali: formatJalali(end),
        updated_at: new Date().toISOString()
      };
      let product: any;
      if (input.id) {
        const { data, error } = await admin.from('mandegari_products')
          .update(values).eq('id', input.id).select('*').single();
        if (error) throw error;
        product = data;
      } else {
        const { data, error } = await admin.from('mandegari_products')
          .insert(values).select('*').single();
        if (error) throw error;
        product = data;
      }
      const { error: testsError } = await admin.from('mandegari_tests')
        .upsert(dueRows(product.id, end), { onConflict: 'product_id,interval_key' });
      if (testsError) throw testsError;
      const products = await listProducts(admin);
      return json(req, 200, { product: products.find((p: any) => p.id === product.id) });
    }

    if (action === 'deleteProduct') {
      const { error } = await admin.from('mandegari_products').delete().eq('id', body.id);
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    if (action === 'setTestStatus') {
      if (!['pending', 'done'].includes(body.status)) return fail(req, 400, 'وضعیت تست معتبر نیست.');
      /* Result fields are optional so the previous app version (which
         sends only testId/status) keeps working against this server.
         Un-doing (pending) clears completed_at and archived_at but
         KEEPS the recorded results, so re-doing pre-fills the dialog
         instead of losing the measurements. */
      const values: Record<string, unknown> = {
        status: body.status,
        completed_at: body.status === 'done' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString()
      };
      if (body.status === 'pending') values.archived_at = null;
      if (body.status === 'done' && body.result && typeof body.result === 'object') {
        const result = body.result;
        const numberInRange = (value: unknown, min: number, max: number) =>
          value === null || value === undefined || value === ''
            ? null
            : (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
              ? value : undefined);
        const ph = numberInRange(result.ph, 0, 14);
        if (ph === undefined) return fail(req, 400, 'مقدار pH باید عددی بین ۰ تا ۱۴ باشد.');
        const acidity = numberInRange(result.acidity, 0, 5);
        if (acidity === undefined) return fail(req, 400, 'مقدار اسیدیته باید عددی بین ۰ تا ۵ باشد.');
        const testerName = String(result.tester_name || '').trim();
        if (!testerName || testerName.length > 80) {
          return fail(req, 400, 'نام آزمونگر را وارد کنید (حداکثر ۸۰ نویسه).');
        }
        const notes = String(result.notes || '').trim();
        if (notes.length > 500) return fail(req, 400, 'توضیحات حداکثر ۵۰۰ نویسه باشد.');
        values.ph = ph;
        values.acidity = acidity;
        values.taste_ok = result.taste_ok === true;
        values.texture_ok = result.texture_ok === true;
        values.tester_name = testerName;
        values.notes = notes || null;
      }
      const { error } = await admin.from('mandegari_tests').update(values).eq('id', body.testId);
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    if (action === 'archiveTests') {
      /* Move a printed sheet to the archive: only done, not-yet-archived
         tests are marked, all with the same archived_at so the app can
         group them back into one sheet for reprinting. Nothing is
         deleted; archived rows stay in list responses. */
      const ids = Array.isArray(body.testIds) ? body.testIds : [];
      if (!ids.length || ids.length > 500
        || ids.some((id: unknown) => typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id))) {
        return fail(req, 400, 'فهرست تست‌های بایگانی معتبر نیست.');
      }
      const { data, error } = await admin.from('mandegari_tests')
        .update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .in('id', ids).eq('status', 'done').is('archived_at', null)
        .select('id');
      if (error) throw error;
      return json(req, 200, { ok: true, archived: (data || []).length });
    }

    if (action === 'pushPublicKey') {
      return json(req, 200, { publicKey: env('MANDEGARI_VAPID_PUBLIC_KEY') });
    }

    if (action === 'pushSubscribe') {
      const sub = body.subscription || {};
      const endpoint = String(sub.endpoint || '');
      const p256dh = String(sub.keys?.p256dh || '');
      const auth = String(sub.keys?.auth || '');
      let endpointUrl: URL;
      try { endpointUrl = new URL(endpoint); } catch { return fail(req, 400, 'اشتراک اعلان معتبر نیست.'); }
      if (endpointUrl.protocol !== 'https:' || !p256dh || !auth) {
        return fail(req, 400, 'اشتراک اعلان معتبر نیست.');
      }
      const { error } = await admin.from('mandegari_push_subscriptions').upsert({
        endpoint, p256dh, auth_key: auth,
        user_agent: String(req.headers.get('user-agent') || '').slice(0, 300),
        enabled: true, updated_at: new Date().toISOString()
      }, { onConflict: 'endpoint' });
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    if (action === 'pushUnsubscribe') {
      const { error } = await admin.from('mandegari_push_subscriptions')
        .delete().eq('endpoint', String(body.endpoint || ''));
      if (error) throw error;
      return json(req, 200, { ok: true });
    }

    return fail(req, 400, 'کار درخواستی شناخته نشد.');
  } catch (error) {
    console.error('mandegari-api error', error);
    return fail(req, 500, 'خطای داخلی سرور رخ داد. تنظیمات پایگاه داده و تابع را بررسی کنید.');
  }
});
