// Demo settings and a stubbed API, loaded before app.js. The rows fall in
// the current month, so the Mes screen opens on them.
'use strict';

localStorage.setItem('settings', JSON.stringify({
  url: 'https://script.google.com/macros/s/demo/exec', key: 'demo' }));

const DEMO_CATEGORIES = [
  ['Hogar', '🏠', '#0891b2'],
  ['Suscripciones', '🖥️', '#0891b2'],
  ['Tarjetas', '💳', '#1e3a8a'],
  ['Compras', '🎁', '#1e3a8a'],
  ['Delivery', '🍔', '#dc2626'],
  ['Supermercado', '🥑', '#dc2626'],
  ['Salud', '💊', '#16a34a'],
  ['Mascotas', '🐰', '#166534'],
  ['Gustitos', '🍷', '#ec4899'],
  ['Vacaciones', '🏖️', '#ec4899'],
  ['Educación', '🎓', '#2563eb'],
  ['Transporte', '🚗', '#7c3aed'],
  ['Impuestos', '👮🏻‍♂️', '#2563eb'],
  ['Business', '💼', '#3f3f46'],
  ['Otros', '📦', '#71717a'],
].map(([name, emoji, color]) => ({ name, emoji, color }));
// Stored too, so the grid is there when the screenshot starts
localStorage.setItem('config', JSON.stringify({
  categories: DEMO_CATEGORIES, maxAmount: 1000000 }));

const DEMO_NOW = new Date();
const DEMO_MONTH = `${DEMO_NOW.getFullYear()}-`
  + String(DEMO_NOW.getMonth() + 1).padStart(2, '0');
const demoDate = (daysAgo) => new Date(
  DEMO_NOW.getFullYear(), DEMO_NOW.getMonth(),
  Math.max(1, DEMO_NOW.getDate() - daysAgo), 12).toISOString();
// Bills fall due early next month
const DEMO_DUE = new Date(
  DEMO_NOW.getFullYear(), DEMO_NOW.getMonth() + 1, 10, 12).toISOString();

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
].map(([daysAgo, detail, category, ars, due, status], index) => ({
  row: index + 2, date: demoDate(daysAgo), detail, category, ars, usd: '',
  due: due ? DEMO_DUE : '', status }));

window.fetch = async (url, options) => {
  const { action } = JSON.parse(options.body);
  const data = action === 'month' ? { ok: true, rows: DEMO_ROWS }
    : { ok: true, categories: DEMO_CATEGORIES, maxAmount: 1000000,
      month: DEMO_MONTH };
  return { json: async () => data };
};
