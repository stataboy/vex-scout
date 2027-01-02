// Wins at the High School World Championship have their own weights (site owner, 2026-12-28), and are taken out of the ordinary win columns.
// Works on the saved files, so the live season and the finished ones are treated the same. Running it twice changes nothing.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { MIN_MATCHES, REGION_WEIGHT, VARIABLES } from "./formula.js";

const COL = { E: 13, N: 14, A: 15, S: 16, QW: 17, SQW: 18, EW: 19, SEW: 20, FW: 21, SFW: 22, WQ: 27, WE: 28, WF: 29, WFE: 30, WFF: 31 };
const WEIGHT = Object.fromEntries(VARIABLES.map((v) => [v.key, v.weight]));

// A row of teams.json: 5 is the middle school mark, 6 to 8 are wins, losses and ties.
function baseScore(t) {
  const n = t[6] + t[7] + t[8];
  return Object.entries(COL).reduce((s, [k, c]) => s + (t[c] || 0) * WEIGHT[k], (t[6] / n) * WEIGHT.W + (n / (n + 2)) * WEIGHT.M);
}
// The whole score, with the difficulty of the team's region. A team whose region is not known gets the average of its level.
export function scorer(info) {
  const level = (l) => { const m = new Map((l ?? []).map((r) => [r[0], r[1] / 100])); return [m, m.size ? [...m.values()].reduce((a, b) => a + b, 0) / m.size : 0]; };
  const by = [level(info.difficulty), level(info.difficultyMS ?? (info.levels ? null : info.difficulty))];
  return (t) => { const [m, mean] = by[t[5] ? 1 : 0]; return baseScore(t) + REGION_WEIGHT * (m.get(info.places[t[4]][2]) ?? mean); };
}
// The first page of the rankings, shown while the rest loads. Run it after addDifficulty.
export function pickTop(dir) {
  const [info, ...teams] = read(dir, "teams.json"), score = scorer(info);
  let org = ""; // 0 as a school means "same as the team above"
  const whole = teams.map((t) => { org = t[2] === 0 ? org : t[2]; return t.with(2, org); });
  const top = whole.filter((t) => isRanked(t, info.min)).sort((a, b) => score(b) - score(a)).slice(0, 50), few = { ...info };
  if (info.runs) few.runs = Object.fromEntries(top.flatMap((t) => [t[0], `${t[0]}#${t[11]}`]).filter((k) => info.runs[k]).map((k) => [k, info.runs[k]]));
  writeFileSync(path.join(dir, "top.json"), lines([few, ...top]));
}
export const isRanked = (t, min = MIN_MATCHES) => !t[5] && t[6] + t[7] + t[8] >= min;

export const isHighSchoolWorlds = (name) => /world championship|^20\d\d VEX worlds -/i.test(name) && /high school/i.test(name) && !/middle school|china finals|national|additional tournament|scrimmage|practice|qualif|\btest\b/i.test(name); // the China Finals are named after Worlds but are not it; in 2016 and 2017 the event was called "VEX Worlds"
// The division winners meet in a last bracket that VEX files as a division of its own, such as "High School" (in 2015 "Division 6").
export const isWorldsFinals = (division) => /high school|finals?$|dome|^division 6$/i.test(division ?? "");
const lines = (list) => `[\n${list.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
const read = (dir, name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));

export function addWorlds(dir) {
  const [events, ...matches] = read(dir, "matches.json"), [info, ...teams] = read(dir, "teams.json");
  const worlds = new Set(events.map((e, i) => (isHighSchoolWorlds(e[0]) ? i : -1)).filter((i) => i >= 0));
  if (!worlds.size || teams.some((t) => t.length > 27)) return 0;
  const touched = new Set();
  for (const [e, , round, , red, blue, reds, blues, division] of matches) {
    if (!worlds.has(e) || red === blue) continue;
    const last = isWorldsFinals(division), to = round === 2 ? "WQ" : round === 5 ? (last ? "WFF" : "WF") : last ? "WFE" : "WE", from = round === 2 ? "QW" : round === 5 ? "FW" : "EW";
    for (const i of red > blue ? reds : blues) {
      const t = typeof i === "number" ? teams[i] : null;
      if (!t || t[5]) continue;
      while (t.length < 32) t.push(0);
      t[COL[to]]++;
      t[COL[from]]--;
      touched.add(i);
    }
  }
  if (!touched.size) return 0;
  writeFileSync(path.join(dir, "teams.json"), lines([info, ...teams]));
  return touched.size;
}
