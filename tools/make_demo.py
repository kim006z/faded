#!/usr/bin/env python3
"""Build the Faded demo video from real screenshots of the deployed app.

Every frame that shows the product is a screenshot of `index.html` running in a
browser (the files in `screenshots/`), moved with a slow push-in so the video
reads as a film rather than a slideshow. The title and end cards are drawn here.

    python3 tools/make_demo.py

Requires: Pillow, ffmpeg.
"""

from __future__ import annotations

import pathlib
import shutil
import subprocess
import sys
from dataclasses import dataclass
from typing import List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
FRAMES = ROOT / "docs" / "frames"
VIDEO = ROOT / "docs" / "demo.mp4"

W, H = 1280, 720
CAPTION_H = 62
FPS = 30

BG = (20, 17, 14)
INK = (239, 230, 216)
DIM = (168, 158, 143)
AMBER = (233, 178, 95)
CAPTION_BG = (14, 12, 10)

SERIF = "/usr/share/fonts/truetype/freefont/FreeSerif.ttf"
SERIF_BOLD = "/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf"
SERIF_ITALIC = "/usr/share/fonts/truetype/freefont/FreeSerifItalic.ttf"
MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"
MONO_BOLD = "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf"


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


@dataclass
class Scene:
    kind: str                       # "title" | "shot" | "end"
    seconds: float
    caption: str = ""
    image: Optional[str] = None
    crop: Optional[Tuple[int, int, int, int]] = None   # in source pixels
    zoom: Tuple[float, float] = (1.0, 1.06)
    kicker: str = ""
    headline: str = ""
    sub: str = ""


def draw_caption(draw: ImageDraw.ImageDraw, caption: str) -> None:
    if not caption:
        return
    top = H - CAPTION_H
    draw.rectangle([0, top, W, H], fill=CAPTION_BG)
    draw.rectangle([0, top, W, top + 1], fill=(58, 48, 40))
    draw.rectangle([0, top + 1, 4, H], fill=AMBER)
    draw.text((26, top + 20), caption, font=font(SERIF, 25), fill=(228, 220, 208))


