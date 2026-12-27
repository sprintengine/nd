"""Makes the page's pictures of the app from the screenshot walk's output.

    ND_SHOTS_DIR=/tmp/shots pnpm --filter @nd/mobile web:shots
    python3 apps/landing/scripts/app_screens.py /tmp/shots

Each picture is a 390 pt screenshot with a phone's status bar added above it,
saved 780 px wide as site/assets/app-<name>.webp. Needs Pillow.
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# Picture name -> the walk's journey and screen (the number between them may
# change), and the time on the phone's clock, which has to fit what the screen says.
SCREENS = {
    # Conor has had 5.5 kWh at 7.2 kW since 23:02.
    "host": ("host", "host-home", "23:48"),
    "earnings": ("host", "earnings", "23:49"),
    # Tonight is still free, and free cancellation runs until 21:00.
    "charger": ("driver", "charger", "18:40"),
    "book": ("driver", "book", "18:42"),
    # 5 h 24 m are left until 07:00.
    "session": ("night", "session-charging", "01:36"),
    # The car was unplugged at 06:41 and the slot has ended.
    "receipt": ("night", "receipt", "07:05"),
}
SIZE = (780, 1688)
BAR = 92
SCALE = 4  # the status bar is drawn larger, then reduced, for smooth edges

LANDING = Path(__file__).resolve().parent.parent
FONT = LANDING.parent / "mobile/assets/fonts/Inter-SemiBold.ttf"


def find(shots: Path, journey: str, screen: str) -> Path:
    found = sorted(shots.glob(f"390-{journey}-[0-9][0-9]-{screen}.png"))
    if not found:
        sys.exit(f"No screenshot 390-{journey}-NN-{screen}.png in {shots}")
    return found[0]


def status_bar(clock: str) -> Image.Image:
    """White time, signal and battery on nothing, with the camera's black pill."""
    bar = Image.new("RGBA", (SIZE[0] * SCALE, BAR * SCALE))
    draw = ImageDraw.Draw(bar)

    def box(x0: float, y0: float, x1: float, y1: float, r: float, **paint):
        draw.rounded_rectangle([v * SCALE for v in (x0, y0, x1, y1)], r * SCALE, **paint)

    white = (255, 255, 255, 255)
    font = ImageFont.truetype(str(FONT), 30 * SCALE)
    draw.text((104 * SCALE, 52 * SCALE), clock, font=font, fill=white, anchor="mm")
    box(294, 24, 486, 78, 27, fill=(0, 0, 0, 255))
    for i in range(4):
        box(618 + i * 9, 58 - i * 5, 624 + i * 9, 63, 2, fill=white)
    box(668, 40, 712, 63, 7, outline=(255, 255, 255, 120), width=2 * SCALE)
    box(672, 44, 702, 59, 4, fill=white)
    box(714, 48, 717, 55, 1, fill=(255, 255, 255, 120))
    return bar.resize((SIZE[0], BAR), Image.Resampling.LANCZOS)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: app_screens.py <folder of screenshots>")
    shots = Path(sys.argv[1])
    for name, (journey, screen, clock) in SCREENS.items():
        bar = status_bar(clock)
        shot = Image.open(find(shots, journey, screen)).convert("RGB")
        shot = shot.resize(SIZE, Image.Resampling.LANCZOS)
        picture = Image.new("RGB", (SIZE[0], SIZE[1] + BAR))
        # The screen's own top row, stretched up, so the bar has its colour.
        picture.paste(shot.crop((0, 0, SIZE[0], 1)).resize((SIZE[0], BAR)), (0, 0))
        picture.paste(shot, (0, BAR))
        picture.paste(bar, (0, 0), bar)
        out = LANDING / f"site/assets/app-{name}.webp"
        picture.save(out, quality=82, method=6)
        print(f"{out.relative_to(LANDING)}  {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
