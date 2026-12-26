// Gmail Expenses: categories, their senders and the patterns that read them.
// author: @victormarcias
//
// Everything here is meant to be edited by hand. Each list entry is either a
// plain string (matched against the sender's name or address, using the
// category's default patterns) or an object that overrides any of the
// category's patterns for that sender:
//
//   { name: 'X', from: 'x.com.ar', amount: /Total\s*\$\s*([\d.,]+)/i }
//
// `reroute` ({ body, name, category }): when the body matches, the row gets
// that name and goes in that category instead, for a sender whose emails
// belong in two categories and only the body tells them apart.

const STATUS_TO_PAY = "Pagar";
const STATUS_PAID = "Pagado";

// Generic patterns. The first capture group is the amount. Amounts can be
// written either way: 12.345,67 or 12,345.67. Pesos can come as "$", "ARS" or
// "AR$", but not "US$" or "U$S". The keyword must start a word, so a
// subtotal isn't taken for the total.
const PESOS = /(?:ARS\s*\$?|AR\$|(?<!US|U)\$)/.source;
// A pesos amount up to 40 characters after one of `keywords`, an alternation
// that must start a word
function amountAfter(keywords) {
  return new RegExp(
    `\\b(?:${keywords})[^\\d$]{0,40}?${PESOS}\\s*([\\d.,]+)`,
    "i",
  );
}
// A date as a number, or with the month's name and an optional year
const DATE = /\d{1,2}\/\d{1,2}\/\d{2,4}|\d{1,2} de [a-z]+(?: de \d{4})?/.source;
// A due date followed by its amount counts as a keyword too
const AMOUNT_KEYWORDS = "total(?: a pagar)?|importe|monto|saldo actual"
  + `|vence el (?:${DATE})`;
const AMOUNT_ARS = amountAfter(AMOUNT_KEYWORDS);
const AMOUNT_USD = /(?:U\$S|US\$|USD)\s*([\d.,]+)/i;
const DUE_DATE = new RegExp(`venc(?:imiento|e)[^\\d]{0,40}(${DATE})`, "i");

// Paid with a credit card, so already part of the card statement: entries
// with this as skipIf are marked as processed without a row.
const CREDIT_CARD = /tarjeta de cr[eé]dito|credit card|cuotas/i;

// Subject of a receipt (as opposed to a bill or a promo)
const RECEIPT = new RegExp([
  "recibo",
  "pago",
  "factura",
  "cobro",
  "compra",
  "pagaste",
  "receipt",
  "purchase",
  "payment",
].join("|"), "i");

// Subject of a payment email that isn't money going out: money coming in,
// refunds, and failed or pending payments
const NOT_PAID = new RegExp([
  "recibiste",
  "cobraste",
  "devoluci[oó]n",
  "reintegro",
  "reembolso",
  "refund",
  "rechazad",
  "pendiente",
  "cancelad",
  "fall[oói]",
  "declined",
  "failed",
].join("|"), "i");

// Subject of paying a card, as opposed to paying with it
const CARD_PAID = new RegExp(
  /(?:pago (?:de|en)|pagaste)\s+(?:(?:el )?resumen de )?/.source
  + /(?:tu |la )?tarjeta(?! de d[eé]bito)/.source,
  "i",
);

// A card's payment confirmation: it only marks the statement as paid, and
// never adds a row. Every card gets one.
const CARD_PAYMENT = {
  subject: CARD_PAID,
  excludeSubject: NOT_PAID,
  amount: amountAfter(`${AMOUNT_KEYWORDS}|pagaste|pago de`),
  due: null,
  status: STATUS_PAID,
  settlesOnly: true,
};

// Credit card statements (resumen de tarjeta).
const CREDIT_CARDS = [
  // Value first, then its label: the due date, the pesos balance and the USD
  // balance each come before the text that names them.
  {
    name: "Brubank",
    amount: /(?<!U)\$\s*([\d.,]+)\s*Saldo en pesos/i,
    usd: /(?:U\$S|US\$|USD)\s*([\d.,]+)\s*Saldo en d[oó]lares/i,
    due: /(\d{1,2}\s+[a-z]+\s+\d{4})\s*Fecha de vencimiento/i,
  },
  // Label first, then its value: the pesos balance has no $ sign, and the due
  // date has a short month name.
  {
    name: "Galicia",
    amount: /Saldo en pesos:\s*\$?\s*([\d.,]+)/i,
    usd: /Saldo en d[oó]lares:\s*(?:U\$S|US\$|USD)?\s*([\d.,]+)/i,
    due: /Vencimiento:\s*(\d{1,2}\s+[a-z]{3}\w*\.?\s+\d{2,4})/i,
  },
  // Short or common names go by domain, so they don't catch unrelated senders.
  "Santander",
  "BBVA",
  "Banco Macro",
  "ICBC",
  "Credicoop",
  "Banco Patagonia",
  "Supervielle",
  "Comafi",
  "Hipotecario",
  "American Express",
  "Mercado Pago",
  { name: "Nación", from: "bna.com.ar" },
  { name: "Provincia", from: "bancoprovincia.com.ar" },
  { name: "Ciudad", from: "bancociudad.com.ar" },
  { name: "Naranja X", from: "naranjax.com" },
  { name: "Ualá", from: "uala.com.ar" },
];

