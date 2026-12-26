# Gmail Expenses — project guide

Google Apps Script (V8) that reads expense emails from Gmail every hour, saves
one row per transaction in Firestore and exports them to a Google Sheet, one
tab per month (`2026-11`). Made for Argentina: `$ 12.345,67` amounts, dólar
cripto / blue, local senders. Only the email body is read, never attachments.

## Files

| File                                       | What it holds                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source/Main.js`                           | `install()` (trigger), `run()`, `dryRun()`, `scanMessages()`, `sources()`                                                                         |
| `source/Config.js`                         | Hand-edited settings: `RUN_EVERY_HOURS`, `DRY_RUN_*`, `USD_RATE`, `RATE_HISTORY_MONTHS`, `LABEL`                                                  |
| `source/Categories.js`                     | Hand-edited senders, `CATEGORIES` (sheet column, app emoji and color; their order is the sheet's and the app's), `PAYMENTS`, generic patterns     |
| `source/Parse.js`                          | `parseMessage()`, amount/date parsing, dollar rates                                                                                               |
| `source/Sheet.js`                          | Export: rewrites the changed months' tabs, with `TOTAL`                                                                                           |
| `source/Store.js`                          | Expense documents, bill duplicates, `meta/config`                                                                                                 |
| `source/Firestore.js`                      | Firestore REST calls with the script's OAuth token                                                                                                |
| `source/Gmail.js`                          | Gmail search and per-message labeling (advanced Gmail service)                                                                                    |
| `public/`                                  | PWA on Firebase Hosting, on the Firestore SDK: Agregar, Mes, Ajustes; one script per screen                                                       |
| `firebase.json`, `firestore.rules.example` | Hosting and rules (real rules git-ignored)                                                                                                        |
| `tests/`                                   | Tests (Vitest), one `<module>.test.js` per `source/` module, with invented emails; `gas.js` holds the shared fakes                                |
| `scripts/setup.sh`                         | Guided install: clasp, project, push, then opens each browser step                                                                                |
| `deploy.sh`                                | `scripts/login.sh`, `clasp push`, then Firebase hosting and rules, then the links; `--open` opens the project                                     |
| `scripts/links.sh`                         | Prints every link of the project                                                                                                                  |
| `tests/run-tests.sh`                       | Syntax check of every script, then Vitest; all offline                                                                                            |
| `tests/mutation.sh`                        | Mutation testing (Stryker, `tests/stryker.config.json`) on a copy of `source/`                                                                    |
| `tests/progress-reporter.mjs`              | Stryker reporter that keeps the progress of the run in `~/.cache/mutation-progress.json`                                                          |
| `tests/hooks/pre-commit`                   | Runs the linter, the test linter and the tests on the staged content, and retakes the app screenshots when `public/` is staged (`core.hooksPath`) |
| `tests/hooks/pre-push`                     | Runs the mutation testing when the outgoing commits change `source/`, `tests/` or the packages                                                    |
| `tests/eslint.config.mjs`                  | Test linter (`@vitest/eslint-plugin`), on `tests/` only                                                                                           |
| `.github/workflows/tests.yml`              | Test linter and tests on every push to `develop` and pull request                                                                                 |
| `.github/workflows/mutation.yml`           | Mutation testing on every pull request                                                                                                            |
| `.github/workflows/demo.yml`               | Publishes the demo to GitHub Pages on a push to `develop` that changes it                                                                         |
| `preview.sh`                               | `firebase serve` of `public/` on `localhost:8080`                                                                                                 |
| `scripts/login.sh`                         | Signs clasp and Firebase in as `CLASP_ACCOUNT` from `.env` (git-ignored; template `.env.example`)                                                 |
| `source/appsscript.json`                   | Time zone (Buenos Aires), Gmail advanced service, OAuth scopes, V8                                                                                |
| `demo/`                                    | The app on a stub of Firebase, built by `build.mjs` for GitHub Pages and the screenshots                                                          |
| `docs/`                                    | README images: logo, architecture diagram and screenshots                                                                                         |
| `assets/`                                  | Square favicon (`favicon.png`), source of `public/icons/`                                                                                         |
| `.claude/skills/app-screenshots/`          | `/app-screenshots`: retakes `docs/app-*.png` with demo data and rebuilds `public/icons/`                                                          |
| `CHANGELOG.md`                             | Keep a Changelog, Unreleased promoted monthly (`.es.md` mirrors it)                                                                               |

## How it works

- `run()` (trigger, or by hand) scans every unlabeled inbox email from a known
  sender whose subject matches, plus `anySender` payment confirmations found
  by `query`. Each one gives rows, no rows (`skipIf`) or a review reason
  (logged). Every handled email gets the `Gmail Expenses` label.
- A row with a due date goes to the month it's due (`rowTab()`); the
  rest go to the month the run happens in, not the email's.
- Firestore is the source of truth: `expenses/{id}` documents, deleted ones
  only marked (`deleted`). A bill's id is its unique key, `billKey()`:
  `bill-<month>-<currency>-<total>`. Any other email row's id is
  `<message id>-<index>`.
- `exportSheet()` rewrites the tabs of the months with an `updatedAt` after
  `EXPORTED_AT`.
- A bill whose key, or currency and total, match a row already in its month is
  dropped (`withoutDuplicates()`); its email is still labeled. Equal bills of
  one email are all kept, numbered from the second on (`-2`).
- Rows are saved before labels, so a failed save retries next run.
- An email at most `settings.adjustedReceiptMinutes` after an earlier one of its
  Gmail thread is an adjusted receipt: labeled, no row, so the first
  email's amount is the one that counts.
- `TIME_BUDGET_MS` (4 min) stops scanning before Apps Script's 6-minute
  limit; the rest waits for the next run.
- USD amounts: own `USD` column, plus the peso conversion in the category,
  with the rate in a cell note. A statement with both balances gives 2 rows.
- Bills of `BILLS` (phone, internet and TV included) are read as
  `BILL_PATTERNS`: a Pagar row with the due date, marked Pagado in the app or
  by its payment. Only the biller's own email adds a bill, never a wallet's or
  a bank's notice of it.
- A payment confirmation that matches a bill's currency and total marks it
  Pagado (`settlePayments()`). One that matches a row of its month named in
  the payee adds nothing. Any other is a Pagado row, named after
  the payee and categorized by known sender name, or `PAYMENTS.category`. Every
  card's payment confirmation is `settlesOnly` (`CARD_PAYMENT`): it never adds a
  row.
- Mes shows its total in USD at the `USD_RATE` of the month's day 1, from
  `meta/rates`, which the script fills from ArgentinaDatos
  (`saveMonthRates()`).
- The app writes straight to Firestore, whose offline cache sends the
  pending writes later. The script publishes the categories and defaults in
  `meta/config`, and reads the app's settings from `meta/settings`.
- `dryRun()` logs `OK` / `REVIEW` / `SKIP` / `IGNORED` per email without
  touching the sheet or labels: the way to test pattern changes.

## Personal data — never commit or publish

- `.clasp.json` (scriptId) and `.env` (account): git-ignored.
  `/commit` stops if either shows up.
- `FILE_ID` and `FIREBASE_PROJECT_ID` live only in Script Properties.
  `.firebaserc` and `firestore.rules` (owner's email) are git-ignored.
  The app gets the Firebase config from Hosting's `/__/` URLs.
- `.gas-sync/` and `jsconfig.json` (VS Code Apps Script autocomplete) are
  git-ignored, like `.vscode/`.

## Conventions

- Amounts, pesos and USD, are whole numbers: cents are dropped, never
  rounded. A USD amount is converted to pesos before dropping them.
- Code style: every hand-edited setting carries its own explanatory comment
  in the `.js` file. Keep comments current when changing behavior.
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
- Deploy: `./deploy.sh` (`rootDir` is `source/`; only its `*.js`, `*.html`
  and `appsscript.json` go up, per `.claspignore`). It pushes the code and
  publishes `public/` and the rules to Firebase. The user runs it; editing in
  the web editor and locally at once makes one overwrite the other.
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
- Every `skipIf` and every regex in `Categories.js` has tests with text that
  matches and text that doesn't.
- A task is done when `npm run test:cov` passes and every new branch is
  covered.
- Thresholds, linter rules, hooks, mutation scope and reviewer instructions
  change only after the user approves that exact change.
- Commands, all offline: `npm test` (syntax check and tests),
  `npm run lint:tests`, `npm run test:cov` and `npm run test:mutation`.
  `npm install` gets the tools and sets the commit and push hooks.
- Mutation covers `Parse.js`, `Main.js` and `Store.js` and fails below
  `thresholds.break`. `Categories.js` (mostly data) stays out: logic that
  grows there moves to its own module, inside the mutation scope.
