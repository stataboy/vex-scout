// Makes the Monday video: biggest movers, highest score, champions, top 5 and what is coming up, from the results on the site.
// Usage: node scripts/weekly.mjs   (env DATA = a folder or address with the site's json files, DAY = pretend today is this date, FRAME = seconds,seconds only draws those)
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { isRanked, scoreRow } from "../lib/worlds.js";

const FROM = process.env.DATA || "https://stataboy.github.io/vex-scout", OUT = "site/weekly", KEEP = 8, DAY = 864e5;
const load = async (name) => (FROM.startsWith("http") ? (await fetch(`${FROM}/${name}?t=${Date.now()}`)).json() : JSON.parse(readFileSync(path.join(FROM, name), "utf8")));
const [[info, ...teamRows], [events, ...matches], [, ...calendar], awardsFile] = await Promise.all(["teams.json", "matches.json", "events.json", "awards.json"].map(load));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10), nice = (d, o = { month: "long", day: "numeric" }) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

// The week that just ended: Monday to Sunday, in US Eastern time.
const today = process.env.DAY || new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const noon = Date.parse(`${today}T12:00:00Z`), monday = noon - ((new Date(noon).getUTCDay() + 6) % 7) * DAY, to = iso(monday - DAY);

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
let org = "";
const T = teamRows.map((r, i) => { org = r[2] === 0 ? org : r[2]; const [state, country, region] = info.places[r[4]]; return { i, row: r, number: r[0], name: r[1] || r[0], org, ms: !!r[5], where: [region?.includes("not known") ? state : region || state, plain(country) !== plain(region) && country !== "United States" ? country : ""].filter(Boolean).join(", ") }; });
const M = matches.map((m) => ({ e: events[m[0]], round: m[2], date: m[3] || events[m[0]][1], r: m[4], b: m[5], red: m[6], blue: m[7] })).reverse(); // oldest first, the order the site rates them in

// The same Elo as on the site, kept as it stood before the week and at its end.
function movers(from) {
  const elo = T.map(() => 1500), before = new Map(), played = T.map(() => 0), mean = (l) => l.reduce((s, k) => s + elo[k], 0) / l.length, active = new Set();
  for (const m of M) {
    if (m.date > to) continue;
    const R = m.red.filter((k) => typeof k === "number"), B = m.blue.filter((k) => typeof k === "number");
    if (m.date >= from) for (const k of [...R, ...B]) { if (!before.has(k)) before.set(k, [elo[k], played[k]]); active.add(k); }
    const w = m.r > m.b ? 1 : m.r < m.b ? 0 : 0.5, ch = R.length && B.length ? 32 * (w - 1 / (1 + 10 ** ((mean(B) - mean(R)) / 400))) : 0;
    for (const k of R) { elo[k] += ch; played[k]++; }
    for (const k of B) { elo[k] -= ch; played[k]++; }
  }
  const list = [...active].filter((k) => before.get(k)[1] >= 10).map((k) => ({ t: T[k], d: elo[k] - before.get(k)[0] })).filter((x) => x.d >= 1).sort((a, b) => b.d - a.d);
  return (ms) => list.filter((x) => x.t.ms === ms).slice(0, 5).map(({ t, d }) => ({ number: t.number, name: t.name, where: t.where, d }));
}

// A quiet week (holidays) looks back further, so there is something to show.
let weeks = 1, from, get, played;
for (; weeks <= 3; weeks++) { from = iso(monday - weeks * 7 * DAY); get = movers(from); played = M.filter((m) => m.date >= from && m.date <= to); if (get(false).length >= 5) break; }
weeks = Math.min(weeks, 3);
if (played.length < 20) { console.log(`Only ${played.length} matches in three weeks, so there is no video this time.`); process.exit(); }

