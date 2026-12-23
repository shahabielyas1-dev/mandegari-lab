(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MandegariJalali = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const INTERVALS = [
    { key: '2w', label: 'دو هفته', days: 14, months: 0 },
    { key: '1m', label: 'یک ماه', days: 0, months: 1 },
    { key: '2m', label: 'دو ماه', days: 0, months: 2 },
    { key: '4m', label: 'چهار ماه', days: 0, months: 4 },
    { key: '6m', label: 'شش ماه', days: 0, months: 6 }
  ];

  function div(a, b) { return Math.trunc(a / b); }
  function mod(a, b) { return a - div(a, b) * b; }

  // Jalali calendar conversion based on the well-known arithmetic calendar algorithm.
  function jalCal(jy) {
    const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210,
      1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
    const bl = breaks.length;
    const gy = jy + 621;
    let leapJ = -14;
    let jp = breaks[0];
    let jump = 0;
    if (jy < jp || jy >= breaks[bl - 1]) throw new RangeError('سال شمسی خارج از بازهٔ پشتیبانی‌شده است.');
    for (let i = 1; i < bl; i += 1) {
      const jm = breaks[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    let n = jy - jp;
    leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    let leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap, gy, march };
  }

  function g2d(gy, gm, gd) {
    let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
      + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
    return d;
  }

  function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j += div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div(mod(j, 1461), 4) * 5 + 308;
    const gd = div(mod(i, 153), 5) + 1;
    const gm = mod(div(i, 153), 12) + 1;
    const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { gy, gm, gd };
  }

  function j2d(jy, jm, jd) {
    const r = jalCal(jy);
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }

  function d2j(jdn) {
    const gy = d2g(jdn).gy;
    let jy = gy - 621;
    const r = jalCal(jy);
    const jdn1f = g2d(gy, 3, r.march);
    let k = jdn - jdn1f;
    if (k >= 0) {
      if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
      k -= 186;
    } else {
      jy -= 1;
      k += 179;
      if (r.leap === 1) k += 1;
    }
    return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
  }

  function isLeap(jy) { return jalCal(jy).leap === 0; }
  function monthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeap(jy) ? 30 : 29;
  }
  function isValid(jy, jm, jd) {
    return Number.isInteger(jy) && Number.isInteger(jm) && Number.isInteger(jd)
      && jy >= 1300 && jy <= 1500 && jm >= 1 && jm <= 12
      && jd >= 1 && jd <= monthLength(jy, jm);
  }
  function parse(value) {
    const text = String(value || '')
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .trim();
    const m = text.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
    if (!m) return null;
    const date = { jy: Number(m[1]), jm: Number(m[2]), jd: Number(m[3]) };
    return isValid(date.jy, date.jm, date.jd) ? date : null;
  }
  function format(date) {
    if (!date) return '';
    return `${date.jy}/${String(date.jm).padStart(2, '0')}/${String(date.jd).padStart(2, '0')}`;
  }
  function toGregorian(date) {
    const g = d2g(j2d(date.jy, date.jm, date.jd));
    return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
  }
  function fromGregorian(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return d2j(g2d(Number(m[1]), Number(m[2]), Number(m[3])));
  }
  function addDays(date, days) {
    return d2j(j2d(date.jy, date.jm, date.jd) + days);
  }
  function addMonths(date, months) {
    const total = date.jy * 12 + (date.jm - 1) + months;
    const jy = Math.floor(total / 12);
    const jm = total % 12 + 1;
    return { jy, jm, jd: Math.min(date.jd, monthLength(jy, jm)) };
  }
  function compare(a, b) {
    return j2d(a.jy, a.jm, a.jd) - j2d(b.jy, b.jm, b.jd);
  }
  function dueDates(productionEnd) {
    return INTERVALS.map(interval => {
      const due = interval.days
        ? addDays(productionEnd, interval.days)
        : addMonths(productionEnd, interval.months);
      return {
        interval_key: interval.key,
        interval_label: interval.label,
        due_jalali: format(due),
        due_date: toGregorian(due)
      };
    });
  }
  function todayTehran(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(now).map(p => [p.type, p.value]));
    return fromGregorian(`${parts.year}-${parts.month}-${parts.day}`);
  }

  return {
    INTERVALS, isLeap, monthLength, isValid, parse, format,
    toGregorian, fromGregorian, addDays, addMonths, compare, dueDates, todayTehran
  };
});
