import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const J = require('../assets/jalali.js');
const P = require('../assets/print.js');

assert.equal(J.toGregorian(J.parse('1405/10/02')), '2026-12-23');
assert.equal(J.format(J.fromGregorian('2026-12-23')), '1405/10/02');
assert.equal(J.parse('1405/12/30'), null);
assert.equal(J.format(J.parse('1403/12/30')), '1403/12/30');
assert.deepEqual(
  J.dueDates(J.parse('1405/10/02')).map(x => x.due_jalali),
  ['1405/10/16', '1405/11/02', '1405/12/02', '1406/02/02', '1406/04/02']
);
assert.deepEqual(
  J.dueDates(J.parse('1405/06/31')).map(x => x.due_jalali),
  ['1405/07/14', '1405/07/30', '1405/08/30', '1405/10/30', '1405/12/29']
);

const product = {
  name: '<شیر> & تست',
  size: '1000',
  production_start_jalali: '1405/10/01',
  production_end_jalali: '1405/10/03',
  tests: J.dueDates(J.parse('1405/10/03')).map(test => ({ ...test, status: 'pending' }))
};
const oneForm = P.buildFormPages([product], J.INTERVALS[0]);
assert.match(oneForm, /Alis-FO-QA50/);
assert.match(oneForm, /1403\/09\/03/);
assert.match(oneForm, /&lt;شیر&gt; &amp; تست/);
assert.equal((oneForm.match(/class="form-row"/g) || []).length, 35);
assert.equal((oneForm.match(/<th/g) || []).length, 10);
const allForms = P.buildAllForms([product], J.INTERVALS);
assert.equal((allForms.match(/class="print-page"/g) || []).length, 5);
for (const label of ['دو هفته', 'یک ماه', 'دو ماه', 'چهار ماه', 'شش ماه']) {
  assert.match(allForms, new RegExp(`<th>${label}</th>`));
}
const many = Array.from({ length: 36 }, (_, i) => ({ ...product, name: `محصول ${i + 1}` }));
assert.equal((P.buildFormPages(many, J.INTERVALS[0]).match(/class="print-page"/g) || []).length, 2);

const schema = readFileSync(new URL('../server/sql/schema.sql', import.meta.url), 'utf8');
assert.equal((schema.match(/enable row level security/g) || []).length, 6);
assert.match(schema, /revoke all on table public\.mandegari_products from anon, authenticated/);
const api = readFileSync(new URL('../server/edge-functions/mandegari-api/index.ts', import.meta.url), 'utf8');
assert.match(api, /verifyPassword/);
assert.match(api, /setupPassword/);
assert.match(schema, /mandegari_settings/);
assert.match(api, /x-mandegari-token/);
assert.match(api, /dueRows\(product\.id, end\)/);
assert.match(api, /\['200', '1000'\]\.includes\(size\)/);
assert.doesNotMatch(readFileSync(new URL('../config.js', import.meta.url), 'utf8'), /(?:serviceRole|passwordHash)\s*:/i);

console.log('همهٔ تست‌های محاسبات، چاپ و امنیت پایه گذشت.');
