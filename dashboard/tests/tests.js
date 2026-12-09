// Media dashboard tests: the fitness statistics, and every page loaded the way a visitor would load it, at phone and
// desktop widths. Open dashboard/tests/ from a local server or the live site. The tests only read the pages: the
// Afterword demo's saved changes in this browser are left as they are.
import { epley, fit, t95, generate, scan, verdict, trendAt } from "../fitness/analysis.js";

const out = document.getElementById("out"), tests = [];
const test = (name, fn) => tests.push([name, fn]);
const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) };
const ok = (v, msg) => { if (!v) throw new Error(msg) };
const near = (a, b, tol, msg) => { if (Math.abs(a - b) > tol) throw new Error(`${msg}: expected ${b} ± ${tol}, got ${a}`) };
const wait = (cond, ms = 8000) => new Promise((res, rej) => { const t0 = Date.now(); (function poll() { let v; try { v = cond() } catch (e) {} if (v) return res(v); if (Date.now() - t0 > ms) return rej(new Error("Timed out waiting")); setTimeout(poll, 50) })() });

// Load a page in a hidden frame of the given width; resolves with the frame's window once its document has loaded.
function open(path, width = 1280, height = 900) {
  return new Promise((res, rej) => {
    const f = document.createElement("iframe");
    f.width = width; f.height = height; f.src = new URL(path, new URL("../", import.meta.url)).href;
    f.onload = () => res(f.contentWindow);
    f.onerror = rej;
    document.getElementById("frames").append(f);
  });
}
const noSideways = w => w.document.documentElement.scrollWidth <= w.innerWidth + 1;

// ---- statistics ----
test("Epley one-rep max: 100 kg for 10 reps is 133.3 kg, and 1 rep adds 1/30", () => {
  near(epley(100, 10), 133.333, 0.001, "100 × 10"); near(epley(90, 1), 93, 1e-9, "90 × 1");
});
test("Least squares recovers an exact line, with a zero-width interval", () => {
  const f = fit([0, 1, 2, 3, 4, 5].map(x => ({ x, y: 2 * x + 5 })));
  near(f.slope, 2, 1e-9, "slope"); near(f.intercept, 5, 1e-9, "intercept"); near(f.hi - f.lo, 0, 1e-9, "interval width");
});
test("Least squares matches a hand-computed example, interval included", () => {
  // x 1..5, y 2,4,5,4,5: slope 0.6, intercept 2.2, SSE 2.4, se = sqrt(2.4/3/10) = 0.2828, t(3) = 3.182
  const f = fit([[1, 2], [2, 4], [3, 5], [4, 4], [5, 5]].map(([x, y]) => ({ x, y })));
  near(f.slope, 0.6, 1e-9, "slope"); near(f.intercept, 2.2, 1e-9, "intercept"); near(f.se, 0.28284, 1e-4, "standard error");
  near(f.lo, 0.6 - 3.182 * 0.28284, 1e-3, "lower bound"); near(f.hi, 0.6 + 3.182 * 0.28284, 1e-3, "upper bound");
});
test("Student's t critical values and the verdict rule", () => {
  eq(t95(1), 12.706, "df 1"); eq(t95(10), 2.228, "df 10"); eq(t95(200), 1.96, "large df");
  eq(verdict({ lo: 0.1, hi: 1 }), "improving", "all above 0"); eq(verdict({ lo: -0.1, hi: 1 }), "plateau", "contains 0");
  eq(verdict({ lo: -1, hi: -0.1 }), "declining", "all below 0"); eq(verdict(null), "unknown", "no fit");
  eq(fit([{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }]), null, "fewer than 4 points");
});
test("The generator is deterministic: two sessions a week for 40 weeks, weights on 2.5 kg steps", () => {
  const a = generate("bench"), b = generate("bench");
  eq(JSON.stringify(a), JSON.stringify(b), "same data twice"); eq(a.length, 80, "sessions");
  ok(a.every(s => s.reps >= 3 && s.reps <= 8 && Math.abs(s.weight / 2.5 - Math.round(s.weight / 2.5)) < 1e-9), "reps 3–8, 2.5 kg steps");
});
test("Bench press, 10-week window: plateau at week 22 is flagged at week 25 with no false alarms", () => {
  const s = scan("bench", 10);
  eq(s.truth, 22, "true plateau"); eq(s.detected, 25, "detected"); eq(s.lag, 3, "delay"); eq(s.falseAlarms, 0, "false alarms");
});
test("Short windows react faster but raise more false alarms than long ones", () => {
  const short = scan("bench", 4), long = scan("bench", 12);
  ok(short.lag < long.lag, `delay ${short.lag} should be under ${long.lag}`);
  ok(short.falseAlarms > long.falseAlarms, `false alarms ${short.falseAlarms} should exceed ${long.falseAlarms}`);
});
test("Squat never plateaus: nothing is 'detected', and a 12-week window still says improving at week 40", () => {
  const s = scan("squat", 12);
  eq(s.truth, null, "truth"); eq(s.detected, null, "detected"); eq(s.lag, null, "delay"); eq(s.falseAlarms, 0, "false alarms");
  eq(trendAt(s.sessions, 40, 12).status, "improving", "week 40");
});

