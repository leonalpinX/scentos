"""Optionaler Integrationstest. Aufruf mit python tests/ui_isolated.py

Benötigt Playwright für Python und dessen Chromium oder CHROMIUM_PATH.
Verwendet einen frischen Browserkontext, den lokalen Server und echtes IndexedDB.
"""
import os
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# Fiktive Testdaten für beide Randwerte der persönlichen Bewertungsskala.
EXAMPLES = [
    ("tf-bois-pacifique-edp", "Bois Pacifique", "Neugier", "Ein neues Buch", 10),
    ("burberry-hero-edp", "Hero", "Leichtigkeit", "Ein Papierflieger", 0),
]


class AppHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        # Gilt auch für das Worker-Skript und verhindert Zugriffe auf Drittdienste.
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'")
        super().end_headers()


@contextmanager
def serve_app():
    handler = partial(AppHandler, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/"
        finally:
            server.shutdown()
            thread.join()


def submit(form):
    form.locator('button[type="submit"]').click()


def enter_examples(page):
    page.locator('[data-tab="collection"]').click()
    for fid, *_ in EXAMPLES:
        form = page.locator(f'.collection-form[data-id="{fid}"]')
        form.locator('[name="status"]').select_option("vorhanden")
        submit(form)
        # Saving a record rebuilds the view asynchronously.
        expect(page.locator("article.item").filter(has=form).locator(".secondary-pill")).to_have_text("vorhanden")

    page.locator('[data-tab="tests"]').click()
    form = page.locator("#test-form")
    for index, (fid, name, facet, story, rating) in enumerate(EXAMPLES):
        form.locator('[name="fragranceId"]').select_option(fid)
        form.locator('[name="date"]').fill(f"2025-01-0{index + 1}")
        form.locator('[name="association"]').fill(story)
        form.locator('[name="facets"]').fill(facet)
        form.locator('[name="personalRating10"]').fill(str(rating))
        submit(form)
        item = page.locator("article.item").filter(has_text=story)
        expect(item).to_contain_text(f"{name} · {rating}/10")
        expect(item).to_contain_text(facet)
    page.locator(".ranking summary").click()
    expect(page.locator(".ranking .score10")).to_have_text(["10/10", "0/10"])


def check_facets(page):
    form = page.locator("#recommend-form")
    expect(form).to_be_visible()
    # Select the lower-rated scent by its personal facet.
    _, name, facet, story, _ = EXAMPLES[1]
    choice = page.locator(f'button[data-facet="{facet}"]')
    choice.click()
    expect(choice).to_have_attribute("aria-pressed", "true")
    form.locator('[name="weatherMode"]').select_option("none")
    submit(form)
    results = page.locator(".rec-result")
    expect(results).to_have_count(2)
    expect(results.first.locator("h3")).to_contain_text(name)
    expect(results.first).to_contain_text(story)
    pyramid = results.first.locator(".pyr")
    pyramid.locator("summary").click()
    expect(pyramid.locator(".pyr-levels")).to_be_visible()
    for label in ("Kopfnote", "Herznote", "Basisnote", "Kiefernnadeln", "Herstellerangaben"):
        expect(pyramid).to_contain_text(label)
    expect(pyramid.locator("a")).to_have_count(2)


def check_other_profile(page):
    page.locator('[data-tab="profile"]').click()
    form = page.locator("#new-profile-form")
    form.locator('[name="name"]').fill("Testprofil B")
    form.locator('[name="approverMode"]').select_option("none")
    submit(form)
    expect(page.locator("#active-profile option:checked")).to_have_text("Testprofil B")
    page.locator('[data-tab="tests"]').click()
    expect(page.locator("#test-form")).to_be_visible()
    expect(page.locator(".association, .ranking, [data-action='edit-test']")).to_have_count(0)
    page.locator('[data-tab="recommend"]').click()
    form = page.locator("#recommend-form")
    expect(form).to_be_visible()
    for _, _, facet, story, _ in EXAMPLES:
        expect(page.locator(f'button[data-facet="{facet}"]')).to_have_count(0)
        expect(page.locator("#view")).not_to_contain_text(story)
    form.locator('[name="weatherMode"]').select_option("none")
    submit(form)
    expect(page.locator("#view .empty")).to_be_visible()
    expect(page.locator(".rec-result")).to_have_count(0)


def run(browser, origin):
    errors = []
    context = browser.new_context(viewport={"width": 390, "height": 850}, service_workers="allow")
    try:
        context.route(re.compile(r"^(?!" + re.escape(origin) + r")https?://"), lambda route: route.abort())
        page = context.new_page()
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(origin)
        expect(page.locator("#recommend-form")).to_be_visible()
        enter_examples(page)
        page.locator('[data-tab="recommend"]').click()
        check_facets(page)

        page.wait_for_function("() => Boolean(navigator.serviceWorker?.controller)")
        page.reload()
        check_facets(page)
        # Inspect the actual database through the production read path after a full reload.
        rows = page.evaluate("async () => (await import(new URL('./db.js', location.href).href)).getAll('tests')")
        assert len(rows) == len(EXAMPLES), rows
        for fid, _, facet, story, rating in EXAMPLES:
            row = next(row for row in rows if row["fragranceId"] == fid)
            assert row["personalRating10"] == rating and row["facets"] == [facet], row
            assert row["association"] == story, row

        context.set_offline(True)
        response = page.reload()
        assert response and response.from_service_worker, "Offline-Start ohne Service-Worker-Antwort"
        check_facets(page)
        check_other_profile(page)
        assert not errors, errors
    finally:
        context.close()


if __name__ == "__main__":
    executable = os.getenv("CHROMIUM_PATH") or os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")
    with serve_app() as url, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=executable)
        try:
            run(browser, url)
        finally:
            browser.close()
    print("PASS · IndexedDB, Skalenenden, Facetten, Duftpyramiden, Neustart, Offline-Modus und Profiltrennung")
