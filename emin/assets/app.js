'use strict';
// My Finance™ — Kassa, Nisyə Dəftəri və Borclar
const APP_VERSION = '3.1.3 Rev 035';
const APP_NAME = 'My Finance™';
const hasNative = typeof window.Android !== 'undefined';
const C = window.MF;
const pad = C.pad;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nowHm = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };

// ---------- dil: Azərbaycan, Rus, Türk, İngilis ----------
const LANGS = [['az', 'Azərbaycan dili', '🇦🇿'], ['ru', 'Русский', '🇷🇺'], ['tr', 'Türkçe', '🇹🇷'], ['en', 'English', '🇬🇧']];
let lang = 'az';
try { lang = localStorage.getItem('mfLang') || 'az'; } catch (e) {}
if (!LANGS.some(l => l[0] === lang)) lang = 'az';
// L('Azərbaycanca mətn {0}', dəyər) — seçilən dildə
function L(az, ...a) {
  const d = lang !== 'az' && window.I18N && I18N[lang];
  const s = (d && d[az]) || az;
  return a.length ? s.replace(/\{(\d)\}/g, (m, i) => a[+i] != null ? a[+i] : '') : s;
}
const MONTHS = () => I18N.months[lang] || I18N.months.az;
const WDAYS = () => I18N.wdays[lang] || I18N.wdays.az;
const fmtDate = d => { if (!d) return ''; const [y, m, dd] = d.split('-'); return +dd + ' ' + MONTHS()[+m - 1] + ' ' + y; };
const fmtShort = d => { if (!d) return ''; const [, m, dd] = d.split('-'); return dd + '.' + m; };
const fmtDay = d => { const x = new Date(d + 'T12:00:00'); return WDAYS()[x.getDay()] + ', ' + x.getDate() + ' ' + MONTHS()[x.getMonth()]; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => String(n || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
const pv = id => C.fmtPhone(val(id)); // telefon xanası: yalnız +994 yazılıbsa boş sayılır
const fold = s => C.norm(s).replace(/ə/g, 'e').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ı/g, 'i');
const moneyFmt = q => money(q);
function money(q) {
  const neg = q < 0; q = Math.abs(Math.round(q || 0));
  const m = Math.floor(q / 100), c = q % 100;
  return (neg ? '−' : '') + String(m).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + pad(c) + ' ₼';
}
const amountInput = q => q ? String(q / 100).replace('.', ',') : '';
const waNum = phone => { let n = String(phone || '').replace(/\D/g, ''); if (n.startsWith('00')) n = n.slice(2); else if (n.startsWith('0')) n = '994' + n.slice(1); else if (n.length === 9) n = '994' + n; return n; };
function toast(m) { if (hasNative) Android.toast(m); else console.log(m); }
const openUrl = url => { window.location.href = url; };

// ---------- məlumatlar (telefonun yaddaşında, oflayn) ----------
const DEFAULT_TAGS = ['Daimi', 'Qonşu', 'Topdan', 'Riskli'];
const LISTS = C.LISTS; // devs = Google bazasına qoşulu cihazlar
let db = { mf: 1, customers: [], ops: [], recs: [], trash: [], debts: [], devs: [], removed: {}, cfg: { u: 0, shop: { name: '', address: '', phone: '', logo: '' }, req: '', tags: DEFAULT_TAGS.slice() } };
function fixDb() {
  for (const k of LISTS) if (!Array.isArray(db[k])) db[k] = [];
  if (!db.removed || typeof db.removed !== 'object') db.removed = {};
  db.cfg = Object.assign({ u: 0, req: '', tags: DEFAULT_TAGS.slice() }, db.cfg || {});
  db.cfg.shop = Object.assign({ name: '', address: '', phone: '', logo: '' }, db.cfg.shop || {});
  if (!Array.isArray(db.cfg.tags)) db.cfg.tags = DEFAULT_TAGS.slice();
  db.mf = 1;
}
let freshInstall = false; // telefonda heç bir məlumat yox idi (yeni quraşdırma)
let loadBroken = false; // fayl oxunmadısa, üstünə boş məlumat yazılmasın
function load() {
  let raw = '';
  try { raw = hasNative ? Android.load() : (localStorage.getItem('myFinance') || ''); } catch (e) {}
  if (raw === '!BROKEN') { raw = ''; loadBroken = true; } // fayl var, amma oxunmur — üstünə yazılmır
  else if (!raw) freshInstall = true;
  if (raw) {
    try {
      const d = JSON.parse(raw);
      if (d && d.mf) db = d;
      else if (hasNative && Android.archiveOld) Android.archiveOld(); // köhnə Hesabatın faylı ayrıca saxlanılır
    } catch (e) { loadBroken = true; alert(L('Məlumat oxunmadı: {0}', e.message)); }
  }
  fixDb();
  noteU(db);
  if (loadBroken) return;
  if (purgeTrash()) startChanged = true;
  if (markJobCosts()) startChanged = true;
  importOldDebts();
}
let startChanged = false;
// əvvəl «Yeni müştəri»də yazılmış «Əlavə xərc» (qeydi müştərinin adı) — bir dəfə iş xərci kimi işarələnir: gəlirdən çıxılır
function markJobCosts() {
  const cats = ['Əlavə xərc', 'Доп. расход', 'Ek gider', 'Extra expense'], low = t => String(t || '').trim().toLowerCase();
  let n = 0;
  for (const o of db.ops) {
    if (o.kind !== 'out' || o.job || o.rec || !cats.includes(o.cat)) continue;
    const c = db.customers.find(x => low(x.name) === low(o.note)); if (!c) continue;
    Object.assign(touch(o), { job: 1, cid: c.id }); n++;
  }
  return n > 0;
}
// köhnə Emin Hesabatda yazılan borclar (verdiyim / aldığım) bir dəfə avtomatik köçürülür
function importOldDebts() {
  if (db.cfg.oldDebts || !hasNative || !Android.loadOld) return;
  let old = null;
  try { const s = Android.loadOld(); if (s) old = JSON.parse(s); } catch (e) { old = null; }
  db.cfg.oldDebts = 1;
  if (!old) return save();
  const r = C.migrateOld(old);
  let n = 0;
  for (const d of r.debts) if (!db.debts.some(x => x.id === d.id) && !db.removed[d.id]) { db.debts.push(d); n++; }
  for (const o of r.ops) if (!db.ops.some(x => x.id === o.id) && !db.removed[o.id]) db.ops.push(o);
  save();
  if (n) setTimeout(() => toast(L('Köhnə proqramdan {0} borc köçürüldü', n)), 600);
}
function save() {
  if (state.decoy) return; // gizli PIN ilə açılıb: heç nə yazılmır
  if (loadBroken) return toast(L('Yadda saxlanmadı!'));
  const json = JSON.stringify(db);
  let ok = true;
  try { ok = hasNative ? Android.save(json) : (localStorage.setItem('myFinance', json), true); } catch (e) { ok = false; }
  if (!ok) toast(L('Yadda saxlanmadı!'));
  markDirty();
  pushNative();
  scheduleSync();
}
// qeydin vaxt damğası: cihaz saatı geridə olsa da, bazadakı ən yenidən sonra gəlir (sinxronda köhnə dəyişiklik yenini əzməsin)
let lastU = 0;
const nextU = () => (lastU = Math.max(Date.now(), lastU + 1));
const noteU = d => { lastU = Math.max(lastU, C.maxU(d)); return d; };
const touch = r => { r.u = nextU(); return r; };
const cust = id => db.customers.find(c => c.id === id);
const cname = id => (cust(id) || {}).name || '';
const opCust = o => cname(o.cid) || o.cn || ''; // silinmiş müştərinin adı əməliyyatda qalır
const cstate = id => C.custState(db, id, today());
const debtRec = id => db.debts.find(d => d.id === id);

// ---------- zibil qutusu: 30 gün ----------
const TRASH_DAYS = 30;
function purgeTrash() {
  const lim = Date.now() - TRASH_DAYS * 86400000;
  // əməliyyatın müştərisi və ya borcu həmişəlik silinibsə (nə yerində, nə zibildə), onu qaytarmaq olmur: avtomatik silinir
  const inTrash = (k, id) => db.trash.some(x => x.kind === k && (k === 'cust' ? x.cust.id : x.debt.id) === id);
  const stuck = e => e.kind === 'op' && ((e.op.cid && !db.customers.some(c => c.id === e.op.cid) && !inTrash('cust', e.op.cid)) || (e.op.did && !db.debts.some(d => d.id === e.op.did) && !inTrash('debt', e.op.did)));
  const old = db.trash.filter(e => e.at < lim || stuck(e));
  if (!old.length) return false;
  for (const e of old) db.removed[e.id] = Date.now();
  const gone = new Set(old.map(e => e.id));
  db.trash = db.trash.filter(e => !gone.has(e.id));
  return true;
}
function trashOp(o) {
  const t = Date.now(), jobs = (jl().kids.get(o.id) || []).slice(); // işin xərci də onunla gedir
  for (const j of [o, ...jobs]) db.removed[j.id] = t;
  db.ops = db.ops.filter(x => x.id !== o.id && !jobs.includes(x));
  db.trash.unshift(touch({ id: uid(), at: t, kind: 'op', op: o, ops: jobs }));
}
// müştəri silinəndə onun nisyə və ödənişləri kassada və hesabatda qalır (adı əməliyyatın üstündə saxlanılır)
function trashCustomer(c) {
  const t = Date.now();
  for (const o of db.ops) if (o.cid === c.id) { o.cn = c.name; touch(o); }
  db.customers = db.customers.filter(x => x.id !== c.id);
  db.removed[c.id] = t;
  db.trash.unshift(touch({ id: uid(), at: t, kind: 'cust', cust: c, ops: [] }));
}
function trashDebt(d) {
  const ops = db.ops.filter(o => o.did === d.id);
  db.ops = db.ops.filter(o => o.did !== d.id);
  db.debts = db.debts.filter(x => x.id !== d.id);
  const t = Date.now();
  db.removed[d.id] = t;
  for (const o of ops) db.removed[o.id] = t;
  db.trash.unshift(touch({ id: uid(), at: t, kind: 'debt', debt: d, ops }));
}

// ---------- Google ilə sinxron (hər dəyişiklik dərhal göndərilir) ----------
const sync = { pulled: 0, account: '', status: 'idle', msg: '', last: 0, running: false, again: false, queued: null, mode: '', timer: null, dirty: false, ver: 0, sent: -1, sentPending: 0, pending: 0, retry: null, wait: 0 };
try { sync.last = +localStorage.getItem('mfLastSync') || 0; sync.dirty = localStorage.getItem('mfSyncDirty') === '1'; sync.pending = +localStorage.getItem('mfPending') || 0; } catch (e) {}
function markDirty() {
  sync.ver++; sync.pending++;
  try { localStorage.setItem('mfPending', sync.pending); } catch (e) {}
  if (!sync.dirty) { sync.dirty = true; try { localStorage.setItem('mfSyncDirty', '1'); } catch (e) {} }
}
// ---------- ayarların sinxronu: hər ayarın öz vaxtı var, ən son dəyişən qalib gəlir ----------
// shop = vizitkart, req = rekvizitlər, tags = müştəri qrupları, theme, lang, sum = günün sonu saatı,
// secure = ekran şəkli qadağası, bio = barmaq izi, pin = giriş kilidi (PIN/naxış)
// alock = avtomatik kilid (dəqiqə), dpin = gizli PIN, owner = kilid ekranındakı yazı, nhide = bildirişlərdə məbləğ gizli
const CFG_KEYS = C.CFG_KEYS; // birləşdirmə məntiqi calc.js-dədir (testlə yoxlanır)
// device settings (theme, language, lock, reminders…): the computer keeps its own copy under name@pc, so the phone's and the computer's never mix
const CK = k => (C.DEV_CFG.includes(k) && isPc()) ? k + '@pc' : k;
const cfgv = k => db.cfg[CK(k)];
function setCfg(k, v) { k = CK(k); db.cfg[k] = v; db.cfg.t = db.cfg.t || {}; db.cfg.t[k] = nextU(); touch(db.cfg); }
// telefondakı ayarlar (tema, dil, kilid və s.) bazaya yazılır; köhnə versiyadan keçəndə vaxtı 1 olur
function readDeviceCfg() {
  const c = {};
  c.theme = theme; c.lang = lang; c.hide = !!hideNums;
  if (hasNative) {
    try { c.sum = (Android.summaryTime && Android.summaryTime()) || ''; } catch (e) {}
    try { c.due = (Android.dueTime && Android.dueTime()) || '10:00'; } catch (e) {}
    try { c.secure = !!(Android.secureOn && Android.secureOn()); } catch (e) {}
    try { c.bio = !!(Android.bioEnabled && Android.bioEnabled()); } catch (e) {}
    try { const pb = Android.pinBlob && Android.pinBlob(); c.pin = pb ? Object.assign(JSON.parse(pb), { type: lockType() }) : null; } catch (e) {}
  }
  return c;
}
function captureDeviceCfg() {
  db.cfg.t = db.cfg.t || {};
  for (const k of ['shop', 'req', 'tags']) if (db.cfg.t[k] == null) db.cfg.t[k] = db.cfg.u || 0;
  // yeni quraşdırılmış proqramın standart ayarları Google-dakıları üstələməsin (vaxt 0)
  const c = readDeviceCfg(), tt = freshInstall ? 0 : 1;
  let ch = false;
  for (const k0 of Object.keys(c)) { const k = CK(k0); if (db.cfg.t[k] == null) { db.cfg[k] = c[k0]; db.cfg.t[k] = tt; ch = true; } }
  return ch;
}
// bazadakı ayarlar bu telefona tətbiq olunur (yeni telefon / proqram yenidən quraşdırılanda)
function applyCfg() {
  const c = {}, t = {}, t0 = db.cfg.t || {}, d = readDeviceCfg(); // this device's own copy of each setting
  for (const k of C.DEV_CFG) { c[k] = db.cfg[CK(k)]; t[k] = t0[CK(k)]; }
  let redraw = false;
  if (t.theme != null && c.theme && c.theme !== theme) { theme = c.theme; try { localStorage.setItem('mfTheme', theme); } catch (e) {} redraw = true; }
  if (t.lang != null && c.lang && c.lang !== lang && LANGS.some(l => l[0] === c.lang)) { lang = c.lang; try { localStorage.setItem('mfLang', lang); } catch (e) {} if (hasNative && Android.setLang) Android.setLang(lang); redraw = true; }
  if (t.hide != null && !!c.hide !== !!hideNums) { hideNums = !!c.hide; try { localStorage.setItem('mfHide', hideNums ? '1' : '0'); } catch (e) {} redraw = true; }
  if (redraw) applyTheme();
  if (!hasNative) return redraw;
  try {
    if (t.sum != null && (c.sum || '') !== (d.sum || '') && Android.setSummaryTime) Android.setSummaryTime(c.sum || '');
    if (t.due != null && c.due && c.due !== d.due && Android.setDueTime) Android.setDueTime(c.due);
    if (t.secure != null && !!c.secure !== !!d.secure && Android.setSecure) Android.setSecure(!!c.secure);
    if (t.bio != null && !!c.bio !== !!d.bio && Android.setBio && (!c.bio || (Android.bioAvailable && Android.bioAvailable()))) Android.setBio(!!c.bio);
    if (t.pin != null && Android.setPinBlob) {
      const want = c.pin && c.pin.hash ? c.pin.hash : '', have = d.pin && d.pin.hash ? d.pin.hash : '';
      if (want !== have) {
        Android.setPinBlob(want ? JSON.stringify({ salt: c.pin.salt, hash: c.pin.hash, len: c.pin.len }) : '');
        try { if (want) localStorage.setItem('mfLockType', c.pin.type || 'pin'); else localStorage.removeItem('mfLockType'); } catch (e) {}
      } else if (want && c.pin.type && c.pin.type !== lockType()) { try { localStorage.setItem('mfLockType', c.pin.type); } catch (e) {} }
    }
  } catch (e) {}
  return redraw;
}
const savePinCfg = () => { let v = null; try { const pb = hasNative && Android.pinBlob && Android.pinBlob(); if (pb) v = Object.assign(JSON.parse(pb), { type: lockType() }); } catch (e) {} setCfg('pin', v); save(); };
const mergeDb = (a, b) => noteU(C.mergeDb(a, b));
// ---------- Google sinxronu ----------
// link    — ilk qoşulma: Google-dakı hər şey (məlumat + ayarlar) telefona gəlir, sonra birlikdə Google-a yazılır
// push    — əvvəlcə Google-dakı götürülür və telefondakı ilə birləşdirilir (kompüterdə yazılanlar itməsin), sonra tam baza Google-a yüklənir
//           (hər əməliyyatdan sonra avtomatik və «Sinxron et» ilə)
// pull    — yalnız Google-dakını götürüb birləşdirir (kompüterdə/telefonda yazılanlar o birinə gəlsin); fərq varsa, Google-a da yazır
// check   — yalnız müqayisə: Google və telefon eynidirmi (heç nə yükləmir, heç nə dəyişmir)
const needLink = () => { try { return !!(hasNative && Android.needLink && Android.needLink()); } catch (e) { return false; } };
function scheduleSync() {
  if (!sync.account) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(() => runSync('push'), 150);
}
function runSync(kind) {
  kind = kind || 'push';
  if (!sync.account || !hasNative || state.decoy) return;
  if ((kind === 'push' || kind === 'pull') && needLink()) kind = 'link'; // Google-dakı hələ gəlməyib: əvvəlcə onu götür
  if ((kind === 'push' || kind === 'pull') && loadBroken) return; // zədələnmiş/boş baza heç vaxt Google-un üstünə yazılmır
  if (kind === 'pull' && (sync.running || Date.now() - sync.pulled < 20000)) return;
  if (kind !== 'pull') { clearTimeout(sync.timer); clearTimeout(sync.retry); }
  if (sync.running) { if (kind === 'push') sync.again = true; else sync.queued = kind; return; }
  sync.running = true; sync.mode = kind;
  if (kind === 'pull') sync.pulled = Date.now();
  else { sync.status = 'syncing'; refreshSettings(); }
  Android.syncStart();
}
function upload() {
  sync.mode = 'push'; sync.sent = sync.ver; sync.sentPending = sync.pending;
  const json = JSON.stringify(db), pw = encPw();
  if (!pw) return Android.syncUpload(json);
  // Google faylı şifrəlidir: parol yalnız bu cihazdadır, Google-a getmir
  encryptText(json, pw).then(t => Android.syncUpload(t), () => window.onSyncStatus('error', L('Şifrələmə alınmadı')));
}
// ---------- şifrələmə (AES-256, parol PBKDF2 ilə açara çevrilir) ----------
const TE = new TextEncoder(), TD8 = new TextDecoder();
async function encKey(pw, salt) {
  const k = await crypto.subtle.importKey('raw', TE.encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptText(text, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encKey(pw, salt), TE.encode(text)));
  return JSON.stringify({ mfenc: 1, app: 'My Finance', salt: bytesToB64(salt), iv: bytesToB64(iv), data: bytesToB64(ct) });
}
async function decryptText(o, pw) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(o.iv) }, await encKey(pw, b64ToBytes(o.salt)), b64ToBytes(o.data));
  return TD8.decode(pt);
}
const isEnc = t => { if (!t || String(t).trim()[0] !== '{') return null; try { const o = JSON.parse(t); return o && o.mfenc && o.data ? o : null; } catch (e) { return null; } };
const encPw = () => { try { return localStorage.getItem('mfEncPw') || ''; } catch (e) { return ''; } };
const canCrypto = () => !!(window.crypto && crypto.subtle);
// kiçik SHA-256 (gizli PIN-i dərhal yoxlamaq üçün)
function sha256hex(str) {
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const b = TE.encode(str), l = b.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n);
  m.set(b); m[l] = 0x80; const dv = new DataView(m.buffer); dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
  let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64), r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) >>> 0;
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    H = H.map((v, i) => (v + [a, bb, c, d, e, f, g, h][i]) >>> 0);
  }
  return H.map(v => v.toString(16).padStart(8, '0')).join('');
}
function nextSync() {
  if (sync.queued) { const k = sync.queued; sync.queued = null; return runSync(k); }
  if (sync.again) { sync.again = false; return scheduleSync(); }
}
// müqayisə üçün: açarları sıralanmış JSON (eyni məlumat — eyni mətn)
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v);
function brief(d) {
  const x = Object.assign({ customers: [], ops: [], debts: [], recs: [] }, d), td = today();
  const b = C.balances(x, td);
  return { customers: x.customers.length, ops: x.ops.length, debts: x.debts.length, nisye: C.outstanding(x, td).total, cash: b.cash, card: b.card,
    lend: C.parties(x, 'lend', td).reduce((s, g) => s + g.left, 0), borrow: C.parties(x, 'borrow', td).reduce((s, g) => s + g.left, 0) };
}
// fərqin harada olduğu: hansı müştəri, əməliyyat, borc, ayar
function diffDb(a, b) {
  const out = [], LBL = { customers: L('Müştəri'), ops: L('Əməliyyat'), debts: L('Borc'), recs: L('Sabit xərc'), trash: L('Zibil qutusu') };
  const nm = (k, r) => k === 'customers' ? r.name : k === 'ops' ? opTitle(r) + ' ' + money(r.amount) + ' (' + fmtShort(r.date) + ')' : k === 'debts' ? r.name + ' ' + money(r.amount) : k === 'recs' ? r.name : (r.kind || '');
  const few = (k, list) => list.slice(0, 3).map(r => nm(k, r)).join(', ') + (list.length > 3 ? ' …' : '');
  for (const k of Object.keys(LBL)) {
    const A = new Map((a[k] || []).map(r => [r.id, r])), B = new Map((b[k] || []).map(r => [r.id, r]));
    const onlyA = [...A.values()].filter(r => !B.has(r.id)), onlyB = [...B.values()].filter(r => !A.has(r.id));
    const ch = [...A.values()].filter(r => B.has(r.id) && canon(r) !== canon(B.get(r.id)));
    if (onlyA.length) out.push(L('{0} — yalnız telefonda {1}: {2}', LBL[k], onlyA.length, few(k, onlyA)));
    if (onlyB.length) out.push(L('{0} — yalnız Google-da {1}: {2}', LBL[k], onlyB.length, few(k, onlyB)));
    if (ch.length) out.push(L('{0} — fərqli {1}: {2}', LBL[k], ch.length, few(k, ch)));
  }
  const cfgD = CFG_KEYS.filter(k => canon((a.cfg || {})[k]) !== canon((b.cfg || {})[k]));
  if (cfgD.length) out.push(L('Ayarlar fərqlidir: {0}', cfgD.join(', ')));
  return out;
}
function setSynced() {
  sync.dirty = false; sync.pending = 0; sync.last = Date.now(); sync.status = 'ok'; sync.msg = '';
  try { localStorage.setItem('mfSyncDirty', '0'); localStorage.setItem('mfPending', '0'); localStorage.setItem('mfLastSync', sync.last); } catch (e) {}
}
// Google-dakı fayl şifrəlidirsə, əvvəlcə açılır; parol yoxdursa və ya səhvdirsə, heç nə yazılmır (üstünə də yazılmır)
function encFail(msg) {
  const chk = sync.mode === 'check';
  sync.running = false; sync.status = 'error'; sync.msg = msg; sync.encNeed = true;
  if (chk) toast(msg);
  refreshSettings();
}
window.onSyncRemote = function (text) {
  if (state.decoy) { sync.running = false; return; }
  const o = isEnc(text);
  if (!o) return syncRemote(text);
  const pw = encPw();
  if (!pw || !canCrypto()) return encFail(L('Google-dakı fayl şifrəlidir — Ayarlar → Təhlükəsizlik → «Google faylının şifrəsi» bölməsində parolu daxil edin'));
  decryptText(o, pw).then(t => { sync.encNeed = false; syncRemote(t); }, () => encFail(L('Google faylının parolu səhvdir — Ayarlar → Təhlükəsizlik → «Google faylının şifrəsi»')));
};
function syncRemote(text) {
  let remote = null;
  if (text) { try { remote = JSON.parse(text); } catch (e) { remote = null; } }
  if (remote && !remote.mf) remote = null;
  const mode = sync.mode;
  if (remote && mode !== 'check' && processDevices(remote)) return; // bu cihaz başqa cihazdan ayrılıb / silinib
  if (mode === 'check') {
    state.checkResult = remote ? { same: canon(db) === canon(remote), a: brief(db), b: brief(remote), diff: diffDb(db, remote) } : { none: true };
    sync.running = false; sync.status = sync.dirty ? 'idle' : 'ok';
    refreshSettings(); return nextSync();
  }
  if (mode === 'link') {
    if (remote) {
      // məlumatlar birləşir (heç nə itmir), ayarlar isə tam Google-dakı kimi olur
      const local = db;
      db = mergeDb(remote, local);
      db.cfg = Object.assign({}, remote.cfg || local.cfg, { oldDebts: (remote.cfg && remote.cfg.oldDebts) || local.cfg.oldDebts ? 1 : 0 });
      fixDb(); loadBroken = false; applyCfg(); touchDevice();
      try { Android.save(JSON.stringify(db)); } catch (e) {}
      markDirty(); pushNative();
      if (!state.sheet) render();
      toast(L('Google-dakı məlumat və ayarlar telefona yükləndi'));
    }
    else touchDevice();
    try { Android.linkDone(); } catch (e) {}
    return upload(); // birləşmiş tam baza Google-a
  }
  // push / pull: o biri cihazda (telefon / kompüter) yazılanlar buradakı ilə birləşir — heç nə itmir
  if (remote) {
    const merged = mergeDb(db, remote);
    if (canon(merged) !== canon(db)) {
      db = merged; fixDb(); applyCfg();
      try { Android.save(JSON.stringify(db)); } catch (e) {}
      pushNative();
      if (!state.sheet && !state.confirm && !state.pin) render();
    }
    if (mode === 'pull' && canon(db) === canon(remote)) {
      sync.running = false;
      if (sync.status !== 'syncing') sync.status = sync.dirty ? 'idle' : 'ok';
      refreshSettings(); return nextSync();
    }
  }
  if (touchDevice()) { try { Android.save(JSON.stringify(db)); } catch (e) {} }
  upload();
}
window.onPull = function () { if (sync.account && !state.pin) runSync(sync.dirty ? 'push' : 'pull'); };
window.onSyncStatus = function (st, msg) {
  const mode = sync.mode;
  // arxa planda yoxlama alınmadısa (internet yoxdur və s.), heç nə göstərilmir — növbəti dəfə yenə yoxlanır
  if (mode === 'pull' && st === 'error') { sync.running = false; return nextSync(); }
  sync.running = false; sync.status = st; sync.msg = msg || '';
  if (st === 'ok' && mode === 'push') {
    sync.last = Date.now(); sync.wait = 0;
    sync.pending = Math.max(0, sync.pending - (sync.sentPending || 0));
    if (sync.sent === sync.ver) { sync.dirty = false; sync.pending = 0; }
    try { localStorage.setItem('mfLastSync', sync.last); localStorage.setItem('mfSyncDirty', sync.dirty ? '1' : '0'); localStorage.setItem('mfPending', sync.pending); } catch (e) {}
  }
  if (st === 'error' && mode !== 'push' && mode !== 'link') toast(L('xəta: {0}', sync.msg));
  refreshSettings();
  if (sync.queued || sync.again) return nextSync();
  if (st === 'ok' && sync.dirty) return scheduleSync();
  if (st === 'error' && (sync.dirty || needLink())) {
    sync.wait = Math.min(sync.wait ? sync.wait * 2 : 15000, 300000);
    clearTimeout(sync.retry); sync.retry = setTimeout(() => runSync('push'), sync.wait);
  }
};
window.onAppPause = function () { if (sync.account && (sync.dirty || needLink())) runSync('push'); };
window.onOnline = function () { if (sync.account && (sync.dirty || needLink() || sync.status === 'error')) { sync.wait = 0; runSync('push'); } };
// ---------- qoşulu cihazlar: siyahı, yeni cihaz xəbəri, uzaqdan ayırmaq / silmək ----------
const myDev = (() => { let id = ''; try { id = localStorage.getItem('mfDev') || ''; if (!id) { id = 'd' + uid(); localStorage.setItem('mfDev', id); } } catch (e) { id = 'd' + uid(); } return id; })();
const isPc = () => { try { return !!(hasNative && Android.isPc && Android.isPc()) || /Electron\//.test(navigator.userAgent); } catch (e) { return false; } };
// computer only: «small window by the clock» — the app opens phone-sized next to the clock and looks like the phone app
let pcMini = (() => { try { return !!(hasNative && Android.pcMini && Android.pcMini()); } catch (e) { return false; } })();
const pcWide = () => isPc() && (!pcMini || innerWidth >= 900); // small-window mode only while the window really is small
const devName = () => { try { return (hasNative && Android.deviceName && Android.deviceName()) || (isPc() ? 'PC' : 'Android'); } catch (e) { return isPc() ? 'PC' : 'Android'; } };
const lsNum = k => { try { return +localStorage.getItem(k) || 0; } catch (e) { return 0; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
/** Bu cihazın sətri bazada (ad, növ, son görünmə); dəyişibsə true. */
function touchDevice() {
  if (!sync.account || state.decoy) return false;
  const now = Date.now(), nm = devName(), k = isPc() ? 'pc' : 'phone';
  let d = db.devs.find(x => x.id === myDev);
  if (d && d.cmd && (d.ct || 0) > lsNum('mfCmdDone')) return false; // gözləyən əmr var: processDevices icra edir
  if (d && d.n === nm && d.k === k && !d.cmd && now - (d.l || 0) < 6 * 3600000) return false;
  if (!d) { d = { id: myDev, f: now }; db.devs.push(d); }
  Object.assign(d, { n: nm, k, l: now, cmd: '', ct: 0 }); touch(d);
  return true;
}
/** Google-dan gələn bazaya baxır: bu cihaza əmr varsa icra edir (true qaytarır), yeni cihaz varsa xəbər verir. */
function processDevices(remote) {
  const me = (remote.devs || []).find(x => x.id === myDev);
  if (me && me.cmd && (me.ct || 0) > lsNum('mfCmdDone')) { lsSet('mfCmdDone', me.ct); remoteCmd(me.cmd); return true; }
  let known = null; try { known = JSON.parse(localStorage.getItem('mfKnownDevs') || 'null'); } catch (e) {}
  const others = (remote.devs || []).filter(x => x.id !== myDev && !x.cmd);
  if (Array.isArray(known)) for (const d of others) if (!known.includes(d.id)) {
    const t = L('Yeni cihaz qoşuldu: {0}', d.n || '?');
    toast(t); try { if (Android.notifyNow) Android.notifyNow(APP_NAME, t); } catch (e) {}
  }
  lsSet('mfKnownDevs', JSON.stringify([...new Set((known || []).concat(others.map(x => x.id)))]));
  return false;
}
function remoteCmd(cmd) {
  try { Android.syncUnlink(); } catch (e) {}
  clearTimeout(sync.timer); clearTimeout(sync.retry);
  Object.assign(sync, { account: '', status: 'idle', running: false, again: false, queued: null, encNeed: false });
  if (cmd === 'wipe') {
    db = { mf: 1 }; fixDb();
    try { Android.save(JSON.stringify(db)); } catch (e) {}
    try { ['mfSyncDirty', 'mfPending', 'mfLastSync', 'mfKnownDevs', 'mfPhoneBackup'].forEach(k => localStorage.removeItem(k)); } catch (e) {}
    sync.dirty = false; sync.pending = 0; sync.last = 0;
  }
  const t = cmd === 'wipe' ? L('Bu cihazdakı məlumatlar başqa cihazdan silindi və Google hesabından ayrıldı') : L('Bu cihaz başqa cihazdan Google hesabından ayrıldı');
  state.sheet = null; state.confirm = null; state.pages = []; state.tab = 'home';
  if (!state.pin) render();
  toast(t); try { if (Android.notifyNow) Android.notifyNow(APP_NAME, t); } catch (e) {}
}
window.onSyncLinked = function (name) { sync.account = name; sync.status = 'idle'; toast(L('Google hesabı qoşuldu')); render(); runSync('link'); };
let openedDay = today();
const bkName = () => ({ az: 'MyFinance-ehtiyat', ru: 'MyFinance-rezerv', tr: 'MyFinance-yedek', en: 'MyFinance-backup' })[lang] || 'MyFinance-ehtiyat';
// proqram bağlıykən dəyişikliklər arxa planda Google-a gedibsə, sayğac düz göstərsin
function queueCheck() {
  if (!hasNative || !Android.queueState || !sync.dirty || loadBroken) return;
  try {
    const q = JSON.parse(Android.queueState() || '{}');
    if (q.pending === false && q.last) { sync.dirty = false; sync.pending = 0; sync.last = q.last; try { localStorage.setItem('mfSyncDirty', '0'); localStorage.setItem('mfPending', '0'); localStorage.setItem('mfLastSync', q.last); } catch (e) {} }
  } catch (e) {}
}
// ayda bir dəfə tam yedək telefonun «Download/MyFinance» qovluğuna da yazılır
function phoneBackup(force) {
  if (!hasNative || !Android.saveToDownloads || loadBroken) return false;
  let last = 0; try { last = +localStorage.getItem('mfPhoneBackup') || 0; } catch (e) {}
  if (!force && Date.now() - last < 30 * 86400000) return false;
  const ok = Android.saveToDownloads(JSON.stringify(db), bkName() + '-' + today() + '.json');
  if (ok) { try { localStorage.setItem('mfPhoneBackup', Date.now()); } catch (e) {} }
  return ok;
}
window.onAppResume = function () {
  if (alockDue()) return lockApp(); // uzun müddət toxunulmayıb: avtomatik kilid
  lsSet('mfLastOpen', Date.now());
  queueCheck(); phoneBackup();
  if (setPage() && !state.sheet && !state.confirm) render(); // bildiriş icazəsi və s. yenidən yoxlanır
  if (touchDevice()) save();
  if (purgeTrash()) save();
  pushNative();
  if (openedDay !== today()) { openedDay = today(); state.kday = today(); if (!state.sheet) render(); }
  if (!sync.account && hasNative && Android.syncLinked) { sync.account = Android.syncLinked(); if (sync.account) { render(); return runSync('push'); } }
  if (sync.account && (sync.dirty || needLink())) runSync('push');
  else if (sync.account) runSync('pull');
};
const setPage = () => topPage() && ['settings', 'sync', 'security', 'devs'].includes(topPage().kind);
function refreshSettings() { if (setPage() && !state.sheet && !state.confirm && !state.pin) render(); }

// ---------- telefona: bildirişlər, vidcet, günün sonu ----------
function pushNative() {
  if (!hasNative || state.decoy) return;
  const td = today(), f = C.flow(db, td, td), B = C.balances(db, td);
  const money = v => cfgv('nhide') ? '•••' : moneyFmt(v); // bildirişlərdə məbləğ gizli (Ayarlar → Təhlükəsizlik)
  try {
    if (Android.setWidget) Android.setWidget(td, L('Bu günkü gəlir'), money(f.income), money(0));
    if (Android.updateShortcuts) Android.updateShortcuts(L('Bu gün gəlir: {0}', money(f.income)), L('Bu gün xərc: {0}', money(f.expense)), '');
    if (Android.setSummary) Android.setSummary(td, L('Günün sonu: kassanı yekunlaşdırın'),
      L('Gəlir: {0} · Xərc: {1} · Kassada nağd: {2} · Kartda: {3}', money(f.income), money(f.expense), money(B.cash), money(B.card)) + (f.nisye ? ' · ' + L('Yeni nisyə: {0}', money(f.nisye)) : ''),
      L('Bu gün heç nə yazılmayıb · Kassada nağd: {0} · Kartda: {1}', money(B.cash), money(B.card)));
    if (Android.setDueList) {
      // ödəmə gününə 3 gün qalmış hər gün xatırladılır
      const items = [];
      for (const c of db.customers) {
        const s = C.custState(db, c.id, td);
        if (s.debt > 0 && s.due) items.push({ d: C.addDays(s.due, -3), due: s.due, line: L('{0} — nisyə {1} · ödəmə günü {2}', c.name, money(s.debt), fmtDate(s.due)) });
      }
      for (const g of C.parties(db, 'lend', td)) if (g.left > 0 && g.due) items.push({ d: C.addDays(g.due, -3), due: g.due, line: L('{0} — verdiyim borc {1} · qaytarma günü {2}', g.name, money(g.left), fmtDate(g.due)) });
      for (const g of C.parties(db, 'borrow', td)) if (g.left > 0 && g.due) items.push({ d: C.addDays(g.due, -3), due: g.due, line: L('{0} — aldığım borc {1} · qaytarma günü {2}', g.name, money(g.left), fmtDate(g.due)) });
      for (const r of db.recs) {
        for (const m of [td.slice(0, 7), C.addMonths(td.slice(0, 7) + '-01', 1).slice(0, 7)]) {
          if (C.recPaid(db, r, m)) continue;
          const d = C.recDate(r, m);
          items.push({ d: C.addDays(d, -3), due: d, u: C.addDays(C.addMonths(m + '-01', 1), -1), line: L('{0} — {1} · ödəmə günü {2}', r.name, money(r.amount), fmtDate(d)) });
        }
      }
      items.sort((a, b) => a.d.localeCompare(b.d));
      // gün sayı bildiriş gələn gün telefonda hesablanır (proqram açılmasa da düz olur)
      Android.setDueList(JSON.stringify({ title: L('{0}: ödəmə xatırlatması', APP_NAME), more: L('{0} ödəmə xatırlatması', '{0}'),
        soon: L('{0} gün qalıb', '{0}'), today: L('bu gün ödəmə günüdür'), late: L('{0} gün gecikir', '{0}'), items }));
    }
  } catch (e) {}
}

// ---------- tema ----------
// Selectable looks: Green Box (built from the user's green sample) and Gold Lion; each has light/dark mode.
const THEMES = ['light', 'dark', 'lion', 'lion-dark'];
const THEME_STYLE = { light: 'green', dark: 'green', lion: 'lion', 'lion-dark': 'lion' };
const THEME_BY = { green: { light: 'light', dark: 'dark' }, lion: { light: 'lion', dark: 'lion-dark' } };
const STYLE_NAMES = { green: 'Green Box', lion: 'Gold Lion' };
const isDarkTheme = t => t === 'dark' || t === 'lion-dark';
const themeLabel = t => L(STYLE_NAMES[THEME_STYLE[t]]) + ' · ' + L(isDarkTheme(t) ? 'Qaranlıq' : 'İşıqlı');
const isVio = () => THEME_STYLE[theme] === 'violet';
// the golden lion look is built on the violet glass layout (html gets both classes "vio" and "lion"); lion.css recolours it
const isLion = () => THEME_STYLE[theme] === 'lion';
const isGlass = () => isVio() || isLion();
let theme = 'light';
try { theme = localStorage.getItem('mfTheme') || 'light'; } catch (e) {}
let hideNums = false; // göz düyməsi: məbləğlər ••• kimi gizlənir
try { hideNums = localStorage.getItem('mfHide') === '1'; } catch (e) {}
function applyTheme() {
  if (theme === 'purple' || theme === 'violet') theme = 'light'; else if (theme === 'violet-dark') theme = 'dark'; // the removed violet look falls back to green
  if (theme === 'gold-light') theme = 'lion'; else if (theme === 'gold') theme = 'lion-dark'; // the removed premium gold look moves to Gold Lion
  if (!THEMES.includes(theme)) theme = 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle('vio', isGlass());
  document.documentElement.classList.toggle('lion', isLion());
  document.documentElement.classList.toggle('hidenum', hideNums);
  document.documentElement.lang = lang;
  if (!hasNative) return;
  // Keep native system bars in sync with the selected palette.
  if (isLion() && Android.setBars) Android.setBars(theme === 'lion' ? '#6B5226' : '#0B0907', theme === 'lion' ? '#F6EEDD' : '#0B0907', theme === 'lion' ? '#F6EEDD' : '#0B0907', theme !== 'lion');
  else if (isVio() && Android.setBars) Android.setBars(theme === 'violet' ? '#1E0F4E' : '#0F0828', theme === 'violet' ? '#EAE2F8' : '#0C0722', theme === 'violet' ? '#EAE2F8' : '#0C0722', theme !== 'violet');
  else if (Android.setDarkBars) Android.setDarkBars(isDarkTheme(theme));
}
applyTheme();

// ---------- vəziyyət ----------
const state = { trashSel: new Set(), tab: 'home', pages: [], sheet: null, confirm: null, pin: null, kday: today(), seg: 'active', tag: '', sent: {}, side: 'lend', checkResult: null };
const topPage = () => state.pages[state.pages.length - 1];
const app = document.getElementById('app');
// ---------- 3D ikonlar: mətndəki emoji-lər hər cihazda eyni görünən 3D şəkillərlə əvəz olunur (emo/ qovluğu) ----------
const EMO_RE = /([🌐🌓🎉🏪🏷👤💬💳💵💻📄📅📇📈📊📌📍📝📞📤📥📱📵🔄🔍🔐🔑🔒🔔🔕🔗🔢🔴🕒🕶🖥🖼🗂🗑😊🛠🛡🤝↩⏰⏱⏳☁☝♻⚠⛓✅✍✏⬆⬇])\uFE0F?/gu;
function emojify(root) {
  const skip = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1, TITLE: 1 };
  const has = new RegExp(EMO_RE.source, 'u');
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (!n.parentNode || skip[n.parentNode.nodeName] || !has.test(n.nodeValue)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const list = []; while (w.nextNode()) list.push(w.currentNode);
  for (const t of list) {
    EMO_RE.lastIndex = 0;
    const f = document.createDocumentFragment(), s = t.nodeValue; let i = 0, m;
    while ((m = EMO_RE.exec(s))) {
      if (m.index > i) f.appendChild(document.createTextNode(s.slice(i, m.index)));
      const img = document.createElement('img'); img.className = 'emo'; img.alt = m[0]; img.draggable = false;
      img.src = 'emo/' + m[1].codePointAt(0).toString(16) + '.webp';
      f.appendChild(img); i = m.index + m[0].length;
    }
    if (i < s.length) f.appendChild(document.createTextNode(s.slice(i)));
    t.parentNode.replaceChild(f, t);
  }
  EMO_RE.lastIndex = 0;
}
new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') { if (m.target.parentNode) emojify(m.target.parentNode); } else for (const n of m.addedNodes) { if (n.nodeType === 1) emojify(n); else if (n.nodeType === 3 && n.parentNode) emojify(n.parentNode); } } })
  .observe(document.body, { childList: true, subtree: true, characterData: true });
emojify(document.body);

const I = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M21 3l-7 7"/><path d="M8 21H3v-5"/><path d="M3 21l7-7"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><path d="M18 9l-6 6M12 9l6 6"/></svg>',
  finger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 11v4M8 12a4 4 0 0 1 8 0v3M5 13a7 7 0 0 1 14 0M9 18a3 3 0 0 0 6 0"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>'
};

// ---------- köməkçilər ----------
const KIND = {
  in: { t: 'Gəlir', ic: '⬇', bg: 'var(--pay-soft)', col: 'var(--pay)', sign: '+', cls: 'pay' },
  out: { t: 'Xərc', ic: '⬆', bg: 'var(--exp-soft)', col: 'var(--exp)', sign: '−', cls: 'exp' },
  nisye: { t: 'Nisyə', ic: '📝', bg: 'var(--debt-soft)', col: 'var(--debt)', sign: '', cls: 'debt' },
  pay: { t: 'Nisyədən ödəniş', ic: '💵', bg: 'var(--pay-soft)', col: 'var(--pay)', sign: '+', cls: 'pay' },
  bin: { t: 'Borc aldım', ic: '📥', bg: 'var(--exp-soft)', col: 'var(--exp)', sign: '', cls: 'zero' },
  brep: { t: 'Borcu qaytardım', ic: '📤', bg: 'var(--exp-soft)', col: 'var(--exp)', sign: '', cls: 'zero' },
  lout: { t: 'Borc verdim', ic: '🤝', bg: 'var(--amber-soft)', col: 'var(--amber)', sign: '', cls: 'zero' },
  lback: { t: 'Borc qaytarıldı', ic: '↩️', bg: 'var(--amber-soft)', col: 'var(--amber)', sign: '', cls: 'zero' }
};
const noMethod = k => ['nisye', 'lout', 'lback', 'bin', 'brep'].includes(k); // borclar kassaya düşmür: nağd/kart yoxdur
const methodTxt = o => noMethod(o.kind) ? '' : (o.method === 'card' ? '💳 ' + L('Kart') : '💵 ' + L('Nağd'));
const sortDesc = list => list.slice().sort((a, b) => C.byWhen(b, a));
// borc qeydləri kassa siyahılarında da görünsün (verdim / aldım)
const debtOps = () => db.debts.map(d => ({ id: 'D' + d.id, kind: d.side === 'lend' ? 'lout' : 'bin', did: d.id, amount: d.amount, date: d.date, time: d.time, method: d.method, note: d.note, c: d.c || 0 }));
const allOps = () => db.ops.concat(debtOps());
// müştəri işinin əlavə xərci gəlirin/nisyənin öz sətrində göstərilir, ayrı sətir olmur (hesablama dəyişmir)
let _jl = null, _jlOps = null, _jlKey = '';
function jl() { const k = db.ops.length + ':' + lastU; if (_jlOps !== db.ops || k !== _jlKey) { _jl = C.jobLinks(db); _jlOps = db.ops; _jlKey = k; } return _jl; }
const viewOps = () => db.ops.filter(o => !jl().child.has(o.id)).concat(debtOps());
function kidsTxt(o) {
  const ks = jl().kids.get(o.id); if (!ks) return '';
  return ks.map(k => L('əlavə xərc') + ' −' + money(k.amount) + (k.why ? ' (' + k.why + ')' : '')).join(' · ');
}
function netTxt(o) {
  const ks = o.kind === 'in' && jl().kids.get(o.id); if (!ks) return '';
  return L('xalis') + ' ' + money(o.amount - ks.reduce((s, k) => s + k.amount, 0));
}
const kidsLine = o => { const t = kidsTxt(o); return t ? `<div class="s extsm">↳ ${esc(t)}</div>` : ''; };
const histWhat = o => [o.src, o.note].filter(x => x && x !== L('Görülən iş') && x !== cname(o.cid)).join(' · ');
function opTitle(o) {
  if (o.kind === 'nisye' || o.kind === 'pay') return L(KIND[o.kind].t) + ' · ' + (opCust(o) || '—');
  if (o.did) return L(KIND[o.kind].t) + ' · ' + ((debtRec(o.did) || {}).name || '—');
  if (o.kind === 'out' && o.rec) return (db.recs.find(r => r.id === o.rec) || {}).name || o.cat || o.note || L('Sabit xərc');
  if (o.kind === 'in') { const cn = o.cid ? opCust(o) : ''; return [o.src, cn && cn !== o.src ? cn : ''].filter(Boolean).join(' · ') || o.note || L('Gəlir'); }
  if (o.kind === 'out') return o.cat ? o.cat + (o.note ? ' — ' + o.note : '') : (o.note || L('Xərc'));
  return o.note || L(KIND[o.kind].t);
}
function opRow(o, showDate) {
  const k = KIND[o.kind];
  const extra = o.kind === 'in' && o.src && o.note ? o.note : (o.kind === 'nisye' || o.kind === 'pay' || (o.kind === 'out' && o.rec)) && o.note ? o.note : '';
  const sub = [showDate ? fmtDate(o.date) : '', o.time, methodTxt(o), extra, kidsTxt(o), netTxt(o), o.kind === 'out' && o.rec ? L('sabit xərc') : '', ['lout', 'lback', 'bin', 'brep'].includes(o.kind) ? L('hesaba qatılmır') : ''].filter(Boolean).join(' · ');
  return `<button class="row" data-a="${o.id[0] === 'D' && o.did && (o.kind === 'lout' || o.kind === 'bin') ? 'openDebt' : 'editOp'}" data-v="${o.id}" data-s="${esc(fold([opTitle(o), o.note, o.src, o.cat, sub, money(o.amount), String(o.amount / 100).replace('.', ','), o.date].join(' ')))}" data-k="${o.kind}" data-m="${noMethod(o.kind) ? '' : (o.method || 'cash')}">
    <span class="ic" style="background:${k.bg};color:${k.col};font-size:19px">${k.ic}</span>
    <div class="grow"><div class="t">${esc(opTitle(o))}</div><div class="s">${esc(sub)}</div></div>
    <div class="amt num ${k.cls}">${k.sign}${money(o.amount)}</div></button>`;
}
const kv = (l, v, cls) => `<div class="kv"><span>${l}</span><b class="num ${cls || ''}">${v}</b></div>`;
function pageHead(title, extra) {
  return `<header><button data-a="back">${I.back}</button><h1>${esc(title)}</h1>${extra || ''}</header>`;
}
const AGE = ['', 'age1', 'age2', 'age3'];
function lateTxt(s) {
  if (!(s.debt > 0) || !s.due) return '';
  if (s.overdue) return L('{0} gün gecikir', s.overdue);
  if (s.dueToday) return L('bu gün ödəmə günü');
  return '';
}
function partyDue(g) {
  if (!(g.left > 0)) return L('Bağlanıb ✓');
  if (!g.due) return L('Qaytarma günü yoxdur');
  if (g.overdue) return L('{0} gün gecikir', g.overdue);
  if (g.daysLeft === 0) return L('bu gün qaytarma günüdür');
  return L('{0} · {1} gün qalıb', fmtDate(g.due), g.daysLeft);
}
// standart qrup adları seçilən dildə göstərilir
const tagName = t => DEFAULT_TAGS.includes(t) ? L(t) : t;

// ---------- ANA EKRAN ----------
function dueCustomers() {
  const td = today();
  return db.customers.map(c => ({ c, s: C.custState(db, c.id, td) })).filter(x => x.s.isDue).sort((a, b) => b.s.overdue - a.s.overdue || b.s.debt - a.s.debt);
}
function renderHome() {
  const td = today(), f = C.flow(db, td, td), B = C.balances(db, td);
  const due = dueCustomers();
  const recs = C.recStatus(db, td).filter(x => !x.paid && x.days <= 3);
  const debts = ['lend', 'borrow'].flatMap(side => C.parties(db, side, td).filter(g => g.soon).map(g => ({ g, side })));
  const ops = sortDesc(viewOps().filter(o => o.date === td));
  const vio = isVio();
  if (isLion()) return lionHome(td, f, B, due, recs, debts, ops);
  if (THEME_STYLE[theme] === 'green') return greenHome(td, f, B, due, recs, debts, ops);
  return `<div class="topbar">${vio ? '<span class="tlogo"><img src="icon.png" alt=""></span>' : ''}<div class="ttl" style="flex:1;min-width:0"><span class="sub">${esc(fmtDay(td))}</span><h1>${esc(APP_NAME)}</h1></div>
    <button class="tbtn" data-a="eye">${hideNums ? I.eyeOff : I.eye}</button><button class="tbtn" data-a="openAll">${I.search}</button><button class="tbtn" data-a="settings">${I.gear}</button></div>
  <main style="padding-top:6px">
    ${homeAlerts(td, due, debts, recs)}
    ${vio ? vioCard(B) : kassaCard(B)}
    ${vio ? vioToday(f, td) + vioQuick() : `<div class="hm-card"><div class="hm-title"><span>${esc(L('Bu gün'))}</span><span class="hm-link" data-a="openKassa">${esc(L('Kassa'))} ›</span></div>
      <div class="hm-3"><div><small>${esc(L('Gəlir'))}</small><b class="num pay">${money(f.income)}</b></div><div><small>${esc(L('Xərc'))}</small><b class="num exp">${money(f.expense)}</b></div><div><small>${esc(L('Nisyə'))}</small><b class="num debt">${money(f.nisye)}</b></div></div></div>`}
    ${(() => { const M = C.flow(db, td.slice(0, 7) + '-01', td); return `<button class="hm-card hm-month" data-a="openReport" style="display:flex;width:100%;align-items:center;gap:8px;padding:10px 14px;font-size:13px;color:var(--text)">${vio ? '<span class="vmi">📈</span>' : ''}<b style="flex:none">${esc(L('Bu ay'))}:</b><span class="grow" style="text-align:left;min-width:0">${esc(L('Gəlir'))} <b class="num pay">${money(M.income)}</b> · ${esc(L('Xərc'))} <b class="num exp">${money(M.expense)}</b> · ${esc(L('Nəticə'))} <b class="num ${M.net < 0 ? 'neg' : 'pay'}">${money(M.net)}</b></span><span class="chev">›</span></button>`; })()}
    <div class="sec"><b>${esc(L('Bu günün əməliyyatları'))}</b>${ops.length ? `<button data-a="openKassa">${esc(L('Hamısı'))}</button>` : ''}</div>
    ${ops.length ? `<div class="list">${ops.slice(0, 8).map(o => opRow(o)).join('')}</div>` : `<div class="empty">${esc(L('Bu gün hələ heç nə yazılmayıb.'))}<br>${esc(L('Aşağıdakı «+» ilə əlavə edin.'))}</div>`}
  </main>`;
}

// warnings at the top of the main screen (broken data file, due payments, debts, monthly payments): the same in every look
function homeAlerts(td, due, debts, recs) {
  return `${loadBroken ? `<div class="bad-box" style="margin-bottom:12px">⚠️ ${esc(L('Telefondakı məlumat faylı zədələnib. Köhnə məlumat itməsin deyə proqram heç nə yazmır. Bərpa üçün: Ayarlar → «Google hesabından ayır», sonra yenidən «Google Drive-a qoş» (Google-dakı baza telefona gəlir) və ya Ayarlar → «Ehtiyat nüsxə faylı» → «Bərpa et».'))}</div>` : ''}
    ${due.length ? `<div class="duebox"><div class="duehead"><b>⏰ ${esc(L('Ödəmə vaxtı çatanlar ({0})', due.length))}</b><button data-a="tab" data-v="remind">${esc(L('Xatırlat'))} ›</button></div>
      ${due.slice(0, 5).map(({ c, s }) => `<button class="duerow" data-a="openCust" data-v="${c.id}"><span class="grow"><b>${esc(c.name)}</b><small>${esc(lateTxt(s))}</small></span><em class="num">${money(s.debt)}</em></button>`).join('')}
      ${due.length > 5 ? `<button class="duemore" data-a="tab" data-v="remind">${esc(L('və daha {0} nəfər', due.length - 5))} ›</button>` : ''}</div>` : ''}
    ${debts.map(({ g, side }) => `<button class="odban ${g.overdue ? '' : 'soon'}" data-a="openParty" data-v="${side}|${esc(g.key)}"><span>${side === 'lend' ? '🤝' : '📥'} ${esc(g.name)} — ${money(g.left)} · ${esc(side === 'lend' ? L('verdiyim borc') : L('aldığım borc'))} · ${esc(partyDue(g))}</span></button>`).join('')}
    ${recs.map(x => `<div class="odban soon"><span style="flex:1">📌 ${esc(x.r.name)}${x.month !== td.slice(0, 7) ? ' (' + esc(x.month) + ')' : ''} — ${money(x.r.amount)} · ${esc(x.days < 0 ? L('{0} gün keçib', Math.abs(x.days)) : x.days === 0 ? L('bu gün') : L('{0} gün qalıb', x.days))}</span><button class="mini" data-a="recPay" data-v="${x.r.id}|${x.month}">${esc(L('Ödədim'))}</button></div>`).join('')}`;
}
// 3D kassa card (green theme): green card with a turning manat coin on a stand
const KC_PATH = 'M22 0 H178 Q196 0 206 14 L218 32 Q226 44 242 44 H332 Q354 44 354 66 V192 Q354 214 332 214 H22 Q0 214 0 192 V22 Q0 0 22 0Z';
function kassaCard(B) {
  const t = money(B.total), fs = Math.max(20, Math.min(40, Math.floor(6400 / (21.7 * String(t).length + 7)))); // long sums shrink so they never run under the coin
  let layers = '';
  for (let z = -6; z <= 6; z++) layers += `<div class="l" style="transform:translateZ(${z}px)"></div>`;
  return `<button class="kcard" data-a="openKassa">
      <svg class="kc-bg" viewBox="0 0 354 226" preserveAspectRatio="none" aria-hidden="true">
        <path d="${KC_PATH}" transform="translate(0 10)" fill="var(--kc2)"/><path d="${KC_PATH}" transform="translate(0 10)" fill="#000" opacity=".35"/>
        <path d="${KC_PATH}" fill="url(#mf-kc)"/><path d="${KC_PATH}" fill="url(#mf-kcs)"/><path d="${KC_PATH}" fill="url(#mf-kch)"/>
        <path d="M22 1.5 H178 Q195 1.5 205 15 L217 33 Q225 45.5 242 45.5 H332 Q352.5 45.5 352.5 66" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/></svg>
      <span class="kc-lbl">${esc(L('Kassada cəmi pul'))}</span>
      <b class="kc-big num ${B.total < 0 ? 'neg-hero' : ''}" style="font-size:${fs}px">${t}</b>
      <svg class="kc-stand" viewBox="0 0 140 140" aria-hidden="true"><use href="#mf-stand"/></svg>
      <span class="kcoin" aria-hidden="true"><span class="spin">${layers}<span class="f" style="transform:translateZ(6.5px)"><span>₼</span></span><span class="f b"><span>₼</span></span></span></span>
      <span class="kc-sub">
        <span class="hio"><i>💵</i><span style="min-width:0"><small>${esc(L('Kassada nağd'))}</small><b class="num">${money(B.cash)}</b></span></span>
        <span class="sep"></span>
        <span class="hio"><i>💳</i><span style="min-width:0"><small>${esc(L('Kartda'))}</small><b class="num">${money(B.card)}</b></span></span>
      </span>
    </button>`;
}
// violet glass look: dark glass card with a wavy top edge; the manat coin turns over every 9 s on the same 3D metal stand as the green theme
const VC_PATH = 'M24 0 H166 C194 0 204 12 218 30 C234 52 252 76 290 76 H330 Q354 76 354 100 V190 Q354 214 330 214 H24 Q0 214 0 190 V24 Q0 0 24 0Z';
// amounts never get cut: longer sums get a smaller font
const vfz = (v, max) => { const n = money(v).length; return n <= 8 ? max : n <= 10 ? max - 3 : n <= 12 ? max - 5 : max - 6; };
function vioCard(B) {
  const t = money(B.total), fs = Math.max(20, Math.min(38, Math.floor(6000 / (21.7 * String(t).length + 7)))); // long sums shrink so they never run under the coin
  let layers = '';
  for (let z = -6; z <= 6; z++) layers += `<div class="l" style="transform:translateZ(${z}px)"></div>`;
  return `<button class="vcard" data-a="openKassa">
      <svg class="vc-bg" viewBox="0 0 354 214" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="vc-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A1C8E"/><stop offset=".55" stop-color="#26116A"/><stop offset="1" stop-color="#1A0B4C"/></linearGradient>
          <radialGradient id="vc-glow" cx=".82" cy=".1" r=".7"><stop offset="0" stop-color="#B57CFF" stop-opacity=".55"/><stop offset="1" stop-color="#B57CFF" stop-opacity="0"/></radialGradient>
          <linearGradient id="vc-sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>
          <linearGradient id="vc-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E6D9FF"/><stop offset=".45" stop-color="#9C7BFF"/><stop offset=".75" stop-color="#F2C8FF"/><stop offset="1" stop-color="#8E6CFF"/></linearGradient>
        </defs>
        <path d="${VC_PATH}" fill="url(#vc-fill)"/><path d="${VC_PATH}" fill="url(#vc-glow)"/><path d="${VC_PATH}" fill="url(#vc-sheen)"/>
        <path d="${VC_PATH}" fill="none" stroke="url(#vc-rim)" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>
      <svg class="kc-stand" viewBox="0 0 140 140" aria-hidden="true"><use href="#mf-stand"/></svg>
      <span class="kcoin" aria-hidden="true"><span class="spin">${layers}<span class="f" style="transform:translateZ(6.5px)"><span>₼</span></span><span class="f b"><span>₼</span></span></span></span>
      <span class="vc-chip"><i>💵</i>${esc(L('Kassada cəmi pul'))}</span>
      <b class="vc-big num ${B.total < 0 ? 'neg-hero' : ''}" style="font-size:${fs}px">${t}</b>
      <span class="vc-sub">
        <span class="vc-st"><i class="g">💵</i><span><small>${esc(L('Kassada nağd'))}</small><b class="num" style="font-size:${vfz(B.cash, 18)}px">${money(B.cash)}</b></span></span>
        <span class="sep"></span>
        <span class="vc-st"><i class="b">💳</i><span><small>${esc(L('Kartda'))}</small><b class="num" style="font-size:${vfz(B.card, 18)}px">${money(B.card)}</b></span></span>
      </span>
    </button>`;
}
// main screen (violet): «Xərc əlavə et» and «Müştəri əlavə et» cards and the search row; they open the same sheets and page as the «+» menu and the search button
function vioQuick() {
  return `<div class="vquick">
      <button class="vq vq-dark" data-a="add" data-v="out"><span class="vq-ic"><img src="vio/wallet.webp" alt="" draggable="false"></span><b>${esc(L('Xərc əlavə et'))}</b><i class="vq-go">›</i></button>
      <button class="vq vq-light" data-a="newCust"><span class="vq-ic"><svg class="vq-users" viewBox="0 0 64 64" aria-hidden="true"><use href="#mf-users"/></svg></span><b>${esc(L('Müştəri əlavə et'))}</b><i class="vq-go">›</i></button>
    </div>
    <div class="vsearch"><button class="vs-in" data-a="openAll">${I.search}<span>${esc(L('Axtar...'))}</span></button><button class="vs-f" data-a="openAll" aria-label="${esc(L('Axtar...'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/></svg></button></div>`;
}
function vioToday(f, td) {
  const [, m, d] = td.split('-'), mon = MONTHS()[+m - 1];
  const fz = v => vfz(v, 16);
  const cell = (cls, ic, lbl, v) => `<div class="vt-c"><span class="vt-l ${cls}"><i>${ic}</i>${esc(lbl)}</span><b class="num" style="font-size:${fz(v)}px">${money(v)}</b></div>`;
  return `<div class="hm-card vtoday">
      <span class="vcal" aria-hidden="true"><span class="vcal-back"></span><span class="vcal-pg p3"></span><span class="vcal-pg p2"></span><span class="vcal-pg p1"><b>${+d}</b><em>${esc(mon)}</em></span><span class="vcal-ring r1"></span><span class="vcal-ring r2"></span><span class="vcal-ring r3"></span></span>
      <div class="vt-main">
        <div class="vt-head"><b>${esc(L('Bu gün'))} • ${+d} ${esc(mon)}</b><span class="hm-link" data-a="openKassa">${esc(L('Kassa'))} ›</span></div>
        <div class="vt-row">${cell('pay', '⬇', L('Gəlir'), f.income)}${cell('exp', '⬆', L('Xərc'), f.expense)}${cell('debt', '📝', L('Nisyə'), f.nisye)}</div>
      </div>
    </div>`;
}
// ---------- golden lion look: the main screen is the user's sample picture itself (lion/home-light.webp, lion/home-dark.webp:
// the sample with its texts taken out); the live texts and the touch areas sit on it at the sample's own places.
// Places are in sample pixels (the sample is 601 px wide); --u is one sample pixel on this screen.
const LP = (x, y, w, h) => `left:calc(${x}*var(--u));top:calc(${y}*var(--u));width:calc(${w}*var(--u));height:calc(${h}*var(--u))`;
const LF = n => `font-size:calc(${n}*var(--u))`;
// amounts never run into the next column: longer sums get a smaller font
const lfz = (v, max, room) => Math.min(max, Math.floor(room / (0.56 * money(v).length)));
const lmoney = v => esc(money(v)).replace('₼', '<i class="lm">₼</i>');
function lionHome(td, f, B, due, recs, debts, ops) {
  const mon = td.slice(0, 7), M = C.flow(db, mon + '-01', td), [y, m] = mon.split('-');
  const debt = C.outstanding(db, td).total;
  const d = state.kday > td ? td : state.kday, F = d === td ? f : C.flow(db, d, d);
  const [, dm, dd] = d.split('-'), dy = d.slice(0, 4);
  const dayLbl = d === td ? L('Bu gün') : d === C.addDays(td, -1) ? L('Dünən') : WDAYS()[new Date(d + 'T12:00:00').getDay()];
  const tx = (x, y0, w, h, fs, cls, html, extra) => `<span class="lt ${cls}" style="${LP(x, y0, w, h)};${LF(fs)}${extra || ''}">${html}</span>`;
  const cell = (cx, cy, w, lbl, v, max) => tx(cx - w / 2, cy - 14, w, 28, 22, 'lt-c lt-lbl', esc(lbl)) + tx(cx - w / 2, cy + 20, w, 42, lfz(v, max, w), 'lt-c lt-val num', lmoney(v));
  return `<div class="lstage" aria-label="${esc(APP_NAME)}">
    ${tx(37, 204, 230, 62, 51, 'lt-title', 'Hesabat', ';width:max-content;padding-right:calc(6*var(--u))')}
    <span class="lcoin" style="${theme === 'lion-dark' ? LP(385, 276, 140, 136) : LP(387, 276, 140, 136)}" aria-hidden="true"><img src="${theme === 'lion-dark' ? 'lion/coin-dark.webp' : 'lion/coin-light.webp'}" alt="" draggable="false"></span>
    <button class="lhit" style="${LP(499, 181, 79, 80)};border-radius:calc(17*var(--u))" data-a="settings" aria-label="${esc(L('Ayarlar'))}"></button>
    <button class="lhit" style="${LP(36, 298, 534, 262)};border-radius:calc(24*var(--u))" data-a="openReport" aria-label="${esc(L('Aylıq hesabat'))}"></button>
    ${tx(66, 324, 260, 40, 33, 'lt-strong', `${esc(MONTHS()[+m - 1])} ${y} <i class="lt-arrow">▼</i>`)}
    ${tx(66, 366, 200, 34, 26, 'lt-sub', esc(L('Bu günün gəliri')))}
    ${hideNums ? `<span class="ldots" style="${LP(68, 418, 132, 18)}"><i></i><i></i><i></i><i></i></span>`
      : tx(66, 406, 138, 44, lfz(f.income, 34, 138), 'lt-strong lt-amt', lmoney(f.income))}
    <button class="lhit leye" style="${LP(207, 403, 60, 50)};border-radius:calc(14*var(--u))" data-a="eye" aria-label="eye">${hideNums ? I.eyeOff : I.eye}</button>
    ${tx(58, 472, 150, 30, 22, 'lt-lbl', esc(L('Ümumi borc')))}${tx(58, 500, 150, 44, lfz(debt, 33, 150), 'lt-val num', lmoney(debt))}
    ${tx(242, 472, 140, 30, 22, 'lt-lbl', esc(L('Bu ayın xərci')))}${tx(242, 500, 140, 44, lfz(M.expense, 33, 140), 'lt-val num', lmoney(M.expense))}
    ${tx(412, 472, 150, 30, 22, 'lt-lbl', esc(L('Bu ayın qalığı')))}${tx(412, 500, 150, 44, lfz(M.net, 33, 150), 'lt-val num' + (M.net < 0 ? ' neg' : ''), lmoney(M.net))}
    <button class="lhit" style="${LP(120, 590, 366, 176)};border-radius:calc(20*var(--u))" data-a="openKassaDay" aria-label="${esc(L('Kassa'))}"></button>
    <button class="lhit" style="${LP(52, 603, 62, 63)};border-radius:calc(14*var(--u))" data-a="kday" data-v="-1" aria-label="‹"></button>
    <span class="larw${d >= td ? ' off' : ''}" style="${theme === 'lion-dark' ? LP(489, 595, 75, 76) : LP(487, 595, 75, 76)}" aria-hidden="true"><img src="${theme === 'lion-dark' ? 'lion/arrow-dark.webp' : 'lion/arrow-light.webp'}" alt="" draggable="false"></span>
    ${d >= td ? '' : `<button class="lhit" style="${LP(492, 603, 62, 63)};border-radius:calc(14*var(--u))" data-a="kday" data-v="1" aria-label="›"></button>`}
    ${tx(246, 600, 190, 26, 20, 'lt-sub', esc(dayLbl))}${tx(246, 626, 240, 34, 27, 'lt-strong', `${+dd} ${esc(MONTHS()[+dm - 1])} ${dy}`)}
    ${cell(134, 693, 160, L('Gəlir'), F.income, 34)}${cell(307, 693, 150, L('Xərc'), F.expense, 34)}${cell(474, 693, 160, L('Qalıq'), F.net, 34)}
    <button class="lhit" style="${LP(36, 791, 462, 70)};border-radius:calc(35*var(--u))" data-a="openAll" aria-label="${esc(L('Axtar...'))}"></button>
    ${tx(114, 806, 300, 40, 26, 'lt-ph', esc(L('Axtar...')))}
    <button class="lhit" style="${LP(499, 792, 72, 68)};border-radius:calc(17*var(--u))" data-a="openAll" aria-label="${esc(L('Axtar...'))}"></button>
    <button class="lhit" style="${LP(36, 883, 262, 89)};border-radius:calc(44*var(--u))" data-a="add" data-v="out" aria-label="${esc(L('Xərc əlavə et'))}"></button>
    ${tx(129, 896, 165, 64, 23, 'lt-btn', esc(L('Xərc əlavə et')))}
    <button class="lhit" style="${LP(308, 883, 262, 89)};border-radius:calc(44*var(--u))" data-a="newCust" aria-label="${esc(L('Müştəri əlavə et'))}"></button>
    ${tx(395, 896, 168, 64, 23, 'lt-btn', esc(L('Müştəri əlavə et')))}
    <button class="lhit" style="${LP(36, 991, 534, 76)};border-radius:calc(38*var(--u))" data-a="allIncome" aria-label="${esc(L('Bütün dövrün gəliri'))}"></button>
    ${tx(116, 1010, 400, 40, 24, 'lt-btn', esc(L('Bütün dövrün gəliri')))}
    <button class="lhit" style="${LP(36, 1087, 534, 84)};border-radius:calc(42*var(--u))" data-a="topCust" aria-label="${esc(L('Ən çox iş verən müştərilər'))}"></button>
    ${tx(120, 1109, 364, 40, 24, 'lt-btn lt-mid', esc(L('Ən çox iş verən müştərilər')))}
  </div>
  <main style="padding-top:0">
    ${homeAlerts(td, due, debts, recs)}
    <div class="sec"><b>${esc(L('Bu günün əməliyyatları'))}</b>${ops.length ? `<button data-a="openKassa">${esc(L('Hamısı'))}</button>` : ''}</div>
    ${ops.length ? `<div class="list">${ops.slice(0, 8).map(o => opRow(o)).join('')}</div>` : `<div class="empty">${esc(L('Bu gün hələ heç nə yazılmayıb.'))}<br>${esc(L('Aşağıdakı «+» ilə əlavə edin.'))}</div>`}
  </main>`;
}
// ---------- green look (Rev 026): the main screen is the user's green sample picture (green/home-light.webp, green/home-dark.webp:
// the sample with its texts taken out; the dark one is the same picture in dark colours). The glass coin is cut out
// (green/coin-*.webp) and turns over in its metal stand. Places are in sample pixels: the sample is 738 px wide.
function greenHome(td, f, B, due, recs, debts, ops) {
  const mon = td.slice(0, 7), M = C.flow(db, mon + '-01', td), [y, m] = mon.split('-');
  const debt = C.outstanding(db, td).total;
  const d = state.kday > td ? td : state.kday, F = d === td ? f : C.flow(db, d, d);
  const [, dm, dd] = d.split('-'), dy = d.slice(0, 4);
  const dayLbl = d === td ? L('Bu gün') : d === C.addDays(td, -1) ? L('Dünən') : WDAYS()[new Date(d + 'T12:00:00').getDay()];
  const dark = theme === 'dark';
  const tx = (x, y0, w, h, fs, cls, html, extra) => `<span class="lt ${cls}" style="${LP(x, y0, w, h)};${LF(fs)}${extra || ''}">${html}</span>`;
  const hit = (x, y0, w, h, r, a, v, lbl, extra) => `<button class="lhit" style="${LP(x, y0, w, h)};border-radius:calc(${r}*var(--u))${extra || ''}" data-a="${a}"${v != null ? ` data-v="${v}"` : ''} aria-label="${esc(lbl)}"></button>`;
  const cell = (cx, w, lbl, v) => tx(cx - w / 2, 604, w, 34, 30, 'lt-c g-cl', esc(lbl)) + tx(cx - w / 2, 638, w, 48, lfz(v, 38, w), 'lt-c g-cv num' + (v < 0 ? ' neg' : ''), lmoney(v));
  return `<div class="gstage" aria-label="${esc(APP_NAME)}">
    <span class="lcoin" style="${dark ? LP(480, 129, 160, 156) : LP(480, 130, 154, 154)}" aria-hidden="true"><img src="${dark ? 'green/coin-dark.webp' : 'green/coin-light.webp'}" alt="" draggable="false"></span>
    ${tx(84, 36, 300, 68, 52, 'lt-title', 'Hesabat', ';width:max-content')}
    ${hit(612, 25, 95, 93, 26, 'settings', null, L('Ayarlar'))}
    ${hit(34, 142, 670, 316, 36, 'openReport', null, L('Aylıq hesabat'))}
    ${tx(88, 176, 330, 46, 35, 'lt-strong lt-val', `${esc(MONTHS()[+m - 1])} ${y} <i class="lt-arrow">▼</i>`)}
    ${tx(84, 226, 260, 36, 30, 'lt-sub', esc(L('Bu günün gəliri')))}
    ${hideNums ? `<span class="ldots" style="${LP(86, 286, 126, 17)}"><i></i><i></i><i></i><i></i></span>`
      : tx(84, 270, 152, 48, lfz(f.income, 38, 152), 'lt-strong lt-amt', lmoney(f.income))}
    <button class="lhit leye" style="${LP(240, 272, 60, 56)};border-radius:calc(14*var(--u))" data-a="eye" aria-label="eye">${hideNums ? I.eyeOff : I.eye}</button>
    ${tx(62, 336, 186, 34, 28, 'lt-lbl', esc(L('Ümumi borc')))}${tx(62, 366, 186, 48, lfz(debt, 38, 186), 'lt-val num', lmoney(debt))}
    ${tx(292, 336, 178, 34, 28, 'lt-lbl', esc(L('Bu ayın xərci')))}${tx(292, 366, 178, 48, lfz(M.expense, 38, 178), 'lt-val num', lmoney(M.expense))}
    ${tx(497, 336, 186, 34, 28, 'lt-lbl', esc(L('Bu ayın qalığı')))}${tx(497, 366, 186, 48, lfz(M.net, 38, 186), 'lt-val num' + (M.net < 0 ? ' neg' : ''), lmoney(M.net))}
    ${hit(130, 492, 476, 210, 30, 'openKassaDay', null, L('Kassa'))}
    ${hit(58, 505, 66, 84, 18, 'kday', -1, '‹')}<span class="larw${d >= td ? ' off' : ''}" style="${LP(604, 497, 82, 101)}" aria-hidden="true"><img src="${dark ? 'green/arrow-dark.webp' : 'green/arrow-light.webp'}" alt="" draggable="false"></span>${d >= td ? '' : hit(614, 505, 68, 84, 18, 'kday', 1, '›')}
    ${tx(303, 516, 240, 30, 22, 'g-dsub', esc(dayLbl))}${tx(303, 538, 300, 40, 31, 'g-day', `${+dd} ${esc(MONTHS()[+dm - 1])} ${dy}`)}
    ${cell(162, 190, L('Gəlir'), F.income)}${cell(370, 190, L('Xərc'), F.expense)}${cell(577, 190, L('Qalıq'), F.net)}
    ${hit(36, 738, 578, 88, 44, 'openAll', null, L('Axtar...'))}${tx(111, 762, 380, 42, 34, 'lt-ph', esc(L('Axtar...')))}
    ${hit(614, 736, 92, 92, 30, 'openAll', null, L('Axtar...'))}
    ${hit(34, 853, 326, 108, 54, 'add', 'out', L('Xərc əlavə et'))}${tx(160, 880, 196, 52, 29, 'lt-btn', esc(L('Xərc əlavə et')))}
    ${hit(378, 853, 326, 108, 54, 'newCust', null, L('Müştəri əlavə et'))}${tx(485, 880, 216, 52, 28, 'lt-btn', esc(L('Müştəri əlavə et')))}
    ${hit(34, 983, 670, 96, 48, 'allIncome', null, L('Bütün dövrün gəliri'))}${tx(129, 1010, 480, 44, 30, 'lt-btn', esc(L('Bütün dövrün gəliri')))}
    ${hit(34, 1103, 670, 118, 58, 'topCust', null, L('Ən çox iş verən müştərilər'))}${tx(150, 1147, 454, 46, 30, 'lt-btn lt-mid', esc(L('Ən çox iş verən müştərilər')))}
  </div>
  <main style="padding-top:0">
    ${homeAlerts(td, due, debts, recs)}
    <div class="sec"><b>${esc(L('Bu günün əməliyyatları'))}</b>${ops.length ? `<button data-a="openKassa">${esc(L('Hamısı'))}</button>` : ''}</div>
    ${ops.length ? `<div class="list">${ops.slice(0, 8).map(o => opRow(o)).join('')}</div>` : `<div class="empty">${esc(L('Bu gün hələ heç nə yazılmayıb.'))}<br>${esc(L('Aşağıdakı «+» ilə əlavə edin.'))}</div>`}
  </main>`;
}
const I3 = id => `<svg class="i3d" viewBox="0 0 64 64" aria-hidden="true"><use href="#mf-${id}"/></svg>`;
// bottom menu icons: blue-gold 3D icons; plain white glyphs in the violet glass look
const NI = id => isGlass() ? `<svg class="ivio" viewBox="0 0 24 24" aria-hidden="true"><use href="#nv-${id}"/></svg>` : I3(id);

// ---------- MÜŞTƏRİLƏR ----------
function renderCustomers() {
  const td = today();
  const all = db.customers.map(c => ({ c, s: C.custState(db, c.id, td) }));
  const closed = all.filter(x => x.s.bal === 0 && x.s.hasHistory);
  const active = all.filter(x => !(x.s.bal === 0 && x.s.hasHistory));
  let list = state.seg === 'closed' ? closed : active;
  if (state.tag) list = list.filter(x => (x.c.tags || []).includes(state.tag));
  const byName = (a, b) => a.c.name.localeCompare(b.c.name, 'az');
  const SORTS = { due: (a, b) => (b.s.isDue - a.s.isDue) || (b.s.overdue - a.s.overdue) || (b.s.debt - a.s.debt) || byName(a, b),
    top: (a, b) => (b.s.given - a.s.given) || byName(a, b),
    debt: (a, b) => (b.s.debt - a.s.debt) || byName(a, b), late: (a, b) => (b.s.overdue - a.s.overdue) || (b.s.ageDays - a.s.ageDays) || byName(a, b), name: byName };
  list.sort(SORTS[state.csort] || SORTS.due);
  return `<div class="topbar"><div style="flex:1;min-width:0"><span class="sub">${esc(L('Nisyə dəftəri'))}</span><h1>${esc(L('Müştərilər'))}</h1></div>
    <button class="tbtn" data-a="newCust">${I.plus}</button></div>
  <main style="padding-top:6px">
    <input class="search" id="q" placeholder="🔍 ${esc(L('Ad, nömrə, məbləğ və ya qeyd…'))}" autocomplete="off">
    <div class="seg" style="margin-bottom:10px"><button class="${state.seg === 'active' ? 'on' : ''}" data-a="seg" data-v="active">${esc(L('Aktiv'))} (${active.length})</button><button class="${state.seg === 'closed' ? 'on' : ''}" data-a="seg" data-v="closed">${esc(L('Bağlanmışlar'))} (${closed.length})</button></div>
    ${(() => { const SO = [['due', L('Vaxtı çatanlar')], ['debt', L('Məbləğə görə')], ['top', L('Ən çox iş verən')], ['late', L('Gecikməyə görə')], ['name', L('Ada görə')]], cur = state.csort || 'due';
      return `<div class="sortwrap"><button class="sortbtn" data-a="sortToggle"><span>↕ ${esc(L('Sırala'))}: <b>${esc(SO.find(x => x[0] === cur)[1])}</b></span><span class="caret ${state.sortOpen ? 'up' : ''}">▾</span></button>
        ${state.sortOpen ? `<div class="sortmenu">${SO.map(([k, l]) => `<button data-a="csort" data-v="${k}" class="${cur === k ? 'on' : ''}"><span>${esc(l)}</span>${cur === k ? '<i>✓</i>' : ''}</button>`).join('')}</div>` : ''}</div>`; })()}
    <div class="chips" style="margin:0 0 12px"><button class="chip ${!state.tag ? 'on' : ''}" data-a="tagF" data-v="">${esc(L('Hamısı'))}</button>${db.cfg.tags.map(t => `<button class="chip ${state.tag === t ? 'on' : ''}" data-a="tagF" data-v="${esc(t)}">${esc(tagName(t))}</button>`).join('')}</div>
    ${list.length ? `<div class="list" id="plist">${list.map(({ c, s }) => custRow(c, s)).join('')}</div><div class="empty hidden" id="qempty">${esc(L('Heç nə tapılmadı'))}</div>`
      : `<div class="empty">${state.seg === 'closed' ? esc(L('Borcu bağlanmış müştəri yoxdur')) : esc(L('Hələ müştəri yoxdur.')) + '<br>' + esc(L('«+» ilə nisyə yazın və ya yeni müştəri əlavə edin.'))}</div>`}
  </main>`;
}
function custRow(c, s) {
  const notes = db.ops.filter(o => o.cid === c.id).map(o => (o.note || '') + ' ' + (o.src || '') + ' ' + money(o.amount) + ' ' + String(o.amount / 100).replace('.', ',')).join(' ');
  const late = lateTxt(s);
  const sub = [c.phone, (c.tags || []).map(tagName).join(', ')].filter(Boolean).join(' · ');
  const right = s.debt > 0 ? `<div class="amt num debt">${money(s.debt)}${s.ageDays >= 30 ? `<small class="${AGE[s.age]}t">${esc(L('{0} gün', s.ageDays))}</small>` : ''}</div>`
    : s.advance > 0 ? `<div class="amt num pay">+${money(s.advance)}<small>${esc(L('avans'))}</small></div>` : `<div class="amt num zero">0,00 ₼</div>`;
  return `<button class="row ${AGE[s.age]}" data-a="openCust" data-v="${c.id}" data-s="${esc(fold(c.name + ' ' + (c.phone || '') + ' ' + (c.phone || '').replace(/\D/g, '') + ' ' + (c.tags || []).join(' ') + ' ' + (c.tags || []).map(tagName).join(' ') + ' ' + notes + ' ' + money(s.debt)))}">
    <span class="avatar">${esc(initials(c.name))}</span>
    <div class="grow"><div class="t">${esc(c.name)}</div>${late ? `<div class="s late">🔴 ${esc(late)}</div>` : ''}${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div>${right}</button>`;
}
function renderCustomer(pg) {
  const c = cust(pg.id);
  if (!c) { state.pages.pop(); return ''; }
  const s = cstate(c.id), h = C.history(db, c.id);
  const late = lateTxt(s);
  const dueN = s.open.find(x => x.n.due === s.due);
  const ext = dueN && dueN.n.ext && dueN.n.ext.length ? dueN.n.ext : null;
  return `<div class="page">${pageHead(c.name, `<button data-a="editCust" data-v="${c.id}">${I.edit}</button>`)}
  <main style="padding-top:6px;padding-bottom:40px">
    <div class="hero" style="margin:0 0 12px">
      <div class="hbal"><small>${esc(s.advance > 0 ? L('Avans (artıq ödəniş)') : L('Qalıq borc'))}</small><b class="num">${s.advance > 0 ? '+' + money(s.advance) : money(s.debt)}</b></div>
      <div class="hsplit"><div class="hio"><div style="min-width:0"><small>${esc(L('Cəmi nisyə'))}</small><b class="num">${money(s.given)}</b></div></div><div class="sep"></div><div class="hio"><div style="min-width:0"><small>${esc(L('Ödənilib'))}</small><b class="num">${money(s.paid)}</b></div></div></div>
    </div>
    ${c.phone || (c.tags || []).length ? `<div class="note" style="margin:0 4px 8px">${c.phone ? '📞 ' + esc(c.phone) : ''}${(c.tags || []).map(t => ` <span class="badge tagb">${esc(tagName(t))}</span>`).join('')}</div>` : ''}
    ${late ? `<div class="odban"><span>🔴 ${esc(late)} · ${esc(L('ödəmə günü {0}', fmtDate(s.due)))}</span></div>` : s.debt > 0 && s.due ? `<div class="odban soon" style="background:var(--brand-soft);color:var(--brand)"><span>📅 ${esc(L('Ödəmə günü: {0}', fmtDate(s.due)))}</span></div>` : ''}
    ${ext ? `<div class="extnote">↻ ${esc(L('{0} dəfə uzadılıb · köhnə: {1}', ext.length, fmtShort(ext[ext.length - 1].old)))}${ext[ext.length - 1].note ? ' · ' + esc(ext[ext.length - 1].note) : ''}</div>` : ''}
    ${s.debt > 0 && s.ageDays ? `<div class="agebar ${AGE[s.age]}b">⏳ ${esc(L('Borc {0} gündür açıqdır', s.ageDays))}</div>` : ''}
    ${(() => { const last3 = s.items.slice().sort((a, b) => C.byWhen(b.n, a.n)).slice(0, 3), ps = C.payStats(db, c.id); return last3.length ? `<div class="card" style="margin-bottom:12px">
      <div style="font-weight:800;margin-bottom:6px">${esc(L('Son 3 nisyə'))}</div>
      ${last3.map(x => kv(esc(fmtDate(x.n.date) + (x.n.note || x.n.src ? ' · ' + (x.n.note || x.n.src) : '')), money(x.n.amount) + ' · ' + (x.left > 0 ? L('qalıq: {0}', money(x.left)) : L('ödənilib ✓')), x.left > 0 ? 'debt' : 'pay')).join('')}
      ${kv(esc(L('Orta ödəmə müddəti')), esc(ps.avg == null ? L('hələ tam ödənmiş nisyə yoxdur') : L('{0} gün', ps.avg)))}</div>` : ''; })()}
    <div class="acts">
      <button data-a="call" data-v="c|${c.id}"><span style="background:#E8F1FF;color:#2563EB">${I.phone}</span>${esc(L('Zəng'))}</button>
      <button data-a="msg" data-v="${c.id}"><span style="background:#E7F8EE;color:#16A34A">${I.wa}</span>WhatsApp</button>
      <button data-a="payFor" data-v="${c.id}"><span style="background:var(--pay-soft);color:var(--pay)">💵</span>${esc(L('Ödəniş al'))}</button>
      <button data-a="nisyeFor" data-v="${c.id}"><span style="background:var(--debt-soft);color:var(--debt)">📝</span>${esc(L('Nisyə yaz'))}</button>
      <button data-a="extend" data-v="${c.id}"><span style="background:var(--amber-soft);color:var(--amber)">📅</span>${esc(L('Tarixi uzat'))}</button>
      <button data-a="stmt" data-v="${c.id}"><span style="background:#F1ECFE;color:#7C3AED">📄</span>${esc(L('Çıxarış'))}</button>
    </div>
    ${s.debt > 0 ? `<button class="btn payb" data-a="closeDebt" data-v="${c.id}">✅ ${esc(L('Borcu tam bağla ({0})', money(s.debt)))}</button>` : ''}
    <div class="sec"><b>${esc(L('Tarixçə'))}</b><span class="note">${esc(L('{0} əməliyyat', h.length))}</span></div>
    ${h.length ? `<div class="list">${h.map(({ o, bal }) => histRow(o, bal)).join('')}</div>` : `<div class="empty">${esc(L('Hələ nisyə və ödəniş yoxdur'))}</div>`}
    <button class="btn danger" style="margin-top:18px" data-a="delCust" data-v="${c.id}">${esc(L('Müştərini sil'))}</button>
  </main></div>`;
}
function histRow(o, bal) {
  if (o.kind === 'in') return `<button class="row" data-a="editOp" data-v="${o.id}">
    <span class="ic" style="background:var(--pay-soft);color:var(--pay);font-size:19px">✅</span>
    <div class="grow"><div class="t">${esc(histWhat(o) || L('İş'))}</div><div class="s">${esc([fmtDate(o.date) + (o.time ? ', ' + o.time : ''), methodTxt(o), L('tam ödənildi')].filter(Boolean).join(' · '))}</div>${kidsLine(o)}</div>
    <div class="amt num pay">${money(o.amount)}<small>${esc(L('qalıq: {0}', bal < 0 ? '+' + money(-bal) + ' ' + L('avans') : money(bal)))}</small></div></button>`;
  const n = o.kind === 'nisye';
  const ext = n && o.ext && o.ext.length ? '↻ ' + L('{0} dəfə uzadılıb · köhnə: {1}', o.ext.length, fmtShort(o.ext[o.ext.length - 1].old)) : '';
  const sub = [fmtDate(o.date) + (o.time ? ', ' + o.time : ''), n ? (o.due ? L('ödəmə: {0}', fmtShort(o.due)) : '') : methodTxt(o)].filter(Boolean).join(' · ');
  const what = [o.src, o.note].filter(Boolean).join(' · ');
  return `<button class="row" data-a="editOp" data-v="${o.id}">
    <span class="ic" style="background:${KIND[o.kind].bg};color:${KIND[o.kind].col};font-size:19px">${KIND[o.kind].ic}</span>
    <div class="grow"><div class="t">${esc(n ? L('Nisyə') : L('Ödəniş'))}${what ? ' — ' + esc(what) : ''}</div><div class="s">${esc(sub)}</div>${ext ? `<div class="s extsm">${esc(ext)}</div>` : ''}${kidsLine(o)}</div>
    <div class="amt num ${n ? 'debt' : 'pay'}">${n ? '+' : '−'}${money(o.amount)}<small>${esc(L('qalıq: {0}', bal < 0 ? '+' + money(-bal) + ' ' + L('avans') : money(bal)))}</small></div></button>`;
}

// ---------- BORCLAR: verdiyim / aldığım (köhnədəki kimi) ----------
function partyOf(side, key) { return C.parties(db, side, today()).find(x => x.key === key); }
function renderDebts() {
  const side = state.side, td = today(), all = C.parties(db, side, td);
  const open = all.filter(g => g.left > 0).sort((a, b) => (b.overdue - a.overdue) || (a.due || '9').localeCompare(b.due || '9') || b.left - a.left);
  const done = all.filter(g => g.left <= 0).sort((a, b) => (b.first || '').localeCompare(a.first || ''));
  const sum = open.reduce((s, g) => s + g.left, 0);
  const totL = C.parties(db, 'lend', td).reduce((s, g) => s + g.left, 0), totB = C.parties(db, 'borrow', td).reduce((s, g) => s + g.left, 0);
  const row = g => `<button class="row" data-a="openParty" data-v="${side}|${esc(g.key)}">
    <div class="avatar" style="${side === 'lend' ? 'background:var(--amber-soft);color:var(--amber)' : 'background:var(--exp-soft);color:var(--exp)'}">${esc(initials(g.name))}</div>
    <div class="grow"><div class="t">${esc(g.name)}</div><div class="s ${g.overdue ? 'late' : ''}">${g.overdue ? '🔴 ' : g.left > 0 && g.due ? '📅 ' : ''}${esc(partyDue(g))}</div></div>
    <div class="amt num ${g.left > 0 ? (side === 'lend' ? 'debt' : 'exp') : 'zero'}">${money(g.left > 0 ? g.left : g.total)}${g.left > 0 && g.back ? `<small>${esc(L('{0}-dan', money(g.total)))}</small>` : ''}</div></button>`;
  return `<div class="topbar"><div style="flex:1;min-width:0"><span class="sub">${esc(L('Verdiyim və aldığım borclar'))}</span><h1>${esc(L('Borclar'))}</h1></div><button class="tbtn" data-a="newDebt" data-v="${side}|">${I.plus}</button></div>
  <main style="padding-top:6px">
    <div class="hm-card dtot"><div class="hm-3" style="grid-template-columns:1fr 1fr">
      <button data-a="side" data-v="lend" style="all:unset;display:block;cursor:pointer;text-align:center"><small>${esc(L('Mənə qaytarılmalı'))}</small><b class="num debt">${money(totL)}</b><small style="margin:2px 0 0">${esc(L('verdiyim borclar'))}</small></button>
      <button data-a="side" data-v="borrow" style="all:unset;display:block;cursor:pointer;text-align:center"><small>${esc(L('Mən qaytarmalıyam'))}</small><b class="num exp">${money(totB)}</b><small style="margin:2px 0 0">${esc(L('aldığım borclar'))}</small></button></div></div>
    <div class="seg"><button class="${side === 'lend' ? 'on' : ''}" data-a="side" data-v="lend">🤝 ${esc(L('Verdiyim borclar'))}</button><button class="${side === 'borrow' ? 'on' : ''}" data-a="side" data-v="borrow">📥 ${esc(L('Aldığım borclar'))}</button></div>
    <div class="note" style="margin:10px 4px 12px">${esc(side === 'lend' ? L('Başqalarına verdiyiniz borclar. Gəlir, xərc və kassa hesabına daxil edilmir. Qaytarma tarixinə 3 gün qalmış hər gün bildiriş göndərilir.') : L('Başqalarından götürdüyünüz borclar. Gəlir, xərc və kassa hesabına daxil edilmir. Qaytarma tarixinə 3 gün qalmış hər gün bildiriş göndərilir.'))}</div>
    <button class="btn ${side === 'lend' ? 'debtb' : 'expb'}" style="margin-bottom:12px" data-a="newDebt" data-v="${side}|">${esc(side === 'lend' ? L('＋ Borc verdim') : L('＋ Borc aldım'))}</button>
    ${open.length ? `<div class="section-title">${esc(side === 'lend' ? L('Açıq borclar — qaytarılmalı ({0})', money(sum)) : L('Açıq borclar — qaytarmalıyam ({0})', money(sum)))}</div><div class="list">${open.map(row).join('')}</div>` : `<div class="empty">${esc(side === 'lend' ? L('Verilmiş açıq borc yoxdur') : L('Alınmış açıq borc yoxdur'))}</div>`}
    ${done.length ? `<div class="section-title">${esc(L('Bağlanmış'))}</div><div class="list">${done.map(row).join('')}</div>` : ''}
  </main>`;
}
function renderParty(pg) {
  const g = partyOf(pg.side, pg.key);
  if (!g) { state.pages.pop(); return ''; }
  const lend = pg.side === 'lend', ids = new Set(g.recs.map(d => d.id));
  const backs = sortDesc(db.ops.filter(o => ids.has(o.did)));
  const given = g.recs.slice().sort((a, b) => C.byWhen(b, a));
  const giveRow = d => `<button class="row" data-a="editDebt" data-v="${d.id}"><div class="grow"><div class="t">${lend ? '🤝 ' + esc(L('Verdim')) : '📥 ' + esc(L('Aldım'))}${d.note ? ' — ' + esc(d.note) : ''}</div><div class="s">📅 ${fmtDate(d.date)}${d.time ? ' · 🕒 ' + esc(d.time) : ''}${d.due ? ' · ' + esc(L('qaytarma: {0}', fmtShort(d.due))) : ''}</div></div><div class="amt num ${lend ? 'debt' : 'exp'}">${money(C.debtTotal(d))}</div></button>`;
  const backRow = o => `<button class="row" data-a="editOp" data-v="${o.id}"><div class="grow"><div class="t pay">✓ ${esc(lend ? L('Qaytardı') : L('Qaytardım'))}${o.note ? ' — ' + esc(o.note) : ''}</div><div class="s">📅 ${fmtDate(o.date)} · 🕒 ${esc(o.time || '—')} · ✏️</div></div><div class="amt num pay">${money(o.amount)}</div></button>`;
  return `<div class="page">${pageHead(g.name)}
  <main style="padding-top:6px;padding-bottom:40px">
    <div class="hero" style="margin:0 0 12px"><div class="hbal"><small>${esc(lend ? L('Mənə qaytarmalıdır') : L('Mən qaytarmalıyam'))}</small><b class="num">${money(g.left)}</b></div>
      <div class="hsplit"><div class="hio"><div style="min-width:0"><small>${esc(L('Cəmi'))}</small><b class="num">${money(g.total)}</b></div></div><div class="sep"></div><div class="hio"><div style="min-width:0"><small>${esc(L('Qaytarılıb'))}</small><b class="num">${money(g.back)}</b></div></div></div></div>
    <div class="odban ${g.overdue ? '' : 'soon'}" style="${!g.overdue && !g.soon ? 'background:var(--brand-soft);color:var(--brand)' : ''}"><span>${g.overdue ? '🔴' : '📅'} ${esc(partyDue(g))}</span></div>
    <div class="two">
      <button class="btn ${lend ? 'debtb' : 'expb'}" data-a="newDebt" data-v="${pg.side}|${esc(g.key)}">${esc(lend ? L('Yenə verdim') : L('Yenə aldım'))}</button>
      <button class="btn payb" data-a="newBack" data-v="${pg.side}|${esc(g.key)}" ${g.left > 0 ? '' : 'disabled style="opacity:.45"'}>${esc(lend ? L('Qaytarıldı') : L('Qaytardım'))}</button>
    </div>
    ${g.phone ? `<div class="two" style="margin-top:10px"><button class="btn ghost" style="margin:0" data-a="call" data-v="p|${esc(g.phone)}">📞 ${esc(L('Zəng'))}</button><button class="btn ghost" style="margin:0" data-a="partyWa" data-v="${pg.side}|${esc(g.key)}">💬 WhatsApp</button></div>` : `<button class="btn ghost" data-a="partyWa" data-v="${pg.side}|${esc(g.key)}">💬 ${esc(L('WhatsApp — hazır mesaj (tarixçə ilə)'))}</button>`}
    <div class="section-title">${esc(lend ? L('Qaytarmalar — gün, saat, məbləğ') : L('Ödənişlərim — gün, saat, məbləğ'))}</div>
    ${backs.length ? `<div class="list">${backs.map(backRow).join('')}</div>` : `<div class="empty">${esc(L('Hələ qaytarılmayıb'))}</div>`}
    <div class="section-title">${esc(lend ? L('Verdiyim') : L('Aldığım'))}</div>
    <div class="list">${given.map(giveRow).join('')}</div>
  </main></div>`;
}
// mesajda ad: sonundakı durğu işarələri götürülür («Salam, Anar.!» əvəzinə «Salam, Anar!»)
const msgName = n => String(n || '').trim().replace(/[\s.,;:!?_\-]+$/, '');
function msgParty(g, lend) {
  const ids = new Set(g.recs.map(d => d.id));
  const given = g.recs.slice().sort(C.byWhen);
  const backs = db.ops.filter(o => ids.has(o.did)).sort(C.byWhen);
  const td = today(), out = [];
  out.push(L('Salam, {0}!', msgName(g.name)), '');
  out.push(lend ? L('Borc haqqında məlumat:') : L('Sizdən aldığım borc haqqında məlumat:'), '');
  out.push('📅 ' + (lend ? L('Verilib:') : L('Alınıb:')));
  given.forEach(d => out.push('• ' + fmtDate(d.date) + ' — ' + money(C.debtTotal(d))));
  if (backs.length) { out.push('', '✅ ' + (lend ? L('Ödənişləriniz:') : L('Qaytardığım:'))); backs.forEach(o => out.push('• ' + fmtDate(o.date) + (o.time ? ', ' + o.time : '') + ' — ' + money(o.amount))); }
  out.push('', L('Cəmi: {0}', money(g.total)), (lend ? L('Ödənilib: {0}', money(g.back)) : L('Qaytarılıb: {0}', money(g.back))), L('Qalıq: {0}', money(g.left)));
  if (g.left > 0 && g.due) out.push(g.due < td ? '⏰ ' + L('Qaytarma günü: {0} ({1} gün gecikir)', fmtDate(g.due), C.daysBetween(g.due, td)) : '📅 ' + L('Qaytarma günü: {0}', fmtDate(g.due)));
  if (lend && g.left > 0 && db.cfg.req.trim()) out.push('', L('Ödəniş üçün:'), db.cfg.req.trim()); // ödəniş rekvizitləri (nisyə mesajında olduğu kimi)
  if (g.left <= 0) out.push(L('Borc tam bağlanıb. Təşəkkür edirəm!'));
  return out.join('\n');
}

// ---------- KASSA (Ana ekrandan açılır) ----------
function renderKassa() {
  const d = state.kday, f = C.flow(db, d, d), B = C.balances(db, d), B0 = C.balances(db, C.addDays(d, -1)), td = today();
  const ops = sortDesc(viewOps().filter(o => o.date === d));
  return `<div class="page">${pageHead(L('Kassa'), `<button data-a="openAll">${I.search}</button>`)}
  <main style="padding-top:6px;padding-bottom:40px">
    <div class="monthbar"><button class="iconbtn" data-a="kday" data-v="-1">‹</button>
      <label style="margin:0;position:relative"><b>${d === td ? esc(L('Bu gün')) + ' · ' : ''}${fmtDate(d)}</b><input type="date" id="kdate" value="${d}" max="${td}" style="position:absolute;inset:0;opacity:0"></label>
      <button class="iconbtn" data-a="kday" data-v="1" ${d >= td ? 'disabled style="opacity:.35"' : ''}>›</button></div>
    <div class="hero" style="margin:0 0 12px">
      <div class="hbal" style="padding-bottom:10px"><small>${esc(L('Günün sonuna kassa'))}</small><b class="num ${B.total < 0 ? 'neg-hero' : ''}" style="font-size:32px">${money(B.total)}</b></div>
      <div class="hsplit"><div class="hio"><i>💵</i><div style="min-width:0"><small>${esc(L('Nağd'))}</small><b class="num">${money(B.cash)}</b></div></div><div class="sep"></div><div class="hio"><i>💳</i><div style="min-width:0"><small>${esc(L('Kart'))}</small><b class="num">${money(B.card)}</b></div></div></div>
    </div>
    <div class="card">
      <div class="ktab"><span></span><b>💵 ${esc(L('Nağd'))}</b><b>💳 ${esc(L('Kart'))}</b></div>
      <div class="ktab"><span>${esc(L('Günün başlanğıcı'))}</span><b class="num">${money(B0.cash)}</b><b class="num">${money(B0.card)}</b></div>
      <div class="ktab"><span>${esc(L('Bu gün daxil olan'))}</span><b class="num pay">${f.inCash ? '+' : ''}${money(f.inCash)}</b><b class="num pay">${f.inCard ? '+' : ''}${money(f.inCard)}</b></div>
      <div class="ktab"><span>${esc(L('Bu gün çıxan'))}</span><b class="num exp">${f.outCash ? '−' : ''}${money(f.outCash)}</b><b class="num exp">${f.outCard ? '−' : ''}${money(f.outCard)}</b></div>
      <div class="ktab"><span><b>${esc(L('Gün sonu qalığı'))}</b></span><b class="num ${B.cash < 0 ? 'neg' : ''}">${money(B.cash)}</b><b class="num ${B.card < 0 ? 'neg' : ''}">${money(B.card)}</b></div>
      ${kv(esc(L('Günün gəliri')), money(f.income), 'pay')}${f.payIn ? kv('&nbsp;&nbsp;' + esc(L('o cümlədən nisyədən ödəniş')), money(f.payIn), 'pay') : ''}
      ${kv(esc(L('Günün xərci')), money(f.expense), 'exp')}
      ${kv(esc(L('Günün nəticəsi')), money(f.net), f.net < 0 ? 'neg' : 'pay')}${f.nisye ? kv(esc(L('Verilən nisyə (kassaya yazılmır)')), money(f.nisye), 'debt') : ''}
    </div>
    <div class="two"><button class="btn payb" data-a="addOn" data-v="in">+ ${esc(L('Gəlir'))}</button><button class="btn expb" data-a="addOn" data-v="out">− ${esc(L('Xərc'))}</button></div>
    <div class="sec"><b>${esc(L('Əməliyyatlar'))}</b><span class="note">${ops.length}</span></div>
    ${ops.length ? `<div class="list">${ops.map(o => opRow(o)).join('')}</div>` : `<div class="empty">${esc(L('Bu gün üçün heç nə yazılmayıb'))}</div>`}
  </main></div>`;
}
// ---------- AYLIQ HESABAT ----------
const PAL = ['#0E9384', '#E5484D', '#3E63DD', '#F76B15', '#8E4EC6', '#D97706', '#12A594', '#0090FF', '#16A34A', '#8B8D98'];
function donut(parts, total) {
  if (!total) return `<div class="empty" style="padding:14px">${esc(L('Bu ay yoxdur'))}</div>`;
  let a = 0; const stops = parts.map((p, i) => { const st = a; a += p.v / total * 360; return `${PAL[i % PAL.length]} ${st}deg ${a}deg`; }).join(',');
  return `<div style="display:flex;align-items:center;gap:14px"><div style="width:110px;height:110px;flex:none;border-radius:50%;background:conic-gradient(${stops});-webkit-mask:radial-gradient(circle,transparent 34px,#000 35px);mask:radial-gradient(circle,transparent 34px,#000 35px)"></div>
    <div class="legend" style="flex-direction:column;gap:4px;margin:0;min-width:0">${parts.map((p, i) => `<span style="--c:${PAL[i % PAL.length]}">${esc(p.k)} — <b class="num">${money(p.v)}</b> (${Math.round(p.v / total * 100)}%)</span>`).join('')}</div></div>`;
}
function groupSum(list, key) {
  const m = new Map(); for (const o of list) { const k = key(o) || L('Digər'); m.set(k, (m.get(k) || 0) + o.amount); }
  const arr = [...m.entries()].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
  if (arr.length > 7) { const rest = arr.splice(6); arr.push({ k: L('Digər'), v: rest.reduce((s, x) => s + x.v, 0) }); }
  return arr;
}
function renderReport(pg) {
  const td = today(), mon = pg.m || td.slice(0, 7), from = mon + '-01', last = C.addDays(C.addMonths(from, 1), -1), to = last < td ? last : td;
  const F = C.flow(db, from, to), P = C.flow(db, C.addMonths(from, -1), C.addDays(from, -1));
  const ops = db.ops.filter(o => o.date >= from && o.date <= to);
  const days = []; for (let d = from; d <= last; d = C.addDays(d, 1)) days.push(d);
  const per = days.map(d => { const f = C.flow(db, d, d); return { d, i: f.income, e: f.expense }; });
  const mx = Math.max(1, ...per.map(x => Math.max(x.i, x.e)));
  const diff = (a, b) => b ? ` <small class="${a >= b ? 'pay' : 'neg'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round((a - b) / b * 100))}%</small>` : '';
  const [y, m] = mon.split('-');
  return `<div class="page">${pageHead(L('Aylıq hesabat'))}
  <main style="padding-top:6px;padding-bottom:40px">
    <div class="monthbar"><button class="iconbtn" data-a="rmon" data-v="-1">‹</button><b>${esc(MONTHS()[+m - 1])} ${y}</b><button class="iconbtn" data-a="rmon" data-v="1" ${mon >= td.slice(0, 7) ? 'disabled style="opacity:.35"' : ''}>›</button></div>
    <div class="hero" style="margin:0 0 12px"><div class="hbal"><small>${esc(L('Ayın nəticəsi'))}</small><b class="num ${F.net < 0 ? 'neg-hero' : ''}">${money(F.net)}</b></div>
      <div class="hsplit"><div class="hio"><div style="min-width:0"><small>${esc(L('Gəlir'))}</small><b class="num">${money(F.income)}</b></div></div><div class="sep"></div><div class="hio"><div style="min-width:0"><small>${esc(L('Xərc'))}</small><b class="num">${money(F.expense)}</b></div></div></div></div>
    <div class="card">
      ${kv(esc(L('Gəlir')) + diff(F.income, P.income), money(F.income), 'pay')}${kv('&nbsp;&nbsp;💵 ' + esc(L('Nağd')), money(F.inCash))}${kv('&nbsp;&nbsp;💳 ' + esc(L('Kart')), money(F.inCard))}${F.payIn ? kv('&nbsp;&nbsp;' + esc(L('o cümlədən nisyədən ödəniş')), money(F.payIn), 'pay') : ''}
      ${kv(esc(L('Xərc')) + diff(F.expense, P.expense), money(F.expense), 'exp')}${kv('&nbsp;&nbsp;💵 ' + esc(L('Nağd')), money(F.outCash))}${kv('&nbsp;&nbsp;💳 ' + esc(L('Kart')), money(F.outCard))}
      ${kv(esc(L('Verilən nisyə (kassaya yazılmır)')), money(F.nisye), 'debt')}
      ${kv(esc(L('Günlük orta gəlir')), money(Math.round(F.income / Math.max(1, C.daysBetween(from, to) + 1))))}
      <div class="note" style="margin-top:6px">${esc(L('▲▼ — keçən ayla müqayisə'))}</div></div>
    <div class="section-title">${esc(L('Günlər üzrə gəlir və xərc'))}</div>
    <div class="card"><div class="bars">${per.map(x => `<i title="${x.d}"><b style="height:${x.i / mx * 100}%;background:var(--pay)"></b><b style="height:${x.e / mx * 100}%;background:var(--exp)"></b></i>`).join('')}</div>
      <div class="legend"><span style="--c:var(--pay)">${esc(L('Gəlir'))}</span><span style="--c:var(--exp)">${esc(L('Xərc'))}</span><span style="margin-left:auto;color:var(--muted)">1 — ${days.length}</span></div></div>
    <div class="section-title">${esc(L('Xərclər — kateqoriyalar'))}</div>
    <div class="card">${donut(groupSum(ops.filter(o => o.kind === 'out' && !o.job), o => o.cat || o.note), F.expense)}</div>
    <div class="section-title">${esc(L('Gəlirlər — mənbələr'))}</div>
    <div class="card">${donut(groupSum(ops.filter(o => o.kind === 'in' || o.kind === 'pay' || (o.kind === 'out' && o.job)).map(o => o.kind === 'out' ? Object.assign({}, o, { amount: -o.amount }) : o), o => o.kind === 'pay' ? L('Nisyədən ödəniş') : o.kind === 'out' ? cname(o.cid) || o.note : (o.src || (o.cid && cname(o.cid)) || o.note)).filter(p => p.v > 0), F.income)}</div>
    <button class="btn ghost" data-a="xlsxMonth" data-v="${from}|${to}">📊 ${esc(L('Bu ayı Excel-ə çıxar'))}</button>
  </main></div>`;
}
function renderAll(pg) {
  const ops = sortDesc(viewOps());
  let lastD = '', h = '';
  for (const o of ops) {
    if (o.date !== lastD) { if (lastD) h += '</div></div>'; h += `<div class="dgrp" data-d="${o.date}"><div class="dayhead"><b>${fmtDate(o.date)}</b></div><div class="list">`; lastD = o.date; }
    h += opRow(o);
  }
  if (lastD) h += '</div></div>';
  const chip = (g, v, l) => `<button class="chip ${pg[g] === v ? 'on' : ''}" data-a="allF" data-v="${g}|${v}">${esc(l)}</button>`;
  return `<div class="page">${pageHead(L('Bütün əməliyyatlar'))}
  <main style="padding-top:6px;padding-bottom:40px">
    <input class="search" id="tq" placeholder="🔍 ${esc(L('Ad, məbləğ, qeyd və ya tarix…'))}" autocomplete="off" value="${esc(pg.q || '')}">
    <div class="chips" style="margin:0 0 6px">${chip('k', '', L('Hamısı'))}${chip('k', 'in', L('Gəlir'))}${chip('k', 'out', L('Xərc'))}${chip('k', 'nisye', L('Nisyə'))}${chip('k', 'pay', L('Ödəniş'))}${chip('k', 'debt', L('Borclar'))}</div>
    <div class="two" style="margin:0 0 8px"><div><label style="margin-top:0">${esc(L('Tarixdən'))}</label><input class="field" id="tfrom" type="date" value="${esc(pg.from || '')}"></div><div><label style="margin-top:0">${esc(L('Tarixədək'))}</label><input class="field" id="tto" type="date" value="${esc(pg.to || '')}"></div></div>
    <div class="chips" style="margin:0 0 10px">${chip('m', '', L('Hər üsul'))}${chip('m', 'cash', '💵 ' + L('Nağd'))}${chip('m', 'card', '💳 ' + L('Kart'))}</div>
    <div id="alllist">${h || `<div class="empty">${esc(L('Hələ əməliyyat yoxdur'))}</div>`}</div><div class="empty hidden" id="aempty">${esc(L('Heç nə tapılmadı'))}</div>
  </main></div>`;
}
function filterAll() {
  const pg = topPage(); if (!pg || pg.kind !== 'all') return;
  const q = fold(pg.q || ''), qd = String(pg.q || '').replace(/[^\d]/g, '');
  let any = false;
  const kOk = k => !pg.k || (pg.k === 'debt' ? ['bin', 'brep', 'lout', 'lback'].includes(k) : k === pg.k);
  app.querySelectorAll('#alllist .row').forEach(r => {
    const ok = kOk(r.dataset.k) && (!pg.m || r.dataset.m === pg.m) && (!q || r.dataset.s.includes(q) || (qd.length > 1 && r.dataset.s.replace(/\D/g, '').includes(qd)));
    r.classList.toggle('hidden', !ok); if (ok) any = true;
  });
  const inRange = d => (!pg.from || d >= pg.from) && (!pg.to || d <= pg.to);
  app.querySelectorAll('#alllist .dgrp').forEach(g => {
    if (!inRange(g.dataset.d)) { g.querySelectorAll('.row').forEach(r => r.classList.add('hidden')); g.classList.add('hidden'); return; }
    g.classList.toggle('hidden', !g.querySelector('.row:not(.hidden)'));
  });
  any = !!app.querySelector('#alllist .dgrp:not(.hidden)');
  const e = document.getElementById('aempty'); if (e) e.classList.toggle('hidden', any || !allOps().length);
}
function filterCust(v) {
  const q = fold(v), qd = String(v).replace(/\D/g, '');
  let any = false;
  app.querySelectorAll('#plist .row').forEach(r => { const s = r.dataset.s || ''; const ok = !q || s.includes(q) || (qd.length > 1 && s.replace(/\D/g, '').includes(qd)); r.classList.toggle('hidden', !ok); if (ok) any = true; });
  const e = document.getElementById('qempty'); if (e) e.classList.toggle('hidden', any);
}

// ---------- XATIRLAT: bu gün ödəyəcəklər ----------
const TONES = ['', 'Yumşaq xatırlatma', 'Rəsmi bildiriş', 'Son xəbərdarlıq'];
function dueLends() { return C.parties(db, 'lend', today()).filter(g => g.left > 0 && g.due && g.due <= today()).sort((a, b) => b.overdue - a.overdue || b.left - a.left); }
function renderRemind() {
  const due = dueCustomers(), lends = dueLends();
  const sentN = due.filter(x => state.sent[x.c.id]).length;
  return `<div class="topbar"><div style="flex:1;min-width:0"><span class="sub">${esc(L('Toplu borc xatırlatması'))}</span><h1>${esc(L('Xatırlat'))}</h1></div></div>
  <main style="padding-top:6px">
    ${due.length ? `<div class="hm-card" style="display:flex;justify-content:space-between;align-items:center"><span class="note" style="font-weight:700">${esc(L('Ödəmə vaxtı çatıb: {0} nəfər', due.length))}</span><b class="num ${sentN === due.length ? 'pay' : ''}">${esc(L('{0}/{1} göndərilib', sentN, due.length))}</b></div>
      <div class="list">${due.map(({ c, s }) => {
        const tone = C.toneFor(s.overdue), sent = state.sent[c.id];
        return `<div class="row ${AGE[s.age]}"><button class="grow" style="text-align:left" data-a="openCust" data-v="${c.id}"><div class="t">${esc(c.name)} · <span class="num debt">${money(s.debt)}</span></div>
          <div class="s late">🔴 ${esc(lateTxt(s))}</div><div class="s">${esc(L(TONES[tone]))}${c.phone ? '' : ' · ' + esc(L('nömrə yoxdur'))}</div></button>
          ${c.phone ? `<button class="rbtn" data-a="call" data-v="c|${c.id}" style="background:#E8F1FF;color:#2563EB">${I.phone}</button>` : ''}
          <button class="rbtn ${sent ? 'sent' : ''}" data-a="quickWa" data-v="${c.id}" style="background:${sent ? 'var(--line2)' : '#16A34A'};color:${sent ? 'var(--pay)' : '#fff'}">${sent ? '✓' : I.wa}</button></div>`;
      }).join('')}</div>
      <div class="note" style="margin:10px 4px">${esc(L('Yaşıl düyməyə bir-bir basın: hər müştəriyə gecikməsinə uyğun hazır mesaj WhatsApp-da açılır. Göndərilənlər ✓ ilə işarələnir.'))}</div>`
      : `<div class="empty">🎉 ${esc(L('Bu gün ödəmə vaxtı çatan müştəri yoxdur'))}</div>`}
    ${lends.length ? `<div class="section-title">🤝 ${esc(L('Verdiyim borclar — qaytarma vaxtı çatıb ({0})', lends.length))}</div>
      <div class="list">${lends.map(g => `<div class="row"><button class="grow" style="text-align:left" data-a="openParty" data-v="lend|${esc(g.key)}"><div class="t">${esc(g.name)} · <span class="num debt">${money(g.left)}</span></div>
        <div class="s late">🔴 ${esc(partyDue(g))}</div></button>
        ${g.phone ? `<button class="rbtn" data-a="call" data-v="p|${esc(g.phone)}" style="background:#E8F1FF;color:#2563EB">${I.phone}</button>` : ''}
        <button class="rbtn" data-a="partyWa" data-v="lend|${esc(g.key)}" style="background:#16A34A;color:#fff">${I.wa}</button></div>`).join('')}</div>` : ''}
  </main>`;
}

// ---------- WhatsApp mesajı (müştəri nisyəsi) ----------
function waMessage(c, tone) {
  const s = cstate(c.id), shop = db.cfg.shop;
  const pays = db.ops.filter(o => o.kind === 'pay' && o.cid === c.id).sort(C.byWhen);
  const shopName = shop.name || L('mağazamız');
  let head;
  if (tone === 3) head = L('Hörmətli {0},', msgName(c.name)) + '\n' + L('Bu, son xəbərdarlıqdır. {0} qarşısında olan borcunuzun ödəmə müddəti {1} gün əvvəl başa çatıb.', shopName, s.overdue);
  else if (tone === 2) head = L('Hörmətli {0},', msgName(c.name)) + '\n' + (s.overdue ? L('{0} qarşısında {1} gün gecikmiş borcunuz mövcuddur.', shopName, s.overdue) : L('{0} qarşısında borcunuz mövcuddur.', shopName));
  else head = L('Salam, {0}! 😊', msgName(c.name)) + '\n' + (s.due && s.due > today() ? L('{0} üzrə nisyə borcunuzun ödəmə vaxtı yaxınlaşır.', shopName) : L('{0} üzrə nisyə borcunuzun ödəmə vaxtı çatıb.', shopName));
  let det;
  if (pays.length) det = L('İlkin borc: {0}', money(s.given)) + '\n' + L('Edilən ödənişlər:') + '\n' + pays.map(p => `• ${fmtDate(p.date)} — ${money(p.amount)}`).join('\n') + '\n' + L('Qalan borc: {0}', money(s.debt));
  else det = L('Borc məbləği: {0}', money(s.debt));
  if (s.due) det += '\n' + L('Ödəmə günü: {0}', fmtDate(s.due));
  const tail = tone === 3 ? L('Borcun təxirə salınmadan ödənilməsini xahiş edirik.') : tone === 2 ? L('Borcun ən qısa zamanda ödənilməsini xahiş edirik.') : L('İmkanınız olanda ödəyə bilərsiniz. Təşəkkür edirik!');
  let msg = head + '\n\n' + det + '\n\n' + tail;
  if (db.cfg.req.trim()) msg += '\n\n' + L('Ödəniş üçün:') + '\n' + db.cfg.req.trim();
  if (shop.name || shop.phone) msg += '\n\n' + [shop.name, shop.phone].filter(Boolean).join(' · ');
  return msg;
}
const waLink = (phone, text) => 'https://wa.me/' + (phone ? waNum(phone) : '') + '?text=' + encodeURIComponent(text);

// ---------- AYARLAR ----------
const srow = (a, v, icon, color, label, right) => `<button class="srow" data-a="${a}" ${v != null ? `data-v="${esc(v)}"` : ''}><span class="si" style="background:${color}">${icon}</span><span class="st"><span>${esc(label)}</span>${right || ''}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg></span></button>`;
const sw = on => `<i class="switch ${on ? 'on' : ''}"></i>`;
const lockType = () => { try { return localStorage.getItem('mfLockType') || 'pin'; } catch (e) { return 'pin'; } };
const bkDate = () => { const t = lsNum('mfPhoneBackup'); return t ? fmtShort(new Date(t).toISOString().slice(0, 10)) + '.' + new Date(t).getFullYear() : L('hələ yoxdur'); };
function renderSettings() {
  const sum = (hasNative && Android.summaryTime && Android.summaryTime()) || '';
  return `<div class="page">${pageHead(L('Ayarlar'))}
  <main style="padding-top:6px;padding-bottom:30px">
    <div class="slabel">${esc(L('Dükan'))}</div>
    <div class="sgroup">
      ${srow('shop', null, '🏪', '#3E63DD', L('Dükanın vizitkartı'), `<em>${esc(db.cfg.shop.name || L('yazılmayıb'))}</em>`)}
      ${srow('req', null, '💳', '#0E9384', L('Ödəniş rekvizitləri'), `<em>${esc(db.cfg.req.trim() ? L('yazılıb') : L('yoxdur'))}</em>`)}
      ${srow('tags', null, '🏷', '#D97706', L('Müştəri qrupları'), `<em>${db.cfg.tags.length}</em>`)}
    </div>
    <div class="slabel">${esc(L('Xatırlatmalar'))}</div>
    <div class="sgroup">
      ${srow('recs', null, '📌', '#E5484D', L('Sabit aylıq xərclər'), `<em>${db.recs.length || ''}</em>`)}
      ${srow('summary', null, '🔔', '#F76B15', L('Günün sonu kassa xatırlatması'), `<em>${esc(sum || L('sönülü'))}</em>`)}
      ${srow('dueTimeSet', null, '⏰', '#D97706', L('Borc xatırlatmasının saatı'), `<em>${esc((hasNative && Android.dueTime && Android.dueTime()) || '10:00')}</em>`)}
    </div>
    ${hasNative && Android.notifAllowed && !Android.notifAllowed() ? `<div class="bad-box" style="margin:0 0 12px">🔕 ${esc(L('Bildirişlər telefonun Ayarlarında söndürülüb — xatırlatmalar gəlməyəcək.'))}<button class="btn primary" style="margin-top:8px" data-a="notifOpen">${esc(L('Bildirişləri aç'))}</button></div>` : ''}
    <div class="slabel">${esc(L('Ehtiyat nüsxə'))}</div>
    <div class="sgroup">
      ${srow('openSync', null, '☁', '#0090FF', L('Google Drive'), `<em>${sync.account ? (sync.status === 'error' ? '⚠ ' : '✓ ') + esc(sync.account) : esc(L('qoşulmayıb'))}</em>`)}
      ${srow('bkMenu', null, '🗂', '#8E4EC6', L('Ehtiyat nüsxə faylı'), '')}
    </div>
    <div class="slabel">${esc(L('Hesabatlar'))}</div>
    <div class="sgroup">
      ${srow('openReport', null, '📈', '#3E63DD', L('Aylıq hesabat'), '')}
      ${srow('xlsx', null, '📊', '#16A34A', L('Excel faylı kimi yadda saxla'), '')}
    </div>
    <div class="slabel">${esc(L('Digər'))}</div>
    <div class="sgroup">
      ${srow('openSecurity', null, '🔒', '#E5484D', L('Təhlükəsizlik'), '')}
      ${srow('langPick', null, '🌐', '#0E9384', L('Dil'), `<em>${esc((LANGS.find(l => l[0] === lang) || LANGS[0])[1])}</em>`)}
      ${srow('theme', null, '🌓', '#6E56CF', L('Tema'), `<em>${esc(themeLabel(theme))}</em>`)}
      ${isPc() && Android.setPcMini ? srow('pcMiniSet', null, '📱', '#3E63DD', L('Saatın yanında kiçik pəncərə'), sw(pcMini)) : ''}
      ${srow('openTrash', null, '🗑', '#8B8D98', L('Zibil qutusu (30 gün)'), `<em>${db.trash.length || ''}</em>`)}
      ${srow('openPrivacy', null, '🛡', '#30A46C', L('Məxfilik siyasəti'), '')}
      ${srow('checkUpdate', null, '🔄', '#3E63DD', L('Yeniləməni yoxla'), `<em>${esc(APP_VERSION)}</em>`)}
    </div>
    <div class="sfoot"><span>${esc(APP_NAME)} ${esc(APP_VERSION)}</span><span>${esc(L('Aylıq ehtiyat nüsxə'))}: ${esc(bkDate())}</span></div>
  </main></div>`;
}
// Google Drive: vəziyyət və əməliyyatlar menyu kimi
function renderSync() {
  const st = { idle: '', syncing: L('göndərilir…'), ok: L('hər şey göndərilib ✓'), error: L('xəta: {0}', sync.msg) }[sync.status] || '';
  const last = sync.last ? new Date(sync.last) : null;
  const R = state.checkResult;
  return `<div class="page">${pageHead(L('Google Drive'))}
  <main style="padding-top:6px;padding-bottom:30px">
    ${sync.account ? `<div class="card"><b>✅ ${esc(sync.account)}</b><div class="note">${esc(L('Hər dəyişiklik avtomatik Google Drive-a göndərilir'))}${st ? ' · ' + esc(st) : ''}<br>${esc(last ? L('Son uğurlu sinxron: {0}', pad(last.getDate()) + '.' + pad(last.getMonth() + 1) + '.' + last.getFullYear() + ' ' + pad(last.getHours()) + ':' + pad(last.getMinutes())) : L('Son uğurlu sinxron: hələ olmayıb'))}<br><b class="${sync.pending ? 'neg' : 'pay'}">${esc(sync.pending ? L('Göndərilməmiş dəyişiklik: {0}', sync.pending) : L('Göndərilməmiş dəyişiklik yoxdur ✓'))}</b></div></div>
      ${R ? (R.none ? `<div class="bad-box">${esc(L('Google-da hələ surət yoxdur'))}</div>` : R.same ? `<div class="ok-box">✓ ${esc(L('Google-dakı surət telefondakı ilə tam eynidir'))}</div>` : `<div class="bad-box">${esc(L('Fərq var: Google-dakı surət telefondakı ilə eyni deyil.'))}<br>${esc(L('Telefon: {0} müştəri · {1} əməliyyat · {2} borc', R.a.customers, R.a.ops, R.a.debts))}<br>${esc(L('Google: {0} müştəri · {1} əməliyyat · {2} borc', R.b.customers, R.b.ops, R.b.debts))}${(R.diff || []).length ? '<br><br>' + R.diff.slice(0, 10).map(x => '• ' + esc(x)).join('<br>') : ''}<br><br>${esc(L('Telefondakını Google-a yükləmək üçün «Sinxron et» basın.'))}</div>`) : ''}
      <div class="sgroup">
        ${srow('syncNow', null, '🔄', '#0090FF', L('Sinxron et'), '')}
        ${srow('checkBackup', null, '🔍', '#12A594', L('Ehtiyat nüsxəni yoxla'), '')}
        ${srow('syncUnlink', null, '⛓', '#E5484D', L('Google hesabından ayır'), '')}
      </div>`
    : `<div class="card"><div class="note" style="margin:0">${esc(L('Google hesabını qoşun: hər dəyişiklik avtomatik öz Google Drive-ınıza yazılsın. Telefon dəyişəndə eyni Gmail ilə hər şey geri gəlir.'))}</div></div>
      <div class="sgroup">${srow('syncLink', null, '☁', '#0090FF', L('Google Drive-a qoş'), '')}</div>`}
  </main></div>`;
}
// Təhlükəsizlik: hamısı bir menyuda
function renderSecurity() {
  const pin = hasNative && Android.pinSet && Android.pinSet();
  const bioOk = hasNative && Android.bioAvailable && Android.bioAvailable();
  const al = +(cfgv('alock') || 0);
  return `<div class="page">${pageHead(L('Təhlükəsizlik'))}
  <main style="padding-top:6px;padding-bottom:30px">
    <div class="slabel">${esc(L('Kilid'))}</div>
    <div class="sgroup">
      ${srow('pin', null, '🔒', '#E5484D', L('Giriş kilidi (PIN və ya naxış)'), `<em>${esc(pin ? (lockType() === 'pattern' ? L('naxış') : L('PIN kod') + ' · ' + L('{0} rəqəm', Android.pinLength())) : L('yoxdur'))}</em>`)}
      ${pin && bioOk ? srow('bio', null, '☝', '#12A594', L('Barmaq izi ilə aç'), sw(Android.bioEnabled())) : ''}
      ${srow('alock', null, '⏱', '#6E56CF', L('Avtomatik kilid'), `<em>${esc(al ? L('{0} dəqiqə', al) : L('heç vaxt'))}</em>`)}
      ${state.decoy || !pin ? '' : srow('dany', null, '🎭', '#6E56CF', L('Səhv PIN-də saxta hesab'), sw(cfgv('dany') !== false))}
      ${state.decoy ? '' : srow('dpin', null, '🕶', '#3E63DD', L('Gizli PIN'), `<em>${esc(cfgv('dpin') ? L('qoyulub') : L('yoxdur'))}</em>`)}
      ${srow('owner', null, '📞', '#0E9384', L('Kilid ekranında yazı'), `<em>${esc(cfgv('owner') ? L('var') : L('yoxdur'))}</em>`)}
    </div>
    <div class="slabel">${esc(L('Məxfilik'))}</div>
    <div class="sgroup">
      ${hasNative && Android.secureOn ? srow('secure', null, '📵', '#F76B15', L('Ekran şəklini qadağan et'), sw(Android.secureOn())) : ''}
      ${srow('nhide', null, '🔕', '#D97706', L('Bildirişlərdə məbləği gizlət'), sw(!!cfgv('nhide')))}
      ${srow('gpw', null, '🔐', '#0090FF', L('Google faylının şifrəsi'), `<em>${sync.encNeed ? '⚠ ' : ''}${esc(encPw() ? L('açıq') : L('sönülü'))}</em>`)}
      ${srow('openDevs', null, '🖥', '#12A594', L('Qoşulu cihazlar'), `<em>${sync.account ? db.devs.filter(d => !d.cmd).length : ''}</em>`)}
    </div>
    ${isPc() ? `<div class="note" style="margin:0 6px">${esc(L('«Ekran şəklini qadağan et» açıq olanda ekran paylaşılanda (Zoom, Teams, AnyDesk…) proqramın pəncərəsi görünmür.'))}</div>` : ''}
  </main></div>`;
}
const fmtTs = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function renderDevs() {
  const list = db.devs.slice().sort((a, b) => (a.id === myDev ? -1 : b.id === myDev ? 1 : (b.l || 0) - (a.l || 0)));
  return `<div class="page">${pageHead(L('Qoşulu cihazlar'))}
  <main style="padding-top:6px;padding-bottom:30px">
    ${!sync.account ? `<div class="card"><div class="note" style="margin:0">${esc(L('Google hesabı qoşulmayıb'))}</div></div>` : `
    <div class="note" style="margin:0 6px 10px">${esc(L('Bu Google bazasına qoşulu telefon və kompüterlər. Lazımsız cihazı ayıra və ya ondakı məlumatları silə bilərsiniz (Google-dakı məlumatlar qalır).'))}</div>
    ${list.map(d => {
      const me = d.id === myDev, st = d.cmd === 'wipe' ? L('məlumatları silinir / silinib') : d.cmd === 'unlink' ? L('ayrılır / ayrılıb') : '';
      return `<div class="card devcard"><div class="devrow"><span class="devic">${d.k === 'pc' ? '💻' : '📱'}</span><span class="grow"><b>${esc(d.n || '?')}</b>${me ? ` <i class="tagme">${esc(L('bu cihaz'))}</i>` : ''}<small>${esc(st || L('Son: {0}', fmtTs(d.l || d.u || 0)))}</small></span></div>
        ${me ? '' : d.cmd ? `<button class="btn ghost" data-a="devDrop" data-v="${d.id}">✕ ${esc(L('Siyahıdan çıxar'))}</button>` : `<div class="two"><button class="btn ghost" data-a="devUnlink" data-v="${d.id}">⛓ ${esc(L('Ayır'))}</button><button class="btn danger" data-a="devWipe" data-v="${d.id}">🗑 ${esc(L('Məlumatları sil'))}</button></div>`}</div>`;
    }).join('')}`}
  </main></div>`;
}
function trashLabel(e) {
  if (e.kind === 'cust') return L('Müştəri: {0}', e.cust.name) + (e.ops.length ? ' (' + L('{0} əməliyyat', e.ops.length) + ')' : '');
  if (e.kind === 'rec') return L('Sabit xərc: {0}', e.rec.name);
  if (e.kind === 'debt') return L(e.debt.side === 'lend' ? 'Borc verdim' : 'Borc aldım') + ' · ' + e.debt.name + ' — ' + money(e.debt.amount);
  const o = e.op;
  let nm = '';
  if (o.cid) nm = opCust(o) || ((db.trash.find(x => x.kind === 'cust' && x.cust.id === o.cid) || { cust: {} }).cust.name) || '';
  else if (o.did) nm = (debtRec(o.did) || {}).name || '';
  return L(KIND[o.kind].t) + (nm ? ' · ' + nm : o.note ? ' · ' + o.note : '') + ' — ' + money(o.amount);
}
function renderTrash() {
  const left = e => Math.max(0, TRASH_DAYS - Math.floor((Date.now() - e.at) / 86400000));
  return `<div class="page">${pageHead(L('Zibil qutusu'))}
  <main style="padding-top:6px;padding-bottom:40px">
    <div class="note" style="margin:0 4px 10px">${esc(L('Silinən qeydlər burada 30 gün saxlanılır, sonra avtomatik həmişəlik silinir.'))}</div>
    ${db.trash.length ? `<div class="two" style="margin-bottom:10px"><button class="btn ghost" style="margin:0" data-a="restoreSel" ${state.trashSel.size ? '' : 'disabled style="opacity:.45;margin:0"'}>${esc(L('Seçilmişləri bərpa et ({0})', state.trashSel.size))}</button><button class="btn payb" style="margin:0" data-a="restoreAll">${esc(L('Hamısını bərpa et'))}</button></div>
      <button class="pinlink" style="margin:0 4px 8px" data-a="trashSelAll">${esc(db.trash.every(e => state.trashSel.has(e.id)) ? L('Seçimi götür') : L('Hamısını seç'))}</button>
      <div class="list">${db.trash.map(e => `<div class="row"><input type="checkbox" class="tchk" data-a="trashSel" data-v="${e.id}" ${state.trashSel.has(e.id) ? 'checked' : ''}><div class="grow"><div class="t">${esc(trashLabel(e))}</div><div class="s">${esc(L('{0} gün qalıb', left(e)))}</div></div>
      <button class="mini" data-a="restore" data-v="${e.id}">${esc(L('Qaytar'))}</button></div>`).join('')}</div>
      <button class="btn danger" data-a="emptyTrash">${esc(L('Zibil qutusunu boşalt'))}</button>` : `<div class="empty">${esc(L('Zibil qutusu boşdur'))}</div>`}
  </main></div>`;
}
function renderRecs() {
  const st = C.recStatus(db, today());
  return `<div class="page">${pageHead(L('Sabit aylıq xərclər'), `<button data-a="recEdit">${I.plus}</button>`)}
  <main style="padding-top:6px;padding-bottom:40px">
    <div class="note" style="margin:0 4px 10px">${esc(L('İcarə, kommunal, internet kimi hər ay təkrarlanan ödənişlər. Ödəmə gününə 3 gün qalmış bildiriş gəlir; «Ödədim» basanda xərc kassaya yazılır.'))}</div>
    ${st.length ? `<div class="list">${st.map(x => `<div class="row"><button class="grow" style="text-align:left" data-a="recEdit" data-v="${x.r.id}"><div class="t">${esc(x.r.name)}${x.month !== today().slice(0, 7) ? ' (' + esc(x.month) + ')' : ''} · <span class="num">${money(x.r.amount)}</span></div>
      <div class="s">${esc(L('Hər ayın {0}-i', x.r.day))} · ${x.r.method === 'card' ? '💳 ' + esc(L('Kart')) : '💵 ' + esc(L('Nağd'))} · ${x.paid ? `<span class="pay">${esc(L('bu ay ödənilib ✓'))}</span>` : x.days < 0 ? `<span class="neg">${esc(L('{0} gün keçib', Math.abs(x.days)))}</span>` : x.days === 0 ? esc(L('bu gün')) : esc(L('{0} gün qalıb', x.days))}</div></button>
      ${x.paid ? '' : `<button class="mini" data-a="recPay" data-v="${x.r.id}|${x.month}">${esc(L('Ödədim'))}</button>`}</div>`).join('')}</div>` : `<div class="empty">${esc(L('Hələ sabit xərc yoxdur.'))}<br>${esc(L('Yuxarıdakı «+» ilə əlavə edin.'))}</div>`}
  </main></div>`;
}

// ---------- Məxfilik siyasəti (4 dildə) ----------
const PP_COLORS = ['#0E9384', '#E5484D', '#3E63DD', '#16A34A', '#0090FF', '#D97706', '#8E4EC6', '#12A594', '#F76B15', '#D9B45A'];
function renderPrivacy() {
  const P = I18N.privacy[lang] || I18N.privacy.az;
  return `<div class="page">${pageHead(L('Məxfilik siyasəti'))}<main style="padding-top:6px;padding-bottom:40px">
    <div class="pp-intro"><b class="pp-it">${esc(P.intro.split('\n')[0])}</b>${esc(P.intro.split('\n').slice(1).join('\n'))}</div>
    <div id="ppList">${P.items.map(([h, l], i) => `<details class="pp-item${i === 1 ? ' warn' : ''}" style="--c:${i === 1 ? '#E5484D' : PP_COLORS[i]}"${i === 0 ? ' open' : ''}>
      <summary class="pp-head"><span class="pp-num">${pad(i + 1)}</span><span class="pp-title">${esc(h)}</span><span class="pp-chev">›</span></summary>
      <div class="pp-body">${l.map((x, j) => `<p><b class="pp-sub">${i + 1}.${j + 1}</b>${esc(x)}</p>`).join('')}</div></details>`).join('')}</div>
    <div class="pp-foot">${esc(P.foot)}</div></main></div>`;
}
app.addEventListener('click', e => {
  const sm = e.target.closest('.pp-head');
  if (!sm) return;
  e.preventDefault();
  const d = sm.parentElement, b = d.querySelector('.pp-body');
  const close = x => { const bb = x.querySelector('.pp-body'); bb.style.height = bb.scrollHeight + 'px'; void bb.offsetHeight; bb.style.height = '0px'; bb.style.opacity = '0'; setTimeout(() => { x.open = false; bb.style.cssText = ''; }, 320); };
  if (d.open) return close(d);
  document.querySelectorAll('#ppList details[open]').forEach(x => { if (x !== d) close(x); });
  d.open = true; b.style.height = '0px'; b.style.opacity = '0'; void b.offsetHeight;
  b.style.height = b.scrollHeight + 'px'; b.style.opacity = '1';
  setTimeout(() => { b.style.cssText = ''; d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 340);
});

// ---------- formalar ----------
const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
const picked = g => { const b = app.querySelector(`[data-group="${g}"] .on`); return b ? b.dataset.v.split('|')[1] : null; };
const fAmount = (v, label) => `<label>${esc(label || L('Məbləğ'))}</label><input class="field big num" id="f_amount" inputmode="decimal" placeholder="0" value="${esc(v || '')}" autocomplete="off">
  <div class="calcbar"><button data-a="calcOp" data-v="+">+</button><button data-a="calcOp" data-v="-">−</button><button data-a="calcOp" data-v="*">×</button><button data-a="calcOp" data-v="/">÷</button><span class="calcres num" id="calcres"></span></div>`;
const fMethod = (v, withNisye) => `<label>${esc(L('Ödəniş üsulu'))}</label><div class="seg" data-group="method"><button class="${v !== 'card' && v !== 'nisye' ? 'on' : ''}" data-a="pick" data-v="method|cash">💵 ${esc(L('Nağd'))}</button><button class="${v === 'card' ? 'on' : ''}" data-a="pick" data-v="method|card">💳 ${esc(L('Kart'))}</button>${withNisye ? `<button class="debt ${v === 'nisye' ? 'on' : ''}" data-a="pick" data-v="method|nisye">📝 ${esc(L('Nisyə'))}</button>` : ''}</div>`;
const fDate = (o, d) => `<div class="two"><div><label>${esc(L('Tarix'))}</label><input class="field" id="f_date" type="date" value="${o && o.date || d || today()}" max="${today()}"></div><div><label>${esc(L('Saat'))}</label><input class="field" id="f_time" type="time" value="${o && o.time || nowHm()}"></div></div>`;
const fNote = (v, label, ph) => `<label>${esc(label || L('Qeyd'))}</label><input class="field" id="f_note" value="${esc(v || '')}" placeholder="${esc(ph || '')}" autocomplete="off">`;
const saveBtn = (a, label, cls) => `<button class="btn ${cls || 'primary'}" data-a="${a}">${esc(label || L('Yadda saxla'))}</button>`;
const fWho = lbl => `<label>${esc(lbl || L('Müştəri'))}</label><div style="display:flex;gap:8px"><input class="field" id="f_name" placeholder="${esc(L('Ad yazın və ya seçin'))}" autocomplete="off"><button class="iconbtn" data-a="contact">📇</button></div>
  <div class="whosug" id="whosug"></div>`;
const dueChips = base => [['+' + L('{0} gün', 3), 3], ['+' + L('{0} gün', 7), 7], ['✍️ ' + L('Əl ilə'), 'hand']].map(([l, v]) => `<button class="chip" data-a="dueSet" data-v="${v}"${base ? ` data-base="${esc(base)}"` : ''}>${esc(l)}</button>`).join('');
const fDue = (due, label) => `<label>${esc(label || L('Ödəmə günü'))}</label><div class="chips" style="margin:0 0 8px">${dueChips()}</div>
  <input class="field" id="f_due" type="date" value="${esc(due || '')}">`;
// yazdıqca hərfə uyğun təkliflər (gəlir mənbəyi, xərc kateqoriyası)
const srcList = () => [...new Set(db.ops.filter(o => o.src).map(o => o.src))];
const catList = () => [...new Set(db.ops.filter(o => o.cat).map(o => o.cat))];
const fSuggest = (id, label, v, ph) => `<label>${esc(label)}</label><input class="field" id="${id}" value="${esc(v || '')}" placeholder="${esc(ph || '')}" autocomplete="off"><div class="chips" id="${id}_sug" style="margin-top:8px"></div>`;
function suggest(id) {
  const inp = document.getElementById(id), box = document.getElementById(id + '_sug');
  if (!inp || !box) return;
  const list = id === 'f_src' ? srcList() : catList();
  const q = fold(inp.value);
  const m = list.filter(x => !q || (fold(x).includes(q) && fold(x) !== q)).sort((a, b) => (fold(a).startsWith(q) ? 0 : 1) - (fold(b).startsWith(q) ? 0 : 1) || a.localeCompare(b, 'az')).slice(0, 8);
  box.innerHTML = m.map(x => `<button class="chip" data-a="sugPick" data-v="${esc(id)}|${esc(x)}">${esc(x)}</button>`).join('');
}
function readAmount() {
  const v = C.evalExpr(val('f_amount'));
  if (v == null || isNaN(v) || v <= 0) { toast(L('Məbləği düzgün yazın')); const e = document.getElementById('f_amount'); if (e) { e.focus(); e.classList.add('shake'); setTimeout(() => e.classList.remove('shake'), 400); } return 0; }
  return v;
}
// «Əlavə xərc (varsa)»: boşdursa 0, səhvdirsə NaN
function readExtra() { const t = val('f_extra').trim(); if (!t) return 0; const v = C.evalExpr(t); return v == null || isNaN(v) || v < 0 ? NaN : v; }
// müştəri işinin xərci — gəlirdən çıxılır (kassadan nağd çıxır)
// of = işin öz yazısı (gəlir / nisyə): o silinəndə xərci də onunla zibil qutusuna gedir və onunla qaytarılır
function addJobCost(extra, cid, who, date, time, of) {
  if (!extra) return;
  const why = ((document.getElementById('f_extra_why') || {}).value || '').trim();
  newOp({ kind: 'out', job: 1, of: of ? of.id : '', cid: cid || '', amount: extra, method: 'cash', cat: L('Əlavə xərc'), note: why || who, why, date, time });
}
const readDate = () => { let d = val('f_date') || today(); if (d > today()) d = today(); return d; };

function renderSheet(s) {
  const o = s.id ? db.ops.find(x => x.id === s.id) : null;
  const delBtn = o ? `<button class="btn danger" data-a="delOp" data-v="${o.id}">${esc(L('Sil'))}</button>` : '';
  const opt = (a, v, bg, col, ic, t, sub) => `<button class="addopt" data-a="${a}" data-v="${v}"><span class="addic" style="background:${bg};color:${col};font-size:22px">${ic}</span><div><b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div></button>`;
  switch (s.kind) {
    case 'add': return `<h2>${esc(L('Yeni əməliyyat'))}</h2><div class="addgrid">
      ${opt('add', 'in', 'var(--pay-soft)', 'var(--pay)', '⬇', L('Gəlir'), L('Nağd, kart və ya nisyə'))}
      ${opt('add', 'out', 'var(--exp-soft)', 'var(--exp)', '⬆', L('Xərc'), L('Kateqoriya ilə'))}
      ${opt('newDebt', 'lend|', 'var(--amber-soft)', 'var(--amber)', '🤝', L('Borc verdim'), '')}
      ${opt('newDebt', 'borrow|', 'var(--exp-soft)', 'var(--exp)', '📥', L('Borc aldım'), '')}
    </div><button class="btn ghost" data-a="newCust">👤 ${esc(L('Yeni müştəri'))}</button>`;
    case 'in': {
      const m = (o && o.method) || 'cash';
      return `<h2>${esc(o ? L('Düzəliş: gəlir') : L('Gəlir'))}</h2>
      ${o ? (o.cid ? `<div class="whofix">👤 <b>${esc(opCust(o))}</b></div>` : '') : `${fWho(L('Müştəri (istəyə bağlı)'))}<label>${esc(L('Telefon (istəyə bağlı)'))}</label><input class="field" id="f_phone" type="tel" inputmode="tel" value="+994 " autocomplete="off">`}
      ${fSuggest('f_src', L('Gəlir mənbəyi'), o ? o.src || '' : '', L('məs. satış, təmir'))}
      ${fAmount(o ? amountInput(o.amount) : '')}${fMethod(m, !o)}
      ${o ? '' : `<label>${esc(L('Əlavə xərc (varsa)'))}</label><input class="field num" id="f_extra" inputmode="decimal" placeholder="0" autocomplete="off"><input class="field" id="f_extra_why" placeholder="${esc(L('Xərcin səbəbi (məs. ekran yapışqanı)'))}" autocomplete="off" style="margin-top:6px">`}
      <div id="nisyebox" class="hidden"><div class="note" style="margin-top:8px">📝 ${esc(L('Nisyə gündəlik gəlirə yazılmır. Müştəri ödəyəndə ödənən məbləğ həmin günün gəliri olur və onun nisyəsindən çıxılır.'))}</div>
        ${fDue(C.addDays(today(), 7))}</div>
      ${fNote(o && o.note, L('Qeyd'), '')}${fDate(o, s.date)}
      ${saveBtn('saveIn', L('Yadda saxla'), 'payb')}${delBtn}`;
    }
    case 'out': return `<h2>${esc(o ? L('Düzəliş: xərc') : L('Xərc'))}</h2>
      ${fSuggest('f_cat', L('Kateqoriya'), o ? o.cat || '' : '', L('məs. Mal alışı, Yol, İcarə'))}
      ${fAmount(o ? amountInput(o.amount) : '')}${fMethod(o && o.method)}${fNote(o && o.note, L('Nəyə xərcləndi'), L('məs. nahar'))}${fDate(o, s.date)}
      ${saveBtn('saveOut', L('Yadda saxla'), 'expb')}${delBtn}`;
    case 'nisye': {
      const due = o ? o.due || '' : s.due || C.addDays(today(), 7);
      return `<h2>${esc(o ? L('Düzəliş: nisyə') : L('Nisyə yaz'))}</h2>
      ${s.cid || o ? `<div class="whofix">👤 <b>${esc(o ? opCust(o) : cname(s.cid))}</b></div>` : fWho()}
      ${s.cid || o ? '' : `<label>${esc(L('Telefon (istəyə bağlı)'))}</label><input class="field" id="f_phone" type="tel" inputmode="tel" value="+994 " autocomplete="off">`}
      ${o && o.src ? fSuggest('f_src', L('Gəlir mənbəyi'), o.src, '') : ''}
      ${fAmount(o ? amountInput(o.amount) : '')}
      ${o ? '' : `<label>${esc(L('Əlavə xərc (varsa)'))}</label><input class="field num" id="f_extra" inputmode="decimal" placeholder="0" autocomplete="off"><input class="field" id="f_extra_why" placeholder="${esc(L('Xərcin səbəbi (məs. ekran yapışqanı)'))}" autocomplete="off" style="margin-top:6px">`}
      ${fNote(o && o.note, L('Qeyd (malın adı və s.)'), L('məs. 2 kisə un'))}
      ${fDate(o)}${fDue(due)}
      ${saveBtn('saveNisye', L('Yadda saxla'), 'debtb')}${delBtn}`;
    }
    case 'pay': {
      const cid = o ? o.cid : s.cid;
      const st = cid ? cstate(cid) : null;
      return `<h2>${esc(o ? L('Düzəliş: ödəniş') : L('Nisyədən ödəniş al'))}</h2>
      ${cid ? `<div class="whofix">👤 <b>${esc(o ? opCust(o) : cname(cid))}</b>${st && !o ? ` · ${esc(L('borc'))}: <b class="debt num">${money(st.debt)}</b>${st.advance ? ` · ${esc(L('avans'))}: <b class="pay num">+${money(st.advance)}</b>` : ''}` : ''}</div>` : fWho()}
      ${fAmount(o ? amountInput(o.amount) : s.full ? amountInput(s.full) : '', L('Alınan məbləğ'))}
      ${st && st.debt > 0 && !o ? `<div class="chips" style="margin:6px 0 0"><button class="chip" data-a="fillAmt" data-v="${st.debt}">${esc(L('Tam borc: {0}', money(st.debt)))}</button></div>` : ''}
      <div class="note" id="payinfo" style="margin-top:6px"></div>
      ${fMethod(o && o.method)}${fNote(o ? o.note : s.full ? L('Borc tam bağlandı') : '', L('Qeyd'), '')}${fDate(o)}
      ${saveBtn('savePay', L('Ödənişi yaz'), 'payb')}${delBtn}`;
    }
    case 'cust': {
      const c = s.id ? cust(s.id) : null;
      const tags = c ? c.tags || [] : [];
      return `<h2>${esc(c ? L('Müştərini düzəlt') : L('Yeni müştəri'))}</h2>
      <label>${esc(L('Ad'))}</label><div style="display:flex;gap:8px"><input class="field" id="f_name" value="${esc(c ? c.name : '')}" autocomplete="off"><button class="iconbtn" data-a="contact">📇</button></div>
      ${c ? '' : '<div class="whosug" id="whosug"></div>'}
      <label>${esc(L('Telefon'))}</label><input class="field" id="f_phone" type="tel" inputmode="tel" value="${esc(C.fmtPhone(c ? c.phone || '' : '') || '+994 ')}" autocomplete="off">
      <label>${esc(L('Qruplar'))}</label><div class="chips" style="margin:0" data-group="tags">${db.cfg.tags.map(t => `<button class="chip ${tags.includes(t) ? 'on' : ''}" data-a="tagToggle" data-v="${esc(t)}">${esc(tagName(t))}</button>`).join('')}</div>
      ${c ? '' : `<div class="card" style="margin-top:14px"><b>🛠 ${esc(L('Görülən iş (istəyə bağlı)'))}</b>
        <label>${esc(L('Görülən işin dəyəri'))}</label><input class="field num" id="f_work" inputmode="decimal" placeholder="0" autocomplete="off">
        ${fMethod('cash', true)}
        <div id="nisyebox" class="hidden">
          <label>${esc(L('İlkin ödəniş (varsa)'))}</label><input class="field num" id="f_paid" inputmode="decimal" placeholder="0" autocomplete="off">
          <div class="note" id="f_left" style="margin-top:8px"></div>
          ${fDue(C.addDays(today(), 7))}
        </div>
        <label>${esc(L('Əlavə xərc (varsa)'))}</label><input class="field num" id="f_extra" inputmode="decimal" placeholder="0" autocomplete="off"><input class="field" id="f_extra_why" placeholder="${esc(L('Xərcin səbəbi (məs. ekran yapışqanı)'))}" autocomplete="off" style="margin-top:6px">
        ${fDate()}</div>`}
      ${saveBtn('saveCust')}${c && db.customers.length > 1 ? `<button class="btn ghost" data-a="mergeOpen" data-v="${c.id}">🔗 ${esc(L('Başqa müştəri ilə birləşdir'))}</button>` : ''}`;
    }
    case 'merge': { // dublikat müştəri: hamısı seçilən müştəriyə keçir
      const c = cust(s.id); if (!c) return '';
      const others = db.customers.filter(x => x.id !== c.id).sort((a, b) => a.name.localeCompare(b.name, 'az'));
      return `<h2>🔗 ${esc(L('Birləşdir: {0}', c.name))}</h2><div class="note">${esc(L('Hansı müştəri ilə birləşdirilsin? «{0}»-in bütün nisyə və ödənişləri seçdiyiniz müştəriyə keçəcək, «{0}» siyahıdan silinəcək.', c.name))}</div>
      <input class="search" id="mq" placeholder="🔍 ${esc(L('Ad və ya nömrə…'))}" autocomplete="off" style="margin-top:10px">
      <div class="list" id="mlist">${others.map(x => `<button class="row" data-a="mergeTo" data-v="${x.id}" data-s="${esc(fold(x.name + ' ' + (x.phone || '') + ' ' + (x.phone || '').replace(/\D/g, '')))}"><span class="avatar">${esc(initials(x.name))}</span><div class="grow"><div class="t">${esc(x.name)}</div><div class="s">${esc(x.phone || L('nömrə yoxdur'))}</div></div></button>`).join('')}</div>`;
    }
    case 'debt': { // borc verdim / aldım: yeni və ya düzəliş
      const d = s.id ? debtRec(s.id) : null, side = d ? d.side : s.side, lend = side === 'lend';
      const g = !d && s.key ? partyOf(side, s.key) : null;
      const names = [...new Set(db.debts.filter(x => x.side === side).map(x => x.name))];
      return `<h2>${esc(d ? L('Borcu düzəlt') : lend ? L('Borc verdim') : L('Borc aldım'))}</h2>
      <label>${esc(lend ? L('Kimə?') : L('Kimdən?'))}</label><div style="display:flex;gap:8px"><input class="field" id="f_name" list="dl_names" value="${esc(d ? d.name : g ? g.name : '')}" autocomplete="off"><button class="iconbtn" data-a="contact">📇</button></div>
      <datalist id="dl_names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <label>${esc(L('Telefon (istəyə bağlı)'))}</label><input class="field" id="f_phone" type="tel" inputmode="tel" value="${esc(C.fmtPhone(d ? d.phone || '' : g ? g.phone : '') || '+994 ')}" autocomplete="off">
      ${fAmount(d ? amountInput(d.amount) : '')}
      ${d && d.total ? `<div class="note" style="margin-top:6px">${esc(L('Faizlə qaytarılacaq cəmi: {0}', money(d.total)))}</div>` : ''}
      ${fDate(d)}
      ${fDue(d ? d.due : '', L('Qaytarma günü'))}
      <div class="note" style="margin-top:6px">${esc(L('Qaytarma gününə 3 gün qalmış hər gün xatırladılır.'))}</div>
      ${fNote(d && d.note, L('Qeyd'), '')}
      ${saveBtn('saveDebt', L('Yadda saxla'), lend ? 'debtb' : 'expb')}${d ? `<button class="btn danger" data-a="delDebt" data-v="${d.id}">${esc(L('Sil'))}</button>` : ''}`;
    }
    case 'back': { // qaytarma: verdiyim borc qaytarıldı / aldığım borcu qaytardım
      const lend = s.side === 'lend', open = C.parties(db, s.side, today()).filter(g => g.left > 0), g = s.key && open.find(x => x.key === s.key);
      return `<h2>${esc(lend ? L('Borc qaytarıldı') : L('Borcu qaytardım'))}</h2>
      ${open.length ? `<label>${esc(lend ? L('Kim qaytardı?') : L('Kimə qaytardım?'))}</label><div class="chips" data-group="who">${open.map(x => `<button class="chip ${g && g.key === x.key ? 'on' : ''}" data-a="pickWho" data-v="${esc(x.key)}" data-left="${x.left}">${esc(x.name)} · ${money(x.left)}</button>`).join('')}</div>
      ${fAmount(g ? amountInput(g.left) : '')}${fNote('', L('Qeyd'), '')}${fDate()}${saveBtn('saveBack', L('Yadda saxla'), 'payb')}` : `<div class="empty">${esc(L('Açıq borc yoxdur'))}</div>`}`;
    }
    case 'backEdit': { // qaytarmanı düzəltmək
      const lend = o.kind === 'lback';
      return `<h2>${esc(lend ? L('Qaytarma') : L('Qaytardığım'))} — ${esc((debtRec(o.did) || {}).name || '')}</h2>
      ${fAmount(amountInput(o.amount))}${fNote(o.note, L('Qeyd'), '')}${fDate(o)}
      ${saveBtn('saveBackEdit')}${delBtn}`;
    }
    case 'extend': {
      const st = cstate(s.cid), it = st.open.find(x => x.n.due === st.due) || st.open[0];
      if (!it) return `<h2>${esc(L('Tarixi uzat'))}</h2><div class="empty">${esc(L('Açıq nisyə yoxdur'))}</div>`;
      const n = it.n, base = n.due && n.due > today() ? n.due : today();
      return `<h2>${esc(L('Ödəmə tarixini uzat'))}</h2>
      <div class="whofix">📝 ${esc(n.note || n.src || L('Nisyə'))} · ${fmtDate(n.date)} · ${esc(L('qalıq'))} <b class="num debt">${money(it.left)}</b><br>${esc(L('Hazırkı ödəmə günü:'))} <b>${n.due ? fmtDate(n.due) : esc(L('yoxdur'))}</b>${n.ext && n.ext.length ? ' · ' + esc(L('{0} dəfə uzadılıb', n.ext.length)) : ''}</div>
      <label>${esc(L('Yeni tarix'))}</label><div class="chips" style="margin:0 0 8px">${dueChips(base)}</div>
      <input class="field" id="f_due" type="date" value="${esc(C.addDays(base, 7))}" min="${today()}">
      ${fNote('', L('Kiçik qeyd (istəyə bağlı)'), L('məs. maaş alanda verəcək'))}
      ${saveBtn('saveExtend', L('Tarixi uzat'))}`;
    }
    case 'msg': {
      const c = cust(s.cid), st = cstate(s.cid), tone = s.tone || C.toneFor(st.overdue);
      return `<h2>${esc(L('WhatsApp xatırlatması'))}</h2>
      <div class="seg" style="margin-bottom:8px">${[1, 2, 3].map(t => `<button class="${tone === t ? 'on' : ''}" data-a="tone" data-v="${t}" style="font-size:13px">${esc(L(TONES[t]))}</button>`).join('')}</div>
      <div class="note">${esc(st.overdue ? L('{0} gün gecikir — avtomatik seçildi: «{1}»', st.overdue, L(TONES[C.toneFor(st.overdue)])) : L('Gecikmə yoxdur — avtomatik seçildi: «{0}»', L(TONES[1])))}</div>
      <label>${esc(L('Mesaj (istəsəniz dəyişin)'))}</label><textarea class="field" id="f_msg" rows="12" style="resize:vertical">${esc(waMessage(c, tone))}</textarea>
      ${c.phone ? '' : `<div class="bad-box" style="margin-top:8px">${esc(L('Müştərinin nömrəsi yoxdur — WhatsApp-da kontaktı özünüz seçəcəksiniz'))}</div>`}
      <button class="btn payb" data-a="sendWa" data-v="${c.id}">${I.wa.replace('<svg', '<svg style="width:20px;height:20px;vertical-align:-4px;margin-right:6px"')}${esc(L('WhatsApp-da göndər'))}</button>`;
    }
    case 'stmt': return `<h2>${esc(L('Borc çıxarışı'))}</h2><div class="note">${esc(L('Müştərinin bütün nisyə və ödəniş tarixçəsi səliqəli çıxarış kimi hazırlanır (dükanın vizitkartı və ödəniş rekvizitləri ilə).'))}${db.cfg.shop.name ? '' : '<br>' + esc(L('Vizitkartı Ayarlar → Dükanın vizitkartı bölməsində doldurun.'))}</div>
      <div class="two" style="margin-top:12px"><button class="btn primary" data-a="stmtGo" data-v="pdf">📄 PDF</button><button class="btn ghost" data-a="stmtGo" data-v="png">🖼 ${esc(L('Şəkil'))}</button></div>`;
    case 'shop': {
      const sh = s.draft;
      return `<h2>${esc(L('Dükanın vizitkartı'))}</h2><div class="note">${esc(L('Müştəriyə göndərilən çıxarışların yuxarısında görünür.'))}</div>
      <div style="display:flex;align-items:center;gap:14px;margin-top:12px"><div class="logobox">${sh.logo ? `<img src="${esc(sh.logo)}" alt="">` : '🏪'}</div>
        <div style="flex:1"><button class="btn ghost" style="margin:0" data-a="logoPick">${esc(sh.logo ? L('Loqonu dəyiş') : L('Loqo seç'))}</button>${sh.logo ? `<button class="btn danger" style="margin-top:6px;padding:9px" data-a="logoDel">${esc(L('Loqonu sil'))}</button>` : ''}</div></div>
      <label>${esc(L('Dükanın adı'))}</label><input class="field" id="f_sname" value="${esc(sh.name)}" autocomplete="off">
      <label>${esc(L('Ünvan'))}</label><input class="field" id="f_saddr" value="${esc(sh.address)}" autocomplete="off">
      <label>${esc(L('Əlaqə nömrəsi'))}</label><input class="field" id="f_sphone" type="tel" value="${esc(C.fmtPhone(sh.phone) || '+994 ')}" autocomplete="off">
      ${saveBtn('saveShop')}`;
    }
    case 'req': return `<h2>${esc(L('Ödəniş rekvizitləri'))}</h2><div class="note">${esc(L('WhatsApp xatırlatmalarının və çıxarışların altına avtomatik əlavə olunur ki, müştəri elə oradan köçürmə etsin.'))}</div>
      <label>${esc(L('Kart nömrəsi, M10 nömrəsi və ya ödəniş linki'))}</label><textarea class="field" id="f_req" rows="4" placeholder="Kart: 4169 0000 0000 0000&#10;M10: +994 55 000 00 00">${esc(db.cfg.req)}</textarea>
      ${saveBtn('saveReq')}`;
    case 'tags': return `<h2>${esc(L('Müştəri qrupları'))}</h2>
      <div class="list">${db.cfg.tags.map(t => `<div class="row"><div class="grow"><div class="t">🏷 ${esc(tagName(t))}</div><div class="s">${esc(L('{0} müştəri', db.customers.filter(c => (c.tags || []).includes(t)).length))}</div></div><button class="del" data-a="tagDel" data-v="${esc(t)}">✕</button></div>`).join('') || `<div class="empty">${esc(L('Qrup yoxdur'))}</div>`}</div>
      <label>${esc(L('Yeni qrup'))}</label><div style="display:flex;gap:8px"><input class="field" id="f_tag" placeholder="${esc(L('məs. Qohum'))}" autocomplete="off"><button class="mini" style="padding:0 16px" data-a="tagAdd">${esc(L('Əlavə et'))}</button></div>`;
    case 'rec': {
      const r = s.id ? db.recs.find(x => x.id === s.id) : null;
      return `<h2>${esc(r ? L('Sabit xərci düzəlt') : L('Yeni sabit aylıq xərc'))}</h2>
      <label>${esc(L('Adı'))}</label><input class="field" id="f_rname" value="${esc(r ? r.name : '')}" placeholder="${esc(L('məs. İcarə, Kommunal, İnternet'))}" autocomplete="off">
      ${fAmount(r ? amountInput(r.amount) : '')}
      <label>${esc(L('Hər ayın neçəsində ödənilir'))}</label><input class="field" id="f_rday" type="number" inputmode="numeric" min="1" max="31" value="${r ? r.day : ''}" placeholder="1–31">
      ${fMethod(r && r.method)}
      ${saveBtn('saveRec')}${r ? `<button class="btn danger" data-a="delRec" data-v="${r.id}">${esc(L('Sil'))}</button>` : ''}`;
    }
    case 'summary': {
      const t = (hasNative && Android.summaryTime && Android.summaryTime()) || '';
      return `<h2>${esc(L('Günün sonu kassa xatırlatması'))}</h2><div class="note">${esc(L('Seçdiyiniz saatda günün gəliri, xərci, kassadakı nağd və kartdakı pul bildirişlə gəlir ki, günü yekunlaşdırasınız.'))}</div>
      <label>${esc(L('Saat'))}</label><input class="field" id="f_sum" type="time" value="${esc(t || '21:00')}">
      ${saveBtn('saveSummary')}${t ? `<button class="btn danger" data-a="offSummary">${esc(L('Söndür'))}</button>` : ''}`;
    }
    case 'dueTime': {
      const t = (hasNative && Android.dueTime && Android.dueTime()) || '10:00';
      return `<h2>${esc(L('Borc xatırlatmasının saatı'))}</h2><div class="note">${esc(L('Nisyə, borc və sabit xərclərin ödəmə gününə 3 gün qalmışdan hər gün bu saatda bildiriş gəlir.'))}</div>
      <label>${esc(L('Saat'))}</label><input class="field" id="f_dtime" type="time" value="${esc(t)}">
      ${saveBtn('saveDueTime')}`;
    }
    case 'xlsx': return `<h2>📊 ${esc(L('Excel faylı'))}</h2><div class="note">${esc(L('Hansı dövr üçün?'))}</div>
      <div class="two" style="margin-top:10px"><button class="btn ghost" style="margin:0" data-a="xlsxGo" data-v="month">${esc(L('Bu ay'))}</button><button class="btn ghost" style="margin:0" data-a="xlsxGo" data-v="prev">${esc(L('Keçən ay'))}</button></div>
      <button class="btn ghost" data-a="xlsxGo" data-v="all">${esc(L('Hamısı'))}</button>
      <div class="two"><div><label>${esc(L('Tarixdən'))}</label><input class="field" id="f_xfrom" type="date" max="${today()}"></div><div><label>${esc(L('Tarixədək'))}</label><input class="field" id="f_xto" type="date" max="${today()}"></div></div>
      <button class="btn primary" data-a="xlsxGo" data-v="range">${esc(L('Seçilən aralıq'))}</button>`;
    case 'bk': return `<h2>🗂 ${esc(L('Ehtiyat nüsxə faylı'))}</h2><div class="sgroup">
      ${srow('bkSendOpen', null, '📤', '#0090FF', L('Ehtiyat nüsxə faylını göndər (WhatsApp, Telegram…)'), '')}
      ${srow('importFile', null, '📥', '#8E4EC6', L('Ehtiyat nüsxə faylından bərpa et'), '')}</div>`;
    case 'bkpw': return `<h2>📤 ${esc(L('Ehtiyat nüsxə faylı'))}</h2><div class="note">${esc(L('Fayl parolla şifrələnir — parolu bilməyən onu aça bilməz. Bərpa edəndə bu parol soruşulacaq, unutmayın.'))}</div>
      <label>${esc(L('Parol'))}</label><input class="field" id="f_pw1" type="password" autocomplete="off">
      <label>${esc(L('Parolu təkrar yazın'))}</label><input class="field" id="f_pw2" type="password" autocomplete="off">
      ${saveBtn('bkSend', L('Göndər'))}`;
    case 'bkopen': return `<h2>📥 ${esc(L('Şifrəli ehtiyat nüsxə'))}</h2><div class="note">${esc(L('Fayl parolla şifrələnib. Göndərəndə yazdığınız parolu daxil edin.'))}</div>
      <label>${esc(L('Parol'))}</label><input class="field" id="f_pw1" type="password" autocomplete="off">
      ${saveBtn('bkOpen', L('Aç'))}`;
    case 'gpw': return encPw() ? `<h2>🔐 ${esc(L('Google faylının şifrəsi'))}</h2><div class="ok-box">✓ ${esc(L('Google Drive-dakı fayl bu cihazda parolla şifrələnir.'))}</div>
      <div class="note">${esc(L('Bütün cihazlarda (telefon və kompüter) eyni parol yazılmalıdır. Parolu unutsanız, Google-dakı faylı açmaq olmaz.'))}</div>
      <button class="btn ghost" data-a="gpwChange">${esc(L('Parolu dəyiş'))}</button><button class="btn danger" data-a="gpwOff">${esc(L('Şifrələməni söndür'))}</button>`
      : `<h2>🔐 ${esc(L('Google faylının şifrəsi'))}</h2>${sync.encNeed ? `<div class="bad-box">${esc(L('Google-dakı fayl başqa cihazda şifrələnib — eyni parolu yazın.'))}</div>` : ''}
      <div class="note">${esc(L('Google Drive-dakı fayl ayrıca parolla şifrələnir: Google hesabınıza girən başqası belə onu oxuya bilməz. Bütün cihazlarda (telefon və kompüter) eyni parol yazılmalıdır. Parolu unutsanız, Google-dakı faylı açmaq olmaz.'))}</div>
      <label>${esc(L('Parol'))}</label><input class="field" id="f_pw1" type="password" autocomplete="off">
      <label>${esc(L('Parolu təkrar yazın'))}</label><input class="field" id="f_pw2" type="password" autocomplete="off">
      ${saveBtn('gpwSave')}`;
    case 'alock': return `<h2>⏱ ${esc(L('Avtomatik kilid'))}</h2><div class="note">${esc(L('Proqram seçilən müddət toxunulmadan qalanda özü kilidlənir.'))}</div><div class="sgroup">
      ${[0, 1, 5, 15].map(m => `<button class="srow" data-a="alockSet" data-v="${m}"><span class="si" style="background:#6E56CF">⏱</span><span class="st"><span>${esc(m ? L('{0} dəqiqə', m) : L('heç vaxt'))}</span>${+(cfgv('alock') || 0) === m ? '<em>✓</em>' : ''}</span></button>`).join('')}</div>`;
    case 'owner': return `<h2>📞 ${esc(L('Kilid ekranında yazı'))}</h2><div class="note">${esc(L('Telefon itəndə tapan görsün deyə kilid ekranında göstərilir. Məsələn: «Tapan zəng etsin: 050 000 00 00». Boş qoysanız, heç nə göstərilmir.'))}</div>
      <input class="field" id="f_owner" maxlength="80" value="${esc(cfgv('owner') || '')}">
      ${saveBtn('saveOwner')}`;
    case 'theme': { const st = THEME_STYLE[theme], md = isDarkTheme(theme) ? 'dark' : 'light';
      return `<h2>🌓 ${esc(L('Tema'))}</h2>
      <div class="seg thmode"><button class="${md === 'light' ? 'on' : ''}" data-a="setTheme" data-v="${THEME_BY[st].light}">☀️ ${esc(L('İşıqlı'))}</button><button class="${md === 'dark' ? 'on' : ''}" data-a="setTheme" data-v="${THEME_BY[st].dark}">🌙 ${esc(L('Qaranlıq'))}</button></div>
      <div class="thpick">${['green', 'lion'].map(k => `<button class="${k === st ? 'on' : ''}" data-a="setTheme" data-v="${THEME_BY[k][md]}"><span class="sw sw-${k}-${md}"></span><b>${esc(L(STYLE_NAMES[k]))}</b>${k === st ? '<em>✓</em>' : ''}</button>`).join('')}</div>`; }
    case 'lang': return `<h2>🌐 ${esc(L('Dil'))}</h2><div class="sgroup">${LANGS.map(([k, n, f]) => `<button class="srow" data-a="setLang" data-v="${k}"><span class="si" style="background:#0E9384;font-size:24px">${f}</span><span class="st"><span>${esc(n)}</span>${k === lang ? '<em>✓</em>' : ''}</span></button>`).join('')}</div>`;
    case 'lockType': return `<h2>🔒 ${esc(L('Giriş kilidi'))}</h2><div class="note">${esc(L('Kilidin növünü seçin:'))}</div>
      <div class="addgrid" style="margin-top:12px">${opt('lockSet', 'pin', 'var(--brand-soft)', 'var(--brand)', '🔢', L('PIN kod'), L('4 və ya 6 rəqəm'))}${opt('lockSet', 'pattern', 'var(--brand-soft)', 'var(--brand)', '⠿', L('Naxış'), L('Barmaqla çəkilən kod'))}</div>`;
  }
  return '';
}

// ---------- təsdiq pəncərəsi (səhv toxunuşdan qorunma) ----------
function ask(opts) { state.confirm = opts; render(); }
function renderConfirm(c) {
  return `<div class="cfm-shade" data-a="cfmNo"><div class="cfm ${c.danger ? 'danger' : ''}"><div class="cfm-ic">${c.icon || (c.danger ? '🗑' : '✅')}</div>
    <h3>${esc(c.title)}</h3>${c.text ? `<p>${esc(c.text)}</p>` : ''}
    <div class="two">${c.alt ? `<button class="btn ${c.altCls || 'danger'}" data-a="cfmAlt">${esc(c.alt)}</button>` : `<button class="btn ghost" data-a="cfmNo">${esc(L('Ləğv et'))}</button>`}<button class="btn ${c.danger ? 'dangerb' : 'payb'}" data-a="cfmOk">${esc(c.ok || L('Bəli'))}</button></div>
    ${c.alt ? `<button class="pinlink" style="margin-top:12px" data-a="cfmNo">${esc(L('Ləğv et'))}</button>` : ''}</div></div>`;
}

// ---------- PIN və naxış kilidi ----------
// kilid ekranında e-poçt tam göstərilmir: o55•••••44@gmail.com
function maskMail(m) {
  m = String(m || ''); const at = m.lastIndexOf('@');
  if (at < 1) return m;
  const u = m.slice(0, at), d = m.slice(at);
  return (u.length > 5 ? u.slice(0, 3) + '•••••' + u.slice(-2) : u.slice(0, 1) + '•••••') + d;
}
const bioOn = () => hasNative && Android.bioEnabled && Android.bioEnabled() && Android.bioAvailable();
function renderPin() {
  const P = state.pin, pat = P.type === 'pattern';
  const title = P.duress ? (P.mode === 'set2' ? L('Gizli PIN-i təkrar yazın') : L('Gizli PIN (əsl koddan fərqli)')) : pat
    ? { unlock: L('Naxışı çəkin'), verify: L('Hazırkı kilidi daxil edin'), set1: L('Yeni naxış çəkin (ən azı 4 nöqtə)'), set2: L('Naxışı təkrar çəkin') }[P.mode]
    : { unlock: L('PIN kodu daxil edin'), verify: L('Hazırkı kilidi daxil edin'), set1: L('Yeni PIN kod'), set2: L('PIN kodu təkrar yazın') }[P.mode];
  const body = pat ? `<div class="patbox" id="patbox">${Array.from({ length: 9 }, (_, i) => `<i data-n="${i + 1}"></i>`).join('')}<svg id="patsvg"><polyline id="patline" points=""/></svg></div>
      ${P.mode === 'unlock' && bioOn() ? `<button class="pinlink" data-a="bioAsk" style="margin-top:14px">☝ ${esc(L('Barmaq izi'))}</button>` : ''}`
    : `<div class="dots ${P.err ? 'shake' : ''}" id="pinDots">${Array.from({ length: P.len }, (_, i) => `<i class="${i < P.entered.length ? 'on' : ''}"></i>`).join('')}</div>
    <div class="pinerr" id="pinErr">${esc(P.err || '')}</div><div class="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => `<button data-a="pinKey" data-v="${k}">${k}</button>`).join('')
      + (P.mode === 'unlock' && bioOn() ? `<button class="ic" data-a="bioAsk">${I.finger}</button>` : '<span></span>')
      + `<button data-a="pinKey" data-v="0">0</button><button class="ic" data-a="pinKey" data-v="del">${I.del}</button>`}</div>`;
  return `<div class="pinpage"><img class="logo" src="icon.png" alt=""><h1>${esc(APP_NAME)}</h1><h2>${esc(title)}</h2>
    ${P.mode === 'set1' && !pat && !P.duress ? `<div class="seg" style="width:220px;margin:0 auto 6px"><button class="pay ${P.len === 4 ? 'on' : ''}" data-a="pinLen" data-v="4">${esc(L('4 rəqəm'))}</button><button class="pay ${P.len === 6 ? 'on' : ''}" data-a="pinLen" data-v="6">${esc(L('6 rəqəm'))}</button></div>` : ''}
    ${pat ? `<div class="pinerr ${P.err ? 'shake' : ''}" id="pinErr">${esc(P.err || '')}</div>` : ''}
    ${body}
    ${P.mode === 'unlock' && cfgv('owner') && !state.decoy ? `<div class="pinowner">${esc(cfgv('owner'))}</div>` : ''}
    ${P.mode === 'unlock' ? `<button class="pinlink" data-a="pinForgot">${esc(pat ? L('Naxışı unutdum') : L('PIN-i unutdum'))}</button>` : `<button class="pinlink" data-a="pinCancel">${esc(L('Ləğv et'))}</button>`}</div>`;
}
// 5 səhv cəhddən sonra 30 saniyə gözləmə (qalan saniyə; 0 = gözləmə yoxdur)
const pinWait = () => { let u = 0; try { u = +localStorage.getItem('mfPinUntil') || 0; } catch (e) {} return Math.max(0, Math.ceil((u - Date.now()) / 1000)); };
function pinDone(code) {
  const P = state.pin; if (!P) return;
  if (code == null) { code = P.entered; P.entered = ''; }
  P.err = '';
  if (P.mode === 'unlock' || P.mode === 'verify') {
    const wait = pinWait();
    if (wait) { P.err = L('Çox səhv cəhd — {0} saniyə gözləyin', wait); return render(); }
    if (!Android.checkPin(code)) {
      // gizli PIN: proqram boş açılır (heç nə yazılmır, Google-a getmir)
      if (P.mode === 'unlock' && cfgv('dpin') && cfgv('dpin').hash && sha256hex(cfgv('dpin').salt + code) === cfgv('dpin').hash) { try { localStorage.setItem('mfPinBad', 0); } catch (e) {} return enterDecoy(); }
      // decoy account: any wrong PIN/pattern opens a fake app filled with made-up records, nothing is written
      if (P.mode === 'unlock' && cfgv('dany') !== false) { try { localStorage.setItem('mfPinBad', 0); } catch (e) {} return enterDecoy(); }
      let n = 0; try { n = (+localStorage.getItem('mfPinBad') || 0) + 1; localStorage.setItem('mfPinBad', n); if (n >= 5) { localStorage.setItem('mfPinUntil', Date.now() + 30000); localStorage.setItem('mfPinBad', 0); } } catch (e) {}
      P.err = n >= 5 ? L('Çox səhv cəhd — {0} saniyə gözləyin', 30) : (P.type === 'pattern' ? L('Səhv naxış') : L('Səhv PIN kod')) + ' (' + L('{0} cəhd qalıb', 5 - n) + ')';
      return render();
    }
    try { localStorage.setItem('mfPinBad', 0); } catch (e) {}
    if (P.mode === 'unlock') { if (state.decoy) return leaveDecoy(); state.pin = null; render(); window.onAppResume(); return; }
    if (P.next === 'cb') { const f = state.pinCb; state.pinCb = null; state.pin = null; render(); if (f) f(); return; }
    if (P.next === 'remove') { dropDpin(); Android.clearPin(); try { localStorage.removeItem('mfLockType'); } catch (e) {} savePinCfg(); state.pin = null; toast(L('Kilid götürüldü')); return render(); }
    state.pin = null; openSheet({ kind: 'lockType' }); return;
  } else if (P.mode === 'set1') {
    if (P.type === 'pattern' && code.length < 4) { P.err = L('Ən azı 4 nöqtəni birləşdirin'); return render(); }
    Object.assign(P, { mode: 'set2', first: code });
  } else if (code === P.first && P.duress) {
    if (Android.checkPin(code)) { Object.assign(P, { mode: 'set1', first: '', err: L('Gizli PIN əsl koddan fərqli olmalıdır') }); return render(); }
    const salt = uid(); setCfg('dpin', { salt, hash: sha256hex(salt + code) }); save();
    state.pin = null; toast(L('Gizli PIN qoyuldu'));
  } else if (code === P.first) {
    dropDpin();
    Android.setPin(code); try { localStorage.setItem('mfLockType', P.type); } catch (e) {} savePinCfg();
    state.pin = null; toast(P.type === 'pattern' ? L('Naxış qoyuldu') : L('PIN kod qoyuldu'));
  } else Object.assign(P, { mode: 'set1', first: '', err: P.type === 'pattern' ? L('Naxışlar eyni deyil, yenidən çəkin') : L('PIN kodlar eyni deyil, yenidən yazın') });
  render();
}
// əsl kod dəyişəndə / götürüləndə gizli PIN də götürülür (uzunluğu uyğun gəlməyə bilər)
function dropDpin() { if (cfgv('dpin')) { setCfg('dpin', null); setTimeout(() => toast(L('Gizli PIN də götürüldü — istəsəniz, yenidən qoyun')), 1800); } }
// əməliyyatdan əvvəl kilid kodu (kod qoyulmayıbsa, dərhal icra olunur)
function needPin(fn) {
  if (!(hasNative && Android.pinSet && Android.pinSet())) return fn();
  state.sheet = null; state.confirm = null; state.pinCb = fn;
  state.pin = { mode: 'verify', type: lockType(), next: 'cb', len: Android.pinLength(), entered: '', err: '' };
  render();
}
// silmədən əvvəl: telefonda barmaq izi (alınmasa və ya «PIN kod» basılsa — kilid kodu); barmaq izi yoxdursa — kilid kodu
function needDel(fn) {
  if (!(hasNative && Android.bioConfirm && Android.bioAvailable && Android.bioAvailable())) return needPin(fn);
  state.sheet = null; state.confirm = null; state.delCb = fn; render();
  Android.bioConfirm();
}
window.onBioDel = function (ok) {
  const f = state.delCb; state.delCb = null; if (!f) return;
  if (ok) { f(); render(); return; }
  if (hasNative && Android.pinSet && Android.pinSet()) return needPin(f);
  toast(L('Barmaq izi təsdiqlənmədi — silinmədi'));
};
// fake account for a wrong PIN: one of 5 phone-repair-shop accounts, picked at random each time, with fresh
// dates. Each full month brings 700–3 000 ₼ (in + nisyə payments), every record is a real repair job at real
// Baku prices (5 ₼ … 180 ₼); today always has income. Nothing of it is ever written or sent to Google.
function fakeDb() {
  const R = (a, b) => a + Math.random() * (b - a), I = (a, b) => Math.floor(R(a, b + 1)), pick = a => a[I(0, a.length - 1)];
  const chance = p => Math.random() < p;
  const Q = m => Math.round(m * 100); // ₼ → qəpik
  const price = (lo, hi) => Math.max(lo, Math.min(hi, Math.round(R(lo, hi) / 5) * 5)); // shops ask round sums: 5, 10, 15 … ₼
  // 5 accounts: monthly income (₼), rent, how often a job is left as nisyə
  const PROFILES = [
    { lo: 700, hi: 900, rent: 0, light: [10, 18], nis: .10 },
    { lo: 1100, hi: 1400, rent: 80, light: [12, 22], nis: .12 },
    { lo: 1500, hi: 1900, rent: 120, light: [15, 25], nis: .12 },
    { lo: 2000, hi: 2500, rent: 180, light: [18, 30], nis: .15 },
    { lo: 2600, hi: 3000, rent: 250, light: [20, 35], nis: .15 }
  ];
  const P = pick(PROFILES), T = price(P.lo, P.hi - 20);
  // phone models with their screen price (with the part, ₼) and battery price
  const MODELS = [
    ['Samsung A12', 55, 75, 25, 35], ['Samsung A32', 70, 100, 25, 35], ['Samsung A52', 80, 110, 25, 40], ['Samsung A54', 90, 120, 30, 40],
    ['Samsung A15', 60, 85, 25, 35], ['Samsung S21', 140, 180, 35, 50], ['Redmi Note 10', 50, 75, 20, 30], ['Redmi Note 11', 55, 80, 20, 30],
    ['Redmi Note 12', 60, 85, 25, 35], ['Redmi 10', 45, 65, 20, 30], ['Redmi 12C', 45, 60, 20, 30], ['Poco X3', 60, 90, 25, 35],
    ['iPhone X', 80, 100, 35, 50], ['iPhone XR', 65, 85, 35, 50], ['iPhone 11', 65, 140, 35, 55], ['iPhone 11 Pro', 95, 115, 40, 55],
    ['iPhone 12', 120, 170, 40, 60], ['iPhone 13', 140, 180, 45, 60], ['Honor X8', 55, 80, 25, 35], ['Tecno Spark 10', 40, 60, 20, 30]
  ];
  // [what, price lo, hi, weight, source] — 'scr'/'bat' take the model's own price
  const JOBS = [
    ['ekran dəyişimi', 'scr', 0, 16, 'Təmir'], ['batareya dəyişimi', 'bat', 0, 14, 'Təmir'], ['ekran şüşəsinin dəyişimi', 20, 60, 6, 'Təmir'],
    ['şarj konnektorunun dəyişimi', 20, 40, 12, 'Təmir'], ['şarj girişinin təmizlənməsi', 5, 15, 7, 'Təmir'], ['dinamik dəyişimi', 20, 40, 8, 'Təmir'],
    ['mikrofon dəyişimi', 20, 40, 5, 'Təmir'], ['kamera şüşəsinin dəyişimi', 10, 20, 4, 'Təmir'], ['düymə təmiri', 15, 30, 4, 'Təmir'],
    ['proqram yazılması (flash)', 15, 35, 8, 'Təmir'], ['set (şəbəkə) təmiri', 30, 80, 4, 'Təmir'], ['prosessor təmiri', 80, 180, 2, 'Təmir'],
    ['flash yaddaşın təmiri', 60, 150, 2, 'Təmir'], ['plata təmiri', 30, 60, 4, 'Təmir'], ['su dəymiş telefonun təmizlənməsi', 20, 50, 4, 'Təmir'],
    ['diaqnostika', 5, 10, 4, 'Xidmət'], ['qoruyucu şüşə yapışdırılması', 5, 10, 10, 'Satış'], ['şarj kabeli', 5, 10, 5, 'Satış'],
    ['adapter', 10, 20, 3, 'Satış'], ['çexol', 5, 15, 5, 'Satış']
  ];
  const WSUM = JOBS.reduce((s, j) => s + j[3], 0);
  const job = (maxM) => { // a random job no dearer than maxM ₼
    for (let t = 0; t < 40; t++) {
      let r = R(0, WSUM), j = JOBS[0]; for (const x of JOBS) { r -= x[3]; if (r <= 0) { j = x; break; } }
      const m = pick(MODELS), a = j[1] === 'scr' ? price(m[1], m[2]) : j[1] === 'bat' ? price(m[3], m[4]) : price(j[1], j[2]);
      if (maxM != null && a > maxM) continue;
      return { amount: a, note: (j[4] === 'Satış' ? '' : m[0] + ' — ') + j[0], src: j[4] };
    }
    return { amount: Math.max(5, Math.min(10, Math.floor(maxM || 10))), note: 'qoruyucu şüşə yapışdırılması', src: 'Satış' };
  };
  const td = today(), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const hm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const mon0 = td.slice(0, 8) + '01', prev0 = C.addDays(mon0, -1).slice(0, 8) + '01'; // this and last month
  const t0 = new Date(prev0 + 'T09:00:00').getTime();
  let seq = 0;
  const rid = () => (t0 + (seq++) * 6113).toString(36) + Math.random().toString(36).slice(2, 7);
  const stamp = (d, t) => new Date(d + 'T' + t + ':00').getTime() + I(0, 59) * 1000;
  const first = ['Rəşad', 'Elnur', 'Tural', 'Kamran', 'Orxan', 'Samir', 'Vüsal', 'Ramil', 'Fərid', 'Anar', 'Elvin', 'Rauf', 'Nicat', 'Emil', 'Cavid', 'Aysel', 'Nigar', 'Leyla', 'Günel', 'Səbinə', 'Nərmin'];
  const fem = ['Aysel', 'Nigar', 'Leyla', 'Günel', 'Səbinə', 'Nərmin'];
  const last = ['Məmmədov', 'Həsənov', 'Əliyev', 'Quliyev', 'İsmayılov', 'Hüseynov', 'Babayev', 'Rzayev', 'Abbasov', 'Kərimov', 'Cəfərov', 'Məlikov', 'Əhmədov', 'Nəsirov', 'Sadıqov', 'Vəliyev'];
  const used = new Set();
  const person = () => { for (;;) { const f = pick(first), l = pick(last), n = f + ' ' + (fem.includes(f) ? l.replace(/ov$/, 'ova').replace(/ev$/, 'eva') : l); if (!used.has(n)) { used.add(n); return n; } } };
  const phone = () => '+994 ' + pick(['50', '51', '55', '70', '77', '99']) + ' ' + I(200, 999) + ' ' + pad(I(10, 99)) + ' ' + pad(I(10, 99));
  const d = { mf: 1, customers: [], ops: [], recs: [], trash: [], debts: [], devs: [], removed: {}, cfg: {} };
  const op = (o, day, t) => { o.id = rid(); o.date = day; o.time = t; o.c = stamp(day, t); o.u = 1; d.ops.push(o); return o; };
  const meth = () => chance(.7) ? 'cash' : 'card';
  const dayTime = () => hm(I(10 * 60, 19 * 60));
  const custs = [];
  for (let i = I(8, 14); i > 0; i--) { const c = { id: rid(), name: person(), phone: phone(), tags: chance(.4) ? [pick(DEFAULT_TAGS)] : [], c: t0 + I(0, 5) * 86400000, u: 1 }; custs.push(c); d.customers.push(c); }
  // working days (Sunday is mostly closed) from the 1st of last month to yesterday
  const days = []; for (let day = prev0; day < td; day = C.addDays(day, 1)) { const wd = new Date(day + 'T12:00:00').getDay(); if (wd !== 0 || chance(.25)) days.push(day); }
  const inMon = (o, m0) => o.date.slice(0, 8) === m0.slice(0, 8);
  const income = m0 => d.ops.reduce((s, o) => s + ((o.kind === 'in' || o.kind === 'pay') && inMon(o, m0) ? o.amount : 0), 0) / 100;
  const sale = (day, t, maxM) => { const j = job(maxM), c = chance(.3) ? pick(custs) : null;
    return op({ kind: 'in', amount: Q(j.amount), method: meth(), src: j.src, note: j.note, cid: c ? c.id : undefined }, day, t); };
  // month budgets: last month the full T, this month up to today in the same pace
  const mdays = m0 => { const y = +m0.slice(0, 4), m = +m0.slice(5, 7); return new Date(y, m, 0).getDate(); };
  const goal = { [prev0]: T, [mon0]: Math.max(30, Math.round(T * (+td.slice(8, 10) - .5) / mdays(mon0))) };
  // jobs on past days: about the month's budget, some of them left as nisyə and paid later
  for (const m0 of [prev0, mon0]) {
    const mdaysList = days.filter(x => inMon({ date: x }, m0)); if (!mdaysList.length) continue;
    let sum = 0; const budget = goal[m0] * (m0 === mon0 ? .85 : 1); // this month: room for today
    while (sum < budget - 5) {
      const day = pick(mdaysList), t = hm(I(9 * 60 + 30, 19 * 60 + 30)), j = job(Math.max(5, budget - sum));
      if (chance(P.nis) && day < C.addDays(td, -1)) { // nisyə to a customer, paid back later (maybe in parts)
        const c = pick(custs), a = Q(j.amount), due = chance(.7) ? C.addDays(day, pick([3, 7, 10, 14])) : '';
        op({ kind: 'nisye', cid: c.id, amount: a, note: j.note, due }, day, t);
        const k = C.daysBetween(day, td), r = Math.random();
        if (r < .75 && k > 1) {
          const pd = C.addDays(day, I(1, Math.min(k - 1, 20))), part = r < .5 || a < 2000 ? a : Math.round(a / 2 / 500) * 500;
          op({ kind: 'pay', cid: c.id, amount: part, method: meth(), note: '' }, pd, dayTime());
        }
      } else op({ kind: 'in', amount: Q(j.amount), method: meth(), src: j.src, note: j.note, cid: chance(.3) ? pick(custs).id : undefined }, day, t);
      sum = income(m0);
      if (d.ops.length > 900) break;
    }
  }
  // today: always some income, up to the present minute (at night: after midnight)
  { const from = nowMin >= 9 * 60 + 30 ? 9 * 60 + 30 : Math.min(10, Math.max(0, nowMin - 3)), to = Math.max(from, nowMin - 3);
    const times = Array.from({ length: I(2, 4) }, () => I(from, to)).sort((a, b) => a - b);
    times.forEach(m => sale(td, hm(m))); }
  // keep every month inside its range: last month T−20…T+20 (inside 700–3000), this month near its pace
  const fit = (m0, lo, hi) => {
    for (let g = 0; g < 400 && income(m0) > hi; g++) { const xs = d.ops.filter(o => o.kind === 'in' && inMon(o, m0) && o.date !== td); if (!xs.length) break;
      const x = pick(xs), over = income(m0) - hi; if (x.amount / 100 > over + 60 && chance(.7)) continue; d.ops.splice(d.ops.indexOf(x), 1); }
    for (let g = 0; g < 400 && income(m0) < lo; g++) { const ds = days.filter(x => inMon({ date: x }, m0)); if (!ds.length) break;
      sale(pick(ds), hm(I(9 * 60 + 30, 19 * 60 + 30)), Math.max(5, hi - income(m0))); }
  };
  fit(prev0, Math.max(P.lo, T - 20), Math.min(P.hi, T + 20));
  fit(mon0, Math.max(5, goal[mon0] - 40), goal[mon0] + 40);
  // expenses: spare parts bought for the jobs (about a third of the income), rent, light, internet, travel
  for (const m0 of [prev0, mon0]) {
    const ds = days.filter(x => inMon({ date: x }, m0)); if (!ds.length) continue;
    let parts = income(m0) * R(.3, .38);
    const PARTS = [['ekran', 25, 90], ['batareya', 12, 30], ['şarj konnektoru', 3, 8], ['dinamik', 4, 10], ['ekran şüşəsi', 5, 15], ['qoruyucu şüşə (10 ədəd)', 8, 15], ['lehim, flüs, yapışqan', 5, 15], ['kabel və adapter', 10, 25]];
    while (parts > 8) { const p = pick(PARTS), a = Math.min(price(p[1], p[2]), Math.max(5, Math.round(parts)));
      op({ kind: 'out', amount: Q(a), method: chance(.85) ? 'cash' : 'card', cat: 'Ehtiyat hissə', note: p[0] }, pick(ds), dayTime()); parts -= a; }
    const d1 = ds[0], full = m0 === prev0;
    if (P.rent && (full || +td.slice(8, 10) >= 3)) op({ kind: 'out', amount: Q(P.rent), method: 'cash', cat: 'İcarə', note: 'dükanın icarəsi' }, ds[Math.min(ds.length - 1, I(0, 2))], dayTime());
    if (full || +td.slice(8, 10) >= 10) { op({ kind: 'out', amount: Q(price(P.light[0], P.light[1])), method: chance(.5) ? 'card' : 'cash', cat: 'Kommunal', note: 'işıq pulu' }, pick(ds), dayTime());
      op({ kind: 'out', amount: Q(pick([10, 12, 15])), method: 'card', cat: 'Kommunal', note: 'internet' }, pick(ds), dayTime()); }
    for (let n = I(2, full ? 6 : 3); n > 0; n--) op({ kind: 'out', amount: Q(I(2, 8)), method: 'cash', cat: 'Nəqliyyat', note: pick(['taksi', 'ehtiyat hissə üçün yol', 'metro kartı']) }, pick(ds), dayTime());
  }
  // money lent to people and borrowed (small, real sums), with returns
  const debt = (side, n) => {
    for (; n > 0; n--) {
      const k = I(3, 40), day = C.addDays(td, -k), a = Q(side === 'lend' ? price(20, 200) : price(50, 400)), id = rid();
      const due = C.addDays(day, pick([7, 10, 15, 20, 30]));
      d.debts.push({ id, side, name: person(), phone: chance(.85) ? phone() : '', amount: a, date: day, time: dayTime(), due, note: side === 'lend' ? pick(['', 'Ay sonuna qaytaracaq', 'Maaş alanda qaytaracaq', 'Yol pulu']) : pick(['', 'Ekran almaq üçün', 'Ehtiyat hissə üçün', 'İcarə üçün', 'Lehim stansiyası üçün']), method: side === 'borrow' ? meth() : undefined, c: stamp(day, '12:00'), u: 1 });
      if (k < 2 || chance(.35)) continue;
      const part = chance(.6) || a < 4000 ? a : Math.round(a / 2 / 500) * 500;
      op({ kind: side === 'lend' ? 'lback' : 'brep', did: id, amount: part, method: meth() }, C.addDays(td, -I(1, k - 1)), dayTime());
    }
  };
  debt('lend', I(2, 5)); debt('borrow', I(1, 3));
  // the till never shows a minus: if cash (or card) runs below zero, some sales are moved to that method
  for (let g = 0; g < 200; g++) { const B = C.balances(d, td); if (B.cash >= 0 && B.card >= 0) break;
    const xs = d.ops.filter(o => o.kind === 'in' && o.method === (B.cash < 0 ? 'card' : 'cash')); if (!xs.length) break; pick(xs).method = B.cash < 0 ? 'cash' : 'card'; }
  for (const o of d.ops) for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  for (const x of d.debts) for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
  return d;
}
function enterDecoy() {
  state.decoy = true; clearTimeout(sync.timer); clearTimeout(sync.retry);
  const real = db.cfg || {};
  db = fakeDb(); fixDb(); db.cfg.shop = Object.assign({}, real.shop || {}); db.cfg.tags = (real.tags || DEFAULT_TAGS).slice(); state.kday = today();
  Object.assign(sync, { account: '', status: 'idle', dirty: false, pending: 0, last: 0, running: false, encNeed: false });
  try { if (Android.markUnlocked) Android.markUnlocked(); } catch (e) {}
  state.pin = null; state.pinCb = null; state.pages = []; state.sheet = null; state.tab = 'home';
  render();
}
// the real code (or fingerprint) after a fake-account session: the page starts again from the owner's own saved data,
// so the fake records and the cleared sync state are gone (the app is already marked unlocked, so no second code is asked)
function leaveDecoy() {
  state.pin = null; try { localStorage.setItem('mfPinBad', 0); } catch (e) {}
  location.reload();
}
// avtomatik kilid: seçilən müddət toxunulmadan keçəndə
let lastAct = Date.now();
['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(ev => document.addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true, capture: true }));
const alockDue = () => { const m = +(cfgv('alock') || 0); return !!(m && !state.pin && !state.decoy && hasNative && Android.pinSet && Android.pinSet() && Date.now() - lastAct > m * 60000); };
function lockApp() {
  state.sheet = null; state.confirm = null; state.pinCb = null;
  try { if (Android.lockNow) Android.lockNow(); } catch (e) {}
  state.pin = { mode: 'unlock', type: lockType(), len: Android.pinLength(), entered: '', err: '' };
  render();
}
setInterval(() => { if (alockDue()) lockApp(); }, 15000);
// naxış: 3×3 nöqtə üzərində barmaqla çəkilir
function bindPattern() {
  const box = document.getElementById('patbox'); if (!box || !state.pin) return;
  const dots = [...box.querySelectorAll('i')], line = document.getElementById('patline');
  let seq = [], drawing = false;
  const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const draw = (x, y) => { const b = box.getBoundingClientRect(); line.setAttribute('points', seq.map(n => { const [cx, cy] = center(dots[n - 1]); return (cx - b.left) + ',' + (cy - b.top); }).concat(x != null ? [(x - b.left) + ',' + (y - b.top)] : []).join(' ')); };
  const rc = n => [Math.floor((n - 1) / 3), (n - 1) % 3];
  const add = n => { seq.push(n); dots[n - 1].classList.add('on'); if (hasNative && Android.haptic) Android.haptic(); };
  const hit = (x, y) => {
    for (const d of dots) {
      const n = +d.dataset.n; if (seq.includes(n)) continue;
      const [cx, cy] = center(d);
      if (Math.hypot(x - cx, y - cy) > d.getBoundingClientRect().width * 0.9) continue;
      // aradakı nöqtə də daxil olur (məs. 1→3 çəkiləndə 2)
      const last = seq[seq.length - 1];
      if (last) { const [r1, c1] = rc(last), [r2, c2] = rc(n); if ((r1 + r2) % 2 === 0 && (c1 + c2) % 2 === 0) { const mid = ((r1 + r2) / 2) * 3 + (c1 + c2) / 2 + 1; if (mid !== last && mid !== n && !seq.includes(mid)) add(mid); } }
      add(n);
    }
  };
  const pt = e => e.touches ? e.touches[0] : e;
  const start = e => { e.preventDefault(); drawing = true; seq = []; dots.forEach(d => d.classList.remove('on')); const p = pt(e); hit(p.clientX, p.clientY); draw(); };
  const move = e => { if (!drawing) return; e.preventDefault(); const p = pt(e); hit(p.clientX, p.clientY); draw(p.clientX, p.clientY); };
  const end = () => { if (!drawing) return; drawing = false; draw(); if (seq.length) { const code = seq.join(''); setTimeout(() => pinDone(code), 150); } };
  box.addEventListener('touchstart', start, { passive: false }); box.addEventListener('touchmove', move, { passive: false }); box.addEventListener('touchend', end);
  box.addEventListener('mousedown', start); box.addEventListener('mousemove', move); box.addEventListener('mouseup', end);
}
window.showPinLock = function (askBio) {
  if (!(state.pin && state.pin.mode === 'unlock')) { state.sheet = null; state.confirm = null; state.pin = { mode: 'unlock', type: lockType(), len: Android.pinLength(), entered: '', err: '' }; render(); }
  if (askBio && bioOn()) Android.bioPrompt();
};
window.onBioOk = function () { if (state.pin && state.pin.mode === 'unlock') { if (state.decoy) return leaveDecoy(); state.pin = null; render(); window.onAppResume(); } };
// əllə yeniləmə yoxlamasının nəticəsi (APK və kompüter): none | found | busy | error
window.onUpdateResult = function (st) {
  toast(st === 'none' ? L('Ən son versiyadan istifadə edirsiniz ✓') : st === 'found' ? L('Yeni versiya tapıldı') : st === 'busy' ? L('Yoxlama artıq gedir…') : L('Yoxlamaq alınmadı — internetə baxın'));
};
window.onPinReset = function () { state.pin = null; try { localStorage.removeItem('mfLockType'); } catch (e) {} savePinCfg(); render(); toast(L('Kilid silindi. İstəsəniz, Ayarlarda yenisini qoyun.')); };

// ---------- zibil qutusundan qaytarma ----------
// bir qeydi yerinə qaytarır; alınmasa səbəbini qaytarır
function restoreEntry(e, t) {
  if (e.kind === 'op') {
    if (e.op.cid && !cust(e.op.cid)) return L('Əvvəlcə müştərini qaytarın');
    if (e.op.did && !debtRec(e.op.did)) return L('Əvvəlcə borcu qaytarın');
    if (!db.ops.some(o => o.id === e.op.id)) { e.op.u = t; db.ops.push(e.op); }
    for (const o of e.ops || []) if (!db.ops.some(x => x.id === o.id)) { o.u = t; db.ops.push(o); }
  } else if (e.kind === 'cust') {
    if (!cust(e.cust.id)) { e.cust.u = t; db.customers.push(e.cust); }
    for (const o of e.ops) if (!db.ops.some(x => x.id === o.id)) { o.u = t; db.ops.push(o); }
  } else if (e.kind === 'debt') {
    if (!debtRec(e.debt.id)) { e.debt.u = t; db.debts.push(e.debt); }
    for (const o of e.ops) if (!db.ops.some(x => x.id === o.id)) { o.u = t; db.ops.push(o); }
  } else if (e.kind === 'rec') { if (!db.recs.some(r => r.id === e.rec.id)) { e.rec.u = t; db.recs.push(e.rec); } }
  db.trash = db.trash.filter(x => x.id !== e.id); db.removed[e.id] = t;
  return '';
}
// bir neçəsi: əvvəl müştərilər, borclar və sabit xərclər, sonra onların əməliyyatları
function restoreMany(list) {
  if (!list.length) return toast(L('Heç nə seçilməyib'));
  const t = Date.now(), order = e => e.kind === 'op' ? 1 : 0;
  let ok = 0, bad = 0;
  for (const e of list.slice().sort((a, b) => order(a) - order(b))) { if (restoreEntry(e, t)) bad++; else { ok++; state.trashSel.delete(e.id); } }
  if (ok) save();
  render();
  toast(bad ? L('{0} qeyd qaytarıldı, {1} qeyd qaytarılmadı (müştərisi və ya borcu yoxdur)', ok, bad) : L('{0} qeyd qaytarıldı', ok));
}

// ---------- çəkmək ----------
let lastKey = '';
function render() {
  if (state.pin) { app.innerHTML = renderPin() + (state.confirm ? renderConfirm(state.confirm) : ''); bindPattern(); return; }
  let h = '';
  if (state.tab === 'people') h = renderCustomers();
  else if (state.tab === 'debts') h = renderDebts();
  else if (state.tab === 'remind') h = renderRemind();
  else { state.tab = 'home'; h = renderHome(); }
  const dueN = dueCustomers().length + dueLends().length;
  h += `<nav>${pcWide() ? `<div class="nbrand"><img src="icon.png" alt=""><b>${esc(APP_NAME)}</b></div>` : ''}
    <button class="${state.tab === 'home' ? 'on' : ''}" data-a="tab" data-v="home">${NI('home')}${esc(L('Ana'))}</button>
    <button class="${state.tab === 'people' ? 'on' : ''}" data-a="tab" data-v="people">${NI('users')}${esc(L('Müştərilər'))}</button>
    <button class="navplus" data-a="addMenu"><span>${I.plus}${pcWide() ? esc(L('Yeni əməliyyat')) : ''}</span></button>
    <button class="${state.tab === 'debts' ? 'on' : ''}" data-a="tab" data-v="debts">${NI('debt')}${esc(L('Borclar'))}</button>
    <button class="${state.tab === 'remind' ? 'on' : ''}" data-a="tab" data-v="remind" style="position:relative">${NI('bell')}${esc(L('Xatırlat'))}${dueN ? `<i class="navbadge">${dueN}</i>` : ''}</button>${pcWide() ? `<button class="nset ${setPage() ? 'on' : ''}" data-a="mfMenu" data-v="settings">${NI('gear')}${esc(L('Ayarlar'))}</button><div class="nver">${esc(APP_VERSION)}</div>` : ''}</nav>`;
  const pg = topPage();
  if (pg) h += ({ cust: renderCustomer, party: renderParty, kassa: renderKassa, all: renderAll, settings: renderSettings, sync: renderSync, security: renderSecurity, devs: renderDevs, trash: renderTrash, privacy: renderPrivacy, recs: renderRecs, report: renderReport })[pg.kind](pg) || '';
  const key = state.sheet ? JSON.stringify(Object.assign({}, state.sheet, { draft: null })) : '';
  if (state.sheet) h += `<div class="shade" data-a="shade"><div class="sheet">${renderSheet(state.sheet)}</div></div>`;
  if (state.confirm) h += renderConfirm(state.confirm);
  app.dataset.sheetAnim = state.sheet && key !== lastKey ? '1' : '';
  lastKey = key;
  const y = window.scrollY, py = (app.querySelector('.page') || {}).scrollTop || 0;
  const q = val('q');
  app.dataset.tab = state.tab;
  app.innerHTML = h;
  window.scrollTo(0, y);
  const p2 = app.querySelector('.page'); if (p2 && pg && pg === state.lastPage) p2.scrollTop = py;
  state.lastPage = pg;
  if (pg && pg.kind === 'all') filterAll();
  const qi = document.getElementById('q'); if (qi && q && !pg) { qi.value = q; filterCust(q); }
  if (state.sheet) { calcPreview(); if (document.getElementById('whosug') && val('f_name')) whoSuggest(); suggest('f_src'); suggest('f_cat'); }
}
function openSheet(s) { state.sheet = s; render(); }
function closeSheet() { state.sheet = null; render(); }
let animT = null;
function anim(k) { app.dataset.anim = k; clearTimeout(animT); animT = setTimeout(() => { app.dataset.anim = ''; }, 350); }
function pushPage(p) { state.sheet = null; state.pages.push(p); state.lastPage = null; anim('page'); render(); }

window.onBack = function () {
  if (state.pin) { if (state.pin.mode === 'unlock') return false; state.pin = null; render(); return true; }
  if (state.confirm) { state.confirm = null; render(); return true; }
  if (state.sheet) { closeSheet(); return true; }
  if (state.pages.length) { state.pages.pop(); anim('back'); render(); return true; }
  if (state.tab !== 'home') { state.tab = 'home'; render(); return true; }
  return false;
};
window.onLaunchTarget = function (t) { if (state.pin) return; state.sheet = null; state.pages = []; state.tab = t === 'people' ? 'people' : 'home'; render(); };
window.onContactPicked = function (name, phone) {
  const n = document.getElementById('f_name'), ph = document.getElementById('f_phone');
  phone = String(phone || '').trim(); name = String(name || '').trim();
  if (n && name) n.value = name;
  if (ph) ph.value = C.fmtPhone(phone) || '+994 ';
  else if (n && phone) n.dataset.phone = C.fmtPhone(phone);
  whoSuggest();
};
window.onPhotoPicked = function (url) {
  if (state.sheet && state.sheet.kind === 'shop' && url) { keepShopDraft(); state.sheet.draft.logo = url; render(); }
};
window.onImported = function (text) {
  const enc = isEnc(text);
  if (enc) { if (!canCrypto()) return toast(L('Bu cihazda şifrələmə dəstəklənmir')); state.impEnc = enc; return openSheet({ kind: 'bkopen' }); }
  let d = null;
  try { d = JSON.parse(text); } catch (e) {}
  if (!d || !d.mf) return toast(L('Bu fayl My Finance™ ehtiyat nüsxəsi deyil'));
  ask({ title: L('Ehtiyat nüsxə faylından bərpa edilsin?'), text: L('Faylda {0} müştəri və {1} əməliyyat var. Telefondakı məlumatlar silinmir — fayldakılar onlarla birləşdirilir.', (d.customers || []).length, (d.ops || []).length), ok: L('Bərpa et'), icon: '📥',
    run() { db = mergeDb(db, d); fixDb(); loadBroken = false; applyCfg(); save(); toast(L('Bərpa olundu')); } });
};
window.onImportedXlsx = function () { toast(L('Bərpa üçün .json ehtiyat nüsxə faylını seçin')); };

// müştəri təklifləri: ad yazdıqca
function whoSuggest() {
  const box = document.getElementById('whosug'), inp = document.getElementById('f_name');
  if (!box || !inp || !state.sheet) return;
  if (state.sheet.kind === 'cust') { // yeni müştəri: «Belə müştəri var» — ad və telefon, toxunanda açılır
    const q = fold(inp.value);
    const list = q.length > 1 ? db.customers.filter(c => fold(c.name).includes(q)).slice(0, 5) : [];
    box.innerHTML = list.length ? `<div class="whophone">${esc(L('Belə müştəri var:'))}</div>` + list.map(c => `<button class="whorow" data-a="openCust" data-v="${c.id}"><span class="avatar" style="width:34px;height:34px;border-radius:11px;font-size:13px">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b><small>${esc(c.phone || L('nömrə yoxdur'))}</small></span></button>`).join('') : '';
    return;
  }
  const q = fold(inp.value), qd = inp.value.replace(/\D/g, '');
  const exact = db.customers.find(c => C.norm(c.name) === C.norm(inp.value));
  const list = q ? db.customers.filter(c => c !== exact && (fold(c.name).includes(q) || (qd.length > 2 && (c.phone || '').replace(/\D/g, '').includes(qd)))).slice(0, 5) : [];
  const td = today();
  const row = c => { const s = C.custState(db, c.id, td); return `<button class="whorow" data-a="whoPick" data-v="${c.id}"><span class="avatar" style="width:34px;height:34px;border-radius:11px;font-size:13px">${esc(initials(c.name))}</span><span class="grow"><b>${esc(c.name)}</b>${c.phone ? `<small>${esc(c.phone)}</small>` : ''}</span>${s.debt ? `<em class="debt num">${money(s.debt)}</em>` : ''}</button>`; };
  const es = exact ? C.custState(db, exact.id, td) : null;
  box.innerHTML = (exact ? `<div class="whophone">✓ ${esc(L('Mövcud müştəri'))}${exact.phone ? ' · ' + esc(exact.phone) : ''}${es.debt ? ' · ' + esc(L('borc')) + ': ' + money(es.debt) : ''}</div>` : '') + list.map(row).join('');
  if (state.sheet.kind === 'pay') payInfo();
}
function findCustByName(name) { const n = C.norm(name); return db.customers.find(c => C.norm(c.name) === n); }
function calcPreview() {
  const e = document.getElementById('f_amount'), r = document.getElementById('calcres');
  if (!e || !r) return;
  const v = C.evalExpr(e.value);
  r.textContent = C.hasOp(e.value) && v != null && !isNaN(v) ? '= ' + money(v) : '';
  if (state.sheet && state.sheet.kind === 'pay') payInfo();
}
function payInfo() {
  const box = document.getElementById('payinfo'); if (!box) return;
  const s = state.sheet, o = s.id ? db.ops.find(x => x.id === s.id) : null;
  const c = o ? cust(o.cid) : s.cid ? cust(s.cid) : findCustByName(val('f_name'));
  const v = C.evalExpr(val('f_amount'));
  if (!c || !v || isNaN(v)) { box.textContent = ''; return; }
  const st = cstate(c.id);
  const debt = st.bal + (o ? o.amount : 0);
  const after = debt - v;
  box.innerHTML = after > 0 ? `${esc(L('Qalacaq borc:'))} <b class="debt num">${money(after)}</b>` : after === 0 ? `<b class="pay">${esc(L('Borc tam bağlanacaq ✓'))}</b>` : esc(L('Borc bağlanacaq, artıq {0} avans kimi qalacaq', '+' + money(-after)));
}
function keepShopDraft() {
  const d = state.sheet.draft;
  if (document.getElementById('f_sname')) { d.name = val('f_sname'); d.address = val('f_saddr'); d.phone = pv('f_sphone'); }
}
// ad yazılıbsa müştərini tap və ya yarat
function ensureCustomer(name, phone) {
  name = String(name || '').trim().replace(/\s+/g, ' ');
  if (!name) return null;
  let c = findCustByName(name);
  if (!c) { c = touch({ id: uid(), name, phone: String(phone || '').trim(), tags: [], c: Date.now() }); db.customers.push(c); }
  else if (phone && !c.phone) { c.phone = String(phone).trim(); touch(c); }
  return c;
}
function newOp(o) { o.id = uid(); o.c = Date.now(); touch(o); db.ops.push(o); return o; }

// ---------- çıxarış: şəkil və PDF ----------
function loadImg(src) { return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
// çıxarış A4 səhifələrinə bölünür (uzun tarixçə də sığır): hər səhifə 1080×1528
async function drawStatement(cid) {
  const c = cust(cid), s = cstate(cid), h = C.history(db, cid), shop = db.cfg.shop, req = db.cfg.req.trim();
  const W = 1080, PH = 1528, P = 60, F = 'system-ui, -apple-system, Roboto, sans-serif', FOOT = 70;
  const reqLines = req ? req.split('\n') : [];
  const logo = await loadImg(shop.logo);
  const pages = [];
  let x, y;
  const newPage = () => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = PH;
    x = cv.getContext('2d'); x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, PH); pages.push(cv); y = 70;
  };
  const tableHead = () => {
    x.fillStyle = '#F4F7F9'; x.fillRect(P, y, W - 2 * P, 60);
    x.fillStyle = '#6B7785'; x.font = `700 26px ${F}`;
    x.fillText(L('Tarix'), P + 20, y + 40); x.fillText(L('Əməliyyat'), P + 250, y + 40);
    x.textAlign = 'right'; x.fillText(L('Məbləğ'), W - P - 230, y + 40); x.fillText(L('Qalıq'), W - P - 20, y + 40); x.textAlign = 'left';
    y += 60;
  };
  const need = hgt => { if (y + hgt > PH - FOOT) { newPage(); return true; } return false; };
  newPage();
  const gr = x.createLinearGradient(0, 0, W, 300); gr.addColorStop(0, '#14C7AF'); gr.addColorStop(1, '#0A675C');
  x.fillStyle = gr; x.fillRect(0, 0, W, 300);
  let tx = P;
  if (logo) {
    x.save(); x.beginPath(); x.arc(P + 80, 150, 80, 0, Math.PI * 2); x.closePath(); x.fillStyle = '#fff'; x.fill(); x.clip();
    const k = Math.max(160 / logo.width, 160 / logo.height); x.drawImage(logo, P + 80 - logo.width * k / 2, 150 - logo.height * k / 2, logo.width * k, logo.height * k); x.restore();
    tx = P + 200;
  }
  x.fillStyle = '#fff';
  x.font = `800 52px ${F}`; x.fillText(shop.name || L('Borc çıxarışı'), tx, 130, W - tx - P);
  x.font = `500 30px ${F}`; x.globalAlpha = .92;
  if (shop.address) x.fillText('📍 ' + shop.address, tx, 185, W - tx - P);
  if (shop.phone) x.fillText('📞 ' + shop.phone, tx, 232, W - tx - P);
  x.globalAlpha = 1;
  y = 380;
  x.fillStyle = '#0F1A24'; x.font = `800 44px ${F}`; x.fillText(L('Borc çıxarışı'), P, y);
  x.font = `500 28px ${F}`; x.fillStyle = '#6B7785'; x.textAlign = 'right'; x.fillText(fmtDate(today()) + ', ' + nowHm(), W - P, y); x.textAlign = 'left';
  y += 60; x.fillStyle = '#0F1A24'; x.font = `700 36px ${F}`; x.fillText(L('Müştəri: {0}', c.name), P, y, W - 2 * P);
  if (c.phone) { y += 46; x.font = `500 30px ${F}`; x.fillStyle = '#6B7785'; x.fillText('📞 ' + c.phone, P, y); }
  y += 60;
  tableHead();
  for (const { o, bal } of h) {
    if (need(74)) tableHead();
    const n = o.kind === 'nisye';
    x.fillStyle = '#0F1A24'; x.font = `500 28px ${F}`;
    x.fillText(fmtShort(o.date) + '.' + o.date.slice(0, 4), P + 20, y + 46);
    const done = o.kind === 'in';
    x.font = `600 28px ${F}`; x.fillText(done ? L('İş — tam ödənildi') : n ? L('Nisyə') : L('Ödəniş'), P + 250, y + 36);
    x.font = `400 22px ${F}`; x.fillStyle = '#6B7785';
    x.fillText((o.note || o.src || (n ? (o.due ? L('ödəmə günü {0}', fmtShort(o.due)) : '') : (o.method === 'card' ? L('kart') : L('nağd')))).slice(0, 34), P + 250, y + 64);
    x.textAlign = 'right'; x.font = `700 28px ${F}`; x.fillStyle = n ? '#D9480F' : '#16A34A';
    x.fillText((done ? '' : n ? '+' : '−') + money(o.amount), W - P - 230, y + 46);
    x.fillStyle = '#0F1A24'; x.fillText(bal < 0 ? '+' + money(-bal) : money(bal), W - P - 20, y + 46); x.textAlign = 'left';
    y += 74; x.fillStyle = '#E7ECF0'; x.fillRect(P, y - 1, W - 2 * P, 2);
  }
  const boxH = s.debt > 0 && s.due ? 250 : 206;
  need(40 + boxH); y += 40;
  const line = (l, v, col, big) => { x.font = `${big ? 800 : 600} ${big ? 36 : 30}px ${F}`; x.fillStyle = '#0F1A24'; x.fillText(l, P + 20, y); x.textAlign = 'right'; x.fillStyle = col; x.fillText(v, W - P - 20, y); x.textAlign = 'left'; y += big ? 64 : 52; };
  x.fillStyle = '#F4F7F9'; x.fillRect(P, y - 10, W - 2 * P, boxH);
  y += 40;
  line(L('İlkin borc (cəmi nisyə)'), money(s.given), '#D9480F');
  line(L('Ödənilib'), money(s.paid), '#16A34A');
  if (s.advance > 0) line(L('Avans (artıq ödəniş)'), '+' + money(s.advance), '#16A34A', true);
  else line(L('Qalan borc'), money(s.debt), s.debt ? '#DC2626' : '#16A34A', true);
  if (s.debt > 0 && s.due) { y += 6; x.font = `600 28px ${F}`; x.fillStyle = s.overdue ? '#DC2626' : '#0F1A24'; x.fillText(L('Ödəmə günü: {0}', fmtDate(s.due)) + (s.overdue ? ' (' + L('{0} gün gecikir', s.overdue) + ')' : ''), P + 20, y); y += 30; }
  if (reqLines.length) {
    const rh = 60 + reqLines.length * 44;
    need(40 + rh); y += 40;
    x.strokeStyle = '#0E9384'; x.lineWidth = 3; x.strokeRect(P, y, W - 2 * P, rh);
    x.fillStyle = '#0E9384'; x.font = `800 28px ${F}`; x.fillText(L('Ödəniş üçün'), P + 24, y + 44);
    x.fillStyle = '#0F1A24'; x.font = `600 30px ${F}`;
    reqLines.forEach((l, i) => x.fillText(l, P + 24, y + 92 + i * 44, W - 2 * P - 48));
    y += rh;
  }
  // səhifə nömrələri; tək səhifədə artıq boşluq kəsilir
  // su nişanı: dükanın adı və tarix (saxtalaşdırmaq çətinləşsin)
  const wm = (shop.name || APP_NAME) + ' · ' + fmtDate(today());
  pages.forEach(cv => {
    const g = cv.getContext('2d'); g.save(); g.globalAlpha = 0.07; g.fillStyle = '#0F1A24'; g.font = `800 54px ${F}`; g.textAlign = 'center';
    for (let yy = 260; yy < cv.height; yy += 420) { g.save(); g.translate(W / 2, yy); g.rotate(-Math.PI / 7); g.fillText(wm, 0, 0); g.restore(); }
    g.restore();
  });
  pages.forEach((cv, i) => {
    const g = cv.getContext('2d'); g.font = `500 22px ${F}`; g.fillStyle = '#8B8D98'; g.textAlign = 'center';
    if (pages.length > 1) g.fillText(L('Səhifə {0} / {1}', i + 1, pages.length), W / 2, PH - 30);
  });
  if (pages.length === 1) {
    const end = Math.min(PH, y + 60), out = document.createElement('canvas'); out.width = W; out.height = end;
    out.getContext('2d').drawImage(pages[0], 0, 0); return [out];
  }
  return pages;
}
function b64ToBytes(b64) { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
function bytesToB64(a) { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
// JPEG şəkillərdən PDF: hər şəkil bir səhifə (eni 595 pt = A4)
function pdfFromJpegs(imgs) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const add = p => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(n + ' 0 obj\n'); if (Array.isArray(body)) body.forEach(add); else add(body); add('\nendobj\n'); };
  const N = imgs.length, pageId = i => 3 + i * 3;
  add('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${imgs.map((_, i) => pageId(i) + ' 0 R').join(' ')}] /Count ${N} >>`);
  imgs.forEach(({ jpg, w, h }, i) => {
    const pw = 595, ph = Math.round(595 * h / w), id = pageId(i), content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    obj(id + 1, [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream']);
    obj(id + 2, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  const total = 3 + N * 3, xref = len;
  let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let n = 1; n < total; n++) x += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
  add(x);
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(len); let p = 0; for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}
async function makeStatement(cid, kind) {
  const c = cust(cid); if (!c) return;
  toast(L('Çıxarış hazırlanır…'));
  const pages = await drawStatement(cid);
  const base = 'Cixaris-' + c.name.replace(/[^\wəöüğışçƏÖÜĞİŞÇ]+/g, '_') + '-' + today();
  if (kind === 'png' && pages.length === 1) {
    const b64 = pages[0].toDataURL('image/png').split(',')[1];
    if (hasNative) Android.shareBase64(b64, base + '.png', 'image/png');
    return;
  }
  if (kind === 'png') toast(L('Çıxarış {0} səhifədir — PDF kimi göndərilir', pages.length));
  const pdf = pdfFromJpegs(pages.map(cv => ({ jpg: b64ToBytes(cv.toDataURL('image/jpeg', 0.92).split(',')[1]), w: cv.width, h: cv.height })));
  if (hasNative) Android.shareBase64(bytesToB64(pdf), base + '.pdf', 'application/pdf');
}

// ---------- Excel faylı (.xlsx) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let off = 0;
  const u16 = v => [v & 0xFF, (v >> 8) & 0xFF], u32 = v => [v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >>> 24) & 0xFF];
  for (const [name, text] of files) {
    const nb = enc.encode(name), db_ = enc.encode(text), crc = crc32(db_);
    const head = [0x50, 0x4B, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(db_.length), ...u32(db_.length), ...u16(nb.length), ...u16(0)];
    chunks.push(new Uint8Array(head), nb, db_);
    central.push([new Uint8Array([0x50, 0x4B, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(db_.length), ...u32(db_.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nb]);
    off += head.length + nb.length + db_.length;
  }
  let csize = 0; for (const [h, n] of central) { chunks.push(h, n); csize += h.length + n.length; }
  chunks.push(new Uint8Array([0x50, 0x4B, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)]));
  const total = chunks.reduce((s, c) => s + c.length, 0), out = new Uint8Array(total);
  let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}
function xlsx(sheets) {
  const x = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  const col = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const sheetXml = rows => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = col(ci) + (ri + 1);
    if (typeof v === 'number') return `<c r="${ref}"${ri === 0 ? ' s="1"' : ''}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]
  ].concat(sheets.map((s, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s.rows)]));
  return zipStore(files);
}
function exportXlsx(from, to) {
  const td = today(), q = v => Math.round(v) / 100;
  from = from || '0000-00-00'; to = to || td;
  const ops = allOps().filter(o => o.date >= from && o.date <= to).sort(C.byWhen);
  const sign = o => o.kind === 'out' ? -1 : 1;
  const kassa = [[L('Tarix'), L('Saat'), L('Növ'), L('Mənbə / Kateqoriya'), L('Müştəri / Qeyd'), L('Üsul'), L('Məbləğ (₼)')]].concat(ops.filter(o => ['in', 'out', 'pay'].includes(o.kind)).map(o => [o.date, o.time || '', L(KIND[o.kind].t), o.src || o.cat || '', o.cid ? opCust(o) + (o.note ? ' — ' + o.note : '') : o.did ? (debtRec(o.did) || {}).name || '' : (o.note || ''), o.method === 'card' ? L('Kart') : L('Nağd'), sign(o) * q(o.amount)]));
  const B = C.balances(db, to), F = C.flow(db, from, to);
  kassa.push([], ['', '', '', '', L('Dövr'), '', (from === '0000-00-00' ? L('hamısı') : from) + ' — ' + to],
    ['', '', '', '', L('Dövrün gəliri'), '', q(F.income)], ['', '', '', '', L('Dövrün xərci'), '', -q(F.expense)], ['', '', '', '', L('Dövrün nəticəsi'), '', q(F.net)],
    ['', '', '', '', L('Kassada nağd ({0})', to), '', q(B.cash)], ['', '', '', '', L('Kartda ({0})', to), '', q(B.card)], ['', '', '', '', L('Cəmi ({0})', to), '', q(B.total)]);
  const nis = [[L('Müştəri'), L('Tarix'), L('Məbləğ (₼)'), L('Ödəmə günü'), L('Qeyd'), L('Uzadılıb')]].concat(ops.filter(o => o.kind === 'nisye').map(o => [opCust(o), o.date, q(o.amount), o.due || '', [o.src, o.note].filter(Boolean).join(' · '), o.ext && o.ext.length ? o.ext.length : '']));
  const cs = [[L('Ad'), L('Telefon'), L('Qruplar'), L('Cəmi nisyə (₼)'), L('Ödənilib (₼)'), L('Qalıq borc (₼)'), L('Avans (₼)'), L('Ödəmə günü'), L('Gecikmə (gün)')]].concat(db.customers.map(c => { const s = C.custState(db, c.id, td); return [c.name, c.phone || '', (c.tags || []).map(tagName).join(', '), q(s.given), q(s.paid), q(s.debt), q(s.advance), s.debt ? s.due : '', s.overdue || 0]; }));
  const dbt = [[L('Növ'), L('Ad'), L('Telefon'), L('Cəmi (₼)'), L('Qaytarılıb (₼)'), L('Qalıq (₼)'), L('Qaytarma günü')]];
  for (const side of ['lend', 'borrow']) for (const g of C.parties(db, side, td)) dbt.push([side === 'lend' ? L('Verdiyim') : L('Aldığım'), g.name, g.phone || '', q(g.total), q(g.back), q(g.left), g.due || '']);
  const bytes = xlsx([{ name: L('Kassa'), rows: kassa }, { name: L('Nisyə'), rows: nis }, { name: L('Müştərilər'), rows: cs }, { name: L('Borclar'), rows: dbt }]);
  if (hasNative) Android.shareBase64(bytesToB64(bytes), 'MyFinance-' + (from === '0000-00-00' ? td : from + '_' + to) + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return bytes;
}

// ---------- düymələr ----------
const actions = {
  tab(v) { state.tab = v; state.pages = []; state.sheet = null; anim('tab'); render(); window.scrollTo(0, 0); },
  back() { window.onBack(); },
  shade() { closeSheet(); },
  noop() {},
  settings() { state.checkResult = null; pushPage({ kind: 'settings' }); },
  addMenu() { openSheet({ kind: 'add' }); },
  add(v) { openSheet({ kind: v }); },
  addOn(v) { openSheet({ kind: v, date: state.kday }); }, // Kassada baxılan günə yazılır
  openCust(v) { pushPage({ kind: 'cust', id: v }); },
  openKassa() { state.kday = today(); pushPage({ kind: 'kassa' }); },
  openKassaDay() { if (state.kday > today()) state.kday = today(); pushPage({ kind: 'kassa' }); }, // golden lion main screen: Kassa for the day shown there
  allIncome() { pushPage({ kind: 'all', k: 'in', m: '', q: '', from: '', to: '' }); }, // golden lion main screen: every income ever written
  topCust() { state.csort = 'top'; state.seg = 'active'; state.tag = ''; actions.tab('people'); }, // golden lion main screen: customers who gave the most work first
  openReport() { pushPage({ kind: 'report', m: today().slice(0, 7) }); },
  rmon(v) { const pg = topPage(); const m = C.addMonths(pg.m + '-01', +v).slice(0, 7); if (m <= today().slice(0, 7)) { pg.m = m; render(); } },
  xlsxMonth(v) { const [a, b] = v.split('|'); needPin(() => exportXlsx(a, b)); },
  openAll() { pushPage({ kind: 'all', k: '', m: '', q: '', from: '', to: '' }); },
  allF(v) { const [g, x] = v.split('|'); const pg = topPage(); pg[g] = x; pg.q = val('tq'); render(); },
  seg(v) { state.seg = v; render(); },
  tagF(v) { state.tag = v; render(); },
  csort(v) { state.csort = v; state.sortOpen = false; render(); },
  sortToggle() { state.sortOpen = !state.sortOpen; render(); },
  side(v) { state.side = v; render(); },
  kday(v) { const d = C.addDays(state.kday, +v); if (d <= today()) { state.kday = d; render(); } },
  newCust() { openSheet({ kind: 'cust' }); },
  editCust(v) { openSheet({ kind: 'cust', id: v }); },
  mergeOpen(v) { openSheet({ kind: 'merge', id: v }); },
  mergeTo(v) {
    const from = cust(state.sheet.id), to = cust(v); if (!from || !to) return;
    const n = db.ops.filter(o => o.cid === from.id).length;
    ask({ title: L('«{0}» → «{1}»', from.name, to.name), text: L('{0} əməliyyat «{1}»-ə keçəcək, «{2}» siyahıdan silinəcək. Hesablama dəyişmir.', n, to.name, from.name), ok: L('Birləşdir'), icon: '🔗',
      run() {
        for (const o of db.ops) if (o.cid === from.id) { o.cid = to.id; touch(o); }
        if (!to.phone && from.phone) to.phone = from.phone;
        to.tags = [...new Set((to.tags || []).concat(from.tags || []))]; touch(to);
        db.customers = db.customers.filter(x => x.id !== from.id); db.removed[from.id] = Date.now();
        state.sheet = null; state.pages = state.pages.filter(p => !(p.kind === 'cust' && p.id === from.id));
        save(); pushPage({ kind: 'cust', id: to.id }); toast(L('Birləşdirildi ✓'));
      } });
  },
  tagToggle(v, e, el) { el.classList.toggle('on'); },
  contact() { if (hasNative) Android.pickContact(); },
  whoPick(v) { const c = cust(v); const n = document.getElementById('f_name'); if (c && n) { n.value = c.name; whoSuggest(); calcPreview(); } },
  sugPick(v) { const i = v.indexOf('|'), id = v.slice(0, i), e = document.getElementById(id); if (e) { e.value = v.slice(i + 1); suggest(id); } },
  pick(v, e, el) {
    el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el));
    const nb = document.getElementById('nisyebox'); if (nb) nb.classList.toggle('hidden', v !== 'method|nisye');
  },
  calcOp(v) {
    const e = document.getElementById('f_amount'); if (!e) return;
    const p = e.selectionStart != null ? e.selectionStart : e.value.length;
    e.value = e.value.slice(0, p) + v + e.value.slice(e.selectionEnd != null ? e.selectionEnd : p);
    e.focus(); try { e.setSelectionRange(p + 1, p + 1); } catch (er) {}
    calcPreview();
  },
  fillAmt(v) { const e = document.getElementById('f_amount'); if (e) { e.value = amountInput(+v); calcPreview(); } },
  dueSet(v, e, el) {
    const f = document.getElementById('f_due'); if (!f) return;
    el.parentElement.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === el));
    if (v === 'hand') { try { f.showPicker(); } catch (er) { f.focus(); } return; } // tarixi özü seçir
    const base = el.dataset.base || val('f_date') || today();
    f.value = C.addDays(base, +v);
  },
  // gəlir: nağd / kart — kassaya; nisyə — müştərinin nisyəsinə (gəlir deyil, ödənəndə gəlir olur)
  saveIn() {
    const s = state.sheet, amount = readAmount(); if (!amount) return;
    const o = s.id ? db.ops.find(x => x.id === s.id) : null;
    const method = picked('method') || 'cash', src = val('f_src').trim(), date = readDate(), time = val('f_time') || nowHm();
    const extra = o ? 0 : readExtra(); if (isNaN(extra)) return toast(L('Məbləği düzgün yazın'));
    const name = o ? '' : val('f_name').trim(), n = document.getElementById('f_name');
    if (method === 'nisye' && !o) {
      if (!name) return toast(L('Müştərinin adını yazın'));
      const due = val('f_due');
      if (due && due < date) return toast(L('Ödəmə günü nisyə günündən əvvəl ola bilməz'));
      const c = ensureCustomer(name, pv('f_phone') || (n && n.dataset.phone));
      const n0 = newOp({ kind: 'nisye', cid: c.id, amount, src, note: val('f_note').trim(), date, time, due });
      addJobCost(extra, c.id, c.name, date, time, n0);
      save(); closeSheet(); return toast(L('Nisyə yazıldı (kassaya düşmür)'));
    }
    const data = { kind: 'in', amount, method, src, note: val('f_note').trim(), date, time };
    // müştəri seçilibsə (nağd / kart): gəlir onun tarixçəsinə də yazılır
    const c = name ? ensureCustomer(name, pv('f_phone') || (n && n.dataset.phone)) : null;
    if (c) data.cid = c.id;
    if (o) Object.assign(touch(o), data); else addJobCost(extra, c ? c.id : '', c ? c.name : src || val('f_note').trim(), date, time, newOp(data));
    save(); closeSheet(); toast(L('Gəlir yazıldı'));
  },
  saveOut() {
    const s = state.sheet, amount = readAmount(); if (!amount) return;
    const o = s.id ? db.ops.find(x => x.id === s.id) : null;
    const data = { kind: 'out', amount, method: picked('method') || 'cash', cat: val('f_cat').trim(), note: val('f_note').trim(), date: readDate(), time: val('f_time') || nowHm() };
    if (o) Object.assign(touch(o), data); else newOp(data);
    save(); closeSheet(); toast(L('Xərc yazıldı'));
  },
  saveNisye() {
    const s = state.sheet, o = s.id ? db.ops.find(x => x.id === s.id) : null;
    let cid = o ? o.cid : s.cid;
    if (!cid) {
      const name = val('f_name').trim(); if (!name) return toast(L('Müştərinin adını yazın'));
      const n = document.getElementById('f_name');
      cid = ensureCustomer(name, pv('f_phone') || (n && n.dataset.phone)).id;
    }
    const amount = readAmount(); if (!amount) return;
    const extra = o ? 0 : readExtra(); if (isNaN(extra)) return toast(L('Məbləği düzgün yazın'));
    const date = readDate(), due = val('f_due');
    if (due && due < date) return toast(L('Ödəmə günü nisyə günündən əvvəl ola bilməz'));
    const data = { kind: 'nisye', cid, amount, note: val('f_note').trim(), date, time: val('f_time') || nowHm(), due };
    if (document.getElementById('f_src')) data.src = val('f_src').trim();
    if (o) Object.assign(touch(o), data); else addJobCost(extra, cid, cname(cid), date, data.time, newOp(data));
    save(); closeSheet(); toast(L('Nisyə yazıldı (kassaya düşmür)'));
  },
  savePay() {
    const s = state.sheet, o = s.id ? db.ops.find(x => x.id === s.id) : null;
    let cid = o ? o.cid : s.cid;
    if (!cid) {
      const c = findCustByName(val('f_name'));
      if (!c) return toast(L('Müştərini siyahıdan seçin'));
      cid = c.id;
    }
    const amount = readAmount(); if (!amount) return;
    const data = { kind: 'pay', cid, amount, method: picked('method') || 'cash', note: val('f_note').trim(), date: readDate(), time: val('f_time') || nowHm() };
    if (o) Object.assign(touch(o), data); else newOp(data);
    save(); closeSheet();
    const st = cstate(cid);
    toast(st.advance ? L('Ödəniş yazıldı · avans: {0}', '+' + money(st.advance)) : st.debt ? L('Ödəniş yazıldı · qalıq: {0}', money(st.debt)) : L('Ödəniş yazıldı · borc bağlandı ✓'));
  },
  saveCust() {
    const s = state.sheet, name = val('f_name').trim().replace(/\s+/g, ' ');
    if (!name) return toast(L('Adı yazın'));
    const same = findCustByName(name);
    if (same && same.id !== s.id) return toast(L('Bu adda müştəri artıq var'));
    const tags = [...app.querySelectorAll('[data-group="tags"] .on')].map(b => b.dataset.v);
    if (s.id) { const c = cust(s.id); Object.assign(touch(c), { name, phone: pv('f_phone'), tags }); save(); closeSheet(); }
    else {
      // yeni müştəri: görülən iş nisyə kimi, ödədiyi pul həmin günün gəliri kimi yazılır, əlavə xərc həmin günün gəlirindən çıxılır; borclu qalan = iş − ödədi
      const amt = id => { const t = val(id).trim(); if (!t) return 0; const v = C.evalExpr(t); return v == null || isNaN(v) || v < 0 ? NaN : v; };
      // Nağd / Kart: iş tam ödənilib — həmin günün gəliri. Nisyə: iş müştərinin nisyəsinə, ilkin ödəniş gəlirə yazılır.
      const how = picked('method') || 'cash', nis = how === 'nisye';
      const work = amt('f_work'), paid = nis ? amt('f_paid') : 0, extra = amt('f_extra');
      if ([work, paid, extra].some(isNaN)) return toast(L('Məbləği düzgün yazın'));
      if (nis && !work) return toast(L('Görülən işin dəyərini yazın'));
      if (nis && paid > work) return toast(L('İlkin ödəniş işin dəyərindən çox ola bilməz'));
      const date = readDate(), time = val('f_time') || nowHm(), due = nis ? val('f_due') : '';
      if (nis && due && due < date) return toast(L('Ödəmə günü nisyə günündən əvvəl ola bilməz'));
      const c = touch({ id: uid(), name, phone: pv('f_phone'), tags, c: Date.now() }); db.customers.push(c);
      let w0 = null;
      if (work && !nis) w0 = newOp({ kind: 'in', cid: c.id, amount: work, method: how, src: name, note: L('Görülən iş'), date, time });
      if (work && nis) w0 = newOp({ kind: 'nisye', cid: c.id, amount: work, note: L('Görülən iş'), date, time, due: work > paid ? due : '' });
      if (paid) newOp({ kind: 'pay', cid: c.id, amount: paid, method: 'cash', note: L('İlkin ödəniş'), date, time });
      addJobCost(extra, c.id, name, date, time, w0); // gəlirdən çıxılır
      save(); state.sheet = null; pushPage({ kind: 'cust', id: c.id });
      if (work || extra) toast(nis && work - paid > 0 ? L('Yazıldı · borclu qaldı: {0}', money(work - paid)) : L('Yazıldı'));
    }
  },
  editOp(v) {
    const o = db.ops.find(x => x.id === v); if (!o) return;
    if (o.kind === 'lback' || o.kind === 'brep') return openSheet({ kind: 'backEdit', id: o.id });
    openSheet({ kind: o.kind, id: o.id });
  },
  delOp(v) {
    const o = db.ops.find(x => x.id === v); if (!o) return;
    ask({ title: L('Silinsin?'), text: L('{0} — {1}. Zibil qutusundan 30 gün ərzində qaytarmaq olar.', opTitle(o), money(o.amount)), ok: L('Sil'), danger: true,
      run() { needDel(() => { trashOp(o); state.sheet = null; save(); render(); toast(L('Zibil qutusuna atıldı')); }); } });
  },
  delCust(v) {
    const c = cust(v); if (!c) return;
    const n = db.ops.filter(o => o.cid === v).length;
    ask({ title: L('{0} silinsin?', c.name), text: (n ? L('Onun {0} əməliyyatı kassada və hesabatda qalır.', n) + ' ' : '') + L('Zibil qutusundan 30 gün ərzində qaytarmaq olar.'), ok: L('Sil'), danger: true,
      run() { needDel(() => { trashCustomer(c); state.pages.pop(); save(); render(); toast(L('Zibil qutusuna atıldı')); }); } });
  },
  payFor(v) { openSheet({ kind: 'pay', cid: v }); },
  nisyeFor(v) { openSheet({ kind: 'nisye', cid: v }); },
  // borcu tam bağla: ödəniş forması tam məbləğlə açılır — tarix, saat, nağd/kart seçilir
  closeDebt(v) { const s = cstate(v); if (!(s.debt > 0)) return; openSheet({ kind: 'pay', cid: v, full: s.debt }); },
  extend(v) { if (!cstate(v).open.length) return toast(L('Açıq nisyə yoxdur')); openSheet({ kind: 'extend', cid: v }); },
  saveExtend() {
    const st = cstate(state.sheet.cid), it = st.open.find(x => x.n.due === st.due) || st.open[0];
    const nd = val('f_due'); if (!nd) return toast(L('Yeni tarixi seçin'));
    const n = db.ops.find(o => o.id === it.n.id);
    if (nd === n.due) return toast(L('Tarix eynidir'));
    n.ext = (n.ext || []).concat([{ old: n.due || n.date, at: today(), note: val('f_note').trim() }]);
    n.due = nd; touch(n);
    save(); closeSheet(); toast(L('Ödəmə günü uzadıldı: {0}', fmtDate(nd)));
  },
  call(v) {
    const t = v.slice(0, 1), x = v.slice(2);
    const phone = t === 'c' ? (cust(x) || {}).phone : x;
    if (!phone) return toast(L('Nömrə yazılmayıb'));
    openUrl('tel:' + phone.replace(/[^\d+]/g, ''));
  },
  msg(v) { const c = cust(v); if (!c) return; if (!(cstate(v).debt > 0)) return toast(L('Bu müştərinin borcu yoxdur')); openSheet({ kind: 'msg', cid: v }); },
  tone(v) { state.sheet.tone = +v; render(); },
  sendWa(v) { const c = cust(v); state.sent[v] = true; openUrl(waLink(c.phone, val('f_msg'))); closeSheet(); },
  quickWa(v) { const c = cust(v); if (!c) return; state.sent[v] = true; render(); openUrl(waLink(c.phone, waMessage(c, C.toneFor(cstate(v).overdue)))); },
  stmt(v) { if (!C.history(db, v).length) return toast(L('Tarixçə boşdur')); openSheet({ kind: 'stmt', cid: v }); },
  stmtGo(v) { const cid = state.sheet.cid; closeSheet(); needPin(() => makeStatement(cid, v)); },
  // borclar
  openParty(v) { const i = v.indexOf('|'); pushPage({ kind: 'party', side: v.slice(0, i), key: v.slice(i + 1) }); },
  openDebt(v) { const d = debtRec(String(v).slice(1)); if (d) pushPage({ kind: 'party', side: d.side, key: C.partyKeyOf(db, d) }); },
  newDebt(v) { const i = v.indexOf('|'); openSheet({ kind: 'debt', side: v.slice(0, i), key: v.slice(i + 1) }); },
  editDebt(v) { openSheet({ kind: 'debt', id: v }); },
  saveDebt() {
    const s = state.sheet, d = s.id ? debtRec(s.id) : null, side = d ? d.side : s.side;
    const name = val('f_name').trim().replace(/\s+/g, ' '); if (!name) return toast(L('Adı yazın'));
    const amount = readAmount(); if (!amount) return;
    const date = readDate(), due = val('f_due');
    if (due && due < date) return toast(L('Qaytarma günü borc günündən əvvəl ola bilməz'));
    const n = document.getElementById('f_name');
    const data = { side, name, phone: pv('f_phone') || (n && n.dataset.phone) || '', amount, date, time: val('f_time') || nowHm(), due, note: val('f_note').trim() };
    // telefon yazılmayıbsa və bu adda yalnız bir nəfər varsa, onun telefonu götürülür (eyni adam ayrı düşməsin)
    if (!data.phone) { const same = C.parties(db, side, today()).filter(g => C.norm(g.name) === C.norm(name) && g.phone); if (same.length === 1) data.phone = same[0].phone; }
    if (d) {
      const paid = C.debtPaid(db, d);
      if (amount < paid) return toast(L('Qaytarılan məbləğdən az ola bilməz: {0}', money(paid)));
      if (d.total && amount !== d.amount) delete d.total;
      Object.assign(touch(d), data);
    }
    else db.debts.push(touch(Object.assign({ id: uid(), c: Date.now() }, data)));
    save(); closeSheet();
    toast(side === 'lend' ? L('Verdiyim borc yazıldı (hesaba qatılmır)') : L('Aldığım borc yazıldı (hesaba qatılmır)'));
  },
  delDebt(v) {
    const d = debtRec(v); if (!d) return;
    ask({ title: L('Silinsin?'), text: L('{0} — {1}. Zibil qutusundan 30 gün ərzində qaytarmaq olar.', d.name, money(d.amount)), ok: L('Sil'), danger: true,
      run() { needDel(() => { trashDebt(d); state.sheet = null; const tp = topPage(); if (tp && tp.kind === 'party' && !partyOf(tp.side, tp.key)) state.pages.pop(); save(); render(); toast(L('Zibil qutusuna atıldı')); }); } });
  },
  newBack(v) { const i = v.indexOf('|'); openSheet({ kind: 'back', side: v.slice(0, i), key: v.slice(i + 1) }); },
  pickWho(v, e, el) {
    el.parentElement.querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === el));
    state.sheet.key = v;
    const a = document.getElementById('f_amount'); if (a) { a.value = amountInput(+el.dataset.left); calcPreview(); }
  },
  saveBack() {
    const s = state.sheet; if (!s.key) return toast(L('Kimi seçin'));
    const g = partyOf(s.side, s.key); if (!g) return;
    const amount = readAmount(); if (!amount) return;
    if (amount > g.left) return toast(L('Qalıqdan çox ola bilməz: {0}', money(g.left)));
    const date = readDate(), time = val('f_time') || nowHm(), note = val('f_note').trim();
    for (const x of C.allocBack(db, s.side, s.key, amount)) newOp({ kind: C.backKind(s.side), did: x.did, amount: x.amount, date, time, note });
    save(); closeSheet();
    const g2 = partyOf(s.side, s.key);
    toast(g2 && g2.left > 0 ? L('Yazıldı · qalıq: {0}', money(g2.left)) : L('Borc bağlandı ✓'));
  },
  saveBackEdit() {
    const o = db.ops.find(x => x.id === state.sheet.id); if (!o) return;
    const amount = readAmount(); if (!amount) return;
    const d = debtRec(o.did);
    if (d) { const left = C.debtTotal(d) - C.debtPaid(db, d) + o.amount; if (amount > left) return toast(L('Qalıqdan çox ola bilməz: {0}', money(left))); }
    Object.assign(touch(o), { amount, date: readDate(), time: val('f_time') || nowHm(), note: val('f_note').trim() });
    save(); closeSheet();
  },
  partyWa(v) { const i = v.indexOf('|'), side = v.slice(0, i), g = partyOf(side, v.slice(i + 1)); if (g) openUrl(waLink(g.phone, msgParty(g, side === 'lend'))); },
  // təsdiq
  cfmNo() { state.confirm = null; render(); },
  cfmOk() { const c = state.confirm; state.confirm = null; c.run(); render(); },
  cfmAlt() { const c = state.confirm; state.confirm = null; c.runAlt(); render(); },
  // ayarlar
  shop() { openSheet({ kind: 'shop', draft: Object.assign({}, db.cfg.shop) }); },
  logoPick() { keepShopDraft(); if (hasNative) Android.pickPhoto(); },
  logoDel() { keepShopDraft(); state.sheet.draft.logo = ''; render(); },
  saveShop() { keepShopDraft(); const d = state.sheet.draft; setCfg('shop', { name: d.name.trim(), address: d.address.trim(), phone: d.phone.trim(), logo: d.logo || '' }); save(); closeSheet(); toast(L('Vizitkart yadda saxlandı')); },
  req() { openSheet({ kind: 'req' }); },
  saveReq() { setCfg('req', val('f_req')); save(); closeSheet(); toast(L('Rekvizitlər yadda saxlandı')); },
  tags() { openSheet({ kind: 'tags' }); },
  tagAdd() { const t = val('f_tag').trim(); if (!t) return; if (db.cfg.tags.some(x => C.norm(x) === C.norm(t))) return toast(L('Bu qrup var')); setCfg('tags', db.cfg.tags.concat([t])); save(); render(); },
  tagDel(v) {
    ask({ title: L('«{0}» qrupu silinsin?', tagName(v)), text: L('Müştərilər silinmir, yalnız bu qrup işarəsi götürülür.'), ok: L('Sil'), danger: true,
      run() { needDel(() => { setCfg('tags', db.cfg.tags.filter(t => t !== v)); for (const c of db.customers) if ((c.tags || []).includes(v)) { c.tags = c.tags.filter(t => t !== v); touch(c); } if (state.tag === v) state.tag = ''; save(); render(); }); } });
  },
  recs() { pushPage({ kind: 'recs' }); },
  recEdit(v) { openSheet({ kind: 'rec', id: v || null }); },
  saveRec() {
    const name = val('f_rname').trim(); if (!name) return toast(L('Adını yazın'));
    const amount = readAmount(); if (!amount) return;
    const day = Math.round(+val('f_rday')); if (!(day >= 1 && day <= 31)) return toast(L('Ayın gününü 1–31 arasında yazın'));
    const s = state.sheet, data = { name, amount, day, method: picked('method') || 'cash' };
    if (s.id) Object.assign(touch(db.recs.find(r => r.id === s.id)), data); else db.recs.push(touch(Object.assign({ id: uid(), from: today().slice(0, 7) }, data)));
    save(); closeSheet();
  },
  delRec(v) {
    const r = db.recs.find(x => x.id === v); if (!r) return;
    ask({ title: L('{0} silinsin?', r.name), text: L('Keçmiş ödənişlər kassada qalır.'), ok: L('Sil'), danger: true,
      run() { needDel(() => { db.recs = db.recs.filter(x => x.id !== v); db.removed[v] = Date.now(); db.trash.unshift(touch({ id: uid(), at: Date.now(), kind: 'rec', rec: r })); state.sheet = null; save(); render(); }); } });
  },
  recPay(v) {
    const [rid, mm] = String(v).split('|');
    const r = db.recs.find(x => x.id === rid); if (!r) return;
    const m = /^\d{4}-\d{2}$/.test(mm || '') ? mm : today().slice(0, 7); // keçmiş ayın ödənilməmiş xərci də bağlana bilər
    if (C.recPaid(db, r, m)) return toast(L('Bu ay artıq ödənilib'));
    ask({ title: L('{0} ödənildi?', r.name), text: L('{0} ({1}) bu günün xərci kimi kassaya yazılacaq.', money(r.amount), r.method === 'card' ? L('kart') : L('nağd')), ok: L('Ödədim'), icon: '📌',
      run() { newOp({ kind: 'out', amount: r.amount, method: r.method || 'cash', cat: r.name, note: '', rec: r.id, recMonth: m, date: today(), time: nowHm() }); save(); toast(L('Xərc yazıldı')); } });
  },
  summary() { openSheet({ kind: 'summary' }); },
  saveSummary() { const t = val('f_sum'); if (!t) return; if (hasNative) Android.setSummaryTime(t); setCfg('sum', t); save(); closeSheet(); toast(L('Hər gün {0}-da xatırladılacaq', t)); },
  dueTimeSet() { openSheet({ kind: 'dueTime' }); },
  saveDueTime() { const t = val('f_dtime'); if (!t) return; if (hasNative && Android.setDueTime) Android.setDueTime(t); setCfg('due', t); save(); closeSheet(); toast(L('Borc xatırlatması hər gün {0}-da', t)); },
  notifOpen() { if (hasNative && Android.openNotifSettings) Android.openNotifSettings(); },
  eye() { hideNums = !hideNums; try { localStorage.setItem('mfHide', hideNums ? '1' : '0'); } catch (e) {} applyTheme(); setCfg('hide', hideNums); save(); render(); },
  offSummary() { if (hasNative) Android.setSummaryTime(''); setCfg('sum', ''); save(); closeSheet(); },
  syncLink() { if (hasNative && !state.decoy) Android.syncLink(); },
  openSync() { state.checkResult = null; pushPage({ kind: 'sync' }); },
  openSecurity() { pushPage({ kind: 'security' }); },
  openDevs() { pushPage({ kind: 'devs' }); },
  bkMenu() { openSheet({ kind: 'bk' }); },
  bkSendOpen() { if (!canCrypto()) return toast(L('Bu cihazda şifrələmə dəstəklənmir')); openSheet({ kind: 'bkpw' }); },
  bkSend() {
    const a = val('f_pw1'), b = val('f_pw2');
    if (a.length < 4) return toast(L('Parol ən azı 4 simvol olmalıdır'));
    if (a !== b) return toast(L('Parollar eyni deyil'));
    closeSheet(); toast(L('Hazırlanır…'));
    encryptText(JSON.stringify(db), a).then(t => Android.shareFile(t, bkName() + '-' + today() + '.json'), () => toast(L('Şifrələmə alınmadı')));
  },
  bkOpen() {
    const pw = val('f_pw1'), o = state.impEnc; if (!o || !pw) return;
    decryptText(o, pw).then(t => { state.impEnc = null; closeSheet(); window.onImported(t); }, () => toast(L('Parol səhvdir')));
  },
  gpw() { if (!canCrypto()) return toast(L('Bu cihazda şifrələmə dəstəklənmir')); openSheet({ kind: 'gpw' }); },
  gpwSave() {
    const a = val('f_pw1'), b = val('f_pw2');
    if (a.length < 6) return toast(L('Parol ən azı 6 simvol olmalıdır'));
    if (a !== b) return toast(L('Parollar eyni deyil'));
    lsSet('mfEncPw', a); sync.encNeed = false; closeSheet(); toast(L('Google faylı şifrələnir'));
    if (sync.account) runSync('push');
  },
  gpwChange() { needPin(() => { try { localStorage.removeItem('mfEncPw'); } catch (e) {} openSheet({ kind: 'gpw' }); }); },
  gpwOff() {
    ask({ title: L('Şifrələmə söndürülsün?'), text: L('Google-dakı fayl yenidən parolsuz yazılacaq. Digər cihazlarda da söndürün.'), ok: L('Söndür'), danger: true, icon: '🔐',
      run() { needPin(() => { try { localStorage.removeItem('mfEncPw'); } catch (e) {} state.sheet = null; render(); if (sync.account) runSync('push'); }); } });
  },
  nhide() { setCfg('nhide', !cfgv('nhide')); save(); pushNative(); render(); },
  alock() { openSheet({ kind: 'alock' }); },
  alockSet(v) { if (+v && !(hasNative && Android.pinSet && Android.pinSet())) return toast(L('Əvvəlcə giriş kilidini qoyun')); setCfg('alock', +v); save(); closeSheet(); },
  owner() { openSheet({ kind: 'owner' }); },
  saveOwner() { setCfg('owner', val('f_owner').trim()); save(); closeSheet(); toast(L('Yadda saxlandı')); },
  dany() { setCfg('dany', cfgv('dany') === false); save(); render(); },
  dpin() {
    if (!(hasNative && Android.pinSet && Android.pinSet())) return toast(L('Əvvəlcə giriş kilidini qoyun'));
    const set = () => { state.pin = { mode: 'set1', type: lockType(), len: Android.pinLength(), entered: '', err: '', duress: true }; render(); };
    if (cfgv('dpin')) return ask({ title: L('Gizli PIN'), text: L('Gizli PIN-i dəyişmək və ya götürmək istəyirsiniz?'), ok: L('Dəyiş'), icon: '🕶', alt: L('Götür'),
      run() { needPin(set); }, runAlt() { needPin(() => { setCfg('dpin', null); save(); render(); toast(L('Gizli PIN götürüldü')); }); } });
    ask({ title: L('Gizli PIN'), text: L('Bu kod yazılanda proqram boş açılır və əsl məlumatlar görünmür (heç nə yazılmır). Proqram bağlanıb əsl kodla açılanda hər şey yerindədir. Kod əsl koddan fərqli olmalıdır.'), ok: L('Qoy'), icon: '🕶', run() { needPin(set); } });
  },
  devUnlink(v) {
    const d = db.devs.find(x => x.id === v); if (!d) return;
    ask({ title: L('{0} ayrılsın?', d.n || '?'), text: L('Bu cihaz Google hesabından ayrılacaq və bazaya bir daha yazmayacaq. Ondakı məlumatlar qalır.'), ok: L('Ayır'), danger: true, icon: '⛓',
      run() { needPin(() => { Object.assign(d, { cmd: 'unlink', ct: Date.now() }); touch(d); save(); render(); toast(L('Cihaz internetə qoşulan kimi ayrılacaq')); }); } });
  },
  devWipe(v) {
    const d = db.devs.find(x => x.id === v); if (!d) return;
    ask({ title: L('{0} — məlumatlar silinsin?', d.n || '?'), text: L('Cihaz itibsə: o, internetə qoşulan kimi ondakı bütün məlumatlar silinəcək və Google hesabından ayrılacaq. Google-dakı məlumatlar və bu cihaz toxunulmur.'), ok: L('Sil'), danger: true, icon: '🗑',
      run() { needDel(() => { Object.assign(d, { cmd: 'wipe', ct: Date.now() }); touch(d); save(); render(); toast(L('Cihaz internetə qoşulan kimi məlumatları silinəcək')); }); } });
  },
  devDrop(v) { needDel(() => { db.devs = db.devs.filter(x => x.id !== v); db.removed[v] = Date.now(); save(); render(); }); },
  syncNow() { if (!sync.account) return; if (loadBroken) return toast(L('Məlumat faylı zədələnib — Google-a göndərilmir')); toast(L('Google-a göndərilir…')); runSync('push'); },
  checkBackup() { if (!sync.account) return; state.checkResult = null; toast(L('Yoxlanılır…')); runSync('check'); },
  syncUnlink() { ask({ title: L('Google hesabından ayrılsın?'), text: L('Telefondakı məlumatlar qalır, sadəcə Drive-a göndərilmə dayanır.'), ok: L('Ayır'), danger: true, icon: '☁', run() { needPin(() => { Android.syncUnlink(); sync.account = ''; sync.status = 'idle'; render(); }); } }); },
  xlsx() { openSheet({ kind: 'xlsx' }); },
  xlsxGo(v) {
    const td = today(), m0 = td.slice(0, 7) + '-01', pm = C.addMonths(m0, -1);
    const r = { month: [m0, td], prev: [pm, C.addDays(m0, -1)], all: ['', td], range: [val('f_xfrom'), val('f_xto') || td] }[v];
    if (v === 'range' && !r[0]) return toast(L('Başlanğıc tarixini seçin'));
    if (r[0] && r[0] > r[1]) return toast(L('Tarixlər səhvdir'));
    closeSheet(); needPin(() => exportXlsx(r[0], r[1]));
  },
  importFile() { state.sheet = null; render(); if (hasNative) Android.importFile(); },
  theme() { openSheet({ kind: 'theme' }); },
  setTheme(v) { if (!THEMES.includes(v)) return; theme = v; try { localStorage.setItem('mfTheme', theme); } catch (e) {} applyTheme(); setCfg('theme', theme); save(); render(); }, // the sheet stays open: mode and look are picked in it
  langPick() { openSheet({ kind: 'lang' }); },
  setLang(v) { lang = v; try { localStorage.setItem('mfLang', v); } catch (e) {} if (hasNative && Android.setLang) Android.setLang(v); applyTheme(); state.sheet = null; setCfg('lang', v); save(); render(); },
  pcMiniSet() { Android.setPcMini(!pcMini); },
  secure() { Android.setSecure(!Android.secureOn()); setCfg('secure', !!Android.secureOn()); save(); render(); },
  openTrash() { state.trashSel = new Set(); pushPage({ kind: 'trash' }); },
  openPrivacy() { pushPage({ kind: 'privacy' }); },
  checkUpdate() { if (!hasNative || !Android.checkUpdate) return toast(L('Yeniləmə yalnız proqramda yoxlanılır')); toast(L('Yoxlanılır…')); Android.checkUpdate(); },
  restore(v) {
    const e = db.trash.find(x => x.id === v); if (!e) return;
    const err = restoreEntry(e, Date.now());
    if (err) return toast(err);
    state.trashSel.delete(v); save(); render(); toast(L('Qaytarıldı'));
  },
  trashSel(v, ev, el) { if (el.checked) state.trashSel.add(v); else state.trashSel.delete(v); render(); },
  trashSelAll() { const all = db.trash.every(e => state.trashSel.has(e.id)); state.trashSel = new Set(all ? [] : db.trash.map(e => e.id)); render(); },
  restoreSel() { restoreMany(db.trash.filter(e => state.trashSel.has(e.id))); },
  restoreAll() { ask({ title: L('Hamısı bərpa edilsin?'), text: L('Zibil qutusundakı {0} qeydin hamısı yerinə qaytarılacaq.', db.trash.length), ok: L('Bərpa et'), icon: '♻️', run() { restoreMany(db.trash.slice()); } }); },
  emptyTrash() {
    ask({ title: L('Zibil qutusu boşaldılsın?'), text: L('İçindəkilər həmişəlik silinəcək, geri qaytarmaq olmayacaq.'), ok: L('Boşalt'), danger: true,
      run() { needDel(() => { const t = Date.now(); for (const e of db.trash) db.removed[e.id] = t; db.trash = []; save(); render(); }); } });
  },
  pin() {
    if (!hasNative) return;
    if (Android.pinSet()) {
      ask({ title: L('Giriş kilidi'), text: L('Kilidi dəyişmək və ya götürmək istəyirsiniz?'), ok: L('Dəyiş'), icon: '🔒', alt: L('Götür'),
        run() { state.pin = { mode: 'verify', type: lockType(), next: 'change', len: Android.pinLength(), entered: '', err: '' }; },
        runAlt() { state.pin = { mode: 'verify', type: lockType(), next: 'remove', len: Android.pinLength(), entered: '', err: '' }; } });
    } else openSheet({ kind: 'lockType' });
  },
  lockSet(v) { state.sheet = null; state.pin = { mode: 'set1', type: v, len: 4, entered: '', err: '' }; render(); },
  bio() { Android.setBio(!Android.bioEnabled()); setCfg('bio', !!Android.bioEnabled()); save(); render(); },
  pinKey(v) {
    const P = state.pin;
    if (v === 'del') P.entered = P.entered.slice(0, -1);
    else if (P.entered.length < P.len) P.entered += v;
    const dots = document.getElementById('pinDots');
    if (dots) dots.innerHTML = Array.from({ length: P.len }, (_, i) => `<i class="${i < P.entered.length ? 'on' : ''}"></i>`).join('');
    const er = document.getElementById('pinErr'); if (er) er.textContent = '';
    if (P.entered.length === P.len) setTimeout(() => pinDone(), 60);
  },
  pinLen(v) { Object.assign(state.pin, { len: +v, entered: '', err: '' }); render(); },
  pinCancel() { state.pin = null; state.pinCb = null; render(); },
  bioAsk() { Android.bioPrompt(); },
  pinForgot() {
    // iki yol: proqrama qoşulu Google hesabı və ya cihazın öz kilidi (telefonda ekran kilidi, kompüterdə Windows Hello)
    const pc = isPc(), g = !!(sync.account && Android.resetPinWithGoogle);
    const dev = pc ? !!(Android.helloAvailable && Android.helloAvailable()) : true;
    const devLbl = pc ? L('Windows kilidi ilə') : L('Telefonun ekran kilidi ilə');
    const devRun = () => { if (!Android.resetPinWithPhone()) toast(pc ? L('Kompüterdə Windows Hello (PIN, barmaq izi və ya üz) qurulmayıb') : L('Telefonda ekran kilidi qurulmayıb')); };
    if (!g && !dev) return toast(L('Google hesabı qoşulmayıb, Windows Hello da qurulmayıb — kilidi sıfırlamaq mümkün deyil'));
    const o = { title: L('Kilidi unutmusunuz?'), text: L('Kilidi necə sıfırlamaq istəyirsiniz? Məlumatlar silinmir.') + (g ? ' ' + L('Google: {0}', maskMail(sync.account)) : ''), icon: '🔑' };
    if (g) Object.assign(o, { ok: L('Google hesabı ilə'), run() { Android.resetPinWithGoogle(); } });
    else Object.assign(o, { ok: devLbl, run: devRun });
    if (g && dev) Object.assign(o, { alt: devLbl, altCls: 'ghost', runAlt: devRun });
    ask(o);
  },
  mfMenu(v) { if (state.pin) return; state.sheet = null; state.confirm = null; if (v === 'settings') { state.pages = []; actions.settings(); } else if (v.startsWith('tab:')) actions.tab(v.slice(4)); else if (actions[v]) actions[v](); }
};

app.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || !app.contains(el) || el.disabled) return;
  const a = el.dataset.a;
  if (a === 'shade' && e.target !== el) return;
  if (a === 'cfmNo' && e.target !== el && el.classList.contains('cfm-shade')) return;
  if (actions[a]) { e.preventDefault(); actions[a](el.dataset.v, e, el); }
});
// telefon xanası: yazdıqca +994 xx xxx xx xx formatına düzülür (kursor rəqəmlə birlikdə qalır)
function maskPhone(el) {
  const pos = el.selectionStart == null ? el.value.length : el.selectionStart;
  const cnt = C.fmtPhone(el.value.slice(0, pos)).replace(/\D/g, '').length;
  const v = C.fmtPhone(el.value) || '+994 ';
  if (v === el.value) return;
  el.value = v;
  let i = 0, n = 0;
  while (i < v.length && n < cnt) { if (/\d/.test(v[i])) n++; i++; }
  if (cnt < 4) i = v.length;
  try { el.setSelectionRange(i, i); } catch (e) {}
}
app.addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'f_phone' || id === 'f_sphone') return maskPhone(e.target);
  if (id === 'f_amount') return calcPreview();
  if (id === 'f_work' || id === 'f_paid') { if (!document.getElementById('f_left')) return; const w = C.evalExpr(val('f_work')) || 0, p = C.evalExpr(val('f_paid')) || 0, b = document.getElementById('f_left'); if (b) b.innerHTML = isNaN(w) || isNaN(p) ? '' : w - p > 0 ? `${esc(L('Borclu qaldı:'))} <b class="debt num">${money(w - p)}</b>` : w && w === p ? `<b class="pay">${esc(L('Tam ödədi ✓'))}</b>` : p > w ? esc(L('Artıq ödəniş avans kimi qalır: {0}', '+' + money(p - w))) : ''; return; }
  if (id === 'f_name') { delete e.target.dataset.phone; return whoSuggest(); }
  if (id === 'f_src' || id === 'f_cat') return suggest(id);
  if (id === 'q') return filterCust(e.target.value);
  if (id === 'mq') { const q = fold(e.target.value), qd = e.target.value.replace(/\D/g, ''); app.querySelectorAll('#mlist .row').forEach(r => r.classList.toggle('hidden', !!q && !r.dataset.s.includes(q) && !(qd.length > 1 && r.dataset.s.replace(/\D/g, '').includes(qd)))); return; }
  if (id === 'tq') { const pg = topPage(); if (pg) pg.q = e.target.value; return filterAll(); }
});
app.addEventListener('change', e => {
  if (e.target.id === 'tfrom' || e.target.id === 'tto') { const pg = topPage(); if (pg && pg.kind === 'all') { pg[e.target.id === 'tfrom' ? 'from' : 'to'] = e.target.value; filterAll(); } return; }
  if (e.target.id === 'kdate' && e.target.value) { state.kday = e.target.value > today() ? today() : e.target.value; render(); }
});
// məbləğ xanasından çıxanda ifadə nəticə ilə əvəz olunur (15+20+12,5 → 47,5)
app.addEventListener('focusout', e => {
  if (e.target.id !== 'f_amount' || !C.hasOp(e.target.value)) return;
  const v = C.evalExpr(e.target.value);
  if (v != null && !isNaN(v) && v > 0) { e.target.value = amountInput(v); calcPreview(); }
});

// ---------- başlanğıc ----------
if (hasNative && Android.setLang) Android.setLang(lang);
load();
if (!loadBroken && (captureDeviceCfg() || startChanged)) save(); // telefondakı baza Google-dakı ilə tam eyni qalsın
if (hasNative && Android.syncLinked) sync.account = Android.syncLinked();
if (pcWide()) document.documentElement.classList.add('pc');
let pcWideNow = pcWide();
window.onPcMini = on => { pcMini = !!on; pcWideNow = pcWide(); document.documentElement.classList.toggle('pc', pcWideNow); render(); };
window.addEventListener('resize', () => { const w = pcWide(); if (w === pcWideNow) return; pcWideNow = w; document.documentElement.classList.toggle('pc', w); render(); });
window.mfAct = v => actions.mfMenu(v); // kompüterdə yuxarı menyudan
// 30 gündən çox açılmayıbsa, Google girişi silinir (yenidən qoşmaq lazımdır)
(() => {
  const last = lsNum('mfLastOpen');
  if (sync.account && last && Date.now() - last > 30 * 86400000) {
    try { Android.syncUnlink(); } catch (e) {}
    sync.account = '';
    setTimeout(() => toast(L('Proqram 30 gündən çox açılmadığı üçün Google hesabından çıxış edildi — Ayarlarda yenidən qoşun')), 1200);
  }
  lsSet('mfLastOpen', Date.now());
})();
if (!loadBroken && touchDevice()) save();
if (hasNative && Android.pinSet && Android.pinSet() && Android.isLocked()) {
  state.pin = { mode: 'unlock', type: lockType(), len: Android.pinLength(), entered: '', err: '' };
  if (bioOn()) setTimeout(() => Android.bioPrompt(), 300);
}
queueCheck();
render();
pushNative();
phoneBackup();
if (sync.account && !state.pin && (sync.dirty || needLink())) setTimeout(() => runSync('push'), 500);
