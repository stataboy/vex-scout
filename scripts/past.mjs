// Downloads finished seasons once and saves them in site/past, where they stay. GitHub runs this from past.yml.
// A season takes hours, so the work so far is kept in data/past-SEASON.db and the next run carries on from it.
import { createClient } from "@libsql/client";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { vexClient } from "../lib/vex.js";
import { createTables, setup, tagEventRegions } from "../lib/store.js";
import { fetchEvents, syncAll } from "../lib/sync.js";
import { syncAwards } from "../lib/awards.js";
import { saveCalendar } from "../lib/calendar.js";
import { exportSite } from "../lib/export.js";
import { applyPastFixes } from "../lib/past-fixes.js";
import { addDifficulty } from "../lib/difficulty.js";
import { hasFiles, seasonRecords } from "../lib/records.js";
import { addWorlds, isRanked, pickTop, scorer } from "../lib/worlds.js";

const OUT = "site/past", V5RC = 1, VURC = 4, DAY = 864e5;
const want = Number(process.env.SEASONS || 3), until = Date.now() + Number(process.env.TIME_LIMIT_MINUTES || 300) * 60_000;
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
if (process.argv.includes("--recount")) { // after a change to the formula: work the saved seasons out again, without VEX
  for (const d of readdirSync(OUT)) if (existsSync(path.join(OUT, d, "season.json"))) console.log(d, "teams with Worlds wins:", addWorlds(path.join(OUT, d)), "region fixes:", applyPastFixes(path.join(OUT, d), d), "regions rated:", addDifficulty(path.join(OUT, d)), pickTop(path.join(OUT, d)) ?? "", existsSync(path.join(OUT, d, "vexu", "teams.json")) ? addDifficulty(path.join(OUT, d, "vexu"), { vexu: true }) : "");
  summarize();
  process.exit();
}
// While this file is in the repository, nothing is downloaded and the workflow does not start itself again.
if (existsSync("past-paused.txt")) {
  console.log("Past seasons are on hold:", readFileSync("past-paused.txt", "utf8").trim());
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "changed=\nleft=0\n");
  process.exit();
}
const key = process.env.VEX_API_KEY?.trim();
if (!key) throw new Error("There is no VEX_API_KEY secret.");
// The live update shares the key and comes first, so this looks at the site once a minute and
// goes slowly while new scores are coming in, gently while an event is on but quiet, and fast when nothing is being played.
const FAST = Number(process.env.GAP || 750), GENTLE = 1300, SLOW = 2600, QUIET = 10 * 60_000;
let gapNow = FAST, looked = 0, scores = "", newAt = 0;
async function look() {
  looked = Date.now();
  try {
    const x = await (await fetch(`https://stataboy.github.io/vex-scout/live/index.json?t=${looked}`, { signal: AbortSignal.timeout(8000) })).json();
    const on = Object.keys(x.events).length && looked - Date.parse(x.updated) < 20 * 60_000, now = JSON.stringify(x.events);
    if (on && now !== scores) newAt = looked;
    scores = now;
    gapNow = !on ? FAST : looked - newAt < QUIET ? SLOW : GENTLE;
  } catch { gapNow = GENTLE; }
}
const gap = async () => {
  if (process.env.GAP) return FAST;
  if (Date.now() - looked > 60_000) await look();
  return gapNow;
};
const api = vexClient({ key, gap });
mkdirSync("data", { recursive: true });
mkdirSync(OUT, { recursive: true });

// "VRC 2023-2024: Over Under" becomes { years: "2023-24", game: "Over Under" }
const describe = (s) => {
  const y = /(20\d\d)\D+(?:20)?(\d\d)\b/.exec(s.name), from = y?.[1] ?? s.years_start, to = y?.[2] ?? String(s.years_end).slice(2);
  return { id: s.id, years: `${from}-${to}`, game: (/:\s*(.+)$/.exec(s.name)?.[1] ?? "").trim() };
};
// VEX lists results for the 2020 World Championship, but it was canceled: they come from a computer simulation, the "Fantasy Robotics Tournament".
const NOT_PLAYED = new Set(["RE-VRC-19-8378", "RE-VRC-19-8379", "RE-VEXU-19-8380"]);
const REDO = { "2019-20": 1 }; // saved seasons to work out again after a correction, with a number to raise next time
const today = new Date().toISOString().slice(0, 10), now = Number(today.slice(0, 4)) - (today.slice(5) < "05-15" ? 1 : 0);
const college = new Map((await api.list("/seasons", { "program[]": VURC })).map(describe).map((s) => [s.years, s.id]));
const seasons = (await api.list("/seasons", { "program[]": V5RC })).map(describe)
  .filter((s) => Number(s.years.slice(0, 4)) < now).sort((a, b) => (a.years < b.years ? 1 : -1)).slice(0, want).map((s) => ({ ...s, u: college.get(s.years) }));
