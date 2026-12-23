/* global $, auth, categories:writable, category, clearMonth, clearSettings,
  current, db, go, paintChosen, renderCategories, renderMonth, renderPublished,
  setDefaults, toast, watchMonth, watchRates, watchSettings */
// Follows the session: loaded after every screen
"use strict";

// ---- Start ---------------------------------------------------------------

let user = null;
let stopSettings = () => { };
let stopConfig = () => { };
let stopRates = () => { };

// Categories come from the document the script keeps, and show from the
// device's copy
function watchConfig() {
  stopConfig = db.doc("meta/config").onSnapshot((doc) => {
    const next = doc.exists ? doc.data().categories : [];
    setDefaults(doc.data()?.settings ?? {});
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
    stopSettings = watchSettings();
    stopRates = watchRates();
    watchMonth();
    if (current === "settings") go("add");
  } else {
    categories = [];
    clearSettings();
    clearMonth();
    renderCategories();
    go("settings");
  }
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => { });
}
