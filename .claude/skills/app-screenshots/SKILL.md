---
name: app-screenshots
description: Retake the README screenshots of the manual entry app (public/) with demo data, and rebuild public/icons/ from assets/favicon.png. Use when the user runs /app-screenshots, or asks to update the app's screenshots or icons after a UI change.
model: haiku
metadata:
  author: Victor Marcias
---

# App screenshots

The scripts live next to this file. Run everything from the repo root.

1. **Screenshots:** run `sh .claude/skills/app-screenshots/shoot.sh`. It
   copies `public/` to a temp folder, swaps Firebase for demo data
   (`mock-before.js`, `mock-after.js`, and the categories that
   `categories.js` reads from `source/Categories.gs`), takes phone-sized
   dark-mode shots of the Agregar and Mes screens with headless Chrome
   (`shoot.mjs`), and saves them at half size as `docs/app-add.png` and
   `docs/app-month.png`.
2. **Icons,** only if the user asks or `assets/favicon.png` changed: run
   `python3 -I .claude/skills/app-screenshots/icons.py`. It rebuilds
   `public/icons/` (apple-touch-icon, 192, 512) from the favicon.
3. Read the new images and check that every screen fits the width and
   shows the demo rows. If one looks wrong, say what, and stop.
4. Leave the changes uncommitted.

The demo data is generic on purpose: no real amounts, senders or names.
When a screen gains new elements, add the data it needs to
`mock-before.js`.
