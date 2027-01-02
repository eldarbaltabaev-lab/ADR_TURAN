// Тестовый стенд: общий «сервер Supabase» в Node для нескольких браузеров (компьютеров) + realtime.
// Реальные файлы (ADR, POB, Закрепления, WFM, Travel) лежат в tests/data/ (в git не попадают, см. tests/README.md)
// или в папке из переменной ADR_TEST_DATA.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..'), BASE = 'http://localhost:8765';
const DATA = path.resolve(process.env.ADR_TEST_DATA || path.join(__dirname, 'data')) + '/';
const FILES = { permanent: DATA + 'ADR_PERMANENT_09.12.xlsx', kerege: DATA + 'ADR_KEREGE_09.12.xlsx', site: DATA + 'Travel_09-10.12.xlsx' };
const mod = (p) => { try { return fs.readFileSync(require.resolve(p)); } catch (e) { return null; } };
const XLSX_JS = mod('xlsx/dist/xlsx.full.min.js');
const EXCELJS = mod('exceljs/dist/exceljs.min.js');

const LOCAL = /(src|href)="(?!https?:)((?:lib\/)?[a-zA-Z][\w.-]*\.(js|css|png|html))/g;   // свои файлы, включая библиотеки lib/
// страницы городков (CAMP_ID перед camp.js)
function makePages() {
  fs.mkdirSync(REPO + '/_t', { recursive: true });
  for (const c of ['turan', 'permanent', 'kerege']) for (const f of ['index', 'enclosement', 'inventory']) {
    const h = fs.readFileSync(`${REPO}/${f}.html`, 'utf8')
      .replace('<script src="camp.js', `<script>window.CAMP_ID='${c}';</script><script src="camp.js`)
      .replace(LOCAL, '$1="../$2');
    fs.writeFileSync(`${REPO}/_t/${c}_${f}.html`, h);
  }
  // кабинет разработчика
  fs.writeFileSync(`${REPO}/_t/owner.html`, fs.readFileSync(`${REPO}/owner.html`, 'utf8').replace(LOCAL, '$1="../$2'));
  for (const [k, f] of Object.entries(FILES)) if (fs.existsSync(f)) fs.copyFileSync(f, REPO + '/_t/' + k + '.xlsx');
}
const cleanPages = () => fs.rmSync(REPO + '/_t', { recursive: true, force: true });

// Файлы с данными — за конкретные дни. Набор ставит H.NOW = '2026-12-11T10:00:00' (до H.computer), и на всех «компьютерах» и на сервере
// этот день; часы идут как обычно. Иначе набор ломается сам по себе, когда дата в файле проходит
let skewMs = 0, skewFor = '';
function skew() { const n = module.exports.NOW || ''; if (n !== skewFor) { skewFor = n; skewMs = n ? new Date(n) - Date.now() : 0; } return skewMs; }

