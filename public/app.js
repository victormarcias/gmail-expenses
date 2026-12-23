/* global firebase, DOMPurify -- from the scripts of index.html */
// Gmail Expenses: manual entry app. Reads and writes the expenses in
// Firestore, signed in with Google. The Firebase project's configuration
// comes from the reserved URLs of Firebase Hosting, so none ships here.
"use strict";

const $ = (id) => document.getElementById(id);

// ---- Firebase ------------------------------------------------------------

const auth = firebase.auth();
const db = firebase.firestore();
// Documents are kept on the device: screens show at once, and writes made
// offline are sent when the connection returns
db.enablePersistence({ synchronizeTabs: true }).catch(() => { });
const expenses = db.collection("expenses");
const serverTime = () => firebase.firestore.FieldValue.serverTimestamp();

// Largest amount, in pesos, the app lets through
const MAX_AMOUNT = 1000000;
// Detalle used when the field is left empty
const MANUAL_DETAIL = "Detalle";

let user = null;
let categories = [];

// ---- Formatting ----------------------------------------------------------

const pesos = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const money = (value) => `$ ${pesos.format(Math.trunc(value))}`;
const usd = (value) => `US$ ${pesos.format(value)}`;
const monthName = (month) => {
  const [year, number] = month.split("-").map(Number);
  const name = new Date(year, number - 1, 1)
    .toLocaleDateString("es-AR", { month: "long" });
  return `${name} ${year}`;
};
const dayName = (date) => date.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
const shortDate = (date) => date.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const categoryOf = (name) => categories.find((c) => c.name === name)
  || { name, emoji: name.charAt(0) || "•", color: "#52525b" };

// ---- Toast ---------------------------------------------------------------

let toastTimer;
// An `action`, as `{ label, run }`, adds a button and keeps the toast longer
function toast(text, kind = "", action = null) {
  const element = $("toast");
  const hide = () => {
    element.className = "toast";
  };
  element.textContent = text;
  element.className = `toast show ${kind}`;
  if (action) {
    const button = document.createElement("button");
    button.textContent = action.label;
    button.addEventListener("click", () => {
      hide();
      action.run();
    });
    element.appendChild(button);
    element.classList.add("action");
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 5000 : 2600);
}

// ---- Navigation ----------------------------------------------------------

// Screens slide in from the side they sit on in the tab bar
const ORDER = ["add", "month", "settings"];
let current = "add";

function go(screen) {
  if (screen === current) return;
  const back = ORDER.indexOf(screen) < ORDER.indexOf(current);
  $(`screen-${current}`).hidden = true;
  const next = $(`screen-${screen}`);
  next.classList.toggle("back", back);
  next.hidden = false;
  // Restarting the animation needs a reflow between removing and adding it
  next.style.animation = "none";
  void next.offsetWidth;
  next.style.animation = "";
  for (const tab of document.querySelectorAll(".tabbar button")) {
    if (tab.dataset.screen === screen) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  current = screen;
  window.scrollTo(0, 0);
  if (screen === "month") {
    // Showing the screen plays the animations again
    $("breakdown").classList.remove("still");
    $("rows").classList.remove("still");
    renderMonth();
  }
}

for (const tab of document.querySelectorAll(".tabbar button")) {
  tab.addEventListener("click", () => go(tab.dataset.screen));
}

// The tab bar only hides while a field has the keyboard open
const tabbar = document.querySelector(".tabbar");
const TYPING = "input:not([type=\"checkbox\"])";

// The tab bar's height, for the screens to leave room under their content
new ResizeObserver(() => {
  document.documentElement.style
    .setProperty("--tabbar-h", `${tabbar.offsetHeight}px`);
}).observe(tabbar, { box: "border-box" });

function showTabbar(visible) {
  tabbar.classList.toggle("away", !visible);
}

document.addEventListener("focusin", (event) => {
  if (event.target.matches(TYPING)) showTabbar(false);
});
document.addEventListener("focusout", () => showTabbar(true));

// iOS lets pinch zoom through even with the viewport locked: Safari's own
// gesture events are cancelled so the screen never scales
for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(name, (event) => event.preventDefault());
}

