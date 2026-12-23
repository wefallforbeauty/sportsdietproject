"""Tests of the app in a real browser (Playwright, headless Chromium).

Run from the repository:  python -m unittest discover tests
Everybody in these tests is made up.
"""
import functools
import http.server
import json
import re
import tempfile
import threading
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
PHONE = {"viewport": {"width": 393, "height": 760}, "device_scale_factor": 2, "has_touch": True,
         "is_mobile": True, "locale": "tr-TR", "timezone_id": "Europe/Istanbul"}
NOW = "2031-03-12T08:00:00+03:00"  # a Wednesday


class Handler(http.server.SimpleHTTPRequestHandler):
    build = "test-1"

    def do_GET(self):
        # Published under a folder, as on GitHub Pages.
        if not self.path.startswith("/sportsdietproject/"):
            return self.send_error(404)
        self.path = self.path.removeprefix("/sportsdietproject")
        if self.path == "/sw.js":
            body = (APP / "sw.js").read_text().replace("__BUILD__", Handler.build).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        return super().do_GET()

    def log_message(self, *args):
        pass


def serve(port=0):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(APP)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class AppTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = serve()
        cls.url = f"http://127.0.0.1:{cls.server.server_address[1]}/sportsdietproject/"
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def open(self, now=NOW, **options):
        """A new, empty device."""
        context = self.browser.new_context(**{**PHONE, **options})
        self.addCleanup(context.close)
        context.set_default_timeout(5000)
        page = context.new_page()
        self.problems, self.requests = [], []
        page.on("pageerror", lambda e: self.problems.append(str(e)))
        page.on("console", lambda m: self.problems.append(m.text) if m.type in ("error", "warning") else None)
        context.on("request", lambda r: self.requests.append(r.url))
        if now:
            page.clock.install(time=now)
        page.goto(self.url)
        page.wait_for_selector("#view > *")
        return page

    def answer(self, page, **more):
        answers = {"birthYear": "1995", "height": "178", "startWeight": "80,5", "bodyFat": "24",
                   "targetLow": "17", "targetHigh": "19", **more}
        page.select_option("#p-sex", "male")
        page.select_option("#p-trainingDays", "4")
        for key, value in answers.items():
            page.fill(f"#p-{key}", value)

    def set_up(self, page, **more):
        self.answer(page, **more)
        page.get_by_role("button", name="Başla").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Yağ verirken kas yapmak")
        page.get_by_role("link", name="Bugün").click()

    def type_in(self, page, **values):
        for key, value in values.items():
            page.fill(f"#f-{key}", value)
            page.locator(f"#f-{key}").blur()
        self.settle(page)

    def settle(self, page):
        """Until everything typed is in the database."""
        page.wait_for_function("""async () => {
          const db = await import('./js/db.js'); await db.readAll(); return true; }""")
        page.evaluate("new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); })")

    def stored(self, page):
        self.settle(page)
        return page.evaluate("async () => (await import('./js/db.js')).readAll()")

    def values(self, page):
        return {r["id"]: r["value"] for r in self.stored(page)["records"]}

    def backup(self, page):
        page.get_by_role("link", name="Ayarlar").click()
        with page.expect_download() as download:
            page.get_by_role("button", name="Yedek al").last.click()
        path = Path(tempfile.mkdtemp()) / download.value.suggested_filename
        download.value.save_as(path)
        return path


