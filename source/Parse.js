// Gmail Expenses: email parsing and USD conversion.
// author: @victormarcias

const DOLARAPI_URL = "https://dolarapi.com/v1/dolares/";
const RATE_HISTORY_URL
  = "https://api.argentinadatos.com/v1/cotizaciones/dolares/";

// Returns { review: reason } when the mail can't be read, or { rows } (empty
// when it should be marked as processed without a row). A mail with both a
// pesos and a USD amount (a card statement with both balances) gives two rows:
// one in pesos, and one with the USD amount and its conversion to pesos.
function parseMessage(source, message) {
  const body = cleanBody(message);
  const { reroute } = source;
  if (reroute && reroute.body.test(body)) {
    source = { ...source, name: reroute.name, category: reroute.category };
  }

  if (isAdjustedReceipt(source, message)) {
    return { rows: [], skip: "adjusted receipt of an earlier receipt" };
  }
  if (source.skipIf && source.skipIf.test(body)) {
    return { rows: [], skip: "skipIf matched" };
  }
  if (source.onlyIf && !source.onlyIf.test(body)) {
    return { review: "onlyIf did not match" };
  }

  // An email listing several bills: one row per bill, named and categorized
  // like a payment to it
  if (source.items) {
    const rows = [...body.matchAll(source.items)]
      .map((match) => ({ match, ars: parseAmount(match[2]) }))
      .filter(({ ars }) => ars)
      .map(({ match, ars }) => ({
        date: message.getDate(),
        detail: match[1].trim(),
        category: categoryOf(match[1]) || source.category,
        due: parseDate(match[3]),
        status: source.status,
        ars: Math.trunc(ars),
        usd: null,
        note: "",
      }));
    return rows.length ? { rows } : { review: "no item found" };
  }

  const amountOf = (regex) =>
    (regex ? parseAmount(firstMatch(regex, body)) : null);
  // Amounts are saved without cents. USD is converted before dropping them.
  const ars = Math.trunc(amountOf(source.amount));
  const usd = amountOf(source.usd);
  if (!ars && !usd) return { review: "no amount found" };

  const base = {
    date: message.getDate(),
    detail: source.name,
    category: source.category,
    due: source.due
      ? parseDate(firstMatch(source.due, body), message.getDate())
      : null,
    status: source.status,
  };
  // A confirmation of something paid, which may settle a bill already saved
  if (source.payment || source.settlesOnly) base.payment = true;
  // The card paid is the one the subject names, or else the sender's own
  if (source.settlesOnly) {
    base.settlesOnly = true;
    const named = sources().find((s) => s.settlesOnly
      && sameName(message.getSubject(), s.name));
    if (named) base.detail = named.name;
  }

  // A payment is named after who was paid, and goes in their category
  if (source.payment) {
    const subject = message.getSubject();
    const payee = source.payee && firstMatch(source.payee, subject);
    // Any sender: its name says more than a generic subject
    base.detail = payee || (source.anySender && senderName(message)) || subject;
    base.category = categoryOf(base.detail) || source.category;
  }
  const rows = [];

  if (ars) rows.push({ ...base, ars, usd: null, note: "" });

  // USD goes as is in its own column, and converted into the category
  if (usd) {
    const fx = usdRate();
    let note = `USD ${usd} × ${fx.rate} (dólar ${USD_RATE} ${fx.date})`;
    if (fx.stale) note += "\nDolarApi no respondió: cotización anterior.";
    const ars = Math.trunc(usd * fx.rate);
    rows.push({ ...base, ars, usd: Math.trunc(usd), note });
  }

  return { rows };
}