// Pulling down from the top reloads the app: fresh data and, after a
// publish, the new version. A touch on a field or on the open category
// picker never starts it.
const pull = $("pull");
const PULL_TRIGGER = 70;
let pullStart = null;
let pulled = 0;

function showPull(distance) {
  pull.style.transform = `translate(-50%, ${Math.min(distance, 90) - 64}px)`
    + ` rotate(${distance * 3}deg)`;
  pull.style.opacity = Math.min(1, distance / PULL_TRIGGER);
  pull.classList.toggle("ready", distance >= PULL_TRIGGER);
}

document.addEventListener("touchstart", (event) => {
  if (window.scrollY > 0 || event.target.closest("input")
    || !$("picker").hidden) return;
  pullStart = event.touches[0].clientY;
  pulled = 0;
  pull.classList.remove("back");
}, { passive: true });

document.addEventListener("touchmove", (event) => {
  if (pullStart === null) return;
  // Half the finger's travel, so it feels like pulling against a spring
  pulled = Math.max(0, (event.touches[0].clientY - pullStart) / 2);
  showPull(pulled);
}, { passive: true });

function cancelPull() {
  pullStart = null;
  pull.classList.add("back");
  pull.removeAttribute("style");
  pull.classList.remove("ready");
}

document.addEventListener("touchend", () => {
  if (pullStart === null) return;
  if (pulled >= PULL_TRIGGER) {
    pullStart = null;
    pull.classList.add("loading");
    location.reload();
    return;
  }
  cancelPull();
});

// A tap anywhere but a field closes the keyboard
document.addEventListener("pointerdown", (event) => {
  pressedAdd = !!event.target.closest("#add");
  if (!event.target.closest("input")) document.activeElement.blur();
});

// ---- Add screen ----------------------------------------------------------

const amountInput = $("amount");
const addButton = $("add");
const grid = $("categories");
let category = "";
let addState = "idle";
let lastDigits = "";
// The layout moves when the keyboard closes, which can leave the Add button
// under a finger that touched down elsewhere: a click only counts if its
// touch started on the button
let pressedAdd = false;

const digitsOf = (text) => text.replace(/\D/g, "").replace(/^0+/, "");

const CHECK = "<svg class=\"draw\" viewBox=\"0 0 24 24\">"
  + "<path d=\"M5 12.5l4.5 4.5L19 7.5\"/></svg>";
const ADD_STATES = {
  idle: "Agregar",
  done: `${CHECK} Agregado`,
};

function refreshAdd() {
  addButton.disabled
    = addState !== "idle" || !category || !digitsOf(amountInput.value);
}

