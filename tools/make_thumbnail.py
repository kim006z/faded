#!/usr/bin/env python3
"""Draw the Devpost thumbnail (1200x900) for Faded.

The word opacity and the constellation are computed by the shipped core
(`src/faded-core.js`) through QuickJS, so the thumbnail is a picture of the real
model rather than an artist's impression of it.

    python3 tools/make_thumbnail.py
"""

from __future__ import annotations

import json
import math
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "screenshots" / "thumbnail.png"

W, H = 1200, 900
BG = (20, 17, 14)
INK = (239, 230, 216)
DIM = (168, 158, 143)
FAINT = (111, 101, 89)
AMBER = (233, 178, 95)
LINE = (50, 42, 36)
CARD = (28, 24, 21)

SERIF = "/usr/share/fonts/truetype/freefont/FreeSerif.ttf"
SERIF_BOLD = "/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf"
SANS = "/usr/share/fonts/truetype/freefont/FreeSans.ttf"
MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def core_data() -> dict:
    import quickjs

    ctx = quickjs.Context()
    ctx.eval((ROOT / "src" / "faded-core.js").read_text(encoding="utf-8"))
    now = 1797045271454
    ctx.eval("var NOTES = FadedCore.demoNotes(%d);" % now)
    spans = ctx.eval(
        "JSON.stringify(FadedCore.tokenSpans("
        "NOTES.filter(function(n){return n.tag==='kitchen';})[0], %d + 12.5*FadedCore.DAY_MS))" % now
    )
    layout = ctx.eval("JSON.stringify(FadedCore.constellationLayout(NOTES, %d, {width: 560, height: 300}))" % now)
    return {"spans": json.loads(spans), "layout": json.loads(layout)}


def mix(colour, background, alpha: float):
    return tuple(int(background[i] + (colour[i] - background[i]) * alpha) for i in range(3))


def draw_glow(image: Image.Image) -> None:
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(glow)
    for radius in range(520, 0, -12):
        alpha = int(26 * (1 - radius / 520) ** 2)
        draw.ellipse([W - 250 - radius, -260 - radius, W - 250 + radius, -260 + radius],
                     fill=(233, 178, 95, alpha))
    for radius in range(420, 0, -12):
        alpha = int(16 * (1 - radius / 420) ** 2)
        draw.ellipse([180 - radius, H + 120 - radius, 180 + radius, H + 120 + radius],
                     fill=(143, 185, 138, alpha))
    image.alpha_composite(glow)


def draw_words(draw: ImageDraw.ImageDraw, spans: list, origin, width: int, size: int, line_height: int) -> int:
    """Lay the note body out word by word, honouring the core's per-word ink."""
    f = font(SERIF, size)
    x, y = origin
    for span in spans:
        text = span["text"]
        if span.get("space"):
            x += draw.textlength(" ", font=f)
            continue
        word = text.strip().replace("[[", "").replace("]]", "")
        if not word:
            x += draw.textlength(text, font=f)
            continue
        w = draw.textlength(word, font=f)
        if x + w > origin[0] + width:
            x = origin[0]
            y += line_height
        if span["ghost"]:
            draw.rounded_rectangle([x + 2, y + size * 0.50, x + max(10, w - 1), y + size * 0.72],
                                   radius=4, fill=mix((239, 230, 216), CARD, 0.26))
        else:
            alpha = max(0.22, min(1.0, 0.10 + 0.90 * (span["ink"] / 100) ** 0.75))
            draw.text((x, y), word, font=f, fill=mix(INK, CARD, alpha))
        x += w + draw.textlength(" ", font=f)
        if text != word:
            x += 0
    return y + line_height


def draw_constellation(image: Image.Image, layout: dict, box) -> None:
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    x0, y0, bw, bh = box
    sx = bw / layout["width"]
    sy = bh / layout["height"]
    pos = {}
    for node in layout["nodes"]:
        pos[node["id"]] = (x0 + node["x"] * sx, y0 + node["y"] * sy)
    for edge in layout["edges"]:
        a = pos[edge["from"]]
        b = pos[edge["to"]]
        draw.line([a, b], fill=(239, 230, 216, 46 if not edge["mutual"] else 70), width=1)
    for node in layout["nodes"]:
        x, y = pos[node["id"]]
        r = max(6.0, 4.5 + node["radius"] * 0.8)
        alpha = int(40 + 170 * node["ink"] / 100)
        colour = {"sharp": (239, 230, 216), "worn": AMBER, "faint": (192, 138, 99), "gone": (107, 92, 77)}[node["state"]]
        draw.ellipse([x - r - 9, y - r - 9, x + r + 9, y + r + 9], fill=colour + (max(10, alpha // 5),))
        draw.ellipse([x - r, y - r, x + r, y + r], fill=colour + (alpha,))
    image.alpha_composite(layer)


def main() -> int:
    data = core_data()
    image = Image.new("RGBA", (W, H), BG + (255,))
    draw_glow(image)
    draw = ImageDraw.Draw(image)

    # masthead
    draw.text((72, 50), "SILICON VALLEY BUILDATHON  ·  OPEN ENDED", font=font(MONO, 17), fill=AMBER)

    # wordmark
    draw.text((64, 78), "Faded", font=font(SERIF_BOLD, 126), fill=INK)
    faded_width = draw.textlength("Faded", font=font(SERIF_BOLD, 126))
    draw.ellipse([64 + faded_width + 8, 182, 64 + faded_width + 28, 202], fill=AMBER)
    draw.text((72, 222), "notes that fade unless you use them", font=font(SERIF, 32), fill=DIM)

    # card with the real word-level fade
    card = [72, 286, W - 72, 524]
    draw.rounded_rectangle(card, radius=18, fill=CARD + (255,), outline=LINE + (255,), width=1)
    draw.text((100, 308), "KITCHEN  ·  INK 16%  ·  DUE NOW", font=font(MONO, 15), fill=DIM)
    draw.text((100, 334), "Pickling salt: 3% by weight, not by volume", font=font(SERIF, 31), fill=INK)
    draw_words(draw, data["spans"], (100, 388), card[2] - card[0] - 56, 28, 45)

    # constellation panel
    panel = [72, 548, W - 72, 748]
    draw.rounded_rectangle(panel, radius=18, fill=(23, 19, 16, 255), outline=LINE + (255,), width=1)
    draw.text((100, 564), "MEMORY CONSTELLATION  ·  NODE SIZE = HALF-LIFE, GLOW = INK LEFT", font=font(MONO, 13), fill=FAINT)
    draw_constellation(image, data["layout"], (120, 590, W - 240, 136))

    # footer chips
    chips = ["word-level fading", "linked notes lend ink", "one HTML file", "kim006z.github.io/faded"]
    x = 72
    for chip in chips:
        w = draw.textlength(chip, font=font(MONO, 17)) + 34
        draw.rounded_rectangle([x, 786, x + w, 830], radius=22, outline=LINE + (255,), fill=(28, 24, 21, 255))
        draw.text((x + 17, 797), chip, font=font(MONO, 17), fill=INK if chip.startswith("kim") else DIM)
        x += w + 12

    image.convert("RGB").save(OUT, quality=95)
    print(f"wrote {OUT} ({image.width}x{image.height})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
