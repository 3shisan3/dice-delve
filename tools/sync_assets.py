# -*- coding: utf-8 -*-
"""
Vendor real CC0 assets from the shared library (E:\\Dev\\Assets\\) into dice-delve/assets/
and generate LICENSES.md with complete per-file attribution & source URLs.
All packs are verified CC0 1.0 Public Domain.
"""
from __future__ import annotations

import shutil
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
LIB = Path(r"E:\Dev\Assets")

PACK_META = {
    "kenney-tiny-dungeon": {
        "name": "Kenney Tiny Dungeon",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/tiny-dungeon",
        "license": "CC0",
    },
    "kenney-tiny-battle": {
        "name": "Kenney Tiny Battle",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/tiny-battle",
        "license": "CC0",
    },
    "kenney-boardgame-pack": {
        "name": "Kenney Boardgame Pack",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/boardgame-pack",
        "license": "CC0",
    },
    "kenney-fantasy-ui-borders": {
        "name": "Kenney Fantasy UI Borders",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/fantasy-ui-borders",
        "license": "CC0",
    },
    "kenney-ui-pack": {
        "name": "Kenney UI Pack",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/ui-pack",
        "license": "CC0",
    },
    "kenney-interface-sounds": {
        "name": "Kenney Interface Sounds",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/interface-sounds",
        "license": "CC0",
    },
    "kenney-rpg-audio": {
        "name": "Kenney RPG Audio",
        "author": "Kenney",
        "source": "https://kenney.nl/assets/rpg-audio",
        "license": "CC0",
    },
    "oga-8bit-sfx-512": {
        "name": "512 Sound Effects (8-bit style)",
        "author": "SubspaceAudio",
        "source": "https://opengameart.org/content/512-sound-effects-8-bit-style",
        "license": "CC0",
    },
}

# Hero + 15 Dungeon Enemies (all 16x16 pixel art from kenney-tiny-dungeon, upscaled 4x nearest-neighbor)
SPRITE_MAP = {
    "sprite-hero.png": ("kenney-tiny-dungeon", "Tiles/tile_0096.png", False),
    # Floor 1: Mossy Crypt
    "sprite-slime.png": ("kenney-tiny-dungeon", "Tiles/tile_0108.png", True),
    "sprite-skeleton.png": ("kenney-tiny-dungeon", "Tiles/tile_0121.png", True),
    "sprite-spider.png": ("kenney-tiny-dungeon", "Tiles/tile_0122.png", True),
    "sprite-goblin.png": ("kenney-tiny-dungeon", "Tiles/tile_0112.png", True),
    "sprite-gargoyle.png": ("kenney-tiny-dungeon", "Tiles/tile_0120.png", True),
    # Floor 2: Molten Forge
    "sprite-imp.png": ("kenney-tiny-dungeon", "Tiles/tile_0088.png", True),
    "sprite-beetle.png": ("kenney-tiny-dungeon", "Tiles/tile_0110.png", True),
    "sprite-construct.png": ("kenney-tiny-dungeon", "Tiles/tile_0092.png", True),
    "sprite-obsidian.png": ("kenney-tiny-dungeon", "Tiles/tile_0097.png", True),
    "sprite-colossus.png": ("kenney-tiny-dungeon", "Tiles/tile_0109.png", True),
    # Floor 3: Void Sanctum
    "sprite-stalker.png": ("kenney-tiny-dungeon", "Tiles/tile_0111.png", True),
    "sprite-riftmage.png": ("kenney-tiny-dungeon", "Tiles/tile_0084.png", True),
    "sprite-lich.png": ("kenney-tiny-dungeon", "Tiles/tile_0099.png", True),
    "sprite-chaostwin.png": ("kenney-tiny-dungeon", "Tiles/tile_0087.png", True),
    "sprite-archon.png": ("kenney-tiny-dungeon", "Tiles/tile_0100.png", True),
}

