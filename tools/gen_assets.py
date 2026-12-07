# -*- coding: utf-8 -*-
"""
Procedural local art generator for Dice Delve (骰子地牢).
Generates original dark-fantasy dungeon backdrops, stone textures, and enemy sprites
using Pillow so all assets are 100% original and stored locally without external CDNs.
"""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)


def clamp(v, lo=0, hi=255):
    return max(lo, min(hi, int(v)))


def gen_dungeon_bg(filename, top_rgb, bot_rgb, glow_rgb, arch_rgb, seed):
    """Generate a 640x240 atmospheric dungeon arena background with stone arches and runes."""
    rng = random.Random(seed)
    w, h = 640, 240
    img = Image.new("RGBA", (w, h))
    px = img.load()

    # Vertical atmospheric gradient with subtle noise
    for y in range(h):
        t = y / (h - 1)
        r0 = top_rgb[0] * (1 - t) + bot_rgb[0] * t
        g0 = top_rgb[1] * (1 - t) + bot_rgb[1] * t
        b0 = top_rgb[2] * (1 - t) + bot_rgb[2] * t
        for x in range(w):
            # Subtle radial torch glow on left and right pillars
            d1 = math.hypot(x - 140, y - 92)
            d2 = math.hypot(x - 500, y - 92)
            glow = max(0.0, 1.0 - d1 / 170.0) ** 2 * 0.42 + max(0.0, 1.0 - d2 / 170.0) ** 2 * 0.42
            n = rng.randint(-5, 5)
            r = clamp(r0 + glow_rgb[0] * glow + n)
            g = clamp(g0 + glow_rgb[1] * glow + n)
            b = clamp(b0 + glow_rgb[2] * glow + n)
            px[x, y] = (r, g, b, 255)

    draw = ImageDraw.Draw(img, "RGBA")

    # Stone brick background lines
    brick_h = 24
    for row in range(0, h, brick_h):
        draw.line([(0, row), (w, row)], fill=(0, 0, 0, 48), width=1)
        offset = 24 if (row // brick_h) % 2 else 0
        for col in range(offset, w, 48):
            draw.line([(col, row), (col, row + brick_h)], fill=(0, 0, 0, 38), width=1)

    # Background stone arches
    for ax in (80, 240, 400, 560):
        draw.pieslice([ax - 62, 20, ax + 62, 160], 180, 360, fill=(*arch_rgb, 110))
        draw.rectangle([ax - 62, 90, ax + 62, h - 42], fill=(*arch_rgb, 110))
        draw.arc([ax - 64, 18, ax + 64, 162], 180, 360, fill=(255, 255, 255, 22), width=2)

    # Pillars
    for px_x in (20, 148, 492, 620):
        draw.rectangle([px_x - 14, 0, px_x + 14, h - 40], fill=(*arch_rgb, 210))
        draw.rectangle([px_x - 14, 0, px_x - 10, h - 40], fill=(255, 255, 255, 20))
        draw.rectangle([px_x + 10, 0, px_x + 14, h - 40], fill=(0, 0, 0, 90))

    # Floor slab with perspective lines
    floor_y = h - 46
    draw.rectangle([0, floor_y, w, h], fill=(clamp(bot_rgb[0] * 0.72), clamp(bot_rgb[1] * 0.72), clamp(bot_rgb[2] * 0.78), 255))
    draw.line([(0, floor_y), (w, floor_y)], fill=(*glow_rgb, 110), width=2)
    for i in range(-6, 7):
        x_top = w // 2 + i * 44
        x_bot = w // 2 + i * 80
        draw.line([(x_top, floor_y), (x_bot, h)], fill=(0, 0, 0, 75), width=2)

    # Subtle glowing rune circles etched in wall center
    cx, cy = w // 2, 94
    for rad in (44, 34):
        draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=(*glow_rgb, 46), width=2)
    for k in range(6):
        ang = k * math.pi / 3
        x1 = cx + math.cos(ang) * 34
        y1 = cy + math.sin(ang) * 34
        x2 = cx + math.cos(ang + math.pi * 2 / 3) * 34
        y2 = cy + math.sin(ang + math.pi * 2 / 3) * 34
        draw.line([(x1, y1), (x2, y2)], fill=(*glow_rgb, 36), width=1)

    img.save(ASSETS / filename, "PNG", optimize=True)


