// Makes a recap video of one event: numbers, qualifying, highest score, the road to the final, the final and the champions.
// Usage: EVENT=RE-V5RC-26-4952 node scripts/recap.mjs   (env DATA = a folder or address with the site's json files, FRAME = seconds,seconds only draws those)
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Codes with IQ in them are VEX IQ events: those come from the VEX IQ files and go to site/iq/recap.
const sku = (process.env.EVENT || "").trim().toUpperCase(), IQ = /IQ/.test(sku), FROM = process.env.DATA || `https://stataboy.github.io/vex-scout${IQ ? "/iq" : ""}`, OUT = IQ ? "site/iq/recap" : "site/recap";
if (!/^[A-Z0-9-]{5,40}$/.test(sku)) throw new Error("Which event? Set EVENT to its code.");
const load = async (name) => (FROM.startsWith("http") ? (await fetch(`${FROM}/${name}?t=${Date.now()}`)).json() : JSON.parse(readFileSync(path.join(FROM, name), "utf8")));
async function v5() {
const [[info, ...T], [events, ...M], [, ...calendar], [aw, ...awards]] = await Promise.all(["teams.json", "matches.json", "events.json", "awards.json"].map(load));
const at = events.findIndex((e) => e[3] === sku), ev = calendar.find((e) => e[0] === sku), l = M.filter((m) => m[0] === at).reverse(); // oldest first
if (at < 0 || !ev) throw new Error(`${sku} has no results.`);
const num = (k) => (typeof k === "number" ? T[k][0] : k), nameOf = (n) => { const t = T.find((t) => t[0] === n); return t && t[1] !== n ? t[1] : ""; }, side = (s) => s.map(num);
const day = (d, o) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...o }), end = ev[3] || ev[2];

