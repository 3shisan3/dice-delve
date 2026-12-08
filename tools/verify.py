# -*- coding: utf-8 -*-
"""
Local & Remote E2E verification script for Dice Delve (骰子地牢) — P0 + P1 + P2 + P3 full suite.
Verifies:
- Zero external CDN requests & all real CC0 images loaded cleanly (naturalWidth > 0)
- Interactive 3-step onboarding coach banner & 15-second rule guide modal
- Desktop 1280x900: keyboard+mouse hybrid, drag-and-drop, rapid-click resolve lock,
  mid-resolve rapid restart, blur mid-drag ghost cleanup, pause/mute/high-score reload persistence, FPS >= 30
- Mobile Portrait 390x844: full touch run (start -> coach -> drag/tap -> reward -> defeat/end -> play again), 0 overflow, FPS >= 30
- Mobile Landscape 844x390: full touch run (start -> tap/drag -> resolve -> defeat/end -> play again), 0 overflow
- 0 console error / 0 pageerror / 0 failed requests
"""
from __future__ import annotations

import argparse
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def assert_all_visible_images_loaded(page, label: str):
    broken = page.evaluate(
        """() => Array.from(document.querySelectorAll('img'))
        .filter(im => im.complete && im.naturalWidth === 0)
        .map(im => im.getAttribute('src'))"""
    )
    assert not broken, f"{label}: broken images detected: {broken}"


def play_turn_touch(page, offensive=True):
    cells = [4, 1, 3, 5, 0, 2, 7] if offensive else [0]
    tray_count = page.locator("#diceTray .die-slot-btn:not(.placed)").count()
    placed = 0
    for cell_idx in cells:
        if placed >= tray_count:
            break
        cell = page.locator(f'.slate-cell[data-cell="{cell_idx}"]')
        if cell.count() and "empty" not in (cell.get_attribute("class") or ""):
            cell.tap()
            page.wait_for_timeout(40)
            placed += 1
    page.locator("#btnResolve").tap()
    page.wait_for_timeout(880)


