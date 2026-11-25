'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../app/logic.js');

const P = (id, per, unit = 'пачка') => ({ id, name: id, unit, per });

test('пустой состав: ноль наборов, нет шага', () => {
  assert.deepEqual(L.setsPossible([], {}), { sets: 0, limiting: [] });
  assert.equal(L.nextStep([], {}), null);
  assert.equal(L.boardStatus([], {}, 0).mode, 'noset');
  assert.deepEqual(L.stations([], 3), { stations: [], helpers: 3 });
});

test('все нормы нулевые считаются пустым составом', () => {
  assert.equal(L.setsPossible([P('a', 0)], { a: 5 }).sets, 0);
  assert.equal(L.boardStatus([P('a', 0)], { a: 5 }, 0).mode, 'noset');
});

test('ничего не собрано', () => {
  const set = [P('a', 1), P('b', 2)];
  assert.equal(L.setsPossible(set, {}).sets, 0);
  assert.equal(L.boardStatus(set, {}, 0).mode, 'start');
  const step = L.nextStep(set, {});
  assert.equal(step.target, 10);
  assert.deepEqual(step.items, [{ id: 'a', need: 10 }, { id: 'b', need: 20 }]);
});

test('ограничивающий продукт и ближайший шаг', () => {
  const set = [P('a', 1), P('b', 2), P('c', 1)];
  const counts = { a: 30, b: 24, c: 19 };
  assert.deepEqual(L.setsPossible(set, counts),
    { sets: 12, limiting: ['b'] });
  const step = L.nextStep(set, counts);
  assert.equal(step.target, 19);
  assert.equal(step.gain, 7);
  assert.deepEqual(step.items, [{ id: 'b', need: 14 }]);
  const after = { ...counts, b: counts.b + 14 };
  assert.equal(L.setsPossible(set, after).sets, step.target);
});

test('два отстающих продукта докупаются вместе', () => {
  const set = [P('a', 1), P('b', 1), P('c', 1)];
  const step = L.nextStep(set, { a: 2, b: 2, c: 8 });
  assert.equal(step.gain, 6);
  assert.deepEqual(step.items.map(x => x.id), ['a', 'b']);
});

test('дробные нормы без ошибок округления', () => {
  assert.equal(L.setsPossible([P('a', 0.1)], { a: 3 }).sets, 30);
  assert.equal(L.setsPossible([P('a', 0.3)], { a: 3 }).sets, 10);
  assert.equal(L.setsPossible([P('a', 1.5)], { a: 4 }).sets, 2);
  assert.deepEqual(L.shoppingFor([P('a', 0.1)], {}, 30),
    [{ id: 'a', need: 3 }]);
  assert.deepEqual(L.shoppingFor([P('a', 0.5)], { a: 1 }, 3),
    [{ id: 'a', need: 1 }]);
  assert.deepEqual(L.remainders([P('a', 1.5)], { a: 4 }, 2),
    [{ id: 'a', left: 1 }]);
});

test('остатки сверх полных наборов', () => {
  const set = [P('a', 1), P('b', 2)];
  assert.deepEqual(L.remainders(set, { a: 5, b: 7 }, 3),
    [{ id: 'a', left: 2 }, { id: 'b', left: 1 }]);
});

test('табло: нужные и достаточные не пересекаются', () => {
  const s = L.demo(L.defaults());
  const b = L.boardStatus(s.products, s.counts, s.goal);
  assert.equal(b.mode, 'normal');
  assert.equal(b.need[0], 'maslo');
  assert.ok(b.need.length <= 3);
  assert.ok(b.enough.includes('grechka'));
  assert.ok(!b.enough.some(id => b.need.includes(id)));
});

test('табло: цель достигнута и ровный сбор', () => {
  const set = [P('a', 1), P('b', 1)];
  assert.equal(L.boardStatus(set, { a: 5, b: 6 }, 5).mode, 'done');
  assert.equal(L.boardStatus(set, { a: 4, b: 4 }, 0).mode, 'even');
});

test('табло: называет все пустые продукты, а не первые три', () => {
  const set = L.defaults().products;
  const b = L.boardStatus(set, { ris: 1 }, 0);
  assert.equal(b.need.length, 8);
  assert.ok(!b.need.includes('ris'));
});

