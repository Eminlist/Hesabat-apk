// My Finance™ hesablamalarının avtomatik yoxlanması: biri səhv çıxsa, APK yığılmır.
// İşə salmaq: node emin/tests/calc.test.js
'use strict';
const assert = require('assert');
const path = require('path');
require(path.join(__dirname, '..', 'assets', 'calc.js'));
const C = globalThis.MF;

let n = 0, k = 0;
const empty = () => ({ customers: [{ id: 'a', name: 'Əli' }, { id: 'b', name: 'Vüqar' }], ops: [], recs: [], trash: [], debts: [] });
const op = (o) => Object.assign({ id: 'o' + (++k), c: k, time: '10:00' }, o);
function test(name, f) { f(); n++; console.log('✓ ' + name); }
const T = '2026-11-24';

test('Kalkulyator: 15+20+12.5 = 47.5', () => {
  assert.strictEqual(C.evalExpr('15+20+12.5'), 4750);
  assert.strictEqual(C.evalExpr('15+20+12,5'), 4750);
  assert.strictEqual(C.evalExpr('3*2,5'), 750);
  assert.strictEqual(C.evalExpr('10-2*3'), 400);
  assert.strictEqual(C.evalExpr('100/3'), 3333);
  assert.ok(isNaN(C.evalExpr('5+')));
  assert.ok(isNaN(C.evalExpr('abc')));
  assert.ok(isNaN(C.evalExpr('5/0')));
  assert.strictEqual(C.evalExpr(''), null);
});

test('Nisyə kassaya yazılmır, ödəniş həmin günün gəliridir', () => {
  const db = empty();
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 10000, date: '2026-11-20', due: '2026-11-25' }));
  let f = C.flow(db, '2026-11-20', '2026-11-20');
  assert.strictEqual(f.income, 0);
  assert.strictEqual(f.nisye, 10000);
  db.ops.push(op({ kind: 'pay', cid: 'a', amount: 4000, method: 'cash', date: '2026-11-22' }));
  f = C.flow(db, '2026-11-22', '2026-11-22');
  assert.strictEqual(f.income, 4000);
  assert.strictEqual(f.inCash, 4000);
  const s = C.custState(db, 'a', T);
  assert.strictEqual(s.debt, 6000);
  assert.strictEqual(s.given, 10000);
  assert.strictEqual(s.paid, 4000);
});

test('Hissə-hissə ödəniş ən köhnə nisyədən bağlanır', () => {
  const db = empty();
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 5000, date: '2026-10-01', due: '2026-10-10' }));
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 3000, date: '2026-11-01', due: '2026-11-30' }));
  db.ops.push(op({ kind: 'pay', cid: 'a', amount: 2000, method: 'card', date: '2026-11-02' }));
  let s = C.custState(db, 'a', T);
  assert.strictEqual(s.open.length, 2);
  assert.strictEqual(s.open[0].left, 3000);
  assert.strictEqual(s.due, '2026-10-10');
  assert.strictEqual(s.overdue, 45);
  db.ops.push(op({ kind: 'pay', cid: 'a', amount: 3000, method: 'cash', date: '2026-11-03' }));
  s = C.custState(db, 'a', T);
  assert.strictEqual(s.open.length, 1);
  assert.strictEqual(s.due, '2026-11-30');
  assert.strictEqual(s.overdue, 0);
  assert.strictEqual(s.debt, 3000);
});

test('Artıq ödəniş avans kimi qalır (80 borca 100 ödəniş → +20 avans)', () => {
  const db = empty();
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 8000, date: '2026-11-01', due: '2026-11-10' }));
  db.ops.push(op({ kind: 'pay', cid: 'a', amount: 10000, method: 'cash', date: '2026-11-05' }));
  const s = C.custState(db, 'a', T);
  assert.strictEqual(s.debt, 0);
  assert.strictEqual(s.advance, 2000);
  assert.strictEqual(s.isDue, false);
  assert.strictEqual(C.flow(db, '2026-11-05', '2026-11-05').income, 10000);
  // növbəti nisyə avansdan çıxılır
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 5000, date: '2026-11-20', due: '2026-11-30' }));
  assert.strictEqual(C.custState(db, 'a', T).debt, 3000);
});

