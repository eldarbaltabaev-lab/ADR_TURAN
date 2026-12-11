// Перманент: колонки департамента и «Вахта А / В» — по шапке листа (C1–C5, B1, B1.1, B3 сдвинуты)
const H = require('./harness'), fs = require('fs'); const U = H.DATA;
(async () => { H.makePages(); fs.copyFileSync(H.DATA + 'ADR_PERMANENT_11.12.xlsx', H.REPO + '/_t/perm11.xlsx');
  const b = await H.launch(); const srv = new H.Server(); const C = await H.computer(b, srv, 'A'); const errs = [];
  const adr = async (p, f) => { await H.importFile(p, 'importXlsx', f); await H.dlg(p, true).catch(() => {}); await p.waitForFunction(() => DB.people.length > 50, null, { timeout: 60000 }); await p.waitForTimeout(800); await H.settle(p, 300); };
  const st = (p) => p.evaluate(() => {
    const A = (k, s) => DB.assign.filter((a) => a.key === k && a.shift === s).map(nm);
    const bad = DB.assign.filter((a) => /plant|electrical|instrument|operations|maintenance|reception/i.test(nm(a))).map((a) => a.key + ' ' + nm(a));
    const cDept = Object.values(DB.rooms).filter((r) => /^C/.test(r.b) && r.dept).length, cRooms = Object.values(DB.rooms).filter((r) => /^C/.test(r.b)).length;
    return { n: DB.people.length, na: DB.assign.length, c3: { d: DB.rooms['C3|1']?.dept, A: A('C3|1', 'A'), B: A('C3|1', 'B') }, b1: { A: A('B1|26', 'A'), B: A('B1|26', 'B') },
      a1: { d: DB.rooms['A1|1']?.dept, A: A('A1|1', 'A') }, a13: { A: A('A13|1', 'A'), B: A('A13|1', 'B') }, bad: bad.slice(0, 8), nbad: bad.length, cDept, cRooms };
  });
  for (const [f, lbl] of [['permanent.xlsx', '09.12'], ['perm11.xlsx', '11.12']]) {
    H.section('Перманент ' + lbl + ': департамент и вахты по шапке', 'permanent');
    const p = await H.open(C, 'permanent', 'index', 'board'); p.on('pageerror', (e) => errs.push(e.message));
    await adr(p, f); const t = await st(p);
    H.check('C3, комната 1: департамент из «Administrator Reception», вахты А/В на своих местах', /SULPHIDE/i.test(t.c3.d) && t.c3.A.includes('Darkhan @@N16@@') && t.c3.B.includes('@@N18@@ @@N13@@'), JSON.stringify(t.c3));
    H.check('B1, комната 26: колонка «Company» не читается как вахта', t.b1.A.includes('Sergey @@N14@@') && t.b1.B.includes('Sergey @@N9@@'), JSON.stringify(t.b1));
    H.check('A1 и A13 (обычный порядок колонок) — как раньше', t.a1.A.includes('Aigerim Temirbekova') && t.a13.A.includes('@@N17@@ @@N12@@') && t.a13.B.includes('Galina @@N15@@'), JSON.stringify([t.a1, t.a13]));
    H.check('в закреплениях нет департаментов и компаний вместо имён', t.nbad === 0, JSON.stringify(t.bad));
    H.check('у комнат блоков C есть департамент', t.cDept > t.cRooms * 0.3, t.cDept + '/' + t.cRooms);
    if (lbl === '11.12') {
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => exportADR())]);
      await dl.saveAs(H.REPO + '/_t/perm_rt.xlsx'); await adr(p, 'perm_rt.xlsx'); const t2 = await st(p);
      H.check('выгрузка → импорт: департаменты и закрепления те же', t2.na === t.na && t2.n === t.n && JSON.stringify(t2.c3) === JSON.stringify(t.c3) && JSON.stringify(t2.b1) === JSON.stringify(t.b1) && t2.cDept === t.cDept, JSON.stringify([t.na, t2.na, t.n, t2.n, t.cDept, t2.cDept, t2.c3]));
    }
  }
  H.check('нет ошибок на странице', !errs.length, errs.join('; '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