// The From display name, or the address
function senderName(message) {
  const from = message.getFrom();
  const name = from.replace(/<[^>]*>/, "").replace(/"/g, "").trim();
  return name || from.replace(/[<>]/g, "").trim();
}

// An email that comes within settings.adjustedReceiptMinutes after an earlier
// receipt of its thread is an adjusted receipt: the first email's amount is the
// one that counts. Only earlier emails from the same sender whose subject the
// source matches are receipts; replies and other emails of the thread don't
// count. Monthly emails that share a thread are too far apart for it.
function isAdjustedReceipt(source, message) {
  const limit = settings.adjustedReceiptMinutes * 60 * 1000;
  const date = message.getDate().getTime();
  const sender = senderAddress(message);
  return message.getThread().getMessages().some((other) => {
    const gap = date - other.getDate().getTime();
    return gap > 0 && gap <= limit
      && senderAddress(other) === sender
      && source.subject.test(other.getSubject());
  });
}

// The sender's email address alone, lowercased
function senderAddress(message) {
  const from = message.getFrom();
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}

// The category of the first non-payment sender whose name is in `text`, or
// null.
function categoryOf(text) {
  const source = sources().find((s) => !s.payment && sameName(text, s.name));
  return source ? source.category : null;
}

// Whether `name` appears in `text`, ignoring case, accents and spaces
function sameName(text, name) {
  const normalize = (value) => String(value).normalize("NFD")
    .replace(/[\u0300-\u036f\s]/g, "").toLowerCase();
  return Boolean(normalize(name)) && normalize(text).includes(normalize(name));
}

// The plain text version of the email, with what gets in the way of the
// patterns removed: *bold* and _italic_ markers, and line breaks (everything
// ends up on one line, single-spaced).
function cleanBody(message) {
  return message.getPlainBody()
    .replace(/[*_]/g, "").replace(/\s+/g, " ").trim();
}

function firstMatch(regex, text) {
  const match = text.match(regex);
  return match ? match[1] : null;
}

// Accepts 12.345,67 / 12,345.67 / 12.345 / 1234,5: a separator followed by 1
// or 2 trailing digits starts the decimals, and every other separator to its
// left is a thousands one, whichever the format. Cents stuck to a thousands
// group, which only has 3 digits, are set apart.
function parseAmount(text) {
  if (!text) return null;
  const [, integer, decimals] = text.replace(/[.,]+$/, "")
    .replace(/(\.\d{3})(\d{2})$/, "$1,$2")
    .match(/^(.*?)(?:[.,](\d{1,2}))?$/);
  const amount = Number(`${integer.replace(/\D/g, "") || 0}.${decimals || 0}`);
  return amount || null;
}

// Spanish and English month abbreviations, for dates like "11 Nov 26"
const MONTHS = {
  ene: 1,
  jan: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  aug: 8,
  sep: 9,
  set: 9,
  oct: 10,
  nov: 11,
  dic: 12,
  dec: 12,
};

// dd/mm/yy, dd/mm/yyyy (or with dashes), "11 Nov 26" / "11 noviembre 2026", or
// "11 de noviembre", whose year is the first one that doesn't put it in a month
// before `sent`
function parseDate(text, sent) {
  if (!text) return null;
  const named = text.match(
    /^(\d{1,2})\s+(?:de\s+)?([a-z]{3})[a-z]*\.?(?:\s+(?:de\s+)?(\d{2,4}))?$/i,
  );
  const [day, month, year] = named
    ? [
        Number(named[1]),
        MONTHS[named[2].toLowerCase()],
        named[3]
          ? Number(named[3])
          : yearAfter(sent, MONTHS[named[2].toLowerCase()]),
      ]
    : text.split(/[/-]/).map(Number);
  if (!month) return null;
  return new Date(year < 100 ? 2000 + year : year, month - 1, day);
}

// The year of the next `month` (1-12), counting the one of `sent`
function yearAfter(sent, month) {
  return sent.getFullYear() + (month < sent.getMonth() + 1 ? 1 : 0);
}

// The USD_RATE dollar (selling price) of day 1 of `month` ("yyyy-MM"), or null
// when there is none yet
function firstDayRate(month) {
  const url = `${RATE_HISTORY_URL}${USD_RATE}/${month.replace("-", "/")}/01`;
  try {
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (response.getResponseCode() === 200) {
      const { venta } = JSON.parse(response.getContentText());
      if (venta > 0) return venta;
    }
  } catch (error) {
    console.error(`ArgentinaDatos: ${error}`);
  }
  return null;
}

let cachedRate = null;

// The USD_RATE dollar (selling price) from DolarApi. When it fails, falls
// back to the last rate of that same type that worked.
function usdRate() {
  if (cachedRate) return cachedRate;
  const props = PropertiesService.getScriptProperties();
  const lastKey = `LAST_FX_${USD_RATE}`;

  try {
    const response = UrlFetchApp.fetch(DOLARAPI_URL + USD_RATE, {
      muteHttpExceptions: true,
    });
    if (response.getResponseCode() === 200) {
      const data = JSON.parse(response.getContentText());
      if (data.venta > 0) {
        cachedRate = {
          rate: data.venta,
          date: data.fechaActualizacion.slice(0, 10),
          stale: false,
        };
        props.setProperty(lastKey, JSON.stringify(cachedRate));
        return cachedRate;
      }
    }
  } catch (error) {
    console.error(`DolarApi: ${error}`);
  }

  const last = props.getProperty(lastKey);
  if (!last) throw new Error(`No dólar ${USD_RATE} rate available.`);
  cachedRate = { ...JSON.parse(last), stale: true };
  return cachedRate;
}