test('Çöldə olan ümumi pul', () => {
  const db = empty();
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 5000, date: '2026-11-01' }));
  db.ops.push(op({ kind: 'nisye', cid: 'b', amount: 7000, date: '2026-11-02' }));
  db.ops.push(op({ kind: 'pay', cid: 'b', amount: 9000, method: 'cash', date: '2026-11-03' }));
  const o = C.outstanding(db, T);
  assert.strictEqual(o.total, 5000);
  assert.strictEqual(o.count, 1);
});

test('Kassa: nağd və kart ayrı, əvvəlki günlərin qalığı ilə', () => {
  const db = empty();
  db.ops.push(op({ kind: 'in', amount: 20000, method: 'cash', date: '2026-11-20' }));
  db.ops.push(op({ kind: 'in', amount: 15000, method: 'card', date: '2026-11-21' }));
  db.ops.push(op({ kind: 'out', amount: 5000, method: 'cash', date: '2026-11-22' }));
  db.ops.push(op({ kind: 'out', amount: 2500, method: 'card', date: '2026-11-24' }));
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 99900, date: '2026-11-24' }));
  const b = C.balances(db, T);
  assert.strictEqual(b.cash, 15000);
  assert.strictEqual(b.card, 12500);
  assert.strictEqual(b.total, 27500);
  assert.strictEqual(C.balances(db, '2026-11-21').total, 35000);
});

test('Borcun yaşı: 30 sarı, 60 narıncı, 90+ qırmızı', () => {
  const db = empty();
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 1000, date: C.addDays(T, -31) }));
  assert.strictEqual(C.custState(db, 'a', T).age, 1);
  db.ops[0].date = C.addDays(T, -60);
  assert.strictEqual(C.custState(db, 'a', T).age, 2);
  db.ops[0].date = C.addDays(T, -95);
  assert.strictEqual(C.custState(db, 'a', T).age, 3);
  db.ops[0].date = C.addDays(T, -5);
  assert.strictEqual(C.custState(db, 'a', T).age, 0);
});

test('Sabit aylıq xərc: ödəmə günü və ödənilib-ödənilməməsi', () => {
  const db = empty();
  db.recs.push({ id: 'r1', name: 'İcarə', amount: 30000, day: 31 });
  assert.strictEqual(C.recDate(db.recs[0], '2026-11'), '2026-11-30');
  assert.strictEqual(C.recDate(db.recs[0], '2027-02'), '2027-02-28');
  let st = C.recStatus(db, T)[0];
  assert.strictEqual(st.paid, null);
  db.ops.push(op({ kind: 'out', amount: 30000, method: 'cash', date: '2026-11-24', rec: 'r1', recMonth: '2026-11' }));
  st = C.recStatus(db, T)[0];
  assert.ok(st.paid);
});

test('WhatsApp tonu: 1-ci gün yumşaq, 5-ci gün rəsmi, 15+ son xəbərdarlıq', () => {
  assert.strictEqual(C.toneFor(0), 1);
  assert.strictEqual(C.toneFor(1), 1);
  assert.strictEqual(C.toneFor(5), 2);
  assert.strictEqual(C.toneFor(14), 2);
  assert.strictEqual(C.toneFor(15), 3);
});

test('Tarixçə xronoloji və qalıqla', () => {
  const db = empty();
  db.ops.push(op({ kind: 'pay', cid: 'a', amount: 3000, method: 'cash', date: '2026-11-10' }));
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 8000, date: '2026-11-01' }));
  const h = C.history(db, 'a');
  assert.strictEqual(h[0].o.kind, 'nisye');
  assert.strictEqual(h[0].bal, 8000);
  assert.strictEqual(h[1].bal, 5000);
});