const quals = l.filter((m) => m[2] === 2), finals = l.filter((m) => m[2] === 5), last = finals.at(-1);
if (!last) throw new Error("The final has not been played yet.");
// With several divisions the last final decides. All its games are between the same two alliances.
const id = (s) => side(s).sort().join(), same = finals.filter((m) => [id(m[6]), id(m[7])].sort().join("|") === [id(last[6]), id(last[7])].sort().join("|"));
const red = id(same[0][6]), games = same.map((m) => (id(m[6]) === red ? [m[4], m[5]] : [m[5], m[4]])), w = [0, 0];
for (const g of games) if (g[0] !== g[1]) w[g[0] > g[1] ? 0 : 1]++;
const said = (awards.find((a) => a[0] === sku)?.[1] ?? []).find(([n]) => /^tournament champions?$/i.test(aw.names[n]))?.[2]?.map(num);
if (w[0] === w[1] && !said) throw new Error("The final is not decided yet.");
const R = side(same[0][6]), Bl = side(same[0][7]), redWon = said ? R.every((n) => said.includes(n)) : w[0] > w[1], champs = redWon ? R : Bl, key = [...champs].sort().join();
const ROUND = { 6: "Round of 16", 3: "Quarterfinal", 4: "Semifinal" };
const road = l.filter((m) => ROUND[m[2]] && [id(m[6]), id(m[7])].includes(key)).map((m) => { const r = id(m[6]) === key; return { round: ROUND[m[2]], us: r ? m[4] : m[5], them: r ? m[5] : m[4], foes: side(r ? m[7] : m[6]) }; }).filter((x) => x.us > x.them).slice(-3);
// The bracket, worked out backwards from the final: rounds[0] = the two finalists, rounds[1] = the four semifinalists and so on, in drawing order.
const ko = l.filter((m) => ROUND[m[2]]), rounds = [[{ t: R, f: 0, won: redWon }, { t: Bl, f: 1, won: !redWon }]];
for (const r of [4, 3, 6]) {
  const next = rounds.at(-1).flatMap((e) => {
    const m = e && ko.filter((m) => m[2] === r && [id(m[6]), id(m[7])].includes([...e.t].sort().join())).at(-1);
    if (!m) return [null, null];
    const a = side(m[6]), b = side(m[7]), mine = [...e.t].sort().join() === id(m[6]);
    return mine ? [{ t: e.t, f: e.f, won: true }, { t: b, f: -1, won: false }] : [{ t: a, f: -1, won: false }, { t: e.t, f: e.f, won: true }];
  });
  if (!next.some(Boolean)) break;
  rounds.push(next);
}
const inBracket = new Set(rounds.flat().filter(Boolean).flatMap((e) => e.t));
const rec = new Map();
for (const m of quals) for (const [s, d] of [[m[6], m[4] - m[5]], [m[7], m[5] - m[4]]]) for (const k of s) { const x = rec.get(k) ?? [0, 0, 0]; x[d > 0 ? 0 : d < 0 ? 1 : 2]++; rec.set(k, x); }
const pts = new Map((ev[10] || []).map((p) => [p[0], p])), official = pts.size > 0 && [...pts.values()].every((p) => p[4]) && new Set([...pts.values()].map((p) => p[5] || 0)).size === 1;
const order = [...rec].filter(([k]) => typeof k === "number").sort(([a, x], [b, y]) => (official ? pts.get(a)[4] - pts.get(b)[4] : 2 * y[0] + y[2] - 2 * x[0] - x[2] || (pts.get(b)?.[1] ?? 0) - (pts.get(a)?.[1] ?? 0) || (pts.get(b)?.[2] ?? 0) - (pts.get(a)?.[2] ?? 0))).slice(0, 5);
const best = l.flatMap((m) => [{ m, score: m[4], teams: side(m[6]), red: true }, { m, score: m[5], teams: side(m[7]), red: false }]).sort((a, b) => b.score - a.score)[0];
const title = ev[1].replace(/[™®]/g, "").replace(/\s+@ .*$|!/g, "").replace(/\s*(VEX )?V5 (Robotics Competition|RC).*$|\s*VEX Robotics Competition.*$|\s*Signature Event.*$|:.*$/i, "").trim(), words = title.split(" "), lines = [];
for (const x of words) if (lines.length && (lines.at(-1) + " " + x).length <= 13) lines[lines.length - 1] += " " + x; else lines.push(x);
const place = (t) => { const [state, country, region] = info.places[t[4]]; return [region?.includes("not known") ? state : region || state, country !== "United States" && country !== region ? country : ""].filter(Boolean).join(", "); };
const others = [...champs, ...(redWon ? Bl : R), ...order.map(([k]) => num(k))];
// Awards for teams, the biggest first. The finalists and champions have their own scenes.
const BIG = [/excellence/i, /^design/i, /innovate/i, /^think/i, /amaze/i, /^build/i, /^create/i, /judges/i, /skills/i];
const prizes = (awards.find((a) => a[0] === sku)?.[1] ?? []).map((a) => [aw.names[a[0]].replace(/\s*\(.*?\)\s*/g, " ").trim(), (a[2] ?? []).map(num)]).filter(([n, t]) => t.length && t.length < 3 && BIG.some((r) => r.test(n)) && !/tournament|volunteer|mentor|teacher|partner/i.test(n))
  .sort((a, b) => BIG.findIndex((r) => r.test(a[0])) - BIG.findIndex((r) => r.test(b[0]))).slice(0, 6).map(([n, t]) => ({ name: n.replace(/ Award/, ""), teams: t, who: t.length === 1 ? nameOf(t[0]) : "" }));
