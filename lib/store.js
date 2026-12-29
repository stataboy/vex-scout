// Saves VEX API records to the database. Used by both the live sync and the sample data.
import { computeStats } from "./ratings.js";
import { computeFormula } from "./formula.js";
import { placeTeams, fromEventName, SPLIT_NAMES, START_POINTS, vexNames, eventPoint } from "./regions.js";

const RULES = "10"; // raise this after changing lib/regions.js or lib/formula.js so saved data is worked out again

// Two notes kept in a database's meta table:
//   levels   1 when middle school teams are ranked and keep their skills scores too (the live season only, from Override on)
//   program  "vexu" for the VEX U database, which holds college teams
export async function setup(db, { levels, program }) {
  await db.execute(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`);
  for (const [k, v] of Object.entries({ levels: levels ? "1" : "", program: program ?? "" })) await db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES (?,?)`, args: [k, v] });
}
export async function setupOf(db) {
  const m = Object.fromEntries((await db.execute(`SELECT key,value FROM meta WHERE key IN ('levels','program')`)).rows.map((r) => [r.key, r.value]));
  return { levels: m.levels === "1", vexu: m.program === "vexu", main: m.program === "vexu" ? "College" : "High School" };
}

export async function createTables(db) {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY, number TEXT NOT NULL, name TEXT, org TEXT,
      city TEXT, region TEXT, country TEXT, grade TEXT)`,
    `CREATE INDEX IF NOT EXISTS teams_number ON teams(number)`,
    `CREATE INDEX IF NOT EXISTS teams_region ON teams(region)`,
    `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, sku TEXT, name TEXT, start TEXT, end TEXT,
      region TEXT, level TEXT, synced_at TEXT, done INTEGER DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS matches (id INTEGER PRIMARY KEY, event_id INTEGER, division TEXT, round INTEGER,
      instance INTEGER, matchnum INTEGER, name TEXT, at TEXT, red INTEGER, blue INTEGER, scored INTEGER)`,
    `CREATE INDEX IF NOT EXISTS matches_event ON matches(event_id)`,
    `CREATE INDEX IF NOT EXISTS matches_at ON matches(at)`,
    `CREATE TABLE IF NOT EXISTS match_teams (match_id INTEGER, team_id INTEGER, color TEXT, PRIMARY KEY (match_id, team_id))`,
    `CREATE INDEX IF NOT EXISTS match_teams_team ON match_teams(team_id)`,
    `CREATE TABLE IF NOT EXISTS skills (event_id INTEGER, team_id INTEGER, type TEXT, score INTEGER, PRIMARY KEY (event_id, team_id, type))`,
    `CREATE INDEX IF NOT EXISTS skills_team ON skills(team_id)`,
    `CREATE TABLE IF NOT EXISTS team_stats (team_id INTEGER PRIMARY KEY, wins INTEGER, losses INTEGER, ties INTEGER,
      driver INTEGER, auto INTEGER, combined INTEGER, elo REAL, strength REAL, skills REAL, winrate REAL, form REAL)`,
    `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
    `CREATE TABLE IF NOT EXISTS skills_all (event_id INTEGER PRIMARY KEY)`, // events whose skills were saved for every level
    `CREATE TABLE IF NOT EXISTS event_regions (event_id INTEGER PRIMARY KEY, region TEXT)`,
    `CREATE TABLE IF NOT EXISTS standings (event_id INTEGER, team_id INTEGER, ap REAL, sp REAL, played INTEGER, PRIMARY KEY (event_id, team_id))`,
    `CREATE TABLE IF NOT EXISTS standings_done (event_id INTEGER PRIMARY KEY)`,
    `CREATE TABLE IF NOT EXISTS formula (team_id INTEGER PRIMARY KEY, played INTEGER, elo REAL, avg REAL, apm REAL, spm REAL, e REAL, w REAL,
      n REAL, a REAL, s REAL, m REAL, qw REAL, sqw REAL, ew REAL, sew REAL, fw REAL, sfw REAL)`,
    `CREATE TABLE IF NOT EXISTS region_points (event_id INTEGER PRIMARY KEY, area TEXT, region TEXT, lat REAL, lon REAL)`,
  ], "write");
  const cols = (await db.execute(`SELECT name FROM pragma_table_info('teams')`)).rows.map((r) => r.name);
  if (!cols.includes("vex_region")) {
    try { await db.execute(`ALTER TABLE teams ADD COLUMN vex_region TEXT`); }
    catch (e) { if (!/duplicate column/i.test(e.message)) throw e; } // the site and the sync can start together
    await db.execute(`CREATE INDEX IF NOT EXISTS teams_vex_region ON teams(vex_region)`);
  }
  // The place in the qualification table and the number of the division, for the Excellence Award check.
  const table = (await db.execute(`SELECT name FROM pragma_table_info('standings')`)).rows.map((r) => r.name);
  for (const c of ["rank", "div"]) if (!table.includes(c)) try { await db.execute(`ALTER TABLE standings ADD COLUMN ${c} INTEGER`); }
  catch (e) { if (!/duplicate column/i.test(e.message)) throw e; }
  const rules = (await db.execute(`SELECT value FROM meta WHERE key='region_rules'`)).rows[0]?.value;
  if (rules !== RULES) {
    await refreshStats(db, false);
    await db.execute({ sql: `INSERT OR REPLACE INTO meta VALUES ('region_rules', ?)`, args: [RULES] });
  }
}

