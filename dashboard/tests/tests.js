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
// (the old profile/ address now leads to the portfolio: see its own test)
const PAGES = [["", "overview"], ["afterword/", "afterword"], ["fitness/", "fitness"], ["case-study/", ""]];
for (const [path, tab] of PAGES) for (const width of [1280, 375]) {
  test(`${path || "overview"} at ${width}px: dashboard bar, the right tab marked, a way back to the portfolio, no sideways scrolling`, async () => {
    const w = await open(path, width);
    const d = w.document;
    await wait(() => d.querySelector("#dash nav a"));
    const cur = [...d.querySelectorAll('#dash [aria-current="page"]')];
    if (tab) { eq(cur.length, 1, "one current tab"); eq(new URL(cur[0].href).pathname, new URL(path, new URL("../", import.meta.url)).pathname, "current tab links to this page") }
    else eq(cur.length, 0, "no current tab on " + path);
    const links = [...d.querySelectorAll("#dash nav a")];
    eq(links.map(a => a.textContent).join(" | "), "Overview | Afterword | Fitness | My Portfolio", "the bar's links");
    ok(/\/AOfolio\/$/.test(new URL(links[3].href).pathname), "My Portfolio goes to /AOfolio/");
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
  for (const p of ["", "afterword/", "fitness/", "case-study/", "../AOfolio/"])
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
  ok(/no clear trend/i.test(d.getElementById("tiles").textContent) && !/plateau/i.test(d.querySelector('#tiles [data-k="trend"]').textContent), "week 40 tile");
  ok(/Synthetic data/.test(d.querySelector(".eyebrow").textContent), "synthetic label visible");
  ok(/Checked for new workouts every week/.test(d.body.textContent) && !/later release/.test(d.body.textContent), "the weekly refresh is mentioned");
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
  // the importer checks these rows against a CSV and the live API before each weekly refresh
  const x = expected(await published(), "Pull Up (Weighted)", 6);
  ok(x.n >= 32, "at least the 32 sessions validated in December 2026");
  eq(d.querySelectorAll("#chart circle").length, x.n, "a point per session"); eq(d.querySelectorAll("#table tbody tr").length, x.n, "a table row per session");
  eq(stat(d, "n", "first", "last", "change", "max"), x.tiles, "sessions, first five, last five, the change between them, highest (added weight)");
  ok(d.getElementById("tiles").textContent.includes(x.maxDay), "highest first reached on " + x.maxDay);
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
  const tiles = () => stat(d, "n", "first", "last", "change", "max");
  const snap = await published(), leg = expected(snap, "Leg Extension (Machine)", 6), row = expected(snap, "Iso-Lateral Low Row", 6);
  eq(tiles(), leg.tiles, "leg extension × 6, the change is last five minus first five");
  eq(d.querySelector('#tiles [data-k="change"]').classList.contains("pos"), leg.change > 0, "only a rise reads as positive");
  const sel = d.getElementById("exSel"); sel.value = "Iso-Lateral Low Row"; sel.dispatchEvent(new w.Event("change"));
  await wait(() => new URLSearchParams(w.location.search).get("exercise") === "Iso-Lateral Low Row");
  const reps = d.getElementById("repSel"); if (reps.value !== "6") { reps.value = "6"; reps.dispatchEvent(new w.Event("change")) }
  await wait(() => d.querySelectorAll("#chart circle").length === row.n);
  eq(tiles(), row.tiles, "iso-lateral low row × 6");
  ok(d.title.startsWith("Iso-Lateral Low Row × 6 ·") && d.getElementById("h1").textContent === "Iso-Lateral Low Row × 6", "title follows the exercise: " + d.title);
  sel.value = "Pull Up"; sel.dispatchEvent(new w.Event("change"));
  await wait(() => d.getElementById("repWrap").hidden);
  ok(/reps$/.test(stat(d, "max")) && /reps?$/.test(stat(d, "change")), "bodyweight pull-ups compare reps");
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

test("Fitness opens on the Hevy explorer; the synthetic demo sits behind “How I tested the method”", async () => {
  const w = await open("fitness/");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length);
  eq(d.getElementById("exSel").value, "Pull Up (Weighted)", "explorer by default");
  ok(!d.querySelector('input[name="source"]'), "no data switch");
  ok(!/Synthetic data/.test([...d.querySelectorAll(".eyebrow .badge")].filter(b => !b.hidden).map(b => b.textContent).join()), "not labelled synthetic");
  const link = [...d.querySelectorAll("a")].find(a => a.textContent.trim() === "How I tested the method" && a.offsetParent);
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

// the explorer's summary figures by name: n, first, last, change, max, trend
const stat = (d, ...keys) => keys.map(k => d.querySelector(`#tiles .tile[data-k="${k}"] b`)?.textContent ?? "(missing " + k + ")").join(" | ");

// What the page should show for a series, worked out here straight from the published rows and not with the page's own
// code, so these tests still check the numbers after each weekly refresh of the data.
const published = async () => (await fetch(new URL("../fitness/hevy-snapshot.json", import.meta.url), { cache: "no-store" })).json();
const dayText = iso => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
function expected(snap, name, reps) {
  const e = snap.exercises.find(x => x.name === name), plus = e.type === "bodyweight_weighted" ? "+" : "";
  const rows = e.rows.filter(r => r[1] === reps && r[2] > 0).sort((a, b) => a[0] < b[0] ? -1 : 1), ys = rows.map(r => r[2]);
  const mid = a => { const s = [...a].sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2 }, show = v => String(Math.round(v * 100) / 100);
  const first = mid(ys.slice(0, 5)), last = mid(ys.slice(-5)), max = Math.max(...ys), c = last - first;
  return { n: ys.length, plus, max, count: v => ys.filter(y => y === v).length, levels: [...new Set(ys)].sort((a, b) => a - b), maxDay: dayText(rows[ys.indexOf(max)][0]), change: c,
    tiles: `${ys.length} | ${plus}${show(first)} kg | ${plus}${show(last)} kg | ${c > 0 ? "+" : c < 0 ? "−" : ""}${show(Math.abs(c))} kg | ${plus}${show(max)} kg` };
}

// ---- the portfolio as a CV landing page ----
const portfolioDoc = async () => new DOMParser().parseFromString(await (await fetch(new URL("../../AOfolio/", import.meta.url), { cache: "no-store" })).text(), "text/html");

test("Portfolio: the main cards are Road Accident Analysis, Hevy Exercise Explorer, Afterword and Riftlog, each saying what it is, the result, my part and what opens", async () => {
  const doc = await portfolioDoc();
  const main = [...doc.querySelectorAll(".project-main .card")];
  eq(main.map(c => c.querySelector(".card-title").textContent.trim()).join(" | "), "Road Accident Analysis | Hevy Exercise Explorer | Afterword | Riftlog", "main cards in order");
  for (const c of main.slice(0, 3)) ok(c.querySelector(".card-what") && /^Result:/.test(c.querySelector(".card-result").textContent) && /^My part:/.test(c.querySelector(".card-role").textContent) && /^Opens:/.test(c.querySelector(".card-opens").textContent.trim()) && c.querySelector("a.state-layer").getAttribute("aria-label").length > 20, "what, result, my part, opens and a named link: " + c.querySelector(".card-title").textContent);
  const [road, hevy, aw] = main;
  ok(/about 85% accurate but missed every severe accident/.test(road.textContent) && /64\.6% of them, with 61\.2% accuracy overall/.test(road.textContent), "Road Accident: 85% accuracy with no severe cases found, then 64.6% severe recall and 61.2% accuracy");
  ok(/team project/.test(road.textContent) && /our first model/.test(road.textContent), "a team result, kept apart from my part");
  eq(road.querySelector("a.state-layer").getAttribute("href"), "../Roadaccidents/road-accident.html", "opens the case study");
  const snap = await (await fetch(new URL("../fitness/hevy-snapshot.json", import.meta.url))).json();
  const rows = snap.exercises.flatMap(e => e.rows), workouts = +hevy.querySelector('[data-hv="workouts"]').textContent.replace(",", ""), figures = `${workouts.toLocaleString("en-GB")} workouts turned into ${rows.length.toLocaleString("en-GB")} comparable results across ${snap.exercises.length} exercises`;
  const notes = new DOMParser().parseFromString(await (await fetch(new URL("../fitness/", import.meta.url), { cache: "no-store" })).text(), "text/html");
  ok(workouts >= new Set(rows.map(r => r[0])).size && notes.querySelector(".counts").textContent.includes(`${workouts.toLocaleString("en-GB")} workouts and`), "at least one workout per published date, and the same count in the explorer's notes");
  const over = new DOMParser().parseFromString(await (await fetch(new URL("../", import.meta.url), { cache: "no-store" })).text(), "text/html");
  ok(hevy.textContent.includes(figures) && over.querySelector("main").textContent.includes(figures), "Hevy figures on the card and the overview match the published data: " + figures);
  ok([hevy, aw].every(c => /Coded with an AI assistant/.test(c.querySelector(".card-role").textContent)) && /An AI assistant wrote much of the code/.test(over.querySelector(".lead").textContent), "the AI assistant is stated on both cards and the overview");
  eq(hevy.querySelector("a.state-layer").getAttribute("href"), "../dashboard/fitness/", "Hevy opens the explorer's home page");
  eq(hevy.querySelector("img").getAttribute("src"), "./assets/images/hevy-pullup-6.svg", "Hevy card chart");
  eq(aw.querySelector("a.state-layer").getAttribute("href"), "../dashboard/afterword/", "Afterword opens the journal demo");
  for (const c of main) eq(c.querySelectorAll("a").length, 1, "one link per card, to the project's home page: " + c.querySelector(".card-title").textContent);
  const earlier = [...doc.querySelectorAll(".project-list-sm .card-title")].map(t => t.textContent.trim());
  eq(earlier.length, 3, "three earlier web projects: " + earlier.join(" | "));
  ok(/Earlier web projects/.test(doc.getElementById("earlier-heading").textContent), "earlier projects labelled");
  const rift = main[3], demo = rift.querySelector("a.btn"), demoUrl = new URL(demo.getAttribute("href"), new URL("../../AOfolio/", import.meta.url));
  ok(rift.querySelector(".card-what") && /^Result:/.test(rift.querySelector(".card-result").textContent) && /^My part:.*Coded with an AI assistant/.test(rift.querySelector(".card-role").textContent), "Riftlog: what, result and my part");
  ok(demo.textContent.trim() === "Try the demo" && /\/riftlog-demo\/$/.test(demoUrl.pathname), "Riftlog: the button opens /riftlog-demo/, with the slash at the end");
  eq(rift.querySelector(".card-demo-note").textContent, "Demo uses made-up games", "Riftlog: the note beside the button");
  const demoPage = await (await fetch(demoUrl, { cache: "no-store" })).text();
  ok(/<title>Riftlog · Demo<\/title>/.test(demoPage), "Riftlog: the demo page is there");
  for (const [, f] of demoPage.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) ok((await fetch(new URL(f, demoUrl))).ok, "Riftlog demo file exists: " + f);
  ok(!/github\.com\/Kinggtemp\/riftlog/i.test(doc.documentElement.innerHTML + demoPage), "Riftlog: no link to the private repository");
  eq(aw.querySelector("img").getAttribute("src"), "./assets/images/afterword-journal-games.jpg", "Afterword card shows my own journal");
  ok(/my own Afterword journal/i.test(aw.querySelector("img").alt) && /fictional titles and covers/.test(aw.querySelector(".card-opens").textContent), "card says the picture is my journal and the demo is fictional");
  for (const src of ["hevy-pullup-6.svg", "afterword-journal-games.jpg", "afterword-journal-grid.jpg"]) ok((await fetch(new URL("../../AOfolio/assets/images/" + src, import.meta.url))).ok, src + " exists");
});

test("Portfolio: figures marked for the weekly refresh stay inside their sentence", async () => {
  const w = await open("../AOfolio/", 1280, 900), marked = [...w.document.querySelectorAll("[data-hv]")];
  ok(marked.length >= 3 && marked.every(s => w.getComputedStyle(s).display === "inline"), "each figure runs on in its line");
});

test("Portfolio card → the explorer's home page shows the card's example: Pull Up (Weighted) × 6, with the same sessions and weights", async () => {
  const w = await open("fitness/");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length);
  eq(d.getElementById("exSel").value + " × " + d.getElementById("repSel").value, "Pull Up (Weighted) × 6", "exercise and reps");
  const x = expected(await published(), "Pull Up (Weighted)", 6);
  eq(stat(d, "n", "first", "last", "change", "max"), x.tiles, "summary");
  const ys = [...d.querySelectorAll("#table tbody tr td:nth-child(3)")].map(td => td.textContent);
  for (const v of x.levels) eq(ys.filter(t => t.startsWith(`+${v} kg`)).length, x.count(v), `sessions at +${v} kg in the table`);
  const img = (await portfolioDoc()).querySelector('img[src$="hevy-pullup-6.svg"]'), svg = await (await fetch(new URL("../../AOfolio/assets/images/hevy-pullup-6.svg", import.meta.url), { cache: "no-store" })).text();
  ok(img.alt.includes(`${x.n} sessions`) && svg.includes(`${x.n} sessions`) && (svg.match(/<circle/g) || []).length === x.n, "the card's chart and its description show the same sessions: " + img.alt);
});

for (const width of [1280, 375]) test(`Road Accident page at ${width}px: the bar with every section link stays at the top, and a section link lands below it`, async () => {
  const w = await open("../Roadaccidents/road-accident.html", width, 800);
  const d = w.document;
  await wait(() => d.querySelector(".site-header nav a"));
  d.documentElement.style.scrollBehavior = "auto";
  const bar = d.querySelector(".site-header"), nav = bar.querySelector("nav");
  eq([...nav.querySelectorAll("a")].map(a => a.getAttribute("href")).join(" "), "#overview #contribution #findings #model #documents", "section links");
  ok(nav.getBoundingClientRect().height > 0 && nav.scrollWidth <= nav.clientWidth + 1, "every section link shows");
  w.location.hash = "findings";
  await wait(() => w.scrollY > 300);
  await new Promise(r => setTimeout(r, 100));
  eq(Math.round(bar.getBoundingClientRect().top), 0, "bar at the top after scrolling");
  ok(d.getElementById("findings").getBoundingClientRect().top >= bar.getBoundingClientRect().bottom, "the section starts below the bar");
  ok(noSideways(w), "no sideways scrolling");
});

test("First person: pages say My Portfolio and never call Alex by name in link labels", async () => {
  const pages = ["../../AOfolio/", "../", "../fitness/", "../case-study/", "../profile/", "../../Roadaccidents/road-accident.html"];
  for (const p of pages) {
    const html = await (await fetch(new URL(p, import.meta.url), { cache: "no-store" })).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    ok(!/Alex[’']s portfolio|Email Alex|Back to Alex/i.test(html), "no third-person link wording on " + p);
    if (p !== "../../AOfolio/") ok([...doc.querySelectorAll("a")].some(a => /My Portfolio/.test(a.textContent) && /\/AOfolio\/(index\.html)?$/.test(new URL(a.getAttribute("href"), new URL(p, import.meta.url)).pathname)), "a My Portfolio link to /AOfolio/ on " + p);
  }
});

test("Portfolio: contact is an email link to the Work address, with LinkedIn as a second option; no form without a destination", async () => {
  const doc = await portfolioDoc();
  ok(!doc.querySelector("form"), "no form");
  const email = [...doc.querySelectorAll("a")].find(a => a.textContent.trim() === "Email me");
  ok(email, "Email me link");
  const work = [...doc.querySelectorAll("a[href^='mailto:']")].find(a => /Work:/.test(a.textContent));
  eq(new URL(email.href).pathname, new URL(work.href).pathname, "same address as the one labelled Work");
  eq(new URL(email.href).pathname, "alexoliver1807@hotmail.com", "email destination");
  ok([...doc.querySelectorAll(".contact-actions a")].some(a => /linkedin\.com\/in\//.test(a.href) && /LinkedIn/.test(a.textContent)), "LinkedIn as the second option");
  for (const a of doc.querySelectorAll(".social-item")) ok(a.getAttribute("aria-label"), "icon link has a name: " + a.href);
  ok(doc.querySelector('a[href="./assets/images/Alex_Bashford_Placement_CV.docx"][download]'), "CV download");
  ok((await fetch(new URL("../../AOfolio/assets/images/Alex_Bashford_Placement_CV.docx", import.meta.url))).ok, "CV file exists");
  const pdf = doc.querySelector('a[href="./assets/images/Alex_Bashford_Placement_CV.pdf"][download]');
  ok(pdf && /PDF/.test(pdf.textContent), "PDF CV download");
  const r = await fetch(new URL("../../AOfolio/assets/images/Alex_Bashford_Placement_CV.pdf", import.meta.url));
  ok(r.ok && (await r.text()).startsWith("%PDF"), "PDF CV file exists");
  ok(!doc.querySelector('.hero a[href="#projects"]'), "no View projects button in the introduction");
});

test("Portfolio #projects, #resume and #contact open their tabs", async () => {
  for (const [hash, tab] of [["#projects", "project"], ["#resume", "resume"], ["#contact", "contact"]]) {
    const w = await open("../AOfolio/" + hash, 375, 800);
    await wait(() => w.document.querySelector(`[data-tab-content="${tab}"].active`));
  }
});

test("The old profile address leads to the portfolio, keeping #contact, with a link that works without scripts", async () => {
  const w = await open("profile/#contact");
  await wait(() => /\/AOfolio\/$/.test(w.location.pathname));
  eq(w.location.hash, "#contact", "section kept");
  await wait(() => w.document.querySelector('[data-tab-content="contact"].active'));
  const doc = new DOMParser().parseFromString(await (await fetch(new URL("../profile/", import.meta.url), { cache: "no-store" })).text(), "text/html");
  eq(doc.querySelector("main a").getAttribute("href"), "../../AOfolio/", "fallback link");
  ok(/url=\.\.\/\.\.\/AOfolio\//.test(doc.querySelector('meta[http-equiv="refresh"]').content), "refresh fallback");
  ok(!/UWE Bristol/.test(doc.body.textContent), "no second copy of the biography");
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

test("Explorer: one real finding in the side panel, the snapshot date, and the counts the notes explain match the snapshot", async () => {
  const snap = await (await fetch(new URL("../fitness/hevy-snapshot.json", import.meta.url), { cache: "no-store" })).json();
  const w = await open("fitness/");
  const d = w.document;
  await wait(() => !d.getElementById("finding").hidden && d.querySelectorAll("#chart circle").length);
  const x = expected(snap, "Pull Up (Weighted)", 6);
  eq(d.getElementById("findingTitle").textContent, `Pull Up (Weighted) × 6: +${x.max} kg in ${x.count(x.max)} of ${x.n} sessions`, "finding headline");
  const each = x.levels.length <= 3 ? x.levels.map(v => `+${v} kg in ${x.count(v)} session${x.count(v) === 1 ? "" : "s"}`) : [`between +${x.levels[0]} kg and +${x.max} kg`];
  ok(each.every(t => d.getElementById("findingText").textContent.includes(t)) && /added on top of my body weight/.test(d.getElementById("findingText").textContent), "finding text");
  ok(d.getElementById("finding").closest(".fx-side") && d.getElementById("tiles").compareDocumentPosition(d.getElementById("finding")) & Node.DOCUMENT_POSITION_FOLLOWING, "finding sits in the side panel, after the summary");
  ok(/not a measure of underlying strength/.test(d.getElementById("findingNote").textContent), "no strength claim");
  ok(d.getElementById("findingShow").hidden, "no 'show this chart' button while it is showing");
  ok(d.getElementById("hvSnap").textContent.includes(dayText(snap.downloaded)) && /snapshot/.test(d.querySelector(".badge.live").textContent), "snapshot date at the top");
  const notes = d.querySelector(".counts").textContent, rows = snap.exercises.reduce((n, e) => n + e.rows.length, 0);
  ok(notes.includes(`${snap.exercises.length} published exercises`) && notes.includes(rows.toLocaleString("en-GB") + " rows"), "notes match the snapshot: " + snap.exercises.length + " exercises, " + rows + " rows");
  ok(/second Hevy endpoint/.test(d.body.textContent) && /checks my summarising code/.test(d.body.textContent) && !/CSV export of the same log/.test(d.body.textContent), "honest about what the CSV check covers");
  ok(d.querySelector('.hvnote a[href="https://github.com/Kinggtemp/hevy-explorer"]'), "importer code linked");
  const ov = await (await fetch(new URL("../", import.meta.url), { cache: "no-store" })).text();
  ok(!/nothing else/.test(ov) && /no notes or ids/.test(ov), "overview footer describes what is published");
  ok(/<title>Exercise explorer · Alex Bashford<\/title>/.test(await (await fetch(new URL("../fitness/", import.meta.url), { cache: "no-store" })).text()), "neutral static title for link previews");
});

test("Explorer history: a new exercise adds a Back step; Back, Forward and Refresh keep exercise, reps, window and week", async () => {
  const w = await open("fitness/?exercise=" + encodeURIComponent("Leg Extension (Machine)") + "&reps=6&window=6&week=40", 375);
  const d = () => w.document;
  await wait(() => d().getElementById("readout").textContent.includes("–40 ("));
  eq(d().getElementById("win").value, "6", "window from the address");
  const sel = d().getElementById("exSel"); sel.value = "Iso-Lateral Low Row"; sel.dispatchEvent(new w.Event("change"));
  await wait(() => new URLSearchParams(w.location.search).get("exercise") === "Iso-Lateral Low Row");
  ok(!d().getElementById("findingShow").hidden, "a way back to the finding's chart");
  w.history.back();
  await wait(() => d().getElementById("exSel").value === "Leg Extension (Machine)" && d().getElementById("readout").textContent.includes("–40 ("));
  eq([...d().querySelectorAll("#tiles .tile b")][0].textContent, String(expected(await published(), "Leg Extension (Machine)", 6).n), "leg extension again after Back");
  w.history.forward();
  await wait(() => d().getElementById("exSel").value === "Iso-Lateral Low Row" && d().querySelectorAll("#chart circle").length > 50);
  const before = w.location.search; w.location.reload();
  await wait(() => w.document.readyState === "complete" && w.document.getElementById("exSel")?.value === "Iso-Lateral Low Row" && w.document.querySelectorAll("#chart circle").length > 50);
  eq(w.location.search, before, "refresh keeps the address");
  ok(noSideways(w), "no sideways scrolling at 375px");
});

test("Explorer units: weighted, bodyweight, timed, distance and a sparse series each read correctly", async () => {
  const w = await open("fitness/");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length);
  const pick = async name => { const s = d.getElementById("exSel"); s.value = name; s.dispatchEvent(new w.Event("change")); await wait(() => d.title.startsWith(name + " ·") || d.title.startsWith(name + " × ")); return [...d.querySelectorAll("#tiles .tile b")].map(b => b.textContent) };
  ok((await pick("Leg Extension (Machine)"))[4].endsWith(" kg") && !d.getElementById("repWrap").hidden, "weighted: kg with a rep picker");
  ok((await pick("Pull Up"))[4].endsWith(" reps") && d.getElementById("repWrap").hidden, "bodyweight: reps, no rep picker");
  ok(/ (s|min)$/.test((await pick("Dead Hang"))[4]), "timed: seconds or minutes");
  ok((await pick("Treadmill"))[4].endsWith(" km"), "distance: km");
  const once = (await published()).exercises.find(e => e.chart === "weight" && e.sessions === 1);   // an exercise logged on one day only
  const sparse = await pick(once.name);
  eq(sparse[0], "1", "one session"); eq(sparse[5], "—", "no trend tile value"); eq(sparse[3], "0 kg", "one session: no change");
  ok(/no trend/.test(d.getElementById("tiles").textContent) && /fewer than 4 sessions/.test(d.getElementById("readout").textContent), "says there is too little data, not a flat trend");
  ok(!/No clear trend/.test(d.getElementById("readout").textContent), "insufficient data is not reported as a measured flat trend");
});

test("Explorer layout: the summary reconciles, points can be inspected by pointer and keyboard, and the table matches the chart", async () => {
  const w = await open("fitness/?exercise=" + encodeURIComponent("Leg Extension (Machine)") + "&reps=6&window=6&week=40");
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length && d.body.dataset.snap === "ok");
  const snap = await published();
  ok(d.querySelector(".fx-meta").textContent.includes(`Exercise Explorer · ${snap.exercises.length} exercises`) && d.querySelector(".badge.live").textContent.includes("Hevy API snapshot · " + dayText(snap.downloaded)), "compact header: name, exercise count, snapshot date");
  eq(d.querySelectorAll("#tiles .tile").length, 6, "six summary figures in one strip");
  const kg = k => parseFloat(stat(d, k));
  eq(kg("last") - kg("first"), kg("change"), "change = latest five minus first five");
  eq(d.getElementById("tableCount").textContent, `· ${expected(snap, "Leg Extension (Machine)", 6).n} sessions`, "table says how many sessions it holds");
  eq(d.querySelectorAll("#table tbody tr").length, d.querySelectorAll("#chart circle").length, "a table row for every point");
  const ro = d.getElementById("readout").textContent;
  ok(/fewer than 4 sessions/.test(ro) && /Not enough data/.test(ro) && !/No clear trend/.test(ro), "too few sessions reads 'Not enough data', never 'No clear trend': " + ro);
  ok(/kg/.test(d.querySelector("#chart .ylab").textContent), "y axis labelled with its unit");
  // pointer: hover the first point
  const c = d.getElementById("chart"), r = c.getBoundingClientRect(), k = c._X, f = r.width / k.W, [px, py] = k.pts[0];
  c.dispatchEvent(new w.PointerEvent("pointermove", { clientX: r.left + px * f, clientY: r.top + py * f, bubbles: true }));
  const tip = d.getElementById("tip"), first = d.querySelector("#table tbody tr td");
  ok(!tip.hidden && tip.textContent.includes(first.textContent) && / kg × 6/.test(tip.textContent), "hovering a point shows its date and value: " + tip.textContent);
  ok(d.querySelector("#chart circle.hot"), "the point is highlighted");
  c.dispatchEvent(new w.PointerEvent("pointerleave"));
  ok(tip.hidden, "tooltip hides when the pointer leaves");
  // keyboard: End goes to the last week, which has a session
  c.focus(); c.dispatchEvent(new w.KeyboardEvent("keydown", { key: "End", bubbles: true }));
  const rows = d.querySelectorAll("#table tbody tr"), lastDate = rows[rows.length - 1].querySelector("td").textContent;
  ok(!tip.hidden && tip.textContent.includes(lastDate), "the keyboard shows the last session of the week: " + tip.textContent);
  c.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  ok(tip.hidden, "Escape hides it");
  ok([...d.querySelectorAll("#chart rect.wk")].every(x => /improving|plateau|declining/.test(x.getAttribute("class"))), "weekly verdicts use the three status colours");
  ok(d.querySelector("details#method") && !d.querySelector("details#method").open && d.querySelector(".hvnote").tagName === "DETAILS", "the method sits in expandable sections");
  // the trend's session count matches the table rows inside its window
  const p = await open("fitness/?exercise=Pull+Up+%28Weighted%29&reps=6&window=8&week=31");
  const pd = p.document;
  await wait(() => pd.getElementById("readout").textContent.includes("Week 31"));
  const m = pd.getElementById("readout").textContent.match(/weeks (\d+)–(\d+).*?, (\d+) sessions:/);
  ok(m, "the readout says how many sessions the trend uses: " + pd.getElementById("readout").textContent);
  const inWin = [...pd.querySelectorAll("#table tbody tr td.c-wk")].filter(td => +td.textContent >= +m[1] && +td.textContent <= +m[2]).length;
  eq(+m[3], inWin, "sessions in the trend window = table rows in those weeks");
});

for (const width of [1280, 375]) test(`Explorer at ${width}px: ${width > 980 ? "the side panel sits beside the chart" : "controls and figures stack above the chart, the finding below it"}`, async () => {
  const w = await open("fitness/", width);
  const d = w.document;
  await wait(() => d.querySelectorAll("#chart circle").length && !d.getElementById("finding").hidden);
  const box = id => d.getElementById(id).getBoundingClientRect();
  if (width > 980) {
    ok(box("ctrls").right <= box("chart").left && Math.abs(box("ctrls").top - d.querySelector(".fx-main .panel").getBoundingClientRect().top) < 40, "controls in a column to the left of the chart");
    ok(box("tiles").top > box("ctrls").top && box("finding").top > box("tiles").top && box("finding").right <= box("chart").left, "figures, then the finding, in the same column");
  } else {
    ok(box("ctrls").bottom <= box("tiles").top + 1 && box("tiles").bottom <= box("chart").top && box("chart").bottom <= box("finding").top, "controls, figures, chart, then the finding");
  }
  ok(noSideways(w), "no sideways scrolling");
});

for (const width of [1280, 375]) test(`Overview at ${width}px: ${width > 860 ? "intro beside two page previews, module sections alternate sides" : "one column, each module's picture above its text"}`, async () => {
  const w = await open("", width);
  const d = w.document;
  await wait(() => d.querySelector("#dash nav a"));
  for (const img of d.querySelectorAll(".ov img")) ok((await fetch(img.src, { cache: "no-store" })).ok, img.getAttribute("src") + " exists");
  eq(d.querySelector("h1").textContent, "My media dashboard", "heading");
  const r = el => el.getBoundingClientRect();
  const [aw, hv] = d.querySelectorAll(".ov-feat");
  eq([aw, hv].map(f => f.querySelector("h2").textContent).join(" | "), "Afterword | Hevy Exercise Explorer", "one section per module");
  ok([...d.querySelectorAll(".ov img")].filter(i => /afterword/.test(i.src)).every(i => /afterword-journal-/.test(i.src)), "Afterword pictures are of my own journal");
  ok(/my own journal/.test(aw.querySelector(".ov-note").textContent) && /fictional titles/.test(aw.querySelector(".ov-note").textContent) && /cover art/.test(aw.querySelector(".ov-note").textContent), "note explains the pictures and why the demo is fictional");
  ok(/afterword\/$/.test(aw.querySelector(".ov-shot").getAttribute("href")) && hv.querySelector(".ov-shot").getAttribute("href") === "fitness/", "each picture leads to its module");
  const last = [...d.querySelectorAll("main a")].pop();
  ok(last.textContent === "Back to portfolio" && last.getAttribute("href") === "../AOfolio/" && !/planned/i.test(d.querySelector("main").textContent), "ends with the way back to the portfolio, and no list of plans");
  ok([...d.querySelectorAll(".ov-shot, .ov-stack")].every(e => e.getAttribute("aria-hidden") === "true") && [...d.querySelectorAll(".ov-shot")].every(a => a.tabIndex === -1), "pictures are decorative and skipped by the keyboard");
  if (width > 860) {
    ok(r(d.querySelector(".ov-stack")).left >= r(d.querySelector("h1")).right - 1 && getComputedStyle(d.querySelector(".ov-stack")).display !== "none", "two previews beside the intro");
    ok(r(aw.querySelector(".ov-shot")).right <= r(aw.querySelector(".ov-copy")).left && r(hv.querySelector(".ov-copy")).right <= r(hv.querySelector(".ov-shot")).left, "Afterword picture on the left, explorer picture on the right");
  } else {
    eq(getComputedStyle(d.querySelector(".ov-stack")).display, "none", "intro previews left out on a phone");
    ok([aw, hv].every(f => r(f.querySelector(".ov-shot")).bottom <= r(f.querySelector(".ov-copy")).top), "pictures above their text");
  }
  ok(noSideways(w), "no sideways scrolling");
});

test("Dashboard entrances lead to the real Hevy data: the bar's Fitness tab and both overview links", async () => {
  const w = await open("");
  await wait(() => w.document.querySelector("#dash nav a"));
  const fit = [...w.document.querySelectorAll("#dash nav a")].find(a => a.textContent === "Fitness");
  ok(/\/dashboard\/fitness\/$/.test(new URL(fit.href).pathname) && !new URL(fit.href).search, "bar links to fitness/");
  const links = [...w.document.querySelectorAll('main a[href^="fitness/"]')].map(a => a.getAttribute("href"));
  ok(links.filter(h => h === "fitness/").length >= 2 && links.every(h => h === "fitness/" || h === "fitness/?source=demo"), "overview links: " + links.join(", "));
  const f = await open("fitness/");
  await wait(() => f.document.querySelectorAll("#chart circle").length);
  ok(/Hevy API/.test(f.document.querySelector(".badge.live").textContent) && !f.document.querySelector(".badge.live").closest("[hidden]"), "real data label");
});

// ---- run ----// ---- run ----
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
