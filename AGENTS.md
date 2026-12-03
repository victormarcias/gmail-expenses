# Gmail Expenses — project guide

Google Apps Script (V8) that reads expense emails from Gmail every hour and
writes one row per transaction into a Google Sheet, one tab per month
(`2026-11`). Made for Argentina: `$ 12.345,67` amounts, dólar cripto / blue,
local senders. Only the email body is read, never attachments.

## Files

| File | What it holds |
|---|---|
| `source/Main.gs` | `install()` (trigger), `run()`, `dryRun()`, `scanMessages()`, `sources()` |
| `source/Config.gs` | Hand-edited settings: `RUN_EVERY_HOURS`, `DRY_RUN_*`, `USD_RATE`, `LABEL` |
| `source/Categories.gs` | Hand-edited senders, `CATEGORIES` (sheet column, app emoji and color; their order is the sheet's and the app's), `PAYMENTS`, generic patterns |
| `source/Parse.gs` | `parseMessage()`, amount/date parsing, DolarApi rate |
| `source/Sheet.gs` | Monthly tab writing, headers matched by name, `TOTAL` row |
| `source/Gmail.gs` | Gmail search and per-message labeling (advanced Gmail service) |
| `source/WebApp.gs` | `doPost()` JSON API for `web/`, checked against `API_KEY` (Script Properties): `config`, `add`, `month`, `recategorize` |
| `web/` | Manual entry PWA on GitHub Pages (`.github/workflows/pages.yml`): Agregar, Mes, Ajustes |
| `tests/` | Tests (Vitest), one `<module>.test.js` per `source/` module, with invented emails; `gas.js` holds the shared fakes |
| `scripts/setup.sh` | Guided install: clasp, project, push, then opens each browser step |
| `deploy.sh` | `scripts/login.sh`, `clasp push`, then the web app (created, or moved to a new version), its URL and the project's URL; `--open` opens the project |
| `tests/run-tests.sh` | Syntax check of every script, then Vitest; all offline |
| `tests/mutation.sh` | Mutation testing (Stryker, `tests/stryker.config.json`) on a `.js` copy of `source/` |
| `tests/hooks/pre-commit` | Runs the test linter and the tests on the staged content (`core.hooksPath`) |
| `tests/eslint.config.mjs` | Test linter (`@vitest/eslint-plugin`), on `tests/` only |
| `.github/workflows/tests.yml` | Test linter and tests on every push to `develop` and pull request |
| `.github/workflows/mutation.yml` | Mutation testing on every pull request |
| `preview.sh` | Serves `web/` on `localhost:8080` and opens it |
| `scripts/login.sh` | Signs clasp in as `CLASP_ACCOUNT` from `.env` (git-ignored; template `.env.example`) |
| `source/appsscript.json` | Time zone (Buenos Aires), Gmail advanced service, V8 |
| `docs/` | README images: logo, architecture diagram and screenshots |
| `assets/` | Square favicon (`favicon.png`), source of `web/icons/` |
| `.claude/skills/app-screenshots/` | `/app-screenshots`: retakes `docs/app-*.png` with demo data and rebuilds `web/icons/` |
| `CHANGELOG.md` | Keep a Changelog, Unreleased promoted monthly (`.es.md` mirrors it) |

## How it works

- `run()` (trigger, or by hand) scans every unlabeled inbox email from a known
  sender whose subject matches, plus `anySender` payment confirmations found
  by `query`. Each one gives rows, no rows (`skipIf`) or a review reason
  (logged). Every handled email gets the `Gmail Expenses` label.
- A row with a due date goes to the tab of its due month (`rowTab()`); the
  rest go to the tab of the month the run happens in, not the email's month.
- A row with a due date whose sender, due date and total match a row already
  in its tab is dropped (`withoutDuplicates()`); its email is still labeled.
- Rows are written before labels, so a failed write retries next run.
- An email less than `ADJUSTED_RECEIPT_HOURS` after an earlier one of its
  Gmail thread is an adjusted receipt: labeled, no row, so the first
  email's amount is the one that counts.
- `TIME_BUDGET_MS` (4 min) stops scanning before Apps Script's 6-minute
  limit; the rest waits for the next run.
