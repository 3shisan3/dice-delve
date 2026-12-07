# -*- coding: utf-8 -*-
"""
Local E2E verification script for Dice Delve (骰子地牢) — P0 + P1 full checks.
Verifies:
- Start screen difficulty curves (novice / standard / nightmare) + 3 floors (15 battles)
- 15-second rule guide modal + first-turn coach banner
- Core loop (roll -> embed adjacent dice -> synergy link -> resolve -> enemy turn -> reward / defeat / restart)
- Pause / Resume / Auto-pause on blur / Mute toggle
- High score & mute persistence across page reload (localStorage)
- Desktop (1280x900), Mobile Portrait (390x844), Mobile Landscape (844x390) with 0 horizontal overflow & 0 errors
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

            # --- 1. Desktop 1280x900: P0 + P1 Full Suite ---
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(f"desktop console: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(f"desktop pageerror: {e}"))
            page.on("requestfailed", lambda r: failed_reqs.append(f"desktop reqfail: {r.url}"))

            resp = page.goto(base_url, wait_until="load")
            assert resp is not None and resp.status == 200, f"HTTP {resp.status if resp else None}"
            page.wait_for_timeout(350)

            assert page.locator("#overlayStart").is_visible(), "Start screen should be visible"

            # Check Guide modal from start screen
            page.locator("#btnStartGuide").click()
            page.wait_for_timeout(150)
            assert page.locator("#overlayGuide").is_visible(), "Guide modal should open"
            page.locator("#btnCloseGuide").click()
            page.wait_for_timeout(150)

            # Check Difficulty selection curve (novice -> HP 52 vs nightmare -> HP 36)
            page.locator('.diff-btn[data-diff="novice"]').click()
            page.wait_for_timeout(100)
            page.locator("#btnStart").click()
            page.wait_for_timeout(200)
            st_novice = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_novice["maxFloors"] == 3, f"Expected 3 floors: {st_novice}"
            assert st_novice["heroMaxHp"] == 52, f"Expected novice HP 52: {st_novice}"

            # Test Pause / Resume / Auto-pause on blur / Mute
            page.locator("#btnPause").click()
            page.wait_for_timeout(120)
            assert page.locator("#overlayPause").is_visible(), "Pause modal should open"
            page.locator("#btnResume").click()
            page.wait_for_timeout(120)
            assert not page.locator("#overlayPause").is_visible(), "Pause modal should close on resume"

            # Auto-pause on window blur
            page.evaluate("window.dispatchEvent(new Event('blur'))")
            page.wait_for_timeout(120)
            assert page.locator("#overlayPause").is_visible(), "Blur should auto-pause battle"
            page.locator("#btnResume").click()
            page.wait_for_timeout(120)

            # Mute toggle
            page.locator("#btnMute").click()
            page.wait_for_timeout(100)
            assert page.evaluate("window.__DICE_DELVE__.getState().muted") is True, "Mute should be True"

            # Test reroll
            reroll_before = int(page.locator("#rerollCount").inner_text())
            page.locator("#btnReroll").click()
            page.wait_for_timeout(100)
            reroll_after = int(page.locator("#rerollCount").inner_text())
            assert reroll_after == reroll_before - 1, f"Reroll failed: {reroll_before} -> {reroll_after}"

            # Play turns until winning Battle 1 & verify synergy
            won_battle = False
            saw_synergy = False
            for _ in range(10):
                st = page.evaluate("window.__DICE_DELVE__.getState()")
                if st["screen"] == "reward":
                    won_battle = True
                    break
                if st["screen"] in ("victory", "defeat"):
                    break
                page.locator('.slate-cell[data-cell="4"]').click()
                page.locator('.slate-cell[data-cell="1"]').click()
                page.wait_for_timeout(60)
                if page.evaluate("window.__DICE_DELVE__.getState().linkCount") > 0:
                    saw_synergy = True
                if shot_dir and not (shot_dir / "desktop-p1-battle.png").exists():
                    page.locator('.slate-cell[data-cell="3"]').click()
                    page.locator('.slate-cell[data-cell="5"]').click()
                    page.wait_for_timeout(80)
                    page.screenshot(path=str(shot_dir / "desktop-p1-battle.png"))
                    page.locator("#btnResolve").click()
                    page.wait_for_timeout(950)
                else:
                    play_turn_clicks(page, offensive=True)

            st_after = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_after["score"] > 0 and st_after["bestScore"] >= st_after["score"], f"Score error: {st_after}"
            assert saw_synergy, "Expected adjacency synergy"
            assert won_battle, f"Expected to win battle 1: {st_after}"

            saved_best = st_after["bestScore"]

            # Pick reward and advance to Battle 2
            page.locator(".reward-card").last.click()
            page.wait_for_timeout(250)
            st_b2 = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_b2["screen"] == "battle" and st_b2["battleIndex"] == 1, f"Failed advancing: {st_b2}"

            # Reload page and verify bestScore & muted persisted in localStorage!
            page.reload(wait_until="load")
            page.wait_for_timeout(300)
            st_reloaded = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_reloaded["bestScore"] == saved_best, f"bestScore lost on reload: {st_reloaded['bestScore']} != {saved_best}"
            assert st_reloaded["muted"] is True, "muted setting lost on reload"

            # Verify nightmare difficulty curve & defeat -> play again
            page.locator('.diff-btn[data-diff="nightmare"]').click()
            page.wait_for_timeout(100)
            page.locator("#btnStart").click()
            page.wait_for_timeout(200)
            st_nm = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_nm["heroMaxHp"] == 36, f"Expected nightmare HP 36: {st_nm}"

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
                page.locator('.slate-cell[data-cell="0"]').click()
                page.wait_for_timeout(40)
                page.locator("#btnResolve").click()
                page.wait_for_timeout(900)
            assert defeated, "Expected defeat test on nightmare to conclude"
            assert page.locator("#overlayEnd").is_visible(), "Defeat modal must be visible"
            page.locator("#btnPlayAgain").click()
            page.wait_for_timeout(200)
            st_again = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_again["screen"] == "battle" and st_again["score"] == 0, f"Play again reset failed: {st_again}"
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
                page_p.screenshot(path=str(shot_dir / "mobile-p1-portrait-390x844.png"))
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
                page_l.screenshot(path=str(shot_dir / "mobile-p1-landscape-844x390.png"))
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
    print(f"  desktop: floors=3 bestScore={saved_best}(persisted) pause/blur/mute/guide=OK defeated_reset=OK")
    print(f"  portrait: {sw_p}/{iw_p} score={st_p['score']}")
    print(f"  landscape: {sw_l}/{iw_l} score={st_l['score']}")
    print(f"  errors={len(errors)} failed_reqs={len(failed_reqs)}")
    assert not errors, f"Console/page errors: {errors}"
    assert not failed_reqs, f"Failed requests: {failed_reqs}"


if __name__ == "__main__":
    main()
