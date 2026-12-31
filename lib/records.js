// The records of one season, from its saved files: the best team, skills run and match, and the longest lists of wins, streaks and titles.
// Finished seasons go into site/past/records.json and this season into site/records.json. The page puts them together.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isHighSchoolWorlds, isRanked, isWorldsFinals, scorer } from "./worlds.js";

const KEEP = 25;
export function seasonRecords(dir) {
  const read = (f) => JSON.parse(readFileSync(path.join(dir, f), "utf8"));
  const [info, ...teams] = read("teams.json"), [events, ...matches] = read("matches.json"), [aw, ...awards] = read("awards.json"), cal = new Map(read("events.json").slice(1).map((e) => [e[0], e]));
  const id = (i) => [teams[i][0], teams[i][1], teams[i][5]]; // number, name, 1 for middle school
  const best = (l) => l.filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, KEEP).map(([i, ...v]) => [...id(i), ...v]);

  const run = teams.map(() => 0), long = teams.map(() => 0);
  let high = null;
  for (const m of [...matches].reverse()) {
    for (const [side, us, them] of [[m[6], m[4], m[5]], [m[7], m[5], m[4]]]) for (const k of side) if (typeof k === "number") {
      run[k] = us > them ? run[k] + 1 : 0;
      if (run[k] > long[k]) long[k] = run[k];
    }
  }
  // A typing mistake at an event can leave a score nobody could reach, so a record has to be close to the next best one.
  const scores = matches.flatMap((m) => [[m[4], m[6], m[0]], [m[5], m[7], m[0]]]).filter((x) => x[1].length > 1).sort((a, b) => b[0] - a[0]);
  const at = scores.findIndex((x, i) => x[0] <= 1.06 * (scores[i + 1]?.[0] ?? x[0]));
  if (at >= 0) { const [v, side, e] = scores[at]; high = [v, side.map((k) => (typeof k === "number" ? teams[k][0] : k)).filter((n) => n !== "Missing"), events[e][0], events[e][3]]; }

  const titles = teams.map(() => 0), all = teams.map(() => 0), crown = new Map();
  for (const [sku, list] of awards) for (const [n, , who] of list) for (const k of who) {
    const name = aw.names[n], world = /^world champions?\b/i.test(name), won = world || /^tournament champions?\b/i.test(name);
    if (typeof k === "number") { all[k]++; if (won) titles[k]++; }
    if (world) crown.set(sku, [...(crown.get(sku) ?? []), typeof k === "number" ? teams[k][0] : k]);
  }
  // Two champions are listed for every season (site owner, 2026-12-31). Up to 2018 an alliance had three teams: then it is the two that played the game that decided the title, and the third goes into "third".
  // World champions: VEX's award at the biggest high school World Championship event, or else whoever won most games of its last final.
  const size = new Map();
  for (const m of matches) if (isHighSchoolWorlds(events[m[0]][0])) size.set(m[0], (size.get(m[0]) ?? 0) + 1);
  const main = [...size].sort((a, b) => b[1] - a[1])[0]?.[0];
  let third = [], worlds = main === undefined ? [] : crown.get(events[main][3]) ?? [];
  if (main !== undefined && !worlds.length) {
    const side = (l) => l.map((k) => (typeof k === "number" ? teams[k][0] : k)), wins = new Map();
    for (const m of matches) if (m[0] === main && m[2] === 5 && isWorldsFinals(m[8]) && m[4] !== m[5]) { const w = side(m[4] > m[5] ? m[6] : m[7]), k = [...wins.keys()].find((x) => x.split(",").some((q) => w.includes(q))) ?? w.join(); wins.set(k, [(wins.get(k)?.[0] ?? 0) + 1, [...new Set([...(wins.get(k)?.[1] ?? []), ...w])].filter((n) => n !== "Missing")]); } // alliances of three change partners between games
    const best = [...wins.values()].sort((a, b) => b[0] - a[0]);
    if (best.length && best[0][0] > (best[1]?.[0] ?? 0)) worlds = best[0][1];
    if (worlds.length > 2) {
      const game = (m) => Number(/(\d+)$/.exec(m[1])?.[1] ?? 0), last = matches.filter((m) => m[0] === main && m[2] === 5 && isWorldsFinals(m[8]) && m[4] !== m[5]).map((m) => [game(m), side(m[4] > m[5] ? m[6] : m[7])]).filter(([, w]) => w.every((n) => worlds.includes(n))).sort((a, b) => b[0] - a[0])[0]?.[1];
      if (last?.length === 2) { third = worlds.filter((n) => !last.includes(n)); worlds = last; }
    }
  }
  const first = (ms) => teams.map((t, i) => [i, t]).filter(([, t]) => t[5] === ms && isRanked(t.with(5, 0), info.min)).map(([i, t]) => [i, scorer(info)(t)]).sort((a, b) => b[1] - a[1])[0];
  const top = first(0), skill = teams.map((t, i) => [i, t[11]]).filter(([i]) => !teams[i][5]).sort((a, b) => b[1] - a[1])[0];
  const played = (t) => t[6] + t[7] + t[8];
  return {
    top: top && id(top[0]), skills: skill?.[1] ? [...id(skill[0]), skill[1]] : null, high, worlds: [...new Set(worlds)], ...(third.length ? { third } : {}),
    wins: best(teams.map((t, i) => [i, t[6], `${t[6]}-${t[7]}-${t[8]}`])),
    rate: best(teams.map((t, i) => [i, played(t) >= 50 ? t[6] / played(t) : 0, `${t[6]}-${t[7]}-${t[8]}`]).map(([i, v, r]) => [i, Number(v.toFixed(4)), r])),
    streak: best(long.map((v, i) => [i, v])), titles: best(titles.map((v, i) => [i, v])), awards: best(all.map((v, i) => [i, v])),
  };
}
export const hasFiles = (dir) => ["teams.json", "matches.json", "events.json", "awards.json"].every((f) => existsSync(path.join(dir, f)));
