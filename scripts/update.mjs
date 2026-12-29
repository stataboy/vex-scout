// Downloads new VEX results and rewrites the site's data files. GitHub runs this on a schedule.
import { createClient } from "@libsql/client";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { vexClient } from "../lib/vex.js";
import { createTables, setup, tagEventRegions } from "../lib/store.js";
import { updateVexU } from "../lib/vexu.js";
import { fetchEvents, fillRanks, syncAll } from "../lib/sync.js";
import { syncAwards } from "../lib/awards.js";
import { eventDay, playingNow, saveCalendar, syncRosters } from "../lib/calendar.js";
import { seasonRecords } from "../lib/records.js";
import { exportSite } from "../lib/export.js";
import { readStreams, streamStarts } from "../lib/videos.js";
import { checkWebcasts, pastWebcasts } from "../lib/webcasts.js";

const season = process.env.VEX_SEASON_ID || "204"; // V5RC Override 2026-27
const minutes = Number(process.env.TIME_LIMIT_MINUTES || 300);
// Tells the workflow whether the data files are fresh and worth putting online.
const report = (fresh) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `fresh=${fresh}\n`);

const key = process.env.VEX_API_KEY?.trim();
if (!key) {
  console.log("No VEX_API_KEY secret yet, so the site keeps the data saved in the repository.");
  report(false);
  process.exit(0);
}
mkdirSync("data", { recursive: true });
const db = createClient({ url: "file:data/vex.db", timeout: 15000 });
await setup(db, { levels: true }); // from Override on, middle school teams are ranked and keep skills scores
await createTables(db);
const meta = async (k) => (await db.execute({ sql: `SELECT value FROM meta WHERE key=?`, args: [k] })).rows[0]?.value;
const setMeta = (k, v) => db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES (?,?)`, args: [k, v] });
const complete = await meta("complete"); // set once a whole season has been downloaded
const api = vexClient({ key, patience: 5000 });
let events = [], result, live = new Set(), quick = false; // quick: matches are being played, so those come first and everything else is kept short
try {
  events = await fetchEvents(api, season);
  if (!events.length) throw new Error(`VEX returned no events for season ${season}.`);
  await saveCalendar(db, events);
  const tagged = await meta("regions_at");
  live = await playingNow(db, events);
  quick = Boolean(complete) && live.size > 0;
  console.log("Events being played now:", live.size);
  if (!tagged || Date.now() - Date.parse(tagged) > (quick ? 3 : 1) * 864e5) { // once a day is plenty
    const found = await tagEventRegions(api, db, season, events.length);
    console.log("Split regions matched:", Object.values(found).filter(Boolean).length);
    await setMeta("regions_at", new Date().toISOString());
  }
  result = await syncAll(api, db, events, { log: console.log, until: Date.now() + minutes * 60_000, live, ...(quick && { rest: 20_000 }) });
} catch (e) {
  if (!e.limited) { report(false); throw e; }
  console.log("VEX asked us to slow down.");
  result = { ranOut: true };
}
console.log(result);
if (result.ranOut && !complete) {
  console.log("The first full download is not finished. The next run carries on from here.");
  report(false);
  process.exit(0);
}
if (!result.ranOut && !result.failed) await setMeta("complete", new Date().toISOString());

// If VEX had trouble, keep the site as it is rather than publish results with holes in them.
if (result.failed > 0.05 * events.length) {
  console.log(`${result.failed} events could not be downloaded, so nothing was published. The next run tries again.`);
  report(false);
  process.exit(0);
}
// Results come first. Awards and team lists get up to ten minutes each a run.
if (!result.ranOut) {
  const share = quick ? 12_000 : Math.min(10, minutes) * 60_000;
  console.log("Awards:", await syncAwards(api, db, { log: console.log, until: Date.now() + share }));
  console.log("Places in the tables:", await fillRanks(api, db, events, Date.now() + (quick ? 6000 : Math.min(8, minutes) * 60_000)));
  console.log("Team lists:", await syncRosters(api, db, { log: console.log, until: Date.now() + share }));
}
const starts = await streamStarts(Object.values(readStreams()).flat().map((s) => s.id), JSON.parse((await meta("streams")) ?? "{}"));
await setMeta("streams", JSON.stringify(starts));
const casts = await checkWebcasts(meta, setMeta, { log: console.log });
{ const f = Object.values(casts.facts), n = (k) => f.filter((x) => (x ? x[0] : 0) === k).length;
  console.log(`Events with a watch link: ${Object.keys(casts.links).length}. Videos live now: ${n(1)}, recorded: ${n(2)}, still to come: ${n(3)}, gone: ${n(0)}.`); }
console.log("Past events with a watch link:", Object.keys(pastWebcasts(casts)).length);
const saved = await exportSite(db, "site", undefined, starts, casts, live, JSON.parse(readFileSync("lib/last-season.json", "utf8")));
console.log(saved ?? "No results yet, so nothing was published.");
if (saved) try { writeFileSync("site/records.json", JSON.stringify(seasonRecords("site")) + "\n"); } catch (e) { console.log("Records were skipped this time:", e.message); }
// VEX U comes last and by itself, so trouble there never holds up the main results.
if (saved) try {
  const u = await updateVexU(api, db, { until: Date.now() + Math.min(15, minutes) * 60_000, log: console.log, casts, quick });
  if (u.live) live.add("VEX U");
  console.log("VEX U:", u);
} catch (e) { console.log("VEX U was skipped this time:", e.message); }
report(Boolean(saved));
// While matches are being played the workflow starts itself again right away, and on the rest of an event day after six minutes.
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `live=${live.size ? "now" : eventDay(events) ? "today" : "no"}\n`);
console.log("Tournament today:", eventDay(events));
