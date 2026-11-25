/* Расчёты «Полного набора». Без DOM: один и тот же файл
   работает в браузере и в тестах. */
(function (root) {
  'use strict';

  const EPS = 1e-9;
  const MAX = 1000000;

  const UNITS = {
    'пачка': ['пачка', 'пачки', 'пачек'],
    'банка': ['банка', 'банки', 'банок'],
    'бутылка': ['бутылка', 'бутылки', 'бутылок'],
    'упаковка': ['упаковка', 'упаковки', 'упаковок'],
    'штука': ['штука', 'штуки', 'штук'],
    'пакет': ['пакет', 'пакета', 'пакетов'],
    'коробка': ['коробка', 'коробки', 'коробок'],
    'тюбик': ['тюбик', 'тюбика', 'тюбиков'],
    'кусок': ['кусок', 'куска', 'кусков'],
  };

  /* Подсказки при добавлении товара: название, единица, примерный
     вес одной единицы в граммах. Всё можно изменить. */
  const IDEAS = [
    ['Мука', 'пачка', 1000], ['Соль', 'пачка', 1000],
    ['Пшено', 'пачка', 800], ['Перловая крупа', 'пачка', 800],
    ['Горох', 'пачка', 800], ['Фасоль', 'банка', 400],
    ['Овощные консервы', 'банка', 400],
    ['Фруктовые консервы', 'банка', 400],
    ['Сгущённое молоко', 'банка', 380],
    ['Молоко длительного хранения', 'пакет', 950],
    ['Сухое молоко', 'пачка', 400], ['Печенье', 'пачка', 300],
    ['Кофе', 'банка', 100], ['Какао', 'пачка', 100], ['Мёд', 'банка', 500],
    ['Варенье', 'банка', 400], ['Сок', 'пакет', 1000],
    ['Суп быстрого приготовления', 'пакет', 70],
    ['Детское питание', 'банка', 200], ['Детская каша', 'коробка', 200],
    ['Мыло', 'кусок', 90], ['Зубная паста', 'тюбик', 100],
    ['Шампунь', 'бутылка', 400], ['Стиральный порошок', 'пачка', 400],
  ];

  /* Пример состава. Настоящий состав наборов фонда нам неизвестен.
     Последние два числа: вес одной единицы (г) и пример подсчёта. */
  const EXAMPLE = [
    ['grechka', 'Гречка', 'пачка', 1, 800, 64],
    ['ris', 'Рис', 'пачка', 1, 800, 41],
    ['makarony', 'Макароны', 'пачка', 2, 400, 96],
    ['hlopya', 'Овсяные хлопья', 'пачка', 1, 400, 28],
    ['maslo', 'Растительное масло', 'бутылка', 1, 830, 19],
    ['tushenka', 'Мясные консервы', 'банка', 2, 325, 52],
    ['ryba', 'Рыбные консервы', 'банка', 1, 240, 33],
    ['chai', 'Чай', 'пачка', 1, 100, 47],
    ['sahar', 'Сахар', 'упаковка', 1, 900, 38],
  ];

  /* Сведения, которые переходят из смены в смену. */
  const INFO = {
    action: 'Корзина доброты', org: '', city: '', place: '', person: '',
    phone: '', volunteers: 0,
  };
  /* Сведения одной смены. */
  const SHIFT = {
    donors: 0, weighed: 0, rejected: 0, notes: '',
    okDate: false, okPack: false, okBanned: false,
  };
  const JOURNAL_MAX = 400;

  function defaults() {
    return {
      v: 1,
      products: EXAMPLE.map(([id, name, unit, per, weight]) =>
        ({ id, name, unit, per, weight, extra: [], byWeight: true })),
      counts: {},
      log: [],
      goal: 0,
      people: 4,
      plan: null,
      packed: 0,
      info: { ...INFO },
      shift: { ...SHIFT },
      journal: [],
      reportTime: '',
      reportedOn: '',
      email: '',
      accent: 'green',
      demo: false,
      exampleSet: true,
    };
  }

  const num = (x, fallback) => {
    const n = typeof x === 'string' ? Number(x.trim().replace(',', '.')) : x;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return fallback;
    return Math.min(n, MAX);
  };
  const int = (x, fallback) => Math.floor(num(x, fallback));
  const exampleWeight = id => {
    const e = EXAMPLE.find(x => x[0] === id);
    return e ? e[4] : 0;
  };

  const str = (x, max) => String(x === undefined || x === null ? '' : x)
    .slice(0, max);

  const cleanInfo = (raw, oldPlace) => {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      action: r.action === undefined ? INFO.action : str(r.action, 80),
      org: str(r.org, 120),
      city: str(r.city, 60),
      place: str(r.place === undefined ? oldPlace : r.place, 120),
      person: str(r.person, 80),
      phone: str(r.phone, 40),
      volunteers: int(r.volunteers, 0),
    };
  };
  const cleanShift = raw => {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      donors: int(r.donors, 0),
      weighed: num(r.weighed, 0),
      rejected: int(r.rejected, 0),
      notes: str(r.notes, 1500),
      okDate: r.okDate === true,
      okPack: r.okPack === true,
      okBanned: r.okBanned === true,
    };
  };
  const isDate = d => typeof d === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d);
  const isTime = t => typeof t === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

  const cleanEntry = e => {
    if (!e || typeof e.id !== 'string' || !isDate(e.date) ||
        !Array.isArray(e.products)) return null;
    return {
      id: e.id,
      date: e.date,
      time: isTime(e.time) ? e.time : '',
      info: cleanInfo(e.info),
      shift: cleanShift(e.shift),
      packed: int(e.packed, 0),
      demo: e.demo === true,
      products: e.products.filter(p => p && typeof p === 'object').map(p => {
        const weight = num(p.weight, 0);
        const list = Array.isArray(p.sizes) && p.sizes.length
          ? p.sizes.filter(x => x && typeof x === 'object')
            .slice(0, SIZES_MAX + 1)
            .map(x => ({ weight: num(x.weight, 0), count: int(x.count, 0) }))
          : [{ weight, count: int(p.count, 0) }];
        return {
          name: str(p.name || 'Продукт', 60),
          unit: Object.hasOwn(UNITS, p.unit) ? p.unit : 'штука',
          per: num(p.per, 0),
          weight,
          byWeight: p.byWeight !== false,
          sizes: list,
          count: list.reduce((a, x) => a + x.count, 0),
        };
      }),
    };
  };

  const SIZES_MAX = 8;

  /* Дополнительные фасовки товара: [{ k, weight }]. */
  const cleanExtra = (raw, main) => {
    const seenKey = new Set();
    const seenWeight = new Set([main]);
    const out = [];
    for (const x of Array.isArray(raw) ? raw : []) {
      if (!x || typeof x.k !== 'string' || !/^[\w-]{1,40}$/.test(x.k)) {
        continue;
      }
      const weight = num(x.weight, 0);
      if (!weight || seenKey.has(x.k) || seenWeight.has(weight)) continue;
      seenKey.add(x.k);
      seenWeight.add(weight);
      out.push({ k: x.k, weight });
      if (out.length === SIZES_MAX) break;
    }
    return out;
  };

  /* Все фасовки товара, основная первой. Подсчёт ведётся по ключу. */
  const sizes = p => [
    { key: p.id, weight: p.weight || 0 },
    ...(p.extra || []).map(x => ({ key: p.id + '~' + x.k, weight: x.weight })),
  ];

  /* Приводит сохранённые данные к правильному виду. */
  function normalize(raw) {
    const base = defaults();
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.products)) {
      return base;
    }
    const seen = new Set();
    const products = [];
    for (const p of raw.products) {
      if (!p || typeof p.id !== 'string' || seen.has(p.id)) continue;
      seen.add(p.id);
      const weight = num(p.weight, exampleWeight(p.id));
      products.push({
        id: p.id,
        name: String(p.name || 'Продукт').slice(0, 60),
        unit: Object.hasOwn(UNITS, p.unit) ? p.unit : 'штука',
        per: num(p.per, 0),
        weight,
        extra: cleanExtra(p.extra, weight),
        byWeight: p.byWeight !== false,
      });
    }
    const counts = {};
    const keys = new Set();
    for (const p of products) {
      for (const size of sizes(p)) {
        keys.add(size.key);
        const c = int(raw.counts && raw.counts[size.key], 0);
        if (c > 0) counts[size.key] = c;
      }
    }
    const log = (Array.isArray(raw.log) ? raw.log : [])
      .filter(e => e && keys.has(e.id) && Number.isInteger(e.d))
      .slice(-500);
    return {
      v: 1,
      products,
      counts,
      log,
      goal: int(raw.goal, 0),
      people: Math.min(99, Math.max(1, int(raw.people, base.people))),
      plan: raw.plan === null || raw.plan === undefined
        ? null : int(raw.plan, 0),
      packed: int(raw.packed, 0),
      info: cleanInfo(raw.info, raw.place),
      shift: cleanShift(raw.shift),
      journal: (Array.isArray(raw.journal) ? raw.journal : [])
        .map(cleanEntry).filter(Boolean).slice(-JOURNAL_MAX),
      reportTime: isTime(raw.reportTime) ? raw.reportTime : '',
      reportedOn: isDate(raw.reportedOn) ? raw.reportedOn : '',
      email: str(raw.email, 120),
      accent: typeof raw.accent === 'string' ? raw.accent : 'green',
      demo: raw.demo === true,
      exampleSet: raw.exampleSet === true,
    };
  }

  const active = products => products.filter(p => p.per > 0);
  const have = (counts, id) => counts[id] || 0;
  /* Сколько единиц товара собрано во всех фасовках. */
  const stock = (p, counts) =>
    sizes(p).reduce((a, x) => a + have(counts, x.key), 0);
  const grams = (p, counts) =>
    sizes(p).reduce((a, x) => a + have(counts, x.key) * x.weight, 0);

  /* Набор считается по весу, когда фасовок несколько, их вес известен
     и в набор кладётся целое число основных упаковок. */
  const byGrams = p => p.byWeight !== false && p.weight > 0 &&
    (p.extra || []).length > 0 && Number.isInteger(p.per) && p.per >= 1;

  /* Складывает наборы из целых пачек разного веса: в каждом наборе
     не меньше нужных граммов. Пачки не делятся, поэтому результат
     всегда выполним. */
  function pack(p, counts, limit, added) {
    const target = p.per * p.weight;
    const list = sizes(p)
      .map(x => ({
        w: x.weight,
        n: have(counts, x.key) + (x.key === p.id ? added || 0 : 0),
      }))
      .filter(x => x.w > 0)
      .sort((a, b) => b.w - a.w);
    let sets = 0;
    let used = 0;
    while (sets < limit) {
      const take = list.map(() => 0);
      let need = target;
      list.forEach((x, i) => {
        take[i] = Math.min(x.n, Math.floor(need / x.w + EPS));
        need -= take[i] * x.w;
      });
      /* Добираем остаток самыми мелкими из оставшихся. */
      while (need > EPS) {
        let best = -1;
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].n <= take[i]) continue;
          if (list[i].w >= need - EPS) { best = i; break; }
          if (best < 0 || list[i].w > list[best].w) best = i;
        }
        if (best < 0) break;
        take[best]++;
        need -= list[best].w;
      }
      if (need > EPS) break;
      /* Убираем лишнее, если набор и без него полный. */
      take.forEach((t, i) => {
        while (take[i] > 0 && -need >= list[i].w - EPS) {
          take[i]--;
          need += list[i].w;
        }
      });
      let k = limit - sets;
      take.forEach((t, i) => {
        if (t) k = Math.min(k, Math.floor(list[i].n / t));
      });
      if (!(k >= 1)) break;
      take.forEach((t, i) => {
        list[i].n -= t * k;
        used += t * k;
      });
      sets += k;
    }
    return { sets, used };
  }

  const level = (p, counts) => byGrams(p)
    ? grams(p, counts) / (p.per * p.weight)
    : stock(p, counts) / p.per;
  const whole = (p, counts) => byGrams(p)
    ? pack(p, counts, Infinity).sets
    : Math.floor(stock(p, counts) / p.per + EPS);

  /* Сколько полных наборов выходит и что их ограничивает. */
  function setsPossible(products, counts) {
    const list = active(products);
    if (!list.length) return { sets: 0, limiting: [] };
    const each = list.map(p => whole(p, counts));
    const sets = Math.min(...each);
    const limiting = list.filter((p, i) => each[i] === sets).map(p => p.id);
    return { sets, limiting };
  }

  /* Сколько основных упаковок добавить, чтобы вышло target наборов. */
  function lacking(p, counts, target) {
    if (!byGrams(p)) {
      return Math.max(0, Math.ceil(p.per * target - stock(p, counts) - EPS));
    }
    const enough = n => pack(p, counts, target, n).sets >= target;
    let low = 0;
    let high = p.per * target;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (enough(mid)) high = mid;
      else low = mid + 1;
    }
    return low;
  }

  /* Что и сколько докупить, чтобы вышло target наборов. */
  function shoppingFor(products, counts, target) {
    return active(products)
      .map(p => ({ id: p.id, need: lacking(p, counts, target) }))
      .filter(x => x.need > 0);
  }

  /* Ближайший выгодный шаг: подтянуть самые отстающие продукты
     до следующего за ними. Если отстающих нет — шаг в 10 наборов. */
  function nextStep(products, counts) {
    const list = active(products);
    if (!list.length) return null;
    const { sets } = setsPossible(products, counts);
    const higher = list.map(p => whole(p, counts)).filter(l => l > sets);
    const target = higher.length ? Math.min(...higher) : sets + 10;
    return {
      target,
      gain: target - sets,
      items: shoppingFor(products, counts, target),
    };
  }

  /* Сколько единиц останется сверх полных наборов. */
  function remainders(products, counts, sets) {
    return products
      .map(p => {
        const used = byGrams(p)
          ? pack(p, counts, sets).used : p.per * sets;
        return {
          id: p.id,
          left: Math.round((stock(p, counts) - used) * 100) / 100,
        };
      })
      .filter(x => x.left > 0);
  }

  /* Что показывать покупателям на табло. */
  function boardStatus(products, counts, goal) {
    const list = active(products);
    const empty = { need: [], enough: [] };
    if (!list.length) return { mode: 'noset', ...empty };
    if (list.every(p => stock(p, counts) === 0)) {
      return { mode: 'start', need: list.map(p => p.id), enough: [] };
    }
    const rows = list.map(p => ({ id: p.id, lv: level(p, counts) }));
    const reached = r => goal > 0 && r.lv >= goal - EPS;
    const open = rows.filter(r => !reached(r));
    if (!open.length) {
      return { mode: 'done', need: [], enough: rows.map(r => r.id) };
    }
    const all = rows.map(r => r.lv);
    const avg = all.reduce((a, b) => a + b, 0) / all.length;
    const min = Math.min(...open.map(r => r.lv));
    if (Math.max(...all) - Math.min(...all) < EPS) {
      return { mode: 'even', need: open.slice(0, 3).map(r => r.id), enough: [] };
    }
    /* Самые отстающие называются все, остальные добираются до трёх. */
    const last = open.filter(r => r.lv - min < EPS);
    const low = open
      .filter(r => r.lv - min >= EPS && r.lv < avg * 0.75)
      .sort((a, b) => a.lv - b.lv)
      .slice(0, Math.max(0, 3 - last.length));
    const need = [...last, ...low].map(r => r.id);
    const enough = rows
      .filter(r => !need.includes(r.id))
      .filter(r => reached(r) || r.lv > avg * 1.25)
      .sort((a, b) => b.lv - a.lv)
      .slice(0, 4)
      .map(r => r.id);
    return { mode: 'normal', need, enough };
  }

  /* Порядок строк на столе: сначала то, что очень нужно. */
  function tableOrder(products, counts, goal) {
    const b = boardStatus(products, counts, goal);
    const first = b.mode === 'normal' ? b.need : [];
    return [
      ...first,
      ...products.map(p => p.id).filter(id => !first.includes(id)),
    ];
  }

  /* Новый товар. Повтор по названию не заводится. */
  function addProduct(state, data, id) {
    const name = String(data.name || '').trim().slice(0, 60);
    if (!name) return { error: 'empty' };
    const key = s => s.toLowerCase().replace(/ё/g, 'е');
    const same = state.products.find(p => key(p.name) === key(name));
    if (same) return { error: 'duplicate', id: same.id };
    state.products.push({
      id,
      name,
      unit: Object.hasOwn(UNITS, data.unit) ? data.unit : 'штука',
      per: num(data.per, 1),
      weight: num(data.weight, 0),
      extra: [],
      byWeight: true,
    });
    const count = int(data.count, 0);
    if (count > 0) add(state, id, count, data.time);
    return { id };
  }

  /* Ещё одна фасовка того же товара. */
  function addSize(p, value, k) {
    const weight = num(value, 0);
    if (!weight) return { error: 'empty' };
    if (sizes(p).some(x => x.weight === weight)) {
      return { error: 'duplicate' };
    }
    p.extra = p.extra || [];
    if (p.extra.length >= SIZES_MAX) return { error: 'many' };
    p.extra.push({ k, weight });
    return { key: p.id + '~' + k };
  }

  function removeSize(state, p, k) {
    const key = p.id + '~' + k;
    p.extra = p.extra.filter(x => x.k !== k);
    delete state.counts[key];
    state.log = state.log.filter(e => e.id !== key);
  }

  function removeProduct(state, p) {
    const keys = new Set(sizes(p).map(x => x.key));
    state.products = state.products.filter(x => x !== p);
    for (const key of keys) delete state.counts[key];
    state.log = state.log.filter(e => !keys.has(e.id));
  }

  /* Делит линию фасовки на станции: порядок продуктов сохраняется,
     самая загруженная станция получается как можно легче. */
  function stations(products, people) {
    const list = active(products);
    if (!list.length) return { stations: [], helpers: people };
    const n = list.length;
    const k = Math.min(Math.max(1, people), n);
    const sum = [0];
    for (const p of list) sum.push(sum[sum.length - 1] + p.per);
    const best = Array.from({ length: k + 1 }, () => Array(n + 1).fill(null));
    best[0][0] = { max: 0, sq: 0, from: 0 };
    for (let s = 1; s <= k; s++) {
      for (let i = s; i <= n; i++) {
        for (let j = s - 1; j < i; j++) {
          const prev = best[s - 1][j];
          if (!prev) continue;
          const w = sum[i] - sum[j];
          const max = Math.max(prev.max, w);
          const sq = prev.sq + w * w;
          const cur = best[s][i];
          if (!cur || max < cur.max - EPS ||
              (max < cur.max + EPS && sq < cur.sq)) {
            best[s][i] = { max, sq, from: j };
          }
        }
      }
    }
    const out = [];
    for (let s = k, i = n; s > 0; s--) {
      const j = best[s][i].from;
      out.unshift(list.slice(j, i).map(p => p.id));
      i = j;
    }
    return { stations: out, helpers: Math.max(0, people - k) };
  }

  function add(state, id, d, time) {
    const old = have(state.counts, id);
    const value = Math.min(MAX, Math.max(0, old + d));
    if (value === old) return false;
    state.counts[id] = value;
    state.log.push({ id, d: value - old, t: time || 0 });
    if (state.log.length > 500) state.log.shift();
    return true;
  }

  function undo(state) {
    const e = state.log.pop();
    if (!e) return null;
    state.counts[e.id] = Math.max(0, have(state.counts, e.id) - e.d);
    return e;
  }

  const total = state =>
    state.products.reduce((a, p) => a + stock(p, state.counts), 0);

  function plural(n, forms) {
    if (!Number.isInteger(n)) return forms[1];
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b === 1) return forms[0];
    if (b > 1 && b < 5) return forms[1];
    return forms[2];
  }

  const fmt = n => String(Math.round(n * 100) / 100).replace('.', ',');
  const units = (n, unit) => fmt(n) + ' ' + plural(n, UNITS[unit]);
  const setsText = n => n + ' ' + plural(n, ['набор', 'набора', 'наборов']);

  /* ---------- смены и отчёты ---------- */

  const key = (name, unit) =>
    name.toLowerCase().replace(/ё/g, 'е').trim() + '|' + unit;

  const hasData = state => total(state) > 0 || state.packed > 0;

  /* Снимок текущей смены. */
  function snapshot(state, date, time, id) {
    return {
      id,
      date,
      time: time || '',
      info: { ...state.info },
      shift: { ...state.shift },
      packed: state.packed,
      demo: state.demo,
      products: state.products
        .filter(p => p.per > 0 || stock(p, state.counts) > 0)
        .map(p => ({
          name: p.name, unit: p.unit, per: p.per, weight: p.weight,
          byWeight: p.byWeight !== false,
          sizes: sizes(p).map(x => ({
            weight: x.weight, count: have(state.counts, x.key),
          })),
          count: stock(p, state.counts),
        })),
    };
  }

  /* Смена уходит в журнал, подсчёт начинается заново. */
  function closeShift(state, date, time, id) {
    if (!hasData(state)) return null;
    const entry = snapshot(state, date, time, id);
    state.journal.push(entry);
    if (state.journal.length > JOURNAL_MAX) state.journal.shift();
    state.counts = {};
    state.log = [];
    state.packed = 0;
    state.plan = null;
    state.shift = { ...SHIFT };
    return entry;
  }

  /* Возвращает последнюю закрытую смену, пока новая пуста. */
  function reopenShift(state) {
    if (hasData(state) || !state.journal.length) return false;
    const e = state.journal.pop();
    e.products.forEach((item, i) => {
      let p = state.products.find(
        x => key(x.name, x.unit) === key(item.name, item.unit));
      if (!p) {
        if (!item.count) return;
        p = {
          id: e.id + '-' + i, name: item.name, unit: item.unit,
          per: item.per, weight: item.weight, extra: [],
          byWeight: item.byWeight,
        };
        state.products.push(p);
      }
      item.sizes.forEach((x, n) => {
        if (!x.count) return;
        let at = sizes(p).find(z => z.weight === x.weight);
        if (!at) {
          const res = addSize(p, x.weight, 'r' + e.id + n);
          at = { key: res.key || p.id };
        }
        state.counts[at.key] = have(state.counts, at.key) + x.count;
      });
    });
    state.packed = e.packed;
    state.shift = { ...e.shift };
    state.info = { ...e.info };
    return true;
  }

  const shiftDate = (iso, days) => {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  /* Какие смены входят в отчёт.
     sel.kind: current, today, week, range, entry. */
  function selectEntries(state, sel, today) {
    const live = snapshot(state, today, '', 'live');
    if (sel.kind === 'current') return [live];
    if (sel.kind === 'entry') {
      return state.journal.filter(e => e.id === sel.id);
    }
    let from = today;
    let to = today;
    if (sel.kind === 'week') from = shiftDate(today, -6);
    if (sel.kind === 'range') {
      from = isDate(sel.from) ? sel.from : today;
      to = isDate(sel.to) ? sel.to : today;
      if (from > to) [from, to] = [to, from];
    }
    const list = state.journal.slice();
    if (hasData(state)) list.push(live);
    return list
      .filter(e => e.date >= from && e.date <= to)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  const itemKg = p =>
    p.sizes.reduce((a, x) => a + x.count * x.weight, 0) / 1000;
  const entryKg = e => e.products.reduce((a, p) => a + itemKg(p), 0);

  const asSet = entries => {
    /* Состав набора берётся из последней смены. */
    const last = entries[entries.length - 1];
    const items = new Map();
    const start = (k, p, per) => items.set(k, {
      name: p.name, unit: p.unit, per, weight: p.weight,
      byWeight: p.byWeight, count: 0, kg: 0, bySize: new Map(),
    });
    for (const p of last ? last.products : []) {
      start(key(p.name, p.unit), p, p.per);
    }
    for (const e of entries) {
      for (const p of e.products) {
        const k = key(p.name, p.unit);
        if (!items.has(k)) start(k, p, 0);
        const it = items.get(k);
        it.count += p.count;
        it.kg += itemKg(p);
        for (const x of p.sizes) {
          it.bySize.set(x.weight, (it.bySize.get(x.weight) || 0) + x.count);
        }
      }
    }
    const counts = {};
    const products = [...items].map(([id, it]) => {
      const extra = [...it.bySize.keys()]
        .filter(w => w !== it.weight)
        .map(w => ({ k: String(w), weight: w }));
      const p = { id, ...it, extra };
      for (const x of sizes(p)) counts[x.key] = it.bySize.get(x.weight) || 0;
      return p;
    });
    return { products, counts };
  };

  /* Разбивка по фасовкам: «800 г — 44, 450 г — 20». */
  const sizeText = list => list
    .map(x => (x.weight ? fmt(x.weight) + ' г' : 'вес не указан') +
      ' — ' + x.count)
    .join(', ');

  const unique = list => [...new Set(list.map(x => x.trim()).filter(Boolean))];

  /* Все цифры отчёта. */
  function report(state, sel, today) {
    const entries = selectEntries(state, sel, today);
    const { products, counts } = asSet(entries);
    const { sets } = setsPossible(products, counts);
    const step = nextStep(products, counts);
    const names = Object.fromEntries(products.map(p => [p.id, p]));
    const sum = f => entries.reduce((a, e) => a + f(e), 0);
    const measured = entries.filter(e => e.shift.weighed > 0).length;
    const last = entries[entries.length - 1];
    const rows = products
      .filter(p => p.count > 0 || p.per > 0)
      .map(p => {
        const got = sizes(p)
          .map(x => ({ weight: x.weight, count: have(counts, x.key) }))
          .filter(x => x.count > 0);
        const spare = remainders([p], counts, sets)[0];
        return {
          name: p.name, unit: p.unit, count: p.count, per: p.per, kg: p.kg,
          left: spare ? spare.left : 0,
          detail: got.length > 1 ||
            (got.length === 1 && got[0].weight !== p.weight)
            ? sizeText(got) : '',
        };
      });
    const dates = entries.map(e => e.date).sort();
    const single = entries.length === 1;
    const to = dates[dates.length - 1] || today;
    const sameDay = state.journal.filter(e => e.date === to);
    const index = single && last.id !== 'live'
      ? sameDay.findIndex(e => e.id === last.id) + 1
      : sameDay.length + 1;
    return {
      sel: sel.kind,
      number: to.replace(/-/g, '') + (single ? '-' + index : '-П'),
      from: dates[0] || today,
      to,
      shifts: entries.length,
      single,
      info: single ? { ...last.info } : Object.fromEntries(
        Object.keys(INFO).map(k => [
          k, state.info[k] || (last ? last.info[k] : INFO[k]),
        ])),
      places: unique(entries.map(e => e.info.place)),
      cities: unique(entries.map(e => e.info.city)),
      units: sum(e => e.products.reduce((a, p) => a + p.count, 0)),
      kg: sum(e => e.shift.weighed > 0 ? e.shift.weighed : entryKg(e)),
      weight: !entries.length || measured === 0 ? 'calc'
        : measured === entries.length ? 'scales' : 'mixed',
      noWeight: entries.some(e => !e.shift.weighed &&
        e.products.some(p => p.sizes.some(x => x.count > 0 && !x.weight))),
      sets,
      packed: sum(e => e.packed),
      volunteers: sum(e => e.info.volunteers),
      donors: sum(e => e.shift.donors),
      rejected: sum(e => e.shift.rejected),
      checks: ['okDate', 'okPack', 'okBanned'].map(k =>
        entries.length > 0 && entries.every(e => e.shift[k])),
      notes: entries.filter(e => e.shift.notes.trim())
        .map(e => ({ date: e.date, text: e.shift.notes.trim() })),
      rows,
      target: step ? step.target : 0,
      shopping: step ? step.items.map(x => ({
        name: names[x.id].name, unit: names[x.id].unit, need: x.need,
        weight: names[x.id].extra.length ? names[x.id].weight : 0,
      })) : [],
      list: entries.map(e => {
        const one = asSet([e]);
        return {
          date: e.date, time: e.time, place: e.info.place,
          units: e.products.reduce((a, p) => a + p.count, 0),
          kg: e.shift.weighed > 0 ? e.shift.weighed : entryKg(e),
          sets: setsPossible(one.products, one.counts).sets,
          packed: e.packed,
        };
      }),
      demo: entries.some(e => e.demo),
      exampleSet: state.exampleSet,
    };
  }

  const CHECKS = [
    'Сроки годности не истекли',
    'Упаковка целая',
    'Скоропортящееся, алкоголь и табак не принимались',
  ];

  const ruDate = iso => iso.split('-').reverse().join('.');
  const periodText = r => r.from === r.to
    ? ruDate(r.from) : ruDate(r.from) + ' — ' + ruDate(r.to);
  const kgText = n => String(Math.round(n * 10) / 10).replace('.', ',');
  const weightNote = r => {
    const base = r.weight === 'scales' ? 'по весам'
      : r.weight === 'mixed' ? 'часть по весам, часть расчётом'
        : 'расчётный, по весу упаковок';
    return base + (r.noWeight ? '; у части товаров вес не указан' : '');
  };

  const needText = x => units(x.need, x.unit) +
    (x.weight ? ' по ' + fmt(x.weight) + ' г' : '');

  /* Короткий текст для сообщения или письма. */
  function reportText(r) {
    const lines = [];
    if (r.demo) lines.push('ПРИМЕР ДАННЫХ — не настоящий сбор');
    lines.push('Отчёт о сборе продуктов № ' + r.number);
    if (r.info.action) lines.push('Акция: ' + r.info.action);
    lines.push((r.from === r.to ? 'Дата: ' : 'Период: ') + periodText(r));
    if (r.info.org) lines.push('Получатель: ' + r.info.org);
    if (r.cities.length) lines.push('Город: ' + r.cities.join(', '));
    if (r.places.length) lines.push('Место сбора: ' + r.places.join('; '));
    if (!r.single) lines.push('Смен в отчёте: ' + r.shifts);
    lines.push('');
    lines.push('Вес: ≈ ' + kgText(r.kg) + ' кг (' + weightNote(r) + ')');
    lines.push('Единиц продуктов: ' + r.units);
    lines.push('Полных наборов можно собрать: ' + r.sets);
    lines.push('Упаковано коробок: ' + r.packed);
    if (r.volunteers) {
      lines.push((r.single ? 'Волонтёров: ' : 'Выходов волонтёров: ') +
        r.volunteers);
    }
    if (r.donors) lines.push('Покупателей поделились: ' + r.donors);
    if (r.rejected) lines.push('Не принято (брак, срок): ' + r.rejected);
    const got = r.rows.filter(x => x.count > 0);
    if (got.length) {
      lines.push('', 'Собрано:');
      for (const x of got) {
        lines.push('• ' + x.name + ' — ' + units(x.count, x.unit) +
          (x.detail ? ' (' + x.detail + ')' : ''));
      }
    }
    if (r.shopping.length) {
      lines.push('', 'Чтобы набралось ' + setsText(r.target) + ', нужно:');
      for (const x of r.shopping) {
        lines.push('• ' + x.name + ' — ' + needText(x));
      }
    }
    if (r.notes.length) {
      lines.push('', 'Комментарии:');
      for (const n of r.notes) {
        lines.push((r.single ? '' : ruDate(n.date) + ': ') + n.text);
      }
    }
    if (r.info.person) {
      lines.push('', 'Ответственный: ' + r.info.person +
        (r.info.phone ? ', ' + r.info.phone : ''));
    }
    if (r.exampleSet) {
      lines.push('', 'Наборы посчитаны по примерному составу.');
    }
    return lines.join('\n');
  }

  /* Таблица для Excel: точка с запятой, формулы обезврежены. */
  function csv(r) {
    const cell = v => {
      let s = String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const rows = [
      ['Отчёт о сборе продуктов', r.number],
      ['Период', periodText(r)],
      ['Место сбора', r.places.join('; ')],
    ];
    if (r.demo) rows.push(['ПРИМЕР ДАННЫХ', 'не настоящий сбор']);
    rows.push([], ['Товар', 'Единица', 'В одном наборе', 'Собрано',
      'Вес, кг', 'Сверх полных наборов', 'По весу упаковок']);
    for (const x of r.rows) {
      rows.push([x.name, x.unit, fmt(x.per), x.count, fmt(x.kg), fmt(x.left),
        x.detail]);
    }
    rows.push(['Итого', '', '', r.units, kgText(r.kg), '', '']);
    rows.push([], ['Дата', 'Место', 'Единиц', 'Вес, кг', 'Наборов',
      'Коробок']);
    for (const s of r.list) {
      rows.push([ruDate(s.date), s.place, s.units, kgText(s.kg), s.sets,
        s.packed]);
    }
    return rows.map(x => x.map(cell).join(';')).join('\r\n') + '\r\n';
  }

  /* Ежедневное напоминание для календаря телефона или компьютера. */
  function calendar(time, today) {
    if (!isTime(time)) return '';
    const start = today.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Polnyi nabor//RU',
      'BEGIN:VEVENT', 'UID:otchet-' + start + '@polnyi-nabor',
      'DTSTAMP:' + start + 'Z', 'DTSTART:' + start, 'DURATION:PT15M',
      'RRULE:FREQ=DAILY', 'SUMMARY:Отчёт о сборе продуктов',
      'DESCRIPTION:Откройте «Полный набор»\\, раздел «Отчёт».',
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY',
      'DESCRIPTION:Пора сделать отчёт', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
  }

  const reportDue = (state, time, today) => isTime(state.reportTime) &&
    time >= state.reportTime && state.reportedOn !== today && hasData(state);

  /* Заполняет состояние примером данных. */
  function demo(state, today) {
    const d = defaults();
    const info = {
      action: 'Корзина доброты', org: 'Пример: банк еды',
      city: 'Санкт-Петербург', place: 'Пример: магазин у метро',
      person: 'Пример: Имя Фамилия', phone: '', volunteers: 3,
    };
    d.products[0].extra = [{ k: 'm', weight: 450 }];
    const out = {
      ...d,
      accent: state.accent,
      counts: {
        ...Object.fromEntries(EXAMPLE.map(e => [e[0], e[5]])),
        grechka: 48, 'grechka~m': 16,
      },
      goal: 40,
      packed: 12,
      people: 5,
      info,
      shift: {
        donors: 57, weighed: 0, rejected: 2,
        notes: 'Пример комментария: к вечеру закончились коробки.',
        okDate: true, okPack: true, okBanned: true,
      },
      demo: true,
    };
    const now = isDate(today) ? today : '2026-11-25';
    out.journal = [[-2, 0.7, 41, 9], [-1, 0.85, 49, 15]].map(
      ([days, part, donors, packed]) => ({
        ...snapshot(out, shiftDate(now, days), '19:00', 'demo' + days),
        packed,
        shift: { ...out.shift, donors, notes: '' },
        products: d.products.map((p, i) => {
          const count = Math.round(EXAMPLE[i][5] * part);
          return {
            name: p.name, unit: p.unit, per: p.per, weight: p.weight,
            byWeight: true, sizes: [{ weight: p.weight, count }], count,
          };
        }),
      }));
    return out;
  }

  const api = {
    UNITS, IDEAS, tableOrder, addProduct, defaults, normalize, num, active, setsPossible, shoppingFor,
    nextStep, remainders, boardStatus, stations, add, undo, total, plural,
    fmt, units, setsText, csv, reportText, demo, hasData, snapshot,
    closeShift, reopenShift, selectEntries, report, calendar, reportDue,
    ruDate, periodText, kgText, weightNote, CHECKS, shiftDate, sizes, stock,
    grams, byGrams, pack, whole, addSize, removeSize, removeProduct,
    needText, sizeText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