// ---- pages ----
const PAGES = [["", "overview"], ["afterword/", "afterword"], ["fitness/", "fitness"], ["profile/", "profile"], ["case-study/", ""]];
for (const [path, tab] of PAGES) for (const width of [1280, 375]) {
  test(`${path || "overview"} at ${width}px: dashboard bar, the right tab marked, a way back to the portfolio, no sideways scrolling`, async () => {
    const w = await open(path, width);
    const d = w.document;
    await wait(() => d.querySelector("#dash nav a"));
    const cur = [...d.querySelectorAll('#dash [aria-current="page"]')];
    if (tab) { eq(cur.length, 1, "one current tab"); eq(new URL(cur[0].href).pathname, new URL(path, new URL("../", import.meta.url)).pathname, "current tab links to this page") }
    else eq(cur.length, 0, "no current tab on the case study");
    eq(d.querySelectorAll("#dash nav a").length, 4, "four tabs");
    const back = d.querySelector(".dash-back");
    ok(back && /\/AOfolio\/$/.test(new URL(back.href).pathname), "Portfolio link goes to /AOfolio/");
    eq(d.querySelectorAll("h1").length, 1, "one h1");
    if (path === "afterword/") await wait(() => d.querySelector("#view .h1, #view h1") && /Afterword/.test(d.title));
    else ok(d.title.includes("Alex Bashford"), "title names the builder");
    ok(noSideways(w), `page is ${d.documentElement.scrollWidth}px wide in a ${w.innerWidth}px window`);
  });
}

test("Every dashboard link resolves (no 404s) from every page", async () => {
  const seen = new Set(), bad = [];
  for (const [path] of PAGES) {
    const w = await open(path); await wait(() => w.document.querySelector("#dash nav a"));
    for (const a of w.document.querySelectorAll("a[href]")) {
      const u = new URL(a.href); if (u.origin !== location.origin || seen.has(u.pathname)) continue;
      seen.add(u.pathname);
      const r = await fetch(u.pathname, { method: "GET", cache: "no-store" });
      if (!r.ok) bad.push(`${u.pathname} (${r.status}) from ${path || "overview"}`);
    }
  }
  eq(bad.join(", "), "", "broken links");
  const base = new URL("../", import.meta.url).pathname;
  for (const p of ["", "afterword/", "fitness/", "profile/", "case-study/", "../AOfolio/", "../AOfolio/assets/images/Alex_Bashford_Placement_CV.docx"])
    ok(seen.has(new URL(p, location.origin + base).pathname), "checked a link to " + (p || "the overview"));
});

test("Afterword opens on Robin's fictional collection with no sign-in, and marks itself as a demo", async () => {
  const w = await open("afterword/");
  const d = w.document;
  await wait(() => /Demo: saved in this browser/.test(d.getElementById("sfoot").textContent));
  ok(d.querySelector(".demo-note") && /fictional/i.test(d.querySelector(".demo-note").textContent), "demo notice");
  ok(!d.querySelector('input[type="email"]'), "no email field");
  ok(!/sign in/i.test(d.getElementById("view").textContent), "no sign-in prompt");
  const csp = d.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  ok(/connect-src 'self'/.test(csp) && !/supabase/i.test(csp), "the page can't contact other servers");
});

