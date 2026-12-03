// Gmail Expenses: JSON API for the manual entry app in web/. The script is
// deployed as a web app anyone can reach, so every request carries the key
// stored as API_KEY in Script Properties; a request without it gets an error
// and touches nothing.
// author: @victormarcias

// Detalle used when the app's field is left empty
const MANUAL_DETAIL = 'Detalle';

// Largest amount, in pesos, the app lets through and addExpense accepts
const MAX_AMOUNT = 1000000;

// How many ids of added rows are remembered, to tell a retry from a new one
const SENT_IDS_KEPT = 20;

// A row the app entered longer ago than this is written in date order instead
// of at the bottom of its tab
const LATE_AFTER_MS = 5 * 60 * 1000;

// Tab names the month action accepts
const MONTH_PATTERN = /^\d{4}-\d{2}$/;

// The app sends a POST with a text/plain JSON body, so the browser makes no
// CORS preflight. The body holds the key, the action and its arguments; the
// answer is `{ ok: true, ... }` or `{ ok: false, error }`.
function doPost(e) {
  let result;
  try {
    const request = JSON.parse((e.postData && e.postData.contents) || '{}');
    checkKey(request.key);
    result = { ok: true, ...handle(request) };
  } catch (error) {
    result = { ok: false, error: error.message };
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function handle(request) {
  switch (request.action) {
    case 'config':
      return {
        categories: getCategories(),
        maxAmount: MAX_AMOUNT,
        month: monthTab(new Date()),
        version: deployVersion(),
      };
    case 'add':
      return addExpense(request.category, request.amount, request.detail,
        request.id, request.date);
    case 'month':
      return monthExpenses(request.month || monthTab(new Date()));
    case 'recategorize':
      return recategorize(request.month, request.row, request.detail,
        request.from, request.to);
    default:
      throw new Error('Unknown action');
  }
}

// The version deploy.sh wrote in Version.gs, or null for code pushed without
// it
function deployVersion() {
  return typeof DEPLOY_VERSION === 'undefined' ? null : DEPLOY_VERSION;
}

// Compares the request's key with API_KEY. A missing API_KEY refuses
// everything, so a fresh install is closed until it is set.
function checkKey(key) {
  const expected =
    PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!expected || typeof key !== 'string' || key !== expected) {
    throw new Error('Unauthorized');
  }
}

const CATEGORY_COLOR_DEFAULT = '#52525b';

// Every category as its name (what addExpense takes), its emoji and its
// button color, in the order of CATEGORIES
function getCategories() {
  return amountHeaders().map((name) => {
    const { emoji = name.charAt(0), color = CATEGORY_COLOR_DEFAULT } =
      CATEGORIES[name];
    return { name, emoji, color };
  });
}

// Adds one paid row, with the Detalle the app sends, to the tab of the month
// of `date`, when the app entered it. The app sends a row again until it gets
// an answer, so a row whose `id` was already written is not repeated. While
// run() holds the script lock, which it does for its whole scan, nothing is
// written and the result is `{ busy: true }`, so the app waits and tries
// again instead of failing.
function addExpense(category, amount, detail, id, date) {
  if (!amountHeaders().includes(category)) throw new Error('Unknown category');
  // A text would pass the check and land in the sheet as text, out of SUM
  amount = Number(amount);
  if (!(amount > 0 && amount <= MAX_AMOUNT)) throw new Error('Invalid amount');

  // The same lock as run(): never write the same tab at the same time
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return { busy: true };
  try {
    const sent = sentIds();
    if (id && sent.includes(String(id))) return { busy: false };

    const when = entryDate(date);
    const late = Date.now() - when.getTime() > LATE_AFTER_MS;
    const row = {
      date: when,
      detail: String(detail || '').trim().slice(0, 100) || MANUAL_DETAIL,
      category,
      ars: amount,
      status: STATUS_PAID,
      note: '',
    };
    const spreadsheet = openSpreadsheet();
    if (late) writeRows(spreadsheet, monthTab(when), [row]);
    else writeManualRow(spreadsheet, monthTab(when), row);
    if (id) {
      // The row is saved for sure before its id is
      SpreadsheetApp.flush();
      saveSentIds([...sent, String(id)]);
    }
  } finally {
    lock.releaseLock();
  }
  return { busy: false };
}

// The app's entry date, or now when it is missing, invalid or in the future
function entryDate(date) {
  const now = new Date();
  const when = new Date(date || now);
  return when <= now ? when : now;
}

// The ids of the latest rows added, kept in Script Properties
function sentIds() {
  const saved =
    PropertiesService.getScriptProperties().getProperty('SENT_IDS');
  return JSON.parse(saved || '[]');
}

function saveSentIds(ids) {
  PropertiesService.getScriptProperties()
    .setProperty('SENT_IDS', JSON.stringify(ids.slice(-SENT_IDS_KEPT)));
}

// The rows of a monthly tab, newest first, for the app's month screen. Each
// row has its sheet row number, its date and due date as ISO strings, its
// detail, its category (the first category column with an amount), the
// amount in pesos, the USD amount and its status. A month with no tab gives
// no rows.
function monthExpenses(month) {
  if (!MONTH_PATTERN.test(String(month))) throw new Error('Invalid month');
  const sheet = openSpreadsheet().getSheetByName(month);
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow < 2) return { month, rows: [] };

  const values = sheet.getRange(1, 1, lastRow, sheet.getLastColumn())
    .getValues();
  const tabHeaders = values.shift().map(String);
  const at = (row, header) => row[tabHeaders.indexOf(header)];
  const iso = (value) => (value instanceof Date ? value.toISOString() : null);
  const categories = amountHeaders().filter((h) => tabHeaders.includes(h));

  const rows = values
    // The header was shifted off: data starts on sheet row 2
    .map((row, index) => ({ row, number: index + 2 }))
    .filter(({ row }) => at(row, 'Fecha') instanceof Date)
    .map(({ row, number }) => {
      const category = categories.find((h) => Number(at(row, h))) || '';
      return {
        row: number,
        date: iso(at(row, 'Fecha')),
        detail: String(at(row, 'Detalle') || ''),
        category,
        ars: category ? Number(at(row, category)) : 0,
        usd: Number(at(row, 'USD')) || 0,
        due: iso(at(row, 'Vencimiento')),
        status: String(at(row, 'Estado') || ''),
      };
    })
    .reverse();
  return { month, rows };
}