def gen_stone_texture():
    """Generate a subtle tileable dark rune-stone texture for the board background."""
    rng = random.Random(42)
    size = 128
    img = Image.new("RGBA", (size, size), (22, 27, 42, 255))
    px = img.load()
    for y in range(size):
        for x in range(size):
            v = rng.randint(-7, 7)
            diag = int(math.sin((x + y) * 0.14) * 3)
            px[x, y] = (clamp(24 + v + diag), clamp(30 + v + diag), clamp(46 + v + diag), 255)
    draw = ImageDraw.Draw(img, "RGBA")
    # Subtle stone cracks
    for _ in range(8):
        x0, y0 = rng.randint(8, size - 8), rng.randint(8, size - 8)
        for _ in range(4):
            x1 = clamp(x0 + rng.randint(-14, 14), 0, size - 1)
            y1 = clamp(y0 + rng.randint(-14, 14), 0, size - 1)
            draw.line([(x0, y0), (x1, y1)], fill=(10, 12, 20, 90), width=1)
            x0, y0 = x1, y1
    img.save(ASSETS / "stone-tile.png", "PNG", optimize=True)


def draw_sym_creature(spec):
    """Draw a crisp 128x128 original fantasy creature emblem/sprite."""
    size = 128
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")

    primary = spec["primary"]
    secondary = spec["secondary"]
    eye = spec["eye"]
    accent = spec["accent"]
    shape = spec["shape"]

    # Soft aura halo behind creature
    aura = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ad = ImageDraw.Draw(aura, "RGBA")
    ad.ellipse([20, 22, 108, 110], fill=(*accent, 75))
    aura = aura.filter(ImageFilter.GaussianBlur(10))
    img.alpha_composite(aura)

    # Ground shadow
    draw.ellipse([28, 102, 100, 118], fill=(0, 0, 0, 115))

    if shape == "slime":
        draw.chord([22, 42, 106, 116], 180, 360, fill=(*primary, 255), outline=(*secondary, 255), width=3)
        draw.rectangle([22, 78, 106, 104], fill=(*primary, 255))
        draw.ellipse([22, 92, 106, 112], fill=(*primary, 255))
        draw.ellipse([36, 56, 52, 68], fill=(255, 255, 255, 75))
        # Eyes
        draw.ellipse([42, 72, 54, 86], fill=(15, 20, 30, 255))
        draw.ellipse([74, 72, 86, 86], fill=(15, 20, 30, 255))
        draw.ellipse([45, 75, 50, 80], fill=(*eye, 255))
        draw.ellipse([77, 75, 82, 80], fill=(*eye, 255))
    elif shape == "skull":
        # Hooded skeleton warrior
        draw.polygon([(64, 16), (26, 54), (24, 106), (104, 106), (102, 54)], fill=(*secondary, 255))
        draw.ellipse([38, 28, 90, 78], fill=(*primary, 255), outline=(30, 35, 45, 255), width=3)
        draw.rectangle([48, 66, 80, 84], fill=(*primary, 255))
        for tx in (54, 62, 70):
            draw.line([(tx, 70), (tx, 84)], fill=(25, 28, 38, 255), width=2)
        draw.ellipse([46, 46, 59, 60], fill=(15, 18, 28, 255))
        draw.ellipse([69, 46, 82, 60], fill=(15, 18, 28, 255))
        draw.ellipse([50, 50, 56, 56], fill=(*eye, 255))
        draw.ellipse([72, 50, 78, 56], fill=(*eye, 255))
        # Blade on side
        draw.polygon([(98, 28), (112, 22), (104, 90), (94, 86)], fill=(*accent, 255))
    elif shape == "spider":
        # Legs
        for dy in (-14, -2, 10, 22):
            draw.line([(44, 68 + dy // 2), (14, 52 + dy), (10, 82 + dy // 2)], fill=(*secondary, 255), width=4)
            draw.line([(84, 68 + dy // 2), (114, 52 + dy), (118, 82 + dy // 2)], fill=(*secondary, 255), width=4)
        # Abdomen + Head
        draw.ellipse([34, 34, 94, 86], fill=(*primary, 255), outline=(*accent, 255), width=3)
        draw.ellipse([44, 64, 84, 98], fill=(*secondary, 255))
        # Glowing cluster eyes
        for ex, ey, er in [(52, 78, 4), (64, 74, 5), (76, 78, 4), (58, 85, 3), (70, 85, 3)]:
            draw.ellipse([ex - er, ey - er, ex + er, ey + er], fill=(*eye, 255))
    elif shape == "knight":
        # Horned armored warrior / goblin / obsidian knight
        draw.polygon([(34, 38), (18, 16), (44, 28)], fill=(*accent, 255))
        draw.polygon([(94, 38), (110, 16), (84, 28)], fill=(*accent, 255))
        draw.rounded_rectangle([32, 30, 96, 104], radius=16, fill=(*primary, 255), outline=(*secondary, 255), width=4)
        draw.rectangle([40, 52, 88, 66], fill=(15, 18, 28, 255))
        draw.ellipse([48, 55, 58, 63], fill=(*eye, 255))
        draw.ellipse([70, 55, 80, 63], fill=(*eye, 255))
        # Shield emblem
        draw.polygon([(22, 62), (46, 62), (44, 94), (34, 108), (24, 94)], fill=(*secondary, 255), outline=(*accent, 255), width=2)
        draw.polygon([(96, 26), (108, 26), (104, 94), (98, 94)], fill=(*accent, 255))
    elif shape == "golem":
        # Massive stone/lava boss with floating crown runes
        draw.polygon([(64, 10), (98, 30), (112, 72), (94, 108), (34, 108), (16, 72), (30, 30)],
                     fill=(*primary, 255), outline=(*secondary, 255), width=4)
        # Cracks / lava veins
        draw.line([(64, 24), (54, 52), (68, 76), (56, 98)], fill=(*accent, 255), width=3)
        draw.line([(40, 44), (54, 52)], fill=(*accent, 255), width=2)
        draw.line([(88, 46), (68, 76)], fill=(*accent, 255), width=2)
        # Visor eyes
        draw.polygon([(40, 48), (58, 54), (42, 60)], fill=(*eye, 255))
        draw.polygon([(88, 48), (70, 54), (86, 60)], fill=(*eye, 255))
        # Core crystal
        draw.polygon([(64, 62), (76, 76), (64, 90), (52, 76)], fill=(*eye, 255), outline=(255, 255, 255, 200), width=2)
    elif shape == "mage":
        # Floating spectral mage / archon
        draw.polygon([(64, 12), (30, 52), (40, 106), (64, 94), (88, 106), (98, 52)],
                     fill=(*primary, 255), outline=(*accent, 255), width=3)
        draw.ellipse([44, 34, 84, 70], fill=(14, 16, 28, 255))
        draw.ellipse([51, 47, 60, 56], fill=(*eye, 255))
        draw.ellipse([68, 47, 77, 56], fill=(*eye, 255))
        # Orbiting rune diamond
        for rx, ry in [(22, 46), (106, 46), (64, 14)]:
            draw.polygon([(rx, ry - 9), (rx + 7, ry), (rx, ry + 9), (rx - 7, ry)], fill=(*accent, 255))
    elif shape == "hero":
        # Hero rune-delver cloak & lantern/die
        draw.polygon([(64, 18), (28, 58), (24, 108), (104, 108), (100, 58)],
                     fill=(*primary, 255), outline=(*accent, 255), width=3)
        draw.ellipse([42, 30, 86, 72], fill=(24, 30, 46, 255), outline=(*secondary, 255), width=2)
        draw.ellipse([51, 46, 59, 54], fill=(*eye, 255))
        draw.ellipse([69, 46, 77, 54], fill=(*eye, 255))
        # Glowing rune die emblem on chest
        draw.rounded_rectangle([52, 74, 76, 98], radius=5, fill=(*accent, 255), outline=(255, 255, 255, 220), width=2)
        for px, py in [(58, 80), (64, 86), (70, 92)]:
            draw.ellipse([px - 2, py - 2, px + 2, py + 2], fill=(20, 24, 38, 255))

    img.save(ASSETS / f"sprite-{spec['id']}.png", "PNG", optimize=True)


def main():
    gen_stone_texture()
    # 3 floor backdrops
    gen_dungeon_bg("bg-floor-1.png", (16, 28, 34), (11, 18, 26), (52, 211, 153), (22, 36, 44), 101)
    gen_dungeon_bg("bg-floor-2.png", (38, 18, 18), (20, 12, 16), (251, 146, 60), (44, 22, 22), 202)
    gen_dungeon_bg("bg-floor-3.png", (24, 16, 44), (12, 10, 26), (167, 139, 250), (32, 22, 54), 303)

    # Sprites for hero and enemy archetypes
    specs = [
        {"id": "hero", "shape": "hero", "primary": (37, 68, 118), "secondary": (96, 165, 250), "eye": (125, 211, 252), "accent": (251, 191, 36)},
        {"id": "slime", "shape": "slime", "primary": (34, 197, 94), "secondary": (134, 239, 172), "eye": (254, 240, 138), "accent": (52, 211, 153)},
        {"id": "skeleton", "shape": "skull", "primary": (226, 232, 240), "secondary": (71, 85, 105), "eye": (56, 189, 248), "accent": (148, 163, 184)},
        {"id": "spider", "shape": "spider", "primary": (88, 28, 135), "secondary": (46, 16, 78), "eye": (163, 230, 53), "accent": (192, 132, 252)},
        {"id": "goblin", "shape": "knight", "primary": (77, 124, 15), "secondary": (100, 116, 139), "eye": (250, 204, 21), "accent": (245, 158, 11)},
        {"id": "gargoyle", "shape": "golem", "primary": (71, 85, 105), "secondary": (148, 163, 184), "eye": (56, 189, 248), "accent": (34, 211, 238)},
        {"id": "imp", "shape": "slime", "primary": (220, 38, 38), "secondary": (251, 146, 60), "eye": (254, 240, 138), "accent": (249, 115, 22)},
        {"id": "beetle", "shape": "spider", "primary": (154, 52, 18), "secondary": (67, 20, 7), "eye": (251, 191, 36), "accent": (249, 115, 22)},
        {"id": "construct", "shape": "knight", "primary": (120, 53, 15), "secondary": (180, 83, 9), "eye": (56, 189, 248), "accent": (251, 191, 36)},
        {"id": "obsidian", "shape": "knight", "primary": (30, 27, 46), "secondary": (88, 28, 135), "eye": (244, 63, 94), "accent": (251, 113, 133)},
        {"id": "colossus", "shape": "golem", "primary": (69, 26, 3), "secondary": (234, 88, 12), "eye": (254, 240, 138), "accent": (251, 146, 60)},
        {"id": "stalker", "shape": "mage", "primary": (30, 41, 59), "secondary": (71, 85, 105), "eye": (244, 63, 94), "accent": (129, 140, 248)},
        {"id": "riftmage", "shape": "mage", "primary": (76, 29, 149), "secondary": (139, 92, 246), "eye": (56, 189, 248), "accent": (192, 132, 252)},
        {"id": "lich", "shape": "skull", "primary": (203, 213, 225), "secondary": (59, 7, 100), "eye": (52, 211, 153), "accent": (167, 139, 250)},
        {"id": "chaostwin", "shape": "knight", "primary": (88, 28, 135), "secondary": (190, 24, 93), "eye": (253, 224, 71), "accent": (244, 114, 182)},
        {"id": "archon", "shape": "golem", "primary": (49, 46, 129), "secondary": (168, 85, 247), "eye": (253, 224, 71), "accent": (56, 189, 248)},
    ]
    for sp in specs:
        draw_sym_creature(sp)

    total = sum(p.stat().st_size for p in ASSETS.glob("*.png"))
    print(f"Generated {len(list(ASSETS.glob('*.png')))} PNG assets in {ASSETS} ({total / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
