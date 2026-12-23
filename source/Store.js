// Gmail Expenses: the expenses kept in Firestore, one document per row in the
// `expenses` collection. The sheet is an export of it.
// author: @victormarcias

const EXPENSES = "expenses";

const CATEGORY_COLOR_DEFAULT = "#52525b";

// A row as the document `id` of the month `month`
function expenseDocument(id, month, row) {
  return {
    path: `${EXPENSES}/${id}`,
    data: {
      month,
      date: row.date,
      detail: row.detail,
      category: row.category,
      ars: row.ars,
      usd: row.usd || null,
      due: row.due || null,
      status: row.status,
      note: row.note || "",
      deleted: false,
      updatedAt: new Date(),
    },
  };
}

// Saves the rows read from emails, as `{ id, row }`, each in the month of
// rowTab(). A row's ID comes from its email, so saving it again after a
// failed run repeats nothing. Payments go after the rest, so they can settle
// a bill of the same run.
function saveRows(entries) {
  const byMonth = {};
  entries.filter(({ row }) => !row.payment).forEach((entry) => {
    const month = rowTab(entry.row);
    (byMonth[month] = byMonth[month] || []).push(entry);
  });

  const documents = [];
  Object.keys(byMonth).forEach((month) => {
    withoutDuplicates(month, byMonth[month]).forEach(({ id, row }) => {
      documents.push(expenseDocument(id, month, row));
    });
  });
  settlePayments(entries.filter(({ row }) => row.payment), documents);
  saveDocuments(documents);
}

// A payment that matches a bill marks it Pagado, with the payment's ID in
// `paidBy`, so each bill takes one payment. Any other adds its own row, unless
// it only settles. Adds to `documents` what has to be written.
function settlePayments(payments, documents) {
  const months = {};
  const savedIn = (month) => {
    if (!months[month]) {
      months[month] = monthExpenses(month).map(({ id, ...data }) => (
        { path: `${EXPENSES}/${id}`, data }));
    }
    return months[month];
  };

  payments.forEach(({ id, row }) => {
    const month = rowTab(row);
    // This run's documents first: they replace their saved version
    const candidates = new Map();
    [...documents, ...nearMonths(month).flatMap(savedIn)].forEach((doc) => {
      if (!candidates.has(doc.path)) candidates.set(doc.path, doc);
    });
    const matches = [...candidates.values()]
      .filter(({ data }) => isPaidBy(data, id, row));
    const bill = matches.find(({ data }) => data.paidBy === id)
      || matches.find(({ data }) => data.status === STATUS_TO_PAY)
      || matches[0];

    if (bill) {
      Object.assign(bill.data, {
        status: STATUS_PAID,
        paidBy: id,
        updatedAt: new Date(),
      });
      if (!documents.includes(bill)) documents.push(bill);
    } else if (!row.settlesOnly) {
      documents.push(expenseDocument(id, month, row));
    }
  });
}

// Whether the payment `row` (of ID `id`) is the one of the `bill`: same name
// and amount, on a row still to pay or with a due date
function isPaidBy(bill, id, row) {
  return (bill.status === STATUS_TO_PAY || Boolean(bill.due))
    && (!bill.paidBy || bill.paidBy === id)
    && sameName(row.detail, bill.detail)
    && totalOf(bill) === totalOf(row);
}

// What a row is compared by: its USD amount, or else its pesos, without cents
function totalOf(row) {
  return Math.trunc(row.usd || row.ars);
}

// The month `month` ("yyyy-MM") and the ones before and after it
function nearMonths(month) {
  const [year, number] = month.split("-").map(Number);
  return [-1, 0, 1].map((offset) => Utilities.formatDate(
    new Date(year, number - 1 + offset, 15),
    Session.getScriptTimeZone(),
    "yyyy-MM",
  ));
}

// Drops the rows with a due date whose sender, due date and total match a row
// already saved in the month or earlier in `entries`: the same bill or
// statement sent twice. Rows without a due date are all kept, since equal
// purchases are real.
function withoutDuplicates(month, entries) {
  if (!entries.some(({ row }) => row.due)) return entries;
  const seen = new Set(monthExpenses(month)
    .map((row) => duplicateKey(row.detail, row.due, totalOf(row)))
    .filter(Boolean));

  return entries.filter(({ row }) => {
    const key = duplicateKey(row.detail, row.due, totalOf(row));
    if (!key) return true;
    if (seen.has(key)) {
      console.warn(`Duplicate skipped: ${key}`);
      return false;
    }
    seen.add(key);
    return true;
  });
}

// Sender, due day and total as one string, or null for a row without a due
// date or total
function duplicateKey(detail, due, amount) {
  if (!due || !amount) return null;
  const day = Utilities.formatDate(due, Session.getScriptTimeZone(), "yyyy-MM-dd");
  return `${detail}|${day}|${Number(amount).toFixed(2)}`;
}

// The rows of a month that aren't deleted
function monthExpenses(month) {
  return findDocuments(EXPENSES, "month", "EQUAL", month)
    .filter((row) => !row.deleted);
}

// What the app needs to know about the script: every category with its emoji
// and button color, in the order of CATEGORIES
function saveConfig() {
  const categories = amountHeaders().map((name) => {
    const { emoji = name.charAt(0), color = CATEGORY_COLOR_DEFAULT }
      = CATEGORIES[name];
    return { name, emoji, color };
  });
  saveDocuments([{ path: "meta/config", data: { categories, settings } }]);
}

// Keeps in meta/rates the dollar of day 1 of the last RATE_HISTORY_MONTHS
// months, as `{ type, months }`. Only the missing ones are fetched, unless
// USD_RATE changed.
function saveMonthRates(now = new Date()) {
  const saved = getDocument("meta/rates");
  const months = { ...(saved?.type === USD_RATE ? saved.months : {}) };
  const current = Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyy-MM");
  const [year, number] = current.split("-").map(Number);

  let added = false;
  for (let back = 0; back < RATE_HISTORY_MONTHS; back++) {
    const month = Utilities.formatDate(new Date(year, number - 1 - back, 15), Session.getScriptTimeZone(), "yyyy-MM");
    if (months[month]) continue;
    const rate = firstDayRate(month);
    if (!rate) continue;
    months[month] = rate;
    added = true;
  }
  if (added) {
    saveDocuments(
      [{ path: "meta/rates", data: { type: USD_RATE, months } }],
    );
  }
}

// Applies the settings changed in the app, kept in meta/settings: the app
// writes that document, and the script only reads it
function loadSettings() {
  Object.assign(settings, getDocument("meta/settings"));
}
