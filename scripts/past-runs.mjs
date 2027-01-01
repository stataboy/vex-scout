// Adds the runs behind each best combined skills score to the finished seasons (see lib/skill-runs.js).
// Downloads only the skills scores, one season at a time; past-runs.yml saves each one and starts the next.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { vexClient } from "../lib/vex.js";
import { fetchEvents } from "../lib/sync.js";
import { bestRuns } from "../lib/skill-runs.js";
import { pickTop } from "../lib/worlds.js";

const key = process.env.VEX_API_KEY?.trim();
if (!key) throw new Error("There is no VEX_API_KEY secret.");
// The live update shares the key and comes first: slower while an event is being played.
let gapNow = 1300, looked = 0;
const gap = async () => {
  if (Date.now() - looked > 60_000) {
    looked = Date.now();
    try {
      const x = await (await fetch(`https://stataboy.github.io/vex-scout/live/index.json?t=${looked}`, { signal: AbortSignal.timeout(8000) })).json();
      gapNow = Object.keys(x.events).length && looked - Date.parse(x.updated) < 20 * 60_000 ? 1600 : 750;
    } catch { gapNow = 1300; }
  }
  return gapNow;
};
const api = vexClient({ key, gap }), read = (f) => JSON.parse(readFileSync(f, "utf8"));
const NOT_PLAYED = new Set(["RE-VRC-19-8378", "RE-VRC-19-8379", "RE-VEXU-19-8380"]);
const ids = new Map();
for (const [program, sub] of [[1, ""], [4, "vexu/"]]) for (const s of await api.list("/seasons", { "program[]": program })) {
  const y = /(20\d\d)\D+(?:20)?(\d\d)\b/.exec(s.name);
  ids.set(sub + `${y?.[1] ?? s.years_start}-${y?.[2] ?? String(s.years_end).slice(2)}`, s.id);
}
const jobs = read("site/past/seasons.json").flatMap((s) => [[s.years, ""], [s.years, "vexu/"]]).map(([years, sub]) => ({ years, sub, id: ids.get(sub + years), dir: `site/past/${years}/${sub}` }))
  .filter((j) => j.id && existsSync(j.dir + "teams.json") && !read(j.dir + "teams.json")[0].runs);
const job = jobs[0];
if (job) {
  const events = (await fetchEvents(api, job.id)).filter((e) => !NOT_PLAYED.has(e.sku)), rows = [];
  let failed = 0;
  for (const e of events) {
    try { for (const s of await api.list(`/events/${e.id}/skills`)) if (s.team && ["driver", "programming"].includes(s.type)) rows.push({ event_id: e.id, team_id: s.team.id, number: s.team.name, type: s.type, score: s.score ?? 0 }); }
    catch (x) { if (x.limited) throw x; failed++; }
  }
  const [info, ...teams] = read(job.dir + "teams.json"), runs = bestRuns(rows), off = teams.filter((t) => t[9] + t[10] !== t[11]);
  info.runs = Object.fromEntries(off.filter((t) => runs[t[0]] && runs[t[0]][0] + runs[t[0]][1] === t[11]).map((t) => [t[0], runs[t[0]]]));
  console.log("RESULT", job.years, job.sub, "events:", events.length, "failed:", failed, "did not add up:", off.length, "put right:", Object.keys(info.runs).length);
  if (failed > 0.02 * events.length) throw new Error("Too many events are missing.");
  writeFileSync(job.dir + "teams.json", `[\n${[info, ...teams].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  if (!job.sub) pickTop(job.dir);
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `left=${Math.max(0, jobs.length - 1)}\n`);
