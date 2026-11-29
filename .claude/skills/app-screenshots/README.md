# app-screenshots

Retakes the README screenshots of the manual entry app (`web/`): the Agregar
and Mes screens, phone-sized and in dark mode, filled with generic demo data
instead of the real API. It writes `images/app-add.png` and
`images/app-month.png`.

On request it also rebuilds `web/icons/` from `images/favicon.png`. It needs
Google Chrome, Node.js and Pillow, and touches nothing outside those images.