// A bill still to be paid: its row waits as Pagar, with the due date. Whoever
// pays it marks the row Pagado by hand, since many services send no payment
// confirmation.
const BILL_PATTERNS = {
  subject: /factura|vencimiento/i,
  amount: AMOUNT_ARS,
  due: DUE_DATE,
  status: STATUS_TO_PAY,
};

// The house's essentials: electricity, gas, water, municipal taxes, phone,
// internet and TV. Their bills are read as BILL_PATTERNS.
const BILLS = [
  ...[
    // Electricity
    "Cooperativa Electrica",
    "Edemsa",
    "Edenor",
    "Edesur",
    "Edelap",
    "EPEC",
    // Gas
    "Ecogas",
    "Metrogas",
    "Naturgy",
    "Camuzzi",
    "Litoral Gas",
    // Water
    "AySA",
    "Aguas Cordobesas",
    "ABSA",
    // Taxes
    "Municipio",
  ].map((name) => ({ name, ...BILL_PATTERNS })),
  // Water in installments: one row per installment, named after its number,
  // with its own due date. `items` is global: name, amount, due date.
  {
    name: "AYSAM",
    from: "aysam.com.ar",
    ...BILL_PATTERNS,
    items: new RegExp(
      /(CUOTA \d+):\s*\$\s*([\d.,]+)\s*/.source
      + /VTO:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/.source,
      "gi",
    ),
  },
  // Home insurance: only its due notice counts.
  {
    name: "La Segunda",
    from: "lasegunda.com.ar",
    ...BILL_PATTERNS,
    subject: /por vencer/i,
  },
  // Phone, internet, TV
  ...[
    "Movistar",
    "Tuenti",
    { name: "Claro", from: "claro.com.ar" },
    { name: "Personal", from: "personal.com.ar" },
    "Telecentro",
    "DirecTV",
  ].map((entry) => ({
    ...BILL_PATTERNS,
    ...(typeof entry === "string" ? { name: entry } : entry),
  })),
];

// Digital services (streaming, music, games, apps, cloud, AI): charged
// automatically, so their receipts are read, with no due date, sometimes in
// USD, and credit card charges are skipped. Only receipts, so promos are
// ignored.
const SUBSCRIPTIONS = [
  ...[
    // Streaming and music
    { name: "Netflix", from: "netflix.com" },
    { name: "HBO Max", from: "hbomax.com" },
    { name: "Disney+", from: "disneyplus.com" },
    { name: "Paramount+", from: "paramountplus.com" },
    { name: "Spotify", from: "spotify.com" },
    // Games
    { name: "Steam", from: "steampowered.com" },
    { name: "Nintendo", from: "nintendo.com" },
    // Apps, cloud and AI
    { name: "Google Play", from: "googleplay-noreply@google.com" },
    { name: "Apple", from: "apple.com" },
    { name: "Microsoft", from: "microsoft.com" },
    { name: "ChatGPT", from: "openai.com" },
    { name: "Claude", from: "anthropic.com" },
  ].map((entry) => ({
    subject: RECEIPT,
    usd: AMOUNT_USD,
    skipIf: CREDIT_CARD,
    ...entry,
  })),
];

// Airlines: only their purchase confirmations are read, and credit card
// charges are skipped. A wallet's payment of the same purchase adds no second
// row. Names are looked up in a payment's payee, so short or common words get
// a longer one.
const AIRLINES = [
  { name: "Aerolíneas Argentinas", from: "aerolineas.com.ar" },
  { name: "Flybondi", from: "flybondi.com" },
  {
    name: "JetSmart",
    from: "jetsmart.com",
    amount: amountAfter("total de pago"),
  },
  { name: "LATAM", from: "latam.com" },
  { name: "Sky Airline", from: "skyairline.com" },
  { name: "GOL Linhas", from: "voegol.com.br" },
  { name: "Azul Linhas", from: "voeazul.com.br" },
  { name: "Copa Airlines", from: "copaair.com" },
  { name: "Avianca", from: "avianca.com" },
  { name: "Iberia", from: "iberia.com" },
  { name: "Air Europa", from: "aireuropa.com" },
].map((entry) => ({
  subject: /confirmaci[oó]n de (?:tu )?compra|purchase confirmation/i,
  amount: AMOUNT_ARS,
  skipIf: CREDIT_CARD,
  status: STATUS_PAID,
  ...entry,
}));

