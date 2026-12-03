// Gmail Expenses: manual entry app. Talks to the Apps Script API (doPost in
// source/WebApp.gs) with the URL and key saved in Ajustes. Both live only in
// this device's storage; nothing secret ships with the page.
'use strict';

const $ = (id) => document.getElementById(id);

// ---- Storage -------------------------------------------------------------

// Storage can be unavailable (private mode, cleared data): every read and
// write falls back quietly, and the app asks for the settings again.
const store = {
  get(name) {
    try {
      return JSON.parse(localStorage.getItem(name));
    } catch {
      return null;
    }
  },
  set(name, value) {
    try { localStorage.setItem(name, JSON.stringify(value)); } catch { }
  },
};

let settings = store.get('settings') || { url: '', key: '' };
// The API's configuration, empty until the first connection
let config = store.get('config') || { categories: [], maxAmount: 1000000 };

// ---- API -----------------------------------------------------------------

// text/plain keeps the request "simple", so the browser sends no CORS
// preflight, which Apps Script can't answer
async function api(action, args = {}) {
  if (!settings.url || !settings.key) throw new Error('Faltan los Ajustes');
  let response;
  try {
    response = await fetch(settings.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: settings.key, action, ...args }),
    });
  } catch {
    throw new Error('Sin conexión');
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new Error('Respuesta inválida de la API');
  if (!data.ok) {
    throw new Error(data.error === 'Unauthorized'
      ? 'Clave incorrecta' : data.error);
  }
  return data;
}

// ---- Formatting ----------------------------------------------------------

