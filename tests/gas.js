// Loads the Apps Script sources into a Node sandbox, with fake Gmail
// messages and services.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const FILES = ['Config', 'Categories', 'Parse', 'Main'];
const SOURCE = path.join(import.meta.dirname, '..', 'source');

// The module's `.gs` file, or its `.js` copy in the mutation run
function sourceFile(name) {
  return ['.gs', '.js'].map((ext) => path.join(SOURCE, name + ext))
    .find((file) => fs.existsSync(file));
}

// A fresh script. `rate` is what DolarApi answers (null: it's down), `saved`
// the Script Properties, and `files` and `globals` more modules and services.
function load({ rate = 1000, saved = {}, files = [], globals = {} } = {}) {
  const context = vm.createContext({
    // Mutation testing picks the active mutant from the environment
    process: { env: process.env },
    console: { log() {}, warn() {}, error() {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => saved[key] || null,
        setProperty: (key, value) => { saved[key] = value; },
      }),
    },
    UrlFetchApp: {
      fetch: () => ({
        getResponseCode: () => (rate ? 200 : 500),
        getContentText: () => JSON.stringify(
          { venta: rate, fechaActualizacion: '2026-01-15T12:00:00Z' }),
      }),
    },
  });
  Object.assign(context, globals);
  [...FILES, ...files].forEach((name) => {
    const file = sourceFile(name);
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  });
  const run = (code) => vm.runInContext(code, context);
  return {
    run,
    source: (name) => run('sources()').find((s) => s.name === name),
    parse: run('parseMessage'),
  };
}

const START = Date.UTC(2026, 0, 15, 12);

// A fake message, `hours` after START
function email({ from, subject, body, hours = 0 }) {
  const message = {
    getFrom: () => from,
    getSubject: () => subject,
    getPlainBody: () => body,
    getDate: () => new Date(START + hours * 3600 * 1000),
  };
  thread([message]);
  return message;
}

// Puts the messages in one Gmail thread
function thread(messages) {
  messages.forEach((message) => {
    message.getThread = () => ({ getMessages: () => messages });
  });
  return messages;
}

// A PedidosYa order confirmation
const order = (shop, total, hours = 0, extra = {}) => email({
  from: 'PedidosYa <confirmacion@pedidosya.com>',
  subject: '✅ ¡Ya confirmamos tu pedido!',
  body: `${shop} comenzó a prepararlo.\n¡Gracias, Alex!\n`
    + `${shop} ya está preparando tu pedido.\nSubtotal $100\n`
    + `Envío $10\nTotal $${total}\nMétodo de pago Visa débito`,
  hours,
  ...extra,
});

const parseOrder = (message) => {
  const gas = load();
  return gas.parse(gas.source('PedidosYa'), message);
};

const totals = (result) => Array.from(result.rows, (row) => row.ars);

// Parses an invented email with the `name` source
const parseAs = (name, subject, body, options) => {
  const gas = load(options);
  const from = 'Sender <info@example.com>';
  return gas.parse(gas.source(name), email({ from, subject, body }));
};

export {
  load, email, thread, order, parseOrder, parseAs,
  totals,
};