# Slate, Relic, HUD & Reward Icons (pixel art from kenney-tiny-dungeon / tiny-battle / ui-pack)
ICON_MAP = {
    # Slates
    "icon-blade.png": ("kenney-tiny-dungeon", "Tiles/tile_0107.png", 4),
    "icon-shield.png": ("kenney-tiny-dungeon", "Tiles/tile_0102.png", 4),
    "icon-prism.png": ("kenney-tiny-dungeon", "Tiles/tile_0129.png", 4),
    "icon-venom.png": ("kenney-tiny-dungeon", "Tiles/tile_0114.png", 4),
    "icon-forge.png": ("kenney-tiny-dungeon", "Tiles/tile_0117.png", 4),
    "icon-siphon.png": ("kenney-tiny-dungeon", "Tiles/tile_0115.png", 4),
    "icon-frost.png": ("kenney-tiny-dungeon", "Tiles/tile_0116.png", 4),
    "icon-bolt.png": ("kenney-tiny-dungeon", "Tiles/tile_0130.png", 4),
    # Relics & Rewards
    "icon-synergy-core.png": ("kenney-tiny-dungeon", "Tiles/tile_0128.png", 4),
    "icon-anvil.png": ("kenney-tiny-dungeon", "Tiles/tile_0074.png", 4),
    "icon-mirror.png": ("kenney-tiny-dungeon", "Tiles/tile_0101.png", 4),
    "icon-frost-charm.png": ("kenney-tiny-dungeon", "Tiles/tile_0125.png", 4),
    "icon-cup.png": ("kenney-tiny-dungeon", "Tiles/tile_0127.png", 4),
    "icon-fang.png": ("kenney-tiny-dungeon", "Tiles/tile_0126.png", 4),
    "icon-chest.png": ("kenney-tiny-dungeon", "Tiles/tile_0089.png", 4),
    "icon-axe.png": ("kenney-tiny-dungeon", "Tiles/tile_0118.png", 4),
    "icon-dagger.png": ("kenney-tiny-dungeon", "Tiles/tile_0104.png", 4),
    "icon-heart.png": ("kenney-tiny-battle", "Tiles/tile_0195.png", 4),
    "icon-flag.png": ("kenney-tiny-battle", "Tiles/tile_0194.png", 4),
    "icon-star.png": ("kenney-ui-pack", "PNG/Yellow/Default/star.png", 1),
}

# Real Dice Sprites (kenney-boardgame-pack)
DICE_MAP = {
    **{f"die-white-{i}.png": ("kenney-boardgame-pack", f"PNG/Dice/dieWhite_border{i}.png") for i in range(1, 7)},
    **{f"die-red-{i}.png": ("kenney-boardgame-pack", f"PNG/Dice/dieRed_border{i}.png") for i in range(1, 7)},
}

# Fantasy UI Borders (kenney-fantasy-ui-borders)
UI_MAP = {
    "panel-border.png": ("kenney-fantasy-ui-borders", "PNG/Double/Border/panel-border-011.png"),
    "panel-border-gold.png": ("kenney-fantasy-ui-borders", "PNG/Double/Border/panel-border-017.png"),
    "divider.png": ("kenney-fantasy-ui-borders", "PNG/Double/Divider/divider-002.png"),
}

# Real Audio SFX (kenney-interface-sounds, kenney-rpg-audio, oga-8bit-sfx-512)
AUDIO_MAP = {
    "select.ogg": ("kenney-interface-sounds", "Audio/select_002.ogg"),
    "place.ogg": ("kenney-rpg-audio", "Audio/bookPlace1.ogg"),
    "synergy.ogg": ("kenney-interface-sounds", "Audio/glass_005.ogg"),
    "unplace.ogg": ("kenney-interface-sounds", "Audio/back_002.ogg"),
    "reroll.ogg": ("kenney-rpg-audio", "Audio/handleCoins2.ogg"),
    "attack.ogg": ("kenney-rpg-audio", "Audio/knifeSlice.ogg"),
    "attack-crit.ogg": ("kenney-rpg-audio", "Audio/chop.ogg"),
    "shield.ogg": ("kenney-rpg-audio", "Audio/metalClick.ogg"),
    "heal.ogg": ("kenney-interface-sounds", "Audio/maximize_006.ogg"),
    "enemy-hit.wav": ("oga-8bit-sfx-512", "General Sounds/Simple Damage Sounds/sfx_damage_hit2.wav"),
    "enemy-block.ogg": ("kenney-rpg-audio", "Audio/metalLatch.ogg"),
    "reward.ogg": ("kenney-interface-sounds", "Audio/confirmation_003.ogg"),
    "victory.wav": ("oga-8bit-sfx-512", "General Sounds/Fanfares/sfx_sounds_fanfare2.wav"),
    "defeat.ogg": ("kenney-interface-sounds", "Audio/error_006.ogg"),
}


