// Travel-календарь: ФИО как в ADR («Yerasyl Tesymov» из файла → «Yerassyl Tessymov» из закрепления). Данные вымышленные.
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const now = srv.now();
  srv.tbl('kerege_people').set('5001', { id: '5001', data: { id: 5001, key: 'A|12', name: 'Zhanserik', sur: 'Temirzhanov', emp: '7002', comp: 'KAL', in: '2026-12-01', out: '2026-12-30' }, updated_at: now });
  H.section('Travel: ФИО как в ADR', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz');
  await p.evaluate(() => mut(() => {
    DB.assign = [{ id: 1, key: 'A1|101', name: 'Yerassyl', sur: 'Tessymov', emp: '7001', shift: 'A' },
      { id: 2, key: 'A1|102', name: 'Bolat', sur: 'Dvoinov', emp: '7010' }, { id: 3, key: 'A1|103', name: 'Bolat', sur: 'Dvoinov', emp: '7011' }, { id: 4, key: 'A1|104', name: 'Pablo Antonio', sur: 'De Moreno', emp: '7020' }];
    DB.staff = [{ n: 'Aigerim', s: 'Nurmukhambetova', e: '7003', c: 'KAL' }];
    // загружено раньше со «своим» написанием — должно исправиться, без дубля
    DB.enc.push({ id: newId(), n: 1, type: 'in', date: S.date, time: '08:00', name: 'Yerasyl', sur: 'Tesymov', emp: '', comp: 'KAL', block: '', room: '', done: false, src: 'file' });
    DB.enc.push({ id: newId(), n: 2, type: 'in', date: S.date, time: '08:30', name: 'Pablo Antonio', sur: 'De Moreno Ruiz', emp: '', comp: 'KAL', block: 'A1', room: '105', ready: true, done: false, src: 'file' });
  }));
  await H.settle(p, 300);
  await p.evaluate(() => { const D = S.date; importRecs([
    { type: 'in', date: D, time: '09:00', name: 'Yerasyl', sur: 'Tesymov', emp: '', comp: 'KAL', block: '', room: '' },
    { type: 'out', date: D, time: '20:00', name: 'Zhanserik', sur: 'Temirjanov', emp: '7002', comp: 'KAL', block: '', room: '' },
    { type: 'in', date: D, time: '10:00', name: 'Aygerim', sur: 'Nurmuhambetova', emp: '', comp: 'KAL', block: '', room: '' },
    { type: 'in', date: D, time: '11:00', name: 'Bolat', sur: 'Dvoynov', emp: '', comp: 'KAL', block: '', room: '' },
    { type: 'in', date: D, time: '08:35', name: 'Pablo Antonio', sur: 'De Moreno Ruiz', emp: '', comp: 'KAL', block: '', room: '' },
    { type: 'in', date: D, time: '12:00', name: 'Ivan', sur: 'Drugoi', emp: '7001', comp: 'KAL', block: '', room: '' },
  ], 'travel.xlsx (Travel)', { pre: trAdr }); });
  const d = await H.dlg(p, true); await H.settle(p, 500);
  H.check('итоговое окно: «ФИО записаны как в ADR / справочнике: 4»', /ФИО записаны как в ADR \/ справочнике: <?b?>?\s*4/.test(d) || /как в ADR \/ справочнике: 4/.test(d), d.slice(0, 500));
  const E = await p.evaluate(() => DB.enc.filter((e) => e.date === S.date && !e.del).map((e) => ({ t: e.type, n: e.name, s: e.sur, emp: e.emp, vg: e.vg || '', time: e.time, rd: !!e.ready, b: e.block, r: e.room })));
  const f = (re) => E.filter((e) => re.test(e.s));
  H.check('закрепление ADR: «Yerasyl Tesymov» → «Yerassyl Tessymov», таб. № из ADR', f(/tes+ymov/i).length === 1 && f(/tes+ymov/i)[0].s === 'Tessymov' && f(/tes+ymov/i)[0].n === 'Yerassyl' && f(/tes+ymov/i)[0].emp === '7001', f(/tes+ymov/i));
  H.check('ранее загруженная запись исправлена, без дубля (время обновлено)', f(/tes+ymov/i).length === 1 && f(/tes+ymov/i)[0].time === '09:00');
  const dc = E.filter((e) => /moreno/i.test(e.s) && e.t === 'in');
  H.check('написание сильно отличается («De Moreno Ruiz» → «De Moreno»): без дубля, отметка «комната готова» и комната сохранены', dc.length === 1 && dc[0].s === 'De Moreno' && dc[0].rd && dc[0].b === 'A1' && dc[0].r === '105' && dc[0].time === '08:35', dc);
  H.check('другой городок (по таб. №): «Temirjanov» → «Temirzhanov», уходит в Кереге', f(/temir/i)[0]?.s === 'Temirzhanov' && f(/temir/i)[0]?.vg === 'kerege', f(/temir/i));
  H.check('справочник: «Aygerim Nurmuhambetova» → «Aigerim Nurmukhambetova»', f(/nurmu/i)[0]?.s === 'Nurmukhambetova' && f(/nurmu/i)[0]?.n === 'Aigerim', f(/nurmu/i));
  H.check('тёзки с разными таб. № — написание из файла, не угадываем', f(/dvo/i)[0]?.s === 'Dvoynov' && !f(/dvo/i)[0]?.emp, f(/dvo/i));
  H.check('таб. № чужой, ФИО другое — человека не подменяем', f(/drugoi/i)[0]?.n === 'Ivan', f(/drugoi/i));
  const ke = srv.dump('kerege_enc').map((x) => x.data || x);
  H.check('в Кереге ушло с написанием из ADR', ke.some((e) => e.sur === 'Temirzhanov'), ke.map((e) => e.sur));
  H.check('служебные отметки не сохраняются в записи', await p.evaluate(() => !DB.enc.some((e) => 'adrN' in e || 'o' in e)));
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
