"""Render the bundled, seamless Gotham rooftop loop with Pillow and FFmpeg."""
import math
import random
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ASSETS = Path(__file__).resolve().parents[1] / "assets"
COLS, ROWS = 176, 64
FRAMES, FPS = 120, 15
CELL_W, CELL_H = 6, 8
rng = random.Random(19)
skyline = []
for layer, baseline in enumerate((43, 54, 67)):
    x = -2
    while x < COLS:
        width = rng.randrange(4, 14)
        roof = baseline - rng.randrange(4, 19)
        windows = [(i, j) for i in range(x + 1, x + width - 1, 2)
                   for j in range(roof + 2, baseline + 1, 3) if rng.random() < 0.35]
        skyline.append((layer, x, width, roof, baseline, windows))
        x += width + rng.randrange(0, 3)
rain = [(rng.randrange(COLS), rng.randrange(ROWS)) for _ in range(95)]


def scene(phase):
    t = math.tau * phase
    grid = Image.new("L", (COLS, ROWS))
    draw = ImageDraw.Draw(grid)
    # Elliptical pools of light behind the towers and a slowly drifting signal.
    cx = 41 + round(3 * math.sin(t))
    for r in range(65, 0, -1):
        draw.ellipse((cx-r, 24-r//2, cx+r, 24+r//2), fill=2 + (65-r)//6)
    draw.polygon([(cx-11,16),(cx-6,18),(cx-3,18),(cx-2,15),(cx,17),
                  (cx+2,15),(cx+3,18),(cx+7,18),(cx+11,16),(cx+8,21),
                  (cx+5,20),(cx+3,22),(cx,24),(cx-3,22),(cx-5,20),(cx-8,21)], fill=3)
    for layer, x, width, roof, baseline, windows in skyline:
        draw.rectangle((x,roof,x+width,baseline), fill=4-layer)
        draw.line((x,roof,x+width,roof), fill=9-layer)
        if width > 8:
            draw.line((x+2,roof-3,x+2,roof), fill=6)
        for wx, wy in windows:
            draw.point((wx,wy), fill=8 + (wx+wy) % 5)
    # Cowl, high collar, shoulder plates and cape, in three-quarter profile.
    draw.polygon([(103,64),(111,52),(124,46),(130,40),(129,31),(128,17),
                  (127,7),(133,17),(139,16),(146,18),(151,9),(150,26),
                  (152,30),(151,33),(154,37),(151,38),(150,42),(146,45),
                  (147,48),(158,51),(169,55),(176,63),(176,64)], fill=1)
    draw.line([(128,9),(131,20),(139,18),(146,20),(150,13)], fill=12)
    draw.polygon([(131,22),(138,19),(145,21),(149,25),(147,28),(139,26)], fill=5)
    draw.line([(139,28),(146,30),(149,28)], fill=15)
    draw.polygon([(141,34),(147,32),(149,35),(153,37),(149,38),(148,41),
                  (145,43),(142,41)], fill=8)
    draw.line([(145,39),(150,38)], fill=3)
    draw.line([(126,44),(133,40),(138,45),(146,46)], fill=8)
    draw.line([(109,57),(122,49),(127,48),(119,57)], fill=9)
    draw.line([(131,48),(141,52),(147,49),(158,53)], fill=6)
    for x, y in rain:
        rx = (x - int(phase * COLS)) % COLS
        ry = (y + int(phase * ROWS * 3)) % ROWS
        draw.line((rx,ry,rx-1,ry+1), fill=7)
    return np.asarray(grid)


# Each cell is a bitmap glyph with a dim backing tone to keep silhouettes intact.
font = ImageFont.truetype(str(ASSETS / "fonts/SpaceMono-Regular.ttf"), 9)
atlas = []
for level, glyph in enumerate(" .,:;-~+=!*xoz#@"):
    tone = level * 4
    tile = Image.new("RGB", (CELL_W, CELL_H), (2+tone//5, 4+tone//4, 8+tone//3))
    ImageDraw.Draw(tile).text((0,-3), glyph, font=font,
                              fill=(7+tone, 12+tone, 19+int(tone*1.12)))
    atlas.append(np.asarray(tile))
atlas = np.asarray(atlas)
size = f"{COLS*CELL_W}x{ROWS*CELL_H}"
command = ["ffmpeg","-v","error","-y","-f","rawvideo","-pixel_format","rgb24",
           "-video_size",size,"-framerate",str(FPS),"-i","-","-an","-c:v","libx264",
           "-pix_fmt","yuv420p","-crf","17","-movflags","+faststart",str(ASSETS/"knight-loop.mp4")]
with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
    for index in range(FRAMES):
        cells = atlas[scene(index / FRAMES)]
        pixels = cells.transpose(0,2,1,3,4).reshape(ROWS*CELL_H,COLS*CELL_W,3)
        if index == 0:
            Image.fromarray(pixels).save(ASSETS / "knight-still.png")
        encoder.stdin.write(pixels.tobytes())
    encoder.stdin.close()
    if encoder.wait():
        raise SystemExit("FFmpeg failed to encode the loop")
