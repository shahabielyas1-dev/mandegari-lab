(function (root) {
  'use strict';
  const COLUMN_WIDTHS = [13.7109375, 7.140625, 24, 21, 7.28515625, 7.85546875, 5.5703125, 5.28515625, 13.140625, 25.28515625];
  const TOTAL_WIDTH = COLUMN_WIDTHS.reduce((a, b) => a + b, 0);
  const ROWS_PER_PAGE = 35;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }
  function productionRange(product) {
    if (!product.production_start_jalali || product.production_start_jalali === product.production_end_jalali) {
      return product.production_end_jalali || '';
    }
    return `${product.production_start_jalali} تا ${product.production_end_jalali}`;
  }
  function colGroup() {
    return `<colgroup>${COLUMN_WIDTHS.map(w => `<col style="width:${(w / TOTAL_WIDTH * 100).toFixed(5)}%">`).join('')}</colgroup>`;
  }
  function header(intervalLabel) {
    return `
      <table class="official-form" dir="rtl" aria-label="فرم کنترل محصولات در طی دوره ماندگاری ${escapeHtml(intervalLabel)}">
        ${colGroup()}
        <tbody>
          <tr class="form-spacer"><td colspan="10"></td></tr>
          <tr class="form-title-row">
            <td class="form-logo" colspan="2"><img src="assets/alis-logo.png" alt="Alis"></td>
            <td class="form-title" colspan="7">فرم کنترل محصولات در طی دوره ماندگاری <span>(دو هفته تا شش ماه)</span></td>
            <td class="form-doc">
              <strong>کد مدرک: <bdi>Alis-FO-QA50</bdi></strong>
              <span>شماره بازنگری : 3</span>
              <span>تاریخ بازنگری : 1403/09/03</span>
            </td>
          </tr>
          <tr class="form-head">
            <th>محصول</th><th>سایز</th><th>تاریخ تولید</th><th>${escapeHtml(intervalLabel)}</th>
            <th class="latin">pH</th><th>اسیدیته</th><th>طعم</th><th>بافت</th><th>کارشناس</th><th>توضیحات</th>
          </tr>`;
  }
  function footer() {
    return `
          <tr class="form-footer">
            <td colspan="4"><strong>مسئول فنی:</strong></td>
            <td colspan="6"><strong>توضیح:</strong></td>
          </tr>
        </tbody>
      </table>`;
  }
  function row(product, test) {
    if (!product) return `<tr class="form-row">${'<td></td>'.repeat(10)}</tr>`;
    return `<tr class="form-row">
      <td>${escapeHtml(product.name)}</td>
      <td>${escapeHtml(product.size)}</td>
      <td class="date-cell">${escapeHtml(productionRange(product))}</td>
      <td class="date-cell">${escapeHtml(test?.due_jalali || '')}</td>
      <td></td><td></td><td></td><td></td><td></td><td></td>
    </tr>`;
  }
  function buildFormPages(products, interval) {
    const entries = products
      .map(product => ({ product, test: (product.tests || []).find(t => t.interval_key === interval.key) }))
      .filter(entry => entry.test)
      .sort((a, b) => String(a.test.due_date).localeCompare(String(b.test.due_date))
        || String(a.product.name).localeCompare(String(b.product.name), 'fa'));
    const pages = [];
    const pageCount = Math.max(1, Math.ceil(entries.length / ROWS_PER_PAGE));
    for (let page = 0; page < pageCount; page += 1) {
      const slice = entries.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);
      let html = `<section class="print-page">${header(interval.label)}`;
      for (let i = 0; i < ROWS_PER_PAGE; i += 1) {
        const entry = slice[i];
        html += row(entry?.product, entry?.test);
      }
      html += `${footer()}</section>`;
      pages.push(html);
    }
    return pages.join('');
  }
  function buildAllForms(products, intervals) {
    return intervals.map(interval => buildFormPages(products, interval)).join('');
  }

  const api = { COLUMN_WIDTHS, ROWS_PER_PAGE, escapeHtml, productionRange, buildFormPages, buildAllForms };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MandegariPrint = api;
})(typeof self !== 'undefined' ? self : this);