// Asks VEX which events belong to each part of a split area (California Region 1 and so on).
export async function tagEventRegions(api, db, season, totalEvents) {
  const found = {}, q = [];
  for (const region of SPLIT_NAMES) {
    found[region] = 0;
    for (const name of vexNames(region)) {
      const events = await api.list("/events", { "season[]": season, region: name });
      // Getting most of the season back means VEX ignored the filter, so that answer is useless.
      if (!events.length || events.length >= totalEvents * 0.5) continue;
      found[region] = events.length;
      for (const e of events) {
        q.push({ sql: `INSERT OR REPLACE INTO event_regions VALUES (?,?)`, args: [e.id, region] });
        const p = eventPoint(e, region);
        if (p) q.push({ sql: `INSERT OR REPLACE INTO region_points VALUES (?,?,?,?,?)`, args: [e.id, p.area, p.region, ...p.at] });
      }
      break;
    }
  }
  q.push({ sql: `INSERT OR REPLACE INTO meta VALUES ('region_report', ?)`, args: [JSON.stringify(found)] });
  await db.batch(q, "write");
  return found;
}

export async function assignRegions(db) {
  const rows = async (sql) => (await db.execute(sql)).rows;
  const teams = await rows(`SELECT id,number,city,region,country,vex_region FROM teams`);
  const events = new Map((await rows(`SELECT e.id, e.name, r.region FROM events e LEFT JOIN event_regions r ON r.event_id=e.id
    WHERE e.level IS NULL OR e.level NOT IN ('Signature','World','National')`)).map((e) => [e.id, e.region ?? fromEventName(e.name)]));
  const entries = (await rows(`SELECT DISTINCT mt.team_id, m.event_id FROM match_teams mt JOIN matches m ON m.id=mt.match_id
    UNION SELECT team_id, event_id FROM skills`)).map((e) => ({ team_id: e.team_id, event_region: events.get(e.event_id) })).filter((e) => e.event_region);
  const points = (await rows(`SELECT area,region,lat,lon FROM region_points`)).map((p) => ({ area: p.area, region: p.region, at: [p.lat, p.lon] }));
  const placed = placeTeams(teams, entries, [...START_POINTS, ...points]);
  const q = teams.filter((t) => (placed.get(t.id) ?? null) !== t.vex_region)
    .map((t) => ({ sql: `UPDATE teams SET vex_region=? WHERE id=?`, args: [placed.get(t.id) ?? null, t.id] }));
  if (q.length) await db.batch(q, "write");
}

const iso = (s) => { const d = new Date(s ?? NaN); return isNaN(d) ? null : d.toISOString(); };

export const HIGH_SCHOOL = "High School";

