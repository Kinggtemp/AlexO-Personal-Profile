// Media dashboard tests: the fitness statistics, and every page loaded the way a visitor would load it, at phone and
// desktop widths. Open dashboard/tests/ from a local server or the live site. The tests only read the pages: the
// Afterword demo's saved changes in this browser are left as they are.
import { epley, fit, t95, generate, scan, verdict, trendAt, repCounts, defaultReps, seriesFrom, summary, median, scanSeries } from "../fitness/analysis.js";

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

test("Explorer series: one point per session at an exact rep count, x in weeks from the first session, bad rows dropped", () => {
  const ex = { name: "Row", chart: "weight", rows: [["2026-01-15", 8, 62.5, null, null], ["2026-01-01", 8, 60, null, null], ["2026-01-01", 6, 70, null, null],
    ["bad", 8, 70, null, null], ["2026-01-08", 8, null, null, null], ["2026-02-26", 8, 65, null, null], ["2026-02-26", 6, 72.5, null, null]] };
  eq(JSON.stringify(repCounts(ex)), "[[6,2],[8,3]]", "rep counts with sessions"); eq(defaultReps(ex), 8, "default: the rep count with most sessions");
  const h = seriesFrom(ex, 8);
  eq(h.sessions.map(s => s.date).join(), "2026-01-01,2026-01-15,2026-02-26", "kept and sorted");
  near(h.sessions[1].x, 2, 1e-9, "two weeks in"); eq(h.sessions[1].week, 3, "week number"); eq(h.total, 9, "weeks covered");
  eq(h.sessions[2].y, 65, "plotted value is the weight"); eq(h.start, "2026-01-01", "start date"); eq(h.unit, "kg", "unit");
  eq(seriesFrom({ chart: "weight", rows: [] }, 8).sessions.length, 0, "empty");
  const r = scanSeries(h.sessions, 4, h.total); eq(r.weeks.length, 6, "a verdict for weeks 4 to 9"); ok(r.weeks.every(w => w === null), "too few points for any trend");
});
test("Explorer series without weight: most reps, longest time, furthest distance", () => {
  const reps = seriesFrom({ chart: "reps", rows: [["2026-01-01", 8, null, null, null], ["2026-01-01", 12, null, null, null], ["2026-01-05", 10, null, null, null]] });
  eq(reps.sessions.map(s => s.y).join(), "12,10", "most reps per session"); eq(reps.unit, "reps", "unit reps");
  const hang = seriesFrom({ chart: "duration", rows: [["2026-01-01", null, null, 30, null], ["2026-01-08", null, null, 45, null]] });
  eq(hang.sessions.map(s => s.y).join(), "30,45", "seconds when every set is short"); eq(hang.unit, "s", "unit s");
  const walk = seriesFrom({ chart: "duration", rows: [["2026-01-01", null, null, 1800, null]] });
  eq(walk.unit, "min", "minutes for long sets"); eq(walk.sessions[0].y, 30, "1800 s is 30 min");
  const run = seriesFrom({ chart: "distance", rows: [["2026-01-01", null, null, 900, null], ["2026-01-08", null, null, 1500, 1.51]] });
  eq(run.sessions.length, 1, "sessions without a distance are left out"); eq(run.sessions[0].y, 1.51, "km");
});
test("Explorer summary: session count, first and last five medians, highest and the day it was first reached", () => {
  const ys = [40, 50, 45, 55, 50, 60, 60, 65, 60, 70, 65, 60];
  const m = summary(ys.map((y, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, y })));
  eq(m.n, 12, "sessions"); eq(m.early5, 50, "first five 40,50,45,55,50"); eq(m.late5, 65, "last five 70,65,60,65,60"); eq(m.max, 70, "highest");
  eq(m.maxDate, "2026-01-10", "first day at the highest"); eq(m.overlap, false, "no overlap with 12 sessions");
  eq(summary([{ date: "2026-01-01", y: 5 }, { date: "2026-01-02", y: 7 }]).overlap, true, "fewer than 10: the groups overlap");
  eq(median([4, 1, 3, 2]), 2.5, "median of an even list"); eq(summary([]), null, "nothing to summarise");
});

