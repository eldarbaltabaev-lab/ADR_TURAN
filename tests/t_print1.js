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
  // EUSS: своя нумерация с 1; 88 отправлений не ужимаются в один лист; «Строк на листе»
  await seed(30, true);
  const no = await p.evaluate(() => { const L = DB.enc.filter((e) => e.date === S.date && e.type === 'out'); const f = (eu) => L.filter((e) => encEu(e) === eu).sort((a, b) => a.n - b.n).map(encNo).join(','); return [f(false), f(true)]; });
  H.check('нумерация: обычные 1–15, EUSS отдельно 1–15', no[0] === Array.from({ length: 15 }, (_, i) => i + 1).join(',') && no[1] === no[0], no.join(' | '));
  const h30 = await p.evaluate(() => encPrintHtml('out'));
  const nums = (h) => [...h.matchAll(/<tr[^>]*>\s*<td[^>]*>(\d+)<\/td>/g)].map((m) => +m[1]);
  const sec = (h) => h.split('<section').slice(1);
  const eus = sec(h30).filter((x) => /EURASIA/.test(x)).map(nums);
  H.check('печать: лист EUSS начинается с № 1', eus.length === 1 && eus[0][0] === 1 && eus[0].length === 15, JSON.stringify(eus).slice(0, 80));
  await p.evaluate(() => { DB.enc = DB.enc.filter((e) => e.date !== S.date); for (let i = 0; i < 88; i++) DB.enc.push({ id: newId(), n: i + 1, type: 'out', date: S.date, time: '20:00', sur: 'Юссов' + i, name: 'Тест', emp: '', comp: 'Eurasia Service Solutions', block: '', room: '', done: false }); });
  const s88 = sec(await p.evaluate(() => encPrintHtml('out'))), pg88 = await pages('out');
  const z = (x) => +(x.match(/zoom:([\d.]+)/) || [0, 0])[1];
  H.check('авто: 88 отправлений EUSS — несколько листов, у каждого шапка, номера подряд', pg88 >= 3 && s88.every((x) => /ЖӨНЕЛТУ/.test(x)) && nums(s88.join('')).join() === Array.from({ length: 88 }, (_, i) => i + 1).join(), `${pg88} стр., ${s88.length} листов`);
  H.check('авто: шрифт не ужат (масштаб листов одинаковый, не мельче обычного)', s88.every((x) => z(x) >= z(s88[0]) * 0.99), s88.map(z).join(','));
  for (const [n, want] of [[20, 5], [25, 4], [40, 3]]) {
    await p.evaluate((n) => prSetRows(n), n);
    const ss = sec(await p.evaluate(() => encPrintHtml('out'))), pg = await pages('out');
    H.check(`«Строк на листе» ${n}: 88 строк → ${want} листа, на каждом ≤ ${n}`, ss.length === want && pg === want && ss.every((x) => nums(x).length <= n), `${ss.length} листов, ${pg} стр. PDF, строк: ${ss.map((x) => nums(x).length).join('/')}`);
  }
  await p.evaluate(() => { prSetRows(''); openPrint(); });
  H.check('окно печати: выбор «Строк на листе», по умолчанию «Авто»', await p.evaluate(() => !!$('#pr-n') && $('#pr-n').value === ''));
  await p.evaluate(() => closePicker());
  // подрядчик без табельного — в колонке «ТАБ. Номер» название компании
  await p.evaluate(() => { DB.enc = DB.enc.filter((e) => e.date !== S.date); ['in', 'out'].forEach((t) => { DB.enc.push({ id: newId(), n: 1, type: t, date: S.date, sur: 'Подрядов', name: 'Иван', emp: '', comp: 'ТОО «СтройМонтаж»', done: false }, { id: newId(), n: 2, type: t, date: S.date, sur: 'Штатов', name: 'Пётр', emp: '12345', comp: 'KAL', done: false }); }); save(); });
  for (const t of ['in', 'out']) { const h = await p.evaluate((t) => encPrintHtml(t), t);
    H.check(`${t === 'in' ? 'акт ключей' : 'Жөнелту'}: у подрядчика без таб. № — компания, у штатного — таб. №`, /ТОО «СтройМонтаж»/.test(h.replace(/&laquo;|&#171;/g, '«').replace(/&raquo;|&#187;/g, '»').replace(/&quot;/g, '"')) && />12345</.test(h), ''); }
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
