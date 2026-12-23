/* global $, go, choose -- from the app's scripts */
// Loaded after them: opens the screen named in ?screen= and fills the
// Agregar form with a demo expense.
"use strict";

// Waits for the stubbed sign-in and categories
setTimeout(() => {
  if (new URLSearchParams(location.search).get("screen") === "month") {
    go("month");
  } else {
    choose("Supermercado");
    const amount = $("amount");
    amount.value = "45800";
    amount.dispatchEvent(new Event("input"));
    $("detail").value = "Verdulería";
  }
}, 100);
