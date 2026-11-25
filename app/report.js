/* Рисует листы отчёта (A4, 150 точек на дюйм) по шаблону.
   Шаблон и его источники — «Исследование — отчётность фондов.md». */
(function () {
  'use strict';
  const L = window.Logic;

  const W = 1240;
  const H = 1754;
  const M = 90;
  const FOOT = 100;
  const INK = '#17191c';
  const GREY = '#5f666e';
  const LINE = '#d5d9de';
  const SOFT = '#f2f4f5';
  const GREEN = '#17703d';
  const RED = '#b3261e';
  const FACE = '-apple-system, "Segoe UI", Roboto, Arial, sans-serif';

  function draw(r, photos, stamp) {
    const pages = [];
    let c = null;
    let y = 0;

    const font = (size, weight) => {
      c.font = `${weight || 400} ${size}px ${FACE}`;
    };
    const put = (text, x, top, color) => {
      c.fillStyle = color || INK;
      c.fillText(text, x, top);
    };
    const rule = (x, top, width, color, thick) => {
      c.fillStyle = color || LINE;
      c.fillRect(x, top, width, thick || 2);
    };

    function page() {
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      pages.push(canvas);
      c = canvas.getContext('2d');
      c.textBaseline = 'top';
      c.fillStyle = '#fff';
      c.fillRect(0, 0, W, H);
      y = M;
      if (r.demo) {
        c.fillStyle = '#fbe9e7';
        c.fillRect(0, 0, W, 54);
        font(22, 700);
        put('ПРИМЕР: выдуманные данные, не настоящий сбор', M, 15, RED);
      }
    }

    /* Переносит на новый лист, если блок не помещается. */
    const room = height => {
      if (y + height > H - FOOT) {
        page();
        return true;
      }
      return false;
    };

    /* Делит текст на строки по ширине; длинные слова режет. */
    function wrap(text, width) {
      const lines = [];
      for (const part of String(text).split('\n')) {
        let line = '';
        for (let word of part.split(/\s+/)) {
          const next = line ? line + ' ' + word : word;
          if (c.measureText(next).width <= width) {
            line = next;
            continue;
          }
          if (line) lines.push(line);
          while (c.measureText(word).width > width && word.length > 1) {
            let cut = word.length - 1;
            while (cut > 1 &&
                c.measureText(word.slice(0, cut)).width > width) cut--;
            lines.push(word.slice(0, cut));
            word = word.slice(cut);
          }
          line = word;
        }
        lines.push(line);
      }
      return lines;
    }

    function paragraph(text, size, color, weight) {
      font(size, weight);
      for (const line of wrap(text, W - M * 2)) {
        if (room(size * 1.45)) font(size, weight);
        put(line, M, y, color);
        y += size * 1.45;
      }
    }

    function section(title, keep) {
      y += 22;
      room(60 + (keep || 60));
      font(30, 700);
      put(title, M, y);
      rule(M, y + 44, W - M * 2, INK, 2);
      y += 60;
    }

    /* Пары «подпись — значение»; пустое значение остаётся строкой
       для заполнения от руки. */
    function fields(list) {
      const labelW = 300;
      for (const [label, value] of list) {
        font(24, 600);
        const lines = value ? wrap(value, W - M * 2 - labelW) : [''];
        const height = lines.length * 34 + 8;
        room(height);
        font(22);
        put(label, M, y + 2, GREY);
        font(24, 600);
        lines.forEach((line, i) => put(line, M + labelW, y + i * 34));
        if (!value) rule(M + labelW, y + 28, 520);
        y += height;
      }
    }

    function metrics(list) {
      const gap = 16;
      const width = (W - M * 2 - gap * (list.length - 1)) / list.length;
      room(170);
      list.forEach(([value, label], i) => {
        const x = M + i * (width + gap);
        c.fillStyle = SOFT;
        c.fillRect(x, y, width, 150);
        let size = 58;
        font(size, 800);
        while (c.measureText(value).width > width - 40 && size > 24) {
          font(--size, 800);
        }
        put(value, x + 20, y + 24, GREEN);
        font(21);
        wrap(label, width - 36).slice(0, 2).forEach(
          (line, k) => put(line, x + 20, y + 94 + k * 26, GREY));
      });
      y += 168;
    }

    /* cols: [заголовок, ширина, по правому краю] */
    function table(cols, rows, bold) {
      const head = () => {
        font(19, 600);
        const heads = cols.map(col => wrap(col[0], col[1] - 16));
        const height = Math.max(...heads.map(h => h.length)) * 24 + 16;
        c.fillStyle = SOFT;
        c.fillRect(M, y, W - M * 2, height);
        let x = M;
        cols.forEach((col, i) => {
          c.textAlign = col[2] ? 'right' : 'left';
          heads[i].forEach((line, k) => put(
            line, col[2] ? x + col[1] - 8 : x + 8, y + 8 + k * 24, GREY));
          x += col[1];
        });
        c.textAlign = 'left';
        y += height;
      };
      room(120);
      head();
      rows.forEach((row, n) => {
        const weight = bold && n === rows.length - 1 ? 700 : 400;
        font(22, weight);
        const cells = row.map((v, i) => wrap(v, cols[i][1] - 16));
        const height = Math.max(...cells.map(x => x.length)) * 29 + 14;
        if (room(height)) head();
        font(22, weight);
        let x = M;
        cols.forEach((col, i) => {
          c.textAlign = col[2] ? 'right' : 'left';
          cells[i].forEach((line, k) => put(
            line, col[2] ? x + col[1] - 8 : x + 8, y + 7 + k * 29));
          x += col[1];
        });
        c.textAlign = 'left';
        y += height;
        rule(M, y - 1, W - M * 2, LINE, 1);
      });
      y += 8;
    }

    function check(text, done) {
      room(42);
      c.strokeStyle = INK;
      c.lineWidth = 2;
      c.strokeRect(M + 1, y + 3, 24, 24);
      if (done) {
        c.beginPath();
        c.moveTo(M + 6, y + 15);
        c.lineTo(M + 11, y + 21);
        c.lineTo(M + 20, y + 9);
        c.lineWidth = 3;
        c.strokeStyle = GREEN;
        c.stroke();
      }
      font(23);
      put(text, M + 42, y + 2);
      y += 42;
    }

    function signature(title, name) {
      font(24, 700);
      put(title, M, y);
      y += 50;
      const cols = [[M, 440, 'Фамилия, имя, должность', name],
        [M + 470, 280, 'Подпись', ''],
        [M + 780, W - M * 2 - 780, 'Дата и время', '']];
      for (const [x, width, label, value] of cols) {
        if (value) {
          font(23);
          put(wrap(value, width)[0], x, y);
        }
        rule(x, y + 32, width, INK, 1);
        font(18);
        put(label, x, y + 40, GREY);
      }
      y += 88;
    }

    /* ---------- сам отчёт ---------- */
    page();
    c.fillStyle = GREEN;
    c.fillRect(M, y, 110, 10);
    y += 30;
    font(46, 800);
    put('Отчёт о сборе продуктов', M, y);
    y += 62;
    font(24);
    put(`№ ${r.number} · ${r.single ? 'за смену' : 'за период'} · ` +
      L.periodText(r), M, y, GREY);
    y += 56;

    const i = r.info;
    const list = [
      ['Акция', i.action],
      ['Получатель (фонд)', i.org],
      [r.cities.length > 1 ? 'Города' : 'Город', r.cities.join(', ')],
      [r.places.length > 1 ? 'Места сбора' : 'Место сбора',
        r.places.join('; ')],
      ['Ответственный',
        [i.person, i.phone].filter(Boolean).join(', ')],
    ];
    if (!r.single) {
      list.push(['Смен в отчёте', String(r.shifts)],
        ['Охват', `мест сбора — ${r.places.length}, ` +
          `городов — ${r.cities.length}`]);
    }
    fields(list);

    section('1. Главные показатели', 170);
    metrics([
      [L.kgText(r.kg), 'килограммов продуктов'],
      [String(r.units), 'единиц продуктов'],
      [String(r.sets), 'полных наборов можно собрать'],
      [String(r.packed), 'коробок упаковано'],
    ]);
    fields([
      [r.single ? 'Волонтёров' : 'Выходов волонтёров',
        r.volunteers ? String(r.volunteers) : ''],
      ['Покупателей поделились', r.donors ? String(r.donors) : ''],
    ]);
    paragraph('Вес: ' + L.weightNote(r) + '.', 20, GREY);

    section('2. Что собрано', 160);
    const rows = r.rows.map(x => [
      x.detail ? x.name + '\n' + x.detail : x.name, x.unit, String(x.count), x.kg ? L.kgText(x.kg) : '—',
      x.per ? L.fmt(x.per) : '—', x.per ? L.fmt(x.left) : '—',
    ]);
    rows.push(['Итого', '', String(r.units), L.kgText(r.kg), '', '']);
    table([
      ['Товар', 400], ['Единица', 150], ['Собрано', 125, true],
      [r.weight === 'calc' ? 'Вес, кг' : 'Вес по товарам, кг', 135, true],
      ['В одном наборе', 120, true], ['Сверх наборов', 130, true],
    ], rows, true);
    if (r.weight !== 'calc') {
      paragraph('Вес по товарам в таблице расчётный; общий итог учитывает ' +
        'взвешивание.', 20, GREY);
    }

    section('3. Чего не хватает', 220);
    if (r.shopping.length) {
      paragraph(`Чтобы набралось ${L.setsText(r.target)}, нужно добавить:`,
        23);
      y += 6;
      table([['Товар', 760], ['Сколько', 300, true]],
        r.shopping.map(x => [x.name, L.needText(x)]));
    } else {
      paragraph('Состав набора не задан или добавлять нечего.', 23);
    }

    section('4. Приёмка и качество', 180);
    L.CHECKS.forEach((text, k) => check(text, r.checks[k]));
    fields([['Не принято, единиц', String(r.rejected)]]);

    section('5. Комментарии', 120);
    if (r.notes.length) {
      for (const n of r.notes) {
        paragraph((r.single ? '' : L.ruDate(n.date) + '. ') + n.text, 23);
        y += 8;
      }
    } else {
      for (let k = 0; k < 3; k++) {
        room(44);
        rule(M, y + 32, W - M * 2);
        y += 44;
      }
    }

    if (!r.single) {
      section('Смены за период', 140);
      table([
        ['Дата', 170], ['Место сбора', 420], ['Единиц', 120, true],
        ['Вес, кг', 130, true], ['Наборов', 120, true],
        ['Коробок', 100, true],
      ], r.list.map(s => [
        L.ruDate(s.date) + (s.time ? ' ' + s.time : ''), s.place || '—',
        String(s.units), L.kgText(s.kg), String(s.sets), String(s.packed),
      ]));
      paragraph('Наборы за период считаются из всего собранного вместе, ' +
        'поэтому могут не совпадать с суммой по сменам.', 20, GREY);
    }

    section(r.single ? '6. Передача продуктов' : '6. Передача и приёмка', 330);
    paragraph(`Передано единиц: ${r.units}, вес около ${L.kgText(r.kg)} кг. ` +
      'Фактически принято: ______________________', 23);
    y += 26;
    room(280);
    signature('Передал(а)', i.person);
    signature('Принял(а)', '');
    if (r.exampleSet) {
      paragraph('Наборы посчитаны по примерному составу: замените его на ' +
        'настоящий состав набора.', 20, GREY);
    }

    if (photos && photos.length) {
      page();
      section('Фотографии', 520);
      const width = (W - M * 2 - 20) / 2;
      const height = 460;
      photos.forEach((img, k) => {
        if (k % 2 === 0) {
          if (k) y += height + 20;
          room(height);
        }
        const x = M + (k % 2) * (width + 20);
        const scale = Math.min(width / img.width, height / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        c.fillStyle = SOFT;
        c.fillRect(x, y, width, height);
        c.drawImage(img, x + (width - w) / 2, y + (height - h) / 2, w, h);
      });
    }

    pages.forEach((canvas, n) => {
      c = canvas.getContext('2d');
      c.textBaseline = 'top';
      rule(M, H - 78, W - M * 2);
      font(18);
      put(`Отчёт № ${r.number} · сформирован ${stamp} в приложении ` +
        '«Полный набор»', M, H - 62, GREY);
      c.textAlign = 'right';
      put(`лист ${n + 1} из ${pages.length}`, W - M, H - 62, GREY);
      c.textAlign = 'left';
    });
    return pages;
  }

  /* PDF из нарисованных листов. */
  function pdf(pages, title) {
    return window.Pdf.build(pages.map(canvas => {
      const data = atob(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]);
      const bytes = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
      return { data: bytes, width: canvas.width, height: canvas.height };
    }), title);
  }

  window.ReportDoc = { draw, pdf };
})();