class Modules(AppTest):
    """The calculations, called directly."""

    def setUp(self):
        self.page = self.open(now=None)

    def js(self, module, body, arg=None):
        return self.page.evaluate(f"async (arg) => {{ const m = await import('./js/{module}.js'); {body} }}", arg)

    def test_numbers(self):
        cases = [("82,4", False, 82.4), ("82.4", False, 82.4), ("82.400", False, 82.4), ("2.350", True, 2350),
                 ("2,350", True, 2350), ("12.350", True, 12350), ("2350", True, 2350), ("142,5", True, 142.5),
                 (" 2 350 ", True, 2350), ("", True, None), ("0", True, 0), ("80,", False, 80)]
        for text, thousands, expected in cases:
            with self.subTest(text):
                self.assertEqual(self.js("numbers", "return m.parseNumber(arg[0], { thousands: arg[1] })", [text, thousands]), expected)
        for text in ("abc", "-5", "1e3", "82,4,1", "8o", ",5"):
            with self.subTest(text):
                self.assertTrue(self.js("numbers", "return Number.isNaN(m.parseNumber(arg))", text))

    def test_days(self):
        self.assertEqual(self.js("dates", "return m.shiftDay('2028-03-01', -1)"), "2028-02-29")
        self.assertEqual(self.js("dates", "return m.shiftDay('2030-12-31', 1)"), "2031-01-01")
        # just after midnight in Istanbul it is still the day before in UTC
        self.assertEqual(self.js("dates", "return m.dayOf(new Date('2031-03-11T21:30:00Z'))"), "2031-03-12")
        self.assertFalse(self.js("dates", "return m.isDay('2031-02-30')"))

    def test_an_edit_beats_the_value_it_replaces_even_with_a_wrong_clock(self):
        ahead = {"id": "day/2031-03-12/weight", "value": 80, "edited": 10_000_000, "device": "a"}
        new = self.js("records", "return m.edit(arg, arg.id, 81, 'b', 5)", ahead)
        self.assertGreater(new["edited"], ahead["edited"])

    def test_which_records_are_accepted(self):
        good = {"id": "day/2031-03-12/weight", "value": 80, "edited": 5, "device": "a"}
        self.assertTrue(self.js("records", "return m.validRecord(arg)", good))
        for change in ({"id": "day/2031-02-30/weight"}, {"id": "day/2031-03-12/constructor"}, {"id": "profile/__proto__"},
                       {"value": "80"}, {"value": 9000}, {"edited": 0}, {"edited": 1.5}, {"device": "<b>"}, {"id": None}):
            with self.subTest(change):
                self.assertFalse(self.js("records", "return m.validRecord(arg)", {**good, **change}))

    PERSON = {"sex": "male", "birthYear": 1991, "height": 180, "trainingDays": 4, "bodyFat": 25, "targetLow": 17, "targetHigh": 20}

    def ranges(self, weight=80, year=2031, **change):
        return self.js("ranges", "return m.startRanges(...arg)", [{**self.PERSON, **change}, weight, year])

    def test_ranges_worked_out_by_hand(self):
        r = self.ranges()
        # rest: 800 + 1125 - 200 + 5 = 1730; x 1.55 and 1.75 = 2681.5 and 3027.5
        self.assertEqual(r["maintenance"], [2680, 3030])
        self.assertEqual(r["kcal"], [2280, 2730])
        self.assertEqual(r["protein"], [144, 192])
        self.assertEqual(r["proteinFloor"], 128)
        self.assertEqual(r["pace"], [0.2, 0.4])
        self.assertEqual(r["caution"], 2050)  # 30 x 60 kg + 250
        self.assertEqual(r["target"]["weight"], [72.3, 75])  # 60 / 0.83 and 60 / 0.80
        self.assertEqual(r["target"]["ifGuessOff"], [69.4, 78])  # 57.6 / 0.83 and 62.4 / 0.80
        # a woman's formula: 800 + 1125 - 200 - 161 = 1564
        self.assertEqual(self.ranges(sex="female")["maintenance"], [2420, 2740])

    def test_when_no_deficit_is_suggested(self):
        self.assertFalse(self.ranges()["hold"])
        for case in ({"bodyFat": 20}, {"bodyFat": 7, "targetLow": None, "targetHigh": None}, {"weight": 59}):
            with self.subTest(case):
                r = self.ranges(**case)
                self.assertTrue(r["hold"])
                self.assertIsNone(r["pace"])
                self.assertIsNone(r["target"])
        # a light and inactive person is never sent below the caution line
        r = self.ranges(weight=52, sex="female", height=160, trainingDays=0, bodyFat=26, targetLow=22, targetHigh=24)
        self.assertGreaterEqual(r["kcal"][0], r["caution"])

    def test_when_there_are_no_ranges(self):
        self.assertEqual(self.ranges(birthYear=2013)["reason"], "minor")
        self.assertEqual(self.ranges(height=None)["reason"], "missing")
        self.assertNotIn("reason", self.ranges(trainingDays=0))

    def test_week_mean(self):
        days = {"day/2031-03-12/kcal": 2000, "day/2031-03-11/kcal": 2400, "day/2031-03-10/kcal": 600,
                "day/2031-03-10/incomplete": True, "day/2031-03-05/kcal": 9000}
        mean = self.js("ranges", "return m.weekMean((id) => arg[id] ?? null, 'kcal', '2031-03-12')", days)
        self.assertEqual(mean, {"mean": 2200, "days": 2})


