// Gmail Expenses: the expenses kept in Firestore, one document per row in the
// `expenses` collection. The sheet is an export of it.
// author: @victormarcias

const EXPENSES = 'expenses';

const CATEGORY_COLOR_DEFAULT = '#52525b';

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
      note: row.note || '',
      deleted: false,
      updatedAt: new Date(),
    },
  };
}

// Saves the rows read from emails, as `{ id, row }`, each in the month of
// rowTab(). A row's ID comes from its email, so saving it again after a
// failed run repeats nothing.
function saveRows(entries) {
  const byMonth = {};
  entries.forEach((entry) => {
    const month = rowTab(entry.row);
    (byMonth[month] = byMonth[month] || []).push(entry);
  });

  const documents = [];
  Object.keys(byMonth).forEach((month) => {
    withoutDuplicates(month, byMonth[month]).forEach(({ id, row }) => {
      documents.push(expenseDocument(id, month, row));
    });
  });
  saveDocuments(documents);
}

// Drops the rows with a due date whose sender, due date and total match a row
// already saved in the month or earlier in `entries`: the same bill or
// statement sent twice. Rows without a due date are all kept, since equal
// purchases are real.
function withoutDuplicates(month, entries) {
  if (!entries.some(({ row }) => row.due)) return entries;
  const seen = new Set(monthExpenses(month)
    .map((row) => duplicateKey(row.detail, row.due, row.usd || row.ars))
    .filter(Boolean));

  return entries.filter(({ row }) => {
    const key = duplicateKey(row.detail, row.due, row.usd || row.ars);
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
  const day = Utilities.formatDate(due, Session.getScriptTimeZone(),
    'yyyy-MM-dd');
  return `${detail}|${day}|${Number(amount).toFixed(2)}`;
}

// The rows of a month that aren't deleted
function monthExpenses(month) {
  return findDocuments(EXPENSES, 'month', 'EQUAL', month)
    .filter((row) => !row.deleted);
}

// What the app needs to know about the script: every category with its emoji
// and button color, in the order of CATEGORIES
function saveConfig() {
  const categories = amountHeaders().map((name) => {
    const { emoji = name.charAt(0), color = CATEGORY_COLOR_DEFAULT } =
      CATEGORIES[name];
    return { name, emoji, color };
  });
  saveDocuments([{ path: 'meta/config', data: { categories } }]);
}
