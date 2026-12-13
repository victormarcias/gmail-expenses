// A stubbed Firebase with demo data, loaded before app.js. The rows fall in
// the current month, so the Mes screen opens on them.
'use strict';

const DEMO_NOW = new Date();
const DEMO_MONTH = `${DEMO_NOW.getFullYear()}-`
  + String(DEMO_NOW.getMonth() + 1).padStart(2, '0');
const demoDate = (daysAgo) => new Date(
  DEMO_NOW.getFullYear(), DEMO_NOW.getMonth(),
  Math.max(1, DEMO_NOW.getDate() - daysAgo), 12);
// Bills fall due early next month
const DEMO_DUE = new Date(
  DEMO_NOW.getFullYear(), DEMO_NOW.getMonth() + 1, 10, 12);

// [days ago, detail, category, pesos, due next month, status]
const DEMO_ROWS = [
  [0, 'Tarjeta de crédito', 'Tarjetas', 70000, true, 'Pagar'],
  [0, 'Expensas', 'Hogar', 44000, false, 'Pagado'],
  [1, 'Supermercado', 'Supermercado', 52300, false, 'Pagado'],
  [1, 'Otra tarjeta', 'Tarjetas', 342000, false, 'Pagado'],
  [2, 'Delivery', 'Delivery', 18900, false, 'Pagado'],
  [2, 'Streaming', 'Suscripciones', 53700, false, 'Pagado'],
  [3, 'Luz', 'Hogar', 140300, true, 'Pagar'],
  [4, 'Prepaga', 'Salud', 165000, false, 'Pagado'],
  [6, 'Viaje', 'Transporte', 36400, false, 'Pagado'],
  [7, 'Verdulería', 'Supermercado', 14200, false, 'Pagado'],
].map(([daysAgo, detail, category, ars, due, status], index) => {
  const stamp = (date) => ({ toDate: () => date });
  const data = {
    date: stamp(demoDate(daysAgo)), detail, category, ars, usd: null,
    due: due ? stamp(DEMO_DUE) : null, status };
  return {
    // All but Expensas look loaded from an email
    id: index === 1 ? 'manual' : `demo-${index}`, data: () => data,
    metadata: { hasPendingWrites: false } };
});

// Answers a listener right after app.js has run
const demoListen = (snapshot) => ({
  onSnapshot: (...args) => {
    const next = args.find((arg) => typeof arg === 'function');
    setTimeout(() => next(snapshot));
    return () => { };
  },
});

window.firebase = {
  auth: () => ({
    getRedirectResult: async () => { },
    onAuthStateChanged: (listener) => setTimeout(
      () => listener({ email: 'demo@example.com' })),
  }),
  firestore: () => ({
    enablePersistence: async () => { },
    collection: () => ({
      where: () => demoListen({
        docs: DEMO_ROWS, empty: false, metadata: { fromCache: false } }),
    }),
    doc: () => demoListen({
      exists: true, data: () => ({ categories: DEMO_CATEGORIES }) }),
  }),
};