test('Borc aldım: A-dan 500, B-dən 100, A-ya 100 qaytardım — gəlirə, xərcə, kassaya qatılmır', () => {
  const db = empty();
  db.debts.push({ id: 'd1', side: 'borrow', name: 'A', amount: 50000, date: '2026-11-01', method: 'cash' });
  db.debts.push({ id: 'd2', side: 'borrow', name: 'B', amount: 10000, date: '2026-11-10', method: 'card' });
  const al = C.allocBack(db, 'borrow', C.norm('A'), 10000);
  assert.deepStrictEqual(al, [{ did: 'd1', amount: 10000 }]);
  db.ops.push(op({ kind: 'brep', did: 'd1', amount: 10000, method: 'cash', date: '2026-11-12' }));
  db.ops.push(op({ kind: 'in', amount: 50000, method: 'cash', date: '2026-11-12' }));
  db.ops.push(op({ kind: 'out', amount: 20000, method: 'cash', date: '2026-11-12' }));
  const f = C.flow(db, '2026-11-01', '2026-11-30');
  assert.strictEqual(f.income, 50000);
  assert.strictEqual(f.expense, 20000);
  assert.strictEqual(f.net, 30000);
  const b = C.balances(db, T);
  assert.strictEqual(b.cash, 30000);
  assert.strictEqual(b.card, 0);
  assert.strictEqual(b.total, 30000);
  const p = C.parties(db, 'borrow', T);
  assert.strictEqual(p.find(x => x.name === 'A').left, 40000);
  assert.strictEqual(p.find(x => x.name === 'B').left, 10000);
});

test('Verdiyim borc ümumi hesaba qatılmır, qaytarma ən köhnədən bağlanır', () => {
  const db = empty();
  db.debts.push({ id: 'l1', side: 'lend', name: 'Əli', amount: 30000, date: '2026-11-01', due: '2026-11-20' });
  db.debts.push({ id: 'l2', side: 'lend', name: 'əli ', amount: 20000, date: '2026-11-05', due: '2026-11-30' });
  const al = C.allocBack(db, 'lend', C.norm('Əli'), 40000);
  assert.deepStrictEqual(al, [{ did: 'l1', amount: 30000 }, { did: 'l2', amount: 10000 }]);
  for (const x of al) db.ops.push(op({ kind: 'lback', did: x.did, amount: x.amount, method: 'cash', date: '2026-11-22' }));
  const f = C.flow(db, '2026-11-01', '2026-11-30');
  assert.strictEqual(f.income, 0);
  assert.strictEqual(f.expense, 0);
  const g = C.parties(db, 'lend', T)[0];
  assert.strictEqual(g.total, 50000);
  assert.strictEqual(g.left, 10000);
  assert.strictEqual(g.due, '2026-11-30');
  assert.strictEqual(g.daysLeft, 6);
  assert.strictEqual(g.soon, false);
  // borc kassaya qatılmır
  assert.strictEqual(C.balances(db, T).total, 0);
});

test('Verdiyim borc: 1000 verdim, 500 qaytardılar → 500 qaldı, kassa/gəlir/xərc 0', () => {
  const db = empty();
  db.debts.push({ id: 'l1', side: 'lend', name: 'Filankəs', amount: 100000, date: '2026-01-11' });
  db.ops.push(op({ kind: 'lback', did: 'l1', amount: 50000, method: 'cash', date: '2026-11-11' }));
  assert.strictEqual(C.parties(db, 'lend', T)[0].left, 50000);
  const f = C.flow(db, '2026-01-01', '2026-12-31');
  assert.strictEqual(f.income, 0);
  assert.strictEqual(f.expense, 0);
  assert.strictEqual(C.balances(db, T).total, 0);
});

test('Müştəri işi: 150 nisyə (11.01), 50 ödəniş (13.01) → kassada 13.01-də +50 gəlir', () => {
  const db = empty();
  db.ops.push(op({ kind: 'nisye', cid: 'a', amount: 15000, date: '2026-01-11' }));
  db.ops.push(op({ kind: 'pay', cid: 'a', amount: 5000, method: 'cash', date: '2026-01-13' }));
  assert.strictEqual(C.flow(db, '2026-01-11', '2026-01-11').income, 0);
  assert.strictEqual(C.flow(db, '2026-01-13', '2026-01-13').income, 5000);
  assert.strictEqual(C.balances(db, '2026-01-13').cash, 5000);
  assert.strictEqual(C.custState(db, 'a', '2026-01-13').debt, 10000);
});

