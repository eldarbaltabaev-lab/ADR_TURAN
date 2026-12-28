// Вёрстка по итогам проверки: меню ноутбука, телефон (Enclosement, «Администратор» — без прокрутки вбок),
// звёзды рейтинга в тёмной теме, вкладки карточки комнаты (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const errs = [];
  H.section('Ноутбук: пункт «Администратор» виден без прокрутки меню', 'turan');
  for (const [w, h] of [[1280, 800], [1366, 768]]) {
    const srv = new H.Server(); srv.tbl('admins').set('admin@test.kz', { id: 'admin@test.kz', data: {}, updated_at: srv.now() });
    const C = await H.computer(b, srv, 'L' + w, { width: w, height: h });
    const p = await H.open(C, 'turan', 'index', 'dashboard'); await H.settle(p, 200);
    const r = await p.evaluate(() => { const a = document.querySelector('#side nav button[data-p="admin"]').getBoundingClientRect(), bd = document.getElementById('sb-badge').getBoundingClientRect(); return { bot: Math.round(a.bottom), badge: Math.round(bd.top), vh: innerHeight }; });
    H.check(`${w}×${h}: «Администратор» на экране и выше плашки связи`, r.bot <= r.vh && r.bot <= r.badge, JSON.stringify(r));
    errs.push(...C.errors); await C.close();
  }
  H.section('Телефон 390: без прокрутки страницы вбок', 'turan');
  const srv = new H.Server(); srv.tbl('admins').set('admin@test.kz', { id: 'admin@test.kz', data: {}, updated_at: srv.now() });
  const C = await H.computer(b, srv, 'M', { width: 390, height: 844 });
  const p = await H.open(C, 'turan', 'index', 'dashboard'); await H.seedTuran(p, ['A1']); await H.settle(p, 300);
  for (const pg of ['admin', 'assign', 'keys', 'book']) {
    await p.evaluate((g) => go(g), pg); await p.waitForTimeout(300);
    const sx = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    H.check(`«${pg}»: страница не уезжает вбок`, sx <= 1, 'лишних px: ' + sx);
  }
  const e = await H.open(C, 'turan', 'enclosement');
  await e.evaluate(() => { for (let i = 0; i < 2; i++) DB.enc.push({ id: newId(), type: 'in', date: today(), name: 'Константин Александр', sur: 'Длиннофамильный-Тестов', emp: '90000' + i, comp: 'ТОО «Очень длинное название подрядной организации»' }); save(); render(); });
  await H.settle(e, 300);
  const er = await e.evaluate(() => { const t = document.querySelector('table.enc'), td = t.querySelector('tbody tr td:nth-child(4)'), bt = t.querySelector('tbody .ea button.p'); return { sx: document.documentElement.scrollWidth - innerWidth, in: t.scrollWidth - t.clientWidth, fio: Math.round(td.getBoundingClientRect().width), btn: Math.round(bt.getBoundingClientRect().right) <= innerWidth }; });
  H.check('Enclosement: записи карточками — вбок ничего не прокручивается, ФИО не уже 150 px, кнопка «Приехал» на экране', er.sx <= 1 && er.in <= 1 && er.fio >= 150 && er.btn, JSON.stringify(er));
  H.section('Тёмная тема: поставленные звёзды рейтинга видны', 'turan');
  const st = await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; const s = document.createElement('span'); s.className = 'stars'; s.innerHTML = '<i class="on">★</i><i>★</i>'; document.body.appendChild(s); const [a, z] = s.querySelectorAll('i'); const r = [getComputedStyle(a).color, getComputedStyle(z).color]; s.remove(); return r; });
  H.check('у поставленной и пустой звезды разный цвет', st[0] !== st[1], st.join(' / '));
  errs.push(...C.errors);
  H.check('нет ошибок JS', !errs.length, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
