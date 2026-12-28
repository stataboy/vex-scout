// Downloads finished seasons once and saves them in site/past, where they stay. GitHub runs this from past.yml.
// A season takes hours, so the work so far is kept in data/past-SEASON.db and the next run carries on from it.
import { createClient } from "@libsql/client";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { vexClient } from "../lib/vex.js";
import { createTables, tagEventRegions } from "../lib/store.js";
import { fetchEvents, syncAll } from "../lib/sync.js";
import { syncAwards } from "../lib/awards.js";
import { saveCalendar } from "../lib/calendar.js";
import { exportSite } from "../lib/export.js";
import { applyPastFixes } from "../lib/past-fixes.js";
import { addDifficulty } from "../lib/difficulty.js";
import { addWorlds, isRanked, scoreRow } from "../lib/worlds.js";

const OUT = "site/past", V5RC = 1, DAY = 864e5;
const want = Number(process.env.SEASONS || 3), until = Date.now() + Number(process.env.TIME_LIMIT_MINUTES || 300) * 60_000;
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
if (process.argv.includes("--recount")) { // after a change to the formula: work the saved seasons out again, without VEX
  for (const d of readdirSync(OUT)) if (existsSync(path.join(OUT, d, "season.json"))) console.log(d, "teams with Worlds wins:", addWorlds(path.join(OUT, d)), "region fixes:", applyPastFixes(path.join(OUT, d), d), "regions rated:", addDifficulty(path.join(OUT, d)));
  summarize();
  process.exit();
}
const key = process.env.VEX_API_KEY?.trim();
if (!key) throw new Error("There is no VEX_API_KEY secret.");
// Slower than the live update, which shares the key and should not have to wait.
const api = vexClient({ key, gap: Number(process.env.GAP || 1300) });
mkdirSync("data", { recursive: true });
mkdirSync(OUT, { recursive: true });

// "VRC 2023-2024: Over Under" becomes { years: "2023-24", game: "Over Under" }
const describe = (s) => {
  const y = /(20\d\d)\D+(?:20)?(\d\d)\b/.exec(s.name), from = y?.[1] ?? s.years_start, to = y?.[2] ?? String(s.years_end).slice(2);
  return { id: s.id, years: `${from}-${to}`, game: (/:\s*(.+)$/.exec(s.name)?.[1] ?? "").trim() };
};
const today = new Date().toISOString().slice(0, 10), now = Number(today.slice(0, 4)) - (today.slice(5) < "05-15" ? 1 : 0);
const seasons = (await api.list("/seasons", { "program[]": V5RC })).map(describe)
  .filter((s) => Number(s.years.slice(0, 4)) < now).sort((a, b) => (a.years < b.years ? 1 : -1)).slice(0, want);
console.log("Seasons wanted:", seasons.map((s) => `${s.years} ${s.game} (${s.id})`).join(", "));

async function download(s) {
  const db = createClient({ url: `file:data/past-${s.id}.db`, timeout: 15000 });
  await createTables(db);
  const meta = async (k) => (await db.execute({ sql: `SELECT value FROM meta WHERE key=?`, args: [k] })).rows[0]?.value;
  const events = await fetchEvents(api, s.id);
  if (!events.length) throw new Error(`VEX returned no events for ${s.years}.`);
  await saveCalendar(db, events);
  if (!await meta("regions_at")) {
    await tagEventRegions(api, db, s.id, events.length);
    await db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES ('regions_at', ?)`, args: [new Date().toISOString()] });
  }
  // Events that fail are tried once more before giving up on them.
  let r;
  for (let pass = 0; pass < 2; pass++) { r = await syncAll(api, db, events, { log: console.log, until }); if (r.ranOut || !r.failed) break; }
  console.log(s.years, r);
  if (r.ranOut) return false;
  if (r.failed > 0.02 * events.length) { console.log(`${r.failed} events are missing, so ${s.years} is not saved yet.`); return false; }
  for (let pass = 0; pass < 2; pass++) { // the second pass picks up any that failed
    const a = await syncAwards(api, db, { log: console.log, until });
    console.log(s.years, "awards:", a);
    if (Date.now() > until) return false;
    if (!a.left) break;
  }
  // Ratings lean on recent matches, so work them out as they stood when the season ended.
  const last = (await db.execute(`SELECT MAX(at) at FROM matches WHERE scored=1 AND round<>1`)).rows[0]?.at;
  if (!last) throw new Error(`No results for ${s.years}.`);
  const dir = path.join(OUT, s.years);
  mkdirSync(dir, { recursive: true });
  const n = await exportSite(db, dir, new Date(Date.parse(last) + DAY).toISOString());
  if (!n) throw new Error(`Nothing to save for ${s.years}.`);
  applyPastFixes(dir, s.years);
  addDifficulty(dir); // again, now that every team is in its place
  writeFileSync(path.join(dir, "season.json"), JSON.stringify({ years: s.years, game: s.game, teams: n.teams, events: n.events, matches: n.matches }) + "\n");
  console.log(`Saved ${s.years}:`, n);
  return true;
}

// seasons.json lists what is here. teams.json holds one line per team and season, for the profiles.
export function summarize(out = OUT) {
  const list = readdirSync(out).filter((d) => existsSync(path.join(out, d, "season.json"))).sort().reverse().map((d) => read(path.join(out, d, "season.json")));
  const all = {};
  list.forEach(({ years }, at) => {
    const teams = read(path.join(out, years, "teams.json")).slice(1), won = new Map();
    for (const [, l] of read(path.join(out, years, "awards.json")).slice(1)) for (const [, , winners] of l) for (const k of winners) if (typeof k === "number") won.set(k, (won.get(k) ?? 0) + 1);
    const rank = new Map(teams.filter((t) => isRanked(t)).map((t) => [t[0], scoreRow(t)]).sort((a, b) => b[1] - a[1]).map(([n], i) => [n, i + 1]));
    teams.forEach((t, i) => { if (t[6] + t[7] + t[8] || t[11] || won.get(i)) (all[t[0].toUpperCase()] ??= []).push([at, t[6], t[7], t[8], rank.get(t[0]) ?? 0, t[11], won.get(i) ?? 0]); });
  });
  writeFileSync(path.join(out, "seasons.json"), JSON.stringify(list) + "\n");
  writeFileSync(path.join(out, "teams.json"), `{\n${Object.entries(all).map(([n, l]) => `${JSON.stringify(n)}:${JSON.stringify(l)}`).join(",\n")}\n}\n`);
  return list;
}

const saved = (s) => existsSync(path.join(OUT, s.years, "season.json"));
let added = 0;
for (const s of seasons) {
  if (saved(s)) { console.log(`${s.years} is already saved.`); continue; }
  if (Date.now() > until) break;
  // One season per run, so it goes on the site right away. The next run takes the next season.
  try { if (await download(s)) added++; break; } catch (e) {
    if (!e.limited) throw e;
    console.log("VEX asked us to slow down. The next run carries on.");
    break;
  }
}
if (added) console.log("Past seasons on the site:", summarize().map((s) => s.years).join(", "));
const left = seasons.filter((s) => !saved(s)).length;
console.log(left ? `${left} still to download.` : "All past seasons are saved.");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `added=${added}\nleft=${left}\n`);
