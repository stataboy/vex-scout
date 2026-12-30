// Downloads VEX IQ results and writes the files for site/iq into iqdata/site. The main workflow copies them onto the site.
import { createClient } from "@libsql/client";
import { appendFileSync, mkdirSync } from "node:fs";
import { vexClient } from "../lib/vex.js";
import { exportIq, updateIq } from "../lib/iq.js";

const key = process.env.VEX_API_KEY?.trim(), minutes = Number(process.env.TIME_LIMIT_MINUTES || 40);
if (!key) throw new Error("No VEX_API_KEY.");
mkdirSync("iqdata", { recursive: true });
const db = createClient({ url: "file:iqdata/iq.db", timeout: 15000 });
// V5 shares this key and goes first: go slowly while V5 matches are being played.
let gap = 1000, looked = 0;
const pace = async () => {
  if (Date.now() - looked > 3 * 60_000) {
    looked = Date.now();
    try { const r = await fetch(`https://stataboy.github.io/vex-scout/live/index.json?t=${looked}`), l = r.ok ? await r.json() : {}; gap = Object.keys(l.events ?? {}).length && looked - Date.parse(l.updated) < 36e5 ? 2200 : 1000; } catch { gap = 1600; }
  }
  return gap;
};
const stats = await updateIq(vexClient({ key, gap: pace }), db, { until: Date.now() + minutes * 60_000, log: console.log });
console.log(stats);
const saved = await exportIq(db, "iqdata/site");
console.log(saved ?? "The first download is not finished, so there is nothing to show yet.");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `left=${stats.left}\nready=${Boolean(saved)}\ntoday=${stats.today}\nv5=${gap > 2000}\n`);