test('Keçmiş ayın ödənilməmiş sabit xərci itmir', () => {
  const db = empty();
  db.recs.push({ id: 'r1', name: 'İcarə', amount: 30000, day: 5, from: '2026-09' });
  db.ops.push(op({ kind: 'out', amount: 30000, method: 'cash', date: '2026-09-05', rec: 'r1', recMonth: '2026-09' }));
  const st = C.recStatus(db, T);
  assert.deepStrictEqual(st.map(x => x.month), ['2026-10', '2026-11']); // sentyabr ödənilib, oktyabr yox
  assert.strictEqual(st[0].paid, null);
  assert.ok(st[0].days < 0);
  db.ops.push(op({ kind: 'out', amount: 30000, method: 'cash', date: '2026-11-24', rec: 'r1', recMonth: '2026-10' }));
  assert.deepStrictEqual(C.recStatus(db, T).map(x => x.month), ['2026-11']);
  // from yoxdursa: ilk ödənişin ayından başlayır, ondan əvvəlkilər sayılmır
  const db2 = empty();
  db2.recs.push({ id: 'r2', name: 'İnternet', amount: 1000, day: 1 });
  assert.deepStrictEqual(C.recStatus(db2, T).map(x => x.month), ['2026-11']);
});

test('Eyni adam: telefonsuz və telefonlu qeyd bir qrupda birləşir', () => {
  const db = empty();
  db.debts.push({ id: 'a1', side: 'lend', name: 'Əli', amount: 1000, date: '2026-11-01' });
  db.debts.push({ id: 'a2', side: 'lend', name: 'əli', phone: '055 123 45 67', amount: 2000, date: '2026-11-02' });
  let p = C.parties(db, 'lend', T);
  assert.strictEqual(p.length, 1);
  assert.strictEqual(p[0].left, 3000);
  assert.strictEqual(C.partyKeyOf(db, db.debts[0]), C.partyKeyOf(db, db.debts[1]));
  const al = C.allocBack(db, 'lend', p[0].key, 1500);
  assert.deepStrictEqual(al, [{ did: 'a1', amount: 1000 }, { did: 'a2', amount: 500 }]);
  // iki fərqli telefon: ayrı adamlar, telefonsuz qeyd heç birinə yapışmır
  db.debts.push({ id: 'a3', side: 'lend', name: 'Əli', phone: '050 999 99 99', amount: 500, date: '2026-11-03' });
  p = C.parties(db, 'lend', T);
  assert.strictEqual(p.length, 3);
});

// ---- cihazlar arası birləşdirmə ----
const mk = (o) => Object.assign({ mf: 1, customers: [], ops: [], recs: [], trash: [], debts: [], devs: [], removed: {}, cfg: { u: 0 } }, o);

test('Birləşdirmə: iki cihazda fərqli əməliyyat — ikisi də qalır', () => {
  const a = mk({ ops: [{ id: 'x1', kind: 'in', amount: 100, u: 10 }] });
  const b = mk({ ops: [{ id: 'x2', kind: 'out', amount: 50, u: 11 }] });
  const m = C.mergeDb(a, b, 1000);
  assert.deepStrictEqual(m.ops.map(o => o.id).sort(), ['x1', 'x2']);
  assert.deepStrictEqual(C.mergeDb(b, a, 1000).ops.map(o => o.id).sort(), ['x1', 'x2']); // sıra fərq etmir
});

test('Birləşdirmə: eyni qeydi iki cihaz dəyişib — daha yeni (u) qalib gəlir', () => {
  const a = mk({ customers: [{ id: 'c1', name: 'Köhnə', u: 5 }] });
  const b = mk({ customers: [{ id: 'c1', name: 'Yeni', u: 9 }] });
  assert.strictEqual(C.mergeDb(a, b, 1000).customers[0].name, 'Yeni');
  assert.strictEqual(C.mergeDb(b, a, 1000).customers[0].name, 'Yeni');
});

