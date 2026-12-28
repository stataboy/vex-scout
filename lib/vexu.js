// VEX U, the college level. It is its own program with its own events, and one team plays against one other team (each brings two robots),
// so it has its own database and its own set of site files in site/vexu, opened with ?level=vexu.
import { createClient } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { createTables, setup } from "./store.js";
import { fetchEvents, syncAll } from "./sync.js";
import { syncAwards } from "./awards.js";
import { playingNow, saveCalendar, syncRosters } from "./calendar.js";
import { exportSite } from "./export.js";

const VURC = 4, WEEK = 7 * 864e5; // VEX's number for the VEX U program

export async function updateVexU(api, mainDb, { until = Infinity, log = () => {}, now = Date.now(), file = "file:data/vexu.db", dir = "site/vexu", casts, quick = false } = {}) {
  const db = createClient({ url: file, timeout: 15000 });
  await setup(db, { program: "vexu" });
  await createTables(db);
  const meta = async (k) => (await db.execute({ sql: `SELECT value FROM meta WHERE key=?`, args: [k] })).rows[0]?.value;
  const setMeta = (k, v) => db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES (?,?)`, args: [k, String(v)] });
  let result = {}, live = new Set();
  try {
    let season = JSON.parse((await meta("season")) ?? "null");
    if (!season || now - season.at > WEEK) {
      const open = (await api.list("/seasons", { "program[]": VURC })).filter((s) => Date.parse(s.start) <= now).sort((a, b) => Date.parse(b.start) - Date.parse(a.start) || b.id - a.id)[0];
      if (!open) throw new Error("VEX lists no VEX U season.");
      if (season && season.id !== open.id) throw new Error("VEX U has moved to a new season. The saved data needs a fresh start.");
      season = { id: open.id, name: open.name, at: now };
      await setMeta("season", JSON.stringify(season));
      log("VEX U season:", open.name, open.id);
    }
    // Event towns with a known region place teams in split areas such as California.
    const points = (await mainDb.execute(`SELECT * FROM region_points`)).rows;
    if (points.length) await db.batch(points.map((p) => ({ sql: `INSERT OR REPLACE INTO region_points VALUES (?,?,?,?,?)`, args: [p.event_id, p.area, p.region, p.lat, p.lon] })), "write");
    const events = await fetchEvents(api, season.id);
    if (!events.length) throw new Error("VEX returned no VEX U events.");
    await saveCalendar(db, events);
    live = await playingNow(db, events, now);
    result = await syncAll(api, db, events, { log, until, now, live, ...((quick || live.size) && await meta("complete") && { rest: 8000 }) });
    if (!result.ranOut && result.failed <= 0.05 * events.length) await setMeta("complete", new Date(now).toISOString());
    if (!result.ranOut) {
      result.awards = await syncAwards(api, db, { log, until: quick ? Math.min(until, Date.now() + 8000) : until, now });
      result.rosters = await syncRosters(api, db, { log, until: quick ? Math.min(until, Date.now() + 8000) : until, now });
    }
  } catch (e) { log("VEX U download stopped:", e.message); result.stopped = true; }
  if (!await meta("complete")) return { ...result, note: "The first VEX U download is not finished, so it is not on the site yet." };
  mkdirSync(dir, { recursive: true });
  return { ...result, live: live.size, saved: await exportSite(db, dir, new Date(now).toISOString(), {}, casts, live) };
}