const data = {
  title: lines, dates: ev[3] ? `${day(ev[2], { month: "long", day: "numeric" })} to ${day(end, { month: "long", day: "numeric", year: "numeric" })}` : day(end, { month: "long", day: "numeric", year: "numeric" }), where: [ev[4], ev[5] || ev[6]].filter(Boolean).join(", "),
  teams: rec.size, matches: l.length, all: [...rec.keys()].map(num).sort((a, b) => parseInt(a) - parseInt(b) || (a < b ? -1 : 1)).map((n) => [n, inBracket.has(n) ? 1 : 0]), inn: inBracket.size, rounds,
  unbeaten: [...rec.values()].filter((x) => x[0] && !x[1] && !x[2]).length, official, quals: order.map(([k, x]) => ({ number: T[k][0], name: T[k][1] || T[k][0], where: place(T[k]), rec: x })),
  high: { score: best.score, teams: best.teams, red: best.red, redTeams: side(best.m[6]), blueTeams: side(best.m[7]), rs: best.m[4], bs: best.m[5], label: { 2: "Match", 6: "Round", 3: "Quarter", 4: "Semi", 5: "Final" }[best.m[2]] + (best.m[2] === 2 ? " " + best.m[1].replace(/\D/g, "") : ""), match: `In ${best.m[1].replace(/^Q(\d+)/, "qualifier $1").replace(/^R16 #(\d+).*/, "round of 16, match $1").replace(/^QF #(\d+).*/, "quarterfinal $1").replace(/^SF #(\d+).*/, "semifinal $1").replace(/^Final #\d+-(\d+)/, "game $1 of the final")}` },
  awards: prizes, score: games.map((g) => (redWon ? g : [g[1], g[0]]).join("–")).join("\u00a0\u00a0\u00a0"), path: road, final: { red: R, blue: Bl, games }, champs: { teams: champs, names: champs.map(nameOf), red: redWon },
  hs: [], ms: [], top: [...new Set(others)].slice(0, 4).map((number) => ({ number })),
};
const score = games.map((g) => (redWon ? g : [g[1], g[0]]).join("–")).join(", "), who = champs.join(" and "), comeback = games.length === 3 && (redWon ? games[0][0] < games[0][1] : games[0][1] < games[0][0]);
const caption = [`🏆 ${who} win the ${title}!`, "", `${comeback ? "They lost game 1 of the final, then came back to win it" : "The final"}: ${score}`, `Highest score: ${best.score} by ${best.teams.join(" and ")}`, `${data.teams} teams, ${data.matches} matches`, "", `Bracket, awards and every match: stataboy.github.io/vex-scout/#event-${sku}`, "", "#VEXRobotics #V5RC #VEXOverride #robotics #STEM"].join("\n");
return { data, caption, title, who };
}

