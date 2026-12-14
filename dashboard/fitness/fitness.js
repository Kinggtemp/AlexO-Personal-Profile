// Fitness page: draws the analysis from analysis.js, on either of two sources:
//   - the exercise explorer over my own training, from a Hevy API snapshot (default):
//     ?exercise=Pull%20Up%20(Weighted)&reps=6&window=8&week=30
//   - the synthetic demo that tests the method against a known plateau: ?source=demo&lift=bench&window=10&week=30
// Older links keep working: ?source=hevy&… opens the explorer, and ?lift=… without a source opens the demo.
// The settings live in the address, so a link or a refresh shows the same view. They replace the current history
// entry rather than adding one, so Back leaves the page instead of stepping through every slider position.
import { LIFTS, WEEKS, scan, trendAt, repCounts, defaultReps, seriesFrom, summary, scanSeries } from "./analysis.js";

const $ = id => document.getElementById(id);
const fmt = (n, d = 1) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(d);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ICON = { improving: "↗", plateau: "→", declining: "↘", unknown: "?" };
const WORD = { improving: "Improving", plateau: "No clear trend over this window", declining: "Declining", unknown: "Not enough data" };
const SHORT = { ...WORD, plateau: "No clear trend" };   // the same verdicts, for the summary and the table
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dstr = d => DAY.format(new Date(d));
const num = n => (Math.round(n * 100) / 100).toString();
const REPO = "https://github.com/Kinggtemp/hevy-explorer";
const DEFAULT_EXERCISE = "Pull Up (Weighted)";

const q = new URLSearchParams(location.search);
const src = q.get("source");
const S = { source: src === "demo" || (src !== "hevy" && q.has("lift")) ? "demo" : "hevy", lift: LIFTS[q.get("lift")] ? q.get("lift") : "bench",
  exercise: q.get("exercise"), reps: +q.get("reps") || null, pref: null, window: null, week: null };
S.pref = S.window = clamp(+q.get("window") || (S.source === "hevy" ? 8 : 10), 4, 12);
let wq = +q.get("week");             // the week from the address, used once
const FEATURE = { exercise: "Pull Up (Weighted)", reps: 6 };   // the finding shown above the controls
let R = null, SNAP = null, EX = null, H = null;
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))) }
const hevy = () => S.source === "hevy";

// ---- the exercise being explored ----
// what a value means, by what the exercise records
const added = () => !!EX && EX.type === "bodyweight_weighted";
const unit = () => hevy() ? H.unit : "kg";
function val(y) {
  const u = unit();
  if (u === "kg") return (added() ? "+" : "") + num(y) + " kg";
  if (u === "reps") return `${num(y)} ${y === 1 ? "rep" : "reps"}`;
  return `${num(y)} ${u}`;
}
const perWeek = () => `${unit()} a week`;
// a difference between two shown values, in the same unit: "+5 kg", "−2 reps", "0 kg"
function delta(c) {
  const a = Math.abs(c) < 1e-9 ? 0 : c, n = num(Math.abs(a)), u = unit();
  return (a > 0 ? "+" : a < 0 ? "−" : "") + (u === "reps" ? `${n} ${Math.abs(a) === 1 ? "rep" : "reps"}` : `${n} ${u}`);
}
// the y axis label: what the numbers are, in which unit
const yLabel = () => !hevy() ? "kg" : unit() === "kg" ? (added() ? "kg added" : "kg") : unit();
const BEST = { weight: "Highest", reps: "Most reps", duration: "Longest", distance: "Furthest" };
function what() {
  const c = EX.chart;
  if (c === "weight") return `${added() ? "Most added weight" : "Heaviest set"} at ${S.reps} reps`;
  if (c === "reps") return "Most reps in one set";
  if (c === "duration") return "Longest set";
  return "Longest distance";
}
function steps() {
  const c = EX.chart, name = `<b>${esc(EX.name)}</b>`;
  return [
    `Every workout downloaded from the official Hevy API by a <a href="${REPO}">read-only importer</a> (code and tests public).`,
    "Only sets Hevy marks “normal”: warm-up, drop and failure sets are left out.",
    c === "weight" ? `Only ${name} sets of exactly <b>${S.reps}</b> reps with ${added() ? "added weight" : "a weight"} logged.${added() ? " The weight is what I added on top of my body weight." : ""}`
      : c === "reps" ? `Every ${name} set. No weight is logged for it, so the reps are compared.`
      : `Every ${name} set${c === "distance" ? " with a distance logged" : ""}.`,
    `One point per session: the ${c === "weight" ? (added() ? "most added weight" : "heaviest") + " of those sets, in kg" : c === "reps" ? "most reps in one set" : c === "duration" ? "longest set, in " + (H.unit === "s" ? "seconds" : "minutes") : "longest distance, in km"}.`,
  ].map(t => `<li>${t}</li>`).join("");
}

