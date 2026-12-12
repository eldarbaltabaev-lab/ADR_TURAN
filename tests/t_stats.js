// Администратор: «Сводка» и «Койко-дни» по сводкам дней из резервных копий
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Главный' }, updated_at: now });
  const C1 = await H.computer(b, srv, 'A', { width: 1400, height: 900 });
  const p = await H.open(C1, 'turan', 'index', 'dashboard', 'boss@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  const dl = []; p.on('download', async (d) => { dl.push(d.suggestedFilename()); await d.saveAs(__dirname + '/out/' + d.suggestedFilename()); });
  await H.seedTuran(p); await H.settle(p, 300);
  const T = await p.evaluate(() => today());
  const day = (n) => { const d = new Date(T + 'T00:00:00'); d.setDate(d.getDate() - n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  // 5 дней Турана: 2 человека ТОО «Альфа» каждую ночь, ещё 1 — первые 3 ночи; Kerege — 4 дня по 1 человеку «Бета»; Перманент — день 2 без сводки (старая копия)
  const put = (camp, d, stat, data) => srv.tbl('backups').set(camp + '_' + d, { id: camp + '_' + d, camp, day: d, stat, data: data || { v: 1, db: {} }, size: 100, created_by: 'x@test.kz', updated_at: now });
  for (let i = 1; i <= 5; i++) put('turan', day(i), { v: 1, cap: 10, p: [['101', 'Арман', 'Тестов', 'ТОО «Альфа»', 'A1|101'], ['', 'Олжас', 'Пробный', 'ТОО «Альфа»', 'A1|101'], ...(i >= 3 ? [['303', 'Жанар', 'Вымышленная', 'ТОО «Гамма»', 'A1|102']] : [])], in: i === 5 ? 3 : 0, out: i === 1 ? 1 : 0 });
  for (let i = 1; i <= 4; i++) put('kerege', day(i), { v: 1, cap: 4, p: [['77', 'Pyotr', 'Vymyshlen', 'Beta LLP', 'A|1']], in: 0, out: 0 });
  put('permanent', day(2), null, { v: 1, db: { rooms: { 'B1|1': {}, 'B1|2': {} }, people: [{ name: 'Арман', sur: 'Тестов', emp: '101', comp: 'ТОО «Альфа»', key: 'B1|1' }], enc: [] } });

  H.section('Сводка по городкам', 'turan');
  await p.evaluate(() => { ADM.tab = 'sum'; go('admin'); });
  await p.waitForFunction(() => document.querySelector('#main .st-svg'), null, { timeout: 15000 }); await H.settle(p, 300);
  let t = await p.evaluate(() => ({ tabs: [...document.querySelectorAll('.adm-tabs .pill')].map((b) => b.textContent), kpi: [...document.querySelectorAll('.st-k')].map((k) => k.textContent.replace(/\s+/g, ' ')), lines: document.querySelectorAll('.st-ln').length, dots: document.querySelectorAll('.st-dot').length, lbl: [...document.querySelectorAll('.st-lb')].map((x) => x.textContent), rows: document.querySelectorAll('#main .tw tbody tr').length }));
  H.check('вкладки «Обзор / Сводка / Койко-дни»', t.tabs.join('|') === 'Обзор|Сводка|Койко-дни', t.tabs.join('|'));
  H.check('Туран: 20% на последний день (2 из 10), отчётов 5 из 30', /Turan Camp 20%занято 2 из 10/.test(t.kpi[0]) && /отчётов за период: 5 из 30/.test(t.kpi[0]), t.kpi[0]);
  H.check('Туран: заехало 3, выехало 1; средняя загрузка 26%', /средняя загрузка 26% · заехало 3 · выехало 1/.test(t.kpi[0]), t.kpi[0]);
  H.check('Перманент: старая копия без сводки посчитана по полной копии (1 из 4 = 25%)', /25%/.test(t.kpi[1]) && /занято 1 из 4/.test(t.kpi[1]), t.kpi[1]);
  H.check('график: линии Турана и Кереге, отдельная точка Перманента, подписи на концах', t.lines === 3 && t.dots >= 1 && t.lbl.length === 3 && t.lbl.some((x) => /Kerege 25%/.test(x)), JSON.stringify(t));
  H.check('таблица по дням за 30 дней', t.rows === 30, t.rows);
  const bx = await p.evaluate(() => { const r = document.querySelector('.st-wrap').getBoundingClientRect(); return { x: r.right - 120, y: r.top + 100 }; });
  await p.mouse.move(bx.x, bx.y); await H.settle(p, 200);
  t = await p.evaluate(() => $('#st-tip').style.display + ' ' + $('#st-tip').textContent);
  H.check('наведение: подсказка с датой и значениями трёх городков', /^block/.test(t) && /Turan Camp/.test(t) && /Kerege Camp/.test(t), t);
  await p.screenshot({ path: __dirname + '/out/Сводка.png' });
  await p.click('.bar .pill >> text=7 дней'); await H.settle(p, 600);
  t = await p.evaluate(() => document.querySelectorAll('#main .tw tbody tr').length);
  H.check('период 7 дней', t === 7, t);

  H.section('Койко-дни', 'turan');
  await p.click('.adm-tabs .pill >> text=Койко-дни');
  await p.evaluate((f) => { ADM.st.from = f; ADM.st.to = today(); pAdmin(); }, day(10));
  await p.waitForFunction(() => document.querySelector('#main .bd-co'), null, { timeout: 15000 }); await H.settle(p, 300);
  t = await p.evaluate(() => ({ k: [...document.querySelectorAll('#main .kpi .v')].map((x) => x.textContent), co: [...document.querySelectorAll('#main .bd-co')].map((r) => [...r.cells].map((c) => c.textContent.trim()).join('|')), miss: document.querySelector('#main .card').textContent }));
  // Альфа: Туран 2×5 + Перманент 1 = 11; Гамма 3; Beta 4; всего 18; людей: Арман (таб.101 в двух городках — один человек), Олжас, Жанар, Pyotr = 4
  H.check('всего 18 койко-дней, 4 человека, 3 компании', t.k.join('|') === '18|4|3', t.k.join('|'));
  H.check('по компаниям: Альфа 11 (Туран 10, Перманент 1), Beta 4, Гамма 3', t.co[0] === '▸ ТОО «Альфа»|2|11|10|1|—' && t.co[1] === '▸ Beta LLP|1|4|—|—|4' && t.co[2] === '▸ ТОО «Гамма»|1|3|3|—|—', JSON.stringify(t.co));
  H.check('полнота данных: отчётов по городкам и дни без данных', /Turan Camp: отчётов 5 из 11/.test(t.miss) && /нет данных/.test(t.miss), t.miss.slice(0, 200));
  await p.click('#main .bd-co >> nth=0'); await H.settle(p, 300);
  t = await p.evaluate(() => [...document.querySelectorAll('#main .bd-p')].map((r) => [...r.cells].map((c) => c.textContent.trim()).join('|')));
  H.check('раскрытие компании: люди и ночи (Арман 6 — Туран и Перманент, Олжас 5)', t.length === 2 && /Арман Тестов · таб. 101/.test(t[0]) && /\|6\|✓\|✓\|$/.test(t[0]) && /Олжас Пробный.*\|5\|✓\|\|$/.test(t[1]), JSON.stringify(t));
  await p.screenshot({ path: __dirname + '/out/Койко-дни.png' });
  await p.selectOption('#main select', 'kerege'); await H.settle(p, 400);
  t = await p.evaluate(() => [...document.querySelectorAll('#main .kpi .v')].map((x) => x.textContent).join('|'));
  H.check('фильтр «Kerege»: 4 койко-дня, 1 человек', t === '4|1|1', t);
  await p.selectOption('#main select', 'all'); await H.settle(p, 300);
  await p.fill('#bd-q', 'олжас'); await H.settle(p, 700);
  t = await p.evaluate(() => [...document.querySelectorAll('#main .bd-co')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  H.check('поиск по ФИО оставляет его компанию', t.length === 1 && /Альфа/.test(t[0]), JSON.stringify(t));
  await p.evaluate(() => bdExport()); await H.settle(p, 1500);
  const f = dl.find((n) => /^ADR_bed-days_/.test(n));
  H.check('Excel скачан', !!f, dl.join(','));
  if (f) {
    const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(__dirname + '/out/' + f);
    const s1 = wb.getWorksheet('По компаниям'), s2 = wb.getWorksheet('По людям'), s3 = wb.getWorksheet('По дням');
    H.check('Excel: листы «По компаниям» (Альфа 11), «По людям» (4), «По дням» (11)', s1 && s1.getRow(2).getCell(1).value === 'ТОО «Альфа»' && s1.getRow(2).getCell(3).value === 11 && s2.rowCount === 5 && s3.rowCount === 12, [s1 && s1.getRow(2).values, s2 && s2.rowCount, s3 && s3.rowCount].join(' / '));
  }

  await p.evaluate(() => bdBreakdown()); await H.settle(p, 1500);
  const fb = dl.find((n) => /^Breakdown_by_Company_/.test(n));
  H.check('Breakdown by Company скачан', !!fb, dl.join(','));
  if (fb) {
    const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(__dirname + '/out/' + fb);
    const ws = wb.getWorksheet('Breakdown by Company'), h = ws.getRow(10).values.slice(1), last = h.length;
    const rows = []; ws.eachRow((r, i) => { if (i > 10) rows.push(r.values.slice(1)); });
    const gt = rows.find((r) => r[0] === 'GRAND TOTAL'), tots = rows.filter((r) => r[1] === 'Total'), ppl = rows.filter((r) => r[1] && r[1] !== 'Total' && r[0] !== 'GRAND TOTAL');
    H.check('Breakdown: заголовок, шапка с днями и TOTAL', ws.getCell('A2').value === 'Breakdown by Company' && /^From \d\d\.\d\d\.\d{4} to /.test(ws.getCell('A7').value) && h[0] === 'Organization' && h[last - 1] === 'TOTAL' && last === 4 + 11 + 1, JSON.stringify(h));
    // Арман в день 2 числится и в Туране, и в Перманенте — в Breakdown одна ночь, поэтому 17, а не 18
    H.check('Breakdown: GRAND TOTAL 17 = сумме итогов организаций, люди 0/1 по дням', gt && gt[last - 1] === 17 && tots.reduce((s, r) => s + r[last - 1], 0) === 17 && ppl.every((r) => r.slice(4, last - 1).every((v) => v == null || v === 0 || v === 1) && r.slice(4, last - 1).reduce((s, v) => s + (v || 0), 0) === r[last - 1]), JSON.stringify(gt));
    H.check('Breakdown: организации заглавными, крупнейшая первой, имя «Имя, Фамилия»', tots[0][0] === 'ТОО «АЛЬФА»' && tots[0][last - 1] === 10 && ppl.some((r) => r[1] === 'Арман, Тестов'), JSON.stringify(tots.map((r) => [r[0], r[last - 1]])));
  }

  H.section('Закрытие отчёта сохраняет сводку дня', 'turan');
  await p.evaluate(() => go('dashboard')); await H.settle(p, 200);
  const D = await p.evaluate(() => today());
  await p.evaluate(() => { closeReport(); }); await H.dlg(p, true);
  await p.waitForFunction((D) => DB.repDay && DB.repDay.d !== D, D, { timeout: 20000 }); await H.settle(p, 800);
  const r = srv.tbl('backups').get('turan_' + D);
  const live = await p.evaluate(() => DB.people.length);
  H.check('в копии есть сводка: все жильцы, места, заезды и выезды', r && r.stat && r.stat.p.length === live && r.stat.cap === 360 && 'in' in r.stat && r.stat.p.every((x) => x.length === 6), r && r.stat ? `${r.stat.p.length}/${live} cap ${r.stat.cap}` : 'нет');
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
