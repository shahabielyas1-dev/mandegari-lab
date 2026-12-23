(function () {
  'use strict';
  const J = window.MandegariJalali;
  const P = window.MandegariPrint;
  const config = window.MANDEGARI_CONFIG || {};
  const demo = new URLSearchParams(location.search).get('demo') === '1';
  const configured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
  const $ = id => document.getElementById(id);
  const faNumber = value => Number(value).toLocaleString('fa-IR');
  const faYear = value => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const faDate = date => date ? `${faNumber(date.jd)} ${MONTHS[date.jm - 1]} ${faYear(date.jy)}` : '';
  const faDateShort = date => date ? `${faNumber(date.jd)} ${MONTHS[date.jm - 1]}` : '';
  let products = [];
  let activeFilter = 'all';
  let calendarCursor = J.todayTehran();
  let calendarStart = null;
  let calendarEnd = null;
  const MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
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
    $('appbarDate').textContent = faDate(J.todayTehran());
    renderUrgent(tests);
  }
  function renderUrgent(tests = allTests()) {
    const rank = { overdue: 0, today: 1, upcoming: 2, done: 3 };
    const urgent = tests
      .filter(item => item.state === 'overdue' || item.state === 'today')
      .sort((a, b) => rank[a.state] - rank[b.state] || a.test.due_date.localeCompare(b.test.due_date));
    const next = tests
      .filter(item => item.state === 'upcoming')
      .sort((a, b) => a.test.due_date.localeCompare(b.test.due_date))
      .slice(0, urgent.length ? 2 : 5);
    const visible = [...urgent, ...next];
    $('urgentEmpty').hidden = visible.length > 0;
    $('urgentList').innerHTML = visible.map(({ product, test, state }) => {
      const stateText = { overdue: 'گذشته و انجام‌نشده', today: 'سررسید امروز', upcoming: 'سررسید پیش‌رو' }[state];
      return `<article class="task-card ${state}">
        <div class="task-copy">
          <strong>${P.escapeHtml(product.name)} · ${P.escapeHtml(product.size)}</strong>
          <span>${P.escapeHtml(test.interval_label)} · ${stateText} · ${faDate(J.parse(test.due_jalali))}</span>
        </div>
        <button class="task-action" type="button" data-action="toggle-test" data-id="${P.escapeHtml(test.id)}" data-status="done">انجام شد</button>
      </article>`;
    }).join('');
  }
  function productMatches(product) {
    const query = $('searchInput').value.trim().toLocaleLowerCase('fa');
    const filter = activeFilter;
    const textMatches = !query || `${product.name} ${product.size}`.toLocaleLowerCase('fa').includes(query);
    const statusMatches = filter === 'all' || (product.tests || []).some(test => testState(test) === filter);
    return textMatches && statusMatches;
  }
  function renderProducts() {
    renderStats();
    const visible = products.filter(productMatches);
    $('emptyState').hidden = visible.length > 0;
    $('productList').innerHTML = visible.map(product => {
      const tests = product.tests || [];
      const next = tests.find(test => test.status !== 'done');
      const nextState = next ? testState(next) : 'done';
      const nextText = next
        ? `${next.interval_label} · ${faDateShort(J.parse(next.due_jalali))}`
        : 'همه انجام شده';
      return `
      <article class="product">
        <div class="product-main">
          <div class="product-copy">
            <div class="product-title">${P.escapeHtml(product.name)}<span class="size-badge">${P.escapeHtml(product.size)}</span></div>
            <div class="product-meta">تولید: ${faDate(J.parse(product.production_start_jalali))} تا ${faDate(J.parse(product.production_end_jalali))}</div>
          </div>
          <div class="next-test ${nextState}">
            <span>تست بعدی</span>
            <strong>${P.escapeHtml(nextText)}</strong>
          </div>
        </div>
        <details>
          <summary>مشاهدهٔ پنج تست</summary>
          <div class="tests">
            ${tests.map(test => {
              const state = testState(test);
              const stateText = { today: 'امروز', overdue: 'گذشته', upcoming: 'پیش‌رو', done: 'انجام‌شده' }[state];
              return `<div class="test ${state}">
                <div class="test-copy">
                  <strong>${P.escapeHtml(test.interval_label)}</strong>
                  <span>${faDate(J.parse(test.due_jalali))}</span>
                </div>
                <span class="state">${stateText}</span>
                <button class="small-button" type="button" data-action="toggle-test" data-id="${P.escapeHtml(test.id)}" data-status="${test.status === 'done' ? 'pending' : 'done'}">
                  ${test.status === 'done' ? 'برگرداندن' : 'انجام شد'}
                </button>
              </div>`;
            }).join('')}
          </div>
          <div class="product-actions">
            <button class="small-button" type="button" data-action="edit" data-id="${P.escapeHtml(product.id)}">ویرایش محصول</button>
            <button class="small-button danger" type="button" data-action="delete" data-id="${P.escapeHtml(product.id)}">حذف محصول</button>
          </div>
        </details>
      </article>`;
    }).join('');
  }
  async function loadProducts() {
    const data = await api('list');
    products = Array.isArray(data.products) ? data.products : [];
    renderProducts();
  }
  function showView(name) {
    const pageTitles = { dashboard: 'امروز', add: 'ثبت محصول', products: 'محصولات', print: 'چاپ فرم' };
    $('appbarPageTitle').textContent = pageTitles[name] || 'امروز';
    document.querySelectorAll('[data-view-panel]').forEach(panel => {
      panel.classList.toggle('is-active', panel.dataset.viewPanel === name);
    });
    document.querySelectorAll('.bottom-nav [data-go-view]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.goView === name);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function selectedSize() {
    return document.querySelector('input[name="productSize"]:checked')?.value || '';
  }
  function setSelectedSize(value) {
    document.querySelectorAll('input[name="productSize"]').forEach(input => {
      input.checked = input.value === String(value || '');
    });
  }
  function updateDateRangeButton() {
    const start = J.parse($('productionStart').value);
    const end = J.parse($('productionEnd').value);
    if (start && end) {
      $('dateRangeTitle').textContent = J.compare(start, end) === 0
        ? faDate(start)
        : `${faDateShort(start)} تا ${faDate(end)}`;
      $('dateRangeSubtitle').textContent = 'برای تغییر بازه، دوباره انتخاب کنید';
    } else {
      $('dateRangeTitle').textContent = 'انتخاب از تقویم';
      $('dateRangeSubtitle').textContent = 'روز شروع و پایان تولید را انتخاب کنید';
    }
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
    $('duePreview').hidden = !end;
    $('duePreviewList').innerHTML = end
      ? J.dueDates(end).map(test => `<div class="due-chip"><span>${test.interval_label}</span><b>${faDateShort(J.parse(test.due_jalali))}</b></div>`).join('')
      : '';
    updateDateRangeButton();
  }
  function resetForm() {
    $('productForm').reset();
    $('editingId').value = '';
    $('formTitle').textContent = 'محصول جدید';
    $('saveProductButton').textContent = 'ثبت محصول';
    setSelectedSize('');
    $('cancelEditButton').hidden = true;
    $('formError').textContent = '';
    updatePreview();
  }
  function editProduct(id) {
    const product = products.find(p => p.id === id);
    if (!product) return;
    $('editingId').value = product.id;
    $('productName').value = product.name;
    setSelectedSize(product.size);
    $('productionStart').value = product.production_start_jalali;
    $('productionEnd').value = product.production_end_jalali;
    $('formTitle').textContent = 'ویرایش محصول';
    $('saveProductButton').textContent = 'ذخیرهٔ تغییرات';
    $('cancelEditButton').hidden = false;
    updatePreview();
    showView('add');
    setTimeout(() => $('productName').focus(), 60);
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
  function withTimeout(promise, milliseconds, message) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })
    ]).finally(() => clearTimeout(timer));
  }
  async function enableNotifications(button) {
    if (demo) throw new Error('اعلان در حالت نمایشی فعال نمی‌شود.');
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('مرورگر این دستگاه اعلان وب را پشتیبانی نمی‌کند.');
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('اجازهٔ اعلان داده نشد.');
    const registration = await withTimeout(navigator.serviceWorker.ready, 10000, 'فعال‌سازی اعلان طول کشید؛ دوباره تلاش کنید.');
    const { publicKey } = await api('pushPublicKey');
    if (!publicKey) throw new Error('کلید اعلان روی سرور تنظیم نشده است.');
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await withTimeout(registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      }), 15000, 'فعال‌سازی اعلان طول کشید؛ دوباره تلاش کنید.');
    }
    await api('pushSubscribe', { subscription: subscription.toJSON() });
    button.classList.add('is-active');
    button.setAttribute('aria-label', 'اعلان‌ها فعال است');
    button.title = 'اعلان ساعت ۹ صبح فعال است';
    toast('اعلان سررسید ساعت ۹ صبح برای این دستگاه فعال شد.');
  }

  function calendarDateLabel(date) {
    return date ? faDate(date) : 'انتخاب نشده';
  }
  function renderCalendar() {
    const { jy, jm } = calendarCursor;
    $('calendarMonth').value = String(jm);
    $('calendarYear').value = String(jy);
    $('calendarStartLabel').textContent = calendarDateLabel(calendarStart);
    $('calendarEndLabel').textContent = calendarDateLabel(calendarEnd);
    $('calendarConfirm').disabled = !(calendarStart && calendarEnd);
    $('calendarHint').textContent = !calendarStart
      ? 'روز شروع تولید را انتخاب کنید.'
      : !calendarEnd
        ? 'حالا روز پایان تولید را انتخاب کنید.'
        : 'بازه انتخاب شد؛ تأیید کنید.';
    const first = { jy, jm, jd: 1 };
    const gregorian = new Date(`${J.toGregorian(first)}T12:00:00Z`);
    const offset = (gregorian.getUTCDay() + 1) % 7; // شنبه آغاز هفته است
    const cells = [];
    for (let i = 0; i < offset; i += 1) cells.push('<span class="calendar-blank"></span>');
    for (let jd = 1; jd <= J.monthLength(jy, jm); jd += 1) {
      const date = { jy, jm, jd };
      const classes = ['calendar-day'];
      if (J.compare(date, J.todayTehran()) === 0) classes.push('is-today');
      if (calendarStart && J.compare(date, calendarStart) === 0) classes.push('is-start');
      if (calendarEnd && J.compare(date, calendarEnd) === 0) classes.push('is-end');
      if (calendarStart && calendarEnd && J.compare(date, calendarStart) > 0 && J.compare(date, calendarEnd) < 0) classes.push('in-range');
      const day = new Date(`${J.toGregorian(date)}T12:00:00Z`).getUTCDay();
      if (day === 5) classes.push('is-friday');
      cells.push(`<button type="button" role="gridcell" class="${classes.join(' ')}" data-calendar-date="${J.format(date)}" aria-label="${faDate(date)}">${faNumber(jd)}</button>`);
    }
    $('calendarGrid').innerHTML = cells.join('');
  }
  function openCalendar() {
    calendarStart = J.parse($('productionStart').value);
    calendarEnd = J.parse($('productionEnd').value);
    calendarCursor = calendarEnd || calendarStart || J.todayTehran();
    renderCalendar();
    const dialog = $('calendarDialog');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  function closeCalendar() {
    const dialog = $('calendarDialog');
    if (dialog.open && typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }
  function chooseCalendarDate(date) {
    if (!calendarStart || (calendarStart && calendarEnd)) {
      calendarStart = date;
      calendarEnd = null;
    } else if (J.compare(date, calendarStart) < 0) {
      calendarEnd = calendarStart;
      calendarStart = date;
    } else {
      calendarEnd = date;
    }
    renderCalendar();
  }
  function moveCalendarMonth(delta) {
    const total = calendarCursor.jy * 12 + calendarCursor.jm - 1 + delta;
    calendarCursor = { jy: Math.floor(total / 12), jm: total % 12 + 1, jd: 1 };
    renderCalendar();
  }

  $('loginForm').addEventListener('submit' , async event => {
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
  $('cancelEditButton').addEventListener('click', () => { resetForm(); showView('products'); });
  document.querySelectorAll('[data-go-view]').forEach(button => {
    button.addEventListener('click', () => showView(button.dataset.goView));
  });
  document.querySelectorAll('[data-filter-jump]').forEach(button => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filterJump;
      document.querySelectorAll('[data-filter]').forEach(chip => chip.classList.toggle('is-active', chip.dataset.filter === activeFilter));
      renderProducts();
      showView('products');
    });
  });
  document.querySelectorAll('[data-filter]').forEach(button => {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach(chip => chip.classList.toggle('is-active', chip === button));
      renderProducts();
    });
  });
  $('dateRangeButton').addEventListener('click', openCalendar);
  $('calendarClose').addEventListener('click', closeCalendar);
  $('calendarDialog').addEventListener('click', event => {
    if (event.target === $('calendarDialog')) closeCalendar();
  });
  $('calendarGrid').addEventListener('click', event => {
    const button = event.target.closest('[data-calendar-date]');
    if (button) chooseCalendarDate(J.parse(button.dataset.calendarDate));
  });
  $('calendarPrev').addEventListener('click', () => moveCalendarMonth(-1));
  $('calendarNext').addEventListener('click', () => moveCalendarMonth(1));
  $('calendarMonth').addEventListener('change', event => {
    calendarCursor = { ...calendarCursor, jm: Number(event.target.value), jd: 1 };
    renderCalendar();
  });
  $('calendarYear').addEventListener('change', event => {
    calendarCursor = { ...calendarCursor, jy: Number(event.target.value), jd: 1 };
    renderCalendar();
  });
  $('calendarClear').addEventListener('click', () => {
    calendarStart = null;
    calendarEnd = null;
    renderCalendar();
  });
  document.querySelectorAll('[data-quick-range]').forEach(button => {
    button.addEventListener('click', () => {
      const today = J.todayTehran();
      const days = { today: 0, '3days': 2, '7days': 6 }[button.dataset.quickRange] || 0;
      calendarStart = J.addDays(today, -days);
      calendarEnd = today;
      calendarCursor = today;
      renderCalendar();
    });
  });
  $('calendarConfirm').addEventListener('click', () => {
    if (!calendarStart || !calendarEnd) return;
    $('productionStart').value = J.format(calendarStart);
    $('productionEnd').value = J.format(calendarEnd);
    $('formError').textContent = '';
    updatePreview();
    closeCalendar();
  });
  $('productForm').addEventListener('submit', async event => {
    event.preventDefault();
    const start = J.parse($('productionStart').value);
    const end = J.parse($('productionEnd').value);
    $('formError').textContent = '';
    if (!$('productName').value.trim()) {
      $('formError').textContent = 'نام محصول را وارد کنید.';
      $('productName').focus();
      return;
    }
    if (!selectedSize()) {
      $('formError').textContent = 'سایز محصول را انتخاب کنید.';
      return;
    }
    if (!start || !end) {
      $('formError').textContent = 'بازهٔ تولید را از تقویم انتخاب کنید.';
      openCalendar();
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
        size: selectedSize(),
        production_start_jalali: J.format(start),
        production_end_jalali: J.format(end)
      }});
      const wasEditing = Boolean($('editingId').value);
      resetForm();
      await loadProducts();
      showView('products');
      toast(wasEditing ? 'تغییرات محصول ذخیره شد.' : 'محصول و هر پنج سررسید ماندگاری ثبت شد.');
    } catch (error) {
      $('formError').textContent = error.message;
    } finally { setBusy(button, false); }
  });
  $('searchInput').addEventListener('input', renderProducts);
  $('refreshButton').addEventListener('click', async event => {
    setBusy(event.currentTarget, true, 'در حال به‌روزرسانی…');
    try { await loadProducts(); toast('فهرست به‌روز شد.'); }
    catch (error) { toast(error.message); }
    finally { setBusy(event.currentTarget, false); }
  });
  document.addEventListener('click', async event => {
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
    `<button type="button" data-print="${interval.key}"><span>فرم ${interval.label}</span><small>چاپ فرم رسمی این بازه</small></button>`).join('');
  $('printButtons').addEventListener('click', event => {
    const button = event.target.closest('button[data-print]');
    if (!button) return;
    const interval = J.INTERVALS.find(item => item.key === button.dataset.print);
    printHtml(P.buildFormPages(products, interval));
  });
  $('printAllButton').addEventListener('click', () => printHtml(P.buildAllForms(products, J.INTERVALS)));
  $('notificationButton').addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    button.classList.add('is-busy');
    button.setAttribute('aria-busy', 'true');
    toast('در حال فعال‌سازی اعلان…');
    try { await enableNotifications(button); }
    catch (error) { toast(error.message); }
    finally {
      button.disabled = false;
      button.classList.remove('is-busy');
      button.removeAttribute('aria-busy');
    }
  });

  $('calendarMonth').innerHTML = MONTHS.map((name, index) => `<option value="${index + 1}">${name}</option>`).join('');
  const currentYear = J.todayTehran().jy;
  $('calendarYear').innerHTML = Array.from({ length: 11 }, (_, index) => currentYear - 5 + index)
    .map(year => `<option value="${year}">${faYear(year)}</option>`).join('');
  $('appbarDate').textContent = faDate(J.todayTehran());
  updatePreview();

  let deferredInstallPrompt = null;
  const installButtons = [$('installButtonLogin'), $('installButtonApp')].filter(Boolean);
  const isInstalled = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  function refreshInstallButtons() {
    installButtons.forEach(button => { button.hidden = isInstalled; });
  }
  async function installApp() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice.catch(() => null);
      deferredInstallPrompt = null;
      if (choice?.outcome === 'accepted') {
        installButtons.forEach(button => { button.hidden = true; });
        toast('برنامه روی موبایل نصب شد.');
      }
      return;
    }
    const dialog = $('installDialog');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    refreshInstallButtons();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installButtons.forEach(button => { button.hidden = true; });
    toast('برنامه روی موبایل نصب شد.');
  });
  installButtons.forEach(button => button.addEventListener('click', installApp));
  $('installDialogClose').addEventListener('click', () => $('installDialog').close());
  $('installDialogOk').addEventListener('click', () => $('installDialog').close());
  refreshInstallButtons();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js?v=15', { updateViaCache: 'none' }).then(registration => registration.update()).catch(() => {});
  }
  if (token && (demo || configured)) {
    showApp();
    loadProducts().catch(error => {
      if (!demo) logout(false);
      $('loginError').textContent = error.message;
    });
  }
})();
