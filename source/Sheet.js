// Gmail Expenses: the spreadsheet export. Every monthly tab is rewritten from
// the store: a header, one row per transaction sorted by date, and a TOTAL
// row at the bottom. Whatever was edited in a tab is lost on its next export.
// author: @victormarcias

const TOTAL_LABEL = "TOTAL";
const FORMAT_DATE = "dd/mm/yyyy";
const FORMAT_ARS = "\"$ \"#,##0";
const FORMAT_USD = "\"US$ \"#,##0";

const LEADING_COLUMNS = ["Fecha", "Detalle"];
const TRAILING_COLUMNS = ["USD", "Vencimiento", "Estado"];

// The name of the tab for the month `date` falls in, in the script's time
// zone
function monthTab(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM");
}

// The tab a row goes to: the month of its due date, since that is when it
// gets paid, or the run's month when it has no due date. A due date in an
// earlier month never sends the row back to a past tab.
function rowTab(row) {
  const current = monthTab(new Date());
  if (!row.due) return current;
  const due = monthTab(row.due);
  return due > current ? due : current;
}

// Replaces a month's tab with `rows`, creating it when missing
function writeTab(spreadsheet, month, rows) {
  const sheet = spreadsheet.getSheetByName(month)
    || spreadsheet.insertSheet(month);
  sheet.clear();
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns())
    .clearDataValidations().clearNote();

  const tabHeaders = headers();
  const width = tabHeaders.length;
  const columnIndex = (header) => tabHeaders.indexOf(header) + 1;
  sheet.getRange(1, 1, 1, width)
    .setValues([tabHeaders])
    .setFontWeight("bold");
  sheet.setFrozenRows(1);
  if (!rows.length) return;

  const sorted = [...rows].sort((a, b) => a.date - b.date);
  sheet.getRange(2, 1, sorted.length, width)
    .setValues(sorted.map((row) =>
      tabHeaders.map((header) => cellValue(row, header))))
    .setNotes(sorted.map((row) => tabHeaders.map(
      (header) => (header === row.category ? row.note || "" : ""),
    )));

  const dataRange = (header) =>
    sheet.getRange(2, columnIndex(header), sorted.length, 1);
  dataRange("Fecha").setNumberFormat(FORMAT_DATE);
  dataRange("Vencimiento").setNumberFormat(FORMAT_DATE);
  dataRange("USD").setNumberFormat(FORMAT_USD);
  amountHeaders().forEach((header) => {
    dataRange(header).setNumberFormat(FORMAT_ARS);
  });

  writeTotalRow(sheet, columnIndex, width, sorted.length);
}

// Amounts go without cents, also those of rows saved with them: the number
// format would round them up
function cellValue(row, header) {
  switch (header) {
    case "Fecha": return row.date;
    case "Detalle": return row.detail;
    case "USD": return Math.trunc(row.usd) || "";
    case "Vencimiento": return row.due || "";
    case "Estado": return row.status;
    default: return header === row.category ? Math.trunc(row.ars) : "";
  }
}

// Per-column sums for every category and USD. Detalle is a text column, so
// it gets no sum.
function writeTotalRow(sheet, columnIndex, width, dataRows) {
  const totalRow = dataRows + 2;
  const cell = (header) => sheet.getRange(totalRow, columnIndex(header));
  const sumOf = (header) => {
    const data = sheet.getRange(2, columnIndex(header), dataRows, 1);
    return `=SUM(${data.getA1Notation()})`;
  };

  sheet.getRange(totalRow, 1, 1, width).setFontWeight("bold");
  cell("Fecha").setValue(TOTAL_LABEL);

  cell("USD").setFormula(sumOf("USD")).setNumberFormat(FORMAT_USD);
  amountHeaders().forEach((header) => {
    cell(header).setFormula(sumOf(header)).setNumberFormat(FORMAT_ARS);
  });
}

// Expected columns: the categories go in the same order as in CATEGORIES.
function headers() {
  return [...LEADING_COLUMNS, ...amountHeaders(), ...TRAILING_COLUMNS];
}

function amountHeaders() {
  return Object.keys(CATEGORIES);
}

// Property with the time of the last export
const EXPORTED_AT = "EXPORTED_AT";

// Changes this long before the last export are exported again, to cover
// clock differences
const EXPORT_OVERLAP_MS = 5 * 60 * 1000;

// Rewrites the tab of every month with changes since the last export
function exportSheet(spreadsheet) {
  const props = PropertiesService.getScriptProperties();
  const started = new Date();
  const last = new Date(props.getProperty(EXPORTED_AT) || 0);
  const since = new Date(Math.max(0, last.getTime() - EXPORT_OVERLAP_MS));
  const months = new Set(
    findDocuments(EXPENSES, "updatedAt", "GREATER_THAN", since)
      .map((row) => row.month),
  );
  months.forEach(
    (month) => writeTab(spreadsheet, month, monthExpenses(month)),
  );
  props.setProperty(EXPORTED_AT, started.toISOString());
}