const KEPT = ["High School", "Middle School", "College"];
export const isKept = (t) => KEPT.includes(t.grade);

// Middle school teams keep their matches and record, but no skills scores, unless every level is ranked.
export async function tidyGrades(db) {
  if ((await setupOf(db)).levels || (await setupOf(db)).vexu) return;
  await db.execute(`DELETE FROM skills WHERE team_id NOT IN (SELECT id FROM teams WHERE grade='${HIGH_SCHOOL}')`);
  // An earlier version dropped middle school teams. If that happened here, fetch the affected events again.
  const { rows: [n] } = await db.execute(`SELECT COALESCE(SUM(grade='Middle School'),0) ms, COALESCE(SUM(grade='High School'),0) hs FROM teams`);
  if (n.hs > 0 && n.ms === 0) await db.execute(`UPDATE events SET done=0 WHERE id NOT IN (SELECT event_id FROM matches)
    OR id IN (SELECT m.event_id FROM matches m JOIN match_teams mt ON mt.match_id=m.id JOIN teams t ON t.id=mt.team_id WHERE t.grade IS NULL)`);
}

// `known`: ids of the teams whose skills count, when the team list was not downloaded again. `light`: matches only, the rest stays as saved.
export async function saveEvent(db, { event, teams, matches, skills, rankings = [], done = false, allSkills = false, known, light = false }) {
  const q = [
    { sql: `INSERT INTO events (id,sku,name,start,end,region,level,synced_at,done) VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,start=excluded.start,end=excluded.end,region=excluded.region,
        level=excluded.level,synced_at=excluded.synced_at,done=excluded.done`,
      args: [event.id, event.sku ?? null, event.name, event.start?.slice(0, 10) ?? null, event.end?.slice(0, 10) ?? null,
        event.location?.region || event.location?.country || null, event.level ?? null, new Date().toISOString(), done ? 1 : 0] },
    { sql: `DELETE FROM match_teams WHERE match_id IN (SELECT id FROM matches WHERE event_id=?)`, args: [event.id] },
    { sql: `DELETE FROM matches WHERE event_id=?`, args: [event.id] },
    ...(light ? [] : [{ sql: `DELETE FROM skills WHERE event_id=?`, args: [event.id] }]),
  ];
  for (const t of teams) {
    if (!isKept(t)) continue;
    const l = t.location ?? {};
    q.push({ sql: `INSERT INTO teams (id,number,name,org,city,region,country,grade) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET number=excluded.number,name=excluded.name,org=excluded.org,city=excluded.city,
        region=excluded.region,country=excluded.country,grade=excluded.grade`,
      args: [t.id, t.number, t.team_name ?? null, t.organization ?? null, l.city ?? null,
        l.region || l.country || null, l.country ?? null, t.grade ?? null] });
  }
  // A team missing from the event's team list is kept as a number only.
  const stub = (t) => q.push({ sql: `INSERT OR IGNORE INTO teams (id,number) VALUES (?,?)`, args: [t.id, t.name] });
  const hs = known ?? new Set(teams.filter((t) => (allSkills ? isKept(t) : t.grade === HIGH_SCHOOL)).map((t) => t.id));
  for (const m of matches) {
    const side = (c) => m.alliances?.find((a) => a.color === c) ?? { score: 0, teams: [] };
    const red = side("red"), blue = side("blue");
    q.push({ sql: `INSERT OR REPLACE INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      args: [m.id, event.id, m.division?.name ?? null, m.round, m.instance, m.matchnum, m.name,
        iso(m.started) ?? iso(m.scheduled) ?? iso(event.start), red.score ?? 0, blue.score ?? 0,
        m.scored || red.score > 0 || blue.score > 0 ? 1 : 0] });
    for (const [color, a] of [["red", red], ["blue", blue]])
      for (const { team, sitting } of a.teams ?? []) {
        if (!team || sitting) continue;
        stub(team);
        q.push({ sql: `INSERT OR IGNORE INTO match_teams VALUES (?,?,?)`, args: [m.id, team.id, color] });
      }
  }
  for (const s of skills) {
    if (!hs.has(s.team?.id) || !["driver", "programming"].includes(s.type)) continue;
    stub(s.team);
    q.push({ sql: `INSERT OR REPLACE INTO skills VALUES (?,?,?,?)`, args: [event.id, s.team.id, s.type, s.score ?? 0] });
  }
  if (allSkills && !light) q.push({ sql: `INSERT OR REPLACE INTO skills_all VALUES (?)`, args: [event.id] });
  if (!light) q.push(...standingsRows(event.id, rankings));
  await db.batch(q, "write"); // all or nothing, so a failed sync never leaves half an event
}

// VEX's own qualification table for an event: autonomous points and strength of schedule points.
export function standingsRows(eventId, rankings) {
  const sum = new Map(), divisions = [];
  for (const r of rankings) {
    if (!r.team) continue;
    const d = r.division?.id ?? 0;
    if (!divisions.includes(d)) divisions.push(d);
    const t = sum.get(r.team.id) ?? [0, 0, 0, 0, 0, -1], n = (r.wins ?? 0) + (r.losses ?? 0) + (r.ties ?? 0);
    // Division winners are listed again in a final division, so the place is the one from where a team played most.
    const place = n > t[5] ? [r.rank ?? 0, divisions.indexOf(d), n] : t.slice(3);
    sum.set(r.team.id, [t[0] + (r.ap ?? 0), t[1] + (r.sp ?? 0), t[2] + n, ...place]);
  }
  return [
    { sql: `DELETE FROM standings WHERE event_id=?`, args: [eventId] },
    ...[...sum].map(([id, v]) => ({ sql: `INSERT INTO standings (event_id,team_id,ap,sp,played,rank,div) VALUES (?,?,?,?,?,?,?)`, args: [eventId, id, ...v.slice(0, 5)] })),
    { sql: `INSERT OR REPLACE INTO standings_done VALUES (?)`, args: [eventId] },
  ];
}

export async function refreshStats(db, isNewData = true) {
  await assignRegions(db);
  const { levels, main } = await setupOf(db);
  const rows = async (sql) => (await db.execute(sql)).rows;
  const [teams, matches, sides, skills, standings] = [
    await rows(`SELECT id, grade, COALESCE(grade='${main}',0) AS ranked FROM teams`),
    await rows(`SELECT m.id,m.round,m.instance,m.matchnum,m.at,m.red,m.blue,(e.level='Signature') sig FROM matches m
      LEFT JOIN events e ON e.id=m.event_id WHERE m.scored=1 AND m.round<>1`),
    await rows(`SELECT match_id,team_id,color FROM match_teams`),
    await rows(`SELECT event_id,team_id,type,score FROM skills`),
    await rows(`SELECT team_id,ap,sp,played FROM standings`),
  ];
  const stats = computeStats(teams, matches, sides, skills);
  const formula = computeFormula(stats, matches, sides, standings);
  // Each level is ranked by itself, so its 0 to 1 scales only look at its own teams.
  if (levels) {
    const ms = new Set(teams.filter((t) => t.grade === "Middle School").map((t) => t.id));
    formula.push(...computeFormula(stats.map((t) => ({ ...t, ranked: ms.has(t.id) })), matches, sides, standings));
  }
  const q = [`DELETE FROM formula`, ...formula.map((f) => ({
    sql: `INSERT INTO formula VALUES (${Array(18).fill("?").join()})`,
    args: [f.id, f.played, f.elo, f.avg, f.apm, f.spm, f.e, f.w, f.n, f.a, f.s, f.m, f.qw, f.sqw, f.ew, f.sew, f.fw, f.sfw],
  })), `DELETE FROM team_stats`, ...stats.map((s) => ({
    sql: `INSERT INTO team_stats VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [s.id, s.wins, s.losses, s.ties, s.driver, s.auto, s.combined, s.elo, s.strength, s.skills, s.winrate, s.form],
  }))];
  if (isNewData) q.push({ sql: `INSERT OR REPLACE INTO meta VALUES ('updated_at', ?)`, args: [new Date().toISOString()] });
  await db.batch(q, "write");
}
