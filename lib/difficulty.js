// How hard each region is to win in, 0 to 100. Replaces the average Elo of its best 10 teams (site owner asked for a better system, 2026-12-28).
//   40% strength     the best 10 teams' points added and held back, corrected by how the region does against other regions
//   40% skills       the best 10 teams' skills scores: the same test everywhere in the world
//   20% depth        both of those again for the best 25 teams
// Elo cannot compare regions that mostly play themselves. Checked on three seasons: worked out before Worlds, how well did each measure line up
// with the average margin of a region's teams there? Average Elo of the best 10: r = .46. Strength plus skills: r = .75 (skills only from teams that did not go).
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isRanked } from "./worlds.js";

// Middle school regions are rated the same way from their own teams. VEX U has about 100 teams in the world, so there it is the best 3 and best 5.
const LIFT = 1.1, STEADY = 30; // STEADY: a region needs a good number of outside matches to move far
const PLACE = 4, SKILLS = 11, OFF = 25, DEF = 26;
const lines = (list) => `[\n${list.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
const read = (dir, name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
const known = (r) => r && !/not known/.test(r);

export function regionDifficulty(info, teams, matches, { ms = false, vexu = false } = {}) {
  const TOP = vexu ? 3 : 10, DEEP = vexu ? 5 : 25, size = vexu ? 1 : 2, inLevel = (t) => !!t[5] === ms, counts = (t) => inLevel(t) && isRanked(t.with(5, 0), info.min);
  const FEWEST = info.min ?? TOP; // from Override on every region with a ranked team is rated; missing places in its best 10 and 25 count as weak teams
  const region = (i) => info.places[teams[i][PLACE]][2], net = (i) => teams[i][OFF] + teams[i][DEF];
  const groups = new Map();
  teams.forEach((t, i) => { const r = region(i); if (known(r) && counts(t)) groups.set(r, [...(groups.get(r) ?? []), i]); });
  for (const [r, l] of groups) if (l.length < FEWEST) groups.delete(r);
  if (groups.size < 2) return [];

  // Matches with teams from more than one region show how far a region's own results can be trusted.
  const shift = new Map([...groups.keys()].map((r) => [r, 0])), outside = new Map([...groups.keys()].map((r) => [r, [0, 0]])), mixed = [];
  for (const [, , , , red, blue, R, B] of matches) {
    if (R.length !== size || B.length !== size || red + blue <= 0 || [...R, ...B].some((i) => typeof i !== "number")) continue;
    const r = R.map(region), b = B.map(region);
    if (new Set([...r, ...b]).size < 2) continue;
    mixed.push({ gap: red - blue - LIFT * (sum(R, net) - sum(B, net)), r, b });
    for (const [us, them, won, side] of [[r, b, red > blue ? 1 : red === blue ? 0.5 : 0, R], [b, r, blue > red ? 1 : red === blue ? 0.5 : 0, B]])
      side.forEach((i, k) => { const o = outside.get(us[k]); if (o && inLevel(teams[i]) && !them.includes(us[k])) { o[0] += won; o[1]++; } });
  }
  for (let pass = 0; pass < 30; pass++) {
    const seen = new Map([...shift.keys()].map((r) => [r, [0, STEADY]])), at = (r) => shift.get(r) ?? 0;
    for (const { gap, r, b } of mixed) {
      const left = gap - sum(r, at) + sum(b, at);
      for (const [side, sign] of [[r, 1], [b, -1]]) for (const x of side) { const s = seen.get(x); if (s) { s[0] += sign * left; s[1]++; } }
    }
    for (const [r, [a, n]] of seen) shift.set(r, shift.get(r) + (0.5 * a) / n);
  }

  // A region with fewer than 25 teams is filled up with weak ones, so a short list cannot look deep.
  const strong = (i) => net(i) + (shift.get(region(i)) ?? 0), skill = (i) => teams[i][SKILLS];
  const everyone = [...groups.values()].flat().map(strong).sort((a, b) => a - b), weak = everyone[Math.floor(everyone.length * 0.1)];
  const best = (l, f, n, fill) => { const v = l.map(f).sort((a, b) => b - a).slice(0, n); while (v.length < n) v.push(fill); return mean(v); };
  const part = (f, n, fill) => new Map([...groups].map(([r, l]) => [r, best(l, f, n, fill)]));
  const even = (m) => { const v = [...m.values()], u = mean(v), s = Math.sqrt(mean(v.map((x) => (x - u) ** 2))) || 1; return new Map([...m].map(([k, x]) => [k, (x - u) / s])); };
  const mix = (...parts) => new Map([...groups.keys()].map((r) => [r, parts.reduce((s, [m, w]) => s + w * m.get(r), 0)]));
  const scale = (m) => { const v = [...m.values()], lo = Math.min(...v), hi = Math.max(...v); return new Map([...m].map(([k, x]) => [k, Math.round((100 * (x - lo)) / (hi - lo || 1))])); };
  const strength = even(part(strong, TOP, weak)), rawSkills = part(skill, TOP, 0), skills = even(rawSkills), depth = even(mix([even(part(strong, DEEP, weak)), 1], [even(part(skill, DEEP, 0)), 1]));
  const total = mix([strength, 0.4], [skills, 0.4], [depth, 0.2]), score = scale(total), a = scale(strength), b = scale(skills), c = scale(depth);
  // [region, difficulty, strength, skills, depth, average skills of the best 10, % won against other regions, matches against other regions]
  return [...total].sort((x, y) => y[1] - x[1]).map(([r]) => { const [w, n] = outside.get(r); return [r, score.get(r), a.get(r), b.get(r), c.get(r), Math.round(rawSkills.get(r)), n ? Math.round((100 * w) / n) : 0, n]; });
}

export function addDifficulty(dir, { vexu = false } = {}) {
  const [info, ...teams] = read(dir, "teams.json"), [, ...matches] = read(dir, "matches.json");
  info.difficulty = regionDifficulty(info, teams, matches, { vexu });
  if (info.levels && !vexu) info.difficultyMS = regionDifficulty(info, teams, matches, { ms: true });
  writeFileSync(path.join(dir, "teams.json"), lines([info, ...teams]));
  return info.difficulty.length;
}
