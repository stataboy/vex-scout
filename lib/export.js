// Writes the website's data files from the database.
//   top.json     the first page of rankings, tiny, so the site shows something at once
//   teams.json   every team
//   matches.json every match, loaded only when someone needs match results
//   events.json  every event with results or still to come, with registered teams
//   awards.json  award winners at finished events
//   live/        one small file for each event being played, so an open page can add new scores without loading everything again
import { skillRuns } from "./skill-runs.js";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { rateLive, rateTeams } from "./predict.js";
import { awardRows } from "./awards.js";
import { addWorlds, pickTop } from "./worlds.js";
import { addDifficulty } from "./difficulty.js";
import { calendarRows, eventPlaces } from "./calendar.js";
import { eventVideos, readStreams } from "./videos.js";
import { eventLinks } from "./webcasts.js";
import { MIN_LIVE, MIN_MATCHES, VARIABLES } from "./formula.js";
import { setupOf } from "./store.js";

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const round = (v, n) => (v == null ? 0 : Number(Number(v).toFixed(n)));
const lines = (list) => `[\n${list.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;

export async function exportSite(db, dir, updated = new Date().toISOString(), starts = {}, casts = undefined, live = null, last = null) {
  const rows = async (sql) => (await db.execute(sql)).rows;
  const { levels, vexu, main } = await setupOf(db);
  const teams = await rows(`SELECT t.*, s.wins, s.losses, s.ties, s.driver, s.auto, s.combined, f.elo, f.played, f.e, f.w, f.n, f.a, f.s, f.m,
    f.qw, f.sqw, f.ew, f.sew, f.fw, f.sfw, f.avg, f.apm FROM teams t LEFT JOIN team_stats s ON s.team_id=t.id LEFT JOIN formula f ON f.team_id=t.id
    WHERE t.grade IN (${vexu ? "'College'" : "'High School','Middle School'"}) ORDER BY CAST(t.number AS INTEGER), t.number`);
  const events = await rows(`SELECT id, sku, name, start, level FROM events WHERE id IN (SELECT event_id FROM matches WHERE scored=1 AND round<>1) ORDER BY start, id`);
  const matches = await rows(`SELECT * FROM matches WHERE scored=1 AND round<>1 ORDER BY at DESC, id DESC`);
  if (!teams.length || !matches.length) return null; // never overwrite good files with nothing

  const line = new Map();
  for (const s of await rows(`SELECT match_id, team_id, color FROM match_teams`)) {
    if (!line.has(s.match_id)) line.set(s.match_id, { red: [], blue: [] });
    line.get(s.match_id)[s.color].push(s.team_id);
  }
  // Matches with a missing team or no points at all say little about how teams score. VEX U plays one team against one.
  const size = vexu ? 1 : 2, full = matches.filter((m) => m.at && m.red + m.blue > 0 && line.get(m.id)?.red.length === size && line.get(m.id).blue.length === size);
  const scores = full.flatMap((m) => {
    const { red, blue } = line.get(m.id), at = Date.parse(m.at);
    return [{ at, event: m.event_id, score: m.red, us: red, them: blue }, { at, event: m.event_id, score: m.blue, us: blue, them: red }];
  });
  // The live season uses everything known about a team, also for teams that are signed up but have not played. Finished seasons and VEX U use scores only.
  const fresh = [];
  let ratings;
  if (last && !vexu) {
    const runs = new Map();
    for (const s of await rows(`SELECT team_id, type, MAX(score) best FROM skills GROUP BY team_id, type`)) { const x = runs.get(s.team_id) ?? [0, 0]; x[s.type === "driver" ? 0 : 1] = s.best; runs.set(s.team_id, x); }
    const all = teams.map((t) => ({ id: t.id, number: t.number, org: clean(t.org), city: clean(t.city), region: clean(t.vex_region || t.region), level: t.grade })), have = new Set(all.map((t) => t.id));
    // A new team's school is known from its sister teams: 1234B belongs with 1234A.
    const digits = (n) => /^\d+/.exec(n)?.[0], sister = new Map(all.map((t) => [digits(t.number), t]));
    for (const e of await rows(`SELECT DISTINCT team_id id, number, ms FROM entrants`)) if (!have.has(e.id)) { have.add(e.id); const s = digits(e.number) && sister.get(digits(e.number)); fresh.push(e.id); all.push({ id: e.id, number: e.number, org: s?.org, city: s?.city, region: s?.region, level: e.ms ? "Middle School" : "High School" }); }
    ratings = rateLive(all, scores, { now: Date.parse(updated), skills: runs, last });
  } else ratings = rateTeams(scores, Date.parse(updated));

  const places = [], placeAt = new Map();
  const place = (t) => {
    const k = JSON.stringify([clean(t.region), clean(t.country), clean(t.vex_region)]);
    if (!placeAt.has(k)) { placeAt.set(k, places.length); places.push(JSON.parse(k)); }
    return placeAt.get(k);
  };
  const record = (t) => {
    const ms = t.grade === "Middle School";
    return [t.number, clean(t.name), clean(t.org), clean(t.city), place(t), ms ? 1 : 0, t.wins ?? 0, t.losses ?? 0, t.ties ?? 0,
      ...(ms && !levels ? [0, 0, 0] : [t.driver ?? 0, t.auto ?? 0, t.combined ?? 0]), round(t.elo, 0), round(t.e, 4), round(t.n, 4), round(t.a, 4), round(t.s, 4),
      t.qw ?? 0, t.sqw ?? 0, t.ew ?? 0, t.sew ?? 0, t.fw ?? 0, t.sfw ?? 0, round(t.avg, 1), round(t.apm, 1), round(ratings.teams.get(t.id)?.off, 1), round(ratings.teams.get(t.id)?.def, 1)];
  };
  const list = teams.map(record);
  const score = (t) => VARIABLES.reduce((s, v) => s + (t[v.col] ?? 0) * v.weight, 0);
  const min = levels || vexu ? MIN_LIVE : MIN_MATCHES;
  const ranked = teams.map((t, i) => [t, i]).filter(([t]) => t.grade === main && t.played >= min).sort((a, b) => score(b[0]) - score(a[0]));
  const top = ranked.slice(0, 50).map(([, i]) => list[i]);
  const info = { updated, ranked: ranked.length, base: round(ratings.base, 1), places };
  if (ratings.slope) info.slope = round(ratings.slope, 5);
  if (min !== MIN_MATCHES) info.min = min;
  // Tells the page that middle school teams have scores to rank, and whether their skills are all in.
  if (levels) Object.assign(info, { levels: 1, msSkills: (await rows(`SELECT COUNT(*) n FROM events WHERE id NOT IN (SELECT event_id FROM skills_all)`))[0].n ? 0 : 1 });
  const runs = await skillRuns(db), first = new Set(top.map((t) => t[0]));
  writeFileSync(path.join(dir, "top.json"), lines([{ ...info, runs: Object.fromEntries(Object.entries(runs).filter(([n]) => first.has(n))) }, ...top]));
  info.runs = runs;
  // A school's teams sit next to each other, so its name is written once and 0 means "same as above".
  let org;
  writeFileSync(path.join(dir, "teams.json"), lines([info, ...list.map((r) => { const same = r[2] && r[2] === org; org = r[2]; return same ? r.with(2, 0) : r; })]));

  const index = new Map(teams.map((t, i) => [t.id, i])), eventAt = new Map(events.map((e, i) => [e.id, i]));
  const sides = new Map();
  for (const s of await rows(`SELECT mt.match_id, mt.team_id, mt.color, t.number FROM match_teams mt JOIN teams t ON t.id=mt.team_id ORDER BY t.number`)) {
    if (!sides.has(s.match_id)) sides.set(s.match_id, { red: [], blue: [] });
    sides.get(s.match_id)[s.color].push(index.get(s.team_id) ?? s.number);
  }
  // Date is 0 when it is the day the event started. Elimination matches name their division when an event has several.
  const several = new Set((await rows(`SELECT event_id FROM matches GROUP BY event_id HAVING COUNT(DISTINCT division)>1`)).map((r) => r.event_id));
  const division = (m) => (m.round > 2 && several.has(m.event_id) ? [clean(m.division)] : []);
  const matchRow = (m) => {
    const s = sides.get(m.id) ?? { red: [], blue: [] }, e = eventAt.get(m.event_id), day = (m.at ?? "").slice(0, 10);
    return [e, clean(m.name).replace(/^Qualifier #/, "Q"), m.round, day && day !== events[e].start ? day : 0, m.red, m.blue, s.red, s.blue, ...division(m)];
  };
  writeFileSync(path.join(dir, "matches.json"), lines([events.map((e) => [clean(e.name), e.start, e.level === "Signature" ? 1 : 0, e.sku ?? ""]), ...matches.map(matchRow)]));
  const awards = await awardRows(db, index);
  // Matches with a time but no score yet: [name, time, red teams, blue teams, division]. Old ones were never played.
  const scheduled = new Map(), from = new Date(Date.parse(updated) - 12 * 36e5).toISOString(), to = new Date(Date.parse(updated) + 4 * 864e5).toISOString();
  for (const m of (await db.execute({ sql: `SELECT * FROM matches WHERE scored=0 AND round<>1 AND at>=? AND at<=? ORDER BY at, id`, args: [from, to] })).rows) {
    const s = sides.get(m.id);
    if (!s || !s.red.length || !s.blue.length) continue;
    if (!scheduled.has(m.event_id)) scheduled.set(m.event_id, []);
    scheduled.get(m.event_id).push([clean(m.name).replace(/^Qualifier #/, "Q"), m.at.slice(0, 16) + "Z", s.red, s.blue, ...division(m)]);
  }
  const calendar = await calendarRows(db, index, Date.parse(updated), new Set(awards.slice(1).map(([sku]) => sku)), scheduled, new Map(fresh.map((id) => [id, [round(ratings.teams.get(id)?.off, 1), round(ratings.teams.get(id)?.def, 1)]])));
  // Livestreams of the event, for playing a match. The matches are in the same order as in matches.json.
  const streams = readStreams(), idOf = new Map(events.map((e) => [e.sku, e.id]));
  for (const row of calendar) {
    const videos = streams[row[0]] && eventVideos(matches.filter((m) => m.event_id === idOf.get(row[0])), streams[row[0]], starts);
    if (videos) row.push(videos);
    // Links to the event's livestream or video, the 14th value.
    const watch = casts || streams[row[0]] ? eventLinks(row, casts, streams[row[0]]) : [];
    if (watch.length) { if (!videos) row.push(0); row.push(watch); }
  }
  // Teams are written as numbers here, because a page may have been opened with an older team list.
  if (live) {
    rmSync(path.join(dir, "live"), { recursive: true, force: true });
    mkdirSync(path.join(dir, "live"), { recursive: true });
    const now = {}, number = (k) => (typeof k === "number" ? teams[k].number : k), ids = new Map((await rows(`SELECT id, sku FROM calendar`)).map((r) => [r.sku, r.id]));
    for (const row of calendar) {
      const id = ids.get(row[0]);
      if (!live.has(id)) continue;
      const text = JSON.stringify({ m: matches.filter((m) => m.event_id === id).map((m) => matchRow(m).slice(1).map((v, i) => (i === 5 || i === 6 ? v.map(number) : v))),
        s: (row[11] || []).map(([n, at, red, blue, ...div]) => [n, at, red.map(number), blue.map(number), ...div]), v: row[12] || 0 });
      writeFileSync(path.join(dir, "live", `${row[0]}.json`), text);
      now[row[0]] = createHash("sha1").update(text).digest("hex").slice(0, 10);
    }
    writeFileSync(path.join(dir, "live", "index.json"), JSON.stringify({ updated, matches: matches.length, events: now }));
  }
  writeFileSync(path.join(dir, "events.json"), lines([{ updated, at: await eventPlaces(db, updated) }, ...calendar]));
  writeFileSync(path.join(dir, "awards.json"), lines(awards));
  addWorlds(dir);
  addDifficulty(dir, { vexu });
  if (!vexu) pickTop(dir);
  return { teams: teams.length, events: events.length, upcoming: calendar.filter((e) => (e[3] || e[2]) >= updated.slice(0, 10)).length, matches: matches.length, toPlay: [...scheduled.values()].flat().length };
}
