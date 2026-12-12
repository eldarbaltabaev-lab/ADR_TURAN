// Печать Enclosement: 30 человек помещаются на один лист A4 (раньше 30-й уходил на 2-й лист)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('Печать на одном листе', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz');
  const N = ['Абенов Айдар', 'Ким Ольга', 'Цой Тимур', 'Омарова Дана', 'Садыков Руслан', 'Оспанов Марат'];
  const seed = (n, eu) => p.evaluate(([n, eu]) => { DB.enc = DB.enc.filter((e) => e.date !== S.date); ['in', 'out'].forEach((t) => { for (let i = 0; i < n; i++) DB.enc.push({ id: newId(), n: i + 1, type: t, date: S.date, time: '08:00', sur: 'Тестов' + i, name: 'Длинноимённый', mid: 'Сергеевич', emp: String(10000 + i), comp: eu && i % 2 ? 'Eurasia Service Solutions' : 'KAL', done: false }); }); save(); }, [n, eu]);
  const pages = async (type) => { const html = await p.evaluate((t) => encPrintHtml(t), type); const q = await C.newPage(); await q.setContent(html); const pdf = await q.pdf({ preferCSSPageSize: true, printBackground: true }); await q.close();
    return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; };
  for (const n of [30, 34]) { await seed(n, false);
    const a = await pages('in'), o = await pages('out');
    H.check(`${n} прибытий (акт ключей) — один лист`, a === 1, a + ' стр.');
    H.check(`${n} отправлений — один лист`, o === 1, o + ' стр.'); }
  await seed(30, true); for (const t of ['in', 'out']) { const n = await pages(t); H.check(`${t === 'in' ? 'прибытие' : 'отправление'}: 15 обычных + 15 EUSS — по одному листу (всего 2)`, n === 2, n + ' стр.'); }
  await seed(90, false); { const n = await pages('in'); H.check('90 человек — несколько листов, мелко не ужимается', n >= 2, n + ' стр.'); }
  // подрядчик без табельного — в колонке «ТАБ. Номер» название компании
  await p.evaluate(() => { DB.enc = DB.enc.filter((e) => e.date !== S.date); ['in', 'out'].forEach((t) => { DB.enc.push({ id: newId(), n: 1, type: t, date: S.date, sur: 'Подрядов', name: 'Иван', emp: '', comp: 'ТОО «СтройМонтаж»', done: false }, { id: newId(), n: 2, type: t, date: S.date, sur: 'Штатов', name: 'Пётр', emp: '12345', comp: 'KAL', done: false }); }); save(); });
  for (const t of ['in', 'out']) { const h = await p.evaluate((t) => encPrintHtml(t), t);
    H.check(`${t === 'in' ? 'акт ключей' : 'Жөнелту'}: у подрядчика без таб. № — компания, у штатного — таб. №`, /ТОО «СтройМонтаж»/.test(h.replace(/&laquo;|&#171;/g, '«').replace(/&raquo;|&#187;/g, '»').replace(/&quot;/g, '"')) && />12345</.test(h), ''); }
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