def play_turn_clicks(page, offensive=True):
    cells = [4, 1, 3, 5, 0, 2, 7] if offensive else [0]
    tray_count = page.locator("#diceTray .die-slot-btn:not(.placed)").count()
    placed = 0
    for cell_idx in cells:
        if placed >= tray_count:
            break
        cell = page.locator(f'.slate-cell[data-cell="{cell_idx}"]')
        if cell.count() and "empty" not in (cell.get_attribute("class") or ""):
            cell.click()
            page.wait_for_timeout(40)
            placed += 1
    page.locator("#btnResolve").click()
    page.wait_for_timeout(880)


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

    allowed_host = urlparse(base_url).netloc
    shot_dir = Path(args.screenshots) if args.screenshots else None
    if shot_dir:
        shot_dir.mkdir(parents=True, exist_ok=True)

    errors = []
    failed_reqs = []
    ext_reqs = []

    def attach_guards(page, tag):
        page.on("console", lambda m: errors.append(f"{tag} console: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"{tag} pageerror: {e}"))
        page.on("requestfailed", lambda r: failed_reqs.append(f"{tag} reqfail: {r.url}"))
        def on_req(req):
            u = req.url
            if u.startswith(("http://", "https://")) and urlparse(u).netloc != allowed_host:
                ext_reqs.append(f"{tag} external: {u}")
        page.on("request", on_req)

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            # =========================================================
            # 1. Desktop 1280x900: Full loop, hybrid input, edge cases, perf
            # =========================================================
            ctx = browser.new_context(viewport={"width": 1280, "height": 900})
            page = ctx.new_page()
            attach_guards(page, "desktop")

            resp = page.goto(base_url, wait_until="load")
            assert resp is not None and resp.status == 200, f"HTTP {resp.status if resp else None}"
            page.wait_for_timeout(400)
            assert_all_visible_images_loaded(page, "desktop-start")
            assert page.locator("#overlayStart").is_visible(), "Start screen should be visible"

            if shot_dir:
                page.screenshot(path=str(shot_dir / "promo-start-desktop.png"))

            # Guide modal open/close
            page.locator("#btnStartGuide").click()
            page.wait_for_timeout(140)
            assert page.locator("#overlayGuide").is_visible(), "Guide modal should open"
            page.keyboard.press("Escape")
            page.wait_for_timeout(120)
            assert not page.locator("#overlayGuide").is_visible(), "Esc should close guide"

            # Novice difficulty -> Start -> Interactive 3-step Coach Banner check
            page.locator('.diff-btn[data-diff="novice"]').click()
            page.wait_for_timeout(100)
            page.locator("#btnStart").click()
            page.wait_for_timeout(250)
            assert_all_visible_images_loaded(page, "desktop-battle")

            st_nov = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_nov["maxFloors"] == 3 and st_nov["heroMaxHp"] == 52, f"Bad novice state: {st_nov}"
            assert page.locator("#coachBanner").is_visible(), "First-turn coach banner should be visible"

            # Hybrid Input: Mouse drag die #1 -> cell 4, then keyboard ArrowUp + Space -> cell 1
            die_box = page.locator("#diceTray .die-slot-btn").first.bounding_box()
            cell4_box = page.locator('.slate-cell[data-cell="4"]').bounding_box()
            assert die_box and cell4_box, "Missing die or cell 4 box"
            page.mouse.move(die_box["x"] + die_box["width"] / 2, die_box["y"] + die_box["height"] / 2)
            page.mouse.down()
            page.mouse.move(cell4_box["x"] + cell4_box["width"] / 2, cell4_box["y"] + cell4_box["height"] / 2, steps=8)
            page.mouse.up()
            page.wait_for_timeout(120)
            assert page.evaluate("window.__DICE_DELVE__.getState().placedCount") == 1, "Drag-drop should place 1 die"

            # Keyboard move cursor up from 4 -> 1 and embed second die with Space
            page.keyboard.press("ArrowUp")
            page.wait_for_timeout(60)
            page.keyboard.press("Space")
            page.wait_for_timeout(100)
            st_link = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_link["placedCount"] == 2 and st_link["linkCount"] > 0, f"Hybrid keyboard synergy failed: {st_link}"

            # Mid-drag blur boundary test: start dragging die #3, trigger blur -> must auto-pause & 0 ghost
            die3_box = page.locator("#diceTray .die-slot-btn:not(.placed)").first.bounding_box()
            if die3_box:
                page.mouse.move(die3_box["x"] + die3_box["width"] / 2, die3_box["y"] + die3_box["height"] / 2)
                page.mouse.down()
                page.mouse.move(die3_box["x"] + 30, die3_box["y"] - 40, steps=4)
                page.evaluate("window.dispatchEvent(new Event('blur'))")
                page.wait_for_timeout(120)
                page.mouse.up()
                st_blur = page.evaluate("window.__DICE_DELVE__.getState()")
                assert st_blur["paused"] is True, "Blur must auto-pause"
                assert st_blur["dragGhosts"] == 0, f"Blur must clean up drag ghost: {st_blur}"
                page.locator("#btnResume").click()
                page.wait_for_timeout(120)

            # Mute toggle & Reroll
            page.locator("#btnMute").click()
            page.wait_for_timeout(80)
            assert page.evaluate("window.__DICE_DELVE__.getState().muted") is True, "Mute should be True"

            reroll_before = int(page.locator("#rerollCount").inner_text())
            page.keyboard.press("KeyR")
            page.wait_for_timeout(100)
            assert int(page.locator("#rerollCount").inner_text()) == reroll_before - 1, "KeyR reroll failed"

            # Place remaining dice and capture crisp desktop battle promo screenshot
            page.locator('.slate-cell[data-cell="3"]').click()
            page.locator('.slate-cell[data-cell="5"]').click()
            page.wait_for_timeout(120)
            if shot_dir:
                page.screenshot(path=str(shot_dir / "promo-battle-desktop.png"))

            # Rapid multi-click on Resolve (boundary hardening)
            for _ in range(4):
                page.locator("#btnResolve").click(force=True)
            page.wait_for_timeout(950)

            # Win Battle 1
            won_battle = False
            for _ in range(10):
                st = page.evaluate("window.__DICE_DELVE__.getState()")
                if st["screen"] == "reward":
                    won_battle = True
                    break
                if st["screen"] in ("victory", "defeat"):
                    break
                play_turn_clicks(page, offensive=True)

            st_after = page.evaluate("window.__DICE_DELVE__.getState()")
            assert won_battle and st_after["score"] > 0, f"Expected Battle 1 win: {st_after}"
            saved_best = st_after["bestScore"]

            # Keyboard pick reward #3 (Campfire heal) -> Battle 2
            page.keyboard.press("3")
            page.wait_for_timeout(200)
            st_b2 = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_b2["screen"] == "battle" and st_b2["battleIndex"] == 1, f"Reward advance failed: {st_b2}"

            # Mid-resolution rapid restart stress test
            page.locator('.slate-cell[data-cell="4"]').click()
            page.locator("#btnResolve").click()
            page.wait_for_timeout(120)
            for _ in range(3):
                page.locator("#btnRestartTop").click()
                page.wait_for_timeout(40)
            page.wait_for_timeout(550)
            st_reset = page.evaluate("window.__DICE_DELVE__.getState()")
            assert (
                st_reset["screen"] == "battle"
                and st_reset["score"] == 0
                and st_reset["battleIndex"] == 0
                and st_reset["resolving"] is False
            ), f"Mid-resolve rapid restart corrupted state: {st_reset}"

            # Performance budget check on Desktop
            desktop_perf = page.evaluate("window.__DICE_DELVE__.getPerf()")
            assert desktop_perf["avgFps"] >= 30.0, f"Desktop FPS below budget: {desktop_perf}"

            # Reload persistence check
            expected_best = page.evaluate("window.__DICE_DELVE__.getState().bestScore")
            page.reload(wait_until="load")
            page.wait_for_timeout(300)
            st_rel = page.evaluate("window.__DICE_DELVE__.getState()")
            assert st_rel["bestScore"] == expected_best and expected_best >= saved_best and st_rel["muted"] is True, f"Persistence failed: {st_rel}"
            ctx.close()

            # =========================================================
            # 2. Mobile Portrait 390x844: FULL TOUCH RUN TO COMPLETION
            # =========================================================
            ctx_p = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
            page_p = ctx_p.new_page()
            attach_guards(page_p, "portrait")
            page_p.goto(base_url, wait_until="load")
            page_p.wait_for_timeout(300)
            assert_all_visible_images_loaded(page_p, "portrait-start")

            # Choose nightmare to test full run through defeat + play again on portrait touch
            page_p.locator('.diff-btn[data-diff="nightmare"]').tap()
            page_p.wait_for_timeout(80)
            page_p.locator("#btnStart").tap()
            page_p.wait_for_timeout(250)

            sw_p = page_p.evaluate("document.documentElement.scrollWidth")
            iw_p = page_p.evaluate("window.innerWidth")
            assert sw_p <= iw_p + 1, f"Portrait overflow: {sw_p} > {iw_p}"

            # Coach dismissible by touch
            assert page_p.locator("#coachBanner").is_visible(), "Portrait coach banner should show"
            page_p.locator("#btnDismissCoach").tap()
            page_p.wait_for_timeout(80)
            assert not page_p.locator("#coachBanner").is_visible(), "Coach banner must dismiss on tap"

            # Place 4 dice for screenshot (synergy visible)
            for idx in (4, 1, 3, 5):
                page_p.locator(f'.slate-cell[data-cell="{idx}"]').tap()
                page_p.wait_for_timeout(40)
            page_p.wait_for_timeout(120)
            if shot_dir:
                page_p.screenshot(path=str(shot_dir / "promo-mobile-portrait.png"))
            page_p.locator("#btnResolve").tap()
            page_p.wait_for_timeout(900)

            # Finish entire touch run (win battle 1 or fight until defeat -> tap play again)
            p_concluded = False
            for _ in range(24):
                st = page_p.evaluate("window.__DICE_DELVE__.getState()")
                if st["screen"] in ("defeat", "victory"):
                    p_concluded = True
                    break
                if st["screen"] == "reward":
                    page_p.locator("#btnSkipReward").tap()
                    page_p.wait_for_timeout(200)
                    continue
                play_turn_touch(page_p, offensive=False)

            assert p_concluded, "Portrait 390x844 full touch run did not conclude"
            assert page_p.locator("#overlayEnd").is_visible(), "Portrait end modal must be visible"
            portrait_perf = page_p.evaluate("window.__DICE_DELVE__.getPerf()")
            assert portrait_perf["avgFps"] >= 30.0, f"Portrait FPS below budget: {portrait_perf}"
            page_p.locator("#btnPlayAgain").tap()
            page_p.wait_for_timeout(200)
            st_p_again = page_p.evaluate("window.__DICE_DELVE__.getState()")
            assert st_p_again["screen"] == "battle" and st_p_again["score"] == 0, f"Portrait replay failed: {st_p_again}"
            ctx_p.close()

            # =========================================================
            # 3. Mobile Landscape 844x390: FULL TOUCH RUN TO COMPLETION
            # =========================================================
            ctx_l = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True)
            page_l = ctx_l.new_page()
            attach_guards(page_l, "landscape")
            page_l.goto(base_url, wait_until="load")
            page_l.wait_for_timeout(300)
            page_l.locator('.diff-btn[data-diff="nightmare"]').tap()
            page_l.wait_for_timeout(80)
            page_l.locator("#btnStart").tap()
            page_l.wait_for_timeout(250)

            sw_l = page_l.evaluate("document.documentElement.scrollWidth")
            iw_l = page_l.evaluate("window.innerWidth")
            assert sw_l <= iw_l + 1, f"Landscape overflow: {sw_l} > {iw_l}"

            for idx in (4, 1, 3):
                page_l.locator(f'.slate-cell[data-cell="{idx}"]').tap()
                page_l.wait_for_timeout(40)
            page_l.wait_for_timeout(120)
            if shot_dir:
                page_l.screenshot(path=str(shot_dir / "promo-mobile-landscape.png"))
            page_l.locator("#btnResolve").tap()
            page_l.wait_for_timeout(900)

            l_concluded = False
            for _ in range(24):
                st = page_l.evaluate("window.__DICE_DELVE__.getState()")
                if st["screen"] in ("defeat", "victory"):
                    l_concluded = True
                    break
                if st["screen"] == "reward":
                    page_l.locator("#btnSkipReward").tap()
                    page_l.wait_for_timeout(200)
                    continue
                play_turn_touch(page_l, offensive=False)

            assert l_concluded, "Landscape 844x390 full touch run did not conclude"
            assert page_l.locator("#overlayEnd").is_visible(), "Landscape end modal must be visible"
            landscape_perf = page_l.evaluate("window.__DICE_DELVE__.getPerf()")
            assert landscape_perf["avgFps"] >= 30.0, f"Landscape FPS below budget: {landscape_perf}"
            page_l.locator("#btnPlayAgain").tap()
            page_l.wait_for_timeout(200)
            st_l_again = page_l.evaluate("window.__DICE_DELVE__.getState()")
            assert st_l_again["screen"] == "battle" and st_l_again["score"] == 0, f"Landscape replay failed: {st_l_again}"
            ctx_l.close()

            browser.close()
    finally:
        if srv:
            srv.shutdown()

    print(f"PASS url={base_url}")
    print(f"  desktop:   fps={desktop_perf['avgFps']} bestScore={saved_best}(persisted) hybrid+drag+rapid+blur=OK")
    print(f"  portrait:  {sw_p}/{iw_p} full_touch_run=OK fps={portrait_perf['avgFps']}")
    print(f"  landscape: {sw_l}/{iw_l} full_touch_run=OK fps={landscape_perf['avgFps']}")
    print(f"  errors={len(errors)} failed_reqs={len(failed_reqs)} external_reqs={len(ext_reqs)}")
    assert not errors, f"Console/page errors: {errors}"
    assert not failed_reqs, f"Failed requests: {failed_reqs}"
    assert not ext_reqs, f"External CDN requests forbidden: {ext_reqs}"


if __name__ == "__main__":
    main()
