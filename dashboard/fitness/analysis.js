// Fitness module: synthetic training data and the plateau analysis. Pure functions, no page code, so the tests can
// check them directly (dashboard/tests/).
//
// Question: is this lifter's estimated one-rep max still improving, or has it plateaued?
// Method: estimate a one-rep max (1RM) from every session with the Epley formula, fit a straight line to the last
// `window` weeks of sessions by least squares, and put a 95% confidence interval on its slope (kg per week).
//   - the whole interval above 0   -> improving
//   - the interval contains 0      -> plateau: no clear change either way
//   - the whole interval below 0   -> declining
// The data is generated with a known plateau week, so the method can be checked against the right answer.

export const WEEKS = 40;

// The lifts. Each has a true 1RM that rises by `gain` kg a week until `plateau`, then changes by `after` kg a week.
export const LIFTS = {
  bench: { name: "Bench press", start: 80, gain: 0.9, plateau: 22, after: 0, seed: 7 },
  squat: { name: "Squat", start: 110, gain: 1.3, plateau: null, after: 0, seed: 11 },
  deadlift: { name: "Deadlift", start: 140, gain: 1.5, plateau: 28, after: -0.35, seed: 23 },
};

// A small seeded random number generator (mulberry32): the same seed always gives the same data.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

export const epley = (weight, reps) => weight * (1 + reps / 30);
export const trueOneRm = (lift, x) => { const L = LIFTS[lift]; const p = L.plateau ?? Infinity; return L.start + L.gain * Math.min(x, p) + (x > p ? L.after * (x - p) : 0) };

// Two sessions a week for WEEKS weeks. Each session's top set: 3 to 8 reps at a weight the lifter could manage that
// day (90 to 100% effort), rounded to the nearest 2.5 kg plate jump, as a real log would be.
export function generate(lift) {
  const L = LIFTS[lift];
  if (!L) throw new Error("Unknown lift " + lift);
  const r = rng(L.seed), out = [];
  for (let w = 0; w < WEEKS; w++) for (const day of [0, 3]) {
    const x = w + day / 7, reps = 3 + Math.floor(r() * 6), effort = 0.9 + r() * 0.1;
    const weight = Math.round(trueOneRm(lift, x) * effort / (1 + reps / 30) / 2.5) * 2.5;
    const e1rm = Math.round(epley(weight, reps) * 10) / 10;
    out.push({ x, week: w + 1, weight, reps, e1rm, y: e1rm });
  }
  return out;
}

// Two-sided 95% critical values of Student's t for 1 to 30 degrees of freedom; 1.96 beyond.
const T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];
export const t95 = df => df < 1 ? Infinity : df <= 30 ? T95[df - 1] : 1.96;

// Least-squares line through points [{x, y}]: slope, intercept and the slope's 95% confidence interval.
export function fit(points) {
  const n = points.length;
  if (n < 4) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n, my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0;
  for (const p of points) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my) }
  if (!sxx) return null;
  const slope = sxy / sxx, intercept = my - slope * mx;
  const sse = points.reduce((s, p) => s + (p.y - intercept - slope * p.x) ** 2, 0);
  const se = Math.sqrt(sse / (n - 2) / sxx), half = t95(n - 2) * se;
  return { n, slope, intercept, se, lo: slope - half, hi: slope + half };
}

export const verdict = f => !f ? "unknown" : f.lo > 0 ? "improving" : f.hi < 0 ? "declining" : "plateau";

// The trend at the end of `week`, from the sessions in the `window` weeks up to it. Each session has x (weeks since
// the start), week (1 for the first week) and y (the value plotted: estimated 1RM here, the heaviest set for Hevy data).
export function trendAt(sessions, week, window) {
  const pts = sessions.filter(s => s.week > week - window && s.week <= week).map(s => ({ x: s.x, y: s.y }));
  const f = fit(pts);
  return f && { ...f, week, from: week - window + 1, status: verdict(f) };
}

