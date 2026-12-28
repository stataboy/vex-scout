// Teams the site owner placed by hand in one finished season only. The live season uses FIXED in regions.js.
// Run "node lib/past-fixes.js" after adding some, to put them into the seasons already saved.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REGIONS } from "./regions.js";

export const PAST_FIXED = {
  "2025-26": {
    "85085W": "Florida", "85085H": "Florida", "85085B": "Florida", "85085R": "Florida",
    "1741A": "Florida South", "25577A": "Florida South", "9189X": "Texas Region 2",
  },
  "2024-25": {
    "3735B": "Texas Region 3", "3735C": "Texas Region 3", "41869B": "Texas Region 3", "8631W": "Texas Region 5", "28006X": "Texas Region 5",
    "63803M": "Florida South", "85085W": "Florida",
    "60612A": "California Region 2", "60612B": "California Region 2", "60612C": "California Region 2", "60612D": "California Region 2", "60612E": "California Region 2",
  },
  "2023-24": {
    "3735B": "Texas Region 3", "3337A": "Texas Region 3", "3337B": "Texas Region 3", "37439A": "Texas Region 2",
    "67246A": "New York South", "54101Z": "East China", "33351B": "Florida South", "27123B": "Texas Region 3",
  },
};

export function applyPastFixes(dir, years) {
  const n = move(path.join(dir, "teams.json"), years);
  move(path.join(dir, "top.json"), years, true); // the first 50 ranks, shown while the rest loads
  return n;
}

function move(file, years, some) {
  const fixes = PAST_FIXED[years];
  if (!fixes || !existsSync(file)) return 0;
  const lines = readFileSync(file, "utf8").split("\n");
  const at = lines.findIndex((l) => l.startsWith('{"updated"')), info = JSON.parse(lines[at].replace(/,$/, "")), { places } = info;
  const left = new Set(Object.keys(fixes));
  let changed = 0;
  for (let i = at + 1; i < lines.length; i++) {
    if (!lines[i].startsWith("[")) continue;
    const comma = lines[i].endsWith(","), row = JSON.parse(comma ? lines[i].slice(0, -1) : lines[i]), region = fixes[String(row[0]).toUpperCase()];
    if (!region) continue;
    if (!REGIONS.includes(region)) throw new Error(`${region} is not a VEX region.`);
    left.delete(String(row[0]).toUpperCase());
    const [state, country, old] = places[row[4]];
    if (old === region) continue;
    let p = places.findIndex((x) => x[0] === state && x[1] === country && x[2] === region);
    if (p < 0) p = places.push([state, country, region]) - 1;
    row[4] = p;
    lines[i] = JSON.stringify(row) + (comma ? "," : "");
    changed++;
  }
  lines[at] = JSON.stringify(info) + ",";
  if (changed) writeFileSync(file, lines.join("\n"));
  if (left.size && !some) console.log(`${years}: not found: ${[...left].join(", ")}`);
  return changed;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const y of Object.keys(PAST_FIXED)) console.log(y, applyPastFixes(path.join("site/past", y), y), "teams moved");
