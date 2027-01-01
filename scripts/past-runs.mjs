// Adds the runs behind each best combined skills score to the finished seasons, from the saved downloads in data/.
import { createClient } from "@libsql/client";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { skillRuns } from "../lib/skill-runs.js";
for (const f of existsSync("data") ? readdirSync("data").filter((x) => /^past-\d+\.db$/.test(x)) : []) {
  try {
    const db = createClient({ url: `file:data/${f}` }), one = async (q) => (await db.execute(q)).rows[0];
    const start = (await one(`SELECT start FROM events ORDER BY start LIMIT 1 OFFSET (SELECT COUNT(*)/2 FROM events)`))?.start;
    if (!start) { console.log(f, "empty"); continue; }
    const y = Number(start.slice(0, 4)) - (start.slice(5) < "05-01" ? 1 : 0), years = `${y}-${String(y + 1).slice(2)}`;
    const college = (await one(`SELECT COUNT(*) n FROM teams WHERE grade='College'`)).n > (await one(`SELECT COUNT(*) n FROM teams WHERE grade<>'College'`)).n;
    const out = `site/past/${years}/${college ? "vexu/" : ""}teams.json`;
    if (!existsSync(out)) { console.log(f, years, "no file"); continue; }
    const [info, ...teams] = JSON.parse(readFileSync(out, "utf8")), runs = await skillRuns(db), off = teams.filter((t) => t[9] + t[10] !== t[11]);
    const use = Object.fromEntries(off.filter((t) => runs[t[0]] && runs[t[0]][0] + runs[t[0]][1] === t[11]).map((t) => [t[0], runs[t[0]]]));
    console.log(f, years, college ? "VEX U" : "", "do not add up:", off.length, "put right:", Object.keys(use).length);
    info.runs = use;
    writeFileSync(out, `[\n${[info, ...teams].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  } catch (e) { console.log(f, e.message); }
}