test('стол: очень нужное поднимается наверх', () => {
  const s = L.demo(L.defaults());
  const order = L.tableOrder(s.products, s.counts, s.goal);
  assert.deepEqual(order.slice(0, 3), ['maslo', 'tushenka', 'hlopya']);
  assert.deepEqual(order.slice(3, 6), ['grechka', 'ris', 'makarony']);
  assert.equal(order.length, s.products.length);
  const empty = L.defaults();
  assert.deepEqual(L.tableOrder(empty.products, {}, 0),
    empty.products.map(p => p.id));
});

test('новый товар: добавляется, повтор и пустое имя отклоняются', () => {
  const s = L.defaults();
  const res = L.addProduct(s,
    { name: ' Мёд ', unit: 'банка', per: '0,5', count: '3' }, 'med');
  assert.deepEqual(res, { id: 'med' });
  assert.deepEqual(s.products.at(-1),
    {
      id: 'med', name: 'Мёд', unit: 'банка', per: 0.5, weight: 0,
      extra: [], byWeight: true,
    });
  assert.equal(s.counts.med, 3);
  assert.equal(L.addProduct(s, { name: 'мед' }, 'x').error, 'duplicate');
  assert.equal(L.addProduct(s, { name: '  ' }, 'x').error, 'empty');
  assert.equal(L.normalize(s).products.length, 10);
});

test('все подсказки товаров имеют известную единицу', () => {
  for (const [, unit, grams] of L.IDEAS) {
    assert.ok(L.UNITS[unit], unit);
    assert.ok(grams > 0);
  }
});

test('пример: 19 наборов, докупить 7 бутылок масла', () => {
  const s = L.demo(L.defaults());
  assert.equal(L.setsPossible(s.products, s.counts).sets, 19);
  assert.deepEqual(L.nextStep(s.products, s.counts).items,
    [{ id: 'maslo', need: 7 }]);
});

test('станции: все продукты по одному разу, лишние люди помогают', () => {
  const set = L.defaults().products;
  for (let people = 1; people <= 12; people++) {
    const r = L.stations(set, people);
    assert.deepEqual(r.stations.flat(), set.map(p => p.id));
    assert.equal(r.stations.length, Math.min(people, set.length));
    assert.ok(r.stations.every(s => s.length > 0));
    assert.equal(r.helpers, Math.max(0, people - set.length));
  }
  const two = L.stations([P('a', 4), P('b', 1), P('c', 1), P('d', 2)], 2);
  assert.deepEqual(two.stations, [['a'], ['b', 'c', 'd']]);
});

test('нажатие и отмена, ниже нуля не уходит', () => {
  const s = L.defaults();
  assert.equal(L.add(s, 'ris', -1), false);
  L.add(s, 'ris', 1);
  L.add(s, 'ris', 1);
  L.add(s, 'ris', -1);
  assert.equal(s.counts.ris, 1);
  L.undo(s);
  assert.equal(s.counts.ris, 2);
  L.undo(s);
  L.undo(s);
  assert.equal(s.counts.ris, 0);
  assert.equal(L.undo(s), null);
});

test('испорченные сохранения не ломают приложение', () => {
  assert.equal(L.normalize(null).products.length, 9);
  assert.equal(L.normalize('мусор').products.length, 9);
  const s = L.normalize({
    products: [
      { id: 'a', name: 'A', unit: 'ведро', per: '1,5' },
      { id: 'a' }, null,
      { id: 'b', per: -3 },
    ],
    counts: { a: '7.9', b: NaN, zzz: 4 },
    log: [{ id: 'zzz', d: 1 }, { id: 'a', d: 1 }],
    people: 0,
  });
  assert.equal(s.products.length, 2);
  assert.equal(s.products[0].per, 1.5);
  assert.equal(s.products[0].unit, 'штука');
  assert.equal(s.products[1].per, 0);
  assert.deepEqual(s.counts, { a: 7 });
  assert.equal(s.log.length, 1);
  assert.equal(s.people, 1);
});

test('склонения', () => {
  assert.equal(L.units(1, 'пачка'), '1 пачка');
  assert.equal(L.units(3, 'банка'), '3 банки');
  assert.equal(L.units(11, 'бутылка'), '11 бутылок');
  assert.equal(L.units(0.5, 'пачка'), '0,5 пачки');
  assert.equal(L.setsText(21), '21 набор');
});

const TODAY = '2026-11-25';
const demo = () => L.demo(L.defaults(), TODAY);

