<p align="center">
  <img src="docs/logo.png" alt="Gmail Expenses" width="240">
</p>

# Gmail Expenses

[![Tests][tests-badge]][tests-runs]

[tests-badge]: https://github.com/victormarcias/gmail-expenses/actions/workflows/tests.yml/badge.svg?branch=develop
[tests-runs]: https://github.com/victormarcias/gmail-expenses/actions/workflows/tests.yml

[Español](README.es.md)

📧 Google Apps Script that reads expense emails from Gmail every hour and
writes them into a Google Sheet, one row per transaction. Made for Argentina:
amounts like `$ 12.345,67`, dólar cripto / blue, local senders.

It only reads the email body, never PDF attachments.

📱 Cash expenses and anything without an email go in from the phone, through
an installable app with the month's totals (see
[Adding an expense by hand](#adding-an-expense-by-hand)).

## What it detects

| Column | Senders | Estado |
|---|---|---|
| 🏠 Hogar | Payments to `BILLS` (electricity, gas, water, municipal taxes, phone, internet and TV). Their bills (and home insurance and bank invoices due) are read | Pagar for bills, Pagado for payments |
| 🖥️ Suscripciones | `SUBSCRIPTIONS`: digital services (streaming, music, games, apps, cloud, AI). Their receipts, ARS or USD, credit card charges skipped | Pagado |
| 💊 Salud | `PREPAGAS` (health insurance), paid by automatic debit | Pagado |
| 💳 Tarjetas | `CREDIT_CARDS` (credit card statements only, not account statements: one row per balance, ARS and USD) | Pagar |
| 🚗 Transporte | Uber, Cabify | Pagado |
| 🎁 Compras | MercadoLibre, only debit / account money purchases; payments and transfers to anyone not known (see below) | Pagado |
| 📦 Otros | Payment confirmations from any other sender (gateways, shops), never from a known one | Pagado |
| 🥑 Supermercado | PedidosYa Market, Jumbo, Disco, Vea, Coto, Carrefour, Día, ChangoMâs, La Anónima | Pagado |
| 🍔 Delivery | PedidosYa (orders and Plus, not Market), Rappi (orders and Prime), Uber Eats | Pagado |

## The sheet

One tab per month (`2026-11`). With the default categories, the columns are
`Fecha`, `Detalle`, `Hogar`, `Suscripciones`, `Tarjetas`, `Compras`,
`Delivery`, `Supermercado`, `Salud`, `Mascotas`, `Gustitos`, `Vacaciones`,
`Educación`, `Transporte`, `Impuestos`, `Business`, `Otros`, `USD`,
`Vencimiento` and `Estado`.

- A row with a due date goes to the tab of the month **it's due**, when it's
  paid. The rest go to the tab of the month the run happens in, not the
  email's.
- One row per transaction, sorted by email date (`Fecha`), with the sender's
  name in `Detalle` and the amount in its category column.
- An email of the same thread that arrives within `ADJUSTED_RECEIPT_HOURS` of
  an earlier receipt from the same sender (an adjusted receipt) adds no row:
  the first amount stays.
- A row with the same sender, due date and total as one already in its tab
  (a bill or statement sent twice) is not written again.
- `USD`: the original amount of USD charges. The same row also has the amount
  in pesos in its category, at the dollar set in `USD_RATE` (cripto by
  default) from [DolarApi](https://dolarapi.com).
  The rate used is in the cell's note; if DolarApi is down, the last rate that
  worked is used and the note says so.
  The conversion is a reference at the run day's rate, not the amount
  actually paid: the real pesos amount is copied in by hand once known.
- An email with both a pesos and a USD amount (a statement with both balances,
  from some banks) gives two rows: one with the pesos balance, and one with the
  USD balance and its conversion.
- `Vencimiento`: due date for bills and statements.
- `Estado`: Pagar / Pagado dropdown. Card statements and due notices come in
  as Pagar; switch them by hand once paid.
- Payments: house and phone/internet bills come in as Pagar. Many services send
  no payment confirmation, so mark them Pagado by hand. Each payment or transfer
  confirmation from a `PAYMENTS` sender is a Pagado row named after the payee,
  in the category of a known sender with the payee's name (`Hogar` for a
  utility), or `Compras` if none. An email listing invoices due gives one Pagar
  row per invoice, named and categorized the same way (`Hogar` if unknown).
  Confirmations from any sender that isn't known (a payment gateway, a shop) are
  picked up by their subject and go to `Otros` unless the payee is known;
  they're named after the payee in the subject, or the sender. Paid by credit
  card, it adds nothing: it's already in the statement.
- `TOTAL` row at the bottom: sums for every category and `USD`. It's rebuilt
  on every run, so rows added by hand are included.

## Emails

- Every handled email is labeled `Gmail Expenses`, marked as read and left in
  the inbox. Delete them once they're in the sheet.
- If the amount couldn't be read, it's labeled all the same, with no row: the
  reason is only in the run's log (*Executions* in the Apps Script editor).
  After fixing the patterns, remove the label and the next run picks it up
  again.
- Each run looks at every unlabeled inbox email from a known sender, and at
  payment confirmations from any other sender, however old. Labeled emails
  are skipped, so a row is never added twice. Archived emails are never
  looked at.
- An email from a known sender whose subject doesn't match isn't an
  expense: it gets no label and stays in the inbox, and every run checks it
  again. Archive or delete it to keep runs fast.
- A run stops scanning after 4 minutes (Apps Script kills it at 6), writes
  what it has and labels only those emails; the rest wait for the next run.
  The first run on a full inbox may need a few manual `run()`s.

## ⚠️ Double counting

Card statements are added to the total. Anything paid with a credit card that
also has its own email (a ride, a bill, the prepaga) is counted twice: once in
its column and once inside the statement. Online shop purchases, streaming and
payments already skip credit card charges for this reason (`CREDIT_CARD`, when
the email says so); the rest don't, since they're assumed to be paid with debit
or account money.

## Adding an expense by hand

[web/](web) is an installable app (PWA) with three screens:

- **Agregar:** pick a category, type the price and tap Agregar. It writes a
  `Pagado` row into the current month's tab, with the Detalle field as its
  detail (`Detalle` unless edited). Amounts over 1,000,000 are rejected, to
  catch a mistyped extra zero. The expense shows as added at once and is sent
  in the background: until the sheet has it, it is kept on the phone, counted
  as "por enviar" and retried.
- **Mes:** the month's total, what is still to pay, a bar per category and
  every row by day. The arrows move between months. Tapping a row's icon
  opens a category picker: after Confirmar, the amount moves to that
  column.
- **Ajustes:** the API URL and key, the API's deploy version and when the
  app was published.

Pulling down from the top of any screen reloads the app.

<p align="center">
  <img src="docs/app-add.png" alt="Agregar screen: amount, category grid
  with Supermercado chosen, detail field and Agregar button" width="240">
  <img src="docs/app-month.png" alt="Mes screen: month total, amount to
  pay, a bar per category and the rows of the day" width="240">
</p>

GitHub Pages hosts it (`.github/workflows/pages.yml` publishes `web/` on every
change). The script is only its API ([WebApp.gs](source/WebApp.gs)): a web app
anyone can reach, which answers only requests carrying the key. To install it
on the phone:

1. In the Apps Script project, add the Script Property `API_KEY` with a long
   random value (`openssl rand -hex 24`).
2. Run `./deploy.sh`. It uploads the code, creates the web app and copies
   its URL (it ends in `/exec`).
3. Open the Pages URL in Safari, then *Share → Add to Home Screen*.
4. Open the app from the home screen and paste the URL and the key in
   Ajustes. They are kept on the phone only.

Every `./deploy.sh` publishes a new version of the API, and the URL stays the
same.

## Architecture

<p align="center">
  <img src="docs/architecture.svg" alt="Architecture: Gmail and a schedule
  feed the mail scanner, parser and sheet writer in Apps Script, which write
  to Google Sheets; the expense app adds rows through the web API">
</p>

## Setup

Needs [Node.js](https://nodejs.org). From the repo, run:

```bash
./scripts/setup.sh
```

It installs [clasp](https://github.com/google/clasp) (Google's CLI for Apps
Script), creates the Apps Script project and uploads the code, then opens each
page where something has to be done by hand:

1. Turn on the Apps Script API.
2. Create the sheet and paste its URL.
3. Add `FILE_ID` in *Project Settings → Script Properties* (the script copies
   the value).

   <img src="docs/script-properties.png" alt="Script Properties with a
   FILE_ID property" width="480">

4. Run `install()` from the editor and accept the permissions. It creates
   the trigger that calls `run()` every `RUN_EVERY_HOURS`.

   <img src="docs/run-function.png" alt="Apps Script editor function
   menu: install, run, dryRun and the other functions" width="480">

   <img src="docs/trigger.png" alt="Apps Script trigger: run, Time-driven,
   Hour timer, Every hour" width="480">

It can be run again at any time: it skips what's already done. The browser
steps it finished are kept in `.setup-done` (git-ignored); deleting it
repeats them.

After that, every change goes up with `./deploy.sh` (it signs its own `clasp`
user in as `CLASP_ACCOUNT` from `.env` if needed, runs `clasp push` and updates
the web app). Copy `.env.example` to `.env` first. To process right
away, run `run()` from the editor.

> ⚠️ Edit locally, not in the web editor: `clasp push` overwrites whatever
> was changed there.

## Configuration

Every setting is explained in a comment beside it, in the file it lives in:

- [Config.gs](source/Config.gs): run interval, `dryRun()` options, the dollar
  rate and the label.
- [Categories.gs](source/Categories.gs): senders, categories and their patterns.
  To add a category, add a key to `CATEGORIES`.

Only IDs go in Script Properties.

### Testing changes

`./tests/run-tests.sh` checks the syntax of every script and runs the parser
and category tests, with invented emails. Run `npm install` once first: it
also sets a pre-commit hook that runs them, as does GitHub Actions on every
push to `develop` and every pull request. `npm run test:mutation` runs
mutation testing, which every pull request also gets.

After a change, run `./deploy.sh --open`, then run `dryRun()` from the
editor: it logs what `run()` would do with the unlabeled inbox emails, plus the
labeled ones from the last `DRY_RUN_HOURS`, without labeling anything or
touching the sheet.

```
OK       [Salud] 12/11/2026 Prepaga – Tu factura está disponible
         $ 185000 | vence 22/11/2026 | Pagado
REVIEW   [Compras] 05/11/2026 Wallet – Pago aprobado en Empresa
         no amount found
         body: "Hola,\nLe pagaste a Empresa…"
SKIP     [Compras] 08/11/2026 Tienda – Compraste Auriculares
         skipIf matched
IGNORED  Delivery – 50% OFF en tu próximo pedido
         subject didn't match
```

Write custom patterns against the `body` it logs for `REVIEW` emails: it's
the cleaned plain text the patterns run against, which often differs from
how the email looks.