def fit(image: Image.Image, box: Tuple[int, int, int, int]) -> Image.Image:
    """Crop and resize a source screenshot into the video frame."""
    x0, y0, x1, y1 = box
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = min(image.width, x1), min(image.height, y1)
    crop = image.crop((x0, y0, x1, y1))
    target_w, target_h = W, H - CAPTION_H
    scale = min(target_w / crop.width, target_h / crop.height)
    crop = crop.resize((max(1, int(crop.width * scale)), max(1, int(crop.height * scale))), Image.LANCZOS)
    frame = Image.new("RGB", (W, H - CAPTION_H), BG)
    frame.paste(crop, ((target_w - crop.width) // 2, (target_h - crop.height) // 2))
    return frame


def shot_frame(image: Image.Image, scene: Scene, t: float) -> Image.Image:
    zoom = scene.zoom[0] + (scene.zoom[1] - scene.zoom[0]) * t
    if scene.crop:
        x0, y0, x1, y1 = scene.crop
    else:
        x0, y0, x1, y1 = 0, 0, image.width, image.height
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    half_w = (x1 - x0) / (2 * zoom)
    half_h = (y1 - y0) / (2 * zoom)
    box = (int(cx - half_w), int(cy - half_h), int(cx + half_w), int(cy + half_h))
    body = fit(image, box)
    frame = Image.new("RGB", (W, H), BG)
    frame.paste(body, (0, 0))
    draw_caption(ImageDraw.Draw(frame), scene.caption)
    return frame


def title_frame(scene: Scene) -> Image.Image:
    frame = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(frame)
    if scene.kind == "end":
        art_path = SHOTS / "02-constellation.png"
        if art_path.exists():
            art = Image.open(art_path).convert("RGB")
            art = art.crop((900, 180, 1880, 820)).resize((W // 2, H - CAPTION_H), Image.LANCZOS)
            art = Image.eval(art, lambda value: int(value * 0.42))
            frame.paste(art, (W // 2, 0))
            draw.rectangle([0, 0, W // 2, H], fill=BG)
    # soft amber glow
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    for radius in range(560, 0, -10):
        alpha = int(22 * (1 - radius / 560) ** 2)
        gdraw.ellipse([W - 280 - radius, -220 - radius, W - 280 + radius, -220 + radius],
                      fill=(233, 178, 95, alpha))
    frame = Image.alpha_composite(frame.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(frame)

    if scene.kicker:
        draw.text((84, 96), scene.kicker, font=font(MONO, 17), fill=AMBER)
    draw.text((78, 132), scene.headline, font=font(SERIF_BOLD, 116), fill=INK)
    width = draw.textlength(scene.headline, font=font(SERIF_BOLD, 116))
    draw.ellipse([84 + width + 6, 214, 84 + width + 26, 234], fill=AMBER)
    y = 276
    for line in scene.sub.split("\n"):
        draw.text((86, y), line, font=font(SERIF, 30), fill=DIM)
        y += 42
    draw_caption(draw, scene.caption)
    return frame


def main(argv: Optional[List[str]] = None) -> int:
    if FRAMES.exists():
        shutil.rmtree(FRAMES)
    FRAMES.mkdir(parents=True)

    scenes: List[Scene] = [
        Scene("title", 4.6, kicker="SILICON VALLEY BUILDATHON  ·  OPEN ENDED",
              headline="Faded", sub="notes that fade unless you use them",
              caption="A note app whose ink is what is left of your memory of it."),
        Scene("shot", 6.0, image="01-today.png", zoom=(1.0, 1.05),
              caption="Seven notes. Each one's ink is what is left after the last time you used it."),
        Scene("shot", 6.6, image="02-constellation.png", zoom=(1.02, 1.10),
              caption="The same collection as a map: node size is half-life, glow is ink left."),
        Scene("shot", 6.2, image="01-today.png", crop=(300, 300, 1200, 763), zoom=(1.0, 1.06),
              caption="Words go one at a time — grammar first, numbers and nouns last."),
        Scene("shot", 5.8, image="03-veiled.png", zoom=(1.0, 1.06),
              caption="Open a note and it sits behind a veil: remember it, or admit you peeked."),
        Scene("shot", 5.8, image="04-peeked.png", zoom=(1.02, 1.08),
              caption="Peeking halves the half-life. Looking has a cost, and it is on screen."),
        Scene("shot", 6.4, image="05-remembered.png", zoom=(1.0, 1.07),
              caption="Remembering doubles it — and the note it links to borrows ink, briefly."),
        Scene("shot", 6.4, image="06-time-machine-30d.png", zoom=(1.0, 1.06),
              caption="+30 days: the argument, before you have lived it. Reviews stay locked."),
        Scene("shot", 5.4, image="07-composer.png", zoom=(1.0, 1.05),
              caption="Links are typed, not configured: [[the title]] is the whole UI."),
        Scene("end", 5.2, headline="Faded", sub="one HTML file · no account · no server\nkim006z.github.io/faded",
              caption="60 assertions on the shipped core · MIT"),
    ]

    frame_number = 0
    for scene in scenes:
        total = int(scene.seconds * FPS)
        if scene.kind in ("title", "end"):
            frame = title_frame(scene)
            for _ in range(total):
                frame.save(FRAMES / f"frame_{frame_number:05d}.png")
                frame_number += 1
            continue
        assert scene.image
        image = Image.open(SHOTS / scene.image).convert("RGB")
        for index in range(total):
            frame = shot_frame(image, scene, index / max(1, total - 1))
            frame.save(FRAMES / f"frame_{frame_number:05d}.png")
            frame_number += 1

    print(f"{frame_number} frames in {FRAMES}")

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("ffmpeg not found; frames only")
        return 1
    subprocess.run([
        ffmpeg, "-y", "-loglevel", "error", "-framerate", str(FPS),
        "-i", str(FRAMES / "frame_%05d.png"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart",
        str(VIDEO),
    ], check=True)
    print(f"video: {VIDEO}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
