/* Экраны «Полного набора». Все названия выводятся только как текст. */
(function () {
  'use strict';
  const L = window.Logic;
  const KEY = 'polnyi-nabor-v1';
  /* Свои данные на время показа примера. */
  const BACKUP = 'polnyi-nabor-before-demo';
  const ACCENTS = {
    green: ['Зелёный', '#41c476'],
    blue: ['Голубой', '#62aefc'],
    violet: ['Сиреневый', '#ab93ff'],
    pink: ['Розовый', '#f58bc0'],
  };
  const $ = id => document.getElementById(id);

  let storageOk = true;
  let backup = null;
  let state = load();
  let wakeLock = null;

  function readSaved(key) {
    let raw = null;
    try {
      raw = localStorage.getItem(key);
    } catch (e) {
      storageOk = false;
    }
    try {
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function load() {
    return L.normalize(readSaved(KEY));
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      storageOk = true;
    } catch (e) {
      storageOk = false;
    }
  }

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = Boolean(v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : String(c));
    }
    return el;
  }

  const byId = () => Object.fromEntries(state.products.map(p => [p.id, p]));
  const possible = () => L.setsPossible(state.products, state.counts);
  const count = id => state.counts[id] || 0;
  const today = () => new Date().toLocaleDateString('ru-RU');
  const isoToday = () => {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  function change(fn) {
    fn();
    save();
    render();
  }

  /* ---------- общая шапка ---------- */

  function chrome() {
    const accent = (ACCENTS[state.accent] || ACCENTS.green)[1];
    document.documentElement.style.setProperty('--accent', accent);
    $('summary').replaceChildren(
      'Полных наборов: ', h('b', null, possible().sets));
    const notes = [];
    if (state.demo) {
      notes.push('Сейчас показан пример данных, это не настоящий сбор.');
    }
    if (!storageOk) {
      notes.push('Браузер не даёт сохранять данные: после закрытия ' +
        'страницы подсчёт пропадёт.');
    }
    const items = notes.map(t => h('p', { class: 'note' }, t));
    if (L.reportDue(state, clock(), isoToday())) {
      items.unshift(h('p', { class: 'note due' },
        `Отчётное время ${state.reportTime} наступило. `,
        h('a', { href: '#report' }, 'Сделать отчёт')));
    }
    $('notice').replaceChildren(...items);
  }

  /* ---------- добавление товара ---------- */

  function newProductForm(withCount, onDone, onCancel) {
    const error = h('p', { class: 'error', role: 'alert' });
    const unit = h('select', { id: 'new-unit' },
      Object.keys(L.UNITS).map(u => h('option', { value: u }, u)));
    const name = h('input', {
      id: 'new-name', maxlength: 60, list: 'ideas', autocomplete: 'off',
      placeholder: 'Например, мука',
      oninput: () => {
        const typed = name.value.trim().toLowerCase();
        const idea = L.IDEAS.find(i => i[0].toLowerCase() === typed);
        if (idea) {
          unit.value = idea[1];
          weight.value = idea[2];
        }
        error.textContent = '';
      },
    });
    const per = h('input', { id: 'new-per', value: '1', inputmode: 'decimal' });
    const weight = h('input', {
      id: 'new-weight', inputmode: 'numeric', placeholder: 'граммы',
    });
    const got = withCount
      ? h('input', { id: 'new-count', value: '0', inputmode: 'numeric' })
      : null;
    const field = (label, el) => h('label', null, h('span', null, label), el);
    return h('form', {
      id: 'add-form', class: 'panel',
      onsubmit: e => {
        e.preventDefault();
        const res = L.addProduct(state, {
          name: name.value, unit: unit.value, per: per.value,
          weight: weight.value,
          count: got ? got.value : 0, time: Date.now(),
        }, 'p' + Date.now().toString(36) +
          Math.random().toString(36).slice(2, 6));
        if (res.error) {
          error.textContent = res.error === 'empty'
            ? 'Впишите название товара.' : 'Такой товар уже есть в списке.';
          name.focus();
          return;
        }
        save();
        onDone(res.id);
      },
    },
    field('Какой товар', name),
    h('datalist', { id: 'ideas' },
      L.IDEAS.map(i => h('option', { value: i[0] }))),
    h('div', { class: 'form-row' },
      field('Единица', unit),
      field('В один набор', per),
      field('Вес одной, г', weight),
      got ? field('Уже принесли', got) : null),
    error,
    h('div', { class: 'row' },
      h('button', { type: 'submit', class: 'primary', id: 'new-save' },
        'Добавить'),
      h('button', { type: 'button', onclick: onCancel }, 'Отмена')));
  }

  /* Кнопка «Добавить товар», раскрывающаяся в форму. */
  function addBlock(withCount) {
    const done = id => {
      adding = false;
      fresh = id;
      order = null;
      table = null;
      render();
      const row = $('view').querySelector(`[data-id="${id}"]`);
      if (row) row.scrollIntoView({ block: 'center' });
    };
    const toggle = open => {
      adding = open;
      sizing = null;
      table = null;
      render();
      if (open) {
        $('new-name').focus();
        $('add-form').scrollIntoView({ block: 'nearest' });
      }
    };
    return adding
      ? newProductForm(withCount, done, () => toggle(false))
      : h('button', {
        id: 'add-open', class: 'wide', onclick: () => toggle(true),
      }, '+ Добавить товар');
  }

  /* ---------- разные фасовки одного товара ---------- */

  let sizing = null;

  /* Форма «ещё один вес». Если вес товара ещё не указан,
     первое число становится основным. */
  function sizeForm(p) {
    const error = h('p', { class: 'error', role: 'alert' });
    const input = h('input', {
      id: 'size-weight', inputmode: 'numeric', autocomplete: 'off',
      placeholder: p.weight ? 'Другой вес, г' : 'Вес упаковки, г',
      'aria-label': `Вес упаковки в граммах: ${p.name}`,
      oninput: () => { error.textContent = ''; },
    });
    const close = () => {
      sizing = null;
      table = null;
      render();
    };
    return h('form', {
      class: 'size-form', id: 'size-form',
      onsubmit: e => {
        e.preventDefault();
        const value = L.num(input.value, 0);
        if (!p.weight && value) {
          p.extra = p.extra.filter(x => x.weight !== value);
          p.weight = value;
        } else {
          const res = L.addSize(p, value, 'w' + Date.now().toString(36));
          if (res.error) {
            error.textContent = {
              empty: 'Впишите вес в граммах.',
              duplicate: 'Такой вес уже есть.',
              many: 'Слишком много вариантов веса.',
            }[res.error];
            input.focus();
            return;
          }
        }
        save();
        close();
      },
    },
    input,
    h('button', { type: 'submit', class: 'primary', id: 'size-save' },
      'Добавить'),
    h('button', { type: 'button', onclick: close }, 'Отмена'),
    error);
  }

  const sizeButton = p => h('button', {
    type: 'button', class: 'link add-size',
    'aria-label': `Другой вес: ${p.name}`,
    'data-key': `size-${p.id}`,
    onclick: () => {
      sizing = p.id;
      adding = false;
      table = null;
      render();
      $('size-weight').focus();
    },
  }, '+ другой вес');

  const grammes = w => w ? `${L.fmt(w)} г` : 'без веса';

  /* ---------- стол волонтёра ---------- */

  /* Строки переезжают только после паузы, чтобы кнопка
     не убежала из-под пальца. */
  const SETTLE = 2500;
  let table = null;
  let order = null;
  let timer = 0;
  let adding = false;
  let fresh = null;

  const signature = () => JSON.stringify(
    [state.products, state.demo, state.exampleSet, adding, sizing]);

  /* «−», число, «+» для одной фасовки. */
  function counter(key, title) {
    let typed = false;
    const val = h('input', {
      class: 'val', inputmode: 'numeric', enterkeyhint: 'done',
      'aria-label': `Сколько принесли: ${title}`,
      onfocus: () => setTimeout(() => val.select(), 0),
      oninput: () => { typed = true; },
      onkeydown: e => { if (e.key === 'Enter') val.blur(); },
      onchange: () => {
        const text = val.value.trim();
        typed = false;
        if (/^\d+$/.test(text)) {
          change(() => L.add(state, key,
            Number(text) - count(key), Date.now()));
        } else {
          render();
        }
      },
      onblur: () => { typed = false; val.value = count(key); },
    });
    const step = d => change(() => {
      typed = false;
      L.add(state, key, d, Date.now());
      if (d > 0 && navigator.vibrate) navigator.vibrate(15);
    });
    const minus = h('button', {
      class: 'step minus', 'aria-label': `Убрать одну единицу: ${title}`,
      onclick: () => step(-1),
    }, '−');
    const plus = h('button', {
      class: 'step plus primary', 'aria-label': `Добавить: ${title}`,
      onclick: () => step(1),
    }, '+');
    const update = () => {
      if (!typed) val.value = count(key);
      val.classList.toggle('long', String(count(key)).length > 3);
      minus.disabled = count(key) === 0;
    };
    return { nodes: [minus, val, plus], update };
  }

  function itemRow(p) {
    const sub = h('small');
    const list = L.sizes(p);
    const many = list.length > 1;
    const counters = list.map(x => counter(x.key,
      many ? `${p.name}, ${grammes(x.weight)}` : p.name));
    const label = h('div', { class: 'label' },
      h('b', null, p.name), sub, sizing === p.id ? null : sizeButton(p));
    const lines = !many ? counters[0].nodes : list.map((x, i) => {
      const drop = i ? h('button', {
        class: 'link drop-size',
        'aria-label': `Убрать вес ${grammes(x.weight)}: ${p.name}`,
        onclick: () => {
          sizing = null;
          change(() => L.removeSize(state, p, p.extra[i - 1].k));
        },
      }, 'убрать') : null;
      const line = h('div', { class: 'size', 'data-size': x.weight },
        h('span', null, grammes(x.weight), drop), counters[i].nodes);
      line.drop = drop;
      return line;
    });
    const el = h('div', {
      class: many ? 'item group' : 'item', 'data-id': p.id,
    }, label, lines, sizing === p.id ? sizeForm(p) : null);
    const update = low => {
      el.classList.toggle('low', low);
      const norm = L.byGrams(p)
        ? `${L.fmt(p.per * p.weight)} г` : L.units(p.per, p.unit);
      const about = p.per > 0 ? `в набор: ${norm}` : 'не входит в набор';
      sub.textContent = (low ? 'очень нужны' : about) +
        (many ? ` · всего: ${L.stock(p, state.counts)}` : '');
      counters.forEach((c, i) => {
        c.update();
        /* Убрать можно только пустой вариант веса. */
        if (many && lines[i].drop) {
          lines[i].drop.hidden = count(list[i].key) > 0;
        }
      });
    };
    return { el, update };
  }

  function buildTable() {
    const rows = new Map(state.products.map(p => [p.id, itemRow(p)]));
    const info = h('span', { class: 'muted last' });
    const undo = h('button', {
      id: 'undo', onclick: () => change(() => L.undo(state)),
    }, 'Отменить');
    const close = h('button', { id: 'reset', onclick: newShift },
      'Закрыть смену');
    const list = h('div', {
      class: 'items',
      onpointerdown: () => { if (timer) postpone(); },
    });
    const wanted = () =>
      L.tableOrder(state.products, state.counts, state.goal);
    const same = (a, b) => a.length === b.length &&
      a.every((x, i) => x === b[i]);
    const place = () => order.forEach((id, i) => {
      const node = rows.get(id).el;
      if (list.children[i] !== node) {
        list.insertBefore(node, list.children[i] || null);
      }
    });
    function postpone() {
      clearTimeout(timer);
      timer = setTimeout(settle, SETTLE);
    }
    function settle() {
      timer = 0;
      if (!table || current() !== 'table') return;
      const at = document.activeElement;
      if (at && at.tagName === 'INPUT') {
        postpone();
        return;
      }
      const before = new Map([...rows].map(
        ([id, r]) => [id, r.el.getBoundingClientRect()]));
      order = wanted();
      place();
      if (at && at !== document.body && list.contains(at)) {
        at.focus({ preventScroll: true });
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      for (const [id, r] of rows) {
        const now = r.el.getBoundingClientRect();
        const dx = before.get(id).left - now.left;
        const dy = before.get(id).top - now.top;
        if ((dx || dy) && r.el.animate) {
          r.el.animate([
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'none' },
          ], { duration: 450, easing: 'ease-out' });
        }
      }
    }
    function update() {
      const b = L.boardStatus(state.products, state.counts, state.goal);
      const low = new Set(b.mode === 'normal' ? b.need : []);
      for (const [id, r] of rows) r.update(low.has(id));
      const names = byId();
      const last = state.log[state.log.length - 1];
      let what = '';
      if (last) {
        for (const p of Object.values(names)) {
          const x = L.sizes(p).find(s => s.key === last.id);
          if (!x) continue;
          what = ` · последнее: ${p.name}` +
            (p.extra.length ? ` ${grammes(x.weight)}` : '') +
            ` ${last.d > 0 ? '+' : '−'}${Math.abs(last.d)}`;
        }
      }
      info.textContent = `Собрано: ${L.total(state)}${what}`;
      undo.disabled = !state.log.length;
      close.disabled = !L.hasData(state);
      const want = wanted();
      if (!order || order.length !== want.length ||
          !order.every(id => rows.has(id))) {
        order = want;
      }
      place();
      clearTimeout(timer);
      timer = 0;
      if (!same(order, want)) postpone();
    }
    const nodes = [
      h('div', { class: 'row toolbar' }, info, undo),
      state.products.length
        ? list
        : h('p', null, 'В списке пока нет товаров.'),
      addBlock(true),
      state.exampleSet ? h('p', { class: 'note' },
        'Состав набора — пример: настоящий состав фонда нам неизвестен. ' +
        'Изменить его можно в разделе «Набор».') : null,
      h('div', { class: 'row toolbar' }, state.demo
        ? h('button', { id: 'undemo', class: 'primary', onclick: leaveDemo },
          'Убрать пример')
        : [
          h('button', { id: 'demo', onclick: loadDemo },
            'Показать на примере'),
          close,
        ]),
    ];
    return { nodes, update, sig: signature() };
  }

  function viewTable() {
    table = buildTable();
    table.update();
    if (fresh) {
      const id = fresh;
      fresh = null;
      const row = table.nodes[1].querySelector &&
        table.nodes[1].querySelector(`[data-id="${id}"]`);
      if (row) row.classList.add('fresh');
    }
    return table.nodes;
  }

  function loadDemo() {
    const own = L.total(state) > 0 || !state.exampleSet;
    if (own && !confirm('Показать пример? Ваш подсчёт и состав набора ' +
        'сохранятся, их можно будет вернуть.')) {
      return;
    }
    order = null;
    change(() => {
      backup = JSON.stringify(state);
      try {
        localStorage.setItem(BACKUP, backup);
      } catch (e) {
        storageOk = false;
      }
      state = L.demo(state, isoToday());
      sel = { kind: 'current', id: '', from: '', to: '' };
      photos = [];
    });
  }

  function leaveDemo() {
    if (!confirm('Убрать пример и вернуть то, что было до него?')) return;
    order = null;
    change(() => {
      let old = readSaved(BACKUP);
      if (!old && backup) old = JSON.parse(backup);
      const accent = state.accent;
      state = L.normalize(old);
      state.accent = accent;
      sel = { kind: 'current', id: '', from: '', to: '' };
      photos = [];
      try {
        localStorage.removeItem(BACKUP);
      } catch (e) {
        storageOk = false;
      }
    });
  }

  /* Смена сохраняется в журнал, подсчёт начинается заново. */
  function newShift() {
    if (!confirm('Закрыть смену? Она сохранится в журнале, а подсчёт ' +
        'начнётся заново. Состав набора останется.')) {
      return;
    }
    order = null;
    const id = 's' + Date.now().toString(36);
    change(() => {
      if (!L.closeShift(state, isoToday(), clock(), id)) return;
      if (current() === 'report') sel = { ...sel, kind: 'entry', id };
    });
    window.scrollTo(0, 0);
  }

  /* ---------- табло ---------- */

  function viewBoard() {
    const b = L.boardStatus(state.products, state.counts, state.goal);
    const names = byId();
    const { sets } = possible();
    const list = ids => h('ul', { class: 'board-list' },
      ids.map(id => h('li', null, names[id].name)));
    const titles = {
      start: 'Начинаем сбор. Нужны:',
      even: 'Нужны все понемногу, например:',
      normal: 'Сейчас очень нужны:',
    };
    const parts = [];
    if (b.mode === 'noset') {
      parts.push(h('h2', null, 'Список продуктов пока не заполнен'));
    } else if (b.mode === 'done') {
      parts.push(h('section', { class: 'board-enough' },
        h('h2', null, 'Цель сбора достигнута. Спасибо!')));
    } else {
      parts.push(h('section',
        { class: b.need.length > 4 ? 'board-need many' : 'board-need' },
        h('h2', null, titles[b.mode]), list(b.need)));
    }
    if (b.mode === 'normal' && b.enough.length) {
      parts.push(h('section', { class: 'board-enough' },
        h('h2', null, 'Этого пока хватает:'), list(b.enough)));
    }
    const full = document.documentElement.requestFullscreen;
    return [h('div', { class: 'board-screen' },
      h('div', { class: 'board-bar' },
        full ? h('button', { onclick: toggleFull }, 'Во весь экран') : null,
        h('button', {
          id: 'close-board',
          onclick: () => { location.hash = '#table'; },
        }, 'Закрыть')),
      parts,
      h('div', { class: 'board-total' },
        h('span', null, 'Уже получается'), h('b', null, sets),
        h('span', null, L.plural(sets, ['набор', 'набора', 'наборов']) +
          (state.goal > 0 ? ` из ${state.goal}` : ''))),
      h('div', { class: 'board-foot' },
        (state.demo ? 'Пример данных. ' : '') +
        'Отдайте продукты волонтёру у корзины.'))];
  }

  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  /* Не даёт экрану погаснуть, пока открыто табло. */
  async function keepAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        await wakeLock.release();
      }
    } catch (e) {
      wakeLock = null;
    }
  }

  /* ---------- что докупить ---------- */

  function buyResults() {
    const { sets, limiting } = possible();
    const names = byId();
    const step = L.nextStep(state.products, state.counts);
    if (!step) {
      return [h('p', { class: 'note' },
        'Состав набора пуст. Откройте раздел «Набор» и укажите, что ' +
        'кладётся в один набор.')];
    }
    const shopTable = (items, buying) => h('table', null,
      h('tbody', null, items.map(x => {
        const p = names[x.id];
        return h('tr', null,
          h('td', null, p.name),
          h('td', { class: 'n' }, L.needText({
            need: x.need, unit: p.unit,
            weight: buying && p.extra.length ? p.weight : 0,
          })));
      })));
    const goalItems = state.goal > sets
      ? L.shoppingFor(state.products, state.counts, state.goal) : [];
    const left = L.remainders(state.products, state.counts, sets);
    return [
      h('h2', null, 'Сейчас выходит'),
      h('div', { class: 'big' }, sets),
      h('p', { class: 'muted' }, 'Ограничивает: ' +
        (limiting.length === L.active(state.products).length
          ? 'все продукты поровну'
          : limiting.map(id => names[id].name).join(', '))),
      h('div', { class: 'panel', id: 'step' },
        h('div', null, 'Докупите:'),
        shopTable(step.items, true),
        h('p', null, 'Станет ', h('b', null, L.setsText(step.target)),
          `, на ${step.gain} больше.`)),
      state.goal > 0 ? h('h2', null,
        `До цели в ${L.setsText(state.goal)}`) : null,
      state.goal > 0 ? (goalItems.length
        ? shopTable(goalItems, true)
        : h('p', null, 'Цель достигнута, докупать ничего не нужно.')) : null,
      h('h2', null, 'Останется сверх полных наборов'),
      left.length
        ? shopTable(left.map(x => ({ id: x.id, need: x.left })))
        : h('p', { class: 'muted' }, 'Остатков нет.'),
    ];
  }

  function viewBuy() {
    const results = h('div', { id: 'results' }, buyResults());
    const refresh = () => {
      save();
      chrome();
      results.replaceChildren(...buyResults().filter(Boolean));
    };
    return [
      results,
      h('label', { class: 'field' },
        h('span', null, 'Цель смены, наборов (0 — без цели)'),
        h('input', {
          id: 'goal', value: state.goal, inputmode: 'numeric',
          onchange: e => {
            state.goal = Math.floor(L.num(e.target.value, state.goal));
            e.target.value = state.goal;
            refresh();
          },
        })),
      h('p', null, h('a', { href: '#set' }, 'Изменить состав набора')),
    ];
  }

  /* ---------- состав набора ---------- */

  function viewSet() {
    const note = state.exampleSet ? h('p', { class: 'note' },
      'Это пример. Замените товары и количество на настоящие.') : null;
    const edited = () => {
      state.exampleSet = false;
      if (note) note.hidden = true;
      save();
      chrome();
    };
    const row = p => {
      const status = h('span', { class: 'muted' });
      const per = h('input', {
        class: 'val', inputmode: 'decimal', enterkeyhint: 'done',
        onfocus: () => setTimeout(() => per.select(), 0),
        onkeydown: e => { if (e.key === 'Enter') per.blur(); },
        onchange: () => apply(L.num(per.value, p.per)),
      });
      const less = h('button', {
        class: 'step', onclick: () => apply(Math.max(0, p.per - 1)),
      }, '−');
      const more = h('button', {
        class: 'step', onclick: () => apply(p.per + 1),
      }, '+');
      const remove = h('button', {
        class: 'step remove',
        onclick: () => {
          if (!confirm(`Удалить «${p.name}» вместе с подсчётом?`)) return;
          change(() => {
            L.removeProduct(state, p);
            state.exampleSet = false;
          });
        },
      }, '×');
      const show = () => {
        per.value = L.fmt(p.per);
        if (mode) {
          const possibleByWeight = p.weight > 0 &&
            Number.isInteger(p.per) && p.per >= 1;
          modeWeight.textContent = possibleByWeight
            ? `по весу: ${L.fmt(p.per * p.weight)} г на набор`
            : 'по весу: нужны вес и целое число';
          modeWeight.disabled = !possibleByWeight;
          mode.value = possibleByWeight && p.byWeight ? 'weight' : 'packs';
        }
        less.disabled = p.per === 0;
        status.textContent = p.per > 0
          ? 'в одном наборе' : 'не входит в набор';
        per.setAttribute('aria-label', `Сколько в одном наборе: ${p.name}`);
        less.setAttribute('aria-label', `Меньше в наборе: ${p.name}`);
        more.setAttribute('aria-label', `Больше в наборе: ${p.name}`);
        remove.setAttribute('aria-label', `Удалить: ${p.name}`);
      };
      function apply(v) {
        p.per = v;
        show();
        edited();
      }
      const weight = h('input', {
        class: 'grams', inputmode: 'numeric',
        value: p.weight ? L.fmt(p.weight) : '', placeholder: '—',
        'aria-label': `Вес одной, граммов: ${p.name}`,
        onchange: () => {
          const value = L.num(weight.value, p.weight);
          if (!p.extra.some(x => x.weight === value)) p.weight = value;
          weight.value = p.weight ? L.fmt(p.weight) : '';
          save();
          show();
          chrome();
        },
      });
      const others = p.extra.map(x => {
        const field = h('input', {
          class: 'grams', inputmode: 'numeric', value: L.fmt(x.weight),
          'aria-label': `Другой вес, граммов: ${p.name}`,
          onchange: () => {
            const value = L.num(field.value, 0);
            if (value && !L.sizes(p).some(s => s.weight === value)) {
              x.weight = value;
            }
            field.value = L.fmt(x.weight);
            save();
            show();
            chrome();
          },
        });
        return h('div', { class: 'line extra' },
          h('label', null, h('span', null, 'Другой вес, г'), field),
          h('button', {
            class: 'step remove',
            'aria-label': `Убрать вес ${x.weight} г: ${p.name}`,
            onclick: () => {
              if (count(p.id + '~' + x.k) &&
                  !confirm('Убрать этот вес вместе с подсчётом?')) return;
              change(() => L.removeSize(state, p, x.k));
            },
          }, '×'));
      });
      const modeWeight = h('option', { value: 'weight' });
      const mode = p.extra.length ? h('select', {
        'aria-label': `Как считать набор: ${p.name}`,
        onchange: e => {
          p.byWeight = e.target.value === 'weight';
          save();
          show();
          chrome();
        },
      }, modeWeight,
      h('option', { value: 'packs', selected: !p.byWeight },
        'по пачкам: любая за одну')) : null;
      show();
      return h('div', { class: 'setrow', 'data-id': p.id },
        h('div', { class: 'line' },
          h('input', {
            class: 'name', value: p.name, maxlength: 60,
            'aria-label': 'Название товара',
            onchange: e => {
              p.name = e.target.value.trim() || p.name;
              e.target.value = p.name;
              show();
              edited();
            },
          }),
          remove),
        h('div', { class: 'line' },
          h('select', {
            'aria-label': `Единица: ${p.name}`,
            onchange: e => { p.unit = e.target.value; edited(); },
          }, Object.keys(L.UNITS).map(u =>
            h('option', { value: u, selected: u === p.unit }, u))),
          less, per, more),
        h('div', { class: 'line foot' },
          h('label', null, h('span', null, 'Вес одной, г'), weight),
          status),
        others,
        mode ? h('label', { class: 'mode' },
          h('span', null, 'Как считать набор'), mode) : null,
        sizing === p.id ? sizeForm(p) : sizeButton(p));
    };
    return [
      h('h2', null, 'Что кладём в один набор'),
      note,
      state.products.length
        ? h('div', { class: 'items' }, state.products.map(row))
        : h('p', null, 'В наборе пока нет товаров.'),
      addBlock(false),
      state.products.length ? h('div', { class: 'row toolbar' },
        h('button', {
          id: 'clear-set',
          onclick: () => {
            if (!confirm('Убрать все товары вместе с подсчётом, чтобы ' +
                'собрать набор заново?')) return;
            change(() => {
              state.products = [];
              state.counts = {};
              state.log = [];
              state.packed = 0;
              state.plan = null;
              state.exampleSet = false;
            });
          },
        }, 'Убрать все товары')) : null,
    ];
  }

  /* ---------- фасовка ---------- */

  function perText(p) {
    if (L.byGrams(p)) {
      return `в коробку: ${L.fmt(p.per * p.weight)} г ` +
        `(${L.units(p.per, p.unit)} по ${L.fmt(p.weight)} г ` +
        'или столько же меньшими)';
    }
    const every = Math.round(1 / p.per);
    if (every > 1 && Math.abs(1 / p.per - every) < 1e-9) {
      return `1 ${L.UNITS[p.unit][0]} на ${every} ` +
        L.plural(every, ['коробку', 'коробки', 'коробок']);
    }
    return `в коробку: ${L.units(p.per, p.unit)}`;
  }

  function packBody() {
    const names = byId();
    const { sets } = possible();
    const plan = state.plan === null ? sets : state.plan;
    const { stations, helpers } = L.stations(state.products, state.people);
    if (!stations.length) {
      return [h('p', { class: 'note' }, 'Состав набора пуст.')];
    }
    const short = plan > sets
      ? L.shoppingFor(state.products, state.counts, plan) : [];
    return [
      boxCounter(sets, plan),
      short.length ? h('p', { class: 'note' },
        'Для всего плана пока не хватает: ' + short.map(x =>
          `${names[x.id].name} — ` + L.needText({
            need: x.need, unit: names[x.id].unit,
            weight: names[x.id].extra.length ? names[x.id].weight : 0,
          }))
          .join('; ') + '.') : null,
      h('h2', null, 'Задания по станциям'),
      h('div', { class: 'stations' }, stations.map((ids, i) =>
        h('section', { class: 'panel' },
          h('h3', null, `Станция ${i + 1}`),
          h('ul', null, ids.map(id => {
            const p = names[id];
            const bring = Math.ceil(p.per * plan - 1e-9);
            return h('li', null, h('b', null, p.name),
              ` — ${perText(p)}`,
              h('small', null, 'принести к станции: ' + (L.byGrams(p)
                ? `около ${L.kgText(p.per * p.weight * plan / 1000)} кг`
                : L.units(bring, p.unit))));
          }))))),
      helpers ? h('p', null,
        `Ещё участников: ${helpers}. Они собирают пустые коробки, ` +
        'заклеивают и складывают готовые.') : null,
    ];
  }

  /* Счётчик коробок: кнопками или числом с клавиатуры.
     Обновляется на месте, чтобы нажатие после ввода не пропало. */
  function boxCounter(sets, plan) {
    const limit = Math.min(sets, plan);
    const fill = h('i');
    const bar = h('div', {
      class: 'bar', role: 'progressbar', 'aria-valuemin': 0,
      'aria-valuemax': plan,
    }, fill);
    const message = h('p', { class: 'note', role: 'status' });
    const set = n => {
      state.packed = n;
      save();
      show();
    };
    const step = d => {
      const next = state.packed + d;
      set(d < 0
        ? Math.max(0, next)
        : Math.max(state.packed, Math.min(limit, next)));
    };
    const input = h('input', {
      class: 'val', id: 'packed', inputmode: 'numeric',
      enterkeyhint: 'done', 'aria-label': 'Готово коробок',
      onfocus: () => setTimeout(() => input.select(), 0),
      onkeydown: e => { if (e.key === 'Enter') input.blur(); },
      onchange: () => {
        const text = input.value.trim();
        if (!/^\d+$/.test(text)) {
          show();
          return;
        }
        const typed = Number(text);
        set(Math.min(typed, limit));
        if (typed > limit) {
          show(`Больше ${limit} вписать нельзя: ` + (sets < plan
            ? 'на большее не хватает продуктов.'
            : 'таков план коробок.'));
        }
      },
    });
    const minus = h('button', {
      class: 'step', 'aria-label': 'Убрать коробку',
      onclick: () => step(-1),
    }, '−');
    const plus = h('button', {
      class: 'step primary', id: 'pack1', 'aria-label': 'Добавить коробку',
      onclick: () => step(1),
    }, '+');
    const five = h('button', { class: 'five', onclick: () => step(5) }, '+5');
    function show(text) {
      input.value = state.packed;
      input.classList.toggle('long', String(state.packed).length > 3);
      const done = Math.min(state.packed, plan);
      fill.style.width = `${plan ? done / plan * 100 : 0}%`;
      bar.setAttribute('aria-valuenow', done);
      minus.disabled = state.packed === 0;
      plus.disabled = five.disabled = state.packed >= limit;
      const warn = text || (state.packed > sets
        ? `По подсчёту продуктов хватает только на ${sets}. Проверьте ` +
          'подсчёт или число коробок.'
        : '');
      message.textContent = warn;
      message.hidden = !warn;
    }
    show();
    return h('div', { class: 'panel counter' },
      h('div', { class: 'muted' }, `Готово коробок из ${plan}`),
      h('div', { class: 'line' }, minus, input, plus, five),
      bar, message);
  }

  function viewPack() {
    const { sets } = possible();
    const field = (id, label, value, apply) => h('label', { class: 'field' },
      h('span', null, label),
      h('input', {
        id, value, inputmode: 'numeric',
        onchange: e => change(() => apply(e.target.value)),
      }));
    return [
      h('div', { class: 'row' },
        field('people', 'Участников', state.people, v => {
          state.people = Math.min(99,
            Math.max(1, Math.floor(L.num(v, state.people))));
        }),
        field('plan', `План коробок (сейчас хватает на ${sets})`,
          state.plan === null ? sets : state.plan, v => {
            const n = Math.floor(L.num(v, sets));
            state.plan = String(v).trim() === '' || n === sets ? null : n;
          })),
      packBody(),
    ];
  }

  /* ---------- отчёт ---------- */

  let sel = { kind: 'current', id: '', from: '', to: '' };
  let photos = [];
  const PHOTOS_MAX = 6;

  const pad = n => String(n).padStart(2, '0');
  const clock = () => {
    const d = new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const model = () => L.report(state, sel, isoToday());
  const sheets = r => window.ReportDoc.draw(
    r, photos, `${today()} ${clock()}`);

  function drawCard(canvas, r) {
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d');
    const accent = (ACCENTS[state.accent] || ACCENTS.green)[1];
    const font = (size, weight) => {
      c.font = `${weight || 400} ${size}px -apple-system, "Segoe UI", ` +
        'Roboto, sans-serif';
    };
    const text = (s, x, y, color, max) => {
      c.fillStyle = color;
      let t = String(s);
      if (max && c.measureText(t).width > max) {
        while (t && c.measureText(t + '…').width > max) t = t.slice(0, -1);
        t += '…';
      }
      c.fillText(t, x, y);
    };
    c.fillStyle = '#16181b';
    c.fillRect(0, 0, W, H);
    c.fillStyle = accent;
    c.fillRect(80, 80, 120, 10);
    font(56, 700);
    text(r.single ? 'Итог смены' : 'Итог за период', 80, 170, '#eef0f2');
    font(34);
    text([L.periodText(r), r.places.join(', ')].filter(Boolean).join(' · '),
      80, 226, '#9aa1a9', W - 160);

    font(260, 800);
    text(r.sets, 72, 500, accent);
    font(46, 600);
    text(L.plural(r.sets, [
      'полный набор можно собрать',
      'полных набора можно собрать',
      'полных наборов можно собрать',
    ]), 80, 570, '#eef0f2', W - 160);
    font(38);
    text(`≈ ${L.kgText(r.kg)} кг   ·   единиц: ${r.units}   ·   ` +
      `коробок: ${r.packed}`, 80, 640, '#9aa1a9', W - 160);

    const rows = r.rows.filter(x => x.count > 0)
      .sort((a, b) => b.count - a.count);
    const shown = rows.slice(0, 9);
    let y = 730;
    for (const x of shown) {
      font(36);
      text(x.name, 80, y, '#eef0f2', 640);
      c.textAlign = 'right';
      font(36, 600);
      text(L.units(x.count, x.unit), W - 80, y, '#eef0f2');
      c.textAlign = 'left';
      c.fillStyle = '#363b41';
      c.fillRect(80, y + 18, W - 160, 2);
      y += 56;
    }
    if (rows.length > shown.length) {
      font(30);
      text(`и ещё позиций: ${rows.length - shown.length}`,
        80, y, '#9aa1a9');
    }
    font(30);
    const foot = [
      r.demo ? 'Пример данных — не настоящий сбор' : '',
      r.exampleSet ? 'Расчёт по примерному составу набора' : '',
    ].filter(Boolean);
    if (!foot.length) foot.push('Спасибо всем, кто поделился продуктами');
    foot.forEach((line, i) => text(line, 80,
      H - 46 - (foot.length - 1 - i) * 40, '#9aa1a9', W - 160));
  }

  function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function copy(textValue) {
    try {
      await navigator.clipboard.writeText(textValue);
      return true;
    } catch (e) {
      const area = h('textarea', null);
      area.value = textValue;
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    }
  }

  /* Системное окно «Поделиться», а где его нет — скачивание. */
  function shareFile(file, text, onSent, say) {
    const data = { files: [file], title: file.name, text };
    const fallback = () => {
      download(file.name, file);
      say('Файл скачан. Прикрепите его к письму или сообщению.');
      onSent();
    };
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share(data).then(onSent).catch(e => {
        if (e.name !== 'AbortError') fallback();
      });
    } else {
      fallback();
    }
  }

  function addPhotos(files, done) {
    const list = [...files].slice(0, PHOTOS_MAX - photos.length);
    Promise.all(list.map(file => new Promise(resolve => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1400 / Math.max(img.width, img.height));
        const small = document.createElement('canvas');
        small.width = Math.round(img.width * k);
        small.height = Math.round(img.height * k);
        small.getContext('2d')
          .drawImage(img, 0, 0, small.width, small.height);
        URL.revokeObjectURL(url);
        resolve(small);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    }))).then(loaded => {
      photos = photos.concat(loaded.filter(Boolean));
      done(loaded.length - loaded.filter(Boolean).length);
    });
  }

  const entryName = e => `${L.ruDate(e.date)}${e.time ? ' ' + e.time : ''}` +
    ` — единиц: ${e.products.reduce((a, p) => a + p.count, 0)}`;

  function viewReport() {
    if (sel.kind === 'entry' && !state.journal.some(e => e.id === sel.id)) {
      sel = { kind: 'current', id: '', from: '', to: '' };
    }
    const entry = sel.kind === 'entry'
      ? state.journal.find(e => e.id === sel.id) : null;
    const single = sel.kind === 'current' || Boolean(entry);
    const target = entry || state;

    const status = h('p', { class: 'note', role: 'status', id: 'status' });
    const say = text => {
      status.textContent = text;
      status.hidden = !text;
    };
    say('');
    const preview = h('div', { class: 'preview', id: 'preview' });
    const pre = h('pre', { class: 'panel', id: 'report-text' });
    const empty = h('p', { class: 'note' });
    const refresh = () => {
      const r = model();
      empty.hidden = r.units > 0 || r.packed > 0;
      empty.textContent = 'За это время пока ничего не собрано: отчёт ' +
        'получится пустым.';
      preview.replaceChildren(...sheets(r).map((canvas, i) => {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Лист отчёта ${i + 1}`);
        return canvas;
      }));
      pre.textContent = L.reportText(r);
    };
    refresh();

    const sent = () => {
      state.reportedOn = isoToday();
      save();
      chrome();
    };
    const pdfFile = () => {
      const r = model();
      return new File(
        [window.ReportDoc.pdf(sheets(r), `Отчёт № ${r.number}`)],
        `otchet-${r.number}.pdf`, { type: 'application/pdf' });
    };
    const actions = h('div', { class: 'row toolbar start' },
      h('button', {
        class: 'primary', id: 'send',
        onclick: () => shareFile(pdfFile(), L.reportText(model()), sent, say),
      }, 'Отправить отчёт'),
      h('button', {
        id: 'get-pdf',
        onclick: () => {
          const file = pdfFile();
          download(file.name, file);
          say(`Скачан файл ${file.name}.`);
          sent();
        },
      }, 'Скачать PDF'),
      h('button', {
        id: 'mail',
        onclick: () => {
          const r = model();
          const to = encodeURIComponent(state.email).replace('%40', '@');
          location.href = `mailto:${to}?subject=` +
            encodeURIComponent(`Отчёт о сборе № ${r.number}`) + '&body=' +
            encodeURIComponent(L.reportText(r).slice(0, 1600));
          say('Открывается почта с текстом отчёта. PDF сам не ' +
            'прикрепится: скачайте его и приложите к письму.');
        },
      }, 'Письмо'),
      h('button', {
        id: 'copy',
        onclick: async () => say(await copy(L.reportText(model()))
          ? 'Текст отчёта скопирован.' : 'Не получилось скопировать.'),
      }, 'Копировать текст'),
      h('button', {
        id: 'get-csv',
        onclick: () => {
          const r = model();
          download(`otchet-${r.number}.csv`, new Blob(
            ['﻿' + L.csv(r)], { type: 'text/csv;charset=utf-8' }));
        },
      }, 'Таблица для Excel'),
      h('button', {
        id: 'get-card',
        onclick: () => {
          const canvas = document.createElement('canvas');
          const r = model();
          drawCard(canvas, r);
          canvas.toBlob(blob => {
            if (!blob) return;
            const name = `itog-${r.number}.png`;
            if (matchMedia('(pointer: coarse)').matches) {
              shareFile(new File([blob], name, { type: 'image/png' }),
                '', () => {}, say);
            } else {
              download(name, blob);
            }
          }, 'image/png');
        },
      }, 'Картинка для соцсетей'));

    /* Выбор, за что отчёт */
    const kinds = [
      ['current', 'Текущая смена'], ['today', 'За сегодня'],
      ['week', 'За 7 дней'], ['range', 'За выбранные даты'],
    ];
    const chosen = entry ? 'entry:' + entry.id : sel.kind;
    const option = (value, label) =>
      h('option', { value, selected: value === chosen }, label);
    const chooser = h('select', {
      id: 'report-kind',
      onchange: e => {
        const v = e.target.value;
        sel = v.startsWith('entry:')
          ? { ...sel, kind: 'entry', id: v.slice(6) }
          : {
            kind: v, id: '',
            from: sel.from || L.shiftDate(isoToday(), -6),
            to: sel.to || isoToday(),
          };
        render();
      },
    },
    kinds.map(k => option(...k)),
    state.journal.length ? h('optgroup', { label: 'Закрытые смены' },
      state.journal.slice().reverse().map(
        e => option('entry:' + e.id, entryName(e)))) : null);

    const dateInput = (key, label) => h('label', { class: 'field' },
      h('span', null, label),
      h('input', {
        type: 'date', id: key, value: sel[key],
        onchange: e => { sel[key] = e.target.value; refresh(); },
      }));

    /* Поля отчёта */
    const input = (obj, key, label, extra) => {
      const numeric = typeof obj[key] === 'number';
      const el = h(extra === 'area' ? 'textarea' : 'input', {
        id: 'f-' + key,
        value: numeric ? (obj[key] ? L.fmt(obj[key]) : '') : obj[key],
        inputmode: numeric ? 'decimal' : null,
        rows: extra === 'area' ? 3 : null,
        maxlength: extra === 'area' ? 1500 : numeric ? 9 : 120,
        placeholder: extra && extra !== 'area' ? extra : null,
        onchange: () => {
          if (numeric) {
            const n = L.num(el.value, 0);
            obj[key] = key === 'weighed' ? n : Math.floor(n);
            el.value = obj[key] ? L.fmt(obj[key]) : '';
          } else {
            obj[key] = el.value.trim();
          }
          save();
          refresh();
        },
      });
      return h('label', null, h('span', null, label), el);
    };
    const box = (key, label) => h('label', { class: 'check' },
      h('input', {
        type: 'checkbox', id: 'f-' + key, checked: target.shift[key],
        onchange: e => {
          target.shift[key] = e.target.checked;
          save();
          refresh();
        },
      }),
      h('span', null, label));
    const info = target.info;
    const photoInfo = h('span', { class: 'muted' });
    const showPhotos = () => {
      photoInfo.textContent = photos.length
        ? `Фото в отчёте: ${photos.length}` : 'Фото не добавлены';
      noPhotos.hidden = !photos.length;
    };
    const noPhotos = h('button', {
      id: 'no-photos',
      onclick: () => { photos = []; showPhotos(); refresh(); },
    }, 'Убрать фото');
    showPhotos();
    const form = h('div', { class: 'panel fields' },
      input(info, 'action', 'Акция'),
      input(info, 'org', 'Получатель (фонд)', 'Кому передаёте продукты'),
      single ? input(info, 'city', 'Город') : null,
      single ? input(info, 'place', 'Магазин или адрес') : null,
      input(info, 'person', 'Ответственный', 'Фамилия и имя'),
      input(info, 'phone', 'Телефон'),
      single ? input(info, 'volunteers', 'Волонтёров на смене') : null,
      single ? input(target.shift, 'donors', 'Покупателей поделились') : null,
      single ? input(target.shift, 'weighed',
        'Вес по весам, кг', 'если взвешивали') : null,
      single ? input(target.shift, 'rejected', 'Не принято, единиц') : null,
      single ? h('div', { class: 'wide-field' },
        box('okDate', L.CHECKS[0]), box('okPack', L.CHECKS[1]),
        box('okBanned', L.CHECKS[2])) : null,
      single ? h('div', { class: 'wide-field' },
        input(target.shift, 'notes', 'Комментарий', 'area')) : null,
      single ? null : h('p', { class: 'muted wide-field' },
        'Место, покупатели, вес и комментарии берутся из самих смен. ' +
        'Чтобы исправить смену, выберите её в списке сверху.'),
      h('div', { class: 'wide-field row' },
        h('label', { class: 'file' }, 'Добавить фото',
          h('input', {
            type: 'file', id: 'photos', accept: 'image/*', multiple: true,
            onchange: e => addPhotos(e.target.files, bad => {
              e.target.value = '';
              showPhotos();
              refresh();
              say(bad ? 'Часть файлов не открылась как фото.' : '');
            }),
          })),
        photoInfo, noPhotos));

    /* Журнал смен */
    const journal = state.journal.slice().reverse().map(e => h('li', null,
      h('span', null, entryName(e),
        e.info.place ? h('small', null, e.info.place) : null),
      h('button', {
        'data-open': e.id,
        onclick: () => {
          sel = { ...sel, kind: 'entry', id: e.id };
          render();
          window.scrollTo(0, 0);
        },
      }, 'Отчёт'),
      h('button', {
        class: 'step remove', 'data-drop': e.id,
        'aria-label': `Удалить смену ${entryName(e)}`,
        onclick: () => {
          if (!confirm('Удалить смену из журнала навсегда?')) return;
          change(() => {
            state.journal = state.journal.filter(x => x.id !== e.id);
          });
        },
      }, '×')));

    const calButton = h('button', {
      id: 'calendar', disabled: !state.reportTime,
      onclick: () => {
        download('napominanie-ob-otchete.ics', new Blob(
          [L.calendar(state.reportTime, isoToday())],
          { type: 'text/calendar;charset=utf-8' }));
        say('Файл скачан. Откройте его, чтобы добавить в календарь.');
        status.scrollIntoView({ block: 'center' });
      },
    }, 'Добавить напоминание в календарь');

    return [
      h('label', { class: 'field wide-select' },
        h('span', null, 'Отчёт за что'), chooser),
      sel.kind === 'range' ? h('div', { class: 'row' },
        dateInput('from', 'С'), dateInput('to', 'По')) : null,
      empty,
      actions,
      status,
      sel.kind === 'current' ? h('div', { class: 'panel closing' },
        h('p', null, 'Смена окончена? Сохраните её в журнал, и подсчёт ' +
          'начнётся заново.'),
        h('button', {
          id: 'close-shift', disabled: !L.hasData(state), onclick: newShift,
        }, 'Закрыть смену')) : null,
      h('h2', null, 'Сведения для отчёта'),
      form,
      h('h2', null, 'Так будет выглядеть отчёт'),
      preview,
      h('details', null, h('summary', null, 'Текст для сообщения'), pre),
      h('h2', null, 'Журнал смен'),
      journal.length ? h('ul', { class: 'journal' }, journal)
        : h('p', { class: 'muted' }, 'Закрытых смен пока нет.'),
      state.journal.length && !L.hasData(state) ? h('button', {
        id: 'reopen',
        onclick: () => {
          sel = { ...sel, kind: 'current', id: '' };
          order = null;
          change(() => L.reopenShift(state));
        },
      }, 'Вернуть последнюю смену в работу') : null,
      h('h2', null, 'Отчётное время'),
      h('div', { class: 'panel fields' },
        h('label', null, h('span', null, 'Каждый день в'),
          h('input', {
            type: 'time', id: 'report-time', value: state.reportTime,
            onchange: e => {
              state.reportTime = e.target.value;
              save();
              chrome();
              calButton.disabled = !state.reportTime;
            },
          })),
        h('label', null, h('span', null, 'Почта для отчёта'),
          h('input', {
            type: 'email', id: 'email', value: state.email,
            placeholder: 'fond@example.ru',
            onchange: e => { state.email = e.target.value.trim(); save(); },
          })),
        h('p', { class: 'muted wide-field' },
          'Приложение напомнит само, только пока открыто. Чтобы напоминал ' +
          'телефон, добавьте событие в календарь.'),
        calButton),
      h('h2', null, 'Цвет оформления'),
      h('div', { class: 'swatches' },
        Object.entries(ACCENTS).map(([key, [label, color]]) => h('button', {
          style: `background:${color}`,
          title: label,
          'aria-label': label,
          'aria-pressed': String(key === state.accent),
          onclick: () => change(() => { state.accent = key; }),
        }))),
    ];
  }

  /* ---------- переключение экранов ---------- */

  const VIEWS = {
    table: viewTable, set: viewSet, board: viewBoard, buy: viewBuy,
    pack: viewPack, report: viewReport,
  };
  const current = () => {
    const name = location.hash.slice(1);
    return Object.hasOwn(VIEWS, name) ? name : 'table';
  };

  function render() {
    const name = current();
    /* Стол обновляется на месте: набранное и нажатое не пропадает. */
    if (name === 'table' && table && table.sig === signature()) {
      chrome();
      table.update();
      return;
    }
    if (name !== 'table') {
      table = null;
      order = null;
      clearTimeout(timer);
    }
    const y = window.scrollY;
    const was = document.activeElement;
    const key = was && $('view').contains(was)
      ? was.getAttribute('data-key') || was.id : '';
    chrome();
    document.body.classList.toggle('board', name === 'board');
    $('view').replaceChildren(
      ...VIEWS[name]().flat(Infinity).filter(Boolean));
    for (const a of $('tabs').children) {
      if (a.hash === '#' + name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    if (key) {
      const el = [...$('view').querySelectorAll('[data-key], [id]')]
        .find(x => (x.getAttribute('data-key') || x.id) === key);
      if (el) el.focus({ preventScroll: true });
    }
    window.scrollTo(0, y);
    keepAwake(name === 'board');
  }

  window.addEventListener('hashchange', () => {
    adding = false;
    sizing = null;
    table = null;
    order = null;
    if (current() !== 'board' && document.fullscreenElement) {
      document.exitFullscreen();
    }
    render();
    window.scrollTo(0, 0);
  });
  /* Второе окно на том же устройстве (табло на большом экране). */
  window.addEventListener('storage', e => {
    if (e.key === KEY) {
      state = load();
      render();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && current() === 'board') keepAwake(true);
  });

  render();
  setInterval(chrome, 30000);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
