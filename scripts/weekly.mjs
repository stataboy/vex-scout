// Makes the Monday video: biggest movers, highest score, champions, top 5 and what is coming up, from the results on the site.
// Usage: node scripts/weekly.mjs   (env DATA = a folder or address with the site's json files, DAY = pretend today is this date, FRAME = seconds,seconds only draws those)
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { isRanked, scorer } from "../lib/worlds.js";
import { climbers } from "../lib/iq.js";

// PROGRAM=iq makes the VEX IQ one.
const IQ = process.env.PROGRAM === "iq", FROM = process.env.DATA || `https://stataboy.github.io/vex-scout${IQ ? "/iq" : ""}`, OUT = IQ ? "site/iq/weekly" : "site/weekly", KEEP = 8, DAY = 864e5;
const load = async (name) => (FROM.startsWith("http") ? (await fetch(`${FROM}/${name}?t=${Date.now()}`)).json() : JSON.parse(readFileSync(path.join(FROM, name), "utf8")));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10), nice = (d, o = { month: "long", day: "numeric" }) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

// The week that just ended: Monday to Sunday, in US Eastern time.
const today = process.env.DAY || new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const noon = Date.parse(`${today}T12:00:00Z`), monday = noon - ((new Date(noon).getUTCDay() + 6) % 7) * DAY, to = iso(monday - DAY);

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
async function v5() {
const [[info, ...teamRows], [events, ...matches], [, ...calendar], awardsFile] = await Promise.all(["teams.json", "matches.json", "events.json", "awards.json"].map(load));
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

return {
  dates: `${nice(from)}${sameYear ? "" : `, ${y(from)}`} to ${nice(to)}, ${y(to)}`, span: weeks === 1 ? "this week" : `in the last ${weeks === 2 ? "two" : "three"} weeks`, asOf: nice(iso(Date.parse(info.updated)), { month: "long", day: "numeric", year: "numeric" }),
  count: { matches: played.length, events: new Set(played.map((m) => m.e[3] || m.e[0])).size },
  hs: get(false), ms: get(true),
  high: { score: best.score, teams: best.teams, red: best.red, event: short(best.m.e[0]) },
  wins: champions.map(({ r, win }) => ({ event: short(r[1]), teams: side(win).slice(0, 3) })),
  top: T.filter((t) => isRanked(t.row, info.min)).map((t) => ({ number: t.number, name: t.name, where: t.where, score: scorer(info)(t.row) })).sort((a, b) => b.score - a.score).slice(0, 5),
  next: next.map((r) => ({ date: nice(r[2], { month: "short", day: "numeric" }), name: short(r[1]), where: [r[4], r[5] || r[6]].filter(Boolean).join(", ") })),
};
}

