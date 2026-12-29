// The season's calendar: every event VEX lists, and who is registered for the ones still to come.
import { START_POINTS, fromEventName, placeTeams } from "./regions.js";
import { isKept } from "./store.js";
const DAY = 864e5;
const date = (ms) => new Date(ms).toISOString().slice(0, 10);

export async function createCalendar(db) {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS calendar (id INTEGER PRIMARY KEY, sku TEXT, name TEXT, start TEXT, end TEXT, city TEXT, state TEXT, country TEXT, level TEXT, roster_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS entrants (event_id INTEGER, team_id INTEGER, number TEXT, name TEXT, ms INTEGER, PRIMARY KEY (event_id, team_id))`,
  ], "write");
}

// `events` is the full list from VEX, so anything missing from it has been withdrawn.
export async function saveCalendar(db, events) {
  if (!events.length) return;
  await createCalendar(db);
  const keep = new Set(events.map((e) => e.id));
  const cols = (await db.execute(`SELECT name FROM pragma_table_info('calendar')`)).rows.map((r) => r.name);
  for (const c of ["lat", "lon"]) if (!cols.includes(c)) await db.execute(`ALTER TABLE calendar ADD COLUMN ${c} REAL`);
  const at = (e, k) => { const v = Number(e.location?.coordinates?.[k]); return v ? v : null; };
  const gone = (await db.execute(`SELECT id FROM calendar`)).rows.filter((r) => !keep.has(r.id));
  await db.batch([
    ...events.map((e) => ({ sql: `INSERT INTO calendar (id,sku,name,start,end,city,state,country,level,lat,lon) VALUES (?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET sku=excluded.sku,name=excluded.name,start=excluded.start,end=excluded.end,city=excluded.city,
        state=excluded.state,country=excluded.country,level=excluded.level,lat=excluded.lat,lon=excluded.lon`,
      args: [e.id, e.sku ?? null, e.name ?? "", e.start?.slice(0, 10) ?? null, (e.end ?? e.start)?.slice(0, 10) ?? null,
        e.location?.city ?? null, e.location?.region ?? null, e.location?.country ?? null, e.level ?? null, at(e, "lat"), at(e, "lon")] })),
    ...gone.flatMap(({ id }) => [{ sql: `DELETE FROM calendar WHERE id=?`, args: [id] }, { sql: `DELETE FROM entrants WHERE event_id=?`, args: [id] }]),
  ], "write");
}

export const isCanceled = (name) => /^\W*cancel+ed\b/i.test(name ?? "");
// The day before counts too, because it is still yesterday in some places.
export const isUpcoming = (e, now) => !isCanceled(e.name) && e.end >= date(now - DAY);

// True while a tournament is being played somewhere. Leagues that run for weeks do not count.
export const eventDay = (events, now = Date.now()) => events.some((e) => {
  const start = Date.parse(e.start), end = Date.parse(`${(e.end ?? e.start)?.slice(0, 10)}T23:59:59${e.end?.slice(19) || "Z"}`);
  return !isCanceled(e.name) && now >= start && now <= end && end - start < 5 * DAY;
});

// The events being played right now: tournaments between 7 in the morning and 10 at night where they are held,
// and any event, leagues included, with a match in the last two hours or due about now.
export async function playingNow(db, events, now = Date.now()) {
  const at = (ms) => new Date(ms).toISOString(), HOUR = 36e5;
  const ids = new Set((await db.execute({ sql: `SELECT DISTINCT event_id id FROM matches WHERE round<>1 AND ((scored=0 AND at BETWEEN ? AND ?) OR (scored=1 AND at BETWEEN ? AND ?))`,
    args: [at(now - 3 * HOUR), at(now + HOUR), at(now - 2 * HOUR), at(now + HOUR / 4)] })).rows.map((r) => r.id));
  return new Set(events.filter((e) => {
    if (isCanceled(e.name)) return false;
    if (ids.has(e.id)) return true;
    if (!eventDay([e], now)) return false;
    const zone = /([+-])(\d\d):?(\d\d)$/.exec(e.start);
    if (!zone) return true;
    const hour = new Date(now + (zone[1] === "-" ? -1 : 1) * (Number(zone[2]) + zone[3] / 60) * HOUR).getUTCHours();
    return hour >= 7 && hour < 22;
  }).map((e) => e.id));
}

// Team lists change most just before an event, so those are checked most often.
const maxAge = (e, now) => { const days = (Date.parse(e.start) - now) / DAY; return days < 7 ? DAY / 4 : days < 30 ? DAY : 3 * DAY; };

export async function syncRosters(api, db, { now = Date.now(), until = Infinity, log = () => {} } = {}) {
  const due = (await db.execute(`SELECT * FROM calendar ORDER BY roster_at IS NOT NULL, start, id`)).rows
    .filter((e) => isUpcoming(e, now) && (!e.roster_at || now - Date.parse(e.roster_at) > maxAge(e, now)));
  let saved = 0, failed = 0;
  for (const e of due) {
    if (Date.now() > until) break;
    try {
      const teams = (await api.list(`/events/${e.id}/teams`)).filter(isKept);
      await db.batch([
        { sql: `DELETE FROM entrants WHERE event_id=?`, args: [e.id] },
        ...teams.map((t) => ({ sql: `INSERT OR REPLACE INTO entrants VALUES (?,?,?,?,?)`, args: [e.id, t.id, t.number, t.team_name ?? null, t.grade === "Middle School" ? 1 : 0] })),
        { sql: `UPDATE calendar SET roster_at=? WHERE id=?`, args: [new Date(now).toISOString(), e.id] },
      ], "write");
      saved++;
    } catch (err) {
      failed++;
      if (err.fatal) { log(`Team lists stopped early (${err.message}). The next run carries on.`); break; }
    }
  }
  return { saved, failed, left: due.length - saved };
}

// Rows for events.json: events with results or awards, then anything still to come. `index` finds a team's place in teams.json.
export async function calendarRows(db, index, now = Date.now(), awarded = new Set(), scheduled = new Map(), rated = new Map()) {
  await createCalendar(db);
  const rows = async (sql) => (await db.execute(sql)).rows;
  const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const played = new Set((await rows(`SELECT DISTINCT event_id id FROM matches WHERE scored=1 AND round<>1`)).map((r) => r.id));
  const list = (await rows(`SELECT * FROM calendar ORDER BY start, id`)).filter((e) => e.sku && e.start && (played.has(e.id) || awarded.has(e.sku) || isUpcoming(e, now)));
  const tagged = new Map((await rows(`SELECT event_id, region FROM event_regions`)).map((r) => [r.event_id, r.region]));
  const points = (await rows(`SELECT area,region,lat,lon FROM region_points`)).map((p) => ({ area: p.area, region: p.region, at: [p.lat, p.lon] }));
  const placed = placeTeams(list.map((e) => ({ id: e.id, city: e.city, region: e.state, country: e.country })), [], [...START_POINTS, ...points]);
  const teams = new Map();
  for (const t of await rows(`SELECT * FROM entrants ORDER BY CAST(number AS INTEGER), number`)) {
    if (!teams.has(t.event_id)) teams.set(t.event_id, []);
    teams.get(t.event_id).push(index.get(t.team_id) ?? [clean(t.number), clean(t.name), t.ms, ...(rated.get(t.team_id) ?? [])]); // not played yet, so not in teams.json; the last two are its ratings
  }
  // For each team at each event: [team, autonomous points, strength points, qualification matches, place, division, driver skills, autonomous skills].
  // The last four are for the Excellence Award check and are left out where VEX's table was saved without places.
  const runs = new Map();
  for (const s of await rows(`SELECT event_id, team_id, type, score FROM skills`)) {
    const k = `${s.event_id} ${s.team_id}`, v = runs.get(k) ?? [0, 0];
    v[s.type === "driver" ? 0 : 1] = s.score; runs.set(k, v);
  }
  const standings = new Map();
  for (const r of await rows(`SELECT * FROM standings WHERE played>0`)) {
    if (!index.has(r.team_id)) continue;
    if (!standings.has(r.event_id)) standings.set(r.event_id, []);
    standings.get(r.event_id).push([index.get(r.team_id), r.ap, r.sp, r.played, ...(r.rank ? [r.rank, r.div ?? 0, ...(runs.get(`${r.event_id} ${r.team_id}`) ?? [])] : [])]);
  }
  // The team list is 0 until it has been downloaded. The last value is the matches still to be played.
  return list.map((e) => [e.sku, clean(e.name), e.start, e.end === e.start ? 0 : e.end, clean(e.city), clean(e.state), clean(e.country),
    tagged.get(e.id) ?? fromEventName(e.name) ?? placed.get(e.id) ?? "", e.level === "Signature" ? 1 : 0,
    isUpcoming(e, now) && e.roster_at ? teams.get(e.id) ?? [] : 0, standings.get(e.id) ?? 0, scheduled.get(e.id) ?? 0]);
}

// Where the events still to come are held, for "Competitions near me": { code: [latitude, longitude] }.
export async function eventPlaces(db, updated) {
  const cols = (await db.execute(`SELECT name FROM pragma_table_info('calendar')`)).rows.map((r) => r.name);
  if (!cols.includes("lat")) return {};
  const now = Date.parse(updated), rows = (await db.execute(`SELECT sku,name,end,lat,lon FROM calendar WHERE lat IS NOT NULL AND lon IS NOT NULL`)).rows;
  return Object.fromEntries(rows.filter((e) => e.sku && isUpcoming(e, now)).map((e) => [e.sku, [Number(e.lat.toFixed(2)), Number(e.lon.toFixed(2))]]));
}
