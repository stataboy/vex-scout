import { saveEvent, refreshStats, tidyGrades, isKept, setupOf, standingsRows, HIGH_SCHOOL } from "./store.js";
const DAY = 864e5;

// Uses each event's own dates: the season end dates in the VEX feed are unreliable.
export const hasStarted = (e, now) => new Date(e.start) <= now;
export const isLive = (e, now) => hasStarted(e, now) && now - new Date(e.end) < 2 * DAY;
const isFinal = (e, now) => now - new Date(e.end) > 4 * DAY; // leaves time for score corrections

export async function fetchEvents(api, season, region) {
  const events = await api.list("/events", { "season[]": season, ...(region && { region }) });
  return events.sort((a, b) => new Date(a.start) - new Date(b.start)); // oldest first, up to today
}

const fetchStandings = async (api, event) => {
  const out = [];
  for (const d of event.divisions ?? []) out.push(...await api.list(`/events/${event.id}/divisions/${d.id}/rankings`));
  return out;
};

// Tables saved before places were kept are fetched again a few at a time, newest first.
export async function fillRanks(api, db, events, until) {
  // Once: places saved before December 29, 2026, 6 PM could be from the final division. Only events with several divisions are affected.
  if (!(await db.execute(`SELECT 1 FROM meta WHERE key='places_checked'`)).rows.length) {
    await db.batch([`UPDATE standings SET rank=NULL WHERE event_id IN (SELECT event_id FROM standings WHERE div>0)`, `INSERT INTO meta VALUES ('places_checked','1')`], "write");
  }
  const need = new Set((await db.execute(`SELECT DISTINCT event_id id FROM standings WHERE rank IS NULL`)).rows.map((r) => r.id));
  let saved = 0;
  for (const e of events.filter((e) => need.has(e.id)).reverse()) {
    if (Date.now() > until) break;
    try { await db.batch(standingsRows(e.id, await fetchStandings(api, e)), "write"); saved++; } catch (err) { if (err.fatal) break; }
  }
  return { saved, left: need.size - saved };
}

export async function syncEvent(api, db, event, now = Date.now(), allSkills = false, { known, light = false } = {}) {
  const getMatches = async () => { const l = []; for (const d of event.divisions ?? []) l.push(...await api.list(`/events/${event.id}/divisions/${d.id}/matches`)); return l; };
  if (known) { // being played and seen before, so the team list is not needed again
    const matches = await getMatches(), skills = light ? [] : await api.list(`/events/${event.id}/skills`), rankings = light || !matches.length ? [] : await fetchStandings(api, event);
    await saveEvent(db, { event, teams: [], matches, skills, rankings, allSkills, known, light });
    return { live: true, matches: matches.length };
  }
  const teams = (await api.list(`/events/${event.id}/teams`)).filter(isKept);
  if (!teams.length) { // no high or middle school teams, so skip the other downloads
    await saveEvent(db, { event, teams, matches: [], skills: [], allSkills, done: isFinal(event, now) });
    return { teams: 0, matches: 0 };
  }
  // Skills scores are only kept for high school teams, unless every level is ranked.
  const hs = teams.filter((t) => t.grade === HIGH_SCHOOL).length;
  const skills = hs || allSkills ? await api.list(`/events/${event.id}/skills`) : [];
  const matches = await getMatches();
  const rankings = matches.length ? await fetchStandings(api, event) : [];
  await saveEvent(db, { event, teams, matches, skills, rankings, allSkills, done: isFinal(event, now) });
  return { teams: teams.length, hs, matches: matches.length };
}