const pesos = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const money = (value) => `$ ${pesos.format(Math.round(value))}`;
const usd = (value) => `US$ ${pesos.format(value)}`;
const monthName = (month) => {
  const [year, number] = month.split('-').map(Number);
  const name = new Date(year, number - 1, 1)
    .toLocaleDateString('es-AR', { month: 'long' });
  return `${name} ${year}`;
};
const dayName = (date) => date.toLocaleDateString('es-AR',
  { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (date) => date.toLocaleDateString('es-AR',
  { day: '2-digit', month: '2-digit' });
const escape = (text) => String(text).replace(/[&<>"']/g,
  (c) => `&#${c.charCodeAt(0)};`);
const categoryOf = (name) => config.categories.find((c) => c.name === name)
  || { name, emoji: name.charAt(0) || '•', color: '#52525b' };

// ---- Toast ---------------------------------------------------------------

let toastTimer;
function toast(text, kind = '') {
  const element = $('toast');
  element.textContent = text;
  element.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.className = 'toast'; }, 2600);
}

// ---- Navigation ----------------------------------------------------------

// Screens slide in from the side they sit on in the tab bar
const ORDER = ['add', 'month', 'settings'];
let current = 'add';

function go(screen) {
  if (screen === current) return;
  const back = ORDER.indexOf(screen) < ORDER.indexOf(current);
  $(`screen-${current}`).hidden = true;
  const next = $(`screen-${screen}`);
  next.classList.toggle('back', back);
  next.hidden = false;
  // Restarting the animation needs a reflow between removing and adding it
  next.style.animation = 'none';
  void next.offsetWidth;
  next.style.animation = '';
  for (const tab of document.querySelectorAll('.tabbar button')) {
    if (tab.dataset.screen === screen) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  current = screen;
  window.scrollTo(0, 0);
  showTabbar(true);
  if (screen === 'month') loadMonth();
}

for (const tab of document.querySelectorAll('.tabbar button')) {
  tab.addEventListener('click', () => go(tab.dataset.screen));
}

// The tab bar hides while scrolling down and comes back when scrolling up
// or near the top. It also hides while a field has the keyboard open.
const tabbar = document.querySelector('.tabbar');
let lastScroll = 0;

// The tab bar's height, for the screens to leave room under their content
new ResizeObserver(() => {
  document.documentElement.style
    .setProperty('--tabbar-h', `${tabbar.offsetHeight}px`);
}).observe(tabbar, { box: 'border-box' });

function showTabbar(visible) {
  tabbar.classList.toggle('away', !visible);
}

window.addEventListener('scroll', () => {
  const y = Math.max(0, window.scrollY);
  const delta = y - lastScroll;
  if (Math.abs(delta) < 8) return;
  if (!document.activeElement.matches('input')) {
    showTabbar(delta < 0 || y < 40);
  }
  lastScroll = y;
}, { passive: true });

document.addEventListener('focusin', (event) => {
  if (event.target.matches('input')) showTabbar(false);
});
document.addEventListener('focusout', () => showTabbar(true));

// iOS lets pinch zoom through even with the viewport locked: Safari's own
// gesture events are cancelled so the screen never scales
for (const name of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(name, (event) => event.preventDefault());
}

// Pulling down from the top reloads the app: fresh data and, after a
// publish, the new version. A touch on a field or on the open category
// picker never starts it.
const pull = $('pull');
const PULL_TRIGGER = 70;
let pullStart = null;
let pulled = 0;

function showPull(distance) {
  pull.style.transform = `translate(-50%, ${Math.min(distance, 90) - 64}px)`
    + ` rotate(${distance * 3}deg)`;
  pull.style.opacity = Math.min(1, distance / PULL_TRIGGER);
  pull.classList.toggle('ready', distance >= PULL_TRIGGER);
}

document.addEventListener('touchstart', (event) => {
  if (window.scrollY > 0 || event.target.closest('input')
    || !$('picker').hidden) return;
  pullStart = event.touches[0].clientY;
  pulled = 0;
  pull.classList.remove('back');
}, { passive: true });

document.addEventListener('touchmove', (event) => {
  if (pullStart === null) return;
  // Half the finger's travel, so it feels like pulling against a spring
  pulled = Math.max(0, (event.touches[0].clientY - pullStart) / 2);
  showPull(pulled);
}, { passive: true });

document.addEventListener('touchend', () => {
  if (pullStart === null) return;
  pullStart = null;
  if (pulled >= PULL_TRIGGER) {
    pull.classList.add('loading');
    location.reload();
    return;
  }
  pull.classList.add('back');
  pull.removeAttribute('style');
  pull.classList.remove('ready');
});

// A tap anywhere but a field closes the keyboard
document.addEventListener('pointerdown', (event) => {
  pressedAdd = !!event.target.closest('#add');
  if (!event.target.closest('input')) document.activeElement.blur();
});

// ---- Add screen ----------------------------------------------------------

const amountInput = $('amount');
const addButton = $('add');
const grid = $('categories');
let category = '';
let addState = 'idle';
let lastDigits = '';
// The layout moves when the keyboard closes, which can leave the Add button
// under a finger that touched down elsewhere: a click only counts if its
// touch started on the button
let pressedAdd = false;

const digitsOf = (text) => text.replace(/\D/g, '').replace(/^0+/, '');

const CHECK = '<svg class="draw" viewBox="0 0 24 24">'
  + '<path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ADD_STATES = {
  idle: 'Agregar',
  done: `${CHECK} Agregado`,
};

function refreshAdd() {
  addButton.disabled =
    addState !== 'idle' || !category || !digitsOf(amountInput.value);
}

function setAdd(state) {
  addState = state;
  addButton.innerHTML = `<span class="state">${ADD_STATES[state]}</span>`;
  if (state === 'idle') delete addButton.dataset.state;
  else addButton.dataset.state = state;
  refreshAdd();
}

// Restarts a one-shot CSS animation class on an element
function flash(element, name) {
  element.classList.remove(name);
  void element.offsetWidth;
  element.classList.add(name);
}

// Whole pesos only: the field keeps the digits and shows them grouped. A
// digit that would pass the maximum is refused with a shake.
amountInput.addEventListener('input', () => {
  let digits = digitsOf(amountInput.value);
  const box = amountInput.parentElement;
  if (Number(digits) > config.maxAmount) {
    digits = lastDigits;
    flash(box, 'shake');
  } else if (digits !== lastDigits) {
    flash(box, 'bump');
  }
  lastDigits = digits;
  amountInput.value = digits ? pesos.format(Number(digits)) : '';
  amountInput.style.width = `${Math.max(2, amountInput.value.length + .5)}ch`;
  refreshAdd();
});

// Loading squares shown while there are no categories yet
const SKELETONS = 15;

function renderCategories() {
  if (!config.categories.length) {
    grid.innerHTML = '<div class="skeleton"></div>'.repeat(SKELETONS);
    return;
  }
  grid.innerHTML = '';
  config.categories.forEach((c, index) => {
    const button = document.createElement('button');
    button.className = 'cat';
    button.textContent = c.emoji;
    button.style.background = c.color;
    button.style.animationDelay = `${index * 25}ms`;
    button.setAttribute('aria-label', c.name);
    button.setAttribute('aria-pressed', String(c.name === category));
    button.addEventListener('click', () => choose(c.name));
    grid.appendChild(button);
  });
  grid.classList.toggle('has-choice', !!category);
}

function choose(name) {
  category = category === name ? '' : name;
  for (const button of grid.children) {
    button.setAttribute('aria-pressed',
      String(button.getAttribute('aria-label') === category));
  }
  grid.classList.toggle('has-choice', !!category);
  $('chosen').textContent = category;
  refreshAdd();
}

// ---- Outbox --------------------------------------------------------------

// An added expense is saved on the device and shown as done at once. It is
// sent in the background, oldest first, and stays here until the API answers.
// Its id lets the API ignore a row it already wrote.
let outbox = store.get('outbox') || [];
let sending = false;
let warned = false;
let retryTimer;
// API errors that sending again can't fix
const REJECTED = ['Unknown category', 'Invalid amount'];

function setOutbox(items) {
  outbox = items;
  store.set('outbox', outbox);
  const badge = $('outbox');
  badge.hidden = !outbox.length;
  badge.textContent = `${outbox.length} por enviar`;
  if (current === 'month' && monthCache[shownMonth]) {
    renderMonth(monthCache[shownMonth]);
  }
}

// An outbox item as a row of the month screen
function pendingRow(item) {
  return {
    date: item.date,
    detail: item.detail || 'Detalle',
    category: item.category,
    ars: item.amount,
    status: 'Pagado',
    pending: true,
  };
}

// A sent row joins the saved month right away. A month fetched before it was
// written is discarded and asked for again.
function sent(item) {
  const month = localMonth(new Date(item.date));
  if (monthCache[month]) {
    monthCache[month].unshift({ ...pendingRow(item), pending: false });
    store.set('months', monthCache);
  }
  monthEdits++;
  setOutbox(outbox.filter((other) => other.id !== item.id));
  if (current === 'month') loadMonth();
}

// Sends the outbox. While the automatic run holds the sheet, the API writes
// nothing and says so: it tries again in 3 seconds. After a failure it tries
// again in 15, and only the first one is told.
async function flush() {
  if (sending) return;
  sending = true;
  clearTimeout(retryTimer);
  let wait = 0;
  while (outbox.length && !wait) {
    const item = outbox[0];
    try {
      const result = await api('add', item);
      if (result.busy) {
        toast('Corrida automática en curso…');
        wait = 3000;
      } else {
        warned = false;
        sent(item);
      }
    } catch (error) {
      if (REJECTED.includes(error.message)) {
        setOutbox(outbox.filter((other) => other.id !== item.id));
        toast(`No se guardó ${money(item.amount)} en ${item.category}`,
          'err');
      } else {
        if (!warned) toast(`${error.message}: queda pendiente`, 'err');
        warned = true;
        wait = 15000;
      }
    }
  }
  sending = false;
  if (wait) retryTimer = setTimeout(flush, wait);
}

window.addEventListener('online', flush);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  flush();
  if (current === 'month') loadMonth();
  else prefetchMonth();
});