async function iq() {
  const [[info, ...T], [, ...E], [{ names }, ...res], [, ...M]] = await Promise.all(["teams.json", "events.json", "results.json", "matches.json"].map(load));
  const at = E.findIndex((e) => e[0] === sku), ev = E[at], r = res.find((x) => x[0] === sku), l = M.filter((m) => m[0] === at && m[3] > 0);
  if (!ev || !l.length) throw new Error(`${sku} has no results.`);
  const num = (k) => T[k]?.[0] ?? "?", nameOf = (k) => (T[k] && T[k][1] !== T[k][0] ? T[k][1] : ""), day = (d, o) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...o }), end = ev[3] || ev[2];
  const quals = l.filter((m) => m[2] === 2), all = l.filter((m) => m[2] > 2), whole = all.filter((m) => /^finals?$/i.test(m[6] || "")), finals = [...(whole.length ? whole : all)].sort((a, b) => b[3] - a[3]);
  const prizesAll = r?.[3] ?? [], said = prizesAll.find(([k]) => /teamwork champion/i.test(names[k]) && !/division/i.test(names[k]))?.[2];
  if (!finals.length) throw new Error("The finals have not been played yet.");
  if (!said && new Set((r?.[1] ?? []).map((x) => x[4] || "")).size > 1 && !whole.length) throw new Error("The final among the divisions is not in yet.");
  const best = finals[0], champs = said?.length ? said : [best[4], best[5]];
  finals.sort((a, b) => b[3] - a[3] || (champs.includes(b[4]) ? 1 : 0) - (champs.includes(a[4]) ? 1 : 0));
  const teams = [...new Set(quals.flatMap((m) => [m[4], m[5]]))].filter((k) => k >= 0), inn = new Set(all.flatMap((m) => [m[4], m[5]])), high = [...l].sort((a, b) => b[3] - a[3])[0];
  const place = (k) => { const [state, country, region] = info.places[T[k][4]]; return [region?.includes("not known") ? state : region || state, country !== "United States" && !region?.includes(country) ? country : ""].filter(Boolean).join(", "); };
  const title = ev[1].replace(/[™®!]/g, "").replace(/\s+@ .*$/, "").replace(/\s*(the )?(VEX ?IQ|VIQ(RC|C)?)\b.*$|\s*VEX Robotics Competition.*$|\s*Signature Event.*$|:.*$/i, "").replace(/^VEX Robotics\s*\|?\s*/i, "").replace(/[\s|,–-]+$/, "").trim() || ev[1].slice(0, 40), grade = /middle|\bMS\b/i.test(ev[1]) && !/elementary|\bES\b/i.test(ev[1]) ? "Middle school" : /elementary|\bES\b/i.test(ev[1]) && !/middle|\bMS\b/i.test(ev[1]) ? "Elementary school" : "";
  const lines = [];
  for (const x of title.split(" ")) if (lines.length && (lines.at(-1) + " " + x).length <= 13) lines[lines.length - 1] += " " + x; else lines.push(x);
  const BIG = [/excellence/i, /^design/i, /innovate/i, /^think/i, /amaze/i, /^build/i, /^create/i, /judges/i, /skills champion/i];
  const awards = prizesAll.map(([k, , t]) => [names[k].replace(/\s*\(.*?\)\s*/g, " ").trim(), t]).filter(([n, t]) => t.length && t.length < 3 && BIG.some((x) => x.test(n))).sort((a, b) => BIG.findIndex((x) => x.test(a[0])) - BIG.findIndex((x) => x.test(b[0]))).slice(0, 6).map(([n, t]) => ({ name: n.replace(/ Award/, ""), teams: t.map(num), who: t.length === 1 ? nameOf(t[0]) : "" }));
  const pair = (m) => { const p = [m[4], m[5]]; return p.map(num); }, order = [...(r?.[1] ?? [])].sort((a, b) => b[2] - a[2]).slice(0, 5), who = champs.map(num).join(" and ");
  const data = {
    iq: 1, title: lines, dates: ev[3] ? `${day(ev[2], { month: "long", day: "numeric" })} to ${day(end, { month: "long", day: "numeric", year: "numeric" })}` : day(end, { month: "long", day: "numeric", year: "numeric" }), where: [[ev[4], ev[5] || ev[6]].filter(Boolean).join(", "), grade].filter(Boolean).join(". "),
    teams: teams.length, matches: l.length, all: teams.map((k) => [num(k), inn.has(k) ? 1 : 0]).sort((a, b) => parseInt(a[0]) - parseInt(b[0]) || (a[0] < b[0] ? -1 : 1)), inn: inn.size, rounds: [], unbeaten: 0, official: true,
    quals: order.map(([k, , avg]) => ({ number: num(k), name: T[k][1] || num(k), where: place(k), avg, rec: [0, 0, 0] })),
    high: { score: high[3], teams: pair(high), label: high[2] === 2 ? `Match ${high[1].replace(/\D/g, "")}` : "Final" },
    finals: finals.map((m) => ({ teams: pair(m), score: m[3] })), awards, score: `${best[3]} points together`, path: [], final: { red: [], blue: [], games: [] }, champs: { teams: champs.map(num), names: champs.map(nameOf), red: true },
    hs: [], ms: [], top: [...new Set([...champs, ...order.map((x) => x[0])])].slice(0, 4).map((k) => ({ number: num(k) })),
  };
  const caption = [`🏆 ${who} win ${title}${grade ? ` (${grade.toLowerCase()})` : ""}!`, "", `Winning final: ${best[3]} points together${finals[1] ? `, second place had ${finals[1][3]}` : ""}`, `Highest score: ${high[3]} by ${pair(high).join(" and ")}`, `${data.teams} teams, ${data.matches} matches`, "", `Finals, awards and every match: stataboy.github.io/vex-scout/iq/#event-${sku}`, "", "#VEXIQ #VIQRC #VEXLevelUp #robotics #STEM"].join("\n");
  return { data, caption, title: title + (grade ? ` (${grade === "Middle school" ? "MS" : "ES"})` : ""), who };
}
const { data, caption, title, who } = await (IQ ? iq() : v5());
console.log("DATA", JSON.stringify(data));