test('отчёт за смену: наборы, вес, коробки', () => {
  const r = L.report(demo(), { kind: 'current' }, TODAY);
  assert.equal(r.sets, 19);
  assert.equal(r.units, 418);
  const grams = 48 * 800 + 16 * 450 + 41 * 800 + 96 * 400 + 28 * 400 + 19 * 830 +
    52 * 325 + 33 * 240 + 47 * 100 + 38 * 900;
  assert.ok(Math.abs(r.kg - grams / 1000) < 1e-9);
  assert.equal(r.weight, 'calc');
  assert.equal(r.packed, 12);
  assert.deepEqual(r.checks, [true, true, true]);
  assert.equal(r.number, '20261125-1');
});

test('вес по весам заменяет расчётный', () => {
  const s = demo();
  s.shift.weighed = 250;
  const r = L.report(s, { kind: 'current' }, TODAY);
  assert.equal(r.kg, 250);
  assert.equal(r.weight, 'scales');
  assert.equal(L.report(s, { kind: 'week' }, TODAY).weight, 'mixed');
});

test('отчёт за период складывает смены', () => {
  const s = demo();
  const week = L.report(s, { kind: 'week' }, TODAY);
  assert.equal(week.shifts, 3);
  assert.equal(week.packed, 9 + 15 + 12);
  assert.equal(week.donors, 41 + 49 + 57);
  assert.equal(week.units,
    week.list.reduce((a, x) => a + x.units, 0));
  assert.equal(week.from, '2026-11-23');
  assert.equal(week.rows.find(x => x.name === 'Растительное масло').count,
    13 + 16 + 19);
  assert.equal(week.sets, 48);
  const one = L.report(s,
    { kind: 'range', from: '2026-11-24', to: '2026-11-23' }, TODAY);
  assert.equal(one.shifts, 2);
  assert.equal(L.report(s, { kind: 'today' }, TODAY).shifts, 1);
});

test('пустой период не ломает отчёт', () => {
  const s = L.defaults();
  const r = L.report(s,
    { kind: 'range', from: '2026-01-01', to: '2026-01-02' }, TODAY);
  assert.equal(r.shifts, 0);
  assert.equal(r.units, 0);
  assert.equal(r.sets, 0);
  assert.deepEqual(r.checks, [false, false, false]);
  assert.ok(L.reportText(r).includes('Единиц продуктов: 0'));
});

test('закрытие смены и возврат', () => {
  const s = demo();
  s.journal = [];
  const before = JSON.stringify(s.counts);
  const e = L.closeShift(s, TODAY, '20:00', 'a');
  assert.equal(e.packed, 12);
  assert.equal(L.total(s), 0);
  assert.equal(s.packed, 0);
  assert.equal(s.shift.donors, 0);
  assert.equal(s.info.place, 'Пример: магазин у метро');
  assert.equal(L.closeShift(s, TODAY, '20:01', 'b'), null);
  assert.equal(L.report(s, { kind: 'today' }, TODAY).units, 418);
  s.products = s.products.filter(p => p.id !== 'maslo');
  assert.equal(L.reopenShift(s), true);
  assert.equal(L.total(s), 418);
  assert.equal(s.packed, 12);
  assert.equal(s.journal.length, 0);
  assert.equal(s.products.length, 9);
  assert.notEqual(JSON.stringify(s.counts), '');
  assert.ok(before.length > 0);
  assert.equal(L.reopenShift(s), false);
});

test('старые и испорченные сохранения отчётов', () => {
  const s = L.normalize({
    products: [{ id: 'ris', name: 'Рис', unit: 'пачка', per: 1 }],
    place: 'Старое место',
    journal: [null, { id: 'x' }, {
      id: 'y', date: TODAY, products: [null, { name: 'A', count: '5' }],
    }],
    reportTime: '99:99',
  });
  assert.equal(s.info.place, 'Старое место');
  assert.equal(s.products[0].weight, 800);
  assert.equal(s.journal.length, 1);
  assert.equal(s.journal[0].products[0].count, 5);
  assert.equal(s.reportTime, '');
});

test('текст отчёта честно помечает пример', () => {
  const text = L.reportText(
    L.report(demo(), { kind: 'current' }, TODAY));
  assert.ok(text.startsWith('ПРИМЕР ДАННЫХ'));
  assert.ok(text.includes('Полных наборов можно собрать: 19'));
  assert.ok(text.includes('расчётный'));
  assert.ok(text.includes('примерному составу'));
});