// ---- pages ----
// profile/ is the old profile page: no longer in the bar, but its address must keep working
const PAGES = [["", "overview"], ["afterword/", "afterword"], ["fitness/", "fitness"], ["profile/", ""], ["case-study/", ""]];
for (const [path, tab] of PAGES) for (const width of [1280, 375]) {
  test(`${path || "overview"} at ${width}px: dashboard bar, the right tab marked, a way back to the portfolio, no sideways scrolling`, async () => {
    const w = await open(path, width);
    const d = w.document;
    await wait(() => d.querySelector("#dash nav a"));
    const cur = [...d.querySelectorAll('#dash [aria-current="page"]')];
    if (tab) { eq(cur.length, 1, "one current tab"); eq(new URL(cur[0].href).pathname, new URL(path, new URL("../", import.meta.url)).pathname, "current tab links to this page") }
    else eq(cur.length, 0, "no current tab on " + path);
    const links = [...d.querySelectorAll("#dash nav a")];
    eq(links.map(a => a.textContent).join(" | "), "Overview | Afterword | Fitness | Alex’s portfolio", "the bar's links");
    ok(/\/AOfolio\/$/.test(new URL(links[3].href).pathname), "Alex's portfolio goes to /AOfolio/");
    ok(!/My profile/.test(d.getElementById("dash").textContent), "no My profile in the bar");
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
  for (const p of ["", "afterword/", "fitness/", "case-study/", "../AOfolio/", "../AOfolio/assets/images/Alex_Bashford_Placement_CV.docx"])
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
  ok(/Automatic refresh from Hevy: later release/.test(d.body.textContent), "automatic Hevy refresh listed as planned");
});

test("Hevy explorer: an older ?source=hevy link still opens the exercise and rep count, and the numbers match the validated results", async () => {
  const w = await open("fitness/?source=hevy&exercise=" + encodeURIComponent("Pull Up (Weighted)") + "&reps=6&window=8");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length);
  const q = new URLSearchParams(w.location.search);
  eq(q.get("exercise") + "|" + q.get("reps") + "|" + q.get("window"), "Pull Up (Weighted)|6|8", "settings kept in the address");
  eq(d.getElementById("h1").textContent, "Pull Up (Weighted) × 6", "heading names the exercise");
  ok(d.title.startsWith("Pull Up (Weighted) × 6 · Exercise explorer"), "tab title names the exercise: " + d.title);
  eq(d.getElementById("exSel").value, "Pull Up (Weighted)", "exercise picked"); eq(d.getElementById("repSel").value, "6", "reps picked");
  ok(!d.getElementById("repWrap").hidden && d.getElementById("liftWrap").hidden, "rep picker shown, lift picker hidden");
  // checked against the CSV export and the live API on 9 December 2026
  eq(d.querySelectorAll("#chart circle").length, 32, "32 sessions"); eq(d.querySelectorAll("#table tbody tr").length, 32, "a table row per session");
  const tiles = [...d.querySelectorAll("#tiles .tile b")].map(b => b.textContent);
  eq(tiles.slice(0, 4).join(" | "), "32 | +10 kg | +10 kg | +15 kg", "sessions, first five, last five, highest (added weight)");
  ok(/5 Oct 2026/.test(d.getElementById("tiles").textContent), "highest first reached on 5 October 2026");
  const note = d.querySelector(".hvnote");
  ok(!note.hidden && /left out/.test(note.textContent) && /exactly 6 reps/.test(note.textContent) && /on top of my body weight/.test(note.textContent), "explains how records became points");
  ok(d.querySelector('.hvnote a[href="https://github.com/Kinggtemp/hevy-explorer"]'), "links to the importer code");
  ok(/\d{4}/.test(d.getElementById("hvUpdated").textContent) && d.getElementById("hvUpdated").dateTime, "download date shown");
  ok(/Hevy API/.test(d.querySelector(".eyebrow").textContent) && !/Synthetic data/.test([...d.querySelectorAll(".eyebrow .badge")].filter(b => !b.hidden).map(b => b.textContent).join()), "labelled as my Hevy data");
  ok(noSideways(w), "no sideways scrolling");
});

test("Hevy explorer: the other two validated series, and changing the exercise updates the address", async () => {
  const w = await open("fitness/?exercise=" + encodeURIComponent("Leg Extension (Machine)") + "&reps=6");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length);
  const tiles = () => [...d.querySelectorAll("#tiles .tile b")].slice(0, 4).map(b => b.textContent).join(" | ");
  eq(tiles(), "23 | 50 kg | 60 kg | 65 kg", "leg extension × 6");
  const sel = d.getElementById("exSel"); sel.value = "Iso-Lateral Low Row"; sel.dispatchEvent(new w.Event("change"));
  await wait(() => new URLSearchParams(w.location.search).get("exercise") === "Iso-Lateral Low Row");
  const reps = d.getElementById("repSel"); if (reps.value !== "6") { reps.value = "6"; reps.dispatchEvent(new w.Event("change")) }
  await wait(() => d.querySelectorAll("#chart circle").length === 80);
  eq(tiles(), "80 | 55 kg | 55 kg | 60 kg", "iso-lateral low row × 6");
  ok(d.title.startsWith("Iso-Lateral Low Row × 6 ·") && d.getElementById("h1").textContent === "Iso-Lateral Low Row × 6", "title follows the exercise: " + d.title);
  sel.value = "Pull Up"; sel.dispatchEvent(new w.Event("change"));
  await wait(() => d.getElementById("repWrap").hidden);
  ok(/reps$/.test(d.querySelector("#tiles .tile:nth-child(4) b").textContent), "bodyweight pull-ups compare reps");
  ok(!new URLSearchParams(w.location.search).has("reps"), "no rep count in the address for a reps-only exercise");
  ok(d.title.startsWith("Pull Up · Exercise explorer"), "no rep count in the title either: " + d.title);
});

