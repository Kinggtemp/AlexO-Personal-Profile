// Afterword demo data. Everything here is fictional: the titles, characters, reviews, quotes and people were written for
// the demo and describe no real work or person. Covers are abstract images made for the demo (app/demo/covers/).
// "visitor" is the demo account a visitor explores as. "others" are demo people with public profiles.

const q = (text, who) => ({ text, who });

const visitorItems = [
  { id: "d-tv-lantern", title: "The Lantern Coast", type: "tv", status: "done", rating: 9.4, fav: 1, finished: "2026-03-14", updated: "2026-03-14", cover: "lantern-coast.svg", backdrop: "lantern-coast-wide.svg",
    desc: "A harbour pilot on a storm-battered coast keeps the old lighthouses running while ships keep vanishing just past the breakwater.",
    review: "The slowest-burning mystery I've ever loved. Every episode adds one more light to the map, and by the finale you realise the coast itself was the narrator. The last ten minutes are the best television I've watched in years.",
    quotes: [q("A light doesn't save anyone. It just tells them where the rocks are.", "Captain Ines Marlowe"), q("Fog is only the sea keeping a secret.", "Old Tamsin")] },
  { id: "d-tv-orchard", title: "Glass Orchard", type: "tv", status: "done", rating: 8.8, fav: 2, finished: "2025-11-02", updated: "2025-11-02",
    desc: "Three siblings inherit a greenhouse that grows a different season in every room.",
    review: "Gentle, strange and very funny. The winter room episode is perfect." },
  { id: "d-tv-kettle", title: "Night Shift at Kettle Row", type: "tv", status: "active", rating: null, fav: 3, updated: "2026-11-28", note: "Season 2, episode 4",
    desc: "A sitcom about the only all-night café in a town that never quite wakes up." },
  { id: "d-tv-static", title: "Static Season", type: "tv", status: "planned", rating: null, fav: 0, updated: "2026-10-19", note: "Recommended by Mara" },

  { id: "d-film-satellites", title: "Paper Satellites", type: "film", status: "done", rating: 9.1, fav: 1, finished: "2026-01-22", updated: "2026-01-22", cover: "paper-satellites.svg",
    desc: "A retired engineer and her grandson try to launch a homemade satellite before the village school closes.",
    review: "A small film with an enormous heart. It treats engineering as an act of hope, and the launch scene made the whole cinema hold its breath.",
    quotes: [q("Everything that flies was once a drawing someone refused to throw away.", "Wynne Abbot")] },
  { id: "d-film-harbour", title: "The Quiet Harbour", type: "film", status: "done", rating: 8.3, fav: 2, finished: "2025-08-09", updated: "2025-08-09",
    desc: "Two rival fishing families are snowed in together for one long weekend." },
  { id: "d-film-opera", title: "Saltwater Opera", type: "film", status: "planned", rating: null, fav: 0, updated: "2026-09-30" },

  { id: "d-anime-starfall", title: "Starfall Academy", type: "anime", status: "done", rating: 9.0, fav: 1, finished: "2025-12-20", updated: "2025-12-20", cover: "starfall-academy.svg",
    desc: "Students at a school built inside a fallen star learn that their lessons are keeping it from waking.",
    review: "Beautifully animated, and braver than it looks. It's really about teachers who are afraid of being wrong.",
    quotes: [q("Study the sky long enough and it starts studying you back.", "Professor Odile Wren")] },
  { id: "d-anime-ember", title: "Ember & Ash", type: "anime", status: "paused", rating: 7.5, fav: 0, updated: "2026-06-11", note: "Paused at episode 14" },

  { id: "d-manga-clockmaker", title: "The Clockmaker's Apprentice", type: "manga", status: "active", rating: 8.9, fav: 1, updated: "2026-11-30", note: "Volume 7",
    desc: "An apprentice repairs clocks that each hold one stolen hour from someone's life.",
    quotes: [q("Every hour you lose is still ticking somewhere.", "Master Ellery")] },
  { id: "d-manga-ninefold", title: "Ninefold Path", type: "manga", status: "planned", rating: null, fav: 0, updated: "2026-07-02" },

  { id: "d-game-lighthouse", title: "Hollow Lighthouse", type: "game", status: "done", rating: 9.6, fav: 1, finished: "2026-05-03", updated: "2026-05-03", cover: "hollow-lighthouse.svg", backdrop: "hollow-lighthouse-wide.svg",
    desc: "Climb a lighthouse that grows a new floor every night, and find out who keeps lighting the lamp.",
    review: "The best puzzle design I've played. Every floor teaches one idea, then the final climb asks you to use all of them at once without a single hint. I finished it at 2am and immediately started again.",
    quotes: [q("Someone has to keep the light on. Tonight, it's you.", "Pip the Lamplighter"), q("Stairs are just a promise that there's more.", "The Keeper")] },
  { id: "d-game-driftwood", title: "Driftwood Kingdoms", type: "game", status: "done", rating: 8.7, fav: 2, finished: "2025-09-18", updated: "2025-09-18",
    desc: "Build a floating kingdom from whatever the tide brings in." },
  { id: "d-game-signal", title: "Signal Lost", type: "game", status: "active", rating: null, fav: 3, updated: "2026-11-25", note: "Chapter 3" },
  { id: "d-game-copper", title: "Copper Wings", type: "game", status: "dropped", rating: 5.5, fav: 0, updated: "2026-02-08", note: "Repetitive after the first act" },

  { id: "d-book-cartographer", title: "The Cartographer's Daughter", type: "book", status: "done", rating: 9.2, fav: 1, finished: "2026-08-21", updated: "2026-08-21", cover: "cartographers-daughter.svg",
    desc: "A mapmaker's daughter discovers her father's maps describe places a few days before they exist.",
    review: "I read the last hundred pages in one sitting. The maps printed between chapters turn into a second story of their own.",
    quotes: [q("A map is a guess that someone was brave enough to write down.", "Isolde Varga")] },
  { id: "d-book-smallhours", title: "A Field Guide to Small Hours", type: "book", status: "done", rating: 8.0, fav: 2, finished: "2025-10-04", updated: "2025-10-04",
    desc: "Short essays about the things that only happen between 2am and 5am." },
  { id: "d-book-ledger", title: "Winter Ledger", type: "book", status: "planned", rating: null, fav: 0, updated: "2026-11-11" },

  { id: "d-char-marlowe", title: "Captain Ines Marlowe", type: "char", status: "done", rating: null, fav: 1, from: "The Lantern Coast", updated: "2026-03-14",
    desc: "A harbour pilot who knows every rock on the coast by name, and trusts no one who doesn't." },
  { id: "d-char-pip", title: "Pip the Lamplighter", type: "char", status: "done", rating: null, fav: 2, from: "Hollow Lighthouse", updated: "2026-05-03" },
  { id: "d-char-wren", title: "Professor Odile Wren", type: "char", status: "done", rating: null, fav: 3, from: "Starfall Academy", updated: "2025-12-20" },
];

