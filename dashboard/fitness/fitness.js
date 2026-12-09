// Fitness page: draws the analysis from analysis.js. The settings live in the address (?lift=bench&window=10&week=30),
// so a link or a refresh shows the same view. They replace the current history entry rather than adding one, so
// Back leaves the page instead of stepping through every slider position.
import { LIFTS, WEEKS, scan, trendAt } from "./analysis.js";

const $ = id => document.getElementById(id);
const fmt = (n, d = 1) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(d);
const ICON = { improving: "↗", plateau: "→", declining: "↘", unknown: "?" };
const WORD = { improving: "Improving", plateau: "No clear trend over this window", declining: "Declining", unknown: "Not enough data" };

const q = new URLSearchParams(location.search);
const S = { lift: LIFTS[q.get("lift")] ? q.get("lift") : "bench", window: clamp(+q.get("window") || 10, 4, 12), week: null };
const wq = +q.get("week");
let R = null;
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))) }

function compute() {
  R = scan(S.lift, S.window);
  S.week = clamp(S.week ?? (wq || WEEKS), S.window, WEEKS);
}
function saveUrl() {
  const p = new URLSearchParams({ lift: S.lift, window: S.window, week: S.week });
  history.replaceState(null, "", "?" + p + location.hash);
}

function tiles() {
  const L = LIFTS[S.lift], last = R.weeks[R.weeks.length - 1];
  const t = [
    [R.truth ? "Week " + R.truth : "None", R.truth ? "True plateau starts (set by the generator)" : "This lift keeps improving all year"],
    R.truth ? [R.detected ? "Week " + R.detected : "Not found", R.detected ? "Plateau flagged by the method" : "The method never flagged it"] : ["—", "Nothing to find"],
    R.truth ? [R.lag != null ? R.lag + (R.lag === 1 ? " week" : " weeks") : "—", "Delay before it was flagged"] : ["—", "No delay to measure"],
    [String(R.falseAlarms), R.falseAlarms === 1 ? "False alarm (week flagged while still improving)" : "False alarms (weeks flagged while still improving)"],
    [fmt(last.slope, 2) + " kg/wk", `Trend in week ${WEEKS}. ${WORD[last.status]}`],
  ];
  $("tiles").innerHTML = t.map(([b, s]) => `<div class="tile"><b>${b}</b><span>${s}</span></div>`).join("");
  $("capTitle").textContent = L.name + ": estimated one-rep max per session (kg)";
}

function readout() {
  const tr = trendAt(R.sessions, S.week, S.window);
  if (!tr) { $("readout").textContent = "Not enough sessions in this window."; return }
  $("readout").innerHTML = `Week ${S.week}, trend over weeks ${tr.from}–${tr.week}: <b>${fmt(tr.slope, 2)} kg a week</b> (95% interval ${fmt(tr.lo, 2)} to ${fmt(tr.hi, 2)})<span class="st ${tr.status}"><span aria-hidden="true">${ICON[tr.status]}</span>${WORD[tr.status]}</span>`;
}

