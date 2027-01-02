// Finished seasons: looks up, one by one, the teams whose driver and autonomous scores still do not add up to the combined score
// (a number that belonged to two teams). The rest was filled in by the earlier version of this script (2027-01-01).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { vexClient } from "../lib/vex.js";
import { pickTop } from "../lib/worlds.js";

const key = process.env.VEX_API_KEY?.trim();
if (!key) throw new Error("There is no VEX_API_KEY secret.");
const api = vexClient({ key, gap: () => 1200 }), read = (f) => JSON.parse(readFileSync(f, "utf8")), ids = new Map();
for (const [program, sub] of [[1, ""], [4, "vexu/"]]) for (const s of await api.list("/seasons", { "program[]": program })) {
  const y = /(20\d\d)\D+(?:20)?(\d\d)\b/.exec(s.name);
  ids.set(sub + `${y?.[1] ?? s.years_start}-${y?.[2] ?? String(s.years_end).slice(2)}`, [s.id, program]);
}
for (const { years } of read("site/past/seasons.json")) for (const sub of ["", "vexu/"]) {
  const dir = `site/past/${years}/${sub}`, f = dir + "teams.json", [season, program] = ids.get(sub + years) ?? [];
  if (!season || !existsSync(f)) continue;
  const [info, ...teams] = read(f), runs = info.runs ?? {}, pair = (t) => runs[`${t[0]}#${t[11]}`] ?? runs[t[0]] ?? [t[9], t[10]];
  const bad = teams.filter((t) => pair(t)[0] + pair(t)[1] !== t[11]);
  let right = 0;
  for (const t of bad) {
    const found = [];
    for (const x of await api.list("/teams", { "number[]": t[0], "program[]": program })) {
      const at = new Map();
      for (const s of await api.list(`/teams/${x.id}/skills`, { "season[]": season })) {
        const r = at.get(s.event.id) ?? [0, 0], i = s.type === "driver" ? 0 : s.type === "programming" ? 1 : -1;
        if (i >= 0) { r[i] = Math.max(r[i], s.score ?? 0); at.set(s.event.id, r); }
      }
      found.push({ id: x.id, l: [...at.values()] });
    }
    const all = found.flatMap((x) => x.l), hit = all.filter((r) => r[0] + r[1] === t[11] && r[0] <= t[9] && r[1] <= t[10]).sort((a, b) => b[1] - a[1])[0];
    if (hit) { runs[`${t[0]}#${t[11]}`] = hit; right++; }
    else console.log("LEFT", years, sub, t[0], t[9], t[10], t[11], JSON.stringify(found));
  }
  console.log("RESULT", years, sub, "looked up:", bad.length, "put right:", right);
  if (!right) continue;
  info.runs = runs;
  writeFileSync(f, `[\n${[info, ...teams].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  if (!sub) pickTop(dir);
}