// ---- the Hevy snapshot ----
async function loadSnapshot() {
  if (SNAP) return SNAP;
  const res = await fetch("hevy-snapshot.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const s = await res.json();
  if (!s || !Array.isArray(s.exercises) || !s.exercises.length) throw new Error("empty snapshot");
  SNAP = s;
  document.body.dataset.snap = "ok";
  fillExercises();
  finding();
  return SNAP;
}
const GROUPS = [["weight", "With weight: heaviest set at an exact rep count"], ["reps", "Bodyweight: most reps in a set"], ["duration", "Timed: longest set"], ["distance", "Cardio: longest distance"]];
function fillExercises() {
  $("exSel").innerHTML = GROUPS.map(([c, label]) => {
    const list = SNAP.exercises.filter(e => e.chart === c);
    return list.length ? `<optgroup label="${esc(label)}">${list.map(e => `<option value="${esc(e.name)}">${esc(e.name)} (${e.sessions} ${e.sessions === 1 ? "session" : "sessions"})</option>`).join("")}</optgroup>` : "";
  }).join("");
}
// One real result, worked out from the snapshot so it can't drift from the data: how many sessions reached each weight.
function finding() {
  const ex = SNAP.exercises.find(e => e.name === FEATURE.exercise), ss = ex ? seriesFrom(ex, FEATURE.reps).sessions : [];
  if (ss.length < 5) return;
  const plus = ex.type === "bodyweight_weighted" ? "+" : "", f = v => `${plus}${num(v)} kg`;
  const levels = [...new Set(ss.map(s => s.y))].sort((a, b) => a - b), max = levels[levels.length - 1];
  const at = v => ss.filter(s => s.y === v), top = at(max), last = ss[ss.length - 1];
  let tail = 0; for (let i = ss.length - 1; i >= 0 && ss[i].y === last.y; i--) tail++;
  $("findingTitle").textContent = `${ex.name} × ${FEATURE.reps}: ${f(max)} in ${top.length} of ${ss.length} sessions`;
  $("findingText").textContent = `From ${dstr(ss[0].date)} to ${dstr(last.date)}, my heaviest set of exactly ${FEATURE.reps} reps was ` +
    (levels.length <= 3 ? levels.map(v => `${f(v)} in ${at(v).length} ${at(v).length === 1 ? "session" : "sessions"}`).join(" and ") : `between ${f(levels[0])} and ${f(max)}`) + "." +
    (top.length > 1 ? ` Every ${f(max)} session came between ${dstr(top[0].date)} and ${dstr(top[top.length - 1].date)}` + (last.y < max ? `; the last ${tail === 1 ? "session was" : tail + " were"} at ${f(last.y)}.` : ".") : "") +
    (plus ? " Weights are added on top of my body weight." : "");
  $("finding").hidden = false;
}
const showingFeature = () => EX && EX.name === FEATURE.exercise && S.reps === FEATURE.reps;

// pick the exercise and rep count from S, falling back to a sensible choice
function choose() {
  EX = SNAP.exercises.find(e => e.name === S.exercise) || SNAP.exercises.find(e => e.name === DEFAULT_EXERCISE) || SNAP.exercises[0];
  S.exercise = EX.name; $("exSel").value = EX.name;
  const counts = repCounts(EX);
  if (EX.chart === "weight") { if (!counts.some(c => c[0] === S.reps)) S.reps = defaultReps(EX) } else S.reps = null;
  $("repSel").innerHTML = counts.map(([r, n]) => `<option value="${r}">${r} ${r === 1 ? "rep" : "reps"} (${n} ${n === 1 ? "session" : "sessions"})</option>`).join("");
  if (S.reps) $("repSel").value = String(S.reps);
  H = seriesFrom(EX, S.reps);
}
// the dates a week number covers (week 1 starts on the first session's day), kept within the series' own dates
const weekDates = w => { const t0 = Date.parse(H.start), end = Date.parse(H.sessions[H.sessions.length - 1].date);
  return [new Date(Math.max(t0, Math.min(end, t0 + (w - 1) * 6048e5))), new Date(Math.min(end, t0 + (w * 7 - 1) * 864e5))] };

function compute() {
  if (hevy()) {
    S.window = Math.min(S.pref, Math.max(4, H.total));
    R = scanSeries(H.sessions, S.window, H.total);
  } else { S.window = S.pref; R = scan(S.lift, S.window) }
  S.week = clamp(S.week ?? (wq || R.total), Math.min(S.window, R.total), R.total);
  wq = 0;
}
// A new exercise or rep count adds a history entry, so Back returns to the previous chart; moving the window or the
// week only updates the current entry.
function saveUrl(push = false) {
  const p = hevy() ? new URLSearchParams({ exercise: S.exercise, ...(S.reps ? { reps: S.reps } : {}), window: S.pref, week: S.week })
    : new URLSearchParams({ source: "demo", lift: S.lift, window: S.window, week: S.week });
  if ("?" + p === location.search) return;
  history[push ? "pushState" : "replaceState"](null, "", "?" + p + location.hash);
}

// ---- page text that depends on the source ----
function frame() {
  const h = hevy();
  document.body.classList.toggle("is-hevy", h);
  for (const el of document.querySelectorAll("[data-source]")) el.hidden = el.dataset.source !== S.source;
  $("liftWrap").hidden = h;
  if (h && EX) {
    $("repWrap").hidden = EX.chart !== "weight";
    // the heading and the browser tab name the selected exercise and rep count
    const title = EX.name + (S.reps ? ` × ${S.reps}` : "");
    $("h1").textContent = title;
    $("hvCount").textContent = `${SNAP.exercises.length} exercises`;
    document.title = `${title} · Exercise explorer · Alex Bashford`;
    $("capTitle").textContent = `${what()}: one point per session, in ${unit() === "s" ? "seconds" : unit() === "min" ? "minutes" : unit()}`;
    $("hvSteps").innerHTML = steps();
    $("hvUpdated").textContent = DAY.format(new Date(SNAP.downloaded)); $("hvUpdated").dateTime = SNAP.downloaded;
    $("hvSnap").textContent = " · " + DAY.format(new Date(SNAP.downloaded));
    $("findingShow").hidden = showingFeature();
    $("legendDot").textContent = "Session";
  } else if (h) {
    $("repWrap").hidden = true;
    $("h1").textContent = "Exercise explorer";
    document.title = "Exercise explorer · Alex Bashford";
  } else {
    $("h1").textContent = "Is this lifter still improving, or have they plateaued?";
    document.title = "How I tested the method: has the bench press plateaued? · Media dashboard · Alex Bashford";
    $("legendDot").textContent = "Session estimate";
  }
}

function tiles() {
  const last = R.weeks[R.weeks.length - 1];
  let t;
  if (hevy()) {
    // [key, value, label, class]; the change is the difference of the two medians shown beside it
    const m = summary(R.sessions), five = Math.min(5, m.n), chg = m.late5 - m.early5;
    t = [
      ["n", String(m.n), `${m.n === 1 ? "Session" : "Sessions"}, ${dstr(m.first)} to ${dstr(m.last)}`],
      ["first", val(m.early5), `First ${five === 1 ? "session" : five + " sessions"} (median)`],
      ["last", val(m.late5), `Latest ${five === 1 ? "session" : five + " sessions"} (median)`],
      ["change", delta(chg), m.overlap ? "Change between them (fewer than 10 sessions, so the two overlap)" : `Change, first ${five} to latest ${five}`, chg > 1e-9 ? "pos" : chg < -1e-9 ? "neg" : ""],
      ["max", val(m.max), `${BEST[EX.chart]}, first on ${dstr(m.maxDate)}`],
      last ? ["trend", fmt(last.slope, 2) + ` ${unit()}/wk`, `Trend, last ${S.window} weeks: ${SHORT[last.status].toLowerCase()}`, last.status]
        : ["trend", "—", `Fewer than 4 sessions in the last ${S.window} weeks, so no trend`, "unknown"],
    ];
  } else {
    const L = LIFTS[S.lift];
    t = [
      ["truth", R.truth ? "Week " + R.truth : "None", R.truth ? "True plateau starts (set by the generator)" : "This lift keeps improving all year"],
      R.truth ? ["found", R.detected ? "Week " + R.detected : "Not found", R.detected ? "Plateau flagged by the method" : "The method never flagged it"] : ["found", "—", "Nothing to find"],
      R.truth ? ["lag", R.lag != null ? R.lag + (R.lag === 1 ? " week" : " weeks") : "—", "Delay before it was flagged"] : ["lag", "—", "No delay to measure"],
      ["false", String(R.falseAlarms), R.falseAlarms === 1 ? "False alarm (week flagged while still improving)" : "False alarms (weeks flagged while still improving)"],
      ["trend", fmt(last.slope, 2) + " kg/wk", `Trend in week ${WEEKS}: ${SHORT[last.status].toLowerCase()}`, last.status],
    ];
    $("capTitle").textContent = L.name + ": estimated one-rep max per session (kg)";
  }
  $("tiles").innerHTML = t.map(([k, b, s, c]) => `<div class="tile${c ? " " + c : ""}" data-k="${k}"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("");
}

function readout() {
  const tr = trendAt(R.sessions, S.week, S.window);
  const when = hevy() ? (() => { const a = weekDates(tr ? tr.from : Math.max(1, S.week - S.window + 1))[0], b = weekDates(S.week)[1]; return ` (${dstr(a)} – ${dstr(b)})` })() : "";
  if (!tr) { $("readout").innerHTML = `${esc(`Weeks ${Math.max(1, S.week - S.window + 1)}–${S.week}${when}: fewer than 4 sessions, so no trend.`)}<span class="st unknown"><span aria-hidden="true">${ICON.unknown}</span>${WORD.unknown}</span>`; return }
  $("readout").innerHTML = `Week ${S.week}, trend over weeks ${tr.from}–${tr.week}${esc(when)}, ${tr.n} sessions: <b>${fmt(tr.slope, 2)} ${esc(perWeek())}</b> (95% interval ${fmt(tr.lo, 2)} to ${fmt(tr.hi, 2)})<span class="st ${tr.status}"><span aria-hidden="true">${ICON[tr.status]}</span>${WORD[tr.status]}</span>`;
}

// round numbers for the y axis: about five steps of 1, 2, 2.5 or 5 times a power of ten, never below zero
function ticks(lo, hi) {
  if (hi - lo < 1e-9) { const p = Math.max(Math.abs(hi) * 0.1, 1); lo -= p; hi += p }
  const raw = (hi - lo) / 5, pow = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * pow).find(s => s >= raw);
  const y0 = Math.max(0, Math.floor((lo - step * 0.4) / step) * step), y1 = Math.ceil((hi + step * 0.4) / step) * step;
  return { y0, y1, step };
}

function chart() {
  const T = Math.max(1, R.total), box = $("chart"), W = Math.max(300, Math.round(box.clientWidth || 800)), Hh = W < 560 ? 300 : 360;
  const m = { l: 44, r: 14, t: 28, b: 58 }, pw = W - m.l - m.r, ph = Hh - m.t - m.b;
  const ys = R.sessions.map(s => s.y), { y0, y1, step } = ticks(Math.min(...ys), Math.max(...ys));
  const X = x => m.l + (x / T) * pw, Y = y => m.t + (1 - (y - y0) / (y1 - y0)) * ph;
  let g = "";
  g += `<g class="grid">`; for (let y = y0; y <= y1 + 1e-9; y += step) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(y)}" y2="${Y(y)}"/>`; g += `</g>`;
  g += `<g class="axis">`;
  for (let y = y0; y <= y1 + 1e-9; y += step) g += `<text x="${m.l - 8}" y="${Y(y) + 4}" text-anchor="end">${num(y)}</text>`;
  g += `<text class="ylab" x="2" y="${m.t - 14}">${esc(yLabel())}</text>`;
  const xstep = [1, 2, 5, 10, 20, 26, 52, 104].find(s => T / s <= (W < 560 ? 5 : 9)) || 104;
  for (let w = 0; w <= T; w += xstep) g += `<text x="${X(w)}" y="${Hh - m.b + 18}" text-anchor="middle">${w}</text>`;
  g += `<text x="${m.l + pw / 2}" y="${Hh - 6}" text-anchor="middle">${hevy() ? "Weeks since " + esc(dstr(H.start)) : "Week"}</text></g>`;
  const tr = trendAt(R.sessions, S.week, S.window);
  g += `<rect class="win" x="${X(Math.max(0, S.week - S.window))}" y="${m.t}" width="${X(S.week) - X(Math.max(0, S.week - S.window))}" height="${ph}"/>`;
  const sy = Hh - m.b + 28, bw = Math.max(1, X(1) - X(0) - (T > 80 ? 0 : 2));
  for (const t of R.weeks) { if (!t) continue;
    g += `<rect class="wk ${t.status}" x="${X(t.week - 1)}" y="${sy}" width="${bw}" height="6" rx="${T > 80 ? 0 : 2}"><title>Week ${t.week}: ${WORD[t.status]}</title></rect>` }
  if (R.truth) g += `<line class="truth" x1="${X(R.truth)}" x2="${X(R.truth)}" y1="${m.t}" y2="${Hh - m.b}"/>${X(R.truth) + 150 > W - m.r ? `<text class="lbl" x="${X(R.truth) - 6}" y="${m.t + 14}" text-anchor="end">` : `<text class="lbl" x="${X(R.truth) + 6}" y="${m.t + 14}">`}True plateau, week ${R.truth}</text>`;
  for (const s of R.sessions) { const inWin = s.week > S.week - S.window && s.week <= S.week;
    const tip = hevy() ? `${dstr(s.date)}: ${pointText(s)}` : `Week ${s.week}: ${s.weight} kg × ${s.reps} → ${s.e1rm} kg`;
    g += `<circle class="dot${inWin ? " in" : ""}" cx="${X(s.x).toFixed(1)}" cy="${Y(s.y).toFixed(1)}" r="4"><title>${esc(tip)}</title></circle>` }
  if (tr) { const xa = Math.max(0, S.week - S.window), xb = S.week;
    g += `<line class="fitline" x1="${X(xa)}" x2="${X(xb)}" y1="${Y(tr.intercept + tr.slope * xa)}" y2="${Y(tr.intercept + tr.slope * xb)}"/>` }
  g += `<line class="hair" x1="${X(S.week)}" x2="${X(S.week)}" y1="${m.t}" y2="${Hh - m.b}"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" aria-hidden="true">${g}</svg>`;
  box._X = { m, pw, W, pts: R.sessions.map(s => [X(s.x), Y(s.y)]) };
  if (tipAt != null) markTip(tipAt);
}

// ---- inspecting one session: a small label over the point nearest the pointer, or the last session of the
// week picked with the keyboard. It only reads the session already drawn. ----
let tipAt = null;
function tipText(s) {
  return hevy() ? `<b>${esc(pointText(s))}</b><small>${esc(dstr(s.date))} · week ${s.week}</small>`
    : `<b>${s.e1rm} kg estimated 1RM</b><small>Week ${s.week}: ${s.weight} kg × ${s.reps}</small>`;
}
function markTip(i) {
  const box = $("chart"), c = box.querySelectorAll("circle")[i];
  for (const d of box.querySelectorAll("circle.hot")) d.classList.remove("hot");
  if (c) c.classList.add("hot");
}
function showTip(i) {
  const box = $("chart"), tip = $("tip"), k = box._X, s = R && R.sessions[i];
  if (!s || !k) return hideTip();
  tipAt = i; markTip(i);
  const sc = box.clientWidth / k.W, [px, py] = k.pts[i];
  tip.innerHTML = tipText(s); tip.hidden = false;
  const half = tip.offsetWidth / 2 + 4;
  tip.style.left = Math.max(half, Math.min(box.clientWidth - half, px * sc)) + "px";
  tip.style.top = py * sc + "px";
}
function hideTip() {
  tipAt = null; $("tip").hidden = true;
  for (const d of $("chart").querySelectorAll("circle.hot")) d.classList.remove("hot");
}
// one session, in words: "+15 kg × 6", "12 reps", "30 s", "1.51 km in 25 min"
function pointText(s) {
  if (EX.chart === "weight") return `${val(s.y)} × ${s.reps}`;
  if (EX.chart === "distance") return `${num(s.km)} km${s.secs ? ` in ${Math.round(s.secs / 60)} min` : ""}`;
  return val(s.y);
}

function table() {
  const weekOf = w => R.weeks.find(t => t && t.week === w);
  const rows = R.sessions.map((s, i) => {
    const lastOfWeek = i === R.sessions.length - 1 || R.sessions[i + 1].week !== s.week, t = lastOfWeek ? weekOf(s.week) : null;
    // the week's verdict sits on its last session; a full window with fewer than 4 sessions says so
    const trend = t ? `<span class="tv ${t.status}">${SHORT[t.status]}</span> <span class="sl">${esc(fmt(t.slope, 2))} ${hevy() ? esc(unit()) : "kg"}/wk</span>`
      : lastOfWeek && s.week >= S.window ? `<span class="tv unknown">${SHORT.unknown}</span>` : "";
    return hevy()
      ? `<tr><td>${esc(dstr(s.date))}</td><td class="num c-wk">${s.week}</td><td class="num">${esc(pointText(s))}</td><td>${trend}</td></tr>`
      : `<tr><td>${s.week}</td><td class="num">${s.weight} kg × ${s.reps}</td><td class="num">${s.e1rm}</td><td>${trend}</td></tr>`;
  }).join("");
  $("tableCount").textContent = `· ${R.sessions.length} ${R.sessions.length === 1 ? "session" : "sessions"}`;
  $("table").innerHTML = hevy()
    ? `<table class="data"><caption class="sr">${esc(EX.name)}: every qualifying session</caption><thead><tr><th>Date</th><th class="num c-wk">Week</th><th class="num">${esc(what())} (${esc(unit())})</th><th>Trend that week (${S.window}-week window)</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<table class="data"><caption class="sr">${LIFTS[S.lift].name}: every session</caption><thead><tr><th>Week</th><th class="num">Top set</th><th class="num">Estimated 1RM (kg)</th><th>Trend that week (${S.window}-week window)</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function state(msg, err) {
  $("tiles").innerHTML = `<p class="state${err ? " err" : ""}">${msg}</p>`;
  $("chart").innerHTML = ""; $("readout").textContent = ""; $("table").innerHTML = ""; $("tableCount").textContent = ""; hideTip();
}

function draw(all = true, push = false) { if (all) { tiles(); table() } chart(); readout(); saveUrl(push) }
function setWeek(w) { if (!R) return; const n = clamp(w, Math.min(S.window, R.total), R.total); if (n !== S.week) { S.week = n; draw(false) } }
// a series shorter than the chosen window uses all of it; the slider keeps the choice for the next exercise
function syncWin() { $("win").value = S.pref; $("winOut").textContent = S.window === S.pref ? S.window + " weeks" : `${S.window} weeks (all of it)` }

async function show(push = false) {
  frame();
  if (hevy() && !SNAP) {
    state("Loading the workout snapshot…");
    document.body.dataset.snap = "loading"; $("hvSnap").textContent = " · loading";
    try { await loadSnapshot() }
    catch (e) { R = null; document.body.dataset.snap = "err"; $("hvSnap").textContent = " · couldn't load";
      state(`Couldn't load my workout snapshot just now. Reload to try again, or <a href="?source=demo">see how I tested the method</a>.`, true); return }
  }
  hideTip();
  if (hevy()) { choose(); frame() }
  if (hevy() && !H.sessions.length) { R = null; state("No sessions for this choice.", true); return }
  compute(); syncWin(); draw(true, push);
}

function init() {
  $("lift").value = S.lift; syncWin();
  show();
  $("lift").addEventListener("change", e => { S.lift = e.target.value; S.week = null; compute(); draw() });
  $("exSel").addEventListener("change", e => { S.exercise = e.target.value; S.reps = null; S.week = null; show(true) });
  $("repSel").addEventListener("change", e => { S.reps = +e.target.value; S.week = null; show(true) });
  $("findingShow").addEventListener("click", () => { S.exercise = FEATURE.exercise; S.reps = FEATURE.reps; S.week = null; show(true); $("chart").focus() });
  // Back and Forward between charts: read the settings from the address again
  addEventListener("popstate", () => {
    if (!hevy()) return;
    const p = new URLSearchParams(location.search);
    S.exercise = p.get("exercise"); S.reps = +p.get("reps") || null; S.pref = clamp(+p.get("window") || 8, 4, 12);
    S.week = null; wq = +p.get("week"); show();
  });
  $("win").addEventListener("input", e => { if (!R) return; S.pref = +e.target.value; compute(); syncWin(); draw() });
  $("ctrls").addEventListener("submit", e => e.preventDefault());
  const box = $("chart");
  box.addEventListener("pointermove", e => { if (!R || !box._X) return; const r = box.getBoundingClientRect(), k = box._X, f = k.W / r.width, sx = (e.clientX - r.left) * f, sy = (e.clientY - r.top) * f;
    setWeek(Math.round(((sx - k.m.l) / k.pw) * R.total));
    // the nearest session within reach of the pointer, measured in screen pixels
    let best = -1, bd = Infinity;
    k.pts.forEach(([x, y], i) => { const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = i } });
    if (best >= 0 && bd / f <= 28) showTip(best); else hideTip();
  });
  box.addEventListener("pointerleave", hideTip);
  // the keyboard shows the last session of the week it lands on, if that week has one
  const tipWeek = () => { const i = R.sessions.findLastIndex(s => s.week === S.week); if (i >= 0) showTip(i); else hideTip() };
  box.addEventListener("keydown", e => {
    if (!R) return;
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
    if (d) { e.preventDefault(); setWeek(S.week + d); tipWeek() } else if (e.key === "Home") { e.preventDefault(); setWeek(S.window); tipWeek() } else if (e.key === "End") { e.preventDefault(); setWeek(R.total); tipWeek() }
    else if (e.key === "Escape") hideTip();
  });
  box.addEventListener("blur", hideTip);
  let t = 0; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { hideTip(); R && chart() }, 60) }).observe(box);
}
init();