test("The published snapshot holds only the approved fields", async () => {
  const snap = await (await fetch(new URL("../fitness/hevy-snapshot.json", import.meta.url), { cache: "no-store" })).json();
  eq(Object.keys(snap).sort().join(), "columns,downloaded,exercises,rule,source,timezone,units", "top-level fields");
  eq(snap.columns.join(), "date,reps,weight_kg,duration_s,distance_km", "row columns");
  for (const e of snap.exercises) {
    eq(Object.keys(e).sort().join(), "chart,custom,name,rows,sessions,type,weight", "exercise fields for " + e.name);
    ok(e.rows.every(r => r.length === 5 && /^\d{4}-\d{2}-\d{2}$/.test(r[0])), "rows are date plus four numbers: " + e.name);
  }
});

test("Fitness opens on the Hevy explorer; the synthetic demo sits behind “See how I tested the method”", async () => {
  const w = await open("fitness/");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length);
  eq(d.getElementById("exSel").value, "Pull Up (Weighted)", "explorer by default");
  ok(!d.querySelector('input[name="source"]'), "no data switch");
  ok(!/Synthetic data/.test([...d.querySelectorAll(".eyebrow .badge")].filter(b => !b.hidden).map(b => b.textContent).join()), "not labelled synthetic");
  const link = [...d.querySelectorAll("a")].find(a => a.textContent.trim() === "See how I tested the method" && a.offsetParent);
  ok(link && link.getAttribute("href") === "?source=demo", "visible secondary link to the demo");
  ok(/known week/.test(link.parentElement.textContent) && /false alarms/.test(link.parentElement.textContent), "one sentence on what the known plateau lets you check");
  ok(new URLSearchParams(w.location.search).get("exercise") === "Pull Up (Weighted)", "address names the exercise");
});

test("The demo still opens from its own link and from older ?lift= links, with a way back", async () => {
  for (const path of ["fitness/?source=demo", "fitness/?lift=bench&window=10&week=30"]) {
    const w = await open(path);
    const d = w.document;
    await wait(() => d.querySelectorAll("#chart circle").length === 80);
    ok(/Synthetic data/.test(d.querySelector(".eyebrow .badge:not([hidden])").textContent), path + ": synthetic label visible");
    ok(!d.getElementById("liftWrap").hidden && d.getElementById("exWrap").hidden && d.querySelector(".hvnote").hidden, path + ": lift picker shown, explorer hidden");
    const back = d.querySelector(".back a"); ok(back && !back.closest("[hidden]") && back.getAttribute("href") === "./", path + ": link back to my training data");
    ok(/^How I tested the method/.test(d.title), path + ": title " + d.title);
    eq(new URLSearchParams(w.location.search).get("source"), "demo", path + ": address marks the demo");
  }
});

test("The portfolio's Hevy Exercise Explorer square opens the explorer directly, with its chart as the thumbnail", async () => {
  const html = await (await fetch(new URL("../../AOfolio/", import.meta.url), { cache: "no-store" })).text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const card = [...doc.querySelectorAll(".project-list .card")].find(c => /Hevy Exercise Explorer/.test(c.textContent));
  ok(card, "square present");
  eq(card.querySelector("a.state-layer").getAttribute("href"), "../dashboard/fitness/", "links to the explorer, the Fitness default");
  const img = card.querySelector("img"); eq(img.getAttribute("src"), "./assets/images/hevy-progress.svg", "thumbnail");
  ok((await fetch(new URL("../../AOfolio/assets/images/hevy-progress.svg", import.meta.url))).ok, "thumbnail exists");
  const titles = [...doc.querySelectorAll(".project-list .card-title")].map(t => t.textContent.trim());
  ok(/Road Accident/.test(titles[0]), "Road Accident stays first: " + titles.join(" | "));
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
