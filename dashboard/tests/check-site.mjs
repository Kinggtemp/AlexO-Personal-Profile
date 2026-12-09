// Checks every local link, image, stylesheet, script and module import in the dashboard and the portfolio homepage
// against the files in the repository, with exact letter case. GitHub Pages is case-sensitive, but a Windows or macOS
// disk usually isn't, so a link that works locally can break once published.
// Run from the repository root:  node dashboard/tests/check-site.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = resolve(process.argv[2] || ".");
const START = ["dashboard", "AOfolio/index.html"];
// Already broken before the dashboard was added, and left for the portfolio's own update: the favicon link points
// at the assets folder rather than an icon file.
const KNOWN = new Set(["AOfolio/index.html: ./assets/"]);
const files = [];
const walk = p => statSync(p).isDirectory() ? readdirSync(p).forEach(n => walk(join(p, n))) : /\.(html|css|js|mjs)$/.test(p) && files.push(p);
START.forEach(s => walk(join(ROOT, s)));

// Does the path exist with exactly this letter case?
function exact(abs) {
  const parts = relative(ROOT, abs).split(sep);
  if (parts[0] === "..") return false;
  let cur = ROOT;
  for (const part of parts) {
    if (!part) continue;
    let names; try { names = readdirSync(cur) } catch { return false }
    if (!names.includes(part)) return false;
    cur = join(cur, part);
  }
  return true;
}

const refs = (text, file) => {
  const out = [];
  const add = (re, i = 1) => { for (const m of text.matchAll(re)) out.push(m[i]) };
  if (file.endsWith(".html")) { add(/\s(?:href|src)="([^"]+)"/g); add(/url\(["']?([^"')]+)/g) }
  if (file.endsWith(".css")) add(/url\(["']?([^"')]+)/g);
  if (/\.m?js$/.test(file)) { add(/\bfrom\s+"([^"]+)"/g); add(/\bimport\(\s*"([^"]+)"/g); add(/new URL\("([^"]+)",\s*import\.meta\.url/g) }
  return out;
};

let checked = 0;
const bad = [], known = [];
for (const f of files) {
  const text = readFileSync(f, "utf8");
  for (const r of refs(text, f)) {
    if (/^(?:[a-z]+:|\/\/|#|\$\{)/i.test(r) || r.includes("${")) continue;
    let p = r.split(/[?#]/)[0];
    if (!p) continue;
    const abs = resolve(dirname(f), decodeURIComponent(p));
    // a folder: a page needs its index.html; a script's base address (new URL with import.meta.url) just the folder
    const target = p.endsWith("/") && !/\.m?js$/.test(f) ? join(abs, "index.html") : abs;
    checked++;
    const where = `${relative(ROOT, f).split(sep).join("/")}: ${r}`;
    if (!exact(target)) (KNOWN.has(where) ? known : bad).push(where);
  }
}
console.log(`Checked ${checked} references in ${files.length} files.`);
if (known.length) console.log("Known, already broken before the dashboard:\n  " + known.join("\n  "));
if (bad.length) { console.log("Missing, or the letter case differs:\n  " + bad.join("\n  ")); process.exit(1) }
console.log("All references exist with exact letter case.");
