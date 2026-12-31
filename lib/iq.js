// VEX IQ, for elementary and middle school. Two teams play each match together and share one score, so there are no wins, no losses and no Elo.
// It has its own database (iqdata/iq.db), its own workflow (iq.yml) and its own pages (site/iq).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { START_POINTS, fromEventName, placeTeams } from "./regions.js";
import { tagEventRegions } from "./store.js";
import { eventDay, isCanceled } from "./calendar.js";
import { eventVideos } from "./videos.js";
import { CITIES, notYet } from "./past-fixes.js";

export const VIQRC = 41; // VEX's number for the program
const HOUR = 36e5, DAY = 24 * HOUR, iso = (ms) => new Date(ms).toISOString(), date = (ms) => iso(ms).slice(0, 10);
const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim(), one = (v) => Number(Number(v ?? 0).toFixed(1));
const title = (t) => clean(t).replace(/\s*\((?=[^)]*(?:IQ|VIQ))[^)]*\)\s*$/i, "").trim();

export async function createIq(db) {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
    `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, sku TEXT, name TEXT, start TEXT, end TEXT, city TEXT, state TEXT, country TEXT, level TEXT, lat REAL, lon REAL, synced_at TEXT, awards_at TEXT, roster_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY, number TEXT, name TEXT, org TEXT, city TEXT, region TEXT, country TEXT, grade TEXT)`,
    `CREATE TABLE IF NOT EXISTS matches (id INTEGER PRIMARY KEY, event_id INTEGER, division TEXT, round INTEGER, num INTEGER, name TEXT, at TEXT, score INTEGER, a INTEGER, b INTEGER)`,
    `CREATE INDEX IF NOT EXISTS matches_event ON matches(event_id)`,
    `CREATE TABLE IF NOT EXISTS skills (event_id INTEGER, team_id INTEGER, driver INTEGER, auto INTEGER, PRIMARY KEY (event_id, team_id))`,
    `CREATE TABLE IF NOT EXISTS ranks (event_id INTEGER, team_id INTEGER, division TEXT, rank INTEGER, avg REAL, high INTEGER, PRIMARY KEY (event_id, team_id))`,
    `CREATE TABLE IF NOT EXISTS awards (event_id INTEGER, id INTEGER, place INTEGER, title TEXT, leads INTEGER, team_id INTEGER, PRIMARY KEY (event_id, id, team_id))`,
    `CREATE TABLE IF NOT EXISTS entrants (event_id INTEGER, team_id INTEGER, PRIMARY KEY (event_id, team_id))`,
    `CREATE TABLE IF NOT EXISTS event_regions (event_id INTEGER PRIMARY KEY, region TEXT)`,
    `CREATE TABLE IF NOT EXISTS region_points (event_id INTEGER PRIMARY KEY, area TEXT, region TEXT, lat REAL, lon REAL)`,
  ], "write");
}

const teamRow = (t) => ({ sql: `INSERT OR REPLACE INTO teams VALUES (?,?,?,?,?,?,?,?)`,
  args: [t.id, t.number, t.team_name ?? null, t.organization ?? null, t.location?.city ?? null, t.location?.region || t.location?.country || null, t.location?.country ?? null, t.grade ?? null] });
const isTeam = (t) => /elementary|middle/i.test(t.grade ?? "");

// Tournaments between 7 in the morning and 10 at night where they are held, and leagues with a match in the last two hours or due soon.
async function playing(db, events, now) {
  const near = new Set((await db.execute({ sql: `SELECT DISTINCT event_id id FROM matches WHERE at BETWEEN ? AND ?`, args: [iso(now - 2 * HOUR), iso(now + HOUR)] })).rows.map((r) => r.id));
  return new Set(events.filter((e) => {
    if (near.has(e.id)) return true;
    if (!eventDay([e], now)) return false;
    const z = /([+-])(\d\d):?(\d\d)$/.exec(e.start), hour = z ? new Date(now + (z[1] === "-" ? -1 : 1) * (Number(z[2]) + z[3] / 60) * HOUR).getUTCHours() : 12;
    return hour >= 7 && hour < 22;
  }).map((e) => e.id));
}

