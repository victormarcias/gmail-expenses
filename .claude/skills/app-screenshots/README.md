# app-screenshots

Retakes the README screenshots of the manual entry app (`public/`): the Agregar
and Mes screens, phone-sized and in dark mode, filled with generic demo data
instead of the real API. It writes `docs/app-add.png` and
`docs/app-month.png`. The pre-commit hook runs the same script when `public/`
is staged.

On request it also rebuilds `public/icons/` from `assets/favicon.png`. It needs
Google Chrome, Node.js and Pillow, and touches nothing outside those images.
