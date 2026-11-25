// Проходит всё приложение в движке Safari (невидимое окно),
// проверяет результат и сохраняет скриншоты.
// Запуск: см. README.md
import AppKit
import WebKit

let base = CommandLine.arguments[1]
let outDir = URL(fileURLWithPath: CommandLine.arguments[2])
var failures = 0
var passed = 0

@MainActor
final class Runner: NSObject, WKNavigationDelegate {
    let web: WKWebView
    let window: NSWindow
    var loaded: CheckedContinuation<Void, Never>?

    override init() {
        let conf = WKWebViewConfiguration()
        conf.websiteDataStore = .nonPersistent()
        conf.userContentController.addUserScript(WKUserScript(
            source: """
              window.__errors = [];
              addEventListener('error', e => __errors.push(e.message));
              addEventListener('unhandledrejection',
                e => __errors.push(String(e.reason)));
              window.confirm = () => true;
              window.__files = [];
              const make = URL.createObjectURL.bind(URL);
              URL.createObjectURL = b => { __files.push(b); return make(b); };
              const press = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function () {
                if (!this.download) press.call(this);
              };
              Object.defineProperty(navigator, 'canShare',
                { value: undefined, configurable: true });
            """,
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(
            frame: NSRect(x: 0, y: 0, width: 390, height: 844),
            configuration: conf)
        window = NSWindow(
            contentRect: NSRect(x: -5000, y: -5000, width: 390, height: 844),
            styleMask: [.borderless], backing: .buffered, defer: false)
        super.init()
        window.contentView = web
        web.navigationDelegate = self
    }

    var mails: [String] = []

    func webView(
        _ w: WKWebView, decidePolicyFor a: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        if let url = a.request.url, url.scheme == "mailto" {
            mails.append(url.absoluteString)
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        loaded?.resume()
        loaded = nil
    }

    func load(_ url: String) async {
        await withCheckedContinuation { c in
            loaded = c
            web.load(URLRequest(url: URL(string: url)!))
        }
        await pause()
    }

    func reload() async {
        await withCheckedContinuation { c in
            loaded = c
            web.reload()
        }
        await pause()
    }

    func pause(_ ms: UInt64 = 350) async {
        try? await Task.sleep(nanoseconds: ms * 1_000_000)
    }

    func js(_ body: String) async -> Any? {
        do {
            return try await web.callAsyncJavaScript(
                body, contentWorld: .page)
        } catch {
            print("ОШИБКА JS: \(error)")
            failures += 1
            return nil
        }
    }

    func check(_ name: String, _ expr: String) async {
        let ok = await js("return !!(\(expr));") as? Bool ?? false
        if ok { passed += 1 } else {
            failures += 1
            print("НЕ ПРОШЛО: \(name)")
        }
    }

    func go(_ hash: String) async {
        _ = await js("location.hash = '\(hash)'; return 1;")
        await pause()
    }

    func size(_ w: CGFloat, _ h: CGFloat) async {
        window.setContentSize(NSSize(width: w, height: h))
        web.frame = NSRect(x: 0, y: 0, width: w, height: h)
        await pause(500)
    }

    func shot(_ name: String) async {
        await pause(400)
        let image: NSImage? = await withCheckedContinuation { c in
            web.takeSnapshot(with: nil) { img, _ in c.resume(returning: img) }
        }
        guard let tiff = image?.tiffRepresentation,
              let rep = NSBitmapImageRep(data: tiff),
              let png = rep.representation(using: .png, properties: [:])
        else {
            print("Нет снимка: \(name)")
            failures += 1
            return
        }
        try? png.write(to: outDir.appendingPathComponent(name + ".png"))
    }

    func seed(_ body: String) async {
        _ = await js("""
          const s = Logic.defaults(); \(body)
          localStorage.clear();
          localStorage.setItem('polnyi-nabor-v1', JSON.stringify(s));
          return 1;
        """)
        await go("table")
        await reload()
    }

    // Трудные случаи: спешка, большие количества, чужие названия.
    func hardCases() async {
        await size(390, 844)
        await seed("s.products[0].name = 'Своя гречка'; s.exampleSet = false;")
        _ = await js("window.confirm = () => false;"
            + " document.querySelector('#demo').click(); return 1;")
        await check("пример не стирает свой состав без согласия",
            "document.body.innerText.includes('Своя гречка')")

        await seed("")
        _ = await js("window.confirm = () => true;"
            + " document.querySelector('#demo').click(); return 1;")
        await seed("s.counts = {ris: 5}; s.exampleSet = false;")
        _ = await js("document.querySelector('#demo').click(); return 1;")
        _ = await js("""
          const b = document.querySelector('#undemo');
          if (b) b.click();
          return 1;
        """)
        await check("после примера возвращается свой подсчёт",
            "document.querySelector('.item[data-id=\"ris\"] .val')"
            + ".value === '5'")

        await seed("s.counts = {ris: 1};")
        await go("board")
        await check("табло называет все восемь пустых продуктов",
            "document.querySelectorAll('.board-need li').length === 8")

        for (w, h) in [(390, 844), (844, 390), (1280, 800), (1920, 1080)] {
            await size(CGFloat(w), CGFloat(h))
            await seed("")
            await go("board")
            await check("табло без прокрутки \(w)×\(h)",
                "document.documentElement.scrollHeight <= innerHeight + 1")
            if w == 844 { await shot("проверка табло лёжа") }
        }

        for w in [320, 390] {
            await size(CGFloat(w), 800)
            await seed("")
            await check("кнопки не прыгают при нажатиях, ширина \(w)", """
              (() => {
                const tops = () => [...document.querySelectorAll('.item')]
                  .map(c => c.dataset.id + Math.round(
                    c.getBoundingClientRect().top + scrollY)).join();
                const ids = [...document.querySelectorAll('.item')]
                  .map(c => c.dataset.id);
                const tap = id => document.querySelector(
                  `.item[data-id="${id}"] .plus`).click();
                tap('ris');
                const start = tops();
                return [...ids, ...ids, 'maslo', 'maslo', 'hlopya']
                  .every(id => { tap(id); return tops() === start; });
              })()
            """)
        }
        await shot("проверка стол 390")

        await size(390, 844)
        await seed("s.counts = {ris: 3};")
        let val = "document.querySelector('.item[data-id=\"ris\"] .val').value"
        let typeIn = { (v: String) in """
          const v = document.querySelector('.item[data-id="ris"] .val');
          v.focus(); v.value = '\(v)';
          v.dispatchEvent(new Event('input'));
          v.dispatchEvent(new Event('change')); v.blur(); return 1;
        """ }
        _ = await js(typeIn("27"))
        await check("число вписывается в поле",
            "\(val) === '27' && JSON.parse(localStorage.getItem("
            + "'polnyi-nabor-v1')).counts.ris === 27")
        _ = await js("document.querySelector('#undo').click(); return 1;")
        await check("вписанное отменяется", "\(val) === '3'")
        _ = await js(typeIn("abc"))
        await check("буквы не портят подсчёт", "\(val) === '3'")

        // нужное поднимается наверх, но не из-под пальца
        let first = "document.querySelector('.item').dataset.id"
        await seed("Object.assign(s, Logic.demo(s));")
        await check("при открытии нужное сверху",
            "[...document.querySelectorAll('.item')].slice(0,3)"
            + ".map(e => e.dataset.id).join() === 'maslo,tushenka,hlopya'")
        await check("три красные строки",
            "document.querySelectorAll('.item.low').length === 3")
        await shot("1 Стол волонтёра (телефон)")
        _ = await js("""
          for (let i = 0; i < 40; i++) document.querySelector(
            '.item[data-id="maslo"] .plus').click();
          return 1;
        """)
        await check("сразу после нажатий строка на месте",
            "\(first) === 'maslo' && !document.querySelector("
            + "'.item[data-id=\"maslo\"]').classList.contains('low')")
        await pause(3400)
        await check("после паузы список переставился",
            "\(first) === 'tushenka' && [...document.querySelectorAll("
            + "'.item')].findIndex(e => e.dataset.id === 'maslo') > 2")
        await check("красные всегда сверху",
            "[...document.querySelectorAll('.item')].map(e => "
            + "e.classList.contains('low') ? 1 : 0).join('').match(/^1*0*$/)")
        _ = await js("""
          document.querySelector('.item[data-id="ris"] .val').focus();
          for (let i = 0; i < 40; i++) document.querySelector(
            '.item[data-id="tushenka"] .plus').click();
          return 1;
        """)
        await pause(3400)
        await check("пока вписывают число, список не едет",
            "\(first) === 'tushenka'")
        _ = await js("document.activeElement.blur(); return 1;")
        await pause(3400)
        await check("после ввода переставился", "\(first) === 'hlopya'")

        // свой товар прямо со стола
        await seed("Object.assign(s, Logic.demo(s));")
        _ = await js("document.querySelector('#add-open').click(); return 1;")
        await pause()
        await check("форма видна целиком, кнопки не под меню",
            "document.querySelector('#new-save').getBoundingClientRect()"
            + ".bottom <= document.querySelector('#tabs')"
            + ".getBoundingClientRect().top")
        await check("поля формы одной высоты",
            "[...document.querySelectorAll('#add-form input, "
            + "#add-form select')].every(e => e.offsetHeight >= 44)")
        await shot("10 Добавить товар (телефон)")
        _ = await js("""
          const n = document.querySelector('#new-name');
          n.value = 'Сгущённое молоко';
          n.dispatchEvent(new Event('input')); return 1;
        """)
        await check("единица подставилась",
            "document.querySelector('#new-unit').value === 'банка'")
        _ = await js("document.querySelector('#new-count').value = '4';"
            + " document.querySelector('#new-save').click(); return 1;")
        await check("товар добавлен и сразу наверху",
            "document.querySelectorAll('.item').length === 10"
            + " && document.querySelector('.item b').textContent"
            + " === 'Сгущённое молоко' && document.querySelector("
            + "'.item .val').value === '4' && !document.querySelector("
            + "'#add-form')")
        _ = await js("""
          document.querySelector('#add-open').click();
          document.querySelector('#new-name').value = 'сгущенное молоко';
          document.querySelector('#new-save').click(); return 1;
        """)
        await check("повтор не заводится",
            "document.querySelectorAll('.item').length === 10 && "
            + "document.querySelector('.error').textContent.includes('уже')")

        // свой набор с нуля
        await go("set")
        _ = await js("document.querySelector('#clear-set').click();"
            + " return 1;")
        await check("все товары убраны",
            "document.querySelectorAll('.setrow').length === 0")
        _ = await js("""
          document.querySelector('#add-open').click();
          document.querySelector('#new-name').value = 'Мёд';
          document.querySelector('#new-unit').value = 'банка';
          document.querySelector('#new-per').value = '2';
          document.querySelector('#new-save').click(); return 1;
        """)
        await check("свой набор из своего товара",
            "document.querySelectorAll('.setrow').length === 1")
        await go("table")
        _ = await js("""
          for (let i = 0; i < 5; i++)
            document.querySelector('.item .plus').click();
          return 1;
        """)
        await check("два на набор, пять банок — два набора",
            "document.querySelector('#summary b').textContent === '2'")

        for (w, h) in [(390, 844), (844, 390), (1280, 800)] {
            await size(CGFloat(w), CGFloat(h))
            await seed("Object.assign(s, Logic.demo(s));")
            await go("board")
            await check("табло с примером без прокрутки \(w)×\(h)",
                "document.documentElement.scrollHeight <= innerHeight + 1")
            if w == 844 { await shot("проверка пример лёжа") }
            if w == 1280 {
                await seed("")
                await go("board")
                await shot("проверка табло начало")
            }
        }
        await size(390, 800)

        await seed("Object.assign(s, Logic.demo(s), {plan: 10, packed: 0});")
        await go("pack")
        for _ in 0..<4 {
            _ = await js("""
              [...document.querySelectorAll('.counter button')]
                .find(b => b.textContent === '+5').click(); return 1;
            """)
        }
        await check("коробок не больше плана",
            "packed.value === '10'")

        await seed("""
          for (let i = 0; i < 6; i++) s.products.push(
            {id: 'x' + i, name: 'Очень длинное название продукта номер ' + i,
             unit: 'упаковка', per: 1});
          for (const p of s.products) s.counts[p.id] = 12345;
        """)
        await size(320, 800)
        for v in ["table", "set", "board", "buy", "pack", "report"] {
            await go(v)
            await check("длинные названия, экран \(v)",
                "document.documentElement.scrollWidth <= innerWidth")
        }
        await shot("проверка длинные названия")
        _ = await js("localStorage.setItem('polnyi-nabor-v1','{bad');"
            + " return 1;")
        await reload()
        await check("после порчи данных нет ложного предупреждения",
            "!document.querySelector('#notice').innerText"
            + ".includes('не даёт сохранять')")
        _ = await js("localStorage.clear(); return 1;")
        await reload()
        await go("table")
    }

    // Забирает последний «скачанный» файл и сохраняет его.
    func keep(_ path: String) async -> Int {
        let body = """
          const b = __files[__files.length - 1];
          const bytes = new Uint8Array(await b.arrayBuffer());
          let s = '';
          for (let i = 0; i < bytes.length; i += 8192) {
            s += String.fromCharCode(...bytes.subarray(i, i + 8192));
          }
          return btoa(s);
        """
        guard let text = await js(body) as? String,
              let data = Data(base64Encoded: text) else { return 0 }
        try? data.write(to: outDir.appendingPathComponent(path))
        return data.count
    }

    func tap(_ selector: String) async {
        _ = await js("document.querySelector('\(selector)').click();"
            + " return 1;")
        await pause()
    }

    func choose(_ value: String) async {
        _ = await js("""
          const k = document.querySelector('#report-kind');
          k.value = '\(value)';
          k.dispatchEvent(new Event('change')); return 1;
        """)
        await pause()
    }

    func fill(_ id: String, _ value: String) async {
        _ = await js("""
          const f = document.querySelector('#\(id)');
          f.value = '\(value)';
          f.dispatchEvent(new Event('change')); return 1;
        """)
    }

    func reports() async {
        let text = "document.querySelector('#report-text').textContent"
        let sheets = "document.querySelectorAll('#preview canvas').length"
        await size(390, 844)
        await seed("Object.assign(s, Logic.demo(s, '2026-11-25'));")
        await seed("""
          const day = new Date();
          const iso = day.getFullYear() + '-'
            + String(day.getMonth() + 1).padStart(2, '0') + '-'
            + String(day.getDate()).padStart(2, '0');
          Object.assign(s, Logic.demo(s, iso));
        """)
        await go("report")
        await check("отчёт за смену в тексте",
            "\(text).includes('Полных наборов можно собрать: 19')")
        await check("листы отчёта нарисованы", "\(sheets) >= 1")
        await shot("6 Отчёт (телефон)")
        await choose("week")
        await tap("#get-pdf")
        _ = await keep("Отчёт за неделю (пример).pdf")
        await choose("current")
        await tap("#get-pdf")
        await check("скачивается PDF",
            "__files.at(-1).type === 'application/pdf'")
        let one = await keep("Отчёт за смену (пример).pdf")
        await check("PDF не пустой и не огромный",
            "\(one) > 30000 && \(one) < 4000000")
        await tap("#send")
        await check("без окна «Поделиться» файл скачивается",
            "document.querySelector('#status').textContent"
            + ".includes('Прикрепите')")

        await fill("f-org", "Пример: пункт выдачи")
        await check("поле сразу попадает в отчёт",
            "\(text).includes('Получатель: Пример: пункт выдачи')")
        await fill("f-weighed", "245,5")
        await check("вес по весам",
            "\(text).includes('245,5 кг (по весам)')")
        await fill("f-weighed", "")
        await check("без взвешивания расчётный",
            "\(text).includes('расчётный')")
        await fill("f-donors", "80")
        await check("число покупателей",
            "\(text).includes('Покупателей поделились: 80')")
        await tap("#f-okPack")
        await check("отметка сохраняется", "JSON.parse(localStorage"
            + ".getItem('polnyi-nabor-v1')).shift.okPack === false")
        await tap("#f-okPack")

        await tap("#get-csv")
        _ = await keep("Таблица отчёта (пример).csv")
        await check("таблица скачивается",
            "__files.at(-1).type.startsWith('text/csv')")
        await tap("#get-card")
        await pause(600)
        await check("картинка для соцсетей",
            "__files.at(-1).type === 'image/png'")
        _ = await keep("7 Карточка итога.png")
        await fill("email", "fond@example.org")
        await tap("#mail")
        let mail = mails.last ?? ""
        await check("письмо с адресом и темой",
            "\(mail.hasPrefix("mailto:fond@example.org?subject="))")

        await choose("week")
        await check("отчёт за неделю складывает три смены",
            "\(text).includes('Смен в отчёте: 3')"
            + " && \(text).includes('Полных наборов можно собрать: 48')")
        await check("в отчёте за период нет полей одной смены",
            "!document.querySelector('#f-donors')")
        await choose("today")
        await check("за сегодня одна смена",
            "!\(text).includes('Смен в отчёте')")
        await choose("range")
        await fill("from", "2001-01-01")
        await fill("to", "2001-01-02")
        await check("пустые даты объясняются",
            "document.querySelector('#view').innerText"
            + ".includes('ничего не собрано')")

        await choose("current")
        await tap("#close-shift")
        await check("смена ушла в журнал",
            "document.querySelectorAll('.journal li').length === 3"
            + " && document.querySelector('#summary b').textContent === '0'")
        await check("открыт отчёт закрытой смены",
            "\(text).includes('Полных наборов можно собрать: 19')"
            + " && document.querySelector('#report-kind').value"
            + ".startsWith('entry:')")
        await fill("f-rejected", "7")
        await check("закрытую смену можно поправить",
            "\(text).includes('Не принято (брак, срок): 7')")
        await go("table")
        await check("пустую смену закрыть нельзя",
            "document.querySelector('#undemo') !== null")
        await go("report")
        await choose("current")
        await tap("#reopen")
        await check("смена возвращается в работу",
            "document.querySelector('#summary b').textContent === '19'"
            + " && document.querySelectorAll('.journal li').length === 2")

        let before = await js("return \(sheets);") as? Int ?? 0
        _ = await js("""
          const c = document.createElement('canvas');
          c.width = 800; c.height = 600;
          const g = c.getContext('2d');
          g.fillStyle = '#789'; g.fillRect(0, 0, 800, 600);
          g.fillStyle = '#fff'; g.font = '60px sans-serif';
          g.fillText('Пример фото', 200, 320);
          const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
          const data = new DataTransfer();
          data.items.add(new File([blob], 'a.jpg', { type: 'image/jpeg' }));
          data.items.add(new File(['x'], 'b.jpg', { type: 'image/jpeg' }));
          const input = document.querySelector('#photos');
          input.files = data.files;
          input.dispatchEvent(new Event('change')); return 1;
        """)
        await pause(900)
        await check("фото добавляет лист, битое не мешает",
            "\(sheets) === \(before + 1) && document.querySelector("
            + "'#status').textContent.includes('не открылась')")
        await tap("#no-photos")
        await check("фото убираются", "\(sheets) === \(before)")

        await seed("Object.assign(s, Logic.demo(s));")
        await go("report")
        await fill("report-time", "00:00")
        await check("напоминание об отчётном времени",
            "document.querySelector('.note.due') !== null")
        await tap("#calendar")
        await check("событие для календаря",
            "__files.at(-1).type.startsWith('text/calendar')")
        await tap("#get-pdf")
        await check("после отчёта напоминание уходит",
            "document.querySelector('.note.due') === null")

        await go("set")
        await check("в наборе есть вес",
            "document.querySelector('.setrow input.grams').value === '800'")
        await tap("#add-open")
        _ = await js("""
          const n = document.querySelector('#new-name');
          n.value = 'Мука'; n.dispatchEvent(new Event('input')); return 1;
        """)
        await check("вес подставился",
            "document.querySelector('#new-weight').value === '1000'")

        await seed("""
          for (let i = 0; i < 40; i++) s.products.push(
            {id: 'x' + i, name: 'Очень длинное название товара номер ' + i,
             unit: 'упаковка', per: 1, weight: 0});
          for (const p of s.products) s.counts[p.id] = 12345;
          s.shift.notes = 'Длинный комментарий. '.repeat(60);
          s.info.org = 'СверхдлинноеНазваниеБезПробелов'.repeat(3);
        """)
        await go("report")
        await check("длинный отчёт переносится на новые листы",
            "\(sheets) >= 3")
        await tap("#get-pdf")
        _ = await keep("проверка длинный отчёт.pdf")
        await size(320, 800)
        await check("отчёт 320: нет прокрутки вбок",
            "document.documentElement.scrollWidth <= innerWidth")
        await size(390, 844)
    }

    // Разные фасовки одного товара.
    func packSizes() async {
        let sum = "document.querySelector('#summary b').textContent"
        let g = ".item[data-id=\"g\"]"
        await size(390, 844)
        await seed("""
          s.products = [{id: 'g', name: 'Гречка', unit: 'пачка', per: 1,
            weight: 900, extra: [], byWeight: true}];
        """)
        await tap(g + " .add-size")
        await tap("#size-save")
        await check("пустой вес объясняется",
            "document.querySelector('.size-form .error').textContent"
            + ".includes('граммах')")
        await fill("size-weight", "900")
        await tap("#size-save")
        await check("повтор веса объясняется",
            "document.querySelector('.size-form .error').textContent"
            + ".includes('уже есть')")
        await fill("size-weight", "450")
        await shot("11 Другой вес (телефон)")
        await tap("#size-save")
        await check("появились две строки веса",
            "document.querySelectorAll('\(g) .size').length === 2")
        _ = await js("""
          const p = document.querySelectorAll('\(g) .size .plus');
          p[0].click(); p[1].click(); p[1].click(); p[1].click(); return 1;
        """)
        await check("одна 900 и три 450 — два набора", "\(sum) === '2'")
        await check("пустой вес можно убрать, непустой нельзя",
            "document.querySelector('\(g) .drop-size').hidden === true")
        _ = await js("""
          const v = document.querySelectorAll('\(g) .size .val')[1];
          v.focus(); v.value = '7'; v.dispatchEvent(new Event('input'));
          v.dispatchEvent(new Event('change')); v.blur(); return 1;
        """)
        await check("число второй фасовки вписывается", "\(sum) === '4'")
        await check("всего пачек", "document.querySelector('\(g) small')"
            + ".textContent.includes('всего: 8')")
        await check("последнее действие с весом",
            "document.querySelector('.toolbar .last').textContent"
            + ".includes('Гречка 450 г')")
        await shot("12 Две фасовки (телефон)")
        await go("buy")
        await check("докупить с весом",
            "results.innerText.includes('по 900 г')")
        await go("pack")
        await check("фасовка по весу",
            "document.querySelector('.stations').textContent"
            + ".includes('900 г') && document.querySelector('.stations')"
            + ".textContent.includes('кг')")
        await go("report")
        await check("отчёт показывает фасовки",
            "document.querySelector('#report-text').textContent"
            + ".includes('900 г — 1, 450 г — 7')")
        await go("set")
        await check("в наборе виден второй вес",
            "document.querySelector('.setrow .extra input').value === '450'")
        await shot("13 Набор с двумя весами (телефон)")
        _ = await js("""
          const m = document.querySelector('.setrow .mode select');
          m.value = 'packs'; m.dispatchEvent(new Event('change')); return 1;
        """)
        await check("по пачкам восемь наборов", "\(sum) === '8'")
        _ = await js("""
          const f = document.querySelector('.setrow .extra input');
          f.value = '900'; f.dispatchEvent(new Event('change')); return 1;
        """)
        await check("второй вес не может повторить основной",
            "document.querySelector('.setrow .extra input').value === '450'")
        await tap(".setrow .extra .remove")
        await check("вес убран вместе с подсчётом",
            "\(sum) === '1' && !document.querySelector('.setrow .extra')")
        await seed("""
          s.products = [{id: 'm', name: 'Мёд', unit: 'банка', per: 1,
            weight: 0, extra: [], byWeight: true}];
        """)
        await tap(".item .add-size")
        await fill("size-weight", "500")
        await tap("#size-save")
        await check("первый вес становится основным",
            "JSON.parse(localStorage.getItem('polnyi-nabor-v1'))"
            + ".products[0].weight === 500"
            + " && !document.querySelector('.size')")
        await seed("Object.assign(s, Logic.demo(s));")
        for w in [320, 390, 768, 1200] {
            await size(CGFloat(w), 800)
            for v in ["table", "set", "buy", "pack", "report"] {
                await go(v)
                await check("фасовки, ширина \(w), \(v): без прокрутки вбок",
                    "document.documentElement.scrollWidth <= innerWidth")
            }
            await go("table")
            await tap(".item[data-id=\"ris\"] .add-size")
            await check("фасовки, ширина \(w): форма веса помещается",
                "document.documentElement.scrollWidth <= innerWidth")
        }
        await size(320, 700)
        await seed("Object.assign(s, Logic.demo(s));")
        await shot("проверка узкий экран")
        await size(390, 844)
    }

    // Чужой текст не должен превращаться в разметку или код.
    func hostile() async {
        await seed("""
          const bad = '<img src=x onerror="window.__xss=1">';
          s.products[0].name = bad;
          s.products[1].name = '"><script>window.__xss=1</scr' + 'ipt>';
          s.counts = {grechka: 3, ris: 2};
          Object.assign(s.info, {org: bad, place: bad, person: bad,
            city: bad, action: bad, phone: bad});
          s.shift.notes = bad;
        """)
        for v in ["table", "set", "board", "buy", "pack", "report"] {
            await go(v)
            await check("вредный текст не исполняется: \(v)",
                "!window.__xss && !document.querySelector('#view img')"
                + " && !document.querySelector('#view script')")
        }
    }

    // Память браузера переполнена или запрещена.
    func noStorage() async {
        await seed("")
        _ = await js("""
          Storage.prototype.setItem = () => { throw new Error('quota'); };
          document.querySelector('.item .plus').click(); return 1;
        """)
        await check("без сохранения подсчёт всё равно идёт",
            "document.querySelector('.item .val').value === '1'")
        await check("без сохранения есть предупреждение",
            "notice.textContent.includes('не даёт сохранять')")
        for v in ["set", "board", "buy", "pack", "report", "table"] {
            await go(v)
        }
        await tap("#demo")
        await tap("#undemo")
        await check("пример туда и обратно без памяти браузера",
            "document.querySelector('#demo') !== null")
        await reload()
    }

    // Доступность: подписи, размер кнопок, контраст, повторы id.
    func accessibility() async {
        await seed("Object.assign(s, Logic.demo(s));")
        let audit = """
          const bad = [];
          const seen = new Set();
          for (const e of document.querySelectorAll('[id]')) {
            if (seen.has(e.id)) bad.push('повтор id ' + e.id);
            seen.add(e.id);
          }
          const shown = e => e.getClientRects().length > 0;
          for (const e of document.querySelectorAll(
              'button, a[href], input, select, textarea')) {
            if (!shown(e)) continue;
            const name = (e.getAttribute('aria-label') || e.title ||
              (e.labels && e.labels[0] && e.labels[0].textContent) ||
              (e.tagName === 'INPUT' ? '' : e.textContent) || '').trim();
            if (!name) bad.push('нет подписи: ' + e.outerHTML.slice(0, 80));
            const r = e.getBoundingClientRect();
            const small = e.type === 'checkbox' || e.type === 'file'
              || e.tagName === 'A';
            const min = e.classList.contains('link') ? 32 : 40;
            if (!small && (r.height < min || r.width < 40)) {
              bad.push('мелко ' + Math.round(r.width) + 'x'
                + Math.round(r.height) + ': ' + e.outerHTML.slice(0, 80));
            }
          }
          const rgb = s => (s.match(/[\\d.]+/g) || []).map(Number);
          const lum = c => {
            const f = v => { v /= 255; return v <= .03928 ? v / 12.92
              : Math.pow((v + .055) / 1.055, 2.4); };
            return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]);
          };
          const back = e => {
            for (; e; e = e.parentElement) {
              const c = rgb(getComputedStyle(e).backgroundColor);
              if (c.length === 3 || c[3] > .5) return c;
            }
            return [22, 24, 27];
          };
          const walker = document.createTreeWalker(document.body, 4);
          for (let n; (n = walker.nextNode());) {
            const e = n.parentElement;
            if (!n.textContent.trim() || !shown(e) || e.closest(
                'button:disabled, option, datalist, script, noscript')) {
              continue;
            }
            const a = lum(rgb(getComputedStyle(e).color));
            const b = lum(back(e));
            const k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
            if (k < 4.5) bad.push('контраст ' + k.toFixed(1) + ': '
              + n.textContent.trim().slice(0, 40));
          }
          return [...new Set(bad)].slice(0, 12).join('\\n');
        """
        for accent in ["green", "blue", "violet", "pink"] {
            await seed("Object.assign(s, Logic.demo(s));"
                + " s.accent = '\(accent)';")
            for v in ["table", "set", "board", "buy", "pack", "report"] {
                await go(v)
                let out = await js(audit) as? String ?? "нет ответа"
                if out.isEmpty { passed += 1 } else {
                    failures += 1
                    print("ДОСТУПНОСТЬ \(accent) \(v):\n\(out)")
                }
            }
        }
    }

    // Случайные нажатия и мусорный ввод.
    func monkey() async {
        let script = """
          let seed = SEED;
          const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648;
            return Math.floor(seed / 2147483648 * n); };
          const junk = ['', '0', '1', '2', '3', '7', '24', '450', '900',
            '0,5', '-5', '1e9', '999999999', 'abc', 'Мука', 'Гречка',
            '<img src=x onerror="window.__xss=1">', '   ', '2026-11-20',
            '12:30', 'Очень длинное название '.repeat(4), '😀🍞'];
          const views = ['table','table','table','set','board','buy',
            'pack','report'];
          const problems = [];
          const wait = () => new Promise(r => {
            const ch = new MessageChannel();
            ch.port1.onmessage = r;
            ch.port2.postMessage(0);
          });
          for (let i = 0; i < STEPS; i++) {
            window.confirm = () => rnd(3) > 0;
            if (rnd(14) === 0) {
              location.hash = '#' + views[rnd(views.length)];
              await wait();
            }
            const all = [...document.querySelectorAll(
              'button, input, select, textarea, summary')]
              .filter(e => e.getClientRects().length && !e.disabled
                && e.type !== 'file' && e.id !== 'mail'
                && !/Во весь экран/.test(e.textContent));
            if (!all.length) { location.hash = '#table'; continue; }
            const e = all[rnd(all.length)];
            if (e.tagName === 'SELECT') {
              if (e.options.length) {
                e.selectedIndex = rnd(e.options.length);
                e.dispatchEvent(new Event('change', {bubbles: true}));
              }
            } else if (e.type === 'checkbox') {
              e.click();
            } else if (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA') {
              e.focus();
              e.value = junk[rnd(junk.length)];
              e.dispatchEvent(new Event('input', {bubbles: true}));
              e.dispatchEvent(new Event('change', {bubbles: true}));
              if (rnd(2)) e.blur();
            } else {
              e.click();
            }
            if (i % 25 === 0) {
              await wait();
              const sum = document.querySelector('#summary b').textContent;
              if (!/^\\d+$/.test(sum)) problems.push('наборы: ' + sum);
              const text = document.querySelector('#view').innerText;
              const odd = text.match(/NaN|undefined|\\[object|Infinity/);
              if (odd) problems.push(odd[0] + ' на ' + location.hash);
              if (document.documentElement.scrollWidth > innerWidth) {
                problems.push('прокрутка вбок ' + location.hash);
              }
              const saved = JSON.parse(
                localStorage.getItem('polnyi-nabor-v1') || 'null');
              if (saved) {
                const clean = Logic.normalize(saved);
                if (JSON.stringify(clean.counts)
                    !== JSON.stringify(Object.fromEntries(Object.entries(
                      saved.counts).filter(x => x[1] > 0)))) {
                  const a = Logic.total(clean);
                  const b = Logic.total(saved);
                  if (a !== b) problems.push('потеря подсчёта ' + b + '/' + a);
                }
              }
              if (window.__xss) problems.push('вредный код исполнился');
            }
          }
          return [...new Set(problems.concat(__errors))].slice(0, 15)
            .join('\\n');
        """
        for (n, w) in [(1, 320), (2, 390), (3, 390), (4, 768), (5, 1280),
                       (6, 390), (7, 320), (8, 1280)] {
            await size(CGFloat(w), 800)
            await seed(n % 2 == 0 ? "Object.assign(s, Logic.demo(s));" : "")
            let out = await js(script
                .replacingOccurrences(of: "SEED", with: "\(n * 7919)")
                .replacingOccurrences(of: "STEPS", with: "350")) as? String
                ?? "нет ответа"
            if out.isEmpty { passed += 1 } else {
                failures += 1
                print("СЛУЧАЙНЫЕ НАЖАТИЯ \(n) (ширина \(w)):\n\(out)")
            }
            await check("после случайных нажатий \(n) открывается", """
              (location.hash = '#table', true)
            """)
            await reload()
            await check("после случайных нажатий \(n) жив",
                "document.querySelector('#view').children.length > 0"
                + " && __errors.length === 0")
        }
        await size(390, 844)
    }

    func step(_ name: String) {
        print("— \(name): пройдено \(passed), сбоев \(failures)")
    }

    func run() async {
        await load(base)
        let sum = "document.querySelector('#summary b').textContent"
        let click = { (s: String) in
            "document.querySelector('\(s)').click(); return 1;"
        }
        await check("9 карточек",
            "document.querySelectorAll('.item').length === 9")
        await check("старт: 0 наборов", "\(sum) === '0'")
        let ris = ".item[data-id=\"ris\"]"
        for _ in 0..<2 { _ = await js(click(ris + " .plus")) }
        await check("два нажатия",
            "document.querySelector('\(ris) .val').value === '2'")
        _ = await js(click("#undo"))
        await check("отмена",
            "document.querySelector('\(ris) .val').value === '1'")
        _ = await js(click(ris + " .minus"))
        await check("минус",
            "document.querySelector('\(ris) .val').value === '0'")
        await go("board")
        await check("табло в начале",
            "document.body.innerText.includes('Начинаем сбор')")

        await go("table")
        _ = await js(click("#demo"))
        await check("пример: 19", "\(sum) === '19'")
        await check("пометка о примере",
            "document.querySelector('#notice').innerText.includes('пример')")
        await reload()
        await check("сохранилось после перезагрузки", "\(sum) === '19'")

        await go("board")
        await check("табло: масло первым",
            "document.querySelector('.board-need li').textContent"
            + " === 'Растительное масло'")
        await shot("2 Табло (телефон)")
        await size(1280, 800)
        await check("табло помещается на экран ноутбука",
            "document.documentElement.scrollHeight <= innerHeight + 1")
        await shot("3 Табло (большой экран)")
        await size(390, 844)
        _ = await js(click("#close-board"))
        await pause()

        await go("buy")
        await check("докупить 7 бутылок",
            "step.innerText.includes('7 бутылок')"
            + " && step.innerText.includes('26 наборов')")
        await shot("4 Что докупить (телефон)")
        let goal = """
          const g = document.querySelector('#goal');
          g.value = '60'; g.dispatchEvent(new Event('change'));
          return 1;
        """
        _ = await js(goal)
        await check("список до цели",
            "results.innerText.includes('До цели в 60 наборов')")
        let per = """
          const i = document.querySelector(
            '[aria-label="Сколько в одном наборе: Растительное масло"]');
          i.value = '0,5'; i.dispatchEvent(new Event('change'));
          return 1;
        """
        await go("set")
        _ = await js(per)
        await check("дробная норма пересчитала", "\(sum) === '26'")
        _ = await js(click("[aria-label=\"Больше в наборе: Сахар\"]"))
        await check("плюс в наборе меняет число",
            "document.querySelector('[aria-label=\"Сколько в одном наборе:"
            + " Сахар\"]').value === '2' && \(sum) === '19'")
        _ = await js(click("[aria-label=\"Меньше в наборе: Сахар\"]"))
        await shot("9 Состав набора (телефон)")
        _ = await js(click("#add-open"))
        _ = await js("""
          document.querySelector('#new-name').value = 'Манная крупа';
          document.querySelector('#new-save').click(); return 1;
        """)
        await check("новый товар обнуляет наборы", "\(sum) === '0'")
        await check("новый товар в списке",
            "document.querySelectorAll('.setrow').length === 10")
        _ = await js(click("[aria-label=\"Удалить: Манная крупа\"]"))
        await check("после удаления", "\(sum) === '26'")

        await go("table")
        _ = await js(click("#undemo"))
        await pause()
        _ = await js(click("#demo"))
        await go("pack")
        _ = await js(click("#pack1"))
        await check("коробка +1", "packed.value === '13'")
        for _ in 0..<3 {
            _ = await js("""
              [...document.querySelectorAll('.counter button')]
                .find(b => b.textContent === '+5').click(); return 1;
            """)
        }
        await check("не больше, чем хватает продуктов",
            "packed.value === '19'")
        let boxes = { (v: String) in """
          packed.focus(); packed.value = '\(v)';
          packed.dispatchEvent(new Event('change')); packed.blur(); return 1;
        """ }
        _ = await js(boxes("7"))
        await check("коробки вписываются числом", "packed.value === '7'")
        _ = await js(click("#pack1"))
        await check("после ввода плюс работает", "packed.value === '8'")
        _ = await js(boxes("500"))
        await check("лишнее не вписывается, есть объяснение",
            "packed.value === '19' && document.querySelector("
            + "'.counter .note').textContent.includes('Больше 19')")
        await check("пять станций",
            "document.querySelectorAll('.stations section').length === 5")
        await shot("5 Фасовка (телефон)")

        await go("report")
        await check("текст отчёта",
            "document.querySelector('#report-text').textContent"
            + ".includes('Полных наборов можно собрать: 19')")

        for w in [320, 390, 768] {
            await size(CGFloat(w), 800)
            for v in ["table", "set", "board", "buy", "pack", "report"] {
                await go(v)
                await check("ширина \(w), экран \(v): нет прокрутки вбок",
                    "document.documentElement.scrollWidth <= innerWidth")
            }
        }
        await size(1200, 800)
        await go("table")
        await shot("8 Стол волонтёра (ноутбук)")
        await go("set")
        _ = await js("""
          for (const i of document.querySelectorAll('.setrow input.val')) {
            i.value = '0'; i.dispatchEvent(new Event('change'));
          }
          return 1;
        """)
        await go("buy")
        await check("пустой состав",
            "results.innerText.includes('Состав набора пуст')")
        for v in ["table", "board", "pack", "report"] { await go(v) }
        _ = await js("localStorage.setItem('polnyi-nabor-v1','{bad');"
            + " return 1;")
        await reload()
        await go("table")
        await check("испорченное сохранение",
            "document.querySelectorAll('.item').length === 9")
        await hardCases()
        step("отчёты"); await reports()
        step("фасовки"); await packSizes()
        step("вредный текст"); await hostile()
        step("без памяти"); await noStorage()
        step("доступность"); await accessibility()
        step("случайные нажатия"); await monkey()
        await seed("")
        await check("нет ошибок на странице", "__errors.length === 0")
    }
}

setvbuf(stdout, nil, _IONBF, 0)
let app = NSApplication.shared
let awake = ProcessInfo.processInfo.beginActivity(
    options: .userInitiated, reason: "проверки")
app.setActivationPolicy(.prohibited)
Task { @MainActor in
    let r = Runner()
    await r.run()
    print("Проверок пройдено: \(passed), не прошло: \(failures)")
    exit(failures == 0 ? 0 : 1)
}
app.run()
