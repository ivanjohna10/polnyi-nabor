/* Собирает PDF из готовых страниц-картинок (JPEG, лист A4).
   Без сторонних библиотек: файл создаётся прямо на устройстве. */
(function (root) {
  'use strict';

  const A4 = [595.28, 841.89];

  const ascii = s => {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
    return out;
  };

  /* Название документа в PDF записывается в UTF-16. */
  const hex = s => {
    let out = 'FEFF';
    for (let i = 0; i < s.length; i++) {
      out += s.charCodeAt(i).toString(16).padStart(4, '0');
    }
    return '<' + out.toUpperCase() + '>';
  };

  /* pages: [{ data: Uint8Array (JPEG), width, height }] */
  function build(pages, title) {
    if (!pages.length) throw new Error('Нет страниц');
    const chunks = [];
    const offsets = [];
    let length = 0;
    const push = part => {
      const bytes = typeof part === 'string' ? ascii(part) : part;
      chunks.push(bytes);
      length += bytes.length;
    };
    const object = (id, ...parts) => {
      offsets[id] = length;
      push(id + ' 0 obj\n');
      parts.forEach(push);
      push('\nendobj\n');
    };

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const first = 4;
    const ids = pages.map((p, i) => first + i * 3);
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' +
      ids.map(i => i + ' 0 R').join(' ') + '] >>');
    object(3, '<< /Title ' + hex(title || 'Отчёт') + ' >>');
    pages.forEach((page, i) => {
      const id = ids[i];
      object(id, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        A4.join(' ') + '] /Resources << /XObject << /Im0 ' + (id + 2) +
        ' 0 R >> >> /Contents ' + (id + 1) + ' 0 R >>');
      const draw = 'q ' + A4[0] + ' 0 0 ' + A4[1] + ' 0 0 cm /Im0 Do Q';
      object(id + 1, '<< /Length ' + draw.length + ' >>\nstream\n' + draw +
        '\nendstream');
      object(id + 2, '<< /Type /XObject /Subtype /Image /Width ' +
        page.width + ' /Height ' + page.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode' +
        ' /Length ' + page.data.length + ' >>\nstream\n', page.data,
      '\nendstream');
    });

    const count = first + pages.length * 3;
    const xref = length;
    push('xref\n0 ' + count + '\n0000000000 65535 f \n');
    for (let id = 1; id < count; id++) {
      push(String(offsets[id]).padStart(10, '0') + ' 00000 n \n');
    }
    push('trailer\n<< /Size ' + count + ' /Root 1 0 R /Info 3 0 R >>\n' +
      'startxref\n' + xref + '\n%%EOF\n');

    const out = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }

  const api = { build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pdf = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