// ───── сервер ─────
class Server {
  constructor() { this.t = {}; this.subs = new Set(); this.reqs = 0; this.bytes = 0; this.lat = 0; this.fail = null; this.offline = new Set(); this.missing = new Set(); }
  tbl(n) { return (this.t[n] = this.t[n] || new Map()); }
  now() { const d = new Date(Date.now() + skew()); return d.toISOString().replace('Z', '000+00:00'); }
  async handle(op, page) {
    this.reqs++;
    if (this.lat) await new Promise((r) => setTimeout(r, this.lat));
    if ((this.fail && this.fail(op)) || this.offline.has(page.context())) return { data: null, error: { message: 'network error (test)' } };
    if (this.missing.has(op.t)) return { data: null, error: { message: `relation "public.${op.t}" does not exist` } };
    if (op.k === 'signal') { (this.signals = this.signals || []).push(op); this.broadcast(op.t, [op.m], page, true); return { error: null }; }
    const T = op.k === 'rpc' ? null : this.tbl(op.t);
    if (op.k === 'select') {
      let rows = [...T.values()];
      if (op.since) rows = rows.filter((r) => r.updated_at > op.since);
      if (op.eq) rows = rows.filter((r) => String(r[op.eq[0]]) === String(op.eq[1]));
      if (op.like) { const [c, v] = op.like, f = c.split('->>')[1], re = new RegExp('^' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[^]*').replace(/_/g, '[^]') + '$', 'i'); rows = rows.filter((r) => { const x = r.data && r.data[f]; return x != null && re.test(typeof x === 'string' ? x : JSON.stringify(x)); }); }
      if (op.idl) { const re = new RegExp('^' + op.idl.v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[^]*') + '$'); rows = rows.filter((r) => re.test(r.id) !== !!op.idl.no); }   // номер строки по шаблону
      if (op.lt) rows = rows.filter((r) => r[op.lt[0]] < op.lt[1]);
      (op.rng || []).forEach(([c, o, v]) => { rows = rows.filter((r) => (o === '>=' ? r[c] >= v : r[c] <= v)); });
      if (op.ord) { const [c, asc] = op.ord; rows.sort((a, b) => (a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : (a.id < b.id ? -1 : 1)) * (asc ? 1 : -1)); }
      else rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      rows = rows.slice(op.from || 0, (op.to ?? 1e9) + 1).map((r) => { const o = {}; op.cols.split(',').forEach((c) => (o[c] = r[c])); return o; });
      const out = { data: JSON.parse(JSON.stringify(rows)), error: null };
      this.bytes += JSON.stringify(out.data).length;
      if (op.single) out.data = out.data[0] || null;
      return out;
    }
    if (op.k === 'upsert') {
      const ev = [];
      for (const r of op.rows) {
        const old = T.get(String(r.id));
        if (old && op.opt && op.opt.ignoreDuplicates) continue;
        const data = this.stamp && op.t.endsWith('hist') && r.data && r.data.u ? { ...r.data, u: this.stamp(page) } : r.data;
        const row = { ...r, id: String(r.id), data, updated_at: this.now() };
        T.set(row.id, row);
        ev.push({ eventType: old ? 'UPDATE' : 'INSERT', new: row, old: old ? { id: old.id } : {} });
      }
      this.bytes += JSON.stringify(op.rows).length;
      this.broadcast(op.t, ev, page);
      return { error: null };
    }
    if (op.k === 'delete') {
      const ev = [];
      for (const id of op.ids) if (T.delete(String(id))) ev.push({ eventType: 'DELETE', old: { id: String(id) }, new: {} });
      this.broadcast(op.t, ev, page);
      return { error: null };
    }
    if (op.k === 'rpc') {
      const f = this.rpcs && this.rpcs[op.fn];
      if (!f) return { data: null, error: { message: `Could not find the function public.${op.fn}` } };
      return { data: f(page, op.args || {}), error: null };
    }
    return { error: { message: 'unknown op' } };
  }
  broadcast(t, ev, from, others) {
    if (!ev.length) return;
    for (const s of this.subs) {                 // realtime получают все подписанные, включая отправителя (как в Supabase)
      if (s.page.isClosed() || s.off || (others && s.page === from) || this.offline.has(s.page.context())) continue;
      s.page.evaluate(([t, ev]) => window.__rtFire && window.__rtFire(t, ev), [t, ev]).catch(() => {});
    }
  }
  dump(t) { return [...this.tbl(t).values()].map((r) => r.data); }
}

// клиент Supabase внутри страницы: вызовы уходят на сервер через binding
const CLIENT = () => {
  window.__SB_NO_START = true;
  window.__rt = [];
  window.__rtFire = (t, ev) => { window.__rt.filter((x) => x.t === t).forEach((x) => ev.forEach((e) => x.cb(e))); };
  const q = (t) => {
    const op = { t, k: 'select', cols: 'id,data' };
    const api = {
      select(c) { op.cols = c; return api; }, gt(c, v) { op.since = v; return api; }, eq(c, v) { op.eq = [c, v]; return api; }, ilike(c, v) { op.like = [c, v]; return api; },
      like(c, v) { op.idl = { v }; return api; }, not(c, o, v) { op.idl = { v, no: 1 }; return api; },
      order(c, o) { if (c !== 'id') op.ord = [c, !(o && o.ascending === false)]; return api; }, lt(c, v) { op.lt = [c, v]; return api; }, gte(c, v) { (op.rng ||= []).push([c, '>=', v]); return api; }, lte(c, v) { (op.rng ||= []).push([c, '<=', v]); return api; }, range(a, b) { op.from = a; op.to = b; return api; }, maybeSingle() { op.single = true; return api; }, single() { op.single = true; return api; },
      then(res, rej) { return window.srv(op).then(res, rej); },
      upsert(rows, opt) { return window.srv({ t, k: 'upsert', rows: JSON.parse(JSON.stringify(rows)), opt: opt || null }); },
      insert(rows) { return window.srv({ t, k: 'upsert', rows: JSON.parse(JSON.stringify(rows)).map((r) => ({ id: r.id || String(Date.now()) + Math.random().toString(36).slice(2, 7), at: new Date().toISOString(), n: 1, ...r })) }); },
      delete() { return { in: (k, ids) => window.srv({ t, k: 'delete', ids }), eq: (k, v) => window.srv({ t, k: 'delete', ids: [v] }) }; },
    };
    return api;
  };
  window.mockSb = { from: q, rpc: (fn, args) => window.srv({ k: 'rpc', fn, args: args || {} }), removeChannel: () => {}, auth: { signOut: async () => {} }, channel: (topic) => { let pg = false; const ch = {
      on(ev, f, cb) { if (ev === 'broadcast') window.__rt.push({ t: '~' + topic + '/' + f.event, cb }); else { pg = true; window.__rt.push({ t: f.table, cb }); } return ch; },
      send(m) { return window.srv({ k: 'signal', t: '~' + topic + '/' + m.event, m: JSON.parse(JSON.stringify(m)) }).then((r) => (r.error ? 'error' : 'ok')); },      // сигнал другим страницам, без записи в базу
      subscribe(cb) { if (pg) window.srvSub(); cb && cb('SUBSCRIBED'); return ch; } }; return ch; } };
};

async function launch() { return chromium.launch(); }
// «компьютер»: отдельный контекст (своя память браузера)
async function computer(browser, srv, name, vp = { width: 1366, height: 860 }) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true });
  ctx.errors = []; ctx.name = name;
  await ctx.route(/cdnjs|jsdelivr|fonts\.g/, (r) => {
    const u = r.request().url();
    if (u.includes('xlsx.full')) return r.fulfill({ body: XLSX_JS, contentType: 'text/javascript' });
    if (u.includes('exceljs') && EXCELJS) return r.fulfill({ body: EXCELJS, contentType: 'text/javascript' });
    r.fulfill({ body: '', contentType: 'text/javascript' });
  });
  // запуски ночной копии на GitHub (кабинет разработчика): srv.ghRuns — список, иначе «ещё не запускалась»
  await ctx.route(/api\.github\.com/, (r) => r.fulfill({ status: srv.ghRuns === 404 ? 404 : 200, contentType: 'application/json', body: JSON.stringify({ workflow_runs: Array.isArray(srv.ghRuns) ? srv.ghRuns : [] }) }));
  await ctx.exposeBinding('srv', ({ page }, op) => srv.handle(op, page));
  await ctx.exposeBinding('srvSub', ({ page }) => { srv.subs.add({ page }); });
  await ctx.addInitScript(CLIENT);
  if (skew()) await ctx.addInitScript((ms) => { const R = Date; window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + ms); } static now() { return R.now() + ms; } }; }, skew());
  // окно «Переселение из другого городка» (uiXMove) в старых наборах не нужно: оно закрывало бы кнопки.
  // Проверяет его t_xcamp (H.XMV = true до H.computer).
  if (!module.exports.XMV) await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { window.uiXMove = async () => {}; }));
  return ctx;
}
// открыть страницу городка и войти (как после логина)
async function open(ctx, camp, kind = 'index', hash = '', email = 'admin@test.kz') {
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); { const ev = p.evaluate.bind(p); p.evaluate = (f, a) => { let tm; return Promise.race([ev(f, a).finally(() => clearTimeout(tm)), new Promise((_, r) => tm = setTimeout(async () => { try { const c = await p.context().newCDPSession(p); await c.send("Debugger.enable"); const pr = new Promise((ok) => c.once("Debugger.paused", ok)); await c.send("Debugger.pause"); const ev2 = await pr; console.log("STACK:\n" + ev2.callFrames.map((x) => "  " + x.functionName + " " + x.url.split("/").pop() + ":" + (x.location.lineNumber + 1)).join("\n")); } catch (e) { console.log("cdp fail", e.message); } r(new Error("EVAL TIMEOUT: " + String(f).slice(0, 120))); }, 30000))]); }; }
  p.on('pageerror', (e) => ctx.errors.push(`[${ctx.name} ${camp}/${kind}] ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') ctx.errors.push(`[${ctx.name} ${camp}/${kind} console] ${m.text()}`); });
  p.on('dialog', (d) => d.accept());
  // обычное выселение: окно «Выселить?» и сразу «Выселить» (ключ сдан)
  await p.addInitScript(() => { window.outNow = (id) => { const r = checkout(id); document.querySelector('#uidlg button[data-v="1"]').click(); return r; }; });
  await p.goto(`${BASE}/_t/${camp}_${kind}.html${kind === 'inventory' ? '?camp=' + camp : ''}${hash ? '#' + hash : ''}`);
  await p.waitForFunction(() => window.__sbTest);
  await p.evaluate(() => CAMP_STORE.ready);          // база прочитана с диска (IndexedDB)
  await p.evaluate(async (email) => { __sbTest.setClient(mockSb); if (email) __sbTest.setEmail(email); await __sbTest.boot(true); if (email) __sbTest.setEmail(email); }, email);
  return p;
}
// дождаться, пока страница всё отправит
async function settle(p, ms = 200) { for (let i = 0; i < 100; i++) { await p.waitForTimeout(ms); if (!(await p.evaluate(() => __sbTest.busy()))) return; } }
// импорт файла через функцию сайта
async function importFile(p, fn, file, args = '') {
  return p.evaluate(async ([fn, file, args]) => { const buf = await (await fetch(file)).arrayBuffer(); const f = new File([buf], file.split('/').pop()); eval(fn + '(f' + args + ')'); }, [fn, file, args]);
}
// нажать кнопку в окне uiDialog
async function dlg(p, ok = true) { await p.waitForSelector('#uidlg button[data-v]', { state: 'visible', timeout: 20000 }); const t = (await p.textContent('#uidlg')).replace(/\s+/g, ' ').trim(); await p.click(`#uidlg button[data-v="${ok ? 1 : 0}"]`); return t; }

// Туран: файла ADR нет — строим базу как в реальном шаблоне (блоки A1–C1, 3 этажа × 12 комнат, по 1–2 жильца)
async function seedTuran(p, blocks = ['A1', 'A2', 'A3', 'B1', 'C1']) {
  await p.evaluate((blocks) => {
    const N = ['Aidar', 'Nurlan', 'Yerlan', 'Daniyar', 'Askar', 'Bauyrzhan', 'Marat', 'Ruslan', 'Timur', 'Arman', 'Dmitriy', 'Sergey', 'Alexey', 'Ivan', 'Olga', 'Aigerim', 'Dana', 'Madina', 'Saule', 'Gulnara', 'Yuliya', 'Andrey', 'Kairat', 'Serik', 'Erbol', 'Zhanna', 'Asel', 'Bekzat', 'Almas', 'Nursultan'];
    const F = ['Abenov', 'Bekov', 'Seitkali', 'Zhaksylykov', 'Ivanov', 'Petrov', 'Smirnov', 'Kim', 'Tsoy', 'Akhmetov', 'Nurlanov', 'Omarov', 'Sadykov', 'Tulegenov', 'Utemisov', 'Kassymov', 'Baimukhanov', 'Yesenov', 'Mukhamedzhanov', 'Ospanov', 'Kuznetsov', 'Popov', 'Sokolov', 'Lebedev', 'Ismailov', 'Karimov', 'Rakhimov', 'Dzhaksybekov', 'Shaikenov', 'Temirbekov'];
    DB.rooms = {}; DB.people = []; DB.assign = []; let i = 0;
    for (const b of blocks) for (let f = 1; f <= 3; f++) for (let n = 1; n <= 12; n++) {
      const key = b + '|' + (f * 100 + n); DB.rooms[key] = { key, b, n: f * 100 + n, f, dept: n % 3 ? 'ОФ' : 'Геология' };
      for (let s = 0; s < (n % 4 ? 2 : n % 8 ? 1 : 0); s++) { i++; DB.people.push({ id: newId(), key, name: N[i % 30], sur: F[(i * 7) % 30], emp: String(10000 + i), comp: i % 5 ? 'KAL' : 'TOO Asia', dept: 'ОФ', shift: i % 2 ? 'A' : 'B', in: '2026-12-01', out: '2026-12-' + String(10 + (i % 18)).padStart(2, '0'), wk: i % 3 ? 'day' : 'night' }); }
      if (n % 2) DB.assign.push({ id: newId(), key, shift: 'A', name: N[(n + f) % 30], sur: F[(n * f) % 30] });
    }
    save(); if (window.go) go(S.page || 'dashboard');
  }, blocks);
}

// отчёт
const R = { ok: 0, fail: 0, lines: [] };
// запись результатов в JSON (для отчёта Excel): ../results/<набор>.json
const RES_DIR = path.join(__dirname, 'results');
const REC = { suite: process.env.SUITE || path.basename(process.argv[1] || 'x', '.js'), sec: '', camp: '', items: [], metrics: [], t0: Date.now(), last: Date.now(), crash: '' };
function flush() {
  try { fs.mkdirSync(RES_DIR, { recursive: true });
    fs.writeFileSync(path.join(RES_DIR, REC.suite + '.json'), JSON.stringify({ suite: REC.suite, started: REC.t0, ms: Date.now() - REC.t0, items: REC.items, metrics: REC.metrics, crash: REC.crash }, null, 1)); } catch (e) {}
}
const infoS = (info) => (info === undefined ? '' : typeof info === 'string' ? info : JSON.stringify(info));
// meta: { exp: 'ожидаемое', camp: 'permanent|kerege|turan|all', warn: true (не ошибка, а замечание), sev }
function check(name, cond, info, meta = {}) {
  const st = cond ? 'PASS' : meta.warn ? 'WARN' : 'FAIL';
  const s = (cond ? '✅ ' : meta.warn ? '⚠️ ' : '❌ ') + name + (info !== undefined ? ' — ' + infoS(info) : '');
  R[cond ? 'ok' : 'fail']++; R.lines.push(s); console.log(s);
  const now = Date.now();
  REC.items.push({ sec: REC.sec, camp: meta.camp || REC.camp, name, st, info: infoS(info).slice(0, 1500), exp: meta.exp || '', ms: now - REC.last, sev: meta.sev || '' });
  REC.last = now; flush();
  return !!cond;
}
// показатель скорости: value (мс и т.п.) против порога lim
function metric(name, value, unit = 'мс', lim = null, meta = {}) {
  const ok = lim == null || value <= lim;
  REC.metrics.push({ sec: REC.sec, camp: meta.camp || REC.camp, name, value, unit, lim, ok, note: meta.note || '' });
  console.log(`   ⏱ ${name}: ${value} ${unit}${lim != null ? ' (порог ' + lim + ')' : ''}${ok ? '' : ' — МЕДЛЕННО'}`);
  flush();
  return ok;
}
const section = (t, camp) => { R.lines.push('\n## ' + t); console.log('\n## ' + t); REC.sec = t; if (camp !== undefined) REC.camp = camp; REC.last = Date.now(); };
process.on('exit', flush);
process.on('uncaughtException', (e) => { REC.crash = String(e && e.stack || e).slice(0, 2000); flush(); console.error('СБОЙ:', e); process.exit(1); });
process.on('unhandledRejection', (e) => { REC.crash = String(e && e.stack || e).slice(0, 2000); flush(); console.error('СБОЙ:', e); process.exit(1); });
const crash = (e) => { REC.crash = String(e && e.stack || e).slice(0, 2000); flush(); };
module.exports = { REPO, DATA, seedTuran, launch, computer, open, settle, importFile, dlg, check, metric, section, crash, R, REC, Server, makePages, cleanPages, FILES };