if (process.env.DRY) process.exit();
const { chromium } = await import("playwright-core");
mkdirSync("weekly/tmp", { recursive: true });
const font = (n) => pathToFileURL(path.resolve(`node_modules/@fontsource-variable/${n}/files/${n}-latin-wght-normal.woff2`)).href, film0 = readFileSync("weekly/film.html", "utf8"), cut = film0.indexOf("const S=[];");
if (process.env.DATAFILE) Object.assign(data, JSON.parse(readFileSync(process.env.DATAFILE, "utf8")));
writeFileSync("weekly/tmp/recap.html", (film0.slice(0, cut) + readFileSync("weekly/recap.js", "utf8") + "</script>").replace("NUNITO", font("nunito")).replace("INTER", font("inter")).replace("/*DATA*/null", () => JSON.stringify(data).replace(/</g, "\\u003c")));
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--allow-file-access-from-files"] });
async function film(tall) {
  const page = await browser.newPage({ viewport: tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 } });
  page.on("pageerror", (e) => { console.error(e); process.exitCode = 1; });
  await page.goto(pathToFileURL(path.resolve("weekly/tmp/recap.html")).href + (tall ? "#tall" : ""));
  await page.evaluate(() => Promise.all([document.fonts.load("900 40px Nunito"), document.fonts.load("600 40px Inter")]));
  const [total, starts] = await page.evaluate("[TOTAL, ST]");
  console.log(tall ? "Upright:" : "Wide:", total.toFixed(1), "seconds; scenes at", starts.map((x) => x.toFixed(1)).join(" "));
  const shot = async (t) => { await page.evaluate((t) => seek(t), t); return page.screenshot({ type: "jpeg", quality: 92 }); };
  if (process.env.FRAME) { for (const [i, s] of starts.entries()) writeFileSync(`weekly/tmp/${tall ? "u" : "f"}${i}.jpg`, await shot(s + ((starts[i + 1] ?? total) - s) * +(process.env.AT || 0.85))); return page.close(); }
  const name = `${sku}${tall ? "-short" : ""}.mp4`, tmp = `weekly/tmp/${name}`;
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-i", "weekly/music.m4a", "-t", String(total), "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-af", `afade=t=out:st=${total - 1.2}:d=1.2`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-maxrate", "4500k", "-bufsize", "9000k", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", tmp], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((ok, no) => ff.on("close", (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())));
  for (let i = 0; i < total * 30; i++) if (!ff.stdin.write(await shot(i / 30))) await new Promise((r) => ff.stdin.once("drain", r));
  ff.stdin.end();
  await done;
  if (!tall) writeFileSync(`${OUT}/${sku}.jpg`, await shot(starts.at(data.awards.length ? -3 : -2) + 3));
  await page.close();
  copyFileSync(tmp, `${OUT}/${name}`);
  return name;
}
mkdirSync(OUT, { recursive: true });
const file = await film(false), short = await film(true);
await browser.close();
if (process.env.FRAME) { console.log(caption); process.exit(); }
const old = existsSync(`${OUT}/list.json`) ? JSON.parse(readFileSync(`${OUT}/list.json`, "utf8")) : [];
writeFileSync(`${OUT}/list.json`, `${JSON.stringify([{ sku, title, dates: data.dates, champions: who, file, short, cover: `${sku}.jpg`, caption }, ...old.filter((x) => x.sku !== sku)].slice(0, 12), null, 1)}\n`);
rmSync("weekly/tmp", { recursive: true, force: true });
console.log("Made", file);
