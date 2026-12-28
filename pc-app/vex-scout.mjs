// VEX Scout on your own PC. Shows the same pages as the website and keeps a copy of the newest data,
// so it still opens without internet. It does not use a VEX key.
import http from "node:http";
import { exec } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = process.env.VEX_SCOUT_SITE || "https://stataboy.github.io/vex-scout/";
const PORT = Number(process.env.PORT || 3060); // a fixed address, because favorites and notes belong to it
const HOME = path.join(path.dirname(fileURLToPath(import.meta.url)), "copy");
const DATA = ["top.json", "teams.json", "matches.json", "events.json", "awards.json"];
const FILES = ["index.html", ...DATA];
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8" };
const say = (s) => console.log(`${new Date().toLocaleTimeString()}  ${s}`);
mkdirSync(HOME, { recursive: true });

async function get(name) {
  const res = await fetch(`${SITE}${name}?t=${Date.now()}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${name}: error ${res.status}`);
  return res.text();
}
const stamp = (text) => JSON.parse(text)[0].updated;
const saved = () => FILES.every((f) => existsSync(path.join(HOME, f)));

// The files refer to each other, so they are only saved as a complete set from one update.
async function refresh() {
  const top = await get("top.json"), now = stamp(top);
  const page = await get("index.html");
  if (!page.includes("<title>VEX Scout</title>")) throw new Error("the website did not answer normally");
  const same = saved() && stamp(readFileSync(path.join(HOME, "top.json"), "utf8")) === now;
  const files = { "index.html": page };
  if (!same) {
    files["top.json"] = top;
    for (const f of DATA.slice(1)) files[f] = await get(f);
    JSON.parse(files["matches.json"]); JSON.parse(files["awards.json"]);
    if ([stamp(files["teams.json"]), stamp(files["events.json"]), stamp(await get("top.json"))].some((s) => s !== now))
      throw new Error("the website was updating at the same moment");
  }
  for (const [f, text] of Object.entries(files)) {
    writeFileSync(path.join(HOME, f + ".new"), text);
    renameSync(path.join(HOME, f + ".new"), path.join(HOME, f));
  }
  say(`${same ? "Already up to date" : "Got new data"}. Results are from ${new Date(now).toLocaleString()}.`);
}
async function keepFresh() {
  let wait = 10 * 60_000;
  try { await refresh(); } catch (e) {
    say(`Could not get new data (${e.cause?.code ?? e.message}). ${saved() ? "Showing the last saved copy." : "Trying again in a minute."}`);
    wait = 60_000;
  }
  setTimeout(keepFresh, wait);
}

// Past seasons are fetched the first time someone opens one, then kept. The two lists can still grow, so those are checked each time. VEX U is too.
const PAST = /^(?:past\/(?:seasons|teams|videos|\d{4}-\d\d\/(?:vexu\/)?(?:top|teams|matches|events|awards))|vexu\/(?:top|teams|matches|events|awards))\.json$/;
async function past(name, res) {
  const file = path.join(HOME, name), have = existsSync(file), done = (code, body) => res.writeHead(code, { "Content-Type": TYPES[".json"], "Cache-Control": "no-cache" }).end(body);
  if (have && name.split("/").length > 2) return done(200, readFileSync(file));
  try {
    const text = await get(name);
    JSON.parse(text);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file + ".new", text);
    renameSync(file + ".new", file);
    done(200, text);
  } catch { have ? done(200, readFileSync(file)) : done(404, "[]"); }
}

const waiting = `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>VEX Scout</title>
<body style="font:18px system-ui;padding:3rem">Getting the newest results. This page opens by itself in a moment.`;
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, "http://x").pathname).slice(1) || "index.html";
  if (PAST.test(name)) return past(name, res);
  if (!FILES.includes(name)) return res.writeHead(404).end("Not found");
  const send = (code, body) => res.writeHead(code, { "Content-Type": TYPES[path.extname(name)], "Cache-Control": "no-cache" }).end(body);
  if (!saved()) return name === "index.html" ? send(200, waiting) : send(503, "[]");
  send(200, readFileSync(path.join(HOME, name)));
});
const openPage = () => process.platform === "win32" && exec(`start "" http://localhost:${PORT}`);
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") { console.log("\nVEX Scout is already open in another window."); openPage(); }
  else console.log(`\nVEX Scout could not start: ${e.message}`);
  process.exitCode = 1;
});
// Only this computer can open it.
server.listen(PORT, "127.0.0.1", () => {
  console.log(`\nVEX Scout is open at http://localhost:${PORT}\nKeep this window open while you use it. Close it to stop.\n`);
  openPage();
  keepFresh();
});
