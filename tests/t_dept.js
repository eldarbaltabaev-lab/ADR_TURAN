// Департаменты: пометки о сроках → комментарий, варианты написания объединяются сами, удаление и объединение на странице
const H = require('./harness'), fs = require('fs');
const TUR = H.DATA + 'ADR_TURAN_11.12.xlsx';
(async () => {
  H.makePages(); fs.copyFileSync(TUR, H.REPO + '/_t/turan.xlsx');
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B'), V = await H.computer(b, srv, 'V');
  const watch = (p, n) => p.on('pageerror', (e) => errs.push(n + ': ' + e.message));
  const S2 = (p) => H.settle(p, 300);
  const p = await H.open(A, 'turan', 'index', 'depts'); watch(p, 'A');
  await p.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Эльдар' }, 'view@test.kz': { role: 'viewer', name: 'Смотритель' } }; save(); }); await S2(p);
  const imp = async (pg) => { await H.importFile(pg, 'importXlsx', 'turan.xlsx'); await H.dlg(pg, true).catch(() => {}); await pg.waitForFunction(() => DB.people.length > 1000, null, { timeout: 30000 }); await pg.waitForTimeout(800); await S2(pg); };
  await imp(p); let t;
  const st = () => p.evaluate(() => { const s = deptStat(); return { all: s.all, R: s.R, P: s.P }; });

  H.section('Импорт ADR Турана: пометки о сроках — не департаменты', 'turan');
  let s = await st();
  const junk = s.all.filter((d) => /^(до|с |овер|завтра)|^[\d\s.,/]+$|одна кровать|отсыпной/i.test(d));
  H.check('в списке нет «до 15», «12,12», «до завтра», «с 9», «одна кровать»…', !junk.length, junk.join(' | '));
  const pn = await p.evaluate(() => { const x = DB.people.find((q) => q.cmt === 'до 15'); return x && { dept: x.dept, out: deptOut(x) }; });
  H.check('«до 15» — в комментарии жильца, в выгрузке ADR остаётся в той же ячейке', pn && !pn.dept && /(^| )до 15( |$)/.test(pn.out), JSON.stringify(pn));
  const rn = await p.evaluate(() => { const r = Object.values(DB.rooms).find((r) => r.cmt && !DB.people.some((q) => q.key === r.key)); return r && { k: r.key, c: r.cmt, d: r.dept }; });
  H.check('пометка пустой комнаты («08») — в комментарии комнаты, не в департаменте', !rn || (rn.c && !rn.d), JSON.stringify(rn));

  H.section('Разные написания — объединены сами', 'turan');
  const has = (re) => s.all.filter((d) => re.test(d));
  H.check('«Admin», «ADMIN», «admin» → одно', has(/^admin$/i).length === 1, has(/^admin$/i).join(', '));
  H.check('«MMA» (латиница) и «ММА» (кириллица) → одно', has(/^(MMA|ММА)$/).length === 1, has(/^(MMA|ММА)$/).join(', '));
  H.check('«COMMERCIAL» и «Commercial» → одно (чаще встречающееся)', has(/^commercial$/i).join() === 'COMMERCIAL', has(/^commercial$/i).join());
  H.check('«Повара и помощники поваров» = «Повара, помощники поваров»', has(/^Повара/).length === 1, has(/^Повара/).join(' | '));
  H.check('«Cемейная комната» с латинской C — кириллицей', has(/емейная/).join() === 'Семейная комната', has(/емейная/).join());
  H.check('варианты объединены и у людей, и у комнат', await p.evaluate(() => !DB.people.some((x) => /^(ADMIN|admin|Commercial|Mining|ММА)$/.test(x.dept)) && !Object.values(DB.rooms).some((x) => /^(ADMIN|admin|Commercial|Mining|ММА)$/.test(x.dept))));
  H.check(`департаментов: ${s.all.length} (было 134)`, s.all.length < 100, s.all.length);

  H.section('Уже загруженные данные чистятся при открытии сайта', 'turan');
  const fx = await p.evaluate(() => {
    const P = DB.people.filter((x) => x.dept === 'TRANSPORTATION').slice(0, 2), Q = DB.people.find((x) => !x.cmt && x.dept === 'HSE');
    P[0].dept = 'Transportation'; P[1].dept = 'transportation '; Q.dept = 'до 20.12'; DB.depts.push('Transportation', 'до 20.12'); delete DB.deptRules.map[deptKey('TRANSPORTATION')];
    const n = fixDepts(); return { n, d: P.map((x) => x.dept), q: [Q.dept, Q.cmt], list: depts().filter((d) => /transport|до 20/i.test(d)), h: uiHistNow(DB)[0] };
  });
  H.check('старые записи: варианты объединены, пометка — в комментарий, в истории «Департаменты»', fx.d.every((x) => x === 'TRANSPORTATION') && fx.q[0] === '' && fx.q[1] === 'до 20.12' && fx.list.join() === 'TRANSPORTATION' && fx.h.a === 'Департаменты', JSON.stringify(fx));
  H.check('повторный вызов ничего не меняет (без лишних записей в истории)', (await p.evaluate(() => fixDepts())) === 0);

  H.section('Страница «Департаменты»: фильтр, отметка, объединение', 'turan');
  await p.evaluate(() => { DB.depts.push('Пустой отдел'); save(); DS.f = 'all'; go('depts'); }); await S2(p);
  let txt = await p.innerText('#main');
  const un = await p.evaluate(() => { DS.f = 'unused'; pDepts(); return [...document.querySelectorAll('#main tbody tr')].map((r) => r.innerText.split('\t')[1]); });
  H.check('фильтр «Не используются» показывает только неиспользуемые', un.includes('Пустой отдел') && un.length < 10, un.join(' | '));
  await p.evaluate(() => { DS.f = 'all'; DS.q = 'Maintenance'; pDepts(); });
  const tick = (name) => p.locator('#main tbody tr').filter({ has: p.locator('td:nth-child(2)', { hasText: new RegExp('^' + name + '$') }) }).locator('input[type=checkbox]').click();
  await tick('Maintenance'); await tick('MAINTENANCE DEPARTMENT');
  H.check('отмечено 2 — кнопки «Объединить в…» и «Удалить» активны', /Отмечено: 2/.test(await p.innerText('.dsel')) && !(await p.isDisabled('.dsel button.b:not(.d)')));
  const before = await p.evaluate(() => DB.people.filter((x) => x.dept === 'Maintenance').length + Object.values(DB.rooms).filter((x) => x.dept === 'Maintenance').length);
  await p.click('.dsel button:has-text("Объединить")'); await p.waitForSelector('#dm-to');
  H.check('по умолчанию предложено более частое название', (await p.inputValue('#dm-to')) === 'MAINTENANCE DEPARTMENT');
  await p.click('#uidlg button[data-v="1"]'); await S2(p);
  s = await st();
  H.check(`«Maintenance» (${before} записей) объединён в «MAINTENANCE DEPARTMENT»`, !s.all.includes('Maintenance') && await p.evaluate(() => !DB.people.some((x) => x.dept === 'Maintenance')));
  H.check('в облаке у людей тоже заменено, правило сохранено', !srv.dump('people').some((x) => x.dept === 'Maintenance') && /MAINTENANCE DEPARTMENT/.test(JSON.stringify(srv.dump('kv'))));
  let h = await p.evaluate(() => uiHistNow(DB)[0]);
  H.check('в истории: «объединены в «MAINTENANCE DEPARTMENT»: Maintenance»', h.a === 'Департамент' && /объединены в «MAINTENANCE DEPARTMENT»: Maintenance/.test(h.d), h.d);

  H.section('Удаление нескольких сразу', 'turan');
  await p.evaluate(() => { DS.q = ''; DS.sel = new Set(['VIP guest', 'Пустой отдел', 'KMM']); pDepts(); });
  await p.click('.dsel button.d'); t = await H.dlg(p, true); await S2(p);
  s = await st();
  H.check('удалены 3, у комнат департамент очищен', !['VIP guest', 'Пустой отдел', 'KMM'].some((d) => s.all.includes(d)) && /комнат: <b>|Указан у комнат/.test(t) && await p.evaluate(() => !Object.values(DB.rooms).some((r) => r.dept === 'KMM')), t.slice(0, 120));

  H.section('Повторный импорт не возвращает удалённое и объединённое', 'turan');
  await imp(p); s = await st();
  H.check('после повторного импорта: «Maintenance», «KMM», «VIP guest» не вернулись', !['Maintenance', 'KMM', 'VIP guest'].some((d) => s.all.includes(d)) && await p.evaluate(() => !DB.people.some((x) => x.dept === 'Maintenance')), s.all.filter((d) => /maint|kmm|vip/i.test(d)).join(' | '));

  H.section('Переименование в существующее — объединение', 'turan');
  await p.evaluate(() => { window.prompt = () => 'hse'; renameDept('QHSE'); }); t = await H.dlg(p, true); await S2(p);
  s = await st();
  H.check('«QHSE» → «hse»: сайт предлагает объединить с «HSE»', /уже есть/.test(t) && !s.all.includes('QHSE') && s.all.includes('HSE'), t.slice(0, 100));

  H.section('Другой компьютер и смотритель', 'turan');
  const q = await H.open(B, 'turan', 'index', 'depts'); watch(q, 'B'); await S2(q);
  const sb = await q.evaluate(() => deptStat().all);
  H.check('второй компьютер: тот же список', sb.length === s.all.length && !sb.includes('Maintenance') && !sb.includes('QHSE'), sb.length + ' / ' + s.all.length);
  const v = await H.open(V, 'turan', 'index', 'depts', 'view@test.kz'); watch(v, 'V'); await S2(v);
  H.check('у смотрителя нет галочек и кнопок удаления', await v.evaluate(() => !document.querySelector('#main tbody input[type=checkbox]') && !document.querySelector('.dsel')));

  H.check('нет ошибок JS', !errs.length && ![A, B, V].some((c) => c.errors.length), errs.concat(A.errors, B.errors, V.errors).join('; ').slice(0, 600));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