// Health insurance (prepaga).
const PREPAGAS = [
  "OSDE",
  "Swiss Medical",
  "Galeno",
  "Medife",
  "Omint",
  "Medicus",
  "Nobis",
  "Sancor Salud",
  "Prevencion Salud",
  "Avalian",
  "Accord Salud",
  "Federada Salud",
  "Jerarquicos Salud",
  "Hospital Italiano",
  "Hospital Aleman",
  "Hospital Britanico",
];

// Each key is a category. Their order is that of the sheet's columns, between
// Detalle and USD, and of the app's buttons, left to right and top to bottom.
// To add a category, add a key here: tabs that already exist get the new
// column appended at the end.
//
// `emoji` and `color` are the category's button in the app only: the sheet
// columns keep the plain names. Related categories share a color. Without
// them, the button shows the first letter on CATEGORY_COLOR_DEFAULT.
//
// A category with empty `entries` has no senders, so no email is matched
// to it: it's for manual entry (the web app).
//
// Category defaults. `subject` must match for a message to be handled at all;
// messages from a known sender whose subject doesn't match are left untouched.
const CATEGORIES = {
  Hogar: {
    emoji: "🏠",
    color: "#0891b2",
    entries: BILLS,
  },
  Suscripciones: {
    emoji: "🖥️",
    color: "#0891b2",
    entries: SUBSCRIPTIONS,
    amount: AMOUNT_ARS,
    status: STATUS_PAID,
  },
  Tarjetas: {
    emoji: "💳",
    color: "#1e3a8a",
    entries: [
      ...CREDIT_CARDS,
      ...CREDIT_CARDS.map((card) => {
        const { name, from = name } = typeof card === "string"
          ? { name: card }
          : card;
        return { name, from, ...CARD_PAYMENT };
      }),
    ],
    // "Resumen" plus a card, in any order, so account statements are
    // ignored, or a call to pay the card. Some card statements also say
    // "cuenta", so that word alone can't rule one out.
    subject: new RegExp(/^(?=.*resumen)/.source
      + /(?=.*(?:tarjeta|visa|master|amex|american express|cabal|naranja))/
        .source
        + /|pagar (?:tu |la )?tarjeta/.source, "i"),
    excludeSubject: CARD_PAID,
    amount: AMOUNT_ARS,
    usd: AMOUNT_USD,
    due: DUE_DATE,
    status: STATUS_TO_PAY,
  },
  Compras: {
    emoji: "🎁",
    color: "#1e3a8a",
    entries: [
      // Only debit / account money purchases: credit card ones are already
      // part of the card statement. skipIf marks the mail as processed without
      // adding a row; if onlyIf doesn't match, it goes to review.
      {
        name: "MercadoLibre",
        from: "mercadolibre.com.ar",
        subject: /compraste|tu compra/i,
        skipIf: CREDIT_CARD,
        onlyIf: /d[eé]bito|dinero (?:disponible|en cuenta)|mercado pago/i,
      },
    ],
    amount: AMOUNT_ARS,
    status: STATUS_PAID,
  },
  Delivery: {
    emoji: "🍔",
    color: "#dc2626",
    entries: [
      // Its grocery store shares the sender and the subject: only the body
      // names it, so those orders are rerouted to Supermercado
      {
        name: "PedidosYa",
        from: "pedidosya.com",
        subject: /pedido|recibo|plus/i,
        reroute: {
          body: /PedidosYa Market/i,
          name: "PedidosYa Market",
          category: "Supermercado",
        },
      },
      { name: "Rappi", from: "rappi", subject: /pedido|orden|recibo|prime/i },
      { name: "Uber Eats", from: "uber.com", subject: /eats/i },
    ],
    amount: AMOUNT_ARS,
    status: STATUS_PAID,
  },
  // Also gets the grocery orders rerouted from Delivery
  Supermercado: {
    emoji: "🥑",
    color: "#dc2626",
    entries: [
      // Supermarket chains' online orders. Short or common names go by
      // domain, so they don't catch unrelated senders.
      { name: "Jumbo", from: "jumbo.com.ar" },
      { name: "Disco", from: "disco.com.ar" },
      { name: "Vea", from: "vea.com.ar" },
      { name: "Coto", from: "coto.com.ar" },
      { name: "Carrefour", from: "carrefour.com.ar" },
      { name: "Día", from: "supermercadosdia.com.ar" },
      { name: "ChangoMâs", from: "changomas.com.ar" },
      { name: "La Anónima", from: "laanonima.com.ar" },
    ],
    subject: /pedido|compra|orden|recibo/i,
    amount: AMOUNT_ARS,
    status: STATUS_PAID,
  },
  Salud: {
    emoji: "💊",
    color: "#16a34a",
    entries: PREPAGAS,
    subject: /factura|disponible|cuota/i,
    amount: AMOUNT_ARS,
    due: DUE_DATE,
    // Paid by automatic debit: the bill is already paid when it's due
    status: STATUS_PAID,
  },
  Mascotas: {
    emoji: "🐰",
    color: "#166534",
    entries: [],
  },
  Gustitos: {
    emoji: "🍷",
    color: "#ec4899",
    entries: [],
  },
  Vacaciones: {
    emoji: "🏖️",
    color: "#ec4899",
    entries: AIRLINES,
  },
  Educación: {
    emoji: "🎓",
    color: "#2563eb",
    entries: [],
  },
  Transporte: {
    emoji: "🚗",
    color: "#7c3aed",
    entries: [
      {
        name: "Uber",
        from: "uber.com",
        subject: /viaje|trip/i,
        excludeSubject: /eats/i,
      },
      { name: "Cabify", from: "cabify.com", subject: /viaje|recibo|trip/i },
    ],
    amount: AMOUNT_ARS,
    usd: AMOUNT_USD,
    status: STATUS_PAID,
  },
  Impuestos: {
    emoji: "👮🏻‍♂️",
    color: "#2563eb",
    entries: [],
  },
  Business: {
    emoji: "💼",
    color: "#3f3f46",
    entries: [],
  },
  // No senders of its own: payment confirmations from senders that aren't
  // known ('Otros pagos', in PAYMENTS)
  Otros: {
    emoji: "📦",
    color: "#71717a",
    entries: [],
  },
};