test("Afterword direct links: a title page and a public profile open straight from the address", async () => {
  const w = await open("afterword/#t-d-game-lighthouse");
  await wait(() => /Hollow Lighthouse/i.test(w.document.querySelector("#view h1, #view .h1").textContent));
  const p = await open("afterword/#u/mara");
  await wait(() => /Mara/.test(p.document.getElementById("view").textContent) && p.document.querySelector("#view .mc, #view .card, #view img"));
  ok(!/stays private|never shared publicly/i.test(p.document.getElementById("view").textContent), "public profile hides private text");
});

test("Fitness settings come from the address, so a link or a refresh shows the same view", async () => {
  const w = await open("fitness/?lift=deadlift&window=8&week=30");
  const d = w.document;
  await wait(() => d.getElementById("readout").textContent.includes("Week 30"));
  eq(d.getElementById("lift").value, "deadlift", "lift"); eq(d.getElementById("win").value, "8", "window");
  ok(/Deadlift/.test(d.getElementById("capTitle").textContent), "chart title");
  ok(d.querySelectorAll("#chart circle").length === 80, "80 sessions drawn");
  ok(d.querySelectorAll("#table tbody tr").length === 80, "table view has every session");
});

test("An interval that includes zero reads “No clear trend over this window”, never 'plateau'", async () => {
  const w = await open("fitness/?lift=bench&window=10&week=30"); // slope +0.41, interval −0.05 to +0.86
  const d = w.document;
  await wait(() => d.getElementById("readout").textContent.includes("Week 30"));
  ok(/No clear trend over this window/.test(d.getElementById("readout").textContent), "readout: " + d.getElementById("readout").textContent);
  ok(!/plateau/i.test(d.getElementById("readout").textContent), "no 'plateau' verdict in the readout");
  ok(/No clear trend over this window/.test(d.getElementById("tiles").textContent), "week 40 tile");
  ok(/Synthetic data/.test(d.querySelector(".eyebrow").textContent), "synthetic label visible");
  ok(/Live Hevy import: later release/.test(d.body.textContent), "Hevy listed as planned");
});

test("Fitness chart works from the keyboard: arrow keys move the week and the readout follows", async () => {
  const w = await open("fitness/?lift=bench&window=10&week=40");
  const d = w.document, c = d.getElementById("chart");
  await wait(() => d.getElementById("readout").textContent.includes("Week 40"));
  c.focus(); c.dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  await wait(() => d.getElementById("readout").textContent.includes("Week 39"));
  c.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Home", bubbles: true }));
  await wait(() => d.getElementById("readout").textContent.includes("Week 10"));
  ok(new URLSearchParams(w.location.search).get("week") === "10", "address updated");
});

test("Profile reads the biography and projects from the portfolio, without listing the dashboard twice", async () => {
  const w = await open("profile/");
  const d = w.document;
  await wait(() => !d.getElementById("projects").hasAttribute("aria-busy"));
  ok(/UWE Bristol/.test(d.getElementById("bio").textContent), "biography");
  ok(!d.getElementById("bioSrc").hidden, "says where the biography comes from");
  const titles = [...d.querySelectorAll("#projects .proj b")].map(b => b.textContent);
  ok(titles.some(t => /Road Accident/i.test(t)), "Road Accident project listed: " + titles.join(" | "));
  ok(!titles.some(t => /Media Dashboard/i.test(t)), "dashboard not listed as another project");
  ok(/fictional and synthetic/i.test(d.getElementById("activity").parentElement.textContent), "demo activity labelled");
  ok(d.querySelector('a[href$="Alex_Bashford_Placement_CV.docx"]'), "CV link");
  for (const h of ["#projects", "#resume", "#contact"]) ok(d.querySelector(`a[href$="AOfolio/${h}"]`), "link to " + h);
});

// ---- run ----
let pass = 0;
for (const [name, fn] of tests) {
  const li = document.createElement("li");
  try { await fn(); li.className = "pass"; li.textContent = "✓ " + name; pass++ }
  catch (e) { li.className = "fail"; li.textContent = "✗ " + name + " — " + e.message }
  out.append(li);
}
document.getElementById("sum").textContent = `${pass} of ${tests.length} passed`;
document.title = `${pass === tests.length ? "PASS" : "FAIL"} ${pass}/${tests.length} · Dashboard tests`;
document.getElementById("frames").replaceChildren();
