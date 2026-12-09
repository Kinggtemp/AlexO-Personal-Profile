# Media dashboard

Live: https://kinggtemp.github.io/AlexO-Personal-Profile/dashboard/

A small dashboard that shows what I've built, opened from my portfolio. Everything runs in the browser: no account, no
backend and no analytics (fonts come from Google Fonts). Afterword runs on fictional data. Fitness shows a snapshot of my
own Hevy sets, or synthetic data.

## The Hevy snapshot

`fitness/hevy-snapshot.json` and `AOfolio/assets/images/hevy-progress.svg` are made by a private, read-only importer
that stays on my PC (the API key and raw records never enter this repository). The snapshot holds only the exercise
name, the rep count, when it was downloaded, and the date and heaviest weight of each plotted session. Rules: working
sets only (Hevy's normal and failure sets), exactly that many reps with a weight, and one point per day, the heaviest.

| Tab | What it is | Data |
| --- | --- | --- |
| Overview | What's in the dashboard and how it's built | — |
| Afterword | The real Afterword interface, running on an in-browser demo backend | Fictional (Robin's and Mara's collections) |
| Fitness | Hevy Exercise Explorer: any exercise and exact rep count, heaviest set per session, first and last five medians, best, and a rolling least-squares trend with a 95% interval | My Hevy data as a snapshot (default; built by [hevy-explorer](https://github.com/Kinggtemp/hevy-explorer)), or synthetic from a fixed seed behind “See how I tested the method” (`?source=demo`). Older `?source=hevy` and `?lift=` links still work |
| Alex's portfolio | The last link in the bar: back to my portfolio. The old profile page still works at `profile/` | — |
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

Automatic refresh from Hevy (the explorer shows a snapshot), a hosted Afterword with accounts, and licensed cover data. None of these are
needed for anything on this site.
