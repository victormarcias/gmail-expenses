/* global DEMO_CATEGORIES -- from the built categories.js */
// A stubbed Firebase kept in memory, loaded before the app's scripts:
// nothing leaves the page, and a reload starts over. The data is invented,
// and its rows fall in the current and the previous month.
"use strict";

const DEMO_NOW = new Date();
// Time a write takes to be confirmed, long enough to see it as being sent
const DEMO_SAVE_MS = 900;

const demoDate = (daysAgo, monthsAgo = 0) =>
  new Date(
    DEMO_NOW.getFullYear(),
    DEMO_NOW.getMonth() - monthsAgo,
    Math.max(1, DEMO_NOW.getDate() - daysAgo),
    12,
  );
const demoMonth = (date) =>
  `${date.getFullYear()}-` + String(date.getMonth() + 1).padStart(2, "0");
// Bills fall due early next month
const DEMO_DUE = new Date(
  DEMO_NOW.getFullYear(),
  DEMO_NOW.getMonth() + 1,
  10,
  12,
);

// [days ago, detail, category, pesos, due next month, status]
const DEMO_ROWS = [
  [0, "Tarjeta de crédito", "Tarjetas", 70000, true, "Pagar"],
  [0, "Expensas", "Hogar", 44000, false, "Pagado"],
  [1, "Supermercado", "Supermercado", 52300, false, "Pagado"],
  [1, "Otra tarjeta", "Tarjetas", 342000, false, "Pagado"],
  [2, "Delivery", "Delivery", 18900, false, "Pagado"],
  [2, "Streaming", "Suscripciones", 53700, false, "Pagado"],
  [3, "Luz", "Hogar", 140300, true, "Pagar"],
  [4, "Prepaga", "Salud", 165000, false, "Pagado"],
  [6, "Viaje", "Transporte", 36400, false, "Pagado"],
  [7, "Verdulería", "Supermercado", 14200, false, "Pagado"],
];

// The stored documents, by id. All but Expensas look loaded from an email: an
// email row's id ends in a dash and a number.
const demoDocs = new Map();
function demoSeed(monthsAgo, rows) {
  rows.forEach(([daysAgo, detail, category, ars, due, status], index) => {
    const date = demoDate(daysAgo, monthsAgo);
    const id
      = detail === "Expensas"
        ? `manual${monthsAgo}`
        : `demo${monthsAgo}-${index}`;
    demoDocs.set(id, {
      pending: false,
      data: {
        month: demoMonth(date),
        date,
        detail,
        category,
        ars,
        usd: null,
        due: due ? DEMO_DUE : null,
        status,
      },
    });
  });
}
demoSeed(0, DEMO_ROWS);
// The previous month: fewer rows, all paid
demoSeed(
  1,
  DEMO_ROWS.slice(1, 6).map(([daysAgo, detail, category, ars]) => [
    daysAgo,
    detail,
    category,
    ars,
    false,
    "Pagado",
  ]),
);

// Invented dollar of day 1 of the two months with rows
const demoRates = {
  months: {
    [demoMonth(demoDate(0))]: 1500,
    [demoMonth(demoDate(0, 1))]: 1450,
  },
};

const demoSettings = { adjustedReceiptMinutes: 10, archiveHandled: false };

// Firestore hands dates back as timestamps
const demoRead = (data) =>
  Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      value instanceof Date ? { toDate: () => value } : value,
    ]),
  );

const demoListeners = new Set();
const demoNotify = () => demoListeners.forEach((send) => send());

// Sends what `read` returns now and after every write
function demoListen(read, next) {
  const send = () => next(read());
  demoListeners.add(send);
  setTimeout(send);
  return () => demoListeners.delete(send);
}

// Shows a write at once as pending, then as confirmed
function demoWrite(id, changes) {
  const data = { ...demoDocs.get(id)?.data, ...changes };
  const doc = { data, pending: true };
  demoDocs.set(id, doc);
  demoNotify();
  setTimeout(() => {
    doc.pending = false;
    demoNotify();
  }, DEMO_SAVE_MS);
  return Promise.resolve();
}

const demoQuery = (month) => () => {
  const docs = [...demoDocs]
    .filter(([, doc]) => doc.data.month === month)
    .map(([id, doc]) => ({
      id,
      data: () => demoRead(doc.data),
      metadata: { hasPendingWrites: doc.pending },
    }));
  return { docs, empty: !docs.length, metadata: { fromCache: false } };
};

const demoDocument = (data) => () => ({ exists: true, data: () => data() });

let demoAdded = 0;
let demoAuthListener = () => {};
const demoSignIn = async (signedIn) => {
  setTimeout(() =>
    demoAuthListener(signedIn ? { email: "demo@example.com" } : null));
};

const demoAuth = {
  getRedirectResult: async () => {},
  onAuthStateChanged: (listener) => {
    demoAuthListener = listener;
    demoSignIn(true);
  },
  signInWithRedirect: () => demoSignIn(true),
  signInWithPopup: () => demoSignIn(true),
  signOut: () => demoSignIn(false),
};

const demoFirestore = {
  enablePersistence: async () => {},
  collection: () => ({
    // A manual row's id has no dash, unlike an email one's
    add: (data) => demoWrite(`added${++demoAdded}`, data),
    doc: (id) => ({ update: (changes) => demoWrite(id, changes) }),
    where: (field, operator, month) => ({
      onSnapshot: (options, next) => demoListen(demoQuery(month), next),
    }),
  }),
  doc: (path) => ({
    onSnapshot: (next) =>
      demoListen(
        demoDocument(
          {
            "meta/config": () => ({ categories: DEMO_CATEGORIES }),
            "meta/rates": () => demoRates,
          }[path] ?? (() => demoSettings),
        ),
        next,
      ),
    set: async (changes) => {
      Object.assign(demoSettings, changes);
      demoNotify();
    },
  }),
};

window.firebase = {
  auth: Object.assign(() => demoAuth, {
    GoogleAuthProvider: class GoogleAuthProvider {},
  }),
  firestore: Object.assign(() => demoFirestore, {
    FieldValue: { serverTimestamp: () => new Date() },
  }),
};