function chart() {
  const box = $("chart"), W = Math.max(300, Math.round(box.clientWidth || 800)), H = W < 560 ? 300 : 360;
  const m = { l: 44, r: 14, t: 14, b: 58 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
  const ys = R.sessions.map(s => s.e1rm), y0 = Math.floor((Math.min(...ys) - 4) / 10) * 10, y1 = Math.ceil((Math.max(...ys) + 4) / 10) * 10;
  const X = x => m.l + (x / WEEKS) * pw, Y = y => m.t + (1 - (y - y0) / (y1 - y0)) * ph;
  let g = "";
  // grid and axes: recessive
  g += `<g class="grid">`; for (let y = y0; y <= y1; y += 10) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(y)}" y2="${Y(y)}"/>`; g += `</g>`;
  g += `<g class="axis">`;
  for (let y = y0; y <= y1; y += 10) g += `<text x="${m.l - 8}" y="${Y(y) + 4}" text-anchor="end">${y}</text>`;
  const step = W < 560 ? 10 : 5;
  for (let w = 0; w <= WEEKS; w += step) g += `<text x="${X(w)}" y="${H - m.b + 18}" text-anchor="middle">${w}</text>`;
  g += `<text x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle">Week</text></g>`;
  // the window being inspected, and its trend line
  const tr = trendAt(R.sessions, S.week, S.window);
  g += `<rect class="win" x="${X(S.week - S.window)}" y="${m.t}" width="${X(S.week) - X(S.week - S.window)}" height="${ph}"/>`;
  // flagged weeks: a strip under the plot
  const sy = H - m.b + 28;
  for (let i = 0; i < R.weeks.length; i++) { const t = R.weeks[i]; if (!t) continue; const f = t.status !== "improving";
    g += `<rect class="${f ? "flag" : "noflag"}" x="${X(t.week - 1) + 1}" y="${sy}" width="${Math.max(1, X(1) - X(0) - 2)}" height="8" rx="2"><title>Week ${t.week}: ${WORD[t.status]}</title></rect>` }
  // the true plateau
  if (R.truth) g += `<line class="truth" x1="${X(R.truth)}" x2="${X(R.truth)}" y1="${m.t}" y2="${H - m.b}"/>${X(R.truth) + 150 > W - m.r ? `<text class="lbl" x="${X(R.truth) - 6}" y="${m.t + 14}" text-anchor="end">` : `<text class="lbl" x="${X(R.truth) + 6}" y="${m.t + 14}">`}True plateau, week ${R.truth}</text>`;
  // sessions
  for (const s of R.sessions) { const inWin = s.week > S.week - S.window && s.week <= S.week;
    g += `<circle class="dot${inWin ? " in" : ""}" cx="${X(s.x).toFixed(1)}" cy="${Y(s.e1rm).toFixed(1)}" r="4"><title>Week ${s.week}: ${s.weight} kg × ${s.reps} → ${s.e1rm} kg</title></circle>` }
  if (tr) { const xa = Math.max(0, S.week - S.window), xb = S.week;
    g += `<line class="fitline" x1="${X(xa)}" x2="${X(xb)}" y1="${Y(tr.intercept + tr.slope * xa)}" y2="${Y(tr.intercept + tr.slope * xb)}"/>` }
  g += `<line class="hair" x1="${X(S.week)}" x2="${X(S.week)}" y1="${m.t}" y2="${H - m.b}"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${g}</svg>`;
  box._X = { m, pw };
}

function table() {
  $("table").innerHTML = `<table class="data"><caption class="sr">${LIFTS[S.lift].name}: every session</caption><thead><tr><th>Week</th><th class="num">Top set</th><th class="num">Estimated 1RM (kg)</th><th>Trend that week (${S.window}-week window)</th></tr></thead><tbody>` +
    R.sessions.map((s, i) => { const t = i % 2 === 1 ? R.weeks.find(w => w && w.week === s.week) : null;
      return `<tr><td>${s.week}</td><td class="num">${s.weight} kg × ${s.reps}</td><td class="num">${s.e1rm}</td><td>${t ? `${WORD[t.status]} (${fmt(t.slope, 2)} kg/wk)` : ""}</td></tr>` }).join("") + `</tbody></table>`;
}

function draw(all = true) { if (all) { tiles(); table() } chart(); readout(); saveUrl() }
function setWeek(w) { const n = clamp(w, S.window, WEEKS); if (n !== S.week) { S.week = n; draw(false) } }

function init() {
  $("lift").value = S.lift; $("win").value = S.window; $("winOut").textContent = S.window + " weeks";
  compute(); draw();
  $("lift").addEventListener("change", e => { S.lift = e.target.value; compute(); draw() });
  $("win").addEventListener("input", e => { S.window = +e.target.value; $("winOut").textContent = S.window + " weeks"; compute(); draw() });
  $("ctrls").addEventListener("submit", e => e.preventDefault());
  const box = $("chart");
  box.addEventListener("pointermove", e => { const r = box.getBoundingClientRect(), k = box._X, sx = (e.clientX - r.left) * (box.querySelector("svg").viewBox.baseVal.width / r.width);
    setWeek(Math.round(((sx - k.m.l) / k.pw) * WEEKS)) });
  box.addEventListener("keydown", e => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
    if (d) { e.preventDefault(); setWeek(S.week + d) } else if (e.key === "Home") { e.preventDefault(); setWeek(S.window) } else if (e.key === "End") { e.preventDefault(); setWeek(WEEKS) }
  });
  let t = 0; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(chart, 60) }).observe(box);
}
init();
