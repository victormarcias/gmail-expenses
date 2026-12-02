// Prints the demo app's categories, read from the script's Categories.gs
'use strict';

const source = require('fs').readFileSync(process.argv[2], 'utf8');
const categories = new Function(`${source}\nreturn CATEGORIES;`)();
const list = Object.entries(categories)
  .map(([name, { emoji, color }]) => ({ name, emoji, color }));
console.log(`const DEMO_CATEGORIES = ${JSON.stringify(list)};`);
