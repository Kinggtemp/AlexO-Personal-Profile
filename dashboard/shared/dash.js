// Media dashboard: draws the bar shared by every page (Overview, Afterword, Fitness, and Alex's portfolio, the way back
// to the portfolio) into <header id="dash" data-tab="...">. Every link is a real address, so direct links, Back, Forward and
// Refresh work without any routing code. Paths are worked out from this script's own address, so the dashboard works
// under any base path (locally, and at /AlexO-Personal-Profile/ on GitHub Pages).
(function () {
  "use strict";
  var me = document.currentScript && document.currentScript.src;
  if (!me) return;
  var root = new URL("../", me).href;                     // .../dashboard/
  var portfolio = new URL("../AOfolio/", root).href;      // .../AOfolio/
  // The last link leaves the dashboard for the portfolio. The old profile page (profile/) still works at its address,
  // but is no longer in the bar. Afterword's own Profile page (Robin's demo profile) is part of the Afterword app.
  var TABS = [["overview", "Overview", root], ["afterword", "Afterword", root + "afterword/"], ["fitness", "Fitness", root + "fitness/"], ["portfolio", "Alex’s portfolio", portfolio]];
  window.DASH = { root: root, portfolio: portfolio };

  function draw() {
    var h = document.getElementById("dash");
    if (!h) return;
    var cur = h.getAttribute("data-tab");
    var tabs = TABS.map(function (t) {
      return '<li><a href="' + t[2] + '"' + (t[0] === cur ? ' aria-current="page"' : "") + (t[0] === "portfolio" ? ' class="dash-port"' : "") + ">" + t[1] + "</a></li>";
    }).join("");
    h.innerHTML = '<div class="dash-in">' +
      '<a class="dash-brand" href="' + root + '"><i aria-hidden="true"></i>Media dashboard</a>' +
      '<nav aria-label="Dashboard sections"><ul>' + tabs + "</ul></nav></div>";
  }

  // On the Afterword page: if the app hasn't started after a while (a script failed to load, or JavaScript modules
  // are blocked), say so instead of leaving an empty page.
  function watchAfterword() {
    if (!document.getElementById("view") || !document.getElementById("dash") || document.getElementById("dash").getAttribute("data-tab") !== "afterword") return;
    setTimeout(function () {
      var v = document.getElementById("view");
      var text = v ? v.textContent : "";
      if (v && v.children.length && !/^\s*(Loading…|Loading your collection…)?\s*$/.test(text) && !/Starting Afterword/.test(text)) return;
      if (document.querySelector(".boot-err")) return;
      var p = document.createElement("div");
      p.className = "boot-err";
      p.setAttribute("role", "alert");
      p.innerHTML = "<strong>The Afterword demo didn't start.</strong> Reload the page to try again. If it still doesn't load, your browser may be blocking JavaScript modules. <a href=\"" + root + "case-study/\">Read about the project instead</a>.";
      var note = document.querySelector(".demo-note");
      (note || document.getElementById("dash")).insertAdjacentElement("afterend", p);
    }, 10000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { draw(); watchAfterword() });
  else { draw(); watchAfterword() }
})();