// Every week's verdict, and when the method first flags a plateau: the first week where the trend stops being
// "improving" for two weeks running (one noisy week alone isn't enough). False alarms are flagged weeks before the
// true plateau.
export function scan(lift, window) {
  const sessions = generate(lift), truth = LIFTS[lift].plateau;
  const weeks = [];
  for (let w = window; w <= WEEKS; w++) weeks.push(trendAt(sessions, w, window));
  const flagged = weeks.map(t => t && t.status !== "improving");
  let detected = null;
  // (only meaningful when the data has a plateau: with none, every flagged week is a false alarm)
  if (truth != null) for (let i = 0; i + 1 < weeks.length; i++) if (flagged[i] && flagged[i + 1] && weeks[i].week >= truth) { detected = weeks[i].week; break }
  const falseAlarms = weeks.filter((t, i) => flagged[i] && (truth == null || t.week < truth)).length;
  return { sessions, weeks, total: WEEKS, truth, detected, lag: detected != null && truth != null ? detected - truth : null, falseAlarms };
}

// ---- real data: the Hevy exercise explorer (importer: https://github.com/Kinggtemp/hevy-explorer) ----
// The snapshot lists every exercise with rows [date, reps, weight_kg, duration_s, distance_km]: one row per session
// date and rep count, holding the heaviest normal set (for timed and distance exercises, the longest set of the day).
// A series is one exercise at one exact rep count, or for exercises logged without weight, the best set per session.
// x counts weeks from the series' first session.
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The rep counts an exercise was weighed at, with how many sessions each: [[reps, sessions], ...] in rep order.
export function repCounts(ex) {
  if (!ex || ex.chart !== "weight") return [];
  const n = new Map();
  for (const r of ex.rows || []) if (DATE.test(r[0]) && r[1] > 0 && r[2] > 0) n.set(r[1], (n.get(r[1]) || 0) + 1);
  return [...n].sort((a, b) => a[0] - b[0]);
}
// The rep count with the most sessions (the lower one on a tie).
export const defaultReps = ex => repCounts(ex).reduce((best, c) => (!best || c[1] > best[1] ? c : best), null)?.[0] ?? null;

export function seriesFrom(ex, reps) {
  const rows = (ex && Array.isArray(ex.rows) ? ex.rows : []).filter(r => Array.isArray(r) && DATE.test(r[0]));
  let pts = [], unit = "kg";
  if (ex?.chart === "weight") pts = rows.filter(r => r[1] === reps && r[2] > 0).map(r => ({ date: r[0], y: r[2], reps: r[1], weight: r[2] }));
  else if (ex?.chart === "reps") { unit = "reps"; pts = rows.filter(r => r[1] > 0).map(r => ({ date: r[0], y: r[1], reps: r[1] })) }
  else if (ex?.chart === "duration") {
    const t = rows.filter(r => r[3] > 0), long = t.some(r => r[3] > 300);
    unit = long ? "min" : "s"; pts = t.map(r => ({ date: r[0], y: long ? Math.round(r[3] / 6) / 10 : r[3], secs: r[3] }));
  } else if (ex?.chart === "distance") { unit = "km"; pts = rows.filter(r => r[4] > 0).map(r => ({ date: r[0], y: r[4], km: r[4], secs: r[3] })) }
  // one point per date: the best of that date's rows
  const best = new Map();
  for (const p of pts) if (!best.has(p.date) || p.y > best.get(p.date).y) best.set(p.date, p);
  const list = [...best.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return { sessions: [], total: 0, unit };
  const t0 = Date.parse(list[0].date);
  const sessions = list.map(p => { const x = (Date.parse(p.date) - t0) / 6048e5; return { ...p, x, week: Math.floor(x) + 1 } });
  return { sessions, total: sessions[sessions.length - 1].week, start: list[0].date, unit };
}

export const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 };

// Session count, the median of the first and last five sessions, and the highest value with the date it was first reached.
export function summary(sessions) {
  const ys = sessions.map(s => s.y), n = ys.length;
  if (!n) return null;
  const max = Math.max(...ys);
  return { n, first: sessions[0].date, last: sessions[n - 1].date, early5: median(ys.slice(0, 5)), late5: median(ys.slice(-5)),
    overlap: n < 10, max, maxDate: sessions.find(s => s.y === max).date };
}

// Every week's verdict over any series, with nothing to compare against (no known plateau).
export function scanSeries(sessions, window, total) {
  const weeks = [];
  for (let w = window; w <= total; w++) weeks.push(trendAt(sessions, w, window));
  return { sessions, weeks, total, truth: null, detected: null, lag: null, falseAlarms: null };
}

// The trend over every session.
export const overall = sessions => fit(sessions.map(s => ({ x: s.x, y: s.y })));
