// Поиск на больших данных (16 тыс. справочник + 16 тыс. активных), число закреплений на карточке,
// фильтр «Только пустые комнаты» в «Поиске мест». Данные вымышленные.
const H = require('./harness');
const seed = () => {
  let r = 7; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const FN = ['Aidar', 'Olga', 'Timur', 'Dana', 'Marat', 'Aigerim', 'Bolat', 'Zhanna', 'Nurlan', 'Asel', 'Ruslan', 'Dina'];
  const L4 = () => Array.from({ length: 4 }, () => 'abdeiklmnorstuyz'[Math.floor(rnd() * 16)]).join('');
  const nameOf = () => [FN[Math.floor(rnd() * FN.length)], 'Sur' + L4() + (rnd() < .5 ? 'ov' : 'ova')];
  DB.rooms = {}; for (let b = 1; b <= 10; b++) for (let n = 101; n <= 220; n++) { const k = 'A' + b + '|' + n; DB.rooms[k] = { key: k, b: 'A' + b, n, f: 1, dept: '' }; }
  const keys = Object.keys(DB.rooms);
  DB.people = []; for (let i = 0; i < 2200; i++) { const [n, s] = nameOf(); DB.people.push({ id: 100000 + i, key: keys[i % keys.length], name: n, sur: s, emp: String(50000 + i), comp: 'CO' + (i % 40), in: '2026-12-01', out: '2099-12-2' + (i % 10) }); }
  DB.assign = []; for (let i = 0; i < 4000; i++) { const [n, s] = nameOf(); DB.assign.push({ id: 200000 + i, key: keys[i % keys.length], name: n, sur: s, emp: String(60000 + i), shift: i % 2 ? 'A' : 'B' }); }
  DB.staff = []; for (let i = 0; i < 16000; i++) { const [n, s] = nameOf(); DB.staff.push({ e: String(70000 + i), n, s, c: 'CO' + (i % 40), f: n + ' ' + s }); }
  DB.staff.push({ e: '999777', n: 'Yerassyl', s: 'Kassymov', c: 'KAL', f: 'Yerassyl Kassymov' });
  const L = []; for (let i = 0; i < 16000; i++) { const [n, s] = nameOf(); L.push([String(90000 + i), n, s, 'CO' + (i % 40), 'D', n + ' ' + s]); }
  ACT = { v: 'x', at: '', by: '', file: '', n: L.length, L }; ACT_IX = null;
  save();
};
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('Поиск на больших данных', 'turan');
  const C = await H.computer(b, srv, 'A', { width: 1366, height: 900 });
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz');
  await p.evaluate(seed);
  const T = await p.evaluate(() => { const t = (q) => { const a = performance.now(); const L = nameSearch(q); return [performance.now() - a, L.slice(0, 3).map((x) => x.sur)]; };
    return { first: t('kasymov'), again: t('kasimov erasil'), third: t('sur'), n: nameSources().length }; });
  H.check(`источников для поиска > 25 тыс. (${T.n})`, T.n > 25000);
  H.check(`первый поиск < 3 с (${T.first[0].toFixed(0)} мс; было 6–8 с)`, T.first[0] < 3000);
  H.check(`следующие поиски < 600 мс (${T.again[0].toFixed(0)} / ${T.third[0].toFixed(0)} мс)`, T.again[0] < 600 && T.third[0] < 600);
  H.check('находит с опечатками: «kasimov erasil» → Kassymov', T.again[1][0] === 'Kassymov', T.again[1]);
  // после изменения данных — новый человек находится (кэш сбрасывается)
  const nw = await p.evaluate(() => { DB.people.push({ id: 999999, key: 'A1|101', name: 'Zarina', sur: 'Novaya', emp: '12121', comp: 'KAL', in: '2026-12-13', out: '2026-12-30' }); save(); return nameSearch('novaya').map((x) => x.sur + ':' + x.src); });
  H.check('после сохранения новый жилец сразу находится', nw[0] === 'Novaya:live', nw);
  const tb = await p.evaluate(() => { S.page = 'board'; S.q = 'kassymov'; const a = performance.now(); board(); return [performance.now() - a, /Kassymov/.test($('#main').textContent)]; });
  H.check(`поиск в шапке: < 1 с и находит (${tb[0].toFixed(0)} мс)`, tb[0] < 1000 && tb[1]);
  const ac = await p.evaluate(() => { const a = performance.now(); DB.assign.forEach((x) => asgComp(x)); return performance.now() - a; });
  H.check(`компания закрепления для 4000 записей < 500 мс (${ac.toFixed(0)} мс; было ~6 с)`, ac < 500);

  H.section('Закрепления на карточке и пустые комнаты', 'turan');
  await p.evaluate(() => { S.q = ''; DB.rooms = {}; ['A1|101', 'A1|102', 'A1|103', 'A1|104'].forEach((k) => (DB.rooms[k] = { key: k, b: 'A1', n: +k.split('|')[1], f: 1, dept: '' }));
    DB.people = [{ id: 1, key: 'A1|101', name: 'Aidar', sur: 'Abenov', emp: '1', in: '2026-12-01', out: '2026-12-30' },
      { id: 2, key: 'A1|102', name: 'Olga', sur: 'Kim', emp: '2', in: '2026-11-01', out: '2026-12-01' }];        // выезд просрочен, но живёт
    DB.assign = [{ id: 11, key: 'A1|101', name: 'X', sur: 'One', shift: 'A' }, { id: 12, key: 'A1|101', name: 'Y', sur: 'Two', shift: 'B' }, { id: 13, key: 'A1|103', name: 'Z', sur: 'Three', shift: 'A' }];
    DB.book = []; save(); S.blk = 'A1'; go('board'); });
  await H.settle(p, 200);
  const cards = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.rc')].map((r) => [r.querySelector('.t').textContent.match(/\d{3}/)[0], (r.querySelector('.asc') || { textContent: '' }).textContent.trim()])));
  H.check('на карточке видно число закреплений: 101 → 2, 103 → 1, без закреплений — пусто', cards['101'] === '2' && cards['103'] === '1' && cards['102'] === '' && cards['104'] === '', cards);
  await p.evaluate(() => go('search')); await H.settle(p, 200);
  await p.check('#sw'); await H.settle(p, 200);
  const free = await p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].map((r) => r.children[0].textContent.trim()));
  H.check('«Только пустые комнаты»: просроченный, но не выселенный жилец — комната не пустая', !free.includes('A1-102') && free.includes('A1-103') && free.includes('A1-104') && !free.includes('A1-101'), free);
  await p.uncheck('#sw'); await H.settle(p, 200);
  const all = await p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].map((r) => r.children[0].textContent.trim() + ':' + r.children[1].textContent.trim()));
  H.check('без флажка: 101 и 102 — по 1 месту, 103 и 104 — по 2', all.includes('A1-101:1 место') && all.includes('A1-102:1 место') && all.includes('A1-103:2 места'), all);
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