// light: matches only, while the event is being played; standings and skills stay as they were.
export async function saveIqEvent(db, e, { teams, matches, rankings, skills }, now = Date.now(), light = false) {
  const q = (light ? ["matches"] : ["matches", "skills", "ranks"]).map((t) => ({ sql: `DELETE FROM ${t} WHERE event_id=?`, args: [e.id] }));
  q.push(...teams.filter(isTeam).map(teamRow));
  const stub = (t) => q.push({ sql: `INSERT OR IGNORE INTO teams (id,number) VALUES (?,?)`, args: [t.id, t.name] });
  for (const m of matches) {
    const side = m.alliances ?? [], on = side.flatMap((a) => (a.teams ?? []).filter((t) => t.team && !t.sitting).map((t) => t.team)), score = Math.max(0, ...side.map((a) => a.score ?? 0));
    if (m.round === 1) continue; // practice
    on.forEach(stub);
    // Without a score the match has not been played. VEX leaves "scored" at false in VEX IQ, so it says nothing.
    q.push({ sql: `INSERT OR REPLACE INTO matches VALUES (?,?,?,?,?,?,?,?,?,?)`, args: [m.id, e.id, m.division?.name ?? null, m.round, m.matchnum ?? 0, m.name, m.started ?? m.scheduled ?? null, score, on[0]?.id ?? null, on[1]?.id ?? null] });
  }
  const runs = new Map();
  for (const s of skills) if (s.team && ["driver", "programming"].includes(s.type)) { const v = runs.get(s.team.id) ?? [0, 0]; const i = s.type === "driver" ? 0 : 1; v[i] = Math.max(v[i], s.score ?? 0); runs.set(s.team.id, v); stub(s.team); }
  for (const [id, v] of runs) q.push({ sql: `INSERT OR REPLACE INTO skills VALUES (?,?,?,?)`, args: [e.id, id, ...v] });
  for (const r of rankings) if (r.team && r.average_points > 0) q.push({ sql: `INSERT OR REPLACE INTO ranks VALUES (?,?,?,?,?,?)`, args: [e.id, r.team.id, r.division?.name ?? null, r.rank ?? 0, r.average_points, r.high_score ?? 0] });
  q.push({ sql: `UPDATE events SET synced_at=? WHERE id=?`, args: [iso(now), e.id] });
  await db.batch(q, "write"); // all or nothing
}

