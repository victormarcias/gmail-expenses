// Gmail Expenses: JSON API for the manual entry app in web/. The script is
// deployed as a web app anyone can reach, so every request carries the key
// stored as API_KEY in Script Properties; a request without it gets an error
// and touches nothing.
// author: @victormarcias

// Detalle used when the app's field is left empty
const MANUAL_DETAIL = 'Detalle';

// Largest amount, in pesos, the app lets through and addExpense accepts
const MAX_AMOUNT = 1000000;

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
      };
    case 'add':
      return addExpense(request.category, request.amount, request.detail);
    case 'month':
      return monthExpenses(request.month || monthTab(new Date()));
    default:
      throw new Error('Unknown action');
  }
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

// Shown on each category's button in the app only: the sheet columns keep the
// plain names. A category missing here shows its first letter.
// Alphabetical.
const CATEGORY_EMOJIS = {
  'Compras': '🎁',
  'Delivery': '🍔',
  'Educación': '🎓',
  'Hogar': '🏠',
  'Impuestos': '👮🏻‍♂️',
  'Mascotas': '🐇',
  'Ocio': '🍷',
  'Otros': '📦',
  'Salud': '💊',
  'Supermercado': '🥑',
  'Suscripciones': '🖥️',
  'Tarjetas': '💳',
  'Transporte': '🚗',
  'Vacaciones': '🏖️',
};

// Background of each category's button in the app. Related categories share a
// color. A category missing here gets CATEGORY_COLOR_DEFAULT.
// Alphabetical.
const CATEGORY_COLORS = {
  'Compras': '#1e3a8a',
  'Delivery': '#dc2626',
  'Educación': '#2563eb',
  'Hogar': '#0891b2',
  'Impuestos': '#2563eb',
  'Mascotas': '#f3b151',
  'Ocio': '#ec4899',
  'Otros': '#8b6b4f',
  'Salud': '#16a34a',
  'Supermercado': '#dc2626',
  'Suscripciones': '#0891b2',
  'Tarjetas': '#1e3a8a',
  'Transporte': '#7c3aed',
  'Vacaciones': '#ec4899',
};
const CATEGORY_COLOR_DEFAULT = '#52525b';

// Every category as its name (what addExpense takes), its emoji and its
// button color, in the order of WEB_APP_CATEGORY_ORDER. Categories missing
// there come last, in sheet order.
function getCategories() {
  const order = WEB_APP_CATEGORY_ORDER;
  const rank = (name) =>
    (order.includes(name) ? order.indexOf(name) : order.length);
  return amountHeaders()
    .map((name, i) => ({ name, i }))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.i - b.i)
    .map(({ name }) => ({
      name,
      emoji: CATEGORY_EMOJIS[name] || name.charAt(0),
      color: CATEGORY_COLORS[name] || CATEGORY_COLOR_DEFAULT,
    }));
}

// Adds one paid row to the current month's tab, with the Detalle the app
// sends. While run() holds the script lock, which it does for its whole scan,
// nothing is written and the result is `{ busy: true }`, so the app waits and
// tries again instead of failing.
function addExpense(category, amount, detail) {
  if (!amountHeaders().includes(category)) throw new Error('Unknown category');
  // A text would pass the check and land in the sheet as text, out of SUM
  amount = Number(amount);
  if (!(amount > 0 && amount <= MAX_AMOUNT)) throw new Error('Invalid amount');

  // The same lock as run(): never write the same tab at the same time
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return { busy: true };
  try {
    const now = new Date();
    writeManualRow(openSpreadsheet(), monthTab(now), {
      date: now,
      detail: String(detail || '').trim().slice(0, 100) || MANUAL_DETAIL,
      category,
      ars: amount,
      status: STATUS_PAID,
      note: '',
    });
  } finally {
    lock.releaseLock();
  }
  return { busy: false };
}

// The rows of a monthly tab, newest first, for the app's month screen. Each
// row has its date and due date as ISO strings, its detail, its category (the
// first category column with an amount), the amount in pesos, the USD amount
// and its status. A month with no tab gives no rows.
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
    .filter((row) => at(row, 'Fecha') instanceof Date)
    .map((row) => {
      const category = categories.find((h) => Number(at(row, h))) || '';
      return {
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
