// Downloads new VEX results and rewrites the site's data files. GitHub runs this on a schedule.
import { createClient } from "@libsql/client";
import { appendFileSync, mkdirSync } from "node:fs";
import { vexClient } from "../lib/vex.js";
import { createTables, tagEventRegions } from "../lib/store.js";
import { fetchEvents, syncAll } from "../lib/sync.js";
import { exportSite } from "../lib/export.js";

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
await createTables(db);
const api = vexClient({ key });
const events = await fetchEvents(api, season);
if (!events.length) throw new Error(`VEX returned no events for season ${season}.`);

const tagged = (await db.execute(`SELECT value FROM meta WHERE key='regions_at'`)).rows[0]?.value;
if (!tagged || Date.now() - Date.parse(tagged) > 864e5) { // once a day is plenty
  const found = await tagEventRegions(api, db, season, events.length);
  console.log("Split regions matched:", Object.values(found).filter(Boolean).length);
  await db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES ('regions_at', ?)`, args: [new Date().toISOString()] });
}
const result = await syncAll(api, db, events, { log: console.log, until: Date.now() + minutes * 60_000 });
console.log(result);
if (result.ranOut) {
  console.log("Out of time before every event was downloaded. The next run carries on from here.");
  report(false);
  process.exit(0);
}

// If VEX had trouble, keep the site as it is rather than publish results with holes in them.
if (result.failed > 0.05 * events.length) {
  console.log(`${result.failed} events could not be downloaded, so nothing was published. The next run tries again.`);
  report(false);
  process.exit(0);
}
const saved = await exportSite(db, "site");
console.log(saved ?? "No results yet, so nothing was published.");
report(Boolean(saved));
