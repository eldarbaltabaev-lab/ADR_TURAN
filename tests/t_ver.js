// «Вышла новая версия сайта» и кнопка «Обновить» (ui.js → verCheck, verDraw, verGo). Вымышленные данные.
const H = require('./harness'), fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
(async () => { H.makePages(); const b = await H.launch(), srv = new H.Server(), errs = [];
  const src = fs.readFileSync(H.REPO + '/ui.js', 'utf8'), V = +(/^const UI_VER = (\d+);/m.exec(src) || [])[1];
  H.section('Номер версии', 'turan');
  { const bad = []; let n = 0; fs.readdirSync(H.REPO).filter((f) => f.endsWith('.html')).forEach((f) => [...fs.readFileSync(H.REPO + '/' + f, 'utf8').matchAll(/([\w.-]+)\?v=(\d+)/g)].forEach((m) => { n++; if (+m[2] !== V) bad.push(`${f}: ${m[0]}`); }));
    H.check(`UI_VER в ui.js (${V}) совпадает со всеми ?v=N на страницах`, V > 0 && n >= 20 && !bad.length, n + ' | ' + bad.join(', ')); }

  // latest — что сейчас «лежит на сайте»: номер, 0 — нет связи
  let latest = V, slow = 0; const IDX = 'http://localhost:8765/index.html', page = (n) => fs.readFileSync(H.REPO + '/index.html', 'utf8').replace(/\?v=\d+/g, '?v=' + n);
  const comp = async (name, vp) => { const c = await H.computer(b, srv, name, vp); await c.route(IDX, async (r) => { if (slow) await new Promise((x) => setTimeout(x, slow)); return latest ? r.fulfill({ contentType: 'text/html', body: page(latest) }) : r.abort('failed'); }); return c; };
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.nav = 0; p.dl = 0; p.on('load', () => p.nav++); p.on('dialog', () => p.dl++); return p; };
  const ask = (p) => p.evaluate(async () => { VER.at = 0; await verCheck(); return (document.querySelector('#ver-note') || {}).innerText || ''; });

  H.section('Плашка', 'turan');
  const A = await comp('A'), p = watch(await H.open(A, 'turan', 'index', 'board')); await H.settle(p, 200);
  H.check('версия последняя — ничего не показано', (await ask(p)) === '');
  latest = V + 1; let t = await ask(p);
  H.check('вышла новая — плашка с кнопками', /Вышла новая версия сайта/.test(t) && /Обновить/.test(t) && /Позже/.test(t), t); await p.screenshot({ path: __dirname + '/out/Новая_версия.png' });
  await p.waitForTimeout(300); H.check('сама страница не обновляется', p.nav === 0);
  await p.click('#ver-note button:has-text("Позже")'); H.check('«Позже» — плашка убрана и по таймеру не возвращается', (await ask(p)) === '');
  H.check('через час показана снова', (await p.evaluate(() => { VER.hide = Date.now() - 1; verDraw(); return !!document.querySelector('#ver-note'); })));
  await p.click('#ver-note button:has-text("Позже")'); latest = V + 2; H.check('вышла ещё одна — показана сразу', /новая версия/.test(await ask(p)));
  H.check('окно сайта плашку закрывает: случайно не нажать', await p.evaluate(async () => { uiDialog({ title: 'т', body: '' }); const r = document.querySelector('#ver-note button').getBoundingClientRect(), e = document.elementFromPoint(r.x + 5, r.y + 5), ok = !e.closest('#ver-note'); document.querySelector('#uidlg [data-v="0"]').click(); return ok; }));

  H.section('Кнопка «Обновить»', 'turan');
  await p.evaluate(() => { const x = document.createElement('textarea'); x.id = 'tst'; document.querySelector('#main').append(x); x.value = 'недописанный комментарий'; });
  await p.click('#ver-note button:has-text("Обновить")'); t = await H.dlg(p, false); H.check('есть несохранённый текст — сначала спрашивает, «Отмена» оставляет всё как было', /не сохранили/.test(t) && p.nav === 0 && await p.isEnabled('#ver-note button') && await p.inputValue('#tst') !== '', t);
  await p.evaluate(() => document.querySelector('#tst').remove());
  latest = 0; await p.click('#ver-note button:has-text("Обновить")'); await p.waitForFunction(() => /Нет связи/.test((document.querySelector('#ver-note') || {}).innerText || ''));
  H.check('нет связи — страница остаётся на месте и говорит об этом', p.nav === 0 && await p.isEnabled('#ver-note button')); await p.screenshot({ path: __dirname + '/out/Новая_версия_нет_связи.png' });
  latest = V + 2; srv.lat = 700;
  // нажатие сразу за сохранением: первые 25 мс изменение ещё не в очереди на отправку (sync.js → sbPush), кнопка должна его дождаться
  const got = p.waitForEvent('load').then(() => !!srv.tbl('people').get('77'));
  await p.evaluate(() => { DB.people.push({ id: 77, name: 'Ivan', sur: 'Testov', key: 'A1|101', in: today(), comp: 'Тест' }); save(); [...document.querySelectorAll('#ver-note button')].find((x) => x.textContent === 'Обновить').click(); });
  H.check('изменение, сделанное перед нажатием, сначала ушло в базу; браузер ничего не переспросил', (await got) && p.dl === 0, `окон браузера: ${p.dl}`); srv.lat = 0;
  await p.waitForFunction(() => typeof S !== 'undefined' && S.page === 'board'); H.check('открылась та же страница', /#board$/.test(p.url()));
  H.check('код на сайте ещё прежний — плашка не мельтешит, вернётся через 10 минут', (await ask(p)) === '' && await p.evaluate(() => { VER.hide = 0; verDraw(); return !!document.querySelector('#ver-note'); }));
  await p.evaluate(() => { VER.at = 0; }); await p.close();
  { // сохранили, пока кнопка скачивала новые файлы (index.html отвечает 0,9 с)
    const s2 = new H.Server(), C = await H.computer(b, s2, 'D'); await C.route(IDX, async (r) => { if (slow) await new Promise((x) => setTimeout(x, slow)); return r.fulfill({ contentType: 'text/html', body: page(latest) }); });
    const q = watch(await H.open(C, 'turan', 'index', 'board')), add = (id) => q.evaluate((id) => { DB.people.push({ id, name: 'Ivan', sur: 'Testov' + id, key: 'A1|101', in: today(), comp: 'Тест' }); save(); }, id); await H.settle(q, 200); await ask(q);
    slow = 900; s2.lat = 300; const g = q.waitForEvent('load').then(() => !!s2.tbl('people').get('78')); await q.click('#ver-note button:has-text("Обновить")'); await q.waitForTimeout(400); await add(78);
    H.check('сохранили, пока скачивались файлы, — тоже сначала ушло в базу', (await g) && q.dl === 0); slow = s2.lat = 0;
    // обычное обновление (F5) сразу после сохранения: изменение остаётся на этом компьютере и уходит, как только страница снова вошла в облако
    const login = () => q.evaluate(async () => { await CAMP_STORE.ready; __sbTest.setClient(mockSb); __sbTest.setEmail('admin@test.kz'); await __sbTest.boot(true); }); await q.waitForFunction(() => window.__sbTest); await login(); await H.settle(q, 200);
    const ld = q.waitForEvent('load'); await q.evaluate(() => { DB.people.push({ id: 79, name: 'Ivan', sur: 'Testov79', key: 'A1|102', in: today(), comp: 'Тест' }); save(); location.reload(); }).catch(() => {}); await ld; const no = !s2.tbl('people').get('79');
    await q.waitForFunction(() => window.__sbTest); await login(); await H.settle(q, 700); H.check('F5 сразу после сохранения — изменение не пропало: ушло в базу после открытия страницы', no && !!s2.tbl('people').get('79') && !!s2.tbl('people').get('78'), 'до открытия в базе: ' + !no); await C.close(); }

  H.section('Другие страницы и телефон', 'kerege');
  for (const [c, kind] of [['kerege', 'enclosement'], ['permanent', 'inventory']]) { const q = watch(await H.open(A, c, kind).catch((e) => { throw new Error(c + '/' + kind + ': ' + e.message); })); H.check(`${c}/${kind}: плашка появилась сама, без нажатий`, await q.waitForSelector('#ver-note', { timeout: 9000 }).then(() => true, () => false)); await q.close(); }
  { const M = await comp('M', { width: 390, height: 780 }), q = watch(await H.open(M, 'turan', 'index', 'board')); await ask(q); H.check('на узком экране помещается целиком', await q.evaluate(() => { const r = document.querySelector('#ver-note').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...document.querySelectorAll('#ver-note button')].every((x) => x.scrollWidth <= x.clientWidth + 1); })); await q.screenshot({ path: __dirname + '/out/Новая_версия_узкий.png' }); await M.close(); }

  // Permanent и Kerege: адреса файлов не меняются (?v=8), браузер держит их 10 минут. Настоящий сервер и настоящая память браузера, без подмены запросов
  H.section('Permanent: память браузера', 'permanent');
  let onSite = V; const srv2 = http.createServer((q, r) => { const f = decodeURIComponent(q.url.split('?')[0]); let d; try { d = fs.readFileSync(path.join(H.REPO, path.normalize(f))); } catch (e) { r.writeHead(404); return r.end(); }
    if (f === '/ui.js') d = src.replace(/^const UI_VER = \d+;/m, `const UI_VER = ${onSite};`); if (f === '/index.html') d = page(onSite); if (f.startsWith('/_t/')) d = String(d).replace(/\?v=\d+/g, '?v=8');
    r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' }); r.end(d); });
  await new Promise((r) => srv2.listen(0, '127.0.0.1', r));
  { const nb = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] }), q = watch(await nb.newPage()), ver = () => q.evaluate(() => UI_VER);
    await q.goto(`http://localhost:${srv2.address().port}/_t/permanent_index.html`); await q.evaluate(() => { const l = document.querySelector('#sb-login'); if (l) l.remove(); });
    const v0 = await ver(); onSite = V + 1; await q.reload(); const v1 = await ver(); await q.evaluate(() => { const l = document.querySelector('#sb-login'); if (l) l.remove(); });
    console.log(`   обычное обновление: было ${v0}, стало ${v1}`); H.check('обычное обновление оставляет старый код (поэтому кнопка скачивает файлы заново)', v0 === V && v1 === V, v0 + ' → ' + v1);
    H.check('страница узнала о новой версии, хотя её адреса всегда ?v=8', /новая версия/.test(await ask(q)));
    const L = q.waitForEvent('load'); await q.evaluate(() => { const l = document.querySelector('#sb-login'); if (l) l.remove(); document.querySelector('#ver-note button').click(); }); await L;
    H.check('после «Обновить» — новый код, плашки больше нет', (await ver()) === V + 1 && (await ask(q)) === '', String(await ver())); await nb.close(); }
  srv2.close();

  H.check('без ошибок на страницах', !errs.length, errs.join(' | '));
  await b.close(); console.log(`Итого: ${H.R.ok} ok / ${H.R.fail} fail`); process.exit(H.R.fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
