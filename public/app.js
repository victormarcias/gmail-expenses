/* global firebase, renderMonth */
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

// Detalle used when the field is left empty
const MANUAL_DETAIL = "Detalle";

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

// ---- Shared by the screens -----------------------------------------------

// Restarts a one-shot CSS animation class on an element
function flash(element, name) {
  element.classList.remove(name);
  void element.offsetWidth;
  element.classList.add(name);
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

// Used by the other scripts
Object.assign(window, {
  auth,
  expenses,
  serverTime,
  MANUAL_DETAIL,
  money,
  usd,
  monthName,
  dayName,
  shortDate,
  escape,
  flash,
  paintChosen,
  save,
});
