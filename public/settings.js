/* global $, auth, db, firebase, save, toast */
// The Ajustes screen
"use strict";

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

function renderSettings() {
  const current = { ...defaults, ...settings };
  adjustedInput.value = current.adjustedReceiptMinutes ?? "";
  archiveInput.checked = !!current.archiveHandled;
}

function saveSettings(changes) {
  save(db.doc("meta/settings").set(changes, { merge: true }));
}

function watchSettings() {
  return db.doc("meta/settings").onSnapshot((doc) => {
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

// The defaults come with the categories, in meta/config
function setDefaults(values) {
  defaults = values;
  renderSettings();
}

function clearSettings() {
  settings = {};
}

// Used by the other scripts
Object.assign(window, {
  renderPublished,
  watchSettings,
  setDefaults,
  clearSettings,
});
