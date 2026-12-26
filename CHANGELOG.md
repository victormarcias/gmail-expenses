# Changelog

All notable changes to Gmail Expenses are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versions are `<years since 2026>.<month>.<patch>`: 0.11.0 is November 2026
and 1.1.0 is January 2027. An extra release within a month bumps the patch.

[Español](CHANGELOG.es.md)

## [Unreleased]

### Security

- **Manual entry:** the HTML written to the page goes through DOMPurify.

### Added

- **Airlines:** purchase confirmations go to Vacaciones, and the wallet
  payment of the same purchase adds no second row.
- **Payments:** payment confirmations from a bill payment service.
- **Manual entry:** Mes shows its total in USD, at the dollar of the month's
  day 1, with that rate beside it.
- **Demo:** the manual entry app on invented data, on GitHub Pages.
- **Manual entry:** tapping a category's bar filters Mes by it.
- **Manual entry:** the tags under a price in Mes slide in and out.
- **Manual entry:** the total of Mes counts from the last one seen to the
  new one.
- **Manual entry:** an envelope before the category of a Mes row marks an
  expense loaded from an email, and its editor says so.
- **Manual entry:** swiping a row of Mes to the left deletes it, with an undo,
  and swiping the editor down closes it. The editor slides down as it closes.
- **Manual entry:** tapping anywhere on a row opens its editor. Agregar clears
  the category after adding. Agregar and the editor show the chosen category
  in its color. The tab bar only hides with the keyboard open, the amount is
  easier to see, sign-in is the white Google button and Ajustes reads
  `Último build`.
- **Manual entry:** a change to a row of Mes doesn't replay the animations
  of the bars and rows.
- **Categories:** `Business`, a manual entry category with its own
  column.
- **Manual entry:** the Agregar screen fits any phone: the category buttons
  take the height the screen leaves, and the screen scrolls a little.
- **Manual entry:** loading squares stand for the categories until the
  first connection, and the grid animates once on each open.
- **Tests:** `./tests/run-tests.sh` checks the syntax of every script and runs
  the parser and category tests. A pre-commit hook and a GitHub Actions
  workflow run them with a test linter, and mutation testing checks every
  push that changes code or tests and every pull request.
- **Screenshots:** a commit that touches `web/` retakes the app screenshots.
- **README:** an Architecture section with a diagram of the modules.
- **Manual entry:** an expense shows as added at once and is sent in the
  background, kept on the phone and retried until the sheet has it.
- **Manual entry:** the chosen category shows under the Agregar screen's
  title.
- **Manual entry:** the price sits below the category buttons, and the tab
  bar sits lower on phones with a home indicator.
- **Manual entry:** Ajustes shows when the app was published.
- **Manual entry:** the current month is fetched as the app opens, before
  Mes is tapped.

### Changed

- **Manual entry:** one script per screen.
- **Script:** the files of `source/` are `.js`.
- **Storage:** expenses live in Firestore. The sheet is an export, rewritten
  by each run for the months that changed.
- **Manual entry:** the app reads and writes Firestore, signed in with
  Google, and is served by Firebase Hosting. Mes shows at once and updates
  live, and a row's amount, detail and status can be edited, or the row
  deleted. The Apps Script API is removed.
- **Categories:** `Ocio` is now `Gustitos`, so rename its header in
  the existing monthly tabs. Mascotas and Otros have new button colors, and
  Mascotas a new emoji.
- **Categories:** each one's emoji and color are set next to it in
  `Categories.gs`, whose order is that of the app's buttons and of the
  columns of new monthly tabs.
- **Manual entry:** the page is now an installable app on GitHub Pages,
  with its own icon and no Google banner, and three screens: Agregar, Mes
  (the month's total, a bar per category and every row, whose category
  can be changed) and Ajustes. Mes opens with the copy saved on the phone
  and updates when the fresh data arrives, with a line showing it loads.
  The script serves only its API, protected by the `API_KEY` Script
  Property.
- **Sheet:** a row with a due date goes to the tab of the month it's due,
  not the month the run happens in.

- **Deploy:** `deploy.sh` also prints the Apps Script project's URL, next
  to the web app's.

### Fixed

- **Sheet:** a bill or statement repeated in a month (same currency and
  total) is written once.
- **Payments:** bills come only from the biller's own email, not from a
  bank's notice of invoices due.
- **Cards:** a call to pay the card is read as a statement, due dates can name
  the month, and a wallet's card statement is a Pagar row. A card's payment
  confirmation adds no row.
- **Payments:** a payment confirmation with the same amount as a bill
  marks it Pagado instead of adding a row.
- **Adjusted receipts:** the window after the first receipt is 15 minutes,
  and Ajustes changes it.
- **Links:** `scripts/links.sh` prints every link of the project, as does
  `deploy.sh`.
- **Archiving:** Ajustes can archive the handled emails.
- **Amounts:** pesos and USD are saved and shown without cents.

### Fixed

- **Gmail:** with archiving on, an email with a bill still to pay stays in
  the inbox.

## [0.11.0] - 2026-11-26

### Added

- **Manual entry:** a one-screen web page (category, detail, price, Add) that
  writes a paid row into the current month's tab. It is served by the script
  as a web app only its owner can open, with the project logo on the page and
  a square favicon on its tab. `deploy.sh` installs it and prints its URL.
- **Categories:** `Ocio`, `Mascotas`, `Impuestos`, `Educación` and
  `Vacaciones`, for manual entries. The web app shows them as a
  grid of colored emoji buttons; the chosen one stays pressed and its name
  shows below. No category is chosen at first.
- **Project:** logo at the top of the README, and a Spanish
  `README.es.md`.

### Changed

- **Gmail:** handled emails are marked as read along with the label.
- **Payments:** confirmations from the banks' bill payment site are skipped:
  the bill is already a row.
- **Deploy:** clasp uses its own named user, so signing in to another
  project's account no longer logs this one out.
- **Bills:** water bills in installments give one Pagar row per installment.
- **Categories:** `Servicios` is gone. Phone, internet and TV bills go to
  `Hogar`, and digital services to `Suscripciones`.
- **Project:** the Apps Script code lives in `source/`, which is what
  `clasp push` uploads.
- **Setup:** `setup.sh` remembers the browser steps it finished and skips
  them when run again.
- **Manual entry:** adding an expense is faster: one call to the server
  per Add, the row goes right above TOTAL with no sort, and the categories
  come with the page.

### Fixed

- **Adjusted receipts:** only an earlier receipt from the same sender makes
  an email an adjusted receipt. A reply or another email in the thread no
  longer drops a real receipt.
- **TOTAL:** a TOTAL row left among the data by rows added by hand below it
  is removed, so totals aren't counted twice.

[Unreleased]: https://github.com/victormarcias/gmail-expenses/compare/0.11.0...HEAD
[0.11.0]: https://github.com/victormarcias/gmail-expenses/releases/tag/0.11.0
