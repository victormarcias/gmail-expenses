/* global $, DOMPurify, MAIL_ICON, MANUAL_DETAIL, TYPING, cancelPull,
  categories, expenses, fromMail, monthRows, paintChosen, save, serverTime,
  toast */
// The row editor and the swipes of Mes
"use strict";

$("edit-mail").innerHTML = DOMPurify.sanitize(`${MAIL_ICON} Leído de Gmail`);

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
