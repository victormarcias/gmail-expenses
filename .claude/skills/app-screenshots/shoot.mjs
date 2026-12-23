// Takes phone-sized, dark-mode screenshots of the demo copy of the app
// through the Chrome DevTools protocol: node shoot.mjs <demo folder>
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
const SCREENS = ["add", "month"];
const [dir] = process.argv.slice(2);

const chrome = spawn(CHROME, ["--headless=new", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}/profile`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let page;
for (let i = 0; i < 50 && !page; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    page = list.find((target) => target.type === "page");
  } catch {
    // Chrome is not listening yet
  }
}
if (!page) {
  chrome.kill();
  throw new Error("Chrome did not start");
}

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener("open", resolve));
let id = 0;
const waiting = {};
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (waiting[message.id]) waiting[message.id](message.result);
});
const send = (method, params = {}) => new Promise((resolve) => {
  waiting[++id] = resolve;
  socket.send(JSON.stringify({ id, method, params }));
});

// An iPhone-sized viewport; the window alone can't go that narrow
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });

for (const screen of SCREENS) {
  await send("Page.navigate", { url: `file://${dir}/index.html?screen=${screen}` });
  // Lets the entry animations finish
  await sleep(2500);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${dir}/${screen}.png`, Buffer.from(shot.data, "base64"));
}

socket.close();
chrome.kill();