- USD amounts: own `USD` column, plus the peso conversion in the category,
  with the rate in a cell note. A statement with both balances gives 2 rows.
- Bills of `BILLS` (phone, internet and TV included) are read as
  `BILL_PATTERNS`: a Pagar row with the due date, marked Pagado by hand. A
  payment confirmation is a separate Pagado row, named after the payee and
  categorized by known sender name, or `PAYMENTS.category`.
  Brubank's invoices due work the same way, one Pagar row each (`items`).
- The app queues each manual entry on the phone and sends it until the API
  answers; `SENT_IDS` (Script Properties) keeps a retry from adding a row
  twice.
- `dryRun()` logs `OK` / `REVIEW` / `SKIP` / `IGNORED` per email without
  touching the sheet or labels: the way to test pattern changes.

## Personal data — never commit or publish

- `.clasp.json` (scriptId) and `.env` (account): git-ignored.
  `/commit` stops if either shows up.
- `FILE_ID` (the sheet's ID) and `API_KEY` live only in Script Properties.
  The app keeps the API URL and key in the phone's storage, never in `web/`.
- `.gas-sync/` and `jsconfig.json` (VS Code Apps Script autocomplete) are
  git-ignored, like `.vscode/`.

## Conventions

- Code style: every hand-edited setting carries its own explanatory comment
  in the `.gs` file. Keep comments current when changing behavior.
- README: light to read. Don't repeat in it what the code comments already
  explain; point to the file instead. It covers what the tool detects, the
  sheet, the emails, setup and testing. `#` title, `##` sections, `###`
  subsections. `README.es.md` mirrors it.
- Screenshots: save to `docs/<kebab-name>.png`, shrunk to 50% and with
  anything sensitive (IDs, emails, background fragments) pixelated then
  blurred, so it can't be recovered (Pillow is installed). The original in
  Downloads is left alone. Embed inside the matching setup step as
  `<img src="docs/x.png" alt="…" width="480">`, with no text explaining
  what the image already shows.
- Setup is `./scripts/setup.sh` only (no manual copy-paste option). It's
  re-runnable: each step skips itself when done. It avoids leaving
  `clasp create-script`'s overwritten `appsscript.json` and sample `Code.js`.
  Keep README's Setup in step with it.
- Deploy: `./deploy.sh` (`rootDir` is `source/`; only its `*.gs`, `*.html`
  and `appsscript.json` go up, per `.claspignore`). It writes the git-ignored
  `source/Version.gs`, pushes the code and moves the web app (the API) to a
  new version. `web/` goes up on its own through the Pages workflow when it
  changes on `develop`. The user runs it; editing in the web editor and
  locally at once makes one overwrite the other.
- Tests: see Testing below. Real behavior is checked by the user with
  `dryRun()`.
- Releases are monthly, versioned `<years since 2026>.<month>.<patch>`
  (0.11.0 is 2026-11, 1.1.0 is 2027-01); an extra release in the same month
  bumps the patch. Pass the version to `/release` explicitly. Write each
  change under `[Unreleased]` in both changelogs as the work happens.
- `AGENTS.md` may be staged with `git add` once checked for sensitive data.

## Testing

- Tests, fixtures and test scripts live in `tests/`.
- Tests use Vitest and its `expect` assertions.
- Every test asserts on a concrete value. Skipped or focused tests, trivial
  assertions and existence checks as the only assertion don't count.
- The unit under test is never mocked. Only external dependencies are:
  network, database, clock and filesystem.
- Every function covers the happy path, edge cases (empty, missing, zero,
  negative) and errors (invalid input, failing dependency).
- Every `skipIf` and every regex in `Categories.gs` has tests with text that
  matches and text that doesn't.
- A task is done when `npm run test:cov` passes and every new branch is
  covered.
- Thresholds, linter rules, hooks, mutation scope and reviewer instructions
  change only after the user approves that exact change.
- Commands, all offline: `npm test` (syntax check and tests),
  `npm run lint:tests`, `npm run test:cov` and `npm run test:mutation`.
  `npm install` gets the tools and sets the pre-commit hook.
- Mutation covers `Parse.gs` and `Main.gs` and fails below
  `thresholds.break`. `Categories.gs` (mostly data) stays out: logic that
  grows there moves to its own module, inside the mutation scope.