const maraItems = [
  { id: "m-1", title: "The Lantern Coast", type: "tv", status: "done", rating: 8.6, fav: 1, cover: "lantern-coast.svg", review: "Mara's own review, which stays private", note: "Mara's private note" },
  { id: "m-2", title: "Velvet Static", type: "tv", status: "done", rating: 8.1, fav: 2, cover: "velvet-static.svg", desc: "A description that is never shared publicly." },
  { id: "m-3", title: "Paper Satellites", type: "film", status: "done", rating: 9.5, fav: 1, cover: "paper-satellites.svg" },
  { id: "m-4", title: "Orchard of Echoes", type: "book", status: "done", rating: 9.0, fav: 1, cover: "orchard-of-echoes.svg", quotes: [q("A quote that stays private.", "Mara")] },
  { id: "m-5", title: "Hollow Lighthouse", type: "game", status: "active", rating: null, fav: 1, cover: "hollow-lighthouse.svg" },
  { id: "m-6", title: "Lowtide Radio", type: "anime", status: "done", rating: 7.9, fav: 1 },
  { id: "m-7", title: "Moth & Meridian", type: "manga", status: "planned", rating: null, fav: 0 },
  { id: "m-8", title: "The Keeper", type: "char", status: "done", rating: null, fav: 1, from: "Hollow Lighthouse" },
];

export const DEMO = {
  // The demo account: Robin, a fictional collector. A visitor's changes to it are kept in their own browser.
  visitor: { profile: { name: "Robin", handle: "robin", visibility: "private" }, covers: "robin/", items: visitorItems },
  // Other demo people. Mara's covers share some file names with Robin's on purpose: each person's images stay their own.
  others: [{ user_id: "demo-mara", profile: { name: "Mara", handle: "mara", visibility: "public" }, covers: "mara/", items: maraItems }],
};
