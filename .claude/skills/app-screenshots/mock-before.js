// Demo settings and a stubbed API, loaded before app.js. The rows fall in
// the current month, so the Mes screen opens on them.
'use strict';

localStorage.setItem('settings', JSON.stringify({
  url: 'https://script.google.com/macros/s/demo/exec', key: 'demo' }));

const DEMO_NOW = new Date();
const DEMO_MONTH = `${DEMO_NOW.getFullYear()}-`
  + String(DEMO_NOW.getMonth() + 1).padStart(2, '0');
const demoDate = (daysAgo, monthsAhead = 0) => new Date(
  DEMO_NOW.getFullYear(), DEMO_NOW.getMonth() + monthsAhead,
  Math.max(1, DEMO_NOW.getDate() - daysAgo), 12).toISOString();

// [days ago, detail, category, pesos, due next month, status]
const DEMO_ROWS = [
  [0, 'Supermercado', 'Supermercado', 52300, false, 'Pagado'],
  [0, 'Expensas', 'Hogar', 44000, false, 'Pagado'],
  [1, 'Tarjeta de crédito', 'Tarjetas', 342000, false, 'Pagado'],
  [1, 'Otra tarjeta', 'Tarjetas', 70000, true, 'Pagar'],
  [2, 'Delivery', 'Delivery', 18900, false, 'Pagado'],
  [2, 'Streaming', 'Suscripciones', 53700, false, 'Pagado'],
  [3, 'Luz', 'Hogar', 140300, true, 'Pagar'],
  [4, 'Prepaga', 'Salud', 165000, false, 'Pagado'],
  [6, 'Viaje', 'Transporte', 36400, false, 'Pagado'],
  [7, 'Verdulería', 'Supermercado', 14200, false, 'Pagado'],
].map(([daysAgo, detail, category, ars, due, status]) => ({
  date: demoDate(daysAgo), detail, category, ars, usd: '',
  due: due ? demoDate(-10, 1) : '', status }));

window.fetch = async (url, options) => {
  const { action } = JSON.parse(options.body);
  // DEFAULT_CATEGORIES is app.js's own list, read when the call runs
  const data = action === 'month' ? { ok: true, rows: DEMO_ROWS }
    : { ok: true, categories: DEFAULT_CATEGORIES, maxAmount: 1000000,
      month: DEMO_MONTH };
  return { json: async () => data };
};
