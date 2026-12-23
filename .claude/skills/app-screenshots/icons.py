"""Rebuilds public/icons/ from assets/favicon.png. Run from the repo root."""

from PIL import Image, ImageOps

SIZES = {
    "public/icons/apple-touch-icon.png": 180,
    "public/icons/icon-192.png": 192,
    "public/icons/icon-512.png": 512,
}

favicon = Image.open("assets/favicon.png").convert("RGB")
for path, size in SIZES.items():
    icon = ImageOps.contain(favicon, (size, size), Image.Resampling.LANCZOS)
    icon.save(path, optimize=True)
    print(path)