function setAdd(state) {
  addState = state;
  addButton.innerHTML = DOMPurify.sanitize(
    `<span class="state">${ADD_STATES[state]}</span>`,
  );
  if (state === "idle") delete addButton.dataset.state;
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
amountInput.addEventListener("input", () => {
  let digits = digitsOf(amountInput.value);
  const box = amountInput.parentElement;
  if (Number(digits) > MAX_AMOUNT) {
    digits = lastDigits;
    flash(box, "shake");
  } else if (digits !== lastDigits) {
    flash(box, "bump");
  }
  lastDigits = digits;
  amountInput.value = digits ? pesos.format(Number(digits)) : "";
  amountInput.style.width = `${Math.max(2, amountInput.value.length + 0.5)}ch`;
  refreshAdd();
});

// Loading squares shown while there are no categories yet
const SKELETONS = 15;

function renderCategories() {
  if (!categories.length) {
    grid.innerHTML = DOMPurify.sanitize(
      "<div class=\"skeleton\"></div>".repeat(SKELETONS),
    );
    return;
  }
  grid.innerHTML = "";
  categories.forEach((c, index) => {
    const button = document.createElement("button");
    button.className = "cat";
    button.textContent = c.emoji;
    button.style.background = c.color;
    button.style.animationDelay = `${index * 25}ms`;
    button.setAttribute("aria-label", c.name);
    button.setAttribute("aria-pressed", String(c.name === category));
    button.addEventListener("click", () => choose(c.name));
    grid.appendChild(button);
  });
  grid.classList.toggle("has-choice", !!category);
}

function choose(name) {
  category = category === name ? "" : name;
  for (const button of grid.children) {
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-label") === category));
  }
  grid.classList.toggle("has-choice", !!category);
  paintChosen($("chosen"), category);
  refreshAdd();
}

// A chosen category's name, in its color
function paintChosen(element, name) {
  element.textContent = name;
  if (name) {
    element.style.setProperty("--chosen", categoryOf(name).color);
  } else {
    element.style.removeProperty("--chosen");
  }
}

// ---- Writing -------------------------------------------------------------

// A write shows at once from the device's copy; the promise only settles once
// the server has it, so nothing waits for it. A refusal is told.
function save(write) {
  write.catch((error) => toast(`No se guardó: ${error.code}`, "err"));
}

addButton.addEventListener("click", (event) => {
  // detail 0 is a click from the keyboard (Enter, Space): it needs no touch
  if (event.detail !== 0 && !pressedAdd) return;
  pressedAdd = false;
  const value = Number(digitsOf(amountInput.value) || 0);
  if (!(value > 0) || !category) return;
  if (!user) {
    toast("Falta iniciar sesión", "err");
    return;
  }
  const now = new Date();
  save(expenses.add({
    month: localMonth(now),
    date: now,
    detail: $("detail").value.trim() || MANUAL_DETAIL,
    category,
    ars: value,
    usd: null,
    due: null,
    status: "Pagado",
    note: "",
    deleted: false,
    updatedAt: serverTime(),
  }));
  amountInput.value = "";
  amountInput.style.width = "";
  lastDigits = "";
  $("detail").value = "";
  // Choosing the chosen category again deselects it
  choose(category);
  setAdd("done");
  setTimeout(() => setAdd("idle"), 1600);
});

// Enter only finishes the field and closes the keyboard: adding is always
// the Agregar button's job
for (const field of [amountInput, $("detail")]) {
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    field.blur();
  });
}

// An email row's id is `<message id>-<index>`; a manual one has no dash
const fromMail = (id) => /-\d+$/.test(id);

// Marks a row loaded from an email
const MAIL_ICON = "<svg class=\"mail\" viewBox=\"0 0 24 24\" role=\"img\""
  + " aria-label=\"Cargado desde un email\">"
  + "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/>"
  + "<path d=\"M3 7l9 6 9-6\"/></svg>";

$("edit-mail").innerHTML = DOMPurify.sanitize(`${MAIL_ICON} Leído de Gmail`);

// ---- Month screen --------------------------------------------------------

let shownMonth = localMonth(new Date());
// Category the list and the total are filtered by, empty for the whole month
let filter = "";
// The rows of the shown month, newest first, or null until they arrive
let monthRows = null;
let monthError = "";
let stopMonth = () => { };

