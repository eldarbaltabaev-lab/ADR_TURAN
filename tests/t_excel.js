// Библиотеки Excel. Permanent и Kerege берут их со стороннего сайта cdnjs.cloudflare.com. Он отказал — страница берёт свои, с сайта Турана (lib/),
// импорт и выгрузка работают. Не загрузилось ничего — об этом написано, импорт отвечает понятной фразой, страница пробует снова сама. Вымышленные данные.
const H = require('./harness'), fs = require('fs');
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/', X = 'lib/xlsx-0.20.3.full.min.js', J = 'lib/exceljs-4.4.0.min.js', XL = require(H.REPO + '/' + X);
(async () => { H.makePages(); const b = await H.launch(), errs = [];
  // файл «Импорт файла» для Enclosement: одно прибытие
  const wb = XL.utils.book_new(), rw = [['Прибытия'], [], [], [], [], [1, '12:00', '', 'Test', 'Pribyl', '', 'KAL', 'A1', '101']];
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet(rw), 'Прибытия и Отправления'); const FILE = [...XL.write(wb, { type: 'buffer', bookType: 'xlsx' })];
  // страница в том виде, как она лежит в репозитории городка; cdn — что отвечает сторонний сайт; own — что со своей копией
  const open = async (camp, kind, cdn, own = {}) => {
    const srv = new H.Server(), C = await H.computer(b, srv, camp + kind + Math.random()), n = { x: 0, j: 0, cdn: 0 };
    await C.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 15000 ? 700 : ms, ...a); });   // повтор через 15 с — в тесте через 0,7 с
    await C.route(CDN + '**', (r) => { n.cdn++; return cdn(r); });
    await C.route('**/' + X, (r) => { n.x++; return own.off ? r.abort() : r.continue(); });
    await C.route('**/' + J, (r) => { n.j++; return own.off ? r.abort() : r.continue(); });
    const name = `${camp}_${kind}.html`, html = fs.readFileSync(`${H.REPO}/_t/${name}`, 'utf8');
    const page = camp === 'turan' ? html : html.replace(`src="../${X}"`, `src="${CDN}xlsx/0.18.5/xlsx.full.min.js"`).replace(`src="../${J}"`, `src="${CDN}exceljs/4.4.0/exceljs.min.js"`);
    await C.route('**/_t/' + name + '*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: page }));
    const p = await H.open(C, camp, kind, kind === 'index' ? 'dashboard' : '', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    return { p, n, C, own, srv };
  };
  const ver = (p) => p.evaluate(() => (window.XLSX && XLSX.version) || (window.XLSX && XLSX.none ? 'заглушка' : 'нет'));
  const libs = (p) => p.evaluate(() => uiErrs().filter((e) => e.k === 'lib').map((e) => e.m));
  const imp = (p) => p.evaluate(async (a) => { window.__a = ''; window.alert = (t) => { window.__a = t; }; DB.enc = []; importXlsx(new File([new Uint8Array(a)], 'p.xlsx')); await new Promise((r) => setTimeout(r, 900)); return { n: DB.enc.length, s: (DB.enc[0] || {}).sur, a: window.__a, t: document.getElementById('toast').textContent }; }, FILE);
  const refuse = (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<!DOCTYPE html><title>Just a moment...</title>' }), drop = (r) => r.abort();
  let t;

  H.section('Сторонний сайт отказал', 'permanent');
  await Promise.all([['permanent', 'enclosement', refuse, 'отказ 403'], ['kerege', 'enclosement', drop, 'адрес закрыт']].map(async ([camp, kind, cdn, how]) => {
    const { p, n, C } = await open(camp, kind, cdn), v = await ver(p);
    H.check(`${camp}/${kind}: ${how} — взята своя библиотека`, v === '0.20.3' && n.cdn > 0 && n.x === 1, v + ' ' + JSON.stringify(n));
    const r = await imp(p); H.check(`${camp}/${kind}: импорт файла работает`, r.n === 1 && r.s === 'Pribyl', JSON.stringify(r));
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), p.evaluate(() => reportPlain())]); H.check(`${camp}/${kind}: простая выгрузка работает`, !!d && /^enclosement_/.test(d.suggestedFilename()));
    let l = await libs(p); H.check(`${camp}/${kind}: разработчик увидит это в журнале ошибок`, l.length === 1 && /запасная/.test(l[0]), l.join());
    H.check(`${camp}/${kind}: работающего не отвлекаем — всё работает`, !(await p.$('#st-note.st-warn')));
    await p.reload(); await p.waitForFunction(() => typeof uiErrs === 'function' && window.XLSX); l = await libs(p); H.check(`${camp}/${kind}: открыли ещё раз — второй записи в журнале нет`, l.length === 1, l.length);
    await C.close(); }));
  await Promise.all([['permanent', refuse], ['kerege', drop]].map(async ([camp, cdn]) => {
    const { p, n, C } = await open(camp, 'index', cdn); await H.seedTuran(p); await H.settle(p, 300);
    H.check(`${camp}/index: своя библиотека импорта; библиотеки отчётов ещё нет`, (await ver(p)) === '0.20.3' && !(await p.evaluate(() => !!window.ExcelJS)));
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }).catch(() => null), p.evaluate(() => exportDashboard())]);
    H.check(`${camp}/index: «Экспорт в Excel (ADR)» сам берёт свою и отдаёт файл`, !!d && /\.xlsx$/.test(d.suggestedFilename()) && n.j === 1, (d ? d.suggestedFilename() : 'нет файла') + ' ' + JSON.stringify(n));
    await C.close(); }));

  H.section('Сторонний сайт отвечает', 'kerege');
  { const old = `var XLSX={version:"0.18.5",read:function(){throw new Error("старая")},utils:{}};`, { p, n, C } = await open('kerege', 'index', (r) => r.fulfill({ contentType: 'text/javascript', body: /exceljs/.test(r.request().url()) ? 'window.ExcelJS={old:1}' : old }));
    H.check('старую 0.18.5, как и раньше, заменяет новая; в журнале ничего', (await ver(p)) === '0.20.3' && n.x === 1 && n.j === 0 && (await libs(p)).length === 0, await ver(p)); await C.close(); }

  H.section('Не загрузилось ничего', 'permanent');
  { const { p, own, C } = await open('permanent', 'enclosement', drop, { off: true });
    t = await p.waitForSelector('#st-note.st-warn', { timeout: 5000 }).then((x) => x.textContent(), () => ''); H.check('внизу страницы написано, что не работает и что остальное — как обычно', /импорт и выгрузка файлов пока не работают/.test(t) && /остальное/.test(t), t);
    let r = await imp(p); H.check('импорт отвечает понятной фразой, база не меняется', r.n === 0 && /ещё не загрузилась/.test(r.a + r.t) && !/not defined|undefined/.test(r.a + r.t), JSON.stringify(r));
    r = await p.evaluate(async () => { window.__a = ''; await reportPlain(); return window.__a; }); H.check('выгрузка — тоже', /проверьте интернет/.test(r), r);
    H.check('страница при этом работает', await p.evaluate(() => { DB.enc.push({ id: newId(), n: 1, type: 'in', date: S.date, time: '', name: 'A', sur: 'Vruchnuyu', emp: '', comp: '', block: '', room: '', done: false }); render(); return /Vruchnuyu/.test(document.getElementById('main').innerText); }));
    own.off = false; t = await p.waitForSelector('#st-note.st-info', { timeout: 8000 }).then((x) => x.textContent(), () => ''); H.check('связь вернулась — загрузилась сама, об этом сказано', /загрузилась/.test(t) && (await ver(p)) === '0.20.3', t);
    r = await imp(p); H.check('и импорт работает без обновления страницы', r.n === 1 && r.s === 'Pribyl', JSON.stringify(r)); await C.close(); }
  { const { p, own, C } = await open('kerege', 'index', drop, { off: true }); await H.seedTuran(p); await p.evaluate(() => { window.alert = (t) => { window.__a = t; }; });
    await p.evaluate(() => exportDashboard()); t = await p.evaluate(() => window.__a || ''); H.check('отчёт без библиотеки: «проверьте интернет», страница не падает', /ExcelJS не загрузилась — проверьте интернет/.test(t), t);
    own.off = false; const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }).catch(() => null), p.evaluate(() => exportDashboard())]); H.check('нажали ещё раз, когда связь есть, — файл скачан', !!d); await C.close(); }

  H.section('Туран и инвентаризация', 'turan');
  { const { p, n, C } = await open('turan', 'index', drop); H.check('Туран: сторонний сайт не нужен, библиотека одна', (await ver(p)) === '0.20.3' && n.cdn === 0 && n.x === 1, JSON.stringify(n)); await C.close(); }
  { const { p, n, C } = await open('turan', 'inventory', drop); H.check('инвентаризация Excel не использует — не загружает и не жалуется', n.x === 0 && !(await p.$('#st-note.st-warn')) && (await libs(p)).length === 0, JSON.stringify(n)); await C.close(); }
  H.check('ошибок JS нет', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
