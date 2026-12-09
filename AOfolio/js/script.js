/**
 * @copyright codewithsadee 2023
 * @author Sadee <codewithsadee24@gmail.com>
 */

"use strict";


/**
 * Light and dark mode
 */

const /** {NodeElement} */ $themeBtn = document.querySelector("[data-theme-btn]");
const /** {NodeElement} */ $HTML = document.documentElement;
let /** {Boolean | String} */ isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

if (sessionStorage.getItem("theme")) {
  $HTML.dataset.theme = sessionStorage.getItem("theme");
} else {
  $HTML.dataset.theme = isDark ? "dark" : "light";
}

const changeTheme = () => {

  $HTML.dataset.theme = sessionStorage.getItem("theme") === "light" ? "dark" : "light";
  sessionStorage.setItem("theme", $HTML.dataset.theme);

}

$themeBtn.addEventListener("click", changeTheme);


/**
 * TAB
 */

const /** {NodeList} */ $tabBtn = document.querySelectorAll("[data-tab-btn]");
let /** {NodeElement} */[lastActiveTab] = document.querySelectorAll("[data-tab-content]");
let /** {NodeElement} */[lastActiveTabBtn] = $tabBtn;

$tabBtn.forEach(item => {
  item.addEventListener("click", function () {

    lastActiveTab.classList.remove("active");
    lastActiveTabBtn.classList.remove("active");

    const /** {NodeElement} */ $tabContent = document.querySelector(`[data-tab-content="${item.dataset.tabBtn}"]`);
    $tabContent.classList.add("active");
    this.classList.add("active");

    lastActiveTab = $tabContent;
    lastActiveTabBtn = this;

  });
});

/**
 * Direct links to a tab: #projects, #resume and #contact open that tab and scroll to it
 * (used by the media dashboard's profile page, and fine to share).
 */

const TAB_HASH = { "#projects": "project", "#project": "project", "#resume": "resume", "#contact": "contact" };

const openTabFromHash = () => {
  const name = TAB_HASH[location.hash.toLowerCase()];
  const $btn = name && document.querySelector(`[data-tab-btn="${name}"]`);
  if (!$btn) return;
  $btn.click();
  // scroll to the top of the tabs' column, just below the fixed top bar (the tab strip itself is sticky)
  const $col = document.querySelector(".primary-tabs").parentElement;
  const topBar = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--top-bar-height")) || 64;
  window.scrollTo({ top: $col.getBoundingClientRect().top + window.scrollY - topBar });
}

window.addEventListener("hashchange", openTabFromHash);

document.querySelectorAll('a[href^="#"]').forEach($a => $a.addEventListener("click", e => {
  const hash = $a.getAttribute("href").toLowerCase();
  if (!TAB_HASH[hash] || location.hash.toLowerCase() !== hash) return; // a new hash fires hashchange on its own
  e.preventDefault();
  openTabFromHash();
}));
openTabFromHash();