function localMonth(date) {
  const number = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${number}`;
}

function shiftMonth(month, by) {
  const [year, number] = month.split("-").map(Number);
  return localMonth(new Date(year, number - 1 + by, 1));
}

$("prev").addEventListener("click", () => {
  shownMonth = shiftMonth(shownMonth, -1);
  filter = "";
  watchMonth();
});
$("next").addEventListener("click", () => {
  shownMonth = shiftMonth(shownMonth, 1);
  filter = "";
  watchMonth();
});

// A Firestore document as a row of the month screen
function toRow(doc) {
  const data = doc.data();
  const date = (value) => (value ? value.toDate() : null);
  return {
    ...data,
    id: doc.id,
    date: date(data.date),
    due: date(data.due),
    pending: doc.metadata.hasPendingWrites,
  };
}

// Follows the shown month: the device's copy comes first, and every change,
// local or from the server, draws the screen again
function watchMonth() {
  stopMonth();
  monthRows = null;
  monthError = "";
  renderMonth();
  if (!user) return;
  stopMonth = expenses.where("month", "==", shownMonth).onSnapshot(
    { includeMetadataChanges: true },
    (snapshot) => {
      // An empty copy on the device says nothing until the server answers
      if (snapshot.empty && snapshot.metadata.fromCache
        && navigator.onLine) return;
      monthRows = snapshot.docs.map(toRow)
        .filter((row) => !row.deleted)
        .sort((a, b) => b.date - a.date);
      renderMonth();
    },
    (error) => {
      monthError = error.code === "permission-denied"
        ? "Esta cuenta no tiene acceso"
        : error.message;
      renderMonth();
    },
  );
}

// The dollar of day 1 of each month ("yyyy-MM"), from meta/rates
let monthRates = {};

// Time the total takes to count from the last one seen to the new one
const COUNT_MS = 1200;
// Wait before counting, for the screen or the editor to finish moving
const COUNT_DELAY_MS = 350;
let shownTotal = 0;
let countTarget = null;
let countFrame = 0;

function stopCount() {
  cancelAnimationFrame(countFrame);
  countTarget = null;
}

// Counts the total up or down, slowing as it arrives. With the screen hidden
// it waits, so the change is seen when the screen opens.
function countTotal(total) {
  const element = $("month-total");
  // A redraw with the same total leaves the running count alone
  if (current === "month" && total === countTarget) return;
  stopCount();
  if (current !== "month") return;
  const from = shownTotal;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (from === total || still) {
    shownTotal = total;
    element.textContent = money(total);
    return;
  }
  countTarget = total;
  const start = performance.now() + COUNT_DELAY_MS;
  const step = (now) => {
    const progress = Math.min(1, Math.max(0, now - start) / COUNT_MS);
    // Kept at every frame: a change midway starts from the number on screen
    shownTotal = from + (total - from) * (1 - (1 - progress) ** 3);
    element.textContent = money(shownTotal);
    if (progress < 1) {
      countFrame = requestAnimationFrame(step);
    } else {
      countTarget = null;
      flash(element, "bump");
    }
  };
  step(start);
}

// Writes a list of the Mes screen only when it changed. Its animation plays
// for a month just shown, not for changes to it.
function draw(element, html) {
  if (element.drawn === html) return;
  element.classList.toggle("still", element.month === shownMonth);
  element.drawn = html;
  element.month = shownMonth;
  element.innerHTML = DOMPurify.sanitize(html);
}

// The next draw() writes and animates again
function forget(element) {
  element.drawn = element.month = null;
  element.classList.remove("still");
}

function renderMonth() {
  $("month-name").textContent = monthName(shownMonth);
  $("month-loading").classList.toggle("on", !monthRows && !monthError);
  if (!monthRows) {
    $("month-label").textContent = "Total del mes";
    stopCount();
    $("month-total").textContent = monthError ? "—" : "…";
    $("month-usd").textContent = "";
    $("month-pending").textContent = "";
    forget($("breakdown"));
    forget($("rows"));
    $("breakdown").innerHTML = "";
    $("rows").innerHTML = DOMPurify.sanitize(
      monthError
        ? `<p class="empty">${escape(monthError)}</p>`
        : "<div class=\"skeleton\"></div>".repeat(4),
    );
    return;
  }
  // A category left without rows stops filtering
  if (!monthRows.some((row) => row.category === filter)) filter = "";
  const rows = filter
    ? monthRows.filter((row) => row.category === filter)
    : monthRows;
  $("month-label").textContent = filter ? `Total ${filter}` : "Total del mes";
  const total = rows.reduce((sum, row) => sum + row.ars, 0);
  const pending = rows.filter((row) => row.status === "Pagar")
    .reduce((sum, row) => sum + row.ars, 0);
  countTotal(total);
  const rate = monthRates[shownMonth];
  const rateLabel = rate && `(1 USD = ${pesos.format(Math.trunc(rate))} ARS)`;
  $("month-usd").innerHTML = DOMPurify.sanitize(
    rate
      ? `${usd(Math.trunc(total / rate))}
      <small class="muted">${rateLabel}</small>`
      : "",
  );
  $("month-pending").textContent = pending ? `${money(pending)} a pagar` : "";

  // One bar per category, longest first, relative to the biggest
  const byCategory = {};
  for (const row of monthRows) {
    if (row.category) {
      byCategory[row.category] = (byCategory[row.category] || 0) + row.ars;
    }
  }
  const sorted = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  const max = sorted.length ? sorted[0][1] : 1;
  draw($("breakdown"), sorted.map(([name, sum], index) => {
    const c = categoryOf(name);
    return `<button class="bar-row" data-category="${escape(name)}">
      <span>${c.emoji}</span>
      <span class="name">${escape(name)}
        <span class="bar"><i style="width:${(sum / max) * 100}%;
          background:${c.color};animation-delay:${index * 40}ms"></i></span>
      </span>
      <span class="amount">${money(sum)}</span>
    </button>`;
  }).join(""));
  // Marked on the drawn bars, so the dimming fades instead of redrawing
  for (const bar of $("breakdown").children) {
    const chosen = bar.dataset.category === filter;
    bar.classList.toggle("dim", !!filter && !chosen);
    bar.setAttribute("aria-pressed", String(chosen));
  }

  if (!monthRows.length) {
    draw($("rows"), "<p class=\"empty\">Sin gastos este mes</p>");
    return;
  }

  // Rows grouped under a header per day, newest first
  let lastDay = "";
  let html = "";
  monthRows.forEach((row, index) => {
    const { date } = row;
    const day = date.toDateString();
    if (day !== lastDay) {
      html += `<p class="day">${escape(dayName(date))}</p>`;
      lastDay = day;
    }
    const c = categoryOf(row.category);
    const due = row.due ? ` · vence ${shortDate(row.due)}` : "";
    let pill = row.status === "Pagar"
      ? "<span class=\"pill pay\">A pagar</span>"
      : "";
    if (row.pending) pill = "<span class=\"pill pay\">Enviando</span>";
    const extra = row.usd ? ` · ${usd(row.usd)}` : "";
    const delay = Math.min(index, 12) * 30;
    const mail = fromMail(row.id) ? MAIL_ICON : "";
    html += `<div class="swipe" data-category="${escape(row.category)}">
      <div class="row" data-row="${row.id}"
        style="animation-delay:${delay}ms">
        <button class="badge" style="background:${c.color}"
          aria-label="Editar: ${escape(row.detail)}">${c.emoji}</button>
        <span class="text"><b>${escape(row.detail)}</b>
          <span>${mail}${escape(row.category)}${due}${extra}</span></span>
        <span class="right"><span class="amount">${money(row.ars)}</span>
          ${pill}</span>
      </div>
    </div>`;
  });
  draw($("rows"), html);
  filterRows();
  animatePills();
}

// Each row's tag under the price, by row id, as last drawn
const shownPills = new Map();

// A new or changed tag slides in; one gone away stays a moment, then leaves
function animatePills() {
  for (const row of $("rows").querySelectorAll(".row")) {
    const pill = row.querySelector(".pill:not(.leaving)");
    const label = pill ? pill.textContent : "";
    const before = shownPills.get(row.dataset.row) || "";
    if (label === before) continue;
    shownPills.set(row.dataset.row, label);
    if (pill) {
      pill.classList.add("pop");
      continue;
    }
    const ghost = document.createElement("span");
    ghost.className = "pill pay leaving";
    ghost.textContent = before;
    ghost.addEventListener("animationend", () => ghost.remove());
    row.querySelector(".right").appendChild(ghost);
  }
}

// Collapses the rows out of the filter, and the headers of days left empty
function filterRows() {
  let shown = false;
  // Backwards, so a day's rows are seen before its header
  for (const element of [...$("rows").children].reverse()) {
    if (element.classList.contains("day")) {
      element.classList.toggle("gone", !shown);
      shown = false;
    } else {
      const gone = !!filter && element.dataset.category !== filter;
      element.classList.toggle("gone", gone);
      shown ||= !gone;
    }
  }
}

// Tapping a category's bar filters by it; tapping it again shows everything
$("breakdown").addEventListener("click", (event) => {
  const bar = event.target.closest(".bar-row");
  if (!bar || !monthRows) return;
  const name = bar.dataset.category;
  filter = filter === name ? "" : name;
  renderMonth();
});

// ---- Row editor ----------------------------------------------------------

// Tapping a row opens a sheet to change its detail, amount, category and
// status, or to delete it. Swiping the sheet down closes it.
const picker = $("picker");
const card = picker.querySelector(".sheet-card");
const confirmButton = $("picker-confirm");
const editDetail = $("edit-detail");
const editAmount = $("edit-amount");
const editPaid = $("edit-paid");
const deleteButton = $("edit-delete");
let pickerRow = null;
let pickerChoice = "";

$("rows").addEventListener("click", (event) => {
  const element = event.target.closest(".row");
  // The click that may follow a swipe opens nothing
  if (!element || !monthRows || swiped) return;
  const row = monthRows.find((r) => r.id === element.dataset.row);
  if (row) openPicker(row);
});

function openPicker(row) {
  pickerRow = row;
  editDetail.value = row.detail;
  editAmount.value = Math.trunc(row.ars);
  editPaid.checked = row.status === "Pagado";
  $("edit-mail").hidden = !fromMail(row.id);
  deleteButton.textContent = "Borrar";
  delete deleteButton.dataset.armed;
  const grid = $("picker-grid");
  grid.innerHTML = "";
  grid.classList.add("has-choice");
  categories.forEach((c, index) => {
    const button = document.createElement("button");
    button.className = "cat";
    button.textContent = c.emoji;
    button.style.background = c.color;
    button.style.animationDelay = `${index * 20}ms`;
    button.setAttribute("aria-label", c.name);
    button.addEventListener("click", () => pick(c.name));
    grid.appendChild(button);
  });
  pick(row.category);
  resetCard();
  picker.hidden = false;
}

function pick(name) {
  pickerChoice = name;
  for (const button of $("picker-grid").children) {
    button.setAttribute("aria-pressed", String(button.getAttribute("aria-label") === name));
  }
  paintChosen($("picker-choice"), name);
}

function update(id, changes) {
  save(expenses.doc(id).update({ ...changes, updatedAt: serverTime() }));
}

confirmButton.addEventListener("click", () => {
  const ars = Math.trunc(Number(editAmount.value));
  if (!(ars > 0)) {
    toast("Monto inválido", "err");
    return;
  }
  const changes = {
    detail: editDetail.value.trim() || MANUAL_DETAIL,
    category: pickerChoice,
    ars,
    status: editPaid.checked ? "Pagado" : "Pagar",
  };
  // The conversion note only holds for the amount it explains
  if (ars !== Math.trunc(pickerRow.ars)) changes.note = "";
  update(pickerRow.id, changes);
  closePicker();
});

// Deleting from the editor takes two taps. The row is only marked, so the
// next export removes it from the sheet too.
deleteButton.addEventListener("click", () => {
  if (!deleteButton.dataset.armed) {
    deleteButton.dataset.armed = "yes";
    deleteButton.textContent = "Tocá de nuevo para borrar";
    return;
  }
  update(pickerRow.id, { deleted: true });
  closePicker();
});

// Time the sheet takes to slide down, as its transition in the styles
const CLOSE_MS = 400;

function closePicker() {
  if (picker.classList.contains("closing")) return;
  picker.classList.add("closing");
  card.classList.remove("dragging");
  card.style.transform = "translateY(100%)";
  setTimeout(() => {
    picker.hidden = true;
    picker.classList.remove("closing");
    pickerRow = null;
  }, CLOSE_MS);
}

$("picker-cancel").addEventListener("click", closePicker);
// A tap on the dimmed backdrop, outside the card, closes it too, and so
// does one on the drag handle
picker.addEventListener("click", (event) => {
  if (event.target === picker) closePicker();
});
$("picker-handle").addEventListener("click", closePicker);

// ---- Swipe down to close the editor --------------------------------------

// Travel, in pixels, past which letting go closes the editor
const DISMISS_TRIGGER = 90;
let dragStart = null;
let dragged = 0;

function resetCard() {
  dragStart = null;
  dragged = 0;
  card.classList.remove("dragging");
  card.style.transform = "";
}

card.addEventListener("touchstart", (event) => {
  // A card scrolled down scrolls back up first, and fields keep their drags
  if (card.scrollTop > 0 || event.target.closest(TYPING)) return;
  dragStart = event.touches[0].clientY;
  dragged = 0;
}, { passive: true });

card.addEventListener("touchmove", (event) => {
  if (dragStart === null) return;
  dragged = Math.max(0, event.touches[0].clientY - dragStart);
  if (!dragged) return;
  // Not passive: the card follows the finger instead of scrolling
  event.preventDefault();
  card.classList.add("dragging");
  card.style.transform = `translateY(${dragged}px)`;
}, { passive: false });

function endDrag(close) {
  if (dragStart === null) return;
  dragStart = null;
  card.classList.remove("dragging");
  if (close) closePicker();
  else card.style.transform = "";
}

card.addEventListener("touchend", () => endDrag(dragged > DISMISS_TRIGGER));
card.addEventListener("touchcancel", () => endDrag(false));

// ---- Swipe left to delete a row ------------------------------------------

// Share of the row's width past which letting go deletes it
const DELETE_TRIGGER = 0.35;
let swipe = null;
let swiped = false;

function removeRow(id) {
  update(id, { deleted: true });
  toast("Gasto borrado", "", {
    label: "Deshacer",
    run: () => update(id, { deleted: false }),
  });
}

$("rows").addEventListener("pointerdown", (event) => {
  swiped = false;
  const row = event.target.closest(".row");
  if (!row || !event.isPrimary || event.button !== 0) return;
  swipe = {
    row,
    pointer: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    dx: 0,
    on: false,
  };
});

$("rows").addEventListener("pointermove", (event) => {
  if (!swipe || event.pointerId !== swipe.pointer) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  if (!swipe.on) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    // Only a mostly horizontal move to the left is a swipe
    if (dx >= 0 || Math.abs(dy) > Math.abs(dx)) {
      swipe = null;
      return;
    }
    swipe.on = true;
    swiped = true;
    cancelPull();
    swipe.row.setPointerCapture(event.pointerId);
    swipe.row.classList.add("dragging");
    swipe.row.parentElement.classList.add("swiping");
  }
  swipe.dx = Math.min(0, dx);
  swipe.row.style.transform = `translateX(${swipe.dx}px)`;
});

function endSwipe(release) {
  if (!swipe) return;
  const { row, dx, on } = swipe;
  swipe = null;
  if (!on) return;
  row.classList.remove("dragging");
  if (release && -dx > row.offsetWidth * DELETE_TRIGGER) {
    row.style.transform = "translateX(-100%)";
    setTimeout(() => removeRow(row.dataset.row), 180);
    return;
  }
  row.style.transform = "";
}

$("rows").addEventListener("pointerup", () => endSwipe(true));
$("rows").addEventListener("pointercancel", () => endSwipe(false));

// ---- Settings screen -----------------------------------------------------

const showAuthError = (error) => {
  $("settings-msg").textContent = error.message;
};

// A redirect only completes on the domain that handles the sign-in, so the
// local preview signs in with a popup
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

$("sign-in").addEventListener("click", () => {
  const provider = new firebase.auth.GoogleAuthProvider();
  const signIn = LOCAL
    ? auth.signInWithPopup(provider)
    : auth.signInWithRedirect(provider);
  signIn.catch(showAuthError);
});
$("sign-out").addEventListener("click", () => auth.signOut());
auth.getRedirectResult().catch(showAuthError);

// When the page being shown was published
function renderPublished() {
  const published = new Date(document.lastModified);
  const two = (number) => String(number).padStart(2, "0");
  const day = published.toLocaleDateString("es-AR", { weekday: "short" })
    .slice(0, 3);
  const date = `${two(published.getDate())}/${two(published.getMonth() + 1)}`;
  const time = `${two(published.getHours())}:${two(published.getMinutes())}`;
  $("published").textContent
    = `Último build: ${day[0].toUpperCase()}${day.slice(1)} ${date} ${time}`;
}

// ---- Settings ------------------------------------------------------------

// The script reads meta/settings; meta/config holds its defaults
const adjustedInput = $("adjusted-minutes");
const archiveInput = $("archive-handled");
let defaults = {};
let settings = {};
let stopSettings = () => { };

function renderSettings() {
  const current = { ...defaults, ...settings };
  adjustedInput.value = current.adjustedReceiptMinutes ?? "";
  archiveInput.checked = !!current.archiveHandled;
}

function saveSettings(changes) {
  save(db.doc("meta/settings").set(changes, { merge: true }));
}

function watchSettings() {
  stopSettings = db.doc("meta/settings").onSnapshot((doc) => {
    settings = doc.exists ? doc.data() : {};
    renderSettings();
  }, (error) => toast(error.code, "err"));
}

adjustedInput.addEventListener("change", () => {
  const minutes = Math.trunc(Number(adjustedInput.value));
  if (adjustedInput.value === "" || !(minutes >= 0)) {
    toast("Minutos inválidos", "err");
    renderSettings();
    return;
  }
  saveSettings({ adjustedReceiptMinutes: minutes });
});

archiveInput.addEventListener("change", () => {
  saveSettings({ archiveHandled: archiveInput.checked });
});

// ---- Start ---------------------------------------------------------------

let stopConfig = () => { };
let stopRates = () => { };

function watchRates() {
  stopRates = db.doc("meta/rates").onSnapshot((doc) => {
    monthRates = doc.data()?.months ?? {};
    renderMonth();
  }, (error) => toast(error.code, "err"));
}

// Categories come from the document the script keeps, and show from the
// device's copy
function watchConfig() {
  stopConfig = db.doc("meta/config").onSnapshot((doc) => {
    const next = doc.exists ? doc.data().categories : [];
    defaults = doc.data()?.settings ?? {};
    renderSettings();
    // Redrawn only on a change, so the grid's animation doesn't play twice
    if (JSON.stringify(next) === JSON.stringify(categories)) return;
    categories = next;
    renderCategories();
    paintChosen($("chosen"), category);
    renderMonth();
  }, (error) => toast(error.code, "err"));
}

renderCategories();
renderPublished();
renderMonth();

auth.onAuthStateChanged((signedIn) => {
  user = signedIn;
  $("sign-in").hidden = !!user;
  $("sign-out").hidden = !user;
  $("account").textContent = user ? user.email : "Sin sesión";
  stopConfig();
  stopSettings();
  stopRates();
  $("settings-fields").hidden = !user;
  if (user) {
    watchConfig();
    watchSettings();
    watchRates();
    watchMonth();
    if (current === "settings") go("add");
  } else {
    stopMonth();
    categories = [];
    settings = {};
    monthRows = null;
    monthRates = {};
    shownTotal = 0;
    filter = "";
    renderCategories();
    go("settings");
  }
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => { });
}