export async function syncAll(api, db, events, { now = Date.now(), log = () => {}, until = Infinity, live = new Set(), rest = Infinity } = {}) {
  await tidyGrades(db);
  const { levels, vexu } = await setupOf(db), allSkills = levels || vexu;
  const done = new Set((await db.execute(`SELECT id FROM events WHERE done=1`)).rows.map((r) => r.id));
  const todo = events.filter((e) => hasStarted(e, now) && !done.has(e.id));
  // While matches are being played: those events first, then the ones not looked at for the longest, for `rest` milliseconds.
  const quick = rest !== Infinity, seen = new Map((await db.execute(`SELECT id, synced_at FROM events`)).rows.map((r) => [r.id, r.synced_at ?? ""]));
  const playing = todo.filter((e) => live.has(e.id)).length, begun = new Set((await db.execute(`SELECT DISTINCT event_id id FROM matches`)).rows.map((r) => r.id));
  const kept = quick && allSkills ? new Set((await db.execute(`SELECT id FROM teams WHERE grade IS NOT NULL`)).rows.map((r) => r.id)) : null;
  if (quick) todo.sort((a, b) => live.has(b.id) - live.has(a.id) || (seen.get(a.id) ?? "").localeCompare(seen.get(b.id) ?? ""));
  let restEnds = Infinity, later = 0;
  let failed = 0, synced = 0;
  let ranOut = false; // set when the time limit is reached, so the caller knows the data is not complete
  for (const [i, e] of todo.entries()) {
    if (Date.now() > until) { ranOut = true; break; }
    if (quick && i >= playing) { if (restEnds === Infinity) restEnds = Date.now() + rest; if (Date.now() > restEnds) { later = todo.length - i; break; } }
    try {
      // With many events on at once, skills and standings are fetched every third time so match scores keep moving.
      const opts = kept && live.has(e.id) && begun.has(e.id) ? { known: kept, light: playing > 20 && (e.id + Math.floor(now / 18e4)) % 3 !== 0 } : {};
      const n = await syncEvent(api, db, e, now, allSkills, opts);
      synced++;
      log(`[${i + 1}/${todo.length}] ${e.name}: ${n.live ? `being played, ${n.matches} matches` : n.teams ? `${vexu ? `${n.teams} college teams` : `${n.hs} high school and ${n.teams - n.hs} middle school teams`}, ${n.matches} matches` : "no school teams, skipped"}`);
    } catch (err) {
      if (err.fatal) { await refreshStats(db); throw err; }
      failed++;
      log(`[${i + 1}/${todo.length}] ${e.name}: skipped, will retry next sync (${err.message})`);
    }
    if (!quick && (i === 4 || (i + 1) % 25 === 0)) await refreshStats(db);
  }
  // Events saved before standings were added only need that one extra table.
  const missing = new Set((await db.execute(`SELECT DISTINCT event_id id FROM matches WHERE event_id NOT IN (SELECT event_id FROM standings_done)`)).rows.map((r) => r.id));
  const extra = events.filter((e) => missing.has(e.id));
  for (const [i, e] of extra.entries()) {
    if (Date.now() > until) { ranOut = true; break; }
    try {
      await db.batch(standingsRows(e.id, await fetchStandings(api, e)), "write");
      if ((i + 1) % 25 === 0) { log(`Autonomous and strength points: ${i + 1} of ${extra.length} events`); await refreshStats(db); }
    } catch (err) { if (err.fatal) { await refreshStats(db); throw err; } log(`Standings for ${e.name}: will retry next sync (${err.message})`); }
  }
  if (extra.length) log("Autonomous and strength points are up to date.");
  // Events saved before middle school teams were ranked are missing those teams' skills scores.
  if (allSkills) {
    const had = new Set((await db.execute(`SELECT event_id id FROM skills_all`)).rows.map((r) => r.id)), known = new Set((await db.execute(`SELECT id FROM events`)).rows.map((r) => r.id));
    const old = events.filter((e) => known.has(e.id) && !had.has(e.id));
    const kept = new Set((await db.execute(`SELECT id FROM teams WHERE grade IS NOT NULL`)).rows.map((r) => r.id));
    for (const [i, e] of old.entries()) {
      if (Date.now() > until) { ranOut = true; break; }
      try {
        const list = (await api.list(`/events/${e.id}/skills`)).filter((s) => kept.has(s.team?.id) && ["driver", "programming"].includes(s.type));
        await db.batch([...list.map((s) => ({ sql: `INSERT OR REPLACE INTO skills VALUES (?,?,?,?)`, args: [e.id, s.team.id, s.type, s.score ?? 0] })),
          { sql: `INSERT OR REPLACE INTO skills_all VALUES (?)`, args: [e.id] }], "write");
        if ((i + 1) % 50 === 0) log(`Skills for every level: ${i + 1} of ${old.length} events`);
      } catch (err) { if (err.fatal) { await refreshStats(db); throw err; } log(`Skills for ${e.name}: will retry next sync (${err.message})`); }
    }
  }
  await refreshStats(db);
  return { synced, failed, ...(quick && { playing, later }), ...(ranOut && { ranOut }) };
}