// VEX IQ: two teams share a score, so movers climb in the score out of 100 and there is no Elo.
async function iq() {
  const [[info, ...rows], [, ...ev], [{ names }, ...res], [, ...ms]] = await Promise.all(["teams.json", "events.json", "results.json", "matches.json"].map(load));
  const T = rows.map((r) => { const [state, country, region] = info.places[r[4]], land = plain(region).includes(plain(country)) || country === "United States" ? "" : country; return { number: r[0], name: r[1] || r[0], level: r[5], where: [region?.includes("not known") ? state : region || state, land].filter(Boolean).join(", "), score: r[13], rank: r[14] }; });
  const end = (e) => e[3] || e[2], noonOf = (d) => Date.parse(`${d}T12:00:00Z`), at = new Map(ev.map((e) => [e[0], noonOf(e[2])]));
  const M = ms.filter((m) => m[3] > 0 && m[4] >= 0 && m[5] >= 0).map((m) => ({ e: ev[m[0]], round: m[2], score: m[3], a: m[4], b: m[5], at: noonOf(ev[m[0]][2]) })), S = res.flatMap(([sku, , sk]) => sk.map(([t, d, a]) => ({ team_id: t, best: d + a, at: at.get(sku) })));
  let weeks = 1, from, up, played;
  for (; weeks <= 3; weeks++) { from = iso(monday - weeks * 7 * DAY); up = climbers(M, S, (t) => T[t].level, noonOf(from) - DAY, noonOf(to)); played = M.filter((m) => m.e[2] >= from && m.e[2] <= to); if (up.filter((x) => T[x.t].level === 0).length >= 5 && up.filter((x) => T[x.t].level === 1).length >= 5) break; }
  weeks = Math.min(weeks, 3);
  if (played.length < 20) { console.log(`Only ${played.length} matches in three weeks, so there is no video this time.`); process.exit(); }
  const tidy = (n) => n.replace(/[™®]/g, "").replace(/_/g, " ").replace(/\b(20\d\d ?[-–/] ?(20)?\d\d )?(the )?VEX ?IQ( Robotics)?( Competitions?| Challenge)?\b|\bVIQ(RC|C)\b|\bSignature Event\b|\bLevel Up!?/gi, " ").replace(/^VEX Robotics\s*\|?\s*/i, "").replace(/\(\s*\)/g, " ").replace(/\s+:/g, ":").replace(/\s+/g, " ").replace(/^[\s:|,–-]+|[\s:|,–-]+$/g, "").trim() || n;
  // "Fun in the Sun: Elementary ES" becomes "Fun in the Sun (ES)".
  const short = (n) => { const x = tidy(n), k = x.indexOf(":"), h = k < 0 ? x : x.slice(0, k).trim(), t = k < 0 ? "" : x.slice(k + 1); if (k < 0 || h.replace(/[^\p{L}]/gu, "").length < 5) return x; const m = /middle|\bMS\b/i.test(t), e = /elementary|\bES\b/i.test(t); return /\b(MS|ES)\b|middle|elementary/i.test(h) || m === e ? h : `${h} (${m ? "MS" : "ES"})`; };
  const list = (g) => up.filter((x) => T[x.t].level === g).slice(0, 5).map((x) => ({ number: T[x.t].number, name: T[x.t].name, where: T[x.t].where, d: x.up })), best = [...played].sort((a, b) => b.score - a.score)[0];
  const bySku = new Map(ev.map((e) => [e[0], e])), size = new Map(res.map(([sku, tb]) => [sku, tb.length]));
  const wins = res.map(([sku, , , aw]) => ({ e: bySku.get(sku), win: aw.find(([k]) => /teamwork champion/i.test(names[k]) && !/division/i.test(names[k]))?.[2] ?? [] })).filter(({ e, win }) => e && win.length && end(e) >= from && end(e) <= to).sort((x, y) => y.e[8] - x.e[8] || size.get(y.e[0]) - size.get(x.e[0])).slice(0, 3);
  const soon = ev.filter((e) => e[2] >= iso(monday) && e[2] < iso(monday + 7 * DAY)), later = ev.filter((e) => e[8] && e[2] >= iso(monday) && e[2] < iso(monday + 28 * DAY)), n = (e) => (Array.isArray(e[10]) ? e[10].length : 0);
  const next = [...new Set([...later.sort((a, b) => (a[2] < b[2] ? -1 : 1)), ...soon.sort((a, b) => n(b) - n(a))])].slice(0, 4).sort((a, b) => (a[2] < b[2] ? -1 : 1)), y = (d) => d.slice(0, 4);
  return {
    words: { title: ["The week", "in VEX IQ"], size: 146, a: "Middle school", b: "Elementary school", rating: "score", points: "points", site: "stataboy.github.io/vex-scout/iq" },
    dates: `${nice(from)}${y(from) === y(to) ? "" : `, ${y(from)}`} to ${nice(to)}, ${y(to)}`, span: weeks === 1 ? "this week" : `in the last ${weeks === 2 ? "two" : "three"} weeks`, asOf: nice(iso(Date.parse(info.updated)), { month: "long", day: "numeric", year: "numeric" }),
    count: { matches: played.length, events: new Set(played.map((m) => m.e[0])).size }, hs: list(0), ms: list(1),
    high: { score: best.score, teams: [T[best.a].number, T[best.b].number], red: true, event: short(best.e[1]) },
    wins: wins.map(({ e, win }) => ({ event: short(e[1]), teams: win.slice(0, 2).map((k) => T[k].number) })),
    top: T.filter((t) => t.level === 0 && t.rank).sort((a, b) => a.rank - b.rank).slice(0, 5).map(({ number, name, where, score }) => ({ number, name, where, score })),
    next: next.map((e) => ({ date: nice(e[2], { month: "short", day: "numeric" }), name: short(e[1]), where: [e[4], e[5] || e[6]].filter(Boolean).join(", ") })),
  };
}
const data = await (IQ ? iq() : v5()), gain = (d) => (IQ ? d.toFixed(1) : Math.round(d));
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
const caption = [data.hs[0] ? `${data.hs[0].number} ${data.hs[0].name} climbed ${gain(data.hs[0].d)} points ${data.span}! 📈` : `The week in ${IQ ? "VEX IQ" : "VEX"}`, "",
  ...(data.hs.length ? ["Biggest movers:", ...data.hs.map((x, i) => `${i + 1}. ${x.number} ${x.name} (+${gain(x.d)})`), ""] : []), `Highest score: ${data.high.score} by ${data.high.teams.join(" and ")}`, "",
  `Is your team next? Look it up free: stataboy.github.io/vex-scout${IQ ? "/iq" : ""}`, "Follow for a new video every Monday.", "", IQ ? "#VEXIQ #VIQRC #VEXLevelUp #robotics #STEM" : "#VEXRobotics #V5RC #VEXOverride #robotics #STEM"].join("\n");
mkdirSync(OUT, { recursive: true });
const name = await film(false), short_ = await film(true);
if (process.env.FRAME) { console.log(caption); await browser.close(); process.exit(); }
await browser.close();
const files = readdirSync(OUT).filter((f) => /^\d{4}-\d\d-\d\d\.mp4$/.test(f)).sort().reverse();
for (const f of files.slice(KEEP)) for (const x of [f, f.replace(".mp4", "-short.mp4")]) rmSync(`${OUT}/${x}`, { force: true });
const old = existsSync(`${OUT}/list.json`) ? JSON.parse(readFileSync(`${OUT}/list.json`, "utf8")) : [];
const list = [{ file: name, short: short_, caption, dates: data.dates, mover: data.hs[0] ? `${data.hs[0].number} ${data.hs[0].name}` : "" }, ...old.filter((x) => x.file !== name)].slice(0, KEEP);
writeFileSync(`${OUT}/list.json`, `${JSON.stringify(list, null, 1)}\n`);
rmSync("weekly/tmp", { recursive: true, force: true });
console.log("Made", name);
