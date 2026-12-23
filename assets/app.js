(function () {
  'use strict';
  const J = window.MandegariJalali;
  const P = window.MandegariPrint;
  const config = window.MANDEGARI_CONFIG || {};
  const demo = new URLSearchParams(location.search).get('demo') === '1';
  const configured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
  const $ = id => document.getElementById(id);
  const faNumber = value => Number(value).toLocaleString('fa-IR');
  let products = [];
  let token = sessionStorage.getItem('mandegari-token') || '';

  if (demo) $('demoBanner').hidden = false;
  if (!demo && !configured) {
    $('setupHint').hidden = false;
    $('setupHint').textContent = 'برنامه هنوز به پایگاه دادهٔ ابری وصل نشده است. ابتدا راهنمای راه‌اندازی در پوشهٔ docs اجرا شود.';
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 4200);
  }
  function setBusy(button, busy, text) {
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = text || 'در حال انجام…';
      button.disabled = true;
    } else {
      button.textContent = button.dataset.originalText || button.textContent;
      button.disabled = false;
    }
  }
  function demoData() {
    try { return JSON.parse(localStorage.getItem('mandegari-demo-products') || '[]'); }
    catch { return []; }
  }
  function saveDemoData() {
    localStorage.setItem('mandegari-demo-products', JSON.stringify(products));
  }
  function makeTests(end) {
    return J.dueDates(end).map(test => ({
      ...test,
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      status: 'pending',
      completed_at: null
    }));
  }
  async function api(action, payload = {}) {
    if (demo) return demoApi(action, payload);
    if (!configured) throw new Error('اتصال ابری برنامه تنظیم نشده است.');
    const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/functions/v1/${config.functionName || 'mandegari-api'}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: config.supabaseAnonKey,
        ...(token ? { 'x-mandegari-token': token } : {})
      },
      body: JSON.stringify({ action, ...payload })
    });
    let data = {};
    try { data = await response.json(); } catch { /* پاسخ نامعتبر پایین مدیریت می‌شود */ }
    if (!response.ok) {
      if (response.status === 401 && action !== 'login') logout(false);
      throw new Error(data.message || 'ارتباط با سرور انجام نشد. دوباره تلاش کنید.');
    }
    return data;
  }
  async function demoApi(action, payload) {
    if (action === 'login') {
      if (payload.password !== '1234') throw new Error('در حالت نمایشی رمز ورود ۱۲۳۴ است.');
      return { token: 'demo' };
    }
    if (action === 'list') return { products: demoData() };
    if (action === 'saveProduct') {
      const end = J.parse(payload.product.production_end_jalali);
      const existing = products.find(p => p.id === payload.product.id);
      const product = {
        ...existing,
        ...payload.product,
        id: payload.product.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
        tests: makeTests(end).map(test => {
          const old = existing?.tests?.find(t => t.interval_key === test.interval_key);
          return old ? { ...test, id: old.id, status: old.status, completed_at: old.completed_at } : test;
        })
      };
      products = existing
        ? products.map(p => p.id === product.id ? product : p)
        : [product, ...products];
      saveDemoData();
      return { product };
    }
    if (action === 'deleteProduct') {
      products = products.filter(p => p.id !== payload.id);
      saveDemoData();
      return { ok: true };
    }
    if (action === 'setTestStatus') {
      products = products.map(product => ({
        ...product,
        tests: product.tests.map(test => test.id === payload.testId
          ? { ...test, status: payload.status, completed_at: payload.status === 'done' ? new Date().toISOString() : null }
          : test)
      }));
      saveDemoData();
      return { ok: true };
    }
    if (action === 'pushPublicKey') return { publicKey: '' };
    throw new Error('این کار در حالت نمایشی پشتیبانی نمی‌شود.');
  }

  function testState(test) {
    if (test.status === 'done') return 'done';
    const today = J.format(J.todayTehran());
    if (test.due_jalali === today) return 'today';
    return J.compare(J.parse(test.due_jalali), J.todayTehran()) < 0 ? 'overdue' : 'upcoming';
  }
  function allTests() {
    return products.flatMap(product => (product.tests || []).map(test => ({ product, test, state: testState(test) })));
  }
  function renderStats() {
    const tests = allTests();
    const count = state => tests.filter(item => item.state === state).length;
    $('statToday').textContent = faNumber(count('today'));
    $('statOverdue').textContent = faNumber(count('overdue'));
    $('statUpcoming').textContent = faNumber(count('upcoming'));
    $('todayTitle').textContent = `سررسیدهای ${J.format(J.todayTehran())}`;
    const today = tests.filter(item => item.state === 'today');
    $('todaySummary').textContent = today.length
      ? `امروز ${faNumber(today.length)} تست ماندگاری سررسید شده است.`
      : 'امروز تست ماندگاری سررسیدشده‌ای وجود ندارد.';
  }
  function productMatches(product) {
    const query = $('searchInput').value.trim().toLocaleLowerCase('fa');
    const filter = $('statusFilter').value;
    const textMatches = !query || `${product.name} ${product.size}`.toLocaleLowerCase('fa').includes(query);
    const statusMatches = filter === 'all' || (product.tests || []).some(test => testState(test) === filter);
    return textMatches && statusMatches;
  }
  function renderProducts() {
    renderStats();
    const visible = products.filter(productMatches);
    $('emptyState').hidden = visible.length > 0;
    $('productList').innerHTML = visible.map(product => `
      <article class="product">
        <div class="product-head">
          <div>
            <div class="product-title">${P.escapeHtml(product.name)} <span class="muted">| ${P.escapeHtml(product.size)}</span></div>
            <div class="product-meta">بازهٔ تولید: ${P.escapeHtml(P.productionRange(product))}</div>
          </div>
          <div class="product-actions">
            <button class="small-button" data-action="edit" data-id="${P.escapeHtml(product.id)}">ویرایش</button>
            <button class="small-button danger" data-action="delete" data-id="${P.escapeHtml(product.id)}">حذف</button>
          </div>
        </div>
        <div class="tests">
          ${(product.tests || []).map(test => {
            const state = testState(test);
            const stateText = { today: 'امروز', overdue: 'گذشته', upcoming: 'پیش‌رو', done: 'انجام‌شده' }[state];
            return `<div class="test ${state}">
              <strong>${P.escapeHtml(test.interval_label)} · ${stateText}</strong>
              <span>${P.escapeHtml(test.due_jalali)}</span>
              <button class="small-button" data-action="toggle-test" data-id="${P.escapeHtml(test.id)}" data-status="${test.status === 'done' ? 'pending' : 'done'}">
                ${test.status === 'done' ? 'برگرداندن به انجام‌نشده' : 'ثبت انجام تست'}
              </button>
            </div>`;
          }).join('')}
        </div>
      </article>`).join('');
  }
  async function loadProducts() {
    const data = await api('list');
    products = Array.isArray(data.products) ? data.products : [];
    renderProducts();
  }
  function showApp() {
    $('loginView').hidden = true;
    $('appView').hidden = false;
  }
  function logout(showMessage = true) {
    token = '';
    sessionStorage.removeItem('mandegari-token');
    $('appView').hidden = true;
    $('loginView').hidden = false;
    if (showMessage) toast('از برنامه خارج شدید.');
  }
  function updatePreview() {
    const end = J.parse($('productionEnd').value);
    $('duePreview').innerHTML = end
      ? J.dueDates(end).map(test => `<div class="due-row"><span>${test.interval_label}</span><b>${test.due_jalali}</b></div>`).join('')
      : '';
  }
  function resetForm() {
    $('productForm').reset();
    $('editingId').value = '';
    $('formTitle').textContent = 'محصول جدید';
    $('saveProductButton').textContent = 'ثبت محصول و ساخت پنج سررسید';
    $('cancelEditButton').hidden = true;
    $('formError').textContent = '';
    updatePreview();
  }
  function editProduct(id) {
    const product = products.find(p => p.id === id);
    if (!product) return;
    $('editingId').value = product.id;
    $('productName').value = product.name;
    $('productSize').value = product.size;
    $('productionStart').value = product.production_start_jalali;
    $('productionEnd').value = product.production_end_jalali;
    $('formTitle').textContent = 'ویرایش محصول';
    $('saveProductButton').textContent = 'ذخیرهٔ تغییرات و محاسبهٔ دوبارهٔ سررسیدها';
    $('cancelEditButton').hidden = false;
    updatePreview();
    $('productName').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function printHtml(html) {
    $('printArea').innerHTML = html;
    requestAnimationFrame(() => setTimeout(() => window.print(), 80));
  }
  function urlBase64ToUint8Array(value) {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    return Uint8Array.from([...raw].map(ch => ch.charCodeAt(0)));
  }
  async function enableNotifications(button) {
    if (demo) throw new Error('اعلان در حالت نمایشی فعال نمی‌شود.');
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('مرورگر این دستگاه اعلان وب را پشتیبانی نمی‌کند.');
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('اجازهٔ اعلان داده نشد.');
    const registration = await navigator.serviceWorker.ready;
    const { publicKey } = await api('pushPublicKey');
    if (!publicKey) throw new Error('کلید اعلان روی سرور تنظیم نشده است.');
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
    }
    await api('pushSubscribe', { subscription: subscription.toJSON() });
    button.textContent = 'اعلان‌ها فعال است';
    toast('اعلان سررسید ساعت ۹ صبح برای این دستگاه فعال شد.');
  }

  $('loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.submitter;
    $('loginError').textContent = '';
    setBusy(button, true, 'در حال ورود…');
    try {
      const data = await api('login', { password: $('passwordInput').value });
      token = data.token;
      sessionStorage.setItem('mandegari-token', token);
      $('passwordInput').value = '';
      showApp();
      await loadProducts();
    } catch (error) {
      $('loginError').textContent = error.message;
    } finally { setBusy(button, false); }
  });
  $('logoutButton').addEventListener('click', () => logout());
  $('productionEnd').addEventListener('input', updatePreview);
  $('cancelEditButton').addEventListener('click', resetForm);
  $('productForm').addEventListener('submit', async event => {
    event.preventDefault();
    const start = J.parse($('productionStart').value);
    const end = J.parse($('productionEnd').value);
    $('formError').textContent = '';
    if (!start || !end) {
      $('formError').textContent = 'تاریخ شروع یا پایان بازه معتبر نیست.';
      return;
    }
    if (J.compare(start, end) > 0) {
      $('formError').textContent = 'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.';
      return;
    }
    const button = $('saveProductButton');
    setBusy(button, true, 'در حال ذخیره…');
    try {
      await api('saveProduct', { product: {
        id: $('editingId').value || null,
        name: $('productName').value.trim(),
        size: $('productSize').value.trim(),
        production_start_jalali: J.format(start),
        production_end_jalali: J.format(end)
      }});
      resetForm();
      await loadProducts();
      toast('محصول و هر پنج سررسید ماندگاری ثبت شد.');
    } catch (error) {
      $('formError').textContent = error.message;
    } finally { setBusy(button, false); }
  });
  $('searchInput').addEventListener('input', renderProducts);
  $('statusFilter').addEventListener('change', renderProducts);
  $('refreshButton').addEventListener('click', async event => {
    setBusy(event.currentTarget, true, 'در حال به‌روزرسانی…');
    try { await loadProducts(); toast('فهرست به‌روز شد.'); }
    catch (error) { toast(error.message); }
    finally { setBusy(event.currentTarget, false); }
  });
  $('productList').addEventListener('click', async event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    try {
      if (button.dataset.action === 'edit') editProduct(button.dataset.id);
      if (button.dataset.action === 'delete') {
        const product = products.find(p => p.id === button.dataset.id);
        if (!confirm(`محصول «${product?.name || ''}» و هر پنج سررسید آن حذف شود؟`)) return;
        setBusy(button, true, 'در حال حذف…');
        await api('deleteProduct', { id: button.dataset.id });
        await loadProducts();
        toast('محصول حذف شد.');
      }
      if (button.dataset.action === 'toggle-test') {
        setBusy(button, true, 'در حال ثبت…');
        await api('setTestStatus', { testId: button.dataset.id, status: button.dataset.status });
        await loadProducts();
      }
    } catch (error) { toast(error.message); }
  });
  $('printButtons').innerHTML = J.INTERVALS.map(interval =>
    `<button type="button" data-print="${interval.key}">فرم ${interval.label}</button>`).join('');
  $('printButtons').addEventListener('click', event => {
    const button = event.target.closest('button[data-print]');
    if (!button) return;
    const interval = J.INTERVALS.find(item => item.key === button.dataset.print);
    printHtml(P.buildFormPages(products, interval));
  });
  $('printAllButton').addEventListener('click', () => printHtml(P.buildAllForms(products, J.INTERVALS)));
  $('notificationButton').addEventListener('click', async event => {
    setBusy(event.currentTarget, true, 'در حال فعال‌سازی…');
    try { await enableNotifications(event.currentTarget); }
    catch (error) { toast(error.message); }
    finally { setBusy(event.currentTarget, false); }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (token && (demo || configured)) {
    showApp();
    loadProducts().catch(error => {
      if (!demo) logout(false);
      $('loginError').textContent = error.message;
    });
  }
})();
