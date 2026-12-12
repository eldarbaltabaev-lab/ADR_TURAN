// Travel-календарь: сайт читает ВСЕХ пассажиров файла (сверка с числом строк с № в колонках A и I).
// Реальный файл — tests/data/Travel_09-10.12.xlsx (в репозиторий не попадает); без него набор пропускается.
const H = require('./harness'), fs = require('fs'), path = require('path');
const F = path.join(__dirname, 'data', 'Travel_09-10.12.xlsx');
(async () => {
  if (!fs.existsSync(F)) { console.log('нет tests/data/Travel_09-10.12.xlsx — пропуск\n\nИтого: 0 ok / 0 fail'); process.exit(0); }
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('Travel-календарь читает всех', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz');
  // эталон: строки с номером пассажира в A (отправление) и I (прибытие)
  const ref = await p.evaluate(async () => { const wb = XLSX.read(await (await fetch('site.xlsx')).arrayBuffer(), { type: 'array' }); const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
    const n = (v) => /^\d+$/.test(String(v).trim()); let o = 0, i = 0; raw.forEach((r) => { if (n(r[0]) && String(r[1]).trim()) o++; if (n(r[8]) && String(r[9]).trim()) i++; });
    const rows = trParseSheet(wb.Sheets[wb.SheetNames[0]], 'all'); return { o, i, po: rows.filter((r) => r.type === 'out').length, pi: rows.filter((r) => r.type === 'in').length }; });
  H.check('разбор файла: все отправления (№ в колонке A)', ref.po === ref.o, `файл ${ref.o}, сайт ${ref.po}`);
  // остальные реальные файлы из tests/data (Travel_*.xlsx) — та же сверка
  for (const f of fs.readdirSync(path.join(__dirname, 'data')).filter((x) => /^Travel_.*\.xlsx$/.test(x) && x !== 'Travel_09-10.12.xlsx')) {
    fs.copyFileSync(path.join(__dirname, 'data', f), path.join(H.REPO, '_t', 'tr_' + f));
    const r2 = await p.evaluate(async (u) => { const wb = XLSX.read(await (await fetch(u)).arrayBuffer(), { type: 'array' }); const ws = wb.Sheets[wb.SheetNames[0]]; const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const n = (v) => /^\d+$/.test(String(v).trim()); let o = 0, i = 0; raw.forEach((r) => { if (n(r[0]) && String(r[1]).trim()) o++; if (n(r[8]) && String(r[9]).trim()) i++; });
      const rows = trParseSheet(ws, 'all'); return { o, i, po: rows.filter((r) => r.type === 'out').length, pi: rows.filter((r) => r.type === 'in').length }; }, 'tr_' + f);
    H.check(`${f}: все отправления и прибытия`, r2.o === r2.po && r2.i === r2.pi, `файл ${r2.o}/${r2.i}, сайт ${r2.po}/${r2.pi}`);
  }
  H.check('разбор файла: все прибытия (№ в колонке I)', ref.pi === ref.i, `файл ${ref.i}, сайт ${ref.pi}`);
  // строка, где слева дата, а справа человек (и наоборот) — человек не теряется
  const one = await p.evaluate(() => { const ws = XLSX.utils.aoa_to_sheet([['шапка'], ['шапка'], ['шапка'], ['', 'Күн/Дата/Date', 46365, '', '', '', '', '', '', 'Күн/Дата/Date', 46365],
    ['1', 'Иванов Иван', '111', '', '', '10:00', '', '', '1', 'Петров Пётр', '222', '', '', '11:00'],
    ['2', 'Сидоров Олег', '333', '', '', '10:00', '', '', '', 'Күн/Дата/Date', 46366],
    ['', 'Күн/Дата/Date', 46366, '', '', '', '', '', '2', 'Ким Анна', '444', '', '', '12:00']]);
    return trParseSheet(ws, 'all').map((r) => r.type + r.emp + r.date.slice(8)).join(','); });
  H.check('дата на одной стороне строки не съедает человека на другой', one === 'out11109,in22209,out33309,in44410', one);
  // импорт целиком: в Enclosement попадают все (повтор одного человека в один день — одна запись)
  await p.evaluate(() => { S.tf = '2026-12-09'; S.tt = '2026-12-10'; }); await H.importFile(p, 'importTravel', 'site.xlsx'); await H.dlg(p, true); await H.settle(p, 800);
  const got = await p.evaluate(() => { const nrm = (s) => String(s || '').toLowerCase(); const E = DB.enc.filter((e) => !e.del); return { o: E.filter((e) => e.type === 'out').length, i: E.filter((e) => e.type === 'in').length }; });
  const uniq = await p.evaluate(async () => { const wb = XLSX.read(await (await fetch('site.xlsx')).arrayBuffer(), { type: 'array' }); const rows = trParseSheet(wb.Sheets[wb.SheetNames[0]], 'all');
    const s = { out: new Set(), in: new Set() }; rows.forEach((r) => s[r.type].add(idk(r))); return { o: s.out.size, i: s.in.size }; });
  H.check('после импорта в Enclosement все отправления', got.o === uniq.o, `в файле ${ref.o} (уникальных ${uniq.o}), в Enclosement ${got.o}`);
  H.check('после импорта в Enclosement все прибытия', got.i === uniq.i, `в файле ${ref.i} (уникальных ${uniq.i}), в Enclosement ${got.i}`);
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
