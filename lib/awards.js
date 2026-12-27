// Awards from finished events, and which of them send a team on to a championship.
import { isCanceled } from "./calendar.js";
const HOUR = 36e5, DAY = 24 * HOUR;

export async function createAwards(db) {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS awards (id INTEGER, event_id INTEGER, place INTEGER, title TEXT, leads_to TEXT, team_id INTEGER, number TEXT, PRIMARY KEY (event_id, id, team_id))`,
    `CREATE TABLE IF NOT EXISTS awards_checked (event_id INTEGER PRIMARY KEY, at TEXT, final INTEGER)`,
  ], "write");
}

// VEX adds "(V5)" or "(VRC/VEXU/VAIRC)" style endings to award names.
const title = (t) => String(t ?? "").replace(/\s*\((?=[^)]*(?:VRC|V5|VEX|VAIRC))[^)]*\)\s*$/i, "").trim();

export async function syncAwards(api, db, { now = Date.now(), until = Infinity, log = () => {} } = {}) {
  await createAwards(db);
  const today = new Date(now).toISOString().slice(0, 10);
  const due = (await db.execute({ sql: `SELECT c.id, c.name, c.end, c.level, a.at, a.final FROM calendar c LEFT JOIN awards_checked a ON a.event_id=c.id
    WHERE c.end<=? AND COALESCE(a.final,0)=0 ORDER BY a.at IS NOT NULL, c.level='Signature' DESC, c.end DESC, c.id`, args: [today] })).rows
    .filter((e) => !isCanceled(e.name) && (!e.at || now - Date.parse(e.at) > (now - Date.parse(e.end) < 3 * DAY ? 2 * HOUR : DAY)));
  let saved = 0, failed = 0;
  for (const e of due) {
    if (Date.now() > until) break;
    try {
      const awards = await api.list(`/events/${e.id}/awards`);
      await db.batch([
        { sql: `DELETE FROM awards WHERE event_id=?`, args: [e.id] },
        ...awards.flatMap((a) => (a.teamWinners ?? []).filter((w) => w.team).map((w) => ({ sql: `INSERT OR REPLACE INTO awards VALUES (?,?,?,?,?,?,?)`,
          args: [a.id, e.id, a.order ?? 0, title(a.title), JSON.stringify(a.qualifications ?? []), w.team.id, w.team.name ?? ""] }))),
        // Awards can be posted or corrected a few days late.
        { sql: `INSERT OR REPLACE INTO awards_checked VALUES (?,?,?)`, args: [e.id, new Date(now).toISOString(), now - Date.parse(e.end) > 10 * DAY ? 1 : 0] },
      ], "write");
      saved++;
    } catch (err) {
      failed++;
      if (err.fatal) { log(`Awards stopped early (${err.message}). The next run carries on.`); break; }
    }
  }
  return { saved, failed, left: due.length - saved };
}

// Rows for awards.json: [event code, [[award number, where it leads, [teams]], ...]]
// 1 = World Championship, 2 = region championship, 3 = both.
const leads = (s) => (/world championship/i.test(s) ? 1 : 0) + (/region championship/i.test(s) ? 2 : 0);
export async function awardRows(db, index) {
  await createAwards(db);
  const rows = (await db.execute(`SELECT a.*, c.sku FROM awards a JOIN calendar c ON c.id=a.event_id ORDER BY c.end, c.id, a.place, a.id, a.number`)).rows;
  const names = [], nameAt = new Map(), events = new Map();
  for (const r of rows) {
    r.title = title(r.title);
    if (!nameAt.has(r.title)) { nameAt.set(r.title, names.length); names.push(r.title); }
    if (!events.has(r.sku)) events.set(r.sku, new Map());
    const e = events.get(r.sku);
    if (!e.has(r.id)) e.set(r.id, [nameAt.get(r.title), leads(r.leads_to), []]);
    e.get(r.id)[2].push(index.get(r.team_id) ?? r.number);
  }
  const checked = (await db.execute(`SELECT COUNT(*) n FROM awards_checked`)).rows[0].n;
  return [{ names, checked }, ...[...events].map(([sku, a]) => [sku, [...a.values()]])];
}
