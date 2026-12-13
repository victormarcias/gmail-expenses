#!/bin/sh
# Retakes docs/app-add.png and docs/app-month.png from the demo's build of
# the app. Run from the repo root.
set -e

skill=$(dirname "$0")
demo=$(mktemp -d)
trap 'rm -rf "$demo"' EXIT

node demo/build.mjs "$demo" >/dev/null
cp "$skill/mock-after.js" "$demo"
python3 -I - "$demo/index.html" <<'EOF'
import sys, pathlib
page = pathlib.Path(sys.argv[1])
page.write_text(page.read_text().replace(
    '</head>', '  <script src="mock-after.js" defer></script>\n</head>'))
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
