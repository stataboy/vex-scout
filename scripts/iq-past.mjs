// Downloads finished VEX IQ seasons once and saves them in site/iq/past, newest first. GitHub runs this from iq-past.yml.
// A season takes hours, so the work so far is kept in iqpast/SEASON.db and the next run carries on from it.
import { createClient } from "@libsql/client";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { vexClient } from "../lib/vex.js";
import { VIQRC, exportIq, updateIq } from "../lib/iq.js";

const OUT = "site/iq/past", key = process.env.VEX_API_KEY?.trim(), until = Date.now() + Number(process.env.TIME_LIMIT_MINUTES || 300) * 60_000;
const read = (f) => JSON.parse(readFileSync(f, "utf8")), out = (o) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(o).map(([k, v]) => `${k}=${v}\n`).join("")); };
mkdirSync(OUT, { recursive: true });
// seasons.json is the season menu of the pages: [years, game], newest first. none.json lists seasons VEX has no matches for.
export const summarize = () => {
  const l = readdirSync(OUT).filter((d) => existsSync(path.join(OUT, d, "season.json"))).sort().reverse().map((d) => [d, read(path.join(OUT, d, "season.json")).name]);
  writeFileSync(path.join(OUT, "seasons.json"), `${JSON.stringify(l)}\n`);
  // Every team's ranks in earlier seasons: number to [years, rank, ranked teams of its level, name].
  const teams = {};
  for (const [years] of l) { const [info, ...rows] = read(path.join(OUT, years, "teams.json")); for (const t of rows) if (t[14]) (teams[t[0]] ??= []).push([years, t[14], info.ranked[t[5]] ?? 0, t[1] === t[0] ? "" : t[1]]); }
  writeFileSync(path.join(OUT, "teams.json"), `${JSON.stringify(teams)}\n`);
};
if (process.argv.includes("--list")) { summarize(); process.exit(); }
// --export: write the files of seasons whose download is already in iqpast.
if (process.argv.includes("--export")) {
  for (const f of readdirSync("iqpast").filter((f) => f.endsWith(".db"))) {
    const years = f.slice(0, 7), db = createClient({ url: `file:iqpast/${f}` }), name = JSON.parse((await db.execute(`SELECT value FROM meta WHERE key='season'`)).rows[0].value).name;
    for (const q of [`SELECT COUNT(*) n, SUM(synced_at IS NULL) unsynced, SUM(awards_at IS NULL) noawards FROM events`, `SELECT COUNT(*) n, SUM(score>0) scored FROM matches`]) console.log(years, (await db.execute(q)).rows[0]);
    const saved = await exportIq(db, path.join(OUT, years), { past: years });
    console.log(years, name, saved);
    if (saved) writeFileSync(path.join(OUT, years, "season.json"), `${JSON.stringify({ name, years, ...saved })}\n`);
  }
  process.exit();
}
if (!key) throw new Error("No VEX_API_KEY.");
if (existsSync("iq-past-paused.txt")) { console.log("On hold."); out({ changed: "", left: 0 }); process.exit(); }

// The live results share this key and go first.
let gap = 1000, looked = 0, scores = "", newAt = 0;
const pace = async () => {
  if (Date.now() - looked > 60_000) {
    looked = Date.now();
    try {
      const x = await (await fetch(`https://stataboy.github.io/vex-scout/live/index.json?t=${looked}`, { signal: AbortSignal.timeout(8000) })).json();
      const on = Object.keys(x.events ?? {}).length && looked - Date.parse(x.updated) < 20 * 60_000, now = JSON.stringify(x.events);
      if (on && now !== scores) newAt = looked;
      scores = now; gap = !on ? 850 : looked - newAt < 10 * 60_000 ? 2800 : 1500;
    } catch { gap = 1500; }
  }
  return gap;
};
const api = vexClient({ key, gap: pace }), none = existsSync(path.join(OUT, "none.json")) ? read(path.join(OUT, "none.json")) : [];
const describe = (s) => { const y = /(20\d\d)\D+(?:20)?(\d\d)\b/.exec(s.name), from = y?.[1] ?? s.years_start, to = y?.[2] ?? String(s.years_end).slice(2); return { id: s.id, years: `${from}-${to}`, name: (/:\s*(.+)$/.exec(s.name)?.[1] ?? "").trim(), end: s.end }; };
const live = (await api.list("/seasons", { "program[]": VIQRC })).sort((a, b) => Date.parse(b.start) - Date.parse(a.start)), current = live.find((s) => Date.parse(s.start) <= Date.now());
const seasons = live.filter((s) => Date.parse(s.start) < Date.parse(current.start)).map(describe).filter((s, i, l) => l.findIndex((x) => x.years === s.years) === i);
const todo = seasons.filter((s) => !none.includes(s.years) && !existsSync(path.join(OUT, s.years, "season.json")));
console.log("Seasons to do:", todo.map((s) => `${s.years} ${s.name}`).join(", ") || "none");
let changed = "", left = todo.length;
if (todo.length) {
  const s = todo[0], file = `iqpast/${s.years}.db`;
  mkdirSync("iqpast", { recursive: true });
  for (const f of readdirSync("iqpast")) if (!f.startsWith(s.years)) rmSync(path.join("iqpast", f)); // finished ones are not needed again
  const db = createClient({ url: `file:${file}`, timeout: 15000 });
  let stats;
  for (let pass = 0; pass < 3; pass++) { stats = await updateIq(api, db, { until, log: console.log, season: { id: s.id, name: s.name, years: s.years } }).catch((e) => { if (/no VEX IQ events/.test(e.message)) return null; throw e; }); console.log(s.years, stats); if (!stats || stats.left || !stats.failed) break; }
  if (stats && (stats.left || stats.failed > 0.02 * stats.events + 1)) console.log(`${s.years} is not finished yet.`);
  else {
    const dir = path.join(OUT, s.years), saved = stats && await exportIq(db, dir, { past: s.years });
    console.log(saved ?? `VEX has no VEX IQ matches for ${s.years}.`);
    if (saved) { writeFileSync(path.join(dir, "season.json"), `${JSON.stringify({ name: s.name, years: s.years, ...saved })}\n`); changed = s.years; }
    else { none.push(s.years); writeFileSync(path.join(OUT, "none.json"), `${JSON.stringify(none)}\n`); changed = "none.json"; }
    left--; summarize();
  }
}
out({ changed, left });
