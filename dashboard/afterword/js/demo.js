// Afterword demo backend: the same interface as the Supabase backend in backend.js, run entirely in this browser on
// the fictional data in demo-data.js. Nothing is sent anywhere, so the demo works with no account and no network.
//
// It keeps the real backend's rules where a visitor can see them:
//   - the visitor is signed in as the demo account straight away, and its changes are kept in this browser only
//   - images are private: each person's covers come from their own folder, by temporary address
//   - a public profile shares only what public_profile() in supabase/schema.sql shares (no descriptions, reviews,
//     quotes or notes), and a private profile is "not found"
//   - profile addresses are unique, and an entry id must be safe as a database path
// reset() puts everything back to the fictional starting collection.
import { DEMO } from "./demo-data.js";
import { ID_RE } from "./model.js";

const KEY = "afterword.demo.v1", VISITOR = "demo-visitor", LATENCY = 180;
const COVERS = new URL("../demo/covers/", import.meta.url).href;
const clone = o => JSON.parse(JSON.stringify(o));
const wait = ms => new Promise(r => setTimeout(r, ms));

const startState = () => ({ v: 1, items: Object.fromEntries(DEMO.visitor.items.map(i => [i.id, clone(i)])), profile: clone(DEMO.visitor.profile), uploads: {} });
function readState() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1 && s.items && s.profile && s.uploads) return s } catch (e) {}
  return startState();
}

// Removes the demo's saved state and the app's copy of the demo account from this browser.
export function resetDemo() {
  try { for (const k of Object.keys(localStorage)) if (k === KEY || (k.startsWith("afterword.app.") && k.endsWith("." + VISITOR))) localStorage.removeItem(k) } catch (e) {}
}

// The fields a public profile shares: the same list as public_profile() in supabase/schema.sql.
const shared = i => ({ id: i.id, title: i.title, type: i.type, status: i.status, rating: i.rating ?? null, fav: i.fav || 0, cover: i.cover || "", from: i.from || "" });

export function makeDemo() {
  let state = readState();
  const user = { id: VISITOR, email: "" }, listeners = new Set();
  const bundled = new Set(DEMO.visitor.items.flatMap(i => [i.cover, i.backdrop]).filter(Boolean));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); return true } catch (e) { return false } };
  const emit = () => listeners.forEach(fn => fn());
  // another tab of the same browser changed the demo: show it here too, as live updates would
  window.addEventListener("storage", e => { if (e.key === KEY) { state = readState(); emit() } });

  const snapshot = () => ({ metadata: { fromCache: false }, docs: Object.keys(state.items).sort().map(id => ({ id, data: () => clone(state.items[id]) })) });
  const write = async change => {
    await wait(LATENCY);
    const before = clone(state.items);
    change();
    if (!save()) { state.items = before; throw new Error("This browser's storage is full") }
    emit();
  };
  const items = {
    doc: id => ({
      set: data => { if (!ID_RE.test(id)) return Promise.reject(new Error("Unsafe entry id")); return write(() => { state.items[id] = clone(data) }) },
      delete: () => write(() => { delete state.items[id] }),
    }),
    onSnapshot(fn, onError) {
      let live = true;
      const send = () => { if (live) try { fn(snapshot()) } catch (e) { onError && onError(e) } };
      listeners.add(send);
      wait(LATENCY * 2).then(send);
      return () => { live = false; listeners.delete(send) };
    },
  };

  const person = handle => {
    const h = String(handle || "").toLowerCase();
    if (state.profile.handle === h) return { user_id: VISITOR, profile: state.profile, items: Object.values(state.items) };
    const o = DEMO.others.find(p => p.profile.handle === h);
    return o ? { user_id: o.user_id, profile: o.profile, items: o.items } : null;
  };

  return {
    mode: "cloud",
    demo: true,
    user: () => user,
    linkIssue: () => "",
    onAuth(fn) { setTimeout(() => fn(user), 0) },
    async signIn() { throw new Error("Sign-in is switched off in this demo") },
    async signOut() { resetDemo(); state = readState() },
    reset() { resetDemo(); location.reload() },
    db: { collection: name => { if (name !== "items") throw new Error("Unknown collection " + name); return items } },
    assets: {
      async upload(blob) {
        const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("The image couldn't be read")); r.readAsDataURL(blob) });
        await wait(LATENCY);
        const id = "up-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + ".jpg";
        state.uploads[id] = url;
        if (!save()) { delete state.uploads[id]; throw new Error("This browser's storage is full. Reset the demo to make room") }
        return { id };
      },
    },
    // Temporary addresses for images. Your own: the demo covers and your uploads. Someone else's: only while their profile is public.
    async sign(ids, owner) {
      await wait(LATENCY);
      const out = new Map(), who = owner || VISITOR;
      if (who === VISITOR) { for (const id of ids) { if (state.uploads[id]) out.set(id, state.uploads[id]); else if (bundled.has(id)) out.set(id, COVERS + DEMO.visitor.covers + id) } return out }
      const o = DEMO.others.find(p => p.user_id === who);
      if (o && o.profile.visibility === "public") for (const id of ids) if (o.items.some(i => i.cover === id)) out.set(id, COVERS + o.covers + id);
      return out;
    },
    profile: {
      async get() { await wait(LATENCY); return clone(state.profile) },
      async save(patch) {
        await wait(LATENCY);
        if (patch.handle && DEMO.others.some(p => p.profile.handle === patch.handle)) throw new Error("That profile address is taken. Try another.");
        Object.assign(state.profile, patch);
        save();
      },
    },
    async publicProfile(handle) {
      await wait(LATENCY);
      const p = person(handle);
      if (!p || p.profile.visibility !== "public") return null;
      return { user_id: p.user_id, name: p.profile.name, handle: p.profile.handle, items: p.items.map(shared) };
    },
    async deleteAccount() { resetDemo(); state = readState() },
  };
}