class Screens(AppTest):
    def tearDown(self):
        self.assertEqual(self.problems, [])

    def test_first_questions(self):
        page = self.open()
        expect(page.locator("#nav")).to_be_hidden()
        page.get_by_role("button", name="Başla").click()
        expect(page.locator("#p-sex")).to_be_focused()
        self.assertEqual(page.get_by_text("Bu gerekli.").count(), 5)
        self.answer(page, targetLow="21", targetHigh="19")
        page.get_by_role("button", name="Başla").click()
        expect(page.get_by_text("Alt sınır üst sınırdan büyük olamaz.")).to_be_visible()
        page.fill("#p-targetLow", "")
        page.get_by_role("button", name="Başla").click()
        expect(page.get_by_text("İki sınırı da yaz")).to_be_visible()
        self.assertEqual(self.values(page), {})
        self.set_up(page)
        self.assertEqual(self.values(page)["profile/startWeight"], 80.5)
        self.assertEqual(self.values(page)["profile/trainingDays"], 4)

    def test_a_day_is_typed_with_the_keyboard_alone(self):
        page = self.open()
        self.set_up(page)
        page.locator("#f-weight").focus()
        page.keyboard.type("80,2\n2.350\n155\n91,5\n")
        expect(page.locator("#toast")).to_have_text("Kaydedildi")
        self.settle(page)
        page.reload()
        for key, shown in {"weight": "80,2", "kcal": "2350", "protein": "155", "waist": "91,5"}.items():
            expect(page.locator(f"#f-{key}")).to_have_value(shown)
        expect(page.locator("#f-kcal-hint")).to_contain_text("Hedef")
        expect(page.locator("#f-kcal-hint")).to_contain_text("7 gün ort. 2.350 (1 gün)")

    def test_mistakes_are_not_saved(self):
        page = self.open()
        self.set_up(page)
        self.type_in(page, weight="802", kcal="iki bin")
        expect(page.get_by_text("25 ile 350 arasında olmalı")).to_be_visible()
        expect(page.get_by_text("Sayı olarak okuyamadım. Örnek: 2.400")).to_be_visible()
        self.assertNotIn("day/2031-03-12/weight", self.values(page))
        self.type_in(page, weight="80,2")
        expect(page.get_by_text("25 ile 350 arasında olmalı")).to_be_hidden()
        self.assertEqual(self.values(page)["day/2031-03-12/weight"], 80.2)

    def test_other_days_clearing_and_history(self):
        page = self.open()
        self.set_up(page)
        page.get_by_role("button", name="Önceki gün").click()
        expect(page.locator(".day strong")).to_have_text("Dün")
        self.type_in(page, weight="80,9")
        self.type_in(page, weight="80,6")
        page.get_by_role("button", name="Sonraki gün").click()
        expect(page.locator("#f-weight-hint")).to_contain_text("Son: 80,6 (Dün)")
        expect(page.get_by_role("button", name="Sonraki gün")).to_be_disabled()
        page.get_by_role("button", name="Önceki gün").click()
        self.type_in(page, weight="")
        data = self.stored(page)
        self.assertIsNone(self.values(page)["day/2031-03-11/weight"])
        self.assertEqual([r["value"] for r in data["history"] if r["id"] == "day/2031-03-11/weight"], [80.9, 80.6])

    def test_note_is_text_and_an_incomplete_day_leaves_the_mean(self):
        page = self.open()
        self.set_up(page)
        self.type_in(page, kcal="900", note="<img src=x onerror=alert(1)> yulaf")
        page.locator("#f-incomplete").check()
        expect(page.locator("#f-kcal-hint")).not_to_contain_text("7 gün ort.")
        self.settle(page)
        page.reload()
        expect(page.locator("#f-note")).to_have_value("<img src=x onerror=alert(1)> yulaf")
        expect(page.locator("#f-incomplete")).to_be_checked()
        page.locator("#f-incomplete").uncheck()
        expect(page.locator("#f-kcal-hint")).to_contain_text("7 gün ort. 900")

    def test_half_typed_value_survives_leaving_the_app_and_midnight(self):
        page = self.open(now="2031-03-12T23:58:00+03:00")
        self.set_up(page)
        page.fill("#f-protein", "140")  # still in the field
        page.evaluate("""() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
          document.dispatchEvent(new Event('visibilitychange')); }""")
        page.clock.fast_forward("10:00")
        page.evaluate("""() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
          document.dispatchEvent(new Event('visibilitychange')); }""")
        expect(page.locator(".day .quiet")).to_have_text("13 Mart 2031")
        expect(page.locator("#f-protein")).to_have_value("")
        self.assertEqual(self.values(page)["day/2031-03-12/protein"], 140)

    def test_back_button_keeps_a_half_typed_value(self):
        page = self.open()
        self.set_up(page)
        page.fill("#f-kcal", "2100")
        page.go_back()
        expect(page.get_by_role("heading", level=1)).to_have_text("Yağ verirken kas yapmak")
        self.assertEqual(self.values(page)["day/2031-03-12/kcal"], 2100)

    def test_goal_screen_and_english(self):
        page = self.open()
        self.set_up(page)
        page.get_by_role("link", name="Hedef").click()
        for text in ("Günlük kalori", "Günlük protein", "Haftalık kilo değişimi", "Hedef kilo"):
            expect(page.get_by_role("heading", name=text, exact=True)).to_be_visible()
        page.get_by_role("link", name="Ayarlar").click()
        page.select_option("#s-language", "en")
        page.get_by_role("link", name="Goal").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Losing fat while building muscle")
        page.reload()
        expect(page.get_by_role("link", name="Today")).to_be_visible()
        self.assertEqual(page.locator("html").get_attribute("lang"), "en")

    def test_skipping_the_questions(self):
        page = self.open()
        page.get_by_role("button", name="Sonra doldururum").click()
        self.type_in(page, weight="70")
        page.get_by_role("link", name="Hedef").click()
        page.get_by_role("button", name="Bilgileri doldur").click()
        expect(page.locator("#p-sex")).to_be_visible()

    def test_fits_a_narrow_phone(self):
        page = self.open(viewport={"width": 320, "height": 640})
        self.set_up(page)
        for name in ("Bugün", "Hedef", "Ayarlar"):
            page.get_by_role("link", name=name).click()
            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 320, name)


