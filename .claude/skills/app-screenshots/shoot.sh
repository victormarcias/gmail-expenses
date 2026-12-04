#!/bin/sh
# Retakes docs/app-add.png and docs/app-month.png from a demo copy of
# public/. Run from the repo root.
set -e

skill=$(dirname "$0")
demo=$(mktemp -d)
trap 'rm -rf "$demo"' EXIT

cp -R public/. "$demo"
cp "$skill/mock-before.js" "$skill/mock-after.js" "$demo"
node "$skill/categories.js" source/Categories.gs > "$demo/categories.js"
python3 -I - "$demo/index.html" <<'EOF'
import re, sys, pathlib
page = pathlib.Path(sys.argv[1])
app = '<script src="app.js" defer></script>'
text = page.read_text()
# The Firebase SDK only exists on Firebase Hosting: the mock stands in
text = re.sub(r'<script defer\s+src="/__/[^"]+"></script>\s*', '', text)
if app not in text:
    sys.exit('index.html no longer loads app.js the expected way')
page.write_text(text.replace(app,
    '<script src="categories.js"></script>\n  '
    + '<script src="mock-before.js"></script>\n  ' + app
    + '\n  <script src="mock-after.js" defer></script>'))
EOF

node "$skill/shoot.mjs" "$demo"

# Half size, as every README screenshot
python3 -I - "$demo" docs <<'EOF'
import sys
from PIL import Image
demo, images = sys.argv[1], sys.argv[2]
for screen in ('add', 'month'):
    shot = Image.open(f'{demo}/{screen}.png')
    shot = shot.resize((shot.width // 2, shot.height // 2), Image.LANCZOS)
    shot.save(f'{images}/app-{screen}.png', optimize=True)
    print(f'docs/app-{screen}.png')
EOF
