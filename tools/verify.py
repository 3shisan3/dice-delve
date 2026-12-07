# -*- coding: utf-8 -*-
"""
Local E2E verification script for Dice Delve (骰子地牢).
Starts a local static HTTP server and runs Playwright across Desktop (1280x900),
Mobile Portrait (390x844), and Mobile Landscape (844x390).
"""
import argparse
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def play_turn_clicks(page, offensive=True):
    """Place available dice onto adjacent slates and resolve the turn."""
    # Prefer central cross cells (4, 1, 3, 5, 0, 2, 7) for strong adjacency synergies
    cells = [4, 1, 3, 5, 0, 2, 7] if offensive else [2, 3, 7, 5]
    tray_count = page.locator("#diceTray .die-slot-btn:not(.placed)").count()
    placed = 0
    for cell_idx in cells:
        if placed >= tray_count:
            break
        cell = page.locator(f'.slate-cell[data-cell="{cell_idx}"]')
        if cell.count() and "empty" not in (cell.get_attribute("class") or ""):
            cell.click()
            page.wait_for_timeout(45)
            placed += 1
    page.locator("#btnResolve").click()
    page.wait_for_timeout(950)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="", help="Optional remote URL instead of local server")
    ap.add_argument("--screenshots", default="", help="Optional directory to save screenshots")
    args = ap.parse_args()

    srv = None
    if args.url:
        base_url = args.url
    else:
        srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base_url = f"http://127.0.0.1:{port}/"

    shot_dir = Path(args.screenshots) if args.screenshots else None
    if shot_dir:
        shot_dir.mkdir(parents=True, exist_ok=True)

    errors = []
    failed_reqs = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            # --- 1. Desktop 1280x900: Full core loop + battle win + reward + restart ---
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(f"desktop console: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(f"desktop pageerror: {e}"))
            page.on("requestfailed", lambda r: failed_reqs.append(f"desktop reqfail: {r.url}"))

            resp = page.goto(base_url, wait_until="load")
            assert resp is not None and resp.status == 200, f"HTTP {resp.status if resp else None}"
            page.wait_for_timeout(400)

            assert page.locator("#overlayStart").is_visible(), "Start screen should be visible"
            if shot_dir:
                page.screenshot(path=str(shot_dir / "desktop-start.png"))

            page.locator("#btnStart").click()
            page.wait_for_timeout(250)
            st0 = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st0["screen"] == "battle" and st0["score"] == 0, f"Bad start state: {st0}"

            # Test reroll
            reroll_before = int(page.locator("#rerollCount").inner_text())
            page.locator("#btnReroll").click()
            page.wait_for_timeout(100)
            reroll_after = int(page.locator("#rerollCount").inner_text())
            assert reroll_after == reroll_before - 1, f"Reroll failed: {reroll_before} -> {reroll_after}"

            # Play turns until winning Battle 1 (and testing synergy preview)
            won_battle = False
            saw_synergy = False
            for _ in range(10):
                st = page.evaluate("window.__DICE_DELVE__.getState()")
                if st["screen"] == "reward":
                    won_battle = True
                    break
                if st["screen"] in ("victory", "defeat"):
                    break
                # Place 2 adjacent dice first and check synergy link
                page.locator('.slate-cell[data-cell="4"]').click()
                page.locator('.slate-cell[data-cell="1"]').click()
                page.wait_for_timeout(60)
                st_mid = page.evaluate("window.__DICE_DELVE__.getState()")
                if st_mid["linkCount"] > 0:
                    saw_synergy = True
                if shot_dir and not (shot_dir / "desktop-battle.png").exists():
                    page.locator('.slate-cell[data-cell="3"]').click()
                    page.locator('.slate-cell[data-cell="5"]').click()
                    page.wait_for_timeout(80)
                    page.screenshot(path=str(shot_dir / "desktop-battle.png"))
                    page.locator("#btnResolve").click()
                    page.wait_for_timeout(950)
                else:
                    play_turn_clicks(page, offensive=True)

            st_after = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_after["score"] > 0, f"Score did not increase: {st_after}"
            assert saw_synergy, "Expected adjacency synergy link to trigger"
            assert won_battle or st_after["screen"] in ("reward", "victory"), f"Expected to win battle 1: {st_after}"

            # Pick reward and enter Battle 2
            if st_after["screen"] == "reward":
                # Pick 3rd reward (heal) or skip to advance cleanly
                page.locator(".reward-card").last.click()
                page.wait_for_timeout(300)
                st_b2 = page.evaluate("window.__DICE_DELVE__.getState()")
                assert st_b2["screen"] == "battle" and st_b2["battleIndex"] == 1, f"Failed advancing to battle 2: {st_b2}"

            # Test Restart resets score & battleIndex cleanly
            page.locator("#btnRestartTop").click()
            page.wait_for_timeout(200)
            st_reset = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_reset["score"] == 0 and st_reset["battleIndex"] == 0 and st_reset["turn"] == 1, f"Reset failed: {st_reset}"

            # Test defeat flow by intentionally placing 1 weak die repeatedly until HP hits 0
            # (using cell 2 shield? no, cell 5 venom or cell 7 siphon alone gives low shield so enemy kills hero)
            defeated = False
            for _ in range(18):
                st = page.evaluate("window.__DICE_DELVE__.getState()")
                if st["screen"] == "defeat":
                    defeated = True
                    break
                if st["screen"] == "reward":
                    page.locator("#btnSkipReward").click()
                    page.wait_for_timeout(200)
                    continue
                if st["screen"] == "victory":
                    break
                # Place only 1 die on cell 0 so hero has 0 shield and takes damage each turn
                page.locator('.slate-cell[data-cell="0"]').click()
                page.wait_for_timeout(40)
                page.locator("#btnResolve").click()
                page.wait_for_timeout(900)
            if defeated:
                assert page.locator("#overlayEnd").is_visible(), "Defeat modal must be visible"
                page.locator("#btnPlayAgain").click()
                page.wait_for_timeout(200)
                st_again = page.evaluate("window.__DICE_DELVE__.getState()")
                assert st_again["screen"] == "battle" and st_again["score"] == 0, f"Play again failed: {st_again}"
            ctx.close()

            # --- 2. Mobile Portrait 390x844 ---
            ctx_p = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            page_p = ctx_p.new_page()
            page_p.on("console", lambda m: errors.append(f"portrait console: {m.text}") if m.type == "error" else None)
            page_p.on("pageerror", lambda e: errors.append(f"portrait pageerror: {e}"))
            page_p.goto(base_url, wait_until="load")
            page_p.wait_for_timeout(300)
            page_p.locator("#btnStart").tap()
            page_p.wait_for_timeout(250)
            sw_p = page_p.evaluate("document.documentElement.scrollWidth")
            iw_p = page_p.evaluate("window.innerWidth")
            assert sw_p <= iw_p + 1, f"Portrait overflow: scrollWidth={sw_p} > innerWidth={iw_p}"
            page_p.locator('.slate-cell[data-cell="4"]').tap()
            page_p.locator('.slate-cell[data-cell="1"]').tap()
            page_p.wait_for_timeout(100)
            if shot_dir:
                page_p.screenshot(path=str(shot_dir / "mobile-portrait-390x844.png"))
            page_p.locator("#btnResolve").tap()
            page_p.wait_for_timeout(950)
            st_p = page_p.evaluate("window.__DICE_DELVE__.getState()")
            assert st_p["score"] > 0, f"Portrait score did not update: {st_p}"
            ctx_p.close()

            # --- 3. Mobile Landscape 844x390 ---
            ctx_l = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True)
            page_l = ctx_l.new_page()
            page_l.on("console", lambda m: errors.append(f"landscape console: {m.text}") if m.type == "error" else None)
            page_l.on("pageerror", lambda e: errors.append(f"landscape pageerror: {e}"))
            page_l.goto(base_url, wait_until="load")
            page_l.wait_for_timeout(300)
            page_l.locator("#btnStart").tap()
            page_l.wait_for_timeout(250)
            sw_l = page_l.evaluate("document.documentElement.scrollWidth")
            iw_l = page_l.evaluate("window.innerWidth")
            assert sw_l <= iw_l + 1, f"Landscape overflow: scrollWidth={sw_l} > innerWidth={iw_l}"
            page_l.locator('.slate-cell[data-cell="4"]').tap()
            page_l.locator('.slate-cell[data-cell="3"]').tap()
            page_l.wait_for_timeout(100)
            if shot_dir:
                page_l.screenshot(path=str(shot_dir / "mobile-landscape-844x390.png"))
            page_l.locator("#btnResolve").tap()
            page_l.wait_for_timeout(950)
            st_l = page_l.evaluate("window.__DICE_DELVE__.getState()")
            assert st_l["score"] > 0, f"Landscape score did not update: {st_l}"
            ctx_l.close()

            browser.close()
    finally:
        if srv:
            srv.shutdown()

    print(f"PASS url={base_url}")
    print(f"  desktop: won_b1={won_battle} synergy={saw_synergy} defeated_tested={defeated}")
    print(f"  portrait: {sw_p}/{iw_p} score={st_p['score']}")
    print(f"  landscape: {sw_l}/{iw_l} score={st_l['score']}")
    print(f"  errors={len(errors)} failed_reqs={len(failed_reqs)}")
    assert not errors, f"Console/page errors: {errors}"
    assert not failed_reqs, f"Failed requests: {failed_reqs}"


if __name__ == "__main__":
    main()
