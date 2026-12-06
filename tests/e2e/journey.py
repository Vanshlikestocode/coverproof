"""Browser end-to-end journey against running servers (API :8000, web :3000 by default).

Signs up a fresh user (with live validation checks), drafts an appeal from a sample denial, inspects citations, checks
a custom sentence both ways, edits status, compares retrievers in the policy lab, opens the evaluation and settings,
signs out, confirms the guard and a failed login, signs back in and confirms the appeal persisted, then loads the
landing page on a phone. Saves screenshots to assets/screenshots and fails on any unexpected console error.

Usage: python tests/e2e/journey.py [--web http://localhost:3000] [--no-screens] [--bundled-chromium]
"""

from __future__ import annotations

import argparse
import re
import secrets
import sys
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SHOTS = ROOT / "assets" / "screenshots"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--web", default="http://localhost:3000")
    ap.add_argument("--no-screens", action="store_true")
    ap.add_argument("--bundled-chromium", action="store_true", help="use Playwright's Chromium instead of installed Chrome")
    args = ap.parse_args()
    web = args.web.rstrip("/")
    SHOTS.mkdir(parents=True, exist_ok=True)
    # mailinator.com is a public test-inbox domain with real MX records, so it passes the DNS check.
    email = f"appealwise-e2e-{secrets.token_hex(4)}@mailinator.com"
    password = secrets.token_urlsafe(12) + "a7"
    errors: list[str] = []
    steps: list[tuple[str, float]] = []

    def shot(page, name: str, full: bool = False, settle: int = 1800):
        if not args.no_screens:
            page.wait_for_timeout(settle)  # let entrance animations settle
            page.screenshot(path=SHOTS / f"{name}.jpg", full_page=full, quality=84)

    def step(name: str, t0: float):
        steps.append((name, round(time.time() - t0, 2)))
        print(f"  ok  {name} ({steps[-1][1]}s)", flush=True)

    expect.set_options(timeout=20_000)  # serverless cold starts on the live deployment
    with sync_playwright() as p:
        browser = p.chromium.launch(**({} if args.bundled_chromium else {"channel": "chrome"}), headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.on("pageerror", lambda e: errors.append(str(e)))

        t = time.time()
        page.goto(web)
        expect(page.get_by_role("heading", name=re.compile("Check the claim against the LCD"))).to_be_visible()
        shot(page, "01-landing-hero", settle=5200)
        page.locator("#how").scroll_into_view_if_needed()
        page.mouse.wheel(0, 1400)
        shot(page, "02-landing-pipeline")
        page.locator("#results").scroll_into_view_if_needed()
        shot(page, "03-landing-results", settle=2600)
        if page.locator("#letter").count():
            page.locator("#letter").scroll_into_view_if_needed()
            shot(page, "03b-landing-letter", settle=2600)
        step("landing renders (hero, pipeline, results)", t)

        t = time.time()
        page.get_by_role("link", name="Check a CPAP or oxygen case, no sign-up").click()
        expect(page).to_have_url(f"{web}/check")
        page.get_by_role("button", name="Load demo case (synthetic patient)").click()
        results = page.get_by_role("region", name="Results")
        expect(results.get_by_text("Modifier:")).to_be_visible()
        expect(results.get_by_text("KX may be added for months 1 to 3", exact=False)).to_be_visible()
        expect(results.get_by_text("Not documented yet", exact=False)).to_be_visible()  # months 4+ on the demo case
        expect(results.locator("blockquote").first).to_contain_text("suppliers must add a KX modifier")
        shot(page, "00a-precheck-pap", settle=1500)
        page.get_by_role("radio", name=re.compile("Home oxygen")).click()
        page.get_by_role("button", name="Load demo case (synthetic patient)").click()
        expect(results.get_by_text("N1 modifier (Group I)", exact=False)).to_be_visible()
        expect(results.get_by_text("Documentation looks complete for the initial claim")).to_be_visible()
        expect(page.get_by_text("$49", exact=False).first).to_be_visible()
        shot(page, "00b-precheck-oxygen", settle=1500)
        step("pre-bill check: CPAP and oxygen demo cases, quoted criteria, modifiers, price", t)

        t = time.time()
        page.goto(f"{web}/try")
        page.get_by_role("button", name="CPAP for sleep apnea").click()
        page.get_by_role("button", name="Draft appeal").click()
        result = page.locator("#demo-result")
        expect(result.get_by_role("heading", name="Citation check")).to_be_visible(timeout=120_000)
        expect(result.locator("button[aria-label^='Citation ']").first).to_be_visible()
        expect(result.get_by_text("Demo, not saved")).to_be_visible()
        result.scroll_into_view_if_needed()
        shot(page, "04a-try-demo", settle=2200)
        step("no-sign-up demo: sample denial -> cited letter, not saved", t)

        t = time.time()
        page.goto(f"{web}/signup")
        page.get_by_role("button", name="Create account").click(force=True)  # aria-disabled, still clickable: reveals errors
        expect(page.get_by_text("Enter your name")).to_be_visible()
        page.get_by_label("Email").fill("someone@gmial.com")
        page.get_by_label("Name").click()
        expect(page.get_by_text("Did you mean")).to_be_visible()
        page.get_by_label("Email").fill("someone@example.com")
        page.get_by_label("Name").click()
        expect(page.get_by_text("does not accept email")).to_be_visible(timeout=10_000)
        page.get_by_label("Password", exact=True).fill("abc")
        expect(page.get_by_label("Password requirements")).to_be_visible()
        step("signup validation: required, typo hint, DNS check, password rules", t)

        t = time.time()
        page.get_by_label("Name").fill("E2E Biller")
        page.get_by_label("Email").fill(email)
        page.get_by_label("Password", exact=True).fill(password)
        page.get_by_label("Name").click()
        expect(page.get_by_label("Domain accepts email")).to_be_visible(timeout=10_000)
        page.get_by_role("button", name="Create account").click()
        expect(page).to_have_url(f"{web}/app")
        expect(page.get_by_text("No appeals yet")).to_be_visible()
        step("sign up -> empty workspace", t)

        t = time.time()
        page.get_by_role("link", name="Draft your first appeal").click()
        expect(page).to_have_url(f"{web}/app/new")
        page.get_by_label("HCPCS / CPT").fill("E06")
        page.get_by_label("ICD-10-CM").click()
        expect(page.get_by_text("HCPCS/CPT codes are 5 characters")).to_be_visible()
        page.get_by_label("ICD-10-CM").fill("G4733")
        page.get_by_label("Denial code").click()
        expect(page.get_by_text("Add the dot: G47.33")).to_be_visible()
        page.get_by_label("Fact 1", exact=True).fill("Patient MBI 1EG4-TE5-MK73")
        expect(page.get_by_text("Looks like a Medicare number (MBI)")).to_be_visible()
        page.get_by_role("button", name="Draft appeal").click(force=True)
        expect(page.get_by_text("Enter the denied service")).to_be_visible()
        page.get_by_role("button", name="CPAP for sleep apnea").click()
        expect(page.get_by_label("HCPCS / CPT looks valid")).to_be_visible()
        shot(page, "04-new-appeal")
        step("new appeal: live code checks, identifier hint, sample fill", t)

        t = time.time()
        page.get_by_role("button", name="Draft appeal").click()
        page.wait_for_url(re.compile(r".*/app/cases/\d+$"), timeout=180_000)
        expect(page.get_by_role("heading", name="Citation check")).to_be_visible()
        chips = page.locator("button[aria-label^='Citation ']")
        expect(chips.first).to_be_visible()
        drafter = page.locator("section[aria-label='Appeal letter'] .font-mono").first.inner_text()
        kept = page.locator("section[aria-label='Appeal letter'] li").count()
        chips.first.hover()
        expect(page.locator("article.border-signal")).to_have_count(1)
        shot(page, "05-case-letter", settle=2600)
        step(f"draft appeal ({drafter}), {chips.count()} citation chips, {kept} checked sentences", t)

        t = time.time()
        box = page.locator("form").filter(has=page.get_by_role("heading", name="Add your own sentence"))
        box.get_by_label("Sentence to check").fill("The home sleep test recorded an AHI of 22 events per hour.")
        expect(box.get_by_text("Pick at least one source")).to_be_visible()
        box.get_by_role("button", name="F4", exact=True).click()  # the CPAP sample's sleep-test fact
        box.get_by_role("button", name="Check sentence").click()
        expect(box.get_by_text("Supported by the cited source")).to_be_visible()
        box.get_by_label("Sentence to check").fill("The home sleep test recorded an AHI of 31 events per hour.")
        box.get_by_role("button", name="Check sentence").click()
        expect(box.get_by_text(re.compile("Rejected: 31 not found"))).to_be_visible()
        box.scroll_into_view_if_needed()
        shot(page, "06-sentence-check")
        page.get_by_role("group", name="Case status").get_by_role("button", name="submitted").click()
        expect(page.get_by_role("status").filter(has_text="Marked submitted")).to_be_visible()
        step("custom sentence checked both ways, status -> submitted", t)

        t = time.time()
        page.goto(f"{web}/app/search")
        page.get_by_role("button", name="When is a CPAP device covered for obstructive sleep apnea?").click()
        for name in ("BM25", "Dense", "Hybrid + rerank"):
            expect(page.get_by_role("region", name=name).locator("article").first).to_be_visible(timeout=60_000)
        shot(page, "07-policy-search", settle=2400)
        step("policy search: three retrievers side by side", t)

        t = time.time()
        page.goto(f"{web}/app/model")
        expect(page.get_by_text("Recall@k (share of queries")).to_be_visible()
        shot(page, "08-evaluation", full=True, settle=2600)
        page.goto(f"{web}/app/settings")
        expect(page.get_by_role("main").get_by_text(email)).to_be_visible()
        shot(page, "09-settings")
        step("evaluation + settings", t)

        t = time.time()
        page.goto(f"{web}/app")
        expect(page.locator("a[href^='/app/cases/']").first).to_be_visible()
        shot(page, "10-overview", settle=2200)
        page.get_by_role("button", name="Sign out").click()
        expect(page).to_have_url(f"{web}/login")
        page.goto(f"{web}/app")
        expect(page).to_have_url(f"{web}/login")
        page.get_by_label("Email").fill(email)
        page.get_by_label("Password", exact=True).fill("definitely-wrong1")
        page.get_by_role("button", name="Sign in").click()
        expect(page.get_by_text("Wrong email or password")).to_be_visible()
        page.get_by_label("Password", exact=True).fill(password)
        page.get_by_role("button", name="Sign in").click()
        expect(page.locator("a[href^='/app/cases/']").first).to_be_visible()
        expect(page.get_by_text("submitted").first).to_be_visible()
        step("sign out, guard, bad login, sign in, appeal persisted", t)

        t = time.time()
        mobile = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True
        )
        m = mobile.new_page()
        m.on("pageerror", lambda e: errors.append(str(e)))
        m.goto(web)
        expect(m.get_by_role("link", name="Check a CPAP or oxygen case, no sign-up")).to_be_visible()
        shot(m, "11-mobile-landing", settle=3000)
        step("mobile landing", t)
        browser.close()

    # The wrong-password step deliberately produces one 401 in the browser log.
    expected_401 = [e for e in errors if "status of 401" in e]
    real_errors = [e for e in errors if "favicon" not in e and e not in expected_401[:1]]
    if real_errors:
        print("console errors:", *real_errors, sep="\n  ")
        return 1
    print(f"e2e passed: {len(steps)} steps, 0 console errors")
    return 0


if __name__ == "__main__":
    sys.exit(main())