test('Birləşdirmə: silmə köhnə surəti öldürür, silindikdən SONRA dəyişən qayıdır', () => {
  const a = mk({ ops: [], removed: { x1: 20 } });
  const stale = mk({ ops: [{ id: 'x1', amount: 1, u: 10 }] });
  assert.strictEqual(C.mergeDb(a, stale, 1000).ops.length, 0);
  const edited = mk({ ops: [{ id: 'x1', amount: 2, u: 30 }] });
  assert.strictEqual(C.mergeDb(a, edited, 1000).ops.length, 1);
});

test('Birləşdirmə: köhnə silinmə qeydləri (180 gündən çox) təmizlənir, təzələri qalır', () => {
  const DAY = 86400000, now = 400 * DAY;
  const a = mk({ removed: { old: now - 200 * DAY, fresh: now - 10 * DAY } });
  const m = C.mergeDb(a, mk(), now);
  assert.ok(!('old' in m.removed));
  assert.ok('fresh' in m.removed);
});

test('Birləşdirmə: ayarlarda hər açarın öz vaxtı var', () => {
  const a = mk({ cfg: { u: 5, t: { theme: 5, lang: 9 }, theme: 'dark', lang: 'ru' } });
  const b = mk({ cfg: { u: 7, t: { theme: 8, lang: 2 }, theme: 'light', lang: 'az' } });
  const m = C.mergeDb(a, b, 1000).cfg;
  assert.strictEqual(m.theme, 'light');
  assert.strictEqual(m.lang, 'ru');
  assert.strictEqual(m.t.theme, 8);
});

test('maxU: bazadakı ən böyük vaxt damğası tapılır', () => {
  const d = mk({ ops: [{ id: 'a', u: 50 }], customers: [{ id: 'c', u: 70 }], removed: { z: 90 }, cfg: { u: 10, t: { theme: 120 } } });
  assert.strictEqual(C.maxU(d), 120);
  assert.strictEqual(C.maxU(mk()), 0);
});

test('Borcun 3 gün qalmış xəbərdarlığı və gecikməsi', () => {
  const db = empty();
  db.debts.push({ id: 'l1', side: 'lend', name: 'X', amount: 1000, date: '2026-11-01', due: '2026-11-26' });
  db.debts.push({ id: 'l2', side: 'lend', name: 'Y', amount: 1000, date: '2026-11-01', due: '2026-11-20' });
  const p = C.parties(db, 'lend', T);
  assert.strictEqual(p.find(x => x.name === 'X').soon, true);
  assert.strictEqual(p.find(x => x.name === 'Y').overdue, 4);
});

test('Köhnə Emin Hesabatdan borcların köçürülməsi', () => {
  const old = {
    loans: [{ id: 'k1', name: 'Rəşad', phone: '055', amount: 20000, date: '2026-11-01', due: '2026-11-15', back: 5000 }],
    borrow: [{ id: 'b1', name: 'Anar', amount: 30000, date: '2026-11-02', method: 'kart', pays: [{ id: 'p1', d: '2026-11-10', t: '12:00', m: 'nagd', amount: 10000 }] }],
    tx: [{ id: 't1', type: 'lback', lid: 'k1', amount: 5000, date: '2026-11-05', time: '10:00' }]
  };
  const r = C.migrateOld(old);
  assert.strictEqual(r.debts.length, 2);
  assert.strictEqual(r.ops.length, 2);
  const db = empty(); db.debts = r.debts; db.ops = r.ops;
  assert.strictEqual(C.parties(db, 'lend', T)[0].left, 15000);
  assert.strictEqual(C.parties(db, 'borrow', T)[0].left, 20000);
  const f = C.flow(db, '2026-11-01', '2026-11-30');
  // borclar kassaya qatılmır
  assert.strictEqual(f.income, 0);
  assert.strictEqual(f.expense, 0);
  // təkrar köçürmə eyni id-ləri verir
  assert.deepStrictEqual(C.migrateOld(old).debts.map(d => d.id), r.debts.map(d => d.id));
});