// The 2020 World Championship was canceled. What VEX lists for it are simulated matches.
const simulated = (e) => /world(s| championship)/i.test(e.name ?? "") && (e.start ?? "") >= "2020-04-01" && (e.start ?? "") < "2020-07-15";
export async function updateIq(api, db, { now = Date.now(), until = Infinity, log = () => {}, season: wanted = null } = {}) { // season: a finished one, or the live season when left out
  await createIq(db);
  const meta = async (k) => (await db.execute({ sql: `SELECT value FROM meta WHERE key=?`, args: [k] })).rows[0]?.value;
  const setMeta = (k, v) => db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES (?,?)`, args: [k, String(v)] });
  let season = wanted ?? JSON.parse((await meta("season")) ?? "null");
  if (!season) {
    const open = (await api.list("/seasons", { "program[]": VIQRC })).filter((s) => Date.parse(s.start) <= now).sort((a, b) => Date.parse(b.start) - Date.parse(a.start))[0];
    season = { id: open.id, name: open.name.split(": ").pop(), years: /\d{4}-\d{4}/.exec(open.name)?.[0] };
    await setMeta("season", JSON.stringify(season));
  }
  if (wanted) await setMeta("season", JSON.stringify(wanted));
  const events = (await api.list("/events", { "season[]": season.id })).filter((e) => !simulated(e));
  if (!events.length) throw new Error("VEX returned no VEX IQ events.");
  const keep = new Set(events.map((e) => e.id)), num = (v) => Number(v) || null;
  await db.batch([
    ...events.map((e) => ({ sql: `INSERT INTO events (id,sku,name,start,end,city,state,country,level,lat,lon) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      sku=excluded.sku,name=excluded.name,start=excluded.start,end=excluded.end,city=excluded.city,state=excluded.state,country=excluded.country,level=excluded.level,lat=excluded.lat,lon=excluded.lon`,
      args: [e.id, e.sku ?? null, e.name ?? "", e.start?.slice(0, 10) ?? null, (e.end ?? e.start)?.slice(0, 10) ?? null, e.location?.city ?? null, e.location?.region ?? null, e.location?.country ?? null, e.level ?? null, num(e.location?.coordinates?.lat), num(e.location?.coordinates?.lon)] })),
    ...(await db.execute(`SELECT id FROM events`)).rows.filter((r) => !keep.has(r.id)).flatMap(({ id }) => ["events WHERE id", "matches WHERE event_id", "skills WHERE event_id", "ranks WHERE event_id", "awards WHERE event_id", "entrants WHERE event_id"].map((t) => ({ sql: `DELETE FROM ${t}=?`, args: [id] }))),
  ], "write");
  if (wanted ? !(await meta("regions_at")) : !(now - Date.parse((await meta("regions_at")) ?? 0) < 7 * DAY)) { await tagEventRegions(api, db, season.id, events.length); await setMeta("regions_at", iso(now)); }

  const saved = new Map((await db.execute(`SELECT id, synced_at, awards_at, roster_at FROM events`)).rows.map((r) => [r.id, r]));
  const stats = { events: events.length, results: 0, live: 0, awards: 0, rosters: 0, failed: 0, left: 0 };
  const age = (v) => (v ? now - Date.parse(v) : Infinity), ended = (e) => now - Date.parse(e.end ?? e.start), good = events.filter((e) => !isCanceled(e.name));
  // Results: today's tournaments every time, others until four days after they end. Leagues run for weeks, so once a day.
  const jobs = [], on = wanted ? new Set() : await playing(db, good, now), round = Number(await meta("live_round")) || 0;
  stats.playing = on.size;
  if (on.size) await setMeta("live_round", round + 1);
  for (const e of good) {
    const s = saved.get(e.id), started = Date.parse(e.start) <= now;
    if (started) {
      const today = eventDay([e], now), late = ended(e) > 0 ? ended(e) : 0, frozen = s.synced_at && Date.parse(s.synced_at) - Date.parse(e.end ?? e.start) > 4 * DAY;
      // While it is on: new match scores every time, standings and skills every third time.
      if (on.has(e.id) && s.synced_at) jobs.push([0, round % 3 ? "live" : "results", e]);
      else if (!s.synced_at || !frozen && (age(s.synced_at) > (today ? 1 : late && late < 2 * DAY ? 2 : 20) * HOUR)) jobs.push([!s.synced_at ? 1 : 2, "results", e]);
      const doneAwards = s.awards_at && Date.parse(s.awards_at) - Date.parse(e.end ?? e.start) > 10 * DAY;
      if (ended(e) > 0 && !doneAwards && age(s.awards_at) > (ended(e) < 3 * DAY ? 2 : 24) * HOUR) jobs.push([s.awards_at ? 4 : 3, "awards", e]);
    } else {
      const days = (Date.parse(e.start) - now) / DAY;
      if (age(s.roster_at) > (days < 7 ? 12 : days < 30 ? 48 : 168) * HOUR) jobs.push([5, "rosters", e]);
    }
  }
  jobs.sort((a, b) => a[0] - b[0] || (a[1] === "rosters" ? Date.parse(a[2].start) - Date.parse(b[2].start) : Date.parse(b[2].start) - Date.parse(a[2].start)));
  log(`VEX IQ: ${jobs.length} downloads to do.`);
  for (const [i, [, kind, e]] of jobs.entries()) {
    if (Date.now() > until) { stats.left = jobs.length - i; break; }
    try {
      if (kind === "live") {
        const matches = [];
        for (const d of e.divisions ?? []) matches.push(...await api.list(`/events/${e.id}/divisions/${d.id}/matches`));
        if (matches.length) await saveIqEvent(db, e, { teams: [], matches, rankings: [], skills: [] }, Date.now(), true);
      } else if (kind === "results") {
        const teams = await api.list(`/events/${e.id}/teams`), matches = [], rankings = [];
        for (const d of e.divisions ?? []) { matches.push(...await api.list(`/events/${e.id}/divisions/${d.id}/matches`)); }
        if (matches.length) for (const d of e.divisions ?? []) rankings.push(...await api.list(`/events/${e.id}/divisions/${d.id}/rankings`));
        await saveIqEvent(db, e, { teams, matches, rankings, skills: teams.length ? await api.list(`/events/${e.id}/skills`) : [] });
      } else if (kind === "awards") {
        const l = await api.list(`/events/${e.id}/awards`);
        await db.batch([{ sql: `DELETE FROM awards WHERE event_id=?`, args: [e.id] },
          ...l.flatMap((a) => (a.teamWinners ?? []).filter((w) => w.team).flatMap((w) => [{ sql: `INSERT OR IGNORE INTO teams (id,number) VALUES (?,?)`, args: [w.team.id, w.team.name] },
            { sql: `INSERT OR REPLACE INTO awards VALUES (?,?,?,?,?,?)`, args: [e.id, a.id, a.order ?? 0, title(a.title), (a.qualifications ?? []).some((x) => /world championship/i.test(x)) ? 1 : 0, w.team.id] }])),
          { sql: `UPDATE events SET awards_at=? WHERE id=?`, args: [iso(Date.now()), e.id] }], "write");
      } else {
        const l = (await api.list(`/events/${e.id}/teams`)).filter(isTeam);
        await db.batch([{ sql: `DELETE FROM entrants WHERE event_id=?`, args: [e.id] }, ...l.flatMap((t) => [teamRow(t), { sql: `INSERT OR REPLACE INTO entrants VALUES (?,?)`, args: [e.id, t.id] }]),
          { sql: `UPDATE events SET roster_at=? WHERE id=?`, args: [iso(Date.now()), e.id] }], "write");
      }
      stats[kind]++;
    } catch (err) { stats.failed++; log(`${e.name}: ${err.message}`); if (err.fatal) { stats.left = jobs.length - i; break; } }
    if ((i + 1) % 50 === 0) log(`${i + 1} of ${jobs.length}`);
  }
  // Results of every event that has begun are needed before the pages say who is best.
  const missing = (await db.execute({ sql: `SELECT COUNT(*) n FROM events WHERE synced_at IS NULL AND start<=?`, args: [date(now - DAY)] })).rows[0].n;
  if (missing <= 0.02 * events.length) await setMeta("complete", iso(now));
  stats.today = eventDay(good, now); stats.season = season;
  return stats;
}

// How many points a team brings to a shared score: score = what one team brings + what the other brings.
// Recent matches count more, and a team with few matches is kept close to average.
export function rateTeamwork(rows, now = Date.now()) {
  if (!rows.length) return new Map();
  const list = rows.map((r) => ({ ...r, w: 0.5 ** ((now - r.at) / (60 * DAY)) })), mean = list.reduce((s, r) => s + r.w * r.score, 0) / list.reduce((s, r) => s + r.w, 0) / 2;
  const of = new Map(), HOLD = 2;
  for (const r of list) for (const [t, p] of [[r.a, r.b], [r.b, r.a]]) { if (!of.has(t)) of.set(t, []); of.get(t).push([p, r.score, r.w]); }
  const v = new Map([...of.keys()].map((t) => [t, mean]));
  for (let i = 0; i < 40; i++) for (const [t, l] of of) { let s = HOLD * mean, w = HOLD; for (const [p, score, k] of l) { s += k * (score - v.get(p)); w += k; } v.set(t, s / w); }
  return v;
}

// Everyone's score out of 100 as it stood on a day: matches are { a, b, score, at }, skills { team_id, best, at }, level(team id) gives 0 or 1.
export function standings(matches, skills, level, end) {
  const v = rateTeamwork(matches.filter((m) => m.at <= end), end), best = new Map(), count = new Map(), out = new Map();
  for (const m of matches) if (m.at <= end) for (const t of [m.a, m.b]) count.set(t, (count.get(t) ?? 0) + 1);
  for (const r of skills) if (r.at <= end) best.set(r.team_id, Math.max(best.get(r.team_id) ?? 0, r.best));
  for (const g of [0, 1]) {
    const l = [...v.keys()].filter((t) => level(t) === g), A = l.reduce((m, t) => Math.max(m, v.get(t)), 1), B = l.reduce((m, t) => Math.max(m, best.get(t) ?? 0), 1);
    l.map((t) => [t, 50 * Math.max(0, v.get(t)) / A + 50 * (best.get(t) ?? 0) / B]).sort((x, y) => y[1] - x[1]).forEach(([t, score], i) => out.set(t, { score, rank: i + 1, n: count.get(t) }));
  }
  return out;
}
// Teams that climbed between two days, biggest climb first. Only teams that had at least five matches before.
export function climbers(matches, skills, level, from, to) {
  const old = standings(matches, skills, level, from), now = standings(matches, skills, level, to);
  return [...now].filter(([t, x]) => old.get(t)?.n >= 5 && x.rank < old.get(t).rank && x.score - old.get(t).score > 0.5).map(([t, x]) => ({ t, up: x.score - old.get(t).score, was: old.get(t).rank, now: x.rank })).sort((a, b) => b.up - a.up);
}

// The YouTube video in a stream link, when it is one video and not a channel.
export const videoId = (u) => /(?:watch\?v=|\/live\/|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(u ?? "")?.[1] ?? null;

const lines = (l) => `[\n${l.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
export async function exportIq(db, dir, { now = Date.now(), past = null, streams = {}, starts = {} } = {}) { // past: the years of a finished season, such as 2025-26
  const rows = async (sql) => (await db.execute(sql)).rows, meta = Object.fromEntries((await rows(`SELECT key,value FROM meta`)).map((r) => [r.key, r.value]));
  if (!meta.complete && !past) return null; // the download of a finished season checks for itself that nothing is left
  const season = JSON.parse(meta.season), events = (await rows(`SELECT * FROM events ORDER BY start, id`)).filter((e) => e.sku && e.start);
  const matches = await rows(`SELECT m.* FROM matches m JOIN events e ON e.id=m.event_id WHERE m.a IS NOT NULL AND m.b IS NOT NULL ORDER BY e.start DESC, m.event_id, m.round, m.division, m.num`), played = matches.filter((m) => m.score > 0);
  const skills = await rows(`SELECT * FROM skills`), awards = await rows(`SELECT a.* FROM awards a JOIN events e ON e.id=a.event_id ORDER BY e.start, a.event_id, a.place, a.id`), entrants = await rows(`SELECT * FROM entrants`), ranks = await rows(`SELECT * FROM ranks ORDER BY event_id, division, rank`);
  if (!played.length) return null;
  const upTo = past ? Date.parse(events.filter((e) => played.some((m) => m.event_id === e.id)).at(-1).end) : now; // a finished season is rated as it stood at its end
  const teams = (await rows(`SELECT * FROM teams WHERE number IS NOT NULL ORDER BY CAST(number AS INTEGER), number`));
  const tagged = new Map((await rows(`SELECT event_id, region FROM event_regions`)).map((r) => [r.event_id, r.region])), points = [...START_POINTS, ...(await rows(`SELECT * FROM region_points`)).map((p) => ({ area: p.area, region: p.region, at: [p.lat, p.lon] }))];
  const local = new Map(events.filter((e) => !/signature|world|national/i.test(e.level ?? "")).map((e) => [e.id, tagged.get(e.id) ?? fromEventName(e.name)]));
  const entries = played.flatMap((m) => [m.a, m.b].map((t) => ({ team_id: t, event_region: local.get(m.event_id) }))).filter((x) => x.event_region);
  const region = placeTeams(teams.map((t) => ({ ...t, number: null })), entries, points), eventRegion = placeTeams(events.map((e) => ({ id: e.id, city: e.city, region: e.state, country: e.country })), [], points); // fixes by number are for V5 teams
  // A finished season only has the regions it had then, and often gives only the city in China.
  const later = past ? notYet(past) : {}, named = (r, city) => { const x = r?.startsWith("China (") ? CITIES[clean(city).toLowerCase()] ?? r : r; return later[x] ?? x; };
  if (past) { for (const t of teams) region.set(t.id, named(region.get(t.id), t.city)); for (const e of events) { eventRegion.set(e.id, named(eventRegion.get(e.id), e.city)); if (tagged.has(e.id)) tagged.set(e.id, named(tagged.get(e.id), e.city)); } }

  const at = new Map(events.map((e) => [e.id, Date.parse(e.start)])), value = rateTeamwork(played.map((m) => ({ a: m.a, b: m.b, score: m.score, at: Math.min(upTo, (m.at && Date.parse(m.at)) || at.get(m.event_id)) })), upTo);
  const s = new Map(teams.map((t) => [t.id, { n: 0, sum: 0, high: 0, driver: 0, auto: 0, best: 0 }]));
  for (const m of played) for (const t of [m.a, m.b]) { const x = s.get(t); if (x) { x.n++; x.sum += m.score; x.high = Math.max(x.high, m.score); } }
  // VEX's skills ranking uses the best driver run and the best autonomous run from the same event.
  for (const r of skills) { const x = s.get(r.team_id); if (x && r.driver + r.auto > x.best) Object.assign(x, { best: r.driver + r.auto, driver: r.driver, auto: r.auto }); }
  const level = (t) => (/elementary/i.test(t.grade ?? "") ? 1 : /middle/i.test(t.grade ?? "") ? 0 : 2), order = [[], [], []];
  const top = [0, 1, 2].map((g) => { const l = teams.filter((t) => level(t) === g && s.get(t.id).n), max = (f) => l.reduce((a, t) => Math.max(a, f(t)), 1); return [max((t) => value.get(t.id) ?? 0), max((t) => s.get(t.id).best)]; });
  // Out of 100: half teamwork, half skills, each compared with the best team of the same level.
  for (const t of teams) { const x = s.get(t.id), g = level(t); x.score = x.n ? 50 * Math.max(0, value.get(t.id) ?? 0) / top[g][0] + 50 * x.best / top[g][1] : 0; if (x.n && g < 2) order[g].push(t); }
  for (const l of order) l.sort((a, b) => s.get(b.id).score - s.get(a.id).score).forEach((t, i) => { s.get(t.id).rank = i + 1; });
  // Only teams with something to show: matches, skills, an award or a sign-up.
  const used = new Set([...played.flatMap((m) => [m.a, m.b]), ...skills.map((r) => r.team_id), ...awards.map((a) => a.team_id), ...entrants.map((r) => r.team_id), ...ranks.map((r) => r.team_id)]);
  const list = teams.filter((t) => used.has(t.id)), index = new Map(list.map((t, i) => [t.id, i])), places = [], placeAt = new Map();
  const place = (t) => { const v = [clean(t.region), clean(t.country), clean(region.get(t.id) ?? "")], k = v.join("|"); if (!placeAt.has(k)) { placeAt.set(k, places.length); places.push(v); } return placeAt.get(k); };
  mkdirSync(dir, { recursive: true });
  const body = list.map((t) => { const x = s.get(t.id); return [t.number, clean(t.name), clean(t.org), clean(t.city), place(t), level(t), x.n, x.n ? one(x.sum / x.n) : 0, x.high, x.driver, x.auto, x.best, one(value.get(t.id)), Number(x.score.toFixed(2)), x.rank ?? 0]; });
  // Until nearly every finished event has been asked for its awards, the pages say that some are missing.
  const over = events.filter((e) => (e.end ?? e.start) < date(now - DAY)), awardsIn = over.filter((e) => !e.awards_at).length <= 0.03 * over.length ? 1 : 0;
  const updated = iso(now), info = { updated, season, awards: awardsIn, ranked: [order[0].length, order[1].length], top: top.slice(0, 2).map((x) => x.map(one)), places };
  writeFileSync(path.join(dir, "teams.json"), lines([info, ...body]));
  const has = new Set([...played.map((m) => m.event_id), ...skills.map((r) => r.event_id), ...awards.map((a) => a.event_id)]), by = (l) => { const m = new Map(); for (const r of l) { if (!m.has(r.event_id)) m.set(r.event_id, []); m.get(r.event_id).push(r); } return m; };
  const going = by(entrants), shown = events.filter((e) => !isCanceled(e.name) && (has.has(e.id) || !past && e.end >= date(now - DAY))), eventAt = new Map(shown.map((e, i) => [e.id, i]));
  // For the homepages: who climbed in two weeks, and the last finals. A final among divisions counts before a division's own.
  let news = {};
  if (!past) {
    const lv = new Map(teams.map((t) => [t.id, level(t)])), up = climbers(played.map((m) => ({ a: m.a, b: m.b, score: m.score, at: at.get(m.event_id) })), skills.map((r) => ({ team_id: r.team_id, best: r.driver + r.auto, at: at.get(r.event_id) })), (t) => lv.get(t), now - 14 * DAY, now);
    const last = new Map(), whole = (m) => /^finals?$/i.test(m.division ?? "");
    for (const m of played) if (m.round > 2) { const x = last.get(m.event_id); if (!x || whole(m) > whole(x) || whole(m) === whole(x) && m.score > x.score) last.set(m.event_id, m); }
    news = { climb: [0, 1].flatMap((g) => up.filter((x) => lv.get(x.t) === g).slice(0, 5)).map((x) => [index.get(x.t), x.was, x.now, one(x.up)]), finals: shown.filter((e) => last.has(e.id) && e.end < date(now)).sort((a, b) => (a.end < b.end ? 1 : a.end > b.end ? -1 : 0)).slice(0, 8).map((e) => { const m = last.get(e.id); return [eventAt.get(e.id), index.get(m.a), index.get(m.b), m.score]; }) };
    const brief = (g) => order[g].slice(0, 5).map((t) => [t.number, clean(t.name), Number(s.get(t.id).score.toFixed(1))]);
    writeFileSync(path.join(dir, "top.json"), `${JSON.stringify({ updated, top: [brief(0), brief(1)] })}\n`); // for the V5 homepage
  }
  writeFileSync(path.join(dir, "events.json"), lines([{ updated, ...news }, ...shown.map((e) => [e.sku, clean(e.name), e.start, e.end === e.start ? 0 : e.end, clean(e.city), clean(e.state), clean(e.country), tagged.get(e.id) ?? named(fromEventName(e.name)) ?? eventRegion.get(e.id) ?? "", e.level === "Signature" ? 1 : 0, has.has(e.id) ? 1 : 0,
    going.has(e.id) && !has.has(e.id) ? going.get(e.id).map((r) => index.get(r.team_id)).filter((x) => x !== undefined).sort((a, b) => a - b) : e.roster_at ? [] : 0,
    ...(!has.has(e.id) && e.lat ? [[Number(e.lat.toFixed(2)), Number(e.lon.toFixed(2))]] : [])])]));
  // Tables, skills and awards of each event, then every match: [event, name, round, score, team, team, division].
  const rb = by(ranks), sb = by(skills), ab = by(awards), names = [], nameAt = new Map(), title2 = (t) => { if (!nameAt.has(t)) { nameAt.set(t, names.length); names.push(t); } return nameAt.get(t); };
  const several = new Set(shown.filter((e) => new Set((rb.get(e.id) ?? []).map((r) => r.division)).size > 1).map((e) => e.id));
  const results = shown.filter((e) => has.has(e.id)).map((e) => {
    const a = new Map(); for (const x of ab.get(e.id) ?? []) { if (!a.has(x.id)) a.set(x.id, [title2(x.title), x.leads, []]); a.get(x.id)[2].push(index.get(x.team_id)); }
    return [e.sku, (rb.get(e.id) ?? []).map((r) => [index.get(r.team_id), r.rank, one(r.avg), r.high, ...(several.has(e.id) ? [clean(r.division)] : [])]), (sb.get(e.id) ?? []).filter((r) => r.driver + r.auto).sort((x, y) => y.driver + y.auto - x.driver - x.auto).map((r) => [index.get(r.team_id), r.driver, r.auto]), [...a.values()]];
  });
  writeFileSync(path.join(dir, "results.json"), lines([{ updated, names }, ...results]));
  const recent = now - 12 * HOUR, coming = past ? [] : matches.filter((m) => !m.score && m.at && Date.parse(m.at) > recent && Date.parse(m.at) < now + 4 * DAY);
  const row = (m) => [eventAt.get(m.event_id), clean(m.name).replace(/^TeamWork #/i, "Q").replace(/^Match #1-/, "Final "), m.round, m.score, index.get(m.a) ?? -1, index.get(m.b) ?? -1, several.has(m.event_id) ? clean(m.division) : 0, ...(m.score ? [] : [iso(Date.parse(m.at)).slice(0, 16) + "Z"])];
  // Where each match is in its event's livestream: { event code: [streams, { "Q1|division": [stream, seconds after its first match] }] }. See videos.js.
  const videos = {};
  if (!past) for (const e of shown) {
    const id = videoId(streams[e.sku]);
    if (!id || !starts[id]) continue;
    const l = played.filter((m) => m.event_id === e.id), v = eventVideos(l, [{ id }], starts);
    // A recording that lost over half an hour and still ends before the last match lost it somewhere in between, so its times are not right.
    const y = starts[id], [, into, long] = v ? v[0][0] : [], lost = y.end && y.secs ? (Date.parse(y.end) - Date.parse(y.start)) / 1000 - y.secs : 0;
    if (lost > 1800 && into + long > y.secs) continue;
    if (v && v[0][0][1] !== null) videos[e.sku] = [v[0], Object.fromEntries(l.map((m, i) => [row(m)[1] + "|" + (row(m)[6] || ""), v[1][i]]).filter(([, x]) => x))];
  }
  if (!past) writeFileSync(path.join(dir, "videos.json"), `${JSON.stringify(videos)}\n`);
  writeFileSync(path.join(dir, "matches.json"), lines([{ updated }, ...[...played, ...coming].filter((m) => eventAt.has(m.event_id)).map(row)]));
  return { teams: list.length, ranked: info.ranked, events: shown.length, matches: played.length, skills: skills.length, awards: awards.length };
}
