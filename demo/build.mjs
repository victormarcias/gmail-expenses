// Builds the demo: the app of public/ on the mock of this folder, as static
// files. Usage: node demo/build.mjs [output folder, demo/dist by default]
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const demo = dirname(fileURLToPath(import.meta.url));
const root = dirname(demo);
const out = resolve(process.argv[2] || join(demo, "dist"));

cpSync(join(root, "public"), out, { recursive: true });
// The offline cache and the real app's privacy page don't belong in a demo
for (const file of ["sw.js", "privacy.html"]) {
  rmSync(join(out, file), { force: true });
}
cpSync(join(demo, "mock.js"), join(out, "mock.js"));

// The app's categories, as the script has them
const source = readFileSync(join(root, "source", "Categories.js"), "utf8");
const categories = Object.entries(
  new Function(`${source}\nreturn CATEGORIES;`)(),
)
  .map(([name, { emoji, color }]) => ({ name, emoji, color }));
writeFileSync(join(out, "categories.js"), `const DEMO_CATEGORIES = ${JSON.stringify(categories)};\n`);

const page = join(out, "index.html");
const app = "<script src=\"app.js\" defer></script>";
// The Firebase SDK only exists on Firebase Hosting: the mock stands in
const html = readFileSync(page, "utf8")
  .replace(/<script\s+defer\s+src="\/__\/[^"]+"\s*><\/script>\s*/g, "");
if (!html.includes(app)) {
  throw new Error("index.html no longer loads app.js the expected way");
}
writeFileSync(page, html.replace(app, "<script src=\"categories.js\"></script>\n"
+ `  <script src="mock.js"></script>\n  ${app}`));
console.log(out);
