// Места компаний в ADR («ТОО "…"» вместо имени) — брони на компанию, а не жильцы
const H = require('./harness'), fs = require('fs'); const U = H.DATA;
(async () => { H.NOW = '2026-12-11T10:00:00'; H.makePages(); fs.copyFileSync(H.DATA + 'ADR_KEREGE_10.12.xlsx', H.REPO + '/_t/kg2.xlsx'); fs.copyFileSync(H.DATA + 'ADR_PERMANENT_11.12.xlsx', H.REPO + '/_t/perm11.xlsx');
  const b = await H.launch(); const srv = new H.Server(); const C = await H.computer(b, srv, 'A'); const errs = [];
  const adr = async (p, f) => { await H.importFile(p, 'importXlsx', f); await H.dlg(p, true).catch(() => {}); await p.waitForFunction(() => DB.people.length > 50, null, { timeout: 60000 }); await p.waitForTimeout(800); await H.settle(p, 300); };
  H.section('Кереге: «ТОО "ВЕРФ-строй"» — бронь на компанию', 'kerege');
  const p = await H.open(C, 'kerege', 'index', 'board'); p.on('pageerror', (e) => errs.push(e.message));
  await adr(p, 'kg2.xlsx');
  const st = () => p.evaluate(() => ({ n: DB.people.length, slots: DB.people.filter(isCompanySlot).length, noComp: DB.people.filter((x) => !String(x.comp || '').trim()).length,
    co: DB.book.filter((x) => x.co).length, coRooms: new Set(DB.book.filter((x) => x.co).map((x) => x.key)).size, verf: DB.book.filter((x) => x.co && /ВЕРФ/i.test(x.comp)).length,
    ok: DB.book.filter((x) => x.co).every((x) => x.from === iso(new Date()) && x.to > x.from && x.src === 'adr'), ids: new Set(DB.book.map((x) => x.id)).size === DB.book.length }));
  let t = await st();
  H.check('места компании — не жильцы, а брони на компанию (ВЕРФ-строй: 60 мест в 33 комнатах)', t.slots === 0 && t.verf === 60 && t.coRooms >= 33 && t.ok && t.ids, JSON.stringify(t));
  H.check('на дашборде нет «Без компании» из-за мест компании', t.noComp < 5, JSON.stringify(t));
  const n0 = t.n, co0 = t.co;
  await adr(p, 'kg2.xlsx'); t = await st();
  H.check('повторный импорт ADR не дублирует брони компании', t.co === co0 && t.n === n0 && t.ids, JSON.stringify(t));
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => exportADR())]);
  await dl.saveAs(H.REPO + '/_t/kg_rt.xlsx'); await adr(p, 'kg_rt.xlsx'); t = await st();
  H.check('выгрузка ADR → импорт: брони компании вернулись', t.co === co0 && t.n === n0, JSON.stringify(t));
  const bid = await p.evaluate(() => { const b = DB.book.find((x) => x.co && DB.people.filter((y) => y.key === x.key).length < 2); openRoom(b.key); checkInBook(b.id); return b.id; });
  await p.waitForSelector('#bk-n'); await p.click('.mf .b.p'); await p.waitForTimeout(300);
  H.check('заселение по брони компании без ФИО — отказ', await p.evaluate((id) => DB.book.some((x) => x.id === id), bid), '');
  await p.fill('#bk-n', 'Ivan'); await p.fill('#bk-s', 'Testov'); await p.fill('#bk-e', '12345'); await p.click('.mf .b.p'); await p.waitForTimeout(500);
  t = await p.evaluate((id) => { const x = DB.people.find((y) => y.sur === 'Testov'); return { gone: !DB.book.some((b) => b.id === id), x: x && { comp: x.comp, emp: x.emp }, h: uiHistNow(DB)[0].d }; }, bid);
  H.check('заселение по брони компании: сотрудник с ФИО, таб. № и компанией', t.gone && t.x && /ВЕРФ/i.test(t.x.comp) && t.x.emp === '12345' && /Ivan Testov \(ТОО/.test(t.h), JSON.stringify(t));
  H.section('Перманент: «ТОО … 13/12» — бронь компании с даты', 'permanent');
  const q = await H.open(C, 'permanent', 'index', 'board'); q.on('pageerror', (e) => errs.push(e.message));
  await adr(q, 'perm11.xlsx');
  t = await q.evaluate(() => ({ n: DB.people.length, slots: DB.people.filter(isCompanySlot).map((x) => kd(x.key)), co: DB.book.filter((x) => x.co).map((x) => kd(x.key) + ' ' + x.from).slice(0, 5), nco: DB.book.filter((x) => x.co).length }));
  H.check('Перманент: места компаний — брони (с датой — с этой даты)', t.slots.length === 0 && t.nco >= 25 && t.co.some((x) => /2026-12-13/.test(x)), JSON.stringify(t));
  H.check('нет ошибок JS', !errs.length && !C.errors.length, errs.concat(C.errors).join('; ').slice(0, 400));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
