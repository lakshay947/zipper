from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
UPLOADED_SOURCE = Path(
    r"C:/Users/vatsl/.gemini/antigravity/brain/352db95a-7a24-4387-91d9-55ddfb84f92e/.user_uploaded/media_1796374653100_bbf6fe32.jpg"
)
LOGO_SOURCE = ROOT / "assets" / "logo-source.png"
ICONS_DIR = ROOT / "public" / "icons"
SPLASH_DIR = ROOT / "public" / "splash"


def extract_logo_source() -> Image.Image:
    """Extract the centered rounded-square ZIPPER icon cleanly without modifying its artwork."""
    if LOGO_SOURCE.exists():
        return Image.open(LOGO_SOURCE).convert("RGBA")

    if not UPLOADED_SOURCE.exists():
        raise FileNotFoundError(f"Logo source not found at {LOGO_SOURCE} or {UPLOADED_SOURCE}")

    src = Image.open(UPLOADED_SOURCE).convert("RGBA")
    # Measured glass rim bounds in 1024x571 upload: x=[323..700], y=[97..475] -> 378x378 centered at (512, 286)
    size = 382
    cx, cy = 512, 286
    left = cx - size // 2
    top = cy - size // 2
    cropped = src.crop((left, top, left + size, top + size))

    # Supersampled rounded-square alpha mask so corners sit cleanly on #000000 and #FFFFFF surfaces
    scale = 4
    mask_hi = Image.new("L", (size * scale, size * scale), 0)
    draw = ImageDraw.Draw(mask_hi)
    radius = int(84 * scale)
    draw.rounded_rectangle(
        (2 * scale, 2 * scale, (size - 2) * scale, (size - 2) * scale),
        radius=radius,
        fill=255,
    )
    mask = mask_hi.resize((size, size), Image.Resampling.LANCZOS)
    cropped.putalpha(mask)

    master = cropped.resize((512, 512), Image.Resampling.LANCZOS)
    LOGO_SOURCE.parent.mkdir(parents=True, exist_ok=True)
    master.save(LOGO_SOURCE, format="PNG", optimize=True)
    return master


def make_square_icon(master: Image.Image, target_size: int, padding_ratio: float = 0.0, bg=(0, 0, 0, 0)) -> Image.Image:
    canvas = Image.new("RGBA", (target_size, target_size), bg)
    inner = int(round(target_size * (1.0 - 2.0 * padding_ratio)))
    resized = master.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (target_size - inner) // 2
    canvas.paste(resized, (offset, offset), resized)
    return canvas


def make_splash(master: Image.Image, width: int, height: int, bg: tuple[int, int, int, int]) -> Image.Image:
    canvas = Image.new("RGBA", (width, height), bg)
    icon_size = min(width, height) // 4
    icon = master.resize((icon_size, icon_size), Image.Resampling.LANCZOS)
    x = (width - icon_size) // 2
    y = (height - icon_size) // 2
    canvas.paste(icon, (x, y), icon)
    return canvas.convert("RGB")


def main() -> None:
    master = extract_logo_source()
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    SPLASH_DIR.mkdir(parents=True, exist_ok=True)

    # Standard & Apple PWA icons
    make_square_icon(master, 192, padding_ratio=0.04, bg=(0, 0, 0, 255)).save(
        ICONS_DIR / "icon-192.png", format="PNG", optimize=True
    )
    make_square_icon(master, 512, padding_ratio=0.04, bg=(0, 0, 0, 255)).save(
        ICONS_DIR / "icon-512.png", format="PNG", optimize=True
    )
    # Maskable icon with generous 16% safe-zone padding on pure black background
    make_square_icon(master, 512, padding_ratio=0.16, bg=(0, 0, 0, 255)).save(
        ICONS_DIR / "icon-maskable-512.png", format="PNG", optimize=True
    )
    make_square_icon(master, 180, padding_ratio=0.06, bg=(0, 0, 0, 255)).convert("RGB").save(
        ICONS_DIR / "apple-touch-icon-180.png", format="PNG", optimize=True
    )
    make_square_icon(master, 32, padding_ratio=0.0).save(
        ICONS_DIR / "favicon-32.png", format="PNG", optimize=True
    )
    make_square_icon(master, 16, padding_ratio=0.0).save(
        ICONS_DIR / "favicon-16.png", format="PNG", optimize=True
    )
    make_square_icon(master, 48, padding_ratio=0.0).save(
        ROOT / "public" / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    # In-app UI logo as WebP (Section 1A: images are SVG or WebP only)
    make_square_icon(master, 256, padding_ratio=0.0).save(
        ROOT / "public" / "logo.webp", format="WEBP", quality=95, method=6
    )

    # iOS Splash Screens for Black (#000000) and White (#FFFFFF) themes
    splash_sizes = [
        (1179, 2556),
        (1290, 2796),
        (1170, 2532),
    ]
    for w, h in splash_sizes:
        make_splash(master, w, h, (0, 0, 0, 255)).save(
            SPLASH_DIR / f"splash-dark-{w}x{h}.png", format="PNG", optimize=True
        )
        make_splash(master, w, h, (255, 255, 255, 255)).save(
            SPLASH_DIR / f"splash-light-{w}x{h}.png", format="PNG", optimize=True
        )

    print("Generated logo-source.png, PWA icons, favicons, and iOS splash screens.")


if __name__ == "__main__":
    main()
