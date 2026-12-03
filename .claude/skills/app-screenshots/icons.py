"""Rebuilds web/icons/ from assets/favicon.png. Run from the repo root."""
from PIL import Image

SIZES = {
    'web/icons/apple-touch-icon.png': 180,
    'web/icons/icon-192.png': 192,
    'web/icons/icon-512.png': 512,
}

favicon = Image.open('assets/favicon.png').convert('RGB')
for path, size in SIZES.items():
    favicon.resize((size, size), Image.LANCZOS).save(path, optimize=True)
    print(path)
