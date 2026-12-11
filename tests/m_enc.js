// Enclosement глубоко: «Приехал» (свободная, полная, закреплённая, третьим, бронь, ротация), «Уехал» и отмена,
// редактирование, удаление, перевод в другой ВГ и возврат, очистка дня, поиск, компании, выбор комнаты — Перманент и Кереге.
const H = require('./harness');
const { check, metric, section, settle } = H;
const S2 = (p) => settle(p, 120);
(async () => {
  H.makePages(); const b = await H.launch();
  const srv = new H.Server();
  for (const [camp, file] of [['permanent', 'permanent.xlsx'], ['kerege', 'kerege.xlsx']]) {
    const C = await H.computer(b, srv, camp.toUpperCase()), O = await H.computer(b, srv, camp + 'O');
    const p = await H.open(C, camp, 'index', 'data');
    await H.importFile(p, 'importXlsx', file); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 25000 }); await S2(p);
    const e = await H.open(C, camp, 'enclosement'); await S2(e);
    const oe = await H.open(O, camp, 'enclosement'); await S2(oe);
    const T = camp === 'permanent' ? 'permanent_' : 'kerege_';
    const D = await e.evaluate(() => S.date);
    // помощник: добавить запись
    const add = (o) => e.evaluate((o) => { openAdd(); for (const [k, v] of Object.entries(o)) $('#' + k).value = v; addEvM(); return DB.enc[DB.enc.length - 1]; }, o);

    section('Enclosement: «Приехал» — в свободную комнату', camp);
    const free = await e.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => !DB.people.some((p) => p.key === k) && !DB.assign.some((a) => a.key === k)); const [b, r] = k.split('|'); return { k, b, r }; });
    const r1 = await add({ fn: 'Арман', fu: 'Свободный', fe: '771001', fb: free.b, fr: free.r, fc: 'ТОО Тест' });
    check('Запись добавлена с номером по порядку дня', r1 && r1.n >= 1 && r1.type === 'in', r1 && `№${r1.n}`);
    await e.evaluate((id) => arrive(id), r1.id); await e.waitForTimeout(100);
    const dlg1 = await e.evaluate(() => { const pk = document.getElementById('pk'); return pk && pk.style.display === 'block' ? pk.innerText.replace(/\s+/g, ' ') : ''; });
    check('Открылось окно заселения: дата выезда, смена, оценка', /Заселение: Арман Свободный/.test(dlg1) && /Дата выезда/.test(dlg1), dlg1.slice(0, 120));
    await e.evaluate((o) => { $('#ar-out').value = o; }, '2027-01-15');
    await e.click('#pk .mf button.p'); await S2(e);
    const st1 = await e.evaluate((id) => { const x = DB.enc.find((y) => y.id == id), p = DB.people.find((q) => q.id === x.pid); return { done: x.done, p: p && { key: p.key, out: p.out, emp: p.emp, comp: p.comp, in: p.in } }; }, r1.id);
    check('После «Заселить»: человек в комнате, запись отмечена, выезд 15.01.2027', st1.done && st1.p && st1.p.key === free.k && st1.p.out === '2027-01-15' && st1.p.emp === '771001', st1);
    const seenIdx = await p.waitForFunction((k) => DB.people.some((x) => x.key === k && x.sur === 'Свободный'), free.k, { timeout: 4000 }).then(() => true).catch(() => false);
    check('Заселение сразу видно во вкладке «Проживание»', seenIdx);
    const seenO = await oe.waitForFunction((id) => DB.enc.some((x) => x.id == id && x.done), r1.id, { timeout: 4000 }).then(() => true).catch(() => false);
    check('…и у второго компьютера в Enclosement (отметка «заселён»)', seenO);
    check('…и в облаке', srv.dump(T + 'people').some((x) => x.sur === 'Свободный' && x.key === free.k));

    section('Enclosement: отмена заселения', camp);
    await e.evaluate((id) => undo(id), r1.id); await S2(e);
    const u1 = await e.evaluate((id) => ({ done: DB.enc.find((x) => x.id == id).done, live: DB.people.some((p) => p.sur === 'Свободный') }), r1.id);
    check('Отмена: человек убран из комнаты, запись снова «не отмечена»', !u1.done && !u1.live, u1);
    await e.waitForTimeout(700);
    check('Отмена дошла до облака', !srv.dump(T + 'people').some((x) => x.sur === 'Свободный' && !x.gone));

    section('Enclosement: полная комната, закреплённая, третьим', camp);
    const full2 = await e.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => DB.people.filter((p) => p.key === k).length === 2 && !DB.assign.some((a) => a.key === k)); const [b, r] = k.split('|'); return { k, b, r }; });
    const r2 = await add({ fn: 'Берик', fu: 'Полный', fb: full2.b, fr: full2.r });
    await e.evaluate((id) => arrive(id), r2.id); await e.waitForTimeout(100);
    const hasDlg2 = await e.evaluate(() => document.getElementById('pk')?.style.display === 'block');
    if (hasDlg2) { await e.click('#pk .mf button:last-child'); await S2(e); }
    const s2 = await e.evaluate(([id, k]) => ({ done: DB.enc.find((x) => x.id == id).done, n: DB.people.filter((p) => p.key === k).length, toast: $('#toast').textContent }), [r2.id, full2.k]);
    check('В занятую (2/2) незакреплённую комнату не заселяет', !s2.done && s2.n === 2, `${s2.toast}; в комнате ${s2.n}`);
    let asg = await e.evaluate(() => { const a = DB.assign.find((a) => a.sur && DB.people.filter((p) => p.key === a.key).length === 2 && !DB.people.some((p) => p.key === a.key && p.sur === a.sur)); if (!a) return null; const [b, r] = a.key.split('|'); return { k: a.key, b, r, name: a.name, sur: a.sur }; });
    if (!asg) asg = await e.evaluate((k) => { DB.assign.push({ id: newId(), key: k, shift: 'A', name: 'Третий', sur: 'Закреплённый' }); localStorage.setItem(CAMP.ls, JSON.stringify(DB)); sbPush(); const [b, r] = k.split('|'); return { k, b, r, name: 'Третий', sur: 'Закреплённый' }; }, full2.k);   // в данных нет — создаём закрепление в полной комнате
    if (asg) {
      const r3 = await add({ fn: asg.name, fu: asg.sur });
      await e.evaluate((id) => arrive(id), r3.id); await e.waitForTimeout(100);
      const ask = await e.evaluate(() => document.getElementById('pk')?.innerText.replace(/\s+/g, ' ') || '');
      check('Закреплённый человек, комната полная: предлагает «заселить третьим» или «в другую комнату»', /третьим/.test(ask) && /В другую комнату/.test(ask), ask.slice(0, 140));
      await e.click('#pk button.b.p'); await e.waitForTimeout(100);
      await e.click('#pk .mf button.p'); await S2(e);
      const s3 = await e.evaluate(([id, k]) => { const x = DB.enc.find((y) => y.id == id), p = DB.people.find((q) => q.id === x.pid); return { done: x.done, third: p && p.third, n: DB.people.filter((q) => q.key === k).length }; }, [r3.id, asg.k]);
      check('Заселён третьим в закреплённую комнату (отметка «третий», в комнате 3)', s3.done && s3.third === true && s3.n === 3, s3);
      await e.evaluate((id) => undo(id), r3.id); await S2(e);
    } else check('Закреплённая полная комната для проверки «третьим» найдена', false, 'в данных нет подходящей', { warn: true });

    section('Enclosement: бронь и ротация при заселении', camp);
    const fb = await e.evaluate(() => { const k = Object.keys(DB.rooms).filter((k) => !DB.people.some((p) => p.key === k) && !DB.assign.some((a) => a.key === k))[3]; const [b, r] = k.split('|'); return { k, b, r }; });
    await e.evaluate(([k, D]) => { DB.book.push({ id: newId(), key: k, name: 'Чужая', sur: 'Бронь', from: D, to: uiAddDays(D, 5) }, { id: newId(), key: k, name: 'Вторая', sur: 'Бронь', from: D, to: uiAddDays(D, 5) }); localStorage.setItem(CAMP.ls, JSON.stringify(DB)); sbPush(); }, [fb.k, D]);
    const r4 = await add({ fn: 'Нурлан', fu: 'Бронированный', fe: '771004', fb: fb.b, fr: fb.r });
    await e.evaluate(() => { (DB.prof = DB.prof || {})['e:771004'] = { rot: '14-14', wk: 'night', name: 'Нурлан', sur: 'Бронированный', emp: '771004' }; localStorage.setItem(CAMP.ls, JSON.stringify(DB)); });
    await e.evaluate((id) => arrive(id), r4.id); await e.waitForTimeout(100);
    const bk = await e.evaluate(() => ({ t: document.getElementById('pk')?.innerText.replace(/\s+/g, ' ') || '', out: $('#ar-out')?.value, ok: document.querySelector('#pk .mf button:last-child')?.textContent.trim() }));
    check('Комната забронирована на эти даты: предупреждение и кнопка «Всё равно заселить»', /забронированы/.test(bk.t) && /Всё равно заселить/.test(bk.ok), bk.ok);
    const expOut = await e.evaluate((D) => uiAddDays(D, uiRotDays('14-14')), D);
    check('Ротация 14/14 запомнена: дата выезда подставлена автоматически (+14 дней)', bk.out === expOut, `${bk.out} (ожидалось ${expOut})`);
    check('В окне видно, что выезд «по ротации 14-14»', /по ротации 14-14/.test(bk.t));
    await e.click('#pk .mf button:last-child'); await S2(e);
    const p4 = await e.evaluate(() => DB.people.find((x) => x.emp === '771004'));
    check('Смена «ночь» из прошлого раза подставлена', p4 && p4.wk === 'night', p4 && p4.wk);
    const own = await e.evaluate(() => { const k = Object.keys(DB.rooms).filter((k) => !DB.people.some((p) => p.key === k) && !DB.assign.some((a) => a.key === k))[5]; DB.book.push({ id: newId(), key: k, name: 'Свой', sur: 'Бронист', from: S.date, to: uiAddDays(S.date, 3) }); localStorage.setItem(CAMP.ls, JSON.stringify(DB)); const [b, r] = k.split('|'); return { k, b, r }; });
    const r5 = await add({ fn: 'Свой', fu: 'Бронист', fb: own.b, fr: own.r });
    await e.evaluate((id) => arrive(id), r5.id); await e.waitForTimeout(100); await e.click('#pk .mf button:last-child'); await S2(e);
    const b5 = await e.evaluate((k) => ({ live: DB.people.some((p) => p.key === k && p.sur === 'Бронист'), book: DB.book.some((x) => x.key === k && x.sur === 'Бронист') }), own.k);
    check('Заселился человек со своей бронью — его бронь снята автоматически', b5.live && !b5.book, b5);

    section('Enclosement: «Уехал» и отмена', camp);
    const res = await e.evaluate(() => { const p = DB.people.find((x) => x.emp && x.name && x.sur && !x.third); return { name: p.name, sur: p.sur, emp: p.emp, key: p.key, id: p.id }; });
    const r6 = await e.evaluate((p) => { openAdd(); $('#ft').value = 'out'; $('#fn').value = p.name; $('#fu').value = p.sur; $('#fe').value = p.emp; addEvM(); return DB.enc[DB.enc.length - 1]; }, res);
    await e.evaluate((id) => depart(id), r6.id); await S2(e);
    const d6 = await e.evaluate(([id, pid]) => { const x = DB.enc.find((y) => y.id == id); return { done: x.done, gone: !DB.people.some((p) => p.id === pid), left: (DB.left || []).some((p) => p.id === pid), room: x.block + '-' + x.room }; }, [r6.id, res.id]);
    check('«Уехал»: человек выселен (по табельному №), в архиве выселенных 10 дней, в записи — его комната', d6.done && d6.gone && d6.left && d6.room === res.key.replace('|', '-'), d6);
    await e.waitForTimeout(700);
    check('Выселение дошло до облака (запись с отметкой «выселен»)', srv.dump(T + 'people').some((x) => x.id === res.id && x.gone));
    await e.evaluate((id) => undo(id), r6.id); await S2(e);
    const u6 = await e.evaluate((pid) => ({ back: DB.people.some((p) => p.id === pid), left: (DB.left || []).some((p) => p.id === pid) }), res.id);
    check('Отмена выселения: человек вернулся в комнату, из архива убран', u6.back && !u6.left, u6);
    const r7 = await e.evaluate(() => { openAdd(); $('#ft').value = 'out'; $('#fn').value = 'Неизвестный'; $('#fu').value = 'Человек'; addEvM(); return DB.enc[DB.enc.length - 1]; });
    await e.evaluate((id) => depart(id), r7.id); await e.waitForTimeout(150);
    check('«Уехал» для того, кого нет в проживании: просто отмечается, с сообщением', (await e.evaluate((id) => DB.enc.find((x) => x.id == id).done, r7.id)) && /не найден/.test(await e.evaluate(() => $('#toast').textContent)));
    const byName = await e.evaluate(() => { const p = DB.people.find((x) => !x.emp && x.name && x.sur && x.name.length > 2 && x.sur.length > 2); return p && { name: p.name, sur: p.sur, id: p.id }; });
    if (byName) {
      const r8 = await e.evaluate((p) => { openAdd(); $('#ft').value = 'out'; $('#fn').value = p.sur.toUpperCase(); $('#fu').value = p.name.toUpperCase(); addEvM(); return DB.enc[DB.enc.length - 1]; }, byName);
      await e.evaluate((id) => depart(id), r8.id); await S2(e);
      check('«Уехал» без табельного №: находит по имени и фамилии (в другом порядке и регистре)', !(await e.evaluate((pid) => DB.people.some((p) => p.id === pid), byName.id)), `${byName.sur} ${byName.name}`);
      await e.evaluate((id) => undo(id), r8.id); await S2(e);
    }

    section('Enclosement: редактирование, удаление, номера', camp);
    const r9 = await add({ fn: 'Редакт', fu: 'Исходный', fm: '10:00' });
    await e.evaluate((id) => editEnc(id), r9.id); await e.waitForTimeout(80);
    await e.fill('#ee_sur', 'Исправленный'); await e.fill('#ee_time', '11:30'); await e.fill('#ee_comp', 'ТОО Правка');
    await e.click('#pk button.b.p'); await S2(e);
    const e9 = await e.evaluate((id) => DB.enc.find((x) => x.id == id), r9.id);
    check('Редактирование: фамилия, время, компания сохранены; номер не изменился', e9.sur === 'Исправленный' && e9.time === '11:30' && e9.comp === 'ТОО Правка' && e9.n === r9.n, `${e9.sur}, ${e9.time}, №${e9.n}`);
    const nums0 = await e.evaluate((D) => DB.enc.filter((x) => x.date === D && x.type === 'in' && !x.del).map((x) => x.id + ':' + x.n).join(), D);
    await e.evaluate((id) => { del(id); }, r1.id); await H.dlg(e, true); await S2(e);
    const nums1 = await e.evaluate((D) => DB.enc.filter((x) => x.date === D && x.type === 'in' && !x.del).map((x) => x.id + ':' + x.n).join(), D);
    check('Удаление: запись скрыта, номера остальных не сдвинулись', nums0.split(',').filter((x) => !x.startsWith(r1.id + ':')).join() === nums1, '');
    check('Удалённая запись не показывается в списке', !(await e.evaluate(() => $('#main').innerText.includes('Свободный'))));
    const r10 = await add({ fn: 'После', fu: 'Удаления' });
    check('Новая запись после удаления получает следующий номер (а не номер удалённой)', r10.n === Math.max(...nums0.split(',').map((x) => +x.split(':')[1])) + 1, `№${r10.n}`);

    section('Enclosement: поиск', camp);
    for (const [q, what] of [['исправл', 'часть фамилии'], ['ispravlen', 'латиницей'], ['771004', 'табельный №'], [fb.b + '-' + fb.r, 'комната «блок-номер»'], ['тоо правка', 'компания']]) {
      await e.fill('#q', q); await e.waitForTimeout(80);
      const n = await e.evaluate(() => document.querySelectorAll('#main table.enc tbody tr:not(:has(td[colspan]))').length);
      check(`Поиск «${q}» (${what}) находит запись`, n >= 1, `${n} строк`);
    }
    await e.fill('#q', ''); await e.waitForTimeout(60);

    section('Enclosement: перевод в другой ВГ и возврат', camp);
    const other = camp === 'permanent' ? 'kerege' : 'permanent';
    const r11 = await add({ fn: 'Переводной', fu: 'Человек', fe: '771011' });
    await e.evaluate((id) => moveCamp(id), r11.id); await e.waitForTimeout(80);
    await e.evaluate(([id, c]) => moveCampGo(id, c), [r11.id, other]); await e.waitForTimeout(400); await S2(e);
    const inOther = srv.dump((other === 'turan' ? '' : other + '_') + 'enc').find((x) => x.emp === '771011');
    const here = await e.evaluate((id) => DB.enc.find((x) => x.id == id), r11.id);
    check(`Перевод в ${other}: запись появилась в Enclosement другого городка с пометкой «откуда»`, !!inOther && inOther.from === camp, inOther && inOther.from);
    check('Не Туран: запись из своего списка ушла', !here, here ? 'осталась' : 'ушла');

    section('Enclosement: справочник компаний', camp);
    await e.evaluate(() => editCompanies()); await e.waitForTimeout(80);
    const ta = await e.$('#pk textarea');
    if (ta) { await ta.fill('ТОО Альфа\nТОО Бета\n\nТОО Альфа'); await e.click('#pk button.b.p'); await S2(e); }
    const cs = await e.evaluate(() => DB.companies);
    check('Справочник компаний: сохранён без пустых строк и повторов', Array.isArray(cs) && cs.includes('ТОО Альфа') && cs.includes('ТОО Бета') && cs.filter((x) => x === 'ТОО Альфа').length === 1 && !cs.includes(''), cs);
    const sc = await oe.waitForFunction(() => (DB.companies || []).includes('ТОО Бета'), null, { timeout: 4000 }).then(() => true).catch(() => false);
    check('Компании видны на другом компьютере', sc);

    section('Enclosement: очистка дня', camp);
    const before = await e.evaluate((D) => DB.enc.filter((x) => x.date === D && !x.del).length, D);
    await e.evaluate(() => { clearDay(); }); const txt = await H.dlg(e, false);
    check('Очистка дня: окно подтверждения с количеством записей', /Будут удалены все записи/.test(txt), txt.slice(0, 120));
    check('«Отмена» — ничего не удалено', (await e.evaluate((D) => DB.enc.filter((x) => x.date === D && !x.del).length, D)) === before);
    await e.evaluate(() => { clearDay(); }); await H.dlg(e, true); await S2(e);
    const after = await e.evaluate((D) => DB.enc.filter((x) => x.date === D).length, D);
    check(`Очистка дня: удалено ${before} записей`, after === 0, `осталось ${after}`);
    const liveStill = await e.evaluate(() => DB.people.some((p) => p.emp === '771004'));
    check('Заселения при очистке дня не отменились (как и предупреждает окно)', liveStill);
    await e.waitForTimeout(700);
    check('Очистка дошла до облака', !srv.dump(T + 'enc').some((x) => x.date === D), srv.dump(T + 'enc').filter((x) => x.date === D).length + ' в облаке');

    section('Enclosement: ошибки JavaScript', camp);
    check('Нет ошибок JavaScript', ![...C.errors, ...O.errors].length, [...C.errors, ...O.errors].slice(0, 5));
    await C.close(); await O.close();
  }
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