test('Müştəri işinin xərci gəlirdən çıxılır: 100 alındı, 20 xərc → gəlir 80', () => {
  const db = empty();
  db.ops.push(op({ kind: 'in', cid: 'a', amount: 10000, method: 'cash', date: '2026-11-26' }));
  db.ops.push(op({ kind: 'out', job: 1, cid: 'a', amount: 2000, method: 'cash', cat: 'Əlavə xərc', date: '2026-11-26' }));
  db.ops.push(op({ kind: 'out', amount: 500, method: 'cash', cat: 'Nahar', date: '2026-11-26' }));
  const f = C.flow(db, '2026-11-26', '2026-11-26');
  assert.strictEqual(f.income, 8000);
  assert.strictEqual(f.inCash, 8000);
  assert.strictEqual(f.expense, 500);
  assert.strictEqual(f.net, 7500);
  // kassada pul düzgün qalır: 100 − 20 − 5
  assert.strictEqual(C.balances(db, '2026-11-26').cash, 7500);
});

test('Əlavə xərc öz gəlirinə bağlanır (yeni: of, köhnə: eyni müştəri/tarix/saat); bağlanmayan öz sətrində qalır', () => {
  const db = empty();
  const inc = op({ kind: 'in', cid: 'a', amount: 5500, method: 'cash', src: 'Batareya', date: '2026-12-01', time: '11:00' });
  const cost = op({ kind: 'out', job: 1, of: inc.id, cid: 'a', amount: 2700, method: 'cash', cat: 'Əlavə xərc', why: 'yapışqan', date: '2026-12-01', time: '11:00' });
  const inc2 = op({ kind: 'in', cid: 'b', amount: 1000, method: 'cash', date: '2026-12-02', time: '09:00' });
  const old = op({ kind: 'out', job: 1, cid: 'b', amount: 300, method: 'cash', cat: 'Əlavə xərc', date: '2026-12-02', time: '09:00' }); // of yoxdur
  const lone = op({ kind: 'out', job: 1, cid: 'a', amount: 100, method: 'cash', cat: 'Əlavə xərc', date: '2026-12-05', time: '10:00' }); // gəliri yoxdur
  db.ops.push(inc, cost, inc2, old, lone);
  const j = C.jobLinks(db);
  assert.deepStrictEqual(j.kids.get(inc.id).map(x => x.id), [cost.id]);
  assert.deepStrictEqual(j.kids.get(inc2.id).map(x => x.id), [old.id]);
  assert.ok(j.child.has(cost.id) && j.child.has(old.id));
  assert.ok(!j.child.has(lone.id));
  // hesablama dəyişmir: gəlir 55 − 27 = 28
  assert.strictEqual(C.flow(db, '2026-12-01', '2026-12-01').income, 2800);
});

test('Telefon formatı: +994 xx xxx xx xx', () => {
  const F = C.fmtPhone;
  assert.strictEqual(F(''), '');
  assert.strictEqual(F('+994 '), '');
  assert.strictEqual(F('+994 5'), '+994 5');
  assert.strictEqual(F('+994 55 12'), '+994 55 12');
  assert.strictEqual(F('0551234567'), '+994 55 123 45 67');
  assert.strictEqual(F('+994551234567'), '+994 55 123 45 67');
  assert.strictEqual(F('+994 055 123 45 67'), '+994 55 123 45 67'); // yapışdırılmış 0
  assert.strictEqual(F('551234567'), '+994 55 123 45 67');
  assert.strictEqual(F('12 345 67 89'), '+994 12 345 67 89');
  assert.strictEqual(F('+994 55 123 45 67 89 1'), '+994 55 123 45 67'); // artıq rəqəmlər kəsilir
  assert.strictEqual(F('+90 532 111 22 33'), '+90 532 111 22 33');       // başqa ölkə toxunulmaz
  assert.strictEqual(F('+994 99 123 45 67'), '+994 99 123 45 67');       // 99 ilə başlayan nömrə
  // eyni adam: formatlı və formatsız nömrə eyni açar verir
  assert.strictEqual(C.phoneKey(F('055 123 45 67')), C.phoneKey('0551234567'));
});

console.log('\nHamısı düzgündür: ' + n + ' yoxlama');
