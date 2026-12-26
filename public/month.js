/* global $, DOMPurify, categoryOf, current, dayName, db, expenses, flash,
  money, monthName, pesos, shortDate, toast, usd, user */
// The Mes screen
"use strict";

// An email row's id ends in a dash and a number; a manual one has no dash
const fromMail = (id) => /-\d+$/.test(id);

// Marks a row loaded from an email
const MAIL_ICON = "<svg class=\"mail\" viewBox=\"0 0 24 24\" role=\"img\""
  + " aria-label=\"Cargado desde un email\">"
  + "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/>"
  + "<path d=\"M3 7l9 6 9-6\"/></svg>";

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

function watchRates() {
  return db.doc("meta/rates").onSnapshot((doc) => {
    monthRates = doc.data()?.months ?? {};
    renderMonth();
  }, (error) => toast(error.code, "err"));
}

// Forgets the signed-out account's month
function clearMonth() {
  stopMonth();
  monthRows = null;
  monthRates = {};
  shownTotal = 0;
  filter = "";
}

// Used by the other scripts
Object.assign(window, { watchRates, clearMonth });
