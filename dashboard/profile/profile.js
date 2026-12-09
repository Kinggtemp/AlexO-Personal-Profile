// My profile page. The biography and project list are read from the portfolio page itself, so there is one version
// of them to keep up to date; if that page can't be read, the short text and links already on this page stay.
// The activity cards summarise the dashboard's demo data: Robin's fictional Afterword collection (including any
// changes made in this browser) and the synthetic fitness analysis.
import { DEMO } from "../afterword/js/demo-data.js";
import { scan, LIFTS } from "../fitness/analysis.js";

const $ = id => document.getElementById(id);
const portfolio = new URL("../../AOfolio/", location.href);
const el = (tag, props = {}, kids = []) => { const e = document.createElement(tag); Object.assign(e, props); for (const k of [].concat(kids)) e.append(k); return e };

async function fromPortfolio() {
  const bio = $("bio"), proj = $("projects");
  try {
    const res = await fetch(portfolio.href, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const doc = new DOMParser().parseFromString(await res.text(), "text/html");
    const role = doc.querySelector(".hero-content .section-subtitle"), intro = doc.querySelector(".hero-content .section-text");
    const about = [...doc.querySelectorAll(".about-card .card-text p")].map(p => p.textContent.trim()).filter(Boolean);
    if (!intro && !about.length) throw new Error("The portfolio's layout has changed");
    if (role && role.textContent.trim()) $("role").textContent = role.textContent.trim();
    bio.replaceChildren(...[intro && intro.textContent.trim(), ...about].filter(Boolean).map(t => el("p", { textContent: t.replace(/\s+/g, " ") })));
    $("bioSrc").hidden = false;
    const cards = [...doc.querySelectorAll(".project-list .card")].map(c => ({
      kind: (c.querySelector(".card-subtitle") || {}).textContent || "", title: (c.querySelector(".card-title") || {}).textContent || "",
      href: c.querySelector("a[href]") && new URL(c.querySelector("a[href]").getAttribute("href"), portfolio).href,
    })).filter(c => c.title.trim() && c.href && !/\/dashboard\/(afterword\/)?$/.test(new URL(c.href).pathname));
    proj.replaceChildren(cards.length ? el("ul", { className: "proj" }, cards.map(c => el("li", {}, el("a", { href: c.href }, [el("small", { textContent: c.kind.trim() }), el("b", { textContent: c.title.trim() })])))) : el("p", { className: "state", textContent: "No projects listed on the portfolio yet." }));
  } catch (e) {
    bio.querySelector(".mute") && bio.querySelector(".mute").remove();
    proj.replaceChildren(el("p", { className: "state err" }, ["Couldn't load my projects from the portfolio just now. ", el("a", { href: portfolio.href + "#projects", textContent: "See them on the portfolio" }), "."]));
  } finally { bio.removeAttribute("aria-busy"); proj.removeAttribute("aria-busy") }
}

function activity() {
  let items = DEMO.visitor.items, changed = false;
  try { const s = JSON.parse(localStorage.getItem("afterword.demo.v1")); if (s && s.items) { items = Object.values(s.items); changed = true } } catch (e) {}
  const media = items.filter(i => i.type !== "char"), chars = items.length - media.length;
  const ones = media.filter(i => i.fav === 1).slice(0, 5);
  const f = scan("bench", 10), last = f.weeks[f.weeks.length - 1];
  const aw = el("article", { className: "card" }, [
    el("span", { className: "badge live", textContent: "Afterword · fictional" }),
    el("h3", {}, el("a", { href: "../afterword/", textContent: "Robin's collection" })),
    el("p", { textContent: `${media.length} titles and ${chars} favourite characters${changed ? ", including your changes in this browser" : ""}. Number ones:` }),
    el("ul", { className: "minis" }, ones.map(i => el("li", {}, [el("span", { textContent: i.title }), el("span", { textContent: i.rating != null ? i.rating + "/10" : "Not rated" })]))),
    el("div", { className: "acts" }, el("a", { className: "btn", href: "../afterword/#hall-of-fame", textContent: "Open the Hall of Fame" })),
  ]);
  const fit = el("article", { className: "card" }, [
    el("span", { className: "badge syn", textContent: "Fitness · synthetic" }),
    el("h3", {}, el("a", { href: "../fitness/?source=demo", textContent: LIFTS.bench.name + " trend" })),
    el("p", { textContent: `The true plateau starts in week ${f.truth}. With a 10-week window the method flags it in week ${f.detected}, ${f.lag} weeks later, with ${f.falseAlarms} false alarms. Trend in week 40: ${last.slope.toFixed(2)} kg a week.` }),
    el("div", { className: "acts" }, el("a", { className: "btn", href: "../fitness/?source=demo&lift=bench&window=10", textContent: "Explore the analysis" })),
  ]);
  const cs = el("article", { className: "card" }, [
    el("span", { className: "badge", textContent: "How it was built" }),
    el("h3", {}, el("a", { href: "../case-study/", textContent: "Case study" })),
    el("p", { textContent: "How testing with two accounts and a signed-out visitor caught a privacy bug in Afterword's image storage, and how the fix was proved." }),
    el("div", { className: "acts" }, el("a", { className: "btn", href: "../case-study/", textContent: "Read the case study" })),
  ]);
  $("act").replaceChildren(aw, fit, cs);
}

activity();
fromPortfolio();
