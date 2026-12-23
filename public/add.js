/* global $, DOMPurify, MANUAL_DETAIL, categories, expenses, flash, localMonth,
  paintChosen, pesos, save, serverTime, toast, user */
// The Agregar screen
"use strict";

// ---- Add screen ----------------------------------------------------------

const amountInput = $("amount");
const addButton = $("add");
const grid = $("categories");
let category = "";
let addState = "idle";
let lastDigits = "";

// Largest amount, in pesos, the app lets through
const MAX_AMOUNT = 1000000;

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

// A tap anywhere but a field closes the keyboard
document.addEventListener("pointerdown", (event) => {
  pressedAdd = !!event.target.closest("#add");
  if (!event.target.closest("input")) document.activeElement.blur();
});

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

// Used by the other scripts
Object.assign(window, { renderCategories });