def load_tile(pack: str, rel: str, scale: int = 3) -> Image.Image:
    im = Image.open(LIB / pack / rel).convert("RGBA")
    if scale != 1:
        im = im.resize((im.width * scale, im.height * scale), Image.Resampling.NEAREST)
    return im


def tint_image(img: Image.Image, mult_rgb: tuple[float, float, float], brightness: float = 1.0) -> Image.Image:
    r, g, b, a = img.split()
    r = r.point(lambda p: min(255, int(p * mult_rgb[0] * brightness)))
    g = g.point(lambda p: min(255, int(p * mult_rgb[1] * brightness)))
    b = b.point(lambda p: min(255, int(p * mult_rgb[2] * brightness)))
    return Image.merge("RGBA", (r, g, b, a))


def build_dungeon_bg(
    out_path: Path,
    wall_tiles: list[str],
    floor_tiles: list[str],
    decor_row: list[tuple[int, str]],
    tint: tuple[float, float, float],
    glow_color: tuple[int, int, int],
) -> None:
    """Assemble a crisp 640x208 pixel-art dungeon stage from kenney-tiny-dungeon CC0 tiles."""
    tile_px = 40  # 16px * 2.5 -> use 48px (3x exact integer scaling!) then crop cleanly
    scale = 3
    ts = 16 * scale  # 48px
    cols = 14  # 672px
    rows = 5   # 240px
    canvas = Image.new("RGBA", (cols * ts, rows * ts), (12, 16, 26, 255))

    # Row 0-1: Dungeon back walls
    for r in range(2):
        for c in range(cols):
            tid = wall_tiles[(c + r * 3) % len(wall_tiles)]
            t = load_tile("kenney-tiny-dungeon", f"Tiles/{tid}", scale)
            canvas.paste(t, (c * ts, r * ts), t)

    # Row 2-4: Dungeon stone/sandstone floor
    for r in range(2, rows):
        for c in range(cols):
            tid = floor_tiles[(c * 5 + r * 2) % len(floor_tiles)]
            t = load_tile("kenney-tiny-dungeon", f"Tiles/{tid}", scale)
            canvas.paste(t, (c * ts, r * ts), t)

    # Props / Architecture (doors, fountains, banners, anvils, arches, chests)
    for col, tid in decor_row:
        t = load_tile("kenney-tiny-dungeon", f"Tiles/{tid}", scale)
        row_y = 1 if tid in ("tile_0008.png", "tile_0019.png", "tile_0020.png", "tile_0029.png", "tile_0045.png", "tile_0021.png", "tile_0041.png") else 2
        canvas.paste(t, (col * ts, row_y * ts), t)

    # Crop centered 640x200
    x0 = (canvas.width - 640) // 2
    y0 = 16
    cropped = canvas.crop((x0, y0, x0 + 640, y0 + 200))

    # Apply cohesive dark-fantasy floor mood tint so bright foreground sprites & UI pop
    cropped = tint_image(cropped, tint, brightness=0.58)

    # Soft vignette & smooth ambient floor glow (zero banding)
    overlay = Image.new("RGBA", (640, 200), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for y in range(200):
        top_fade = max(0.0, (36 - y) / 36.0)
        bot_fade = max(0.0, (y - 130) / 70.0)
        alpha = int((top_fade * 0.42 + bot_fade * 0.78) * 255)
        if alpha > 0:
            od.line([(0, y), (640, y)], fill=(8, 12, 22, min(225, alpha)))
    # Subtle soft floor horizon glow
    for y in range(60, 140):
        dist = abs(y - 96) / 44.0
        a = int(max(0.0, 1.0 - dist) * 26)
        if a > 0:
            od.line([(0, y), (640, y)], fill=(*glow_color, a))

    final = Image.alpha_composite(cropped, overlay).convert("RGB")
    final.save(out_path, optimize=True)


def build_stone_tile(out_path: Path) -> None:
    """Create a dark repeatable stone tile texture from kenney-tiny-dungeon brick tiles."""
    scale = 3
    ts = 48
    img = Image.new("RGBA", (ts * 2, ts * 2), (16, 22, 34, 255))
    tiles = ["tile_0040.png", "tile_0014.png", "tile_0057.png", "tile_0040.png"]
    for i, tid in enumerate(tiles):
        r, c = divmod(i, 2)
        t = load_tile("kenney-tiny-dungeon", f"Tiles/{tid}", scale)
        img.paste(t, (c * ts, r * ts), t)
    tinted = tint_image(img, (0.55, 0.64, 0.82), brightness=0.38).convert("RGB")
    tinted.save(out_path, optimize=True)


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    for sub in ("icons", "dice", "ui", "audio"):
        (ASSETS_DIR / sub).mkdir(parents=True, exist_ok=True)

    records: list[tuple[str, str, str]] = []  # (project_rel, pack_id, source_rel)

    # 1. Sprites (Hero + 15 Enemies)
    for fname, (pack, rel, flip_left) in SPRITE_MAP.items():
        im = Image.open(LIB / pack / rel).convert("RGBA")
        if flip_left:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        im = im.resize((64, 64), Image.Resampling.NEAREST)
        im.save(ASSETS_DIR / fname, optimize=True)
        records.append((f"assets/{fname}", pack, rel))

    # 2. Icons (Slates, Relics, HUD)
    for fname, (pack, rel, scale) in ICON_MAP.items():
        im = Image.open(LIB / pack / rel).convert("RGBA")
        if scale > 1:
            im = im.resize((im.width * scale, im.height * scale), Image.Resampling.NEAREST)
        im.save(ASSETS_DIR / "icons" / fname, optimize=True)
        records.append((f"assets/icons/{fname}", pack, rel))

    # 3. Real Dice Faces
    for fname, (pack, rel) in DICE_MAP.items():
        shutil.copy2(LIB / pack / rel, ASSETS_DIR / "dice" / fname)
        records.append((f"assets/dice/{fname}", pack, rel))

    # 4. Fantasy UI Borders & Dividers (tinted soft gold/slate for dark theme)
    for fname, (pack, rel) in UI_MAP.items():
        im = Image.open(LIB / pack / rel).convert("RGBA")
        if fname == "panel-border-gold.png":
            im = tint_image(im, (1.0, 0.80, 0.30), brightness=1.0)
        else:
            im = tint_image(im, (0.55, 0.68, 0.88), brightness=0.95)
        im.save(ASSETS_DIR / "ui" / fname, optimize=True)
        records.append((f"assets/ui/{fname}", pack, rel))

    # 5. Real Audio SFX
    for fname, (pack, rel) in AUDIO_MAP.items():
        shutil.copy2(LIB / pack / rel, ASSETS_DIR / "audio" / fname)
        records.append((f"assets/audio/{fname}", pack, rel))

    # 6. Dungeon Tilemap Backgrounds (composed strictly from kenney-tiny-dungeon CC0 tiles)
    build_dungeon_bg(
        ASSETS_DIR / "bg-floor-1.png",
        wall_tiles=["tile_0040.png", "tile_0014.png", "tile_0057.png"],
        floor_tiles=["tile_0048.png", "tile_0049.png", "tile_0051.png", "tile_0042.png"],
        decor_row=[
            (2, "tile_0008.png"), (6, "tile_0045.png"), (10, "tile_0020.png"),
            (1, "tile_0082.png"), (12, "tile_0089.png"),
        ],
        tint=(0.72, 0.96, 0.86),
        glow_color=(52, 211, 153),
    )
    build_dungeon_bg(
        ASSETS_DIR / "bg-floor-2.png",
        wall_tiles=["tile_0028.png", "tile_0040.png", "tile_0058.png"],
        floor_tiles=["tile_0048.png", "tile_0050.png", "tile_0042.png", "tile_0053.png"],
        decor_row=[
            (3, "tile_0029.png"), (6, "tile_0019.png"), (10, "tile_0029.png"),
            (2, "tile_0063.png"), (6, "tile_0074.png"), (11, "tile_0054.png"),
        ],
        tint=(1.12, 0.72, 0.56),
        glow_color=(249, 115, 22),
    )
    build_dungeon_bg(
        ASSETS_DIR / "bg-floor-3.png",
        wall_tiles=["tile_0014.png", "tile_0059.png", "tile_0040.png"],
        floor_tiles=["tile_0036.png", "tile_0037.png", "tile_0038.png", "tile_0039.png"],
        decor_row=[
            (3, "tile_0041.png"), (6, "tile_0021.png"), (10, "tile_0041.png"),
            (1, "tile_0064.png"), (12, "tile_0065.png"),
        ],
        tint=(0.76, 0.66, 1.15),
        glow_color=(167, 139, 250),
    )
    build_stone_tile(ASSETS_DIR / "stone-tile.png")

    for bg_name in ("bg-floor-1.png", "bg-floor-2.png", "bg-floor-3.png", "stone-tile.png"):
        records.append((f"assets/{bg_name}", "kenney-tiny-dungeon", "Tiles/tile_*.png (composed tilemap)"))

    # 7. Generate LICENSES.md
    lines = [
        "# 许可声明 (LICENSES)\n\n",
        "本项目 `dice-delve`（骰子地牢）的自研代码与样式采用 **MIT License**。\n",
        "本项目的所有美术精灵、骰子贴图、奇幻 UI 边框、地牢瓦片背景与真实音效素材均来自共享素材库 `E:\\Dev\\Assets\\` 中的白名单 **CC0 1.0** 公共领域素材包，全部本地打包随项目发布，零外链 CDN。\n\n",
        "## 使用的第三方素材包汇总\n\n",
        "| 素材包 ID | 名称 | 作者 | 许可 | 来源 URL |\n",
        "| --- | --- | --- | --- | --- |\n",
    ]
    used_packs = sorted(set(p for _, p, _ in records))
    for pid in used_packs:
        m = PACK_META[pid]
        lines.append(f"| `{pid}` | {m['name']} | {m['author']} | {m['license']} | {m['source']} |\n")

    lines.extend([
        "\n## 第三方素材文件逐项清单\n\n",
        "| 项目内路径 | 来源素材包 | 原始文件 | 作者 | 许可 |\n",
        "| --- | --- | --- | --- | --- |\n",
    ])
    for proj_rel, pid, src_rel in sorted(records):
        m = PACK_META[pid]
        lines.append(f"| `{proj_rel}` | `{pid}` | `{src_rel}` | {m['author']} | {m['license']} |\n")

    lines.extend([
        "\n## 代码与运行时声明\n\n",
        "- 自研代码许可：MIT License\n",
        "- 第三方运行时 JS/CSS 框架依赖：无（原生 HTML5 / CSS / ES Modules / Canvas 2D）\n",
        "- 外部 CDN / 远程字体 / 统计脚本：无\n",
    ])
    (ROOT / "LICENSES.md").write_text("".join(lines), encoding="utf-8", newline="\n")

    total_bytes = sum(p.stat().st_size for p in ASSETS_DIR.rglob("*") if p.is_file())
    print(f"Vendored {len(records)} CC0 assets into {ASSETS_DIR} ({total_bytes / 1024:.1f} KB total)")


if __name__ == "__main__":
    main()