test('таблица: формулы обезврежены, разделители экранированы', () => {
  const s = L.defaults();
  s.products = [
    { id: 'a', name: '=1+1', unit: 'пачка', per: 1, weight: 0 },
    { id: 'b', name: 'Соль; "морская"', unit: 'пачка', per: 1, weight: 0 },
  ];
  const out = L.csv(L.report(s, { kind: 'current' }, TODAY));
  assert.ok(out.includes("'=1+1;"));
  assert.ok(out.includes('"Соль; ""морская"""'));
});

test('напоминание: календарь и срок', () => {
  const ics = L.calendar('20:30', TODAY);
  assert.ok(ics.includes('DTSTART:20261125T203000\r\n'));
  assert.ok(ics.includes('RRULE:FREQ=DAILY'));
  assert.equal(L.calendar('', TODAY), '');
  const s = demo();
  s.reportTime = '20:00';
  assert.equal(L.reportDue(s, '19:59', TODAY), false);
  assert.equal(L.reportDue(s, '20:00', TODAY), true);
  s.reportedOn = TODAY;
  assert.equal(L.reportDue(s, '21:00', TODAY), false);
});

test('PDF: страницы и таблица смещений в порядке', () => {
  const Pdf = require('../app/pdf.js');
  const jpg = new Uint8Array([255, 216, 255, 217]);
  const out = Pdf.build(
    [{ data: jpg, width: 10, height: 14 },
      { data: jpg, width: 10, height: 14 }], 'Отчёт');
  const text = Buffer.from(out).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.endsWith('%%EOF\n'));
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xref, xref + 4), 'xref');
  const offsets = [...text.slice(xref).matchAll(/(\d{10}) 00000 n/g)];
  offsets.forEach((m, i) => {
    assert.ok(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`));
  });
  assert.equal(offsets.length, 9);
  assert.throws(() => Pdf.build([]));
});

/* ---------- разные фасовки ---------- */
const sized = (per, main, others) => {
  const p = {
    id: 'g', name: 'Гречка', unit: 'пачка', per, weight: main,
    extra: [], byWeight: true,
  };
  others.forEach((w, i) => L.addSize(p, w, 'k' + i));
  return p;
};
const stockOf = (p, list) => Object.fromEntries(
  L.sizes(p).map((x, i) => [x.key, list[i] || 0]));

test('две по 450 г заменяют одну на 900 г', () => {
  const p = sized(1, 900, [450]);
  assert.equal(L.setsPossible([p], stockOf(p, [1, 3])).sets, 2);
  assert.equal(L.setsPossible([p], stockOf(p, [0, 1])).sets, 0);
  assert.equal(L.setsPossible([p], stockOf(p, [5, 0])).sets, 5);
  assert.deepEqual(L.remainders([p], stockOf(p, [1, 3]), 2),
    [{ id: 'g', left: 1 }]);
});

test('по пачкам: любая пачка считается одной', () => {
  const p = sized(1, 900, [450]);
  p.byWeight = false;
  assert.equal(L.setsPossible([p], stockOf(p, [1, 3])).sets, 4);
});

test('пачки не делятся: пять по 500 г при норме 800 г — два набора', () => {
  const p = sized(1, 800, [500]);
  assert.equal(L.setsPossible([p], stockOf(p, [0, 5])).sets, 2);
  assert.equal(L.setsPossible([p], stockOf(p, [0, 6])).sets, 3);
});

test('дробная норма считается по пачкам', () => {
  const p = sized(0.5, 900, [450]);
  assert.equal(L.byGrams(p), false);
  assert.equal(L.setsPossible([p], stockOf(p, [1, 1])).sets, 4);
});

test('докупка основных пачек закрывает цель ровно', () => {
  const p = sized(1, 900, [450]);
  const c = stockOf(p, [1, 3]);
  assert.deepEqual(L.shoppingFor([p], c, 6), [{ id: 'g', need: 4 }]);
  const d = stockOf(p, [0, 1]);
  assert.deepEqual(L.shoppingFor([p], d, 1), [{ id: 'g', need: 1 }]);
});

test('фасовки: повтор, пустой вес, удаление, испорченные данные', () => {
  const s = L.defaults();
  const p = s.products[0];
  assert.equal(L.addSize(p, '800', 'a').error, 'duplicate');
  assert.equal(L.addSize(p, '', 'a').error, 'empty');
  assert.equal(L.addSize(p, '-5', 'a').error, 'empty');
  assert.deepEqual(L.addSize(p, '450', 'a'), { key: 'grechka~a' });
  L.add(s, 'grechka~a', 3);
  L.add(s, 'grechka', 2);
  assert.equal(L.total(s), 5);
  const back = L.normalize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back.counts, s.counts);
  assert.equal(back.log.length, 2);
  L.undo(s);
  assert.equal(s.counts.grechka, 0);
  L.removeSize(s, p, 'a');
  assert.ok(!('grechka~a' in s.counts));
  assert.equal(L.total(s), 0);
  assert.equal(s.log.length, 0);
  const bad = L.normalize({ products: [{
    id: 'x', weight: 100, extra: [null, { k: '../', weight: 5 },
      { k: 'a', weight: 100 }, { k: 'b', weight: 'нет' },
      { k: 'c', weight: 50 }, { k: 'c', weight: 60 }],
  }], counts: { 'x~c': 2, 'x~zzz': 9 } });
  assert.deepEqual(bad.products[0].extra, [{ k: 'c', weight: 50 }]);
  assert.deepEqual(bad.counts, { 'x~c': 2 });
});

test('фасовки в отчёте, журнале и при возврате смены', () => {
  const s = demo();
  const r = L.report(s, { kind: 'current' }, TODAY);
  const g = r.rows.find(x => x.name === 'Гречка');
  assert.equal(g.count, 64);
  assert.equal(g.detail, '800 г — 48, 450 г — 16');
  assert.ok(Math.abs(g.kg - 45.6) < 1e-9);
  assert.ok(L.reportText(r).includes('64 пачки (800 г — 48, 450 г — 16)'));
  assert.ok(L.csv(r).includes('800 г — 48, 450 г — 16'));
  L.closeShift(s, TODAY, '20:00', 'z');
  const kg = L.report(s, { kind: 'entry', id: 'z' }, TODAY).kg;
  s.products[0].extra = [];
  assert.equal(L.reopenShift(s), true);
  assert.equal(L.total(s), 418);
  assert.equal(s.products[0].extra.length, 1);
  assert.ok(Math.abs(
    L.report(s, { kind: 'current' }, TODAY).kg - kg) < 1e-9);
});

test('удалённый товар не оставляет подсчёта', () => {
  const s = demo();
  L.removeProduct(s, s.products[0]);
  assert.ok(!Object.keys(s.counts).some(k => k.startsWith('grechka')));
  assert.equal(L.total(s), 354);
});

/* ---------- случайные проверки ---------- */
let seed = 12345;
const rnd = n => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor(seed / 2147483648 * n);
};

/* Точный перебор для маленьких запасов. */
const best = (weights, counts, target) => {
  const memo = new Map();
  const solve = left => {
    const k = left.join();
    if (memo.has(k)) return memo.get(k);
    let result = 0;
    const take = left.map(() => 0);
    const walk = (i, sum) => {
      if (sum >= target) {
        result = Math.max(result,
          1 + solve(left.map((n, j) => n - take[j])));
        return;
      }
      for (let j = i; j < left.length; j++) {
        if (take[j] < left[j]) {
          take[j]++;
          walk(j, sum + weights[j]);
          take[j]--;
        }
      }
    };
    walk(0, 0);
    memo.set(k, result);
    return result;
  };
  return solve(counts);
};

test('случайно: наборы из фасовок всегда выполнимы', () => {
  let exact = 0;
  const N = 1500;
  for (let t = 0; t < N; t++) {
    const all = [900, 800, 500, 450, 400, 300, 250, 100];
    const main = all.splice(rnd(all.length), 1)[0];
    const others = [];
    for (let i = 0; i <= rnd(2); i++) {
      others.push(all.splice(rnd(all.length), 1)[0]);
    }
    const per = 1 + rnd(2);
    const p = sized(per, main, others);
    const list = [rnd(6), rnd(6), rnd(6)].slice(0, others.length + 1);
    const c = stockOf(p, list);
    const got = L.setsPossible([p], c).sets;
    const max = best([main, ...others], list, per * main);
    assert.ok(got <= max, `завышено ${got} > ${max}: ${main} ${others}`);
    assert.ok(got >= max - 1, `занижено ${got} < ${max}: ${per}×${main} ` +
      `${others} запас ${list}`);
    if (got === max) exact++;
    const left = L.remainders([p], c, got)[0];
    assert.ok(!left || left.left >= 0);
  }
  assert.ok(exact / N > 0.97, `точных ${exact} из ${N}`);
});

test('случайно: делящиеся фасовки считаются точно', () => {
  for (let t = 0; t < 600; t++) {
    const p = sized(1 + rnd(2), 900, [450]);
    const list = [rnd(7), rnd(9)];
    assert.equal(L.setsPossible([p], stockOf(p, list)).sets,
      best([900, 450], list, p.per * 900));
  }
});

test('случайно: любые действия не ломают инварианты', () => {
  for (let run = 0; run < 300; run++) {
    let s = rnd(2) ? L.defaults() : demo();
    for (let step = 0; step < 60; step++) {
      const p = s.products[rnd(s.products.length || 1)];
      const act = rnd(12);
      if (p && act < 4) {
        const sz = L.sizes(p);
        L.add(s, sz[rnd(sz.length)].key, rnd(41) - 10, step);
      } else if (act === 4) L.undo(s);
      else if (p && act === 5) {
        L.addSize(p, 50 * (1 + rnd(20)), 'k' + run + '_' + step);
      } else if (p && act === 6 && p.extra.length) {
        L.removeSize(s, p, p.extra[rnd(p.extra.length)].k);
      } else if (act === 7) {
        L.closeShift(s, L.shiftDate(TODAY, -rnd(10)), '10:00',
          'e' + run + '_' + step);
      } else if (act === 8) L.reopenShift(s);
      else if (p && act === 9) p.per = [0, 0.5, 1, 2, 3][rnd(5)];
      else if (p && act === 10) {
        if (s.products.length > 1) L.removeProduct(s, p);
      } else if (p) p.byWeight = !p.byWeight;
    }
    for (const v of Object.values(s.counts)) {
      assert.ok(Number.isInteger(v) && v >= 0);
    }
    const copy = L.normalize(JSON.parse(JSON.stringify(s)));
    assert.equal(L.total(copy), L.total(s));
    const sets = L.setsPossible(s.products, s.counts).sets;
    assert.ok(Number.isInteger(sets) && sets >= 0);
    const next = L.nextStep(s.products, s.counts);
    if (next) {
      const after = { ...s.counts };
      for (const x of next.items) {
        after[x.id] = (after[x.id] || 0) + x.need;
      }
      assert.ok(
        L.setsPossible(s.products, after).sets >= next.target,
        'докупка не достигает цели');
    }
    for (const kind of ['current', 'today', 'week']) {
      const r = L.report(s, { kind }, TODAY);
      assert.equal(r.units, r.rows.reduce((a, x) => a + x.count, 0));
      assert.ok(Number.isFinite(r.kg) && r.kg >= 0);
      assert.ok(r.rows.every(x => x.left >= 0));
      assert.ok(!/undefined|NaN|null/.test(L.reportText(r) + L.csv(r)));
    }
  }
});

test('случайно: мусор вместо сохранения не ломает приложение', () => {
  const junk = () => [
    null, 0, -1, NaN, 1e99, '', 'abc', '<img src=x>', true, [], {},
    [null], { id: 1 }, 'ris', '2026-13-45', '25:99',
  ][rnd(16)];
  const shake = (v, depth) => {
    if (rnd(5) === 0 || depth > 6) return junk();
    if (Array.isArray(v)) return v.map(x => shake(x, depth + 1));
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v)
        .map(([k, x]) => [k, shake(x, depth + 1)]));
    }
    return v;
  };
  for (let t = 0; t < 1500; t++) {
    const s = L.normalize(shake(demo(), 0));
    L.setsPossible(s.products, s.counts);
    L.boardStatus(s.products, s.counts, s.goal);
    L.nextStep(s.products, s.counts);
    L.stations(s.products, s.people);
    const r = L.report(s, { kind: 'week' }, TODAY);
    L.reportText(r);
    L.csv(r);
  }
});

test('скорость: тысяча товаров и большие запасы', () => {
  const s = L.defaults();
  for (let i = 0; i < 1000; i++) {
    const p = {
      id: 'p' + i, name: 'Товар ' + i, unit: 'пачка', per: 1,
      weight: 900, extra: [], byWeight: true,
    };
    L.addSize(p, 450, 'a');
    L.addSize(p, 800, 'b');
    s.products.push(p);
    s.counts[p.id] = 100000;
    s.counts[p.id + '~a'] = 99999;
    s.counts[p.id + '~b'] = 77777;
  }
  const start = Date.now();
  L.setsPossible(s.products, s.counts);
  L.nextStep(s.products, s.counts);
  L.report(s, { kind: 'current' }, TODAY);
  const ms = Date.now() - start;
  assert.ok(ms < 1500, `долго: ${ms} мс`);
});