addButton.addEventListener('click', (event) => {
  // detail 0 is a click from the keyboard (Enter, Space): it needs no touch
  if (event.detail !== 0 && !pressedAdd) return;
  pressedAdd = false;
  const value = Number(digitsOf(amountInput.value) || 0);
  if (!(value > 0) || !category) return;
  if (!settings.url || !settings.key) {
    toast('Faltan los Ajustes', 'err');
    return;
  }
  setOutbox([...outbox, {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    date: new Date().toISOString(),
    category,
    amount: value,
    detail: $('detail').value.trim(),
  }]);
  amountInput.value = '';
  amountInput.style.width = '';
  lastDigits = '';
  $('detail').value = '';
  setAdd('done');
  setTimeout(() => setAdd('idle'), 1600);
  flush();
});

// Enter only finishes the field and closes the keyboard: adding is always
// the Agregar button's job
for (const field of [amountInput, $('detail')]) {
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    field.blur();
  });
}

// ---- Month screen --------------------------------------------------------

let shownMonth = config.month || localMonth(new Date());
// Every month seen is kept on the device, so it shows at once on the next
// open; a fresh copy from the API replaces it when it arrives
let monthCache = store.get('months') || {};
// Bumped by each category change, so a fetch that started before it can't
// bring back the old category
let monthEdits = 0;