class Backups(AppTest):
    def fill(self, page):
        self.set_up(page)
        self.type_in(page, weight="80,2", kcal="2350", protein="155", waist="91,5", note="İlk gün: şöğüçı 🥣")
        self.type_in(page, weight="80,4")
        page.locator("#f-incomplete").check()
        self.settle(page)

    def test_an_empty_device_gets_everything_back(self):
        page = self.open()
        self.fill(page)
        before = self.stored(page)
        path = self.backup(page)
        self.assertEqual(path.name, "sportsdietproject-2031-03-12.json")
        other = self.open()
        other.set_input_files("[data-restore]", path)
        expect(other.locator("#toast")).to_contain_text("Geri yüklendi")
        self.assertEqual(self.stored(other), before)
        # twice changes nothing
        other.get_by_role("link", name="Ayarlar").click()
        other.set_input_files("[data-restore]", path)
        expect(other.locator("#toast")).to_contain_text("0 yeni, 0 güncellenen")
        self.assertEqual(self.stored(other), before)

    def test_two_devices_joined_in_either_order_are_equal(self):
        a, b = self.open(), self.open(now="2031-03-12T09:00:00+03:00")
        self.fill(a)
        b.get_by_role("button", name="Sonra doldururum").click()
        self.type_in(b, weight="81", kcal="2500")
        from_a, from_b = self.backup(a), self.backup(b)
        for page, path in ((a, from_b), (b, from_a)):
            page.set_input_files("[data-restore]", path)
            expect(page.locator("#toast")).to_contain_text("Geri yüklendi")
        self.assertEqual(self.stored(a), self.stored(b))
        values = self.values(a)
        self.assertEqual(values["day/2031-03-12/weight"], 81)  # typed last
        self.assertEqual(values["day/2031-03-12/protein"], 155)  # only on the other device
        old = [r["value"] for r in self.stored(a)["history"] if r["id"] == "day/2031-03-12/weight"]
        self.assertEqual(sorted(old), [80.2, 80.4])

    def test_wrong_files_change_nothing(self):
        page = self.open()
        self.fill(page)
        good = json.loads(self.backup(page).read_text())
        before = self.stored(page)
        damaged = json.loads(json.dumps(good))
        damaged["records"][-1]["value"] = "x" * 3000
        for content, message in (("no", "yedeği değil"), ("null", "yedeği değil"), ({"a": 1}, "yedeği değil"),
                                 ({**good, "version": 99}, "daha yeni"), (damaged, "bozuk"), ({**good, "history": None}, "bozuk")):
            text = content if isinstance(content, str) else json.dumps(content)
            page.set_input_files("[data-restore]", {"name": "b.json", "mimeType": "application/json", "buffer": text.encode()})
            expect(page.locator("#toast")).to_contain_text(message)
            self.assertEqual(self.stored(page), before)

    def test_reminder_after_a_week(self):
        page = self.open()
        self.fill(page)
        expect(page.locator(".notice")).to_have_count(0)
        page.clock.set_system_time("2031-03-20T09:00:00+03:00")
        page.reload()
        with page.expect_download():
            page.locator(".notice button").click()
        expect(page.locator(".notice")).to_have_count(0)


