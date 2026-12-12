// Изоляция в ADR вместо компании: настоящая компания, пометка «на изоляции», «ключ», выгрузка обратно
// (ADR Перманента из tests/data, в трёх строках компания заменена на пометки изоляции; ФИО в выводе не печатаются)
const H = require('./harness'), fs = require('fs'), ExcelJS = require('exceljs');
(async () => {
  H.makePages();
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(H.DATA + 'ADR_PERMANENT_11.12.xlsx');
  const ws = wb.getWorksheet('A3'), P = [];
  const v = (r, c) => { const x = ws.getRow(r).getCell(c).value; return String((x && x.result) ?? (x && x.richText ? x.richText.map((t) => t.text).join('') : x) ?? '').trim(); };
  for (let r = 7; r < 40 && P.length < 3; r++) if (/^[A-Z]/i.test(v(r, 3)) && /^[A-Z]/i.test(v(r, 4)) && v(r, 6)) P.push({ r, name: v(r, 3), sur: v(r, 4), comp: v(r, 6) });
  const M = ['изоляция ключ', 'ИЗОЛЯЦИЯ ТУРАН', 'изоляция'];
  P.forEach((x, i) => { ws.getRow(x.r).getCell(6).value = M[i]; });
  await wb.xlsx.writeFile(H.REPO + '/_t/iso_p.xlsx');
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Изоляция в ADR', 'permanent');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'permanent', 'index', 'board', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  // компания первого — в справочнике, второго — в списке активных, третьего — нигде
  await p.evaluate((P) => { DB.staff = [{ e: '7777', n: P[0].name, s: P[0].sur, c: 'ТОО Справочник', k: '', w: '', x: '' }]; save(); }, P);
  await p.evaluate((P) => actSet({ v: '1', at: new Date().toISOString(), L: [['8888', P[1].name, P[1].sur, 'ТОО Список', 'DEPT', '']] }, false), P);
  await H.importFile(p, 'importXlsx', 'iso_p.xlsx'); await H.dlg(p, true).catch(() => {});
  await p.waitForFunction(() => DB.people.length > 50, null, { timeout: 90000 }); await H.settle(p, 300);
  const got = await p.evaluate((P) => P.map((x) => { const q = DB.people.find((y) => y.name === x.name && y.sur === x.sur); return q ? [q.comp + '#' + (q.emp || ''), q.iso, !!q.isoKey, stayTags(q).replace(/<[^>]+>/g, '|')].join(' ~ ') : 'нет'; }), P);
  H.check('«изоляция ключ»: компания и таб. № из справочника, медпункт, ключи не сдал', /^ТОО Справочник#7777 ~ med ~ true ~ .*на изоляции: медпункт · ключи не сдал/.test(got[0]), got[0]);
  H.check('«ИЗОЛЯЦИЯ ТУРАН»: компания и таб. № из списка активных, изоляция в Туране', /^ТОО Список#8888 ~ turan ~ false ~ .*на изоляции: Туран/.test(got[1]), got[1]);
  H.check('«изоляция»: компании нигде нет — пусто (не «изоляция»), медпункт', /^# ~ med ~ false/.test(got[2]), got[2]);
  let t = await p.evaluate(() => DB.people.filter((x) => /изол/i.test(x.comp)).length);
  H.check('ни у кого компания не «изоляция»', t === 0, t);
  // список активных загружен позже — пустая компания заполняется
  await p.evaluate((P) => actSet({ v: '2', at: new Date().toISOString(), L: [['8888', P[1].name, P[1].sur, 'ТОО Список', 'DEPT', ''], ['9999', P[2].name, P[2].sur, 'ТОО Позже', '', '']] }, true), P);
  t = await p.evaluate((P) => { const q = DB.people.find((y) => y.name === P[2].name && y.sur === P[2].sur); return q && q.comp + '#' + q.emp; }, P);
  H.check('список активных загружен после ADR — компания и таб. № третьего заполнены', t === 'ТОО Позже#9999', t);
  // выгрузка ADR: в колонке компании снова пометка изоляции
  t = await p.evaluate(() => { const S = adrPlan(); const all = S.flatMap((s) => Object.values(s.cells).map((c) => String(c.val ?? ''))); return ['изоляция ключ', 'ИЗОЛЯЦИЯ ТУРАН', 'изоляция'].map((m) => all.filter((x) => x === m).length).join(','); });
  H.check('выгрузка ADR: «изоляция ключ», «ИЗОЛЯЦИЯ ТУРАН», «изоляция» на месте компании', !/(^|,)0(,|$)/.test(t), t);
  // повторный импорт того же файла — компания не теряется
  await p.evaluate(() => { DB.staff = []; ACT = { v: '', at: '', by: '', file: '', n: 0, L: [] }; ACT_IX = null; save(); });
  await H.importFile(p, 'importXlsx', 'iso_p.xlsx'); await H.dlg(p, true).catch(() => {}); await H.settle(p, 1500);
  t = await p.evaluate((P) => P.map((x) => { const q = DB.people.find((y) => y.name === x.name && y.sur === x.sur); return q && q.comp + '#' + q.emp; }).join('|'), P);
  H.check('повторный импорт: компании и таб. № сохранены из прежних записей', t === 'ТОО Справочник#7777|ТОО Список#8888|ТОО Позже#9999', t);
  // компания есть, таб. № нет (метка до исправления) — таб. № из списка активных по ФИО
  t = await p.evaluate((P) => { const q = DB.people.find((y) => y.name === P[1].name && y.sur === P[1].sur); q.emp = ''; ACT = { v: '3', at: '', by: '', file: '', n: 1, L: [['8888', P[1].name, P[1].sur, 'ТОО Список', '', '']] }; ACT_IX = null; isoFill(); return q.emp; }, P);
  H.check('у изолированного с компанией, но без таб. № — таб. № дозаполнен', t === '8888', t);
  // вернулся с изоляции: кнопка в окне комнаты снимает метку
  const key0 = await p.evaluate((P) => DB.people.find((y) => y.name === P[0].name && y.sur === P[0].sur).key, P);
  await p.evaluate((k) => openRoom(k), key0); await H.settle(p, 200);
  const nb = () => p.evaluate(() => document.querySelectorAll('#md button').length && [...document.querySelectorAll('#md .res')].filter((r) => /Вернулся с изоляции/.test(r.textContent)).length);
  const n0 = await nb();
  await p.click('#md .res:has-text("' + P[0].sur + '") button:has-text("Вернулся с изоляции")'); await H.settle(p, 300);
  const n1 = await nb();
  t = await p.evaluate((P) => { const q = DB.people.find((y) => y.name === P[0].name && y.sur === P[0].sur); const r = [...document.querySelectorAll('#md .res')].find((x) => x.textContent.includes(P[0].sur)); return [q.key, q.iso || '', q.isoKey || '', q.comp, /на изоляции|Вернулся/.test(r ? r.textContent : '?')].join('|'); }, P);
  H.check('«Вернулся с изоляции»: метка снята, комната и компания те же, у него кнопки больше нет', t === key0 + '|||ТОО Справочник|false' && n1 === n0 - 1, t + ' кнопок ' + n0 + '→' + n1);
  t = await p.evaluate(() => (DB.hist || []).slice(0, 3).map((h) => h.a + ': ' + h.d).find((x) => /Изоляция/.test(x)) || '');
  H.check('в истории — «вернулся» с прежней меткой', /вернулся в .*было: на изоляции: медпункт · ключи не сдал/.test(t), t);
  // снова на изоляцию — через «Редактировать»: Туран, ключи не сдал
  await p.evaluate((P) => editPerson(DB.people.find((y) => y.name === P[0].name && y.sur === P[0].sur).id), P);
  await p.selectOption('#ep_iso', 'turan'); await p.check('#ep_isok');
  await p.evaluate((P) => savePerson(DB.people.find((y) => y.name === P[0].name && y.sur === P[0].sur).id), P); await H.settle(p, 200);
  t = await p.evaluate((P) => { const q = DB.people.find((y) => y.name === P[0].name && y.sur === P[0].sur); return [q.iso, q.isoKey, q.isoRaw, uiIsoTxt(q)].join('|'); }, P);
  H.check('«Редактировать» → изоляция Туран + ключи: метка и пометка для выгрузки', t === 'turan|true|изоляция Туран ключ|на изоляции: Туран · ключи не сдал', t);
  // Кереге: «изоляция» вместо имени — отметка комнаты «место человека на изоляции», а не департамент
  fs.copyFileSync(H.DATA + 'ADR_KEREGE_10.12.xlsx', H.REPO + '/_t/iso_k.xlsx');
  const k = await H.open(C, 'kerege', 'index', 'board', 'ed@test.kz'); k.on('pageerror', (e) => errs.push(e.message));
  await H.importFile(k, 'importXlsx', 'iso_k.xlsx'); await H.dlg(k, true).catch(() => {});
  await k.waitForFunction(() => DB.people.length > 50, null, { timeout: 90000 }); await H.settle(k, 300);
  t = await k.evaluate(() => [DB.rooms['1A|4']?.dept || '', DB.rooms['1A|4']?.cmt || '', depts().filter((d) => /изол/i.test(d)).length].join('|'));
  H.check('Кереге 1A-4: отметка «место человека на изоляции», в департаментах изоляции нет', t === '|место человека на изоляции|0', t);
  fs.rmSync(H.REPO + '/_t/iso_k.xlsx', { force: true });
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  fs.rmSync(H.REPO + '/_t/iso_p.xlsx', { force: true });
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