// Moves a row's amount, and the note beside it, from one category column to
// another; the TOTAL sums follow on their own. The app names the row by its
// number, which a run can shift by writing rows meanwhile: the detail and an
// amount in the old column must still match, or nothing is changed. Waits
// for run() the same way addExpense does.
function recategorize(month, rowNumber, detail, from, to) {
  if (!MONTH_PATTERN.test(String(month))) throw new Error('Invalid month');
  if (!amountHeaders().includes(from) || !amountHeaders().includes(to)) {
    throw new Error('Unknown category');
  }
  rowNumber = Number(rowNumber);
  if (!Number.isInteger(rowNumber) || rowNumber < 2) {
    throw new Error('Invalid row');
  }
  if (from === to) return { busy: false };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return { busy: true };
  try {
    const sheet = openSpreadsheet().getSheetByName(month);
    if (!sheet || rowNumber > sheet.getLastRow()) {
      throw new Error('Row changed, reload the month');
    }
    const tabHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn())
      .getValues()[0].map(String);
    const cell = (header) =>
      sheet.getRange(rowNumber, tabHeaders.indexOf(header) + 1);
    if (!tabHeaders.includes(to)) throw new Error('Unknown category');

    const source = cell(from);
    const amount = source.getValue();
    if (String(cell('Detalle').getValue()) !== String(detail)
      || !Number(amount)) {
      throw new Error('Row changed, reload the month');
    }
    cell(to).setValue(amount).setNumberFormat(FORMAT_ARS)
      .setNote(source.getNote());
    source.clearContent().clearNote();
  } finally {
    lock.releaseLock();
  }
  return { busy: false };
}