function localMonth(date) {
  const number = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${number}`;
}

function shiftMonth(month, by) {
  const [year, number] = month.split('-').map(Number);
  return localMonth(new Date(year, number - 1 + by, 1));
}

$('prev').addEventListener('click', () => {
  shownMonth = shiftMonth(shownMonth, -1);
  loadMonth();
});
$('next').addEventListener('click', () => {
  shownMonth = shiftMonth(shownMonth, 1);
  loadMonth();
});

// Months being asked for, so a screen opened meanwhile waits for the same
// answer. A category change or a sent row makes the next one ask again.
const requests = {};

function fetchMonth(month) {
  const key = `${month}:${monthEdits}`;
  requests[key] ||= api('month', { month })
    .finally(() => { delete requests[key]; });
  return requests[key];
}

// Brings the current month before its screen is opened. A failure says
// nothing: opening the screen asks again.
async function prefetchMonth() {
  const month = localMonth(new Date());
  const edits = monthEdits;
  try {
    const data = await fetchMonth(month);
    if (edits !== monthEdits) return;
    monthCache[month] = data.rows;
    store.set('months', monthCache);
  } catch { }
}

async function loadMonth() {
  const month = shownMonth;
  const edits = monthEdits;
  const cached = monthCache[month];
  $('month-name').textContent = monthName(month);
  $('month-loading').classList.add('on');
  if (cached) {
    renderMonth(cached);
  } else {
    $('month-total').textContent = '…';
    $('month-pending').textContent = '';
    $('breakdown').innerHTML = '';
    $('rows').innerHTML = '<div class="skeleton"></div>'.repeat(4);
  }
  try {
    const data = await fetchMonth(month);
    if (edits !== monthEdits) return;
    const changed = JSON.stringify(data.rows) !== JSON.stringify(cached);
    monthCache[month] = data.rows;
    store.set('months', monthCache);
    if (changed && month === shownMonth) renderMonth(data.rows);
  } catch (error) {
    if (month !== shownMonth) return;
    // With a saved copy on screen, only a toast says the refresh failed
    if (cached) return toast(error.message, 'err');
    $('rows').innerHTML = `<p class="empty">${escape(error.message)}</p>`;
    $('month-total').textContent = '—';
  } finally {
    // An older month's answer doesn't hide the bar of the one on screen
    if (month === shownMonth) $('month-loading').classList.remove('on');
  }
}

function renderMonth(saved) {
  // Rows still to be sent show on top and count in the totals
  const rows = [
    ...outbox.filter((item) => localMonth(new Date(item.date)) === shownMonth)
      .map(pendingRow).reverse(),
    ...saved,
  ];
  const total = rows.reduce((sum, row) => sum + row.ars, 0);
  const pending = rows.filter((row) => row.status === 'Pagar')
    .reduce((sum, row) => sum + row.ars, 0);
  $('month-total').textContent = money(total);
  $('month-pending').textContent = pending ? `${money(pending)} a pagar` : '';

  // One bar per category, longest first, relative to the biggest
  const byCategory = {};
  for (const row of rows) {
    if (row.category) {
      byCategory[row.category] = (byCategory[row.category] || 0) + row.ars;
    }
  }
  const sorted = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  const max = sorted.length ? sorted[0][1] : 1;
  $('breakdown').innerHTML = sorted.map(([name, sum], index) => {
    const c = categoryOf(name);
    return `<div class="bar-row">
      <span>${c.emoji}</span>
      <span class="name">${escape(name)}
        <span class="bar"><i style="width:${(sum / max) * 100}%;
          background:${c.color};animation-delay:${index * 40}ms"></i></span>
      </span>
      <span class="amount">${money(sum)}</span>
    </div>`;
  }).join('');

  if (!rows.length) {
    $('rows').innerHTML = '<p class="empty">Sin gastos este mes</p>';
    return;
  }

  // Rows grouped under a header per day, newest first
  let lastDay = '';
  let html = '';
  rows.forEach((row, index) => {
    const date = new Date(row.date);
    const day = date.toDateString();
    if (day !== lastDay) {
      html += `<p class="day">${escape(dayName(date))}</p>`;
      lastDay = day;
    }
    const c = categoryOf(row.category);
    const due = row.due ? ` · vence ${shortDate(new Date(row.due))}` : '';
    let pill = row.status === 'Pagar'
      ? '<span class="pill pay">A pagar</span>' : '';
    if (row.pending) pill = '<span class="pill pay">Enviando</span>';
    const extra = row.usd ? ` · ${usd(row.usd)}` : '';
    const delay = Math.min(index, 12) * 30;
    html += `<div class="row" style="animation-delay:${delay}ms">
      <button class="badge" data-row="${row.row || ''}"
        style="background:${c.color}"
        aria-label="Cambiar categoría: ${escape(c.name)}">${c.emoji}</button>
      <span class="text"><b>${escape(row.detail)}</b>
        <span>${escape(row.category)}${due}${extra}</span></span>
      <span class="right"><span class="amount">${money(row.ars)}</span><br>
        ${pill}</span>
    </div>`;
  });
  $('rows').innerHTML = html;
}

// ---- Category picker -----------------------------------------------------

// Tapping a row's icon opens a sheet with every category. Picking one only
// marks it; Confirmar moves the row's amount to that column in the sheet.
const picker = $('picker');
const confirmButton = $('picker-confirm');
let pickerRow = null;
let pickerChoice = '';

$('rows').addEventListener('click', (event) => {
  const badge = event.target.closest('.badge');
  if (!badge) return;
  const rows = monthCache[shownMonth];
  // A row not sent or not reloaded yet has no sheet number to move
  const number = Number(badge.dataset.row);
  if (rows && number) openPicker(rows.find((row) => row.row === number));
});

function openPicker(row) {
  // Rows without a category column (a manual edit in the sheet) can't move
  if (!row || !row.category || !row.row) return;
  $('picker-title').innerHTML =
    `Cambiar categoría<span>${escape(row.detail)} · ${money(row.ars)}</span>`;
  const grid = $('picker-grid');
  grid.innerHTML = '';
  grid.classList.add('has-choice');
  config.categories.forEach((c, index) => {
    const button = document.createElement('button');
    button.className = 'cat';
    button.textContent = c.emoji;
    button.style.background = c.color;
    button.style.animationDelay = `${index * 20}ms`;
    button.setAttribute('aria-label', c.name);
    button.setAttribute('aria-pressed', String(c.name === row.category));
    button.addEventListener('click', () => pick(c.name));
    grid.appendChild(button);
  });
  pickerRow = row;
  pick(row.category);
  picker.hidden = false;
  showTabbar(false);
}

// Marks a category and says where the row would go. Confirmar only works
// for a category other than the row's own.
function pick(name) {
  pickerChoice = name;
  for (const button of $('picker-grid').children) {
    button.setAttribute('aria-pressed',
      String(button.getAttribute('aria-label') === name));
  }
  const changed = name !== pickerRow.category;
  $('picker-choice').textContent =
    changed ? `${pickerRow.category} → ${name}` : pickerRow.category;
  confirmButton.disabled = !changed;
}

confirmButton.addEventListener('click', () => {
  if (pickerRow && pickerChoice !== pickerRow.category) {
    recategorize(pickerRow, pickerChoice);
  }
});

function closePicker() {
  picker.hidden = true;
  pickerRow = null;
  showTabbar(true);
}

$('picker-cancel').addEventListener('click', closePicker);
// A tap on the dimmed backdrop, outside the card, closes it too
picker.addEventListener('click', (event) => {
  if (event.target === picker) closePicker();
});

// The row changes on screen right away and goes back if the API refuses
async function recategorize(picked, to) {
  closePicker();
  const month = shownMonth;
  // A fresh copy may have replaced the rows while the picker was open
  const row = monthCache[month]
    .find((r) => r.row === picked.row) || picked;
  const from = row.category;
  if (to === from) return;
  monthEdits++;
  row.category = to;
  store.set('months', monthCache);
  renderMonth(monthCache[month]);
  try {
    let result;
    do {
      result = await api('recategorize',
        { month, row: row.row, detail: row.detail, from, to });
      if (result.busy) {
        toast('Corrida automática en curso…');
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    } while (result.busy);
    toast(`Movido a ${to}`);
  } catch (error) {
    row.category = from;
    store.set('months', monthCache);
    if (shownMonth === month) renderMonth(monthCache[month]);
    toast(error.message, 'err');
  }
}

// ---- Settings screen -----------------------------------------------------

$('api-url').value = settings.url;
$('api-key').value = settings.key;

$('save-settings').addEventListener('click', async () => {
  const message = $('settings-msg');
  const url = $('api-url').value.trim();
  const key = $('api-key').value.trim();
  // Each field says what is wrong with it, since the two are easy to swap
  const problem = !url ? 'Falta la URL de la API'
    : !/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)
      ? 'La URL tiene que ser la de Apps Script, terminada en /exec'
      : !key ? 'Falta la clave'
        : /^https?:/.test(key) ? 'En Clave va la API_KEY, no una URL'
          : '';
  if (problem) {
    message.textContent = problem;
    return;
  }
  settings = { url, key };
  store.set('settings', settings);
  message.textContent = 'Probando…';
  try {
    await refreshConfig();
    flush();
    message.textContent = '';
    toast('Conectado');
    go('add');
  } catch (error) {
    message.textContent = error.message;
  }
});

// The API's deploy version, and when the page being shown was published
function renderVersions() {
  const published = new Date(document.lastModified);
  const day = published.toLocaleDateString('es-AR', { weekday: 'short' })
    .slice(0, 3);
  const time = published.toLocaleTimeString('es-AR',
    { hour: '2-digit', minute: '2-digit', hour12: false });
  const api = config.version ? `v${config.version}` : '—';
  $('versions').textContent = `API ${api} · App `
    + `${day[0].toUpperCase()}${day.slice(1)} ${shortDate(published)} ${time}`;
}

// ---- Start ---------------------------------------------------------------

// Categories come from the API and are kept, so the grid shows at once and
// offline. A fresh copy is fetched in the background, and the grid is only
// redrawn if the categories changed, so its animation doesn't play twice.
async function refreshConfig() {
  const data = await api('config');
  const changed = JSON.stringify(data.categories)
    !== JSON.stringify(config.categories);
  config = {
    categories: data.categories,
    maxAmount: data.maxAmount,
    month: data.month,
    version: data.version,
  };
  store.set('config', config);
  renderVersions();
  shownMonth = config.month;
  if (changed) renderCategories();
}

renderCategories();
renderVersions();
setOutbox(outbox);
if (!settings.url || !settings.key) {
  go('settings');
} else {
  refreshConfig().catch((error) => toast(error.message, 'err'));
  prefetchMonth();
  flush();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}