class Offline(AppTest):
    def test_opens_without_a_connection_and_takes_updates(self):
        server = serve()
        port = server.server_address[1]
        self.url = f"http://127.0.0.1:{port}/sportsdietproject/"
        self.addCleanup(setattr, Handler, "build", "test-1")
        page = self.open(now=None)
        self.set_up(page)
        page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        page.evaluate("caches.open('another-site')")

        server.shutdown()
        server.server_close()
        page.reload()
        self.type_in(page, weight="79,9")
        page.reload()
        expect(page.locator("#f-weight")).to_have_value("79,9")
        self.assertFalse([p for p in self.problems if "sw.js" not in p and "ERR_CONNECTION_REFUSED" not in p])

        Handler.build = "test-2"
        server = serve(port)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        page.reload()
        button = page.get_by_role("button", name="Yenile")
        expect(button).to_be_visible()
        self.assertIn("sportsdietproject-test-1", page.evaluate("caches.keys()"))
        with page.expect_navigation():
            button.click()
        expect(page.locator("#f-weight")).to_have_value("79,9")
        self.assertEqual(sorted(page.evaluate("caches.keys()")), ["another-site", "sportsdietproject-test-2"])


class Privacy(AppTest):
    def test_nothing_leaves_the_device(self):
        page = self.open()
        self.set_up(page)
        self.type_in(page, weight="80,2", note="özel")
        self.backup(page)
        page.get_by_role("link", name="Hedef").click()
        self.assertTrue(self.requests)
        for url in self.requests:
            self.assertTrue(url.startswith(self.url) or url.startswith("blob:"), url)
            self.assertNotIn("?", url)
        blocked = page.evaluate("fetch('https://example.org/').then(() => 'sent', () => 'blocked')")
        self.assertEqual(blocked, "blocked")


class Files(unittest.TestCase):
    def test_offline_list_is_complete(self):
        listed = set(re.findall(r"^  '([^']+)',$", (APP / "sw.js").read_text(), re.M)) - {"./"}
        present = {p.relative_to(APP).as_posix() for p in APP.rglob("*") if p.is_file()} - {"sw.js"}
        self.assertEqual(listed, present)

    def test_one_name(self):
        name = re.search(r"NAME = '([^']+)'", (APP / "js/config.js").read_text())[1]
        self.assertEqual(json.loads((APP / "manifest.webmanifest").read_text())["name"], name)
        self.assertIn(f"<title>{name.replace('&', '&amp;')}</title>", (APP / "index.html").read_text())

    def test_both_languages_say_the_same_things(self):
        texts = {}
        for code in ("tr", "en"):
            source = (APP / f"locales/{code}.js").read_text()
            pairs = re.findall(r"(?:^|[ {,])'?([\w.-]+)'?: '((?:[^'\\]|\\.)*)'", source, re.M)
            texts[code] = {key: sorted(re.findall(r"\{\w+\}", text)) for key, text in pairs}
        self.assertGreater(len(texts["tr"]), 100)
        self.assertEqual(texts["tr"], texts["en"])


if __name__ == "__main__":
    unittest.main()
