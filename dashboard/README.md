# Media dashboard

Live: https://kinggtemp.github.io/AlexO-Personal-Profile/dashboard/

A small dashboard that shows what I've built, opened from my portfolio. Everything runs in the browser on sample data:
no account, no backend and no analytics (fonts come from Google Fonts).

| Tab | What it is | Data |
| --- | --- | --- |
| Overview | What's in the dashboard and how it's built | — |
| Afterword | The real Afterword interface, running on an in-browser demo backend | Fictional (Robin's and Mara's collections) |
| Fitness | Is a lift still improving or has it plateaued? Rolling least-squares trend with a 95% interval | Synthetic, from a fixed seed |
| My profile | Who built it, with links back to the portfolio, CV and contact | Biography read live from the portfolio page |
| Case study | How live testing caught a storage-rule privacy bug in Afterword | — |

## How it fits together

- Plain HTML, CSS and JavaScript modules. No framework and no build step: the files here are what the browser runs.
- Each tab is its own page, so direct links, Back, Forward and Refresh work without routing code. Afterword's own pages
  use the address's `#` part, as in the full app.
- `shared/dash.js` draws the bar at the top of every page and works out paths from its own address, so the site works
  under any base path.
- `afterword/` is **generated** from the private Afterword repository by its `tools/package-demo.mjs`. It contains only
  the interface and the demo backend: no Supabase client, project address or key, and no real collection. The page's
  content security policy stops it contacting any other server. Don't edit it here; change Afterword and package again.
- The Afterword demo keeps visitors' changes in their own browser (`localStorage`), and **Reset demo** puts the fictional
  collection back.

## Tests

- `tests/` (open in a browser, from a local server or the live site): the fitness statistics against hand-computed
  values, and every page at 1280px and 375px: the right tab marked, a way back to the portfolio, no sideways
  scrolling, links that resolve, Afterword starting with no sign-in, direct links and keyboard use of the chart.
- `node dashboard/tests/check-site.mjs` (from the repository root): every local link, image, script and import exists
  with **exact letter case**, since GitHub Pages is case-sensitive and Windows isn't.

To test under the real base path locally, serve a folder that contains this repository as `AlexO-Personal-Profile/`
and open `/AlexO-Personal-Profile/dashboard/`.

## Not in this release

Live import of my own workouts from Hevy, a hosted Afterword with accounts, and licensed cover data. None of these are
needed for anything on this site.