// Payment and transfer confirmations, from any wallet or homebanking. They're
// not a column. One that matches a bill's name and amount marks it Pagado; any
// other is a Pagado row named after the `payee` (or the subject), in the
// category of a known sender with that name, or `category` if none.
// Paid by credit card (skipIf), it adds nothing: it's already in the
// statement. Entries accept the same overrides as any category's, `category`
// included.
const PAYMENTS = {
  entries: [
    { name: "Mercado Pago", from: "mercadopago.com.ar" },
    { name: "Cajero24", from: "cajero24.co" },
    // Bill payment gateway: the bill is already a row, so its confirmation
    // is marked as processed without one (skipIf matches any body).
    {
      name: "Pagomiscuentas",
      from: "avisos@pagomiscuentas.com",
      skipIf: /[\s\S]*/,
    },
    // Any other sender: payment confirmations from gateways and shops.
    // Emails from a known sender (wallets included) never get here. Named
    // after the payee in the subject or, failing that, the sender's name.
    {
      name: "Otros pagos",
      anySender: true,
      // Gmail can't search with regexes: this narrows the search, and
      // `subject` decides
      query: "subject:(pago OR compra OR payment OR comprobante OR recibo)",
      subject: new RegExp([
        "pago (?:ha sido |fue )?(?:acreditado|aprobado|confirmado|exitoso|"
        + "realizado|recibido)",
        "(?:confirmaci[oó]n|comprobante|recibo) de (?:tu )?(?:pago|compra)",
        "recibimos tu pago",
        "compra (?:fue )?(?:aprobada|confirmada|exitosa)",
        "gracias por tu (?:pago|compra)",
        "payment (?:confirmation|received|successful|receipt)",
      ].join("|"), "i"),
      // NOT_PAID, plus bills and reminders, which come before paying
      excludeSubject: new RegExp([
        NOT_PAID.source,
        "vence",
        "vencimiento",
        "recordatorio",
        "reminder",
        "\\bdue\\b",
      ].join("|"), "i"),
      payee:
        /(?:acreditado|aprobado|realizado|pago|compra) (?:a|en)\s+(.+?)\.?$/i,
      category: "Otros",
    },
  ],
  subject: /pago|pagaste|compraste|transferiste|transferencia|enviaste/i,
  // NOT_PAID, plus purchases already handled by their own entry in Compras
  excludeSubject: new RegExp(`${NOT_PAID.source}|mercado ?libre`, "i"),
  // On the subject; the capture group is who was paid. The amount can come
  // before the name.
  payee: new RegExp("(?:" + [
    "aprobado en",
    "pagaste(?: tu factura de| a)?",
    "compraste a",
    "pago (?:a|de|en)",
    "transferiste a",
    "transferencia a",
    "enviaste dinero a",
  ].join("|") + ")(?:\\s+\\$\\s*[\\d.,]+\\s+a)?\\s+(.+)$", "i"),
  amount: amountAfter([
    "pagaste",
    "transferiste",
    "enviaste",
    "pago de",
    "total",
    "importe",
    "monto",
  ].join("|")),
  skipIf: CREDIT_CARD,
  category: "Compras",
  status: STATUS_PAID,
};