const label = (t) => t.number, side = (l) => l.map((k) => (typeof k === "number" ? T[k].number : k));
const best = played.flatMap((m) => [{ m, score: m.r, teams: side(m.red), red: true }, { m, score: m.b, teams: side(m.blue), red: false }]).sort((a, b) => b.score - a.score)[0];
const short = (n) => n.replace(/[™®]/g, "").replace(/\b(VEX )?V5( Robotics Competition|RC)?\b|\bVEX Robotics Competition\b|\bV5RC\b|\bVEX\b(?= (Override|Tournament|Qualifier))/gi, "").replace(/\bOverride\b/gi, "").replace(/\s+:/g, ":").replace(/:([\s,]*[:,])+/g, ":").replace(/\s+Presented by .*$/i, "").replace(/\(\s*\)/g, "").replace(/:?\s*•.*$/, "").replace(/\s*\/\s*\(/, " (").replace(/[\s:,–-]+$/, "").replace(/\s+/g, " ").trim();
const cal = new Map(calendar.map((r) => [r[0], r])), [{ names }, ...won] = awardsFile;
const champions = won.map(([sku, list]) => ({ r: cal.get(sku), win: list.find(([k]) => names[k] === "Tournament Champions")?.[2] ?? [] }))
  .filter(({ r, win }) => r && win.length && (r[3] || r[2]) >= from && (r[3] || r[2]) <= to)
  .sort((a, b) => b.r[8] - a.r[8] || (b.r[9]?.length || b.r[10]?.length || 0) - (a.r[9]?.length || a.r[10]?.length || 0)).slice(0, 3);
const ahead = calendar.filter((r) => r[2] >= iso(monday) && r[2] < iso(monday + 7 * DAY)), later = calendar.filter((r) => r[8] && r[2] >= iso(monday) && r[2] < iso(monday + 28 * DAY));
const size = (r) => (Array.isArray(r[9]) ? r[9].length : 0) || (Array.isArray(r[10]) ? r[10].length : 0);
const next = [...new Set([...later.sort((a, b) => (a[2] < b[2] ? -1 : 1)), ...ahead.sort((a, b) => size(b) - size(a))])].slice(0, 4).sort((a, b) => (a[2] < b[2] ? -1 : 1));
const y = (d) => d.slice(0, 4), sameYear = y(from) === y(to);

const data = {
  dates: `${nice(from)}${sameYear ? "" : `, ${y(from)}`} to ${nice(to)}, ${y(to)}`, span: weeks === 1 ? "this week" : `in the last ${weeks === 2 ? "two" : "three"} weeks`, asOf: nice(iso(Date.parse(info.updated)), { month: "long", day: "numeric", year: "numeric" }),
  count: { matches: played.length, events: new Set(played.map((m) => m.e[3] || m.e[0])).size },
  hs: get(false), ms: get(true),
  high: { score: best.score, teams: best.teams, red: best.red, event: short(best.m.e[0]) },
  wins: champions.map(({ r, win }) => ({ event: short(r[1]), teams: side(win).slice(0, 3) })),
  top: T.filter((t) => isRanked(t.row, info.min)).map((t) => ({ number: t.number, name: t.name, where: t.where, score: scoreRow(t.row) })).sort((a, b) => b.score - a.score).slice(0, 5),
  next: next.map((r) => ({ date: nice(r[2], { month: "short", day: "numeric" }), name: short(r[1]), where: [r[4], r[5] || r[6]].filter(Boolean).join(", ") })),
};
console.log(JSON.stringify(data, null, 1));

mkdirSync("weekly/tmp", { recursive: true });
const font = (n) => pathToFileURL(path.resolve(`node_modules/@fontsource-variable/${n}/files/${n}-latin-wght-normal.woff2`)).href;
writeFileSync("weekly/tmp/film.html", readFileSync("weekly/film.html", "utf8").replace("NUNITO", font("nunito")).replace("INTER", font("inter")).replace("/*DATA*/null", () => JSON.stringify(data).replace(/</g, "\\u003c")));
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--allow-file-access-from-files"] });
// Two versions: the wide one for YouTube and the site, and a short upright one for Reels and Shorts.
async function film(tall) {
  const page = await browser.newPage({ viewport: tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 } });
  page.on("pageerror", (e) => { console.error(e); process.exitCode = 1; });
  await page.goto(pathToFileURL(path.resolve("weekly/tmp/film.html")).href + (tall ? "#tall" : ""));
  await page.evaluate(() => Promise.all([document.fonts.load("900 40px Nunito"), document.fonts.load("600 40px Inter")]));
  const [total, starts] = await page.evaluate("[TOTAL, ST]");
  console.log(tall ? "Upright:" : "Wide:", total.toFixed(1), "seconds; scenes at", starts.map((x) => x.toFixed(1)).join(" "));
  const shot = async (t) => { await page.evaluate((t) => seek(t), t); return page.screenshot({ type: "jpeg", quality: 92 }); };
  if (process.env.FRAME) {
    for (const [i, t] of process.env.FRAME.split(",").entries()) if (Number(t) < total) writeFileSync(`weekly/tmp/${tall ? "u" : "f"}${i}.jpg`, await shot(Number(t)));
    return page.close();
  }
  const name = `${iso(monday)}${tall ? "-short" : ""}.mp4`, tmp = `weekly/tmp/${name}`;
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-i", "weekly/music.m4a", "-t", String(total),
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-af", `afade=t=out:st=${total - 1.2}:d=1.2`, "-c:v", "libx264", "-preset", "medium", "-crf", tall ? "23" : "25", "-maxrate", tall ? "5000k" : "3000k", "-bufsize", "8000k",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", tmp], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((ok, no) => ff.on("close", (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
  for (let i = 0; i < total * 30; i++) if (!ff.stdin.write(await shot(i / 30))) await new Promise((r) => ff.stdin.once("drain", r));
  ff.stdin.end();
  await done;
  writeFileSync(`${OUT}/cover${tall ? "-short" : ""}.jpg`, await shot(starts[0] + (tall ? 2.5 : 4.5)));
  await page.close();
  copyFileSync(tmp, `${OUT}/${name}`);
  return name;
}
// Ready to paste under a post. Only teams that went up are named.
const caption = [data.hs[0] ? `${data.hs[0].number} ${data.hs[0].name} climbed ${Math.round(data.hs[0].d)} points ${data.span}! 📈` : "The week in VEX", "",
  ...(data.hs.length ? ["Biggest movers:", ...data.hs.map((x, i) => `${i + 1}. ${x.number} ${x.name} (+${Math.round(x.d)})`), ""] : []), `Highest score: ${data.high.score} by ${data.high.teams.join(" and ")}`, "",
  "Is your team next? Look it up free: stataboy.github.io/vex-scout", "Follow for a new video every Monday.", "", "#VEXRobotics #V5RC #VEXOverride #robotics #STEM"].join("\n");
mkdirSync(OUT, { recursive: true });
const name = await film(false), short_ = await film(true);
if (process.env.FRAME) { console.log(caption); await browser.close(); process.exit(); }
await browser.close();
copyFileSync(tmp, `${OUT}/${name}`);
const files = readdirSync(OUT).filter((f) => /^\d{4}-\d\d-\d\d\.mp4$/.test(f)).sort().reverse();
for (const f of files.slice(KEEP)) for (const x of [f, f.replace(".mp4", "-short.mp4")]) rmSync(`${OUT}/${x}`, { force: true });
const old = existsSync(`${OUT}/list.json`) ? JSON.parse(readFileSync(`${OUT}/list.json`, "utf8")) : [];
const list = [{ file: name, short: short_, caption, dates: data.dates, mover: data.hs[0] ? `${data.hs[0].number} ${data.hs[0].name}` : "" }, ...old.filter((x) => x.file !== name)].slice(0, KEEP);
writeFileSync(`${OUT}/list.json`, `${JSON.stringify(list, null, 1)}\n`);
rmSync("weekly/tmp", { recursive: true, force: true });
console.log("Made", name);