console.log("Seasons wanted:", seasons.map((s) => `${s.years} ${s.game} (${s.id})`).join(", "));

// One level of one season: high school and middle school together, or VEX U. True when it is saved.
async function download(s, vexu = false) {
  const id = vexu ? s.u : s.id, dir = path.join(OUT, s.years, vexu ? "vexu" : ""), label = `${s.years}${vexu ? " VEX U" : ""}`;
  const db = createClient({ url: `file:data/past-${id}.db`, timeout: 15000 });
  await setup(db, vexu ? { program: "vexu" } : { levels: true }); // like the live season: middle school teams are ranked too
  await createTables(db);
  const meta = async (k) => (await db.execute({ sql: `SELECT value FROM meta WHERE key=?`, args: [k] })).rows[0]?.value;
  const all = await fetchEvents(api, id), events = all.filter((e) => !NOT_PLAYED.has(e.sku));
  if (!events.length) return null;
  await saveCalendar(db, events);
  for (const e of all.filter((e) => NOT_PLAYED.has(e.sku))) {
    await db.batch(["DELETE FROM match_teams WHERE match_id IN (SELECT id FROM matches WHERE event_id=?)",
      ...["matches", "skills", "skills_all", "standings", "standings_done", "region_points", "event_regions"].map((t) => `DELETE FROM ${t} WHERE event_id=?`),
      "DELETE FROM events WHERE id=?"].map((sql) => ({ sql, args: [e.id] })), "write");
    for (const t of ["awards", "awards_checked"]) await db.execute({ sql: `DELETE FROM ${t} WHERE event_id=?`, args: [e.id] }).catch(() => {}); // not made yet in a new file
    console.log(`Left out, because it was never played: ${e.name}`);
  }
  if (vexu) { // event towns with a known region place teams in split areas such as California
    const points = (await createClient({ url: `file:data/past-${s.id}.db` }).execute(`SELECT * FROM region_points`)).rows;
    if (points.length) await db.batch(points.map((p) => ({ sql: `INSERT OR REPLACE INTO region_points VALUES (?,?,?,?,?)`, args: [p.event_id, p.area, p.region, p.lat, p.lon] })), "write");
  } else if (!await meta("regions_at")) {
    await tagEventRegions(api, db, id, events.length);
    await db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES ('regions_at', ?)`, args: [new Date().toISOString()] });
  }
  // Events that fail are tried once more before giving up on them.
  let r;
  for (let pass = 0; pass < 2; pass++) { r = await syncAll(api, db, events, { log: console.log, until }); if (r.ranOut || !r.failed) break; }
  console.log(label, r);
  if (r.ranOut) return false;
  if (r.failed > Math.max(1, 0.02 * events.length)) { console.log(`${r.failed} events are missing, so ${label} is not saved yet.`); return false; }
  for (let pass = 0; pass < 2; pass++) { // the second pass picks up any that failed
    const a = await syncAwards(api, db, { log: console.log, until });
    console.log(label, "awards:", a);
    if (Date.now() > until) return false;
    if (!a.left) break;
  }
  // Ratings lean on recent matches, so work them out as they stood when the season ended.
  const last = (await db.execute(`SELECT MAX(at) at FROM matches WHERE scored=1 AND round<>1`)).rows[0]?.at;
  if (!last) return null;
  mkdirSync(dir, { recursive: true });
  const n = await exportSite(db, dir, new Date(Date.parse(last) + DAY).toISOString());
  if (!n) return null;
  n.matches -= dropEmpty(dir);
  if (!vexu) {
    applyPastFixes(dir, s.years);
    addDifficulty(dir); // again, now that every team is in its place
    pickTop(dir);
    note(s, { game: s.game, teams: n.teams, events: n.events, matches: n.matches, levels: 1 });
  }
  console.log(`Saved ${label}:`, n);
  return true;
}
const card = (s) => { const f = path.join(OUT, s.years, "season.json"); return existsSync(f) ? read(f) : {}; };
const note = (s, more) => writeFileSync(path.join(OUT, s.years, "season.json"), JSON.stringify({ years: s.years, ...card(s), ...more }) + "\n");

// Some old events list matches with no teams and no score. Those go; matches with a score stay, even where VEX does not say who played.
export function dropEmpty(dir) {
  const f = path.join(dir, "matches.json"), [events, ...l] = read(f), kept = l.filter((m) => m[6].length || m[7].length || m[4] || m[5]);
  if (kept.length < l.length) writeFileSync(f, `[\n${[events, ...kept].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  return l.length - kept.length;
}

// seasons.json lists what is here. teams.json holds one line per team and season, for the profiles.
export function summarize(out = OUT) {
  const list = readdirSync(out).filter((d) => existsSync(path.join(out, d, "season.json"))).sort().reverse().map((d) => read(path.join(out, d, "season.json")));
  const all = {};
  list.forEach(({ years }, at) => {
    const [info, ...teams] = read(path.join(out, years, "teams.json")), won = new Map();
    for (const [, l] of read(path.join(out, years, "awards.json")).slice(1)) for (const [, , winners] of l) for (const k of winners) if (typeof k === "number") won.set(k, (won.get(k) ?? 0) + 1);
    const score = scorer(info), rank = new Map(); // each level is ranked by itself
    for (const ms of info.levels ? [0, 1] : [0]) teams.filter((t) => t[5] === ms && isRanked(t.with(5, 0), info.min)).map((t) => [t[0], score(t)]).sort((a, b) => b[1] - a[1]).forEach(([n], i) => rank.set(n, i + 1));
    teams.forEach((t, i) => { if (t[6] + t[7] + t[8] || t[11] || won.get(i)) (all[t[0].toUpperCase()] ??= []).push([at, t[6], t[7], t[8], rank.get(t[0]) ?? 0, t[11], won.get(i) ?? 0]); });
  });
  writeFileSync(path.join(out, "records.json"), `[\n${list.filter((s) => hasFiles(path.join(out, s.years))).map((s) => JSON.stringify({ years: s.years, game: s.game, ...seasonRecords(path.join(out, s.years)) })).join(",\n")}\n]\n`);
  writeFileSync(path.join(out, "seasons.json"), JSON.stringify(list) + "\n");
  writeFileSync(path.join(out, "teams.json"), `{\n${Object.entries(all).map(([n, l]) => `${JSON.stringify(n)}:${JSON.stringify(l)}`).join(",\n")}\n}\n`);
  return list;
}

// A season is finished when its season.json has "levels" (middle school ranked) and "vexu" (1, or 0 if VEX has no results).
const NONE = "data/past-none.json", none = existsSync(NONE) ? read(NONE) : [];
const finished = (s) => none.includes(s.years) || (card(s).levels === 1 && card(s).vexu !== undefined && (card(s).redo ?? 0) >= (REDO[s.years] ?? 0));
const changed = [];
for (const s of seasons) {
  if (finished(s)) { console.log(`${s.years} is finished.`); continue; }
  if (Date.now() > until) break;
  try {
    if (card(s).levels !== 1 || (card(s).redo ?? 0) < (REDO[s.years] ?? 0)) {
      const ok = await download(s);
      if (ok === null) { console.log(`VEX has no results for ${s.years}.`); none.push(s.years); writeFileSync(NONE, JSON.stringify(none)); continue; }
      if (!ok) { if (Date.now() > until) break; continue; }
      changed.push(s.years);
    }
    const u = s.u ? await download(s, true) : null;
    if (u !== false) { note(s, { vexu: u ? 1 : 0, ...(REDO[s.years] && { redo: REDO[s.years] }) }); if (!changed.includes(s.years)) changed.push(s.years); }
  } catch (e) {
    if (e.limited) { console.log("VEX asked us to slow down. The next run carries on."); break; }
    console.log(`${s.years} stopped: ${e.message}`); // the next run tries again; other seasons do not have to wait
    continue;
  }
  if (changed.length) break; // one season per run, so it goes on the site right away
}
if (changed.length) console.log("Past seasons on the site:", summarize().map((s) => s.years).join(", "));
const left = seasons.filter((s) => !finished(s)).length;
console.log(left ? `${left} still to do.` : "All past seasons are finished.");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed.join(" ")}\nleft=${left}\n`);
