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
  "2022-23": {
    "27123C": "Texas Region 3", "27123J": "Texas Region 3",
    "49637B": "California Region 3",
    "1391A": "Florida South", "33351B": "Florida South", "25577A": "Florida South",
    "31078A": "Florida",
    "81535A": "Texas Region 1",
  },
  "2021-22": {
    "27123A": "Texas Region 3", "27123B": "Texas Region 3", "27123C": "Texas Region 3", "27123D": "Texas Region 3",
    "49637D": "California Region 3", "49637E": "California Region 3",
    "4800C": "California Region 4", "1799G": "California Region 4",
    "33133A": "Florida South", "45069A": "Florida South", "69731A": "Florida South",
  },
  "2020-21": {
    "98871A": "Texas Region 1", "98871B": "Texas Region 1",
    "462A": "California Region 4",
    "7121A": "Florida South",
    "1918C": "Florida", "1918P": "Florida",
  },
  "2019-20": {
    "9204A": "Texas Region 3",
    "98871A": "Texas Region 1", "98871B": "Texas Region 1", "98871C": "Texas Region 1",
    "70565B": "California Region 3", "70565C": "California Region 3",
    "4800C": "California Region 4",
    "1391B": "Florida South",
    "27806A": "West Virginia",
  },
  "2018-19": {
    "70565D": "California Region 3", "70565E": "California Region 3", "70565F": "California Region 3",
    "310C": "California Region 4",
    "18191A": "North China",
    "36005A": "Texas Region 1", "85961A": "Texas Region 1",
  },
  "2015-16": {
    "99679J": "Lebanon",
    "7060A": "East China", "7060B": "East China", "7437A": "East China", "7437B": "East China", "7544B": "East China", "7563A": "East China",
    "7563B": "East China", "7563C": "East China", "7671A": "East China", "7901A": "East China", "7901B": "East China", "7901C": "East China",
    "7925A": "East China", "7932A": "East China", "7932B": "East China", "7995A": "East China", "8227A": "East China", "8227C": "East China",
    "8227D": "East China", "8713A": "East China", "8834A": "East China", "8865A": "East China", "8982A": "East China", "8982B": "East China",
    "8982C": "East China", "8982D": "East China", "9279A": "East China", "9402A": "East China", "9593A": "East China", "9593B": "East China",
    "9593C": "East China", "32001A": "East China", "32003A": "East China", "32003B": "East China",
    "7125A": "West China", "7125B": "West China", "7125D": "West China", "7125E": "West China", "7134A": "West China", "7261A": "West China",
    "7261B": "West China", "7261C": "West China", "7335D": "West China", "7335E": "West China", "7385A": "West China", "7385B": "West China",
    "7678A": "West China", "7898A": "West China", "7898B": "West China", "8032A": "West China", "8032B": "West China", "8165A": "West China",
    "8165B": "West China", "8360A": "West China", "8360B": "West China", "9120A": "West China", "9286A": "West China", "9286B": "West China",
    "9327A": "West China", "9403A": "West China", "9444A": "West China", "9968D": "West China", "9968E": "West China", "9969E": "West China",
    "9969F": "West China", "98817D": "West China", "98817E": "West China", "99653C": "West China",
    "3097A": "South China", "7165B": "South China", "8426B": "South China", "98409A": "South China", "98409B": "South China",
    "7486A": "North China", "7486B": "North China", "7949A": "North China", "7949B": "North China",
    "7346A": "Middle China", "7782A": "Middle China",
    "635A": "California Region 4", "8671X": "California Region 4",
    "3435A": "Texas Region 5", "99566A": "Texas Region 5",
    "1098A": "New York South",
  },
  "2016-17": { // today's region names; notYet() turns them into the ones of that season
    "7563A": "East China", "7563B": "East China", "8834A": "East China", "8834B": "East China", "9402A": "East China", "9402B": "East China", "96963C": "East China",
    "7385A": "West China", "7385B": "West China", "8032A": "West China", "8032B": "West China", "9327A": "West China", "9327B": "West China", "9444A": "West China",
    "97056A": "North China", "97056B": "North China",
    "7346A": "Middle China",
    "8426B": "South China",
    "3953R": "California Region 4",
    "6720A": "Texas Region 6", "6720B": "Texas Region 6",
    "88957G": "Pennsylvania East",
  },
  "2017-18": {
    "3735A": "Texas Region 3", "3735B": "Texas Region 3", "9204C": "Texas Region 3", "9560A": "Texas Region 3",
    "66402A": "Texas Region 6", "66402B": "Texas Region 6",
    "70565A": "California Region 3", "70565C": "California Region 3",
    "1066C": "California Region 4", "6289C": "California Region 4",
    "7121G": "Florida South",
    "17095A": "North China",
    "45606A": "Texas Region 1",
    "88957G": "Pennsylvania East", "88957M": "Pennsylvania East",
    "40064K": "New York North",
  },
};

// Regions that did not exist yet in a season (site owner, 2026-12-29), and the region their teams belonged to then. From the names of the
// championships of those years: California and Texas had fewer parts, and Florida was one region.
//   Texas had 4 regions until 2022-23: today's Region 5 was in Region 2 (championships in Southlake and Granbury), Region 6 in Region 4.
//   No championship before 2019-20 names a numbered Texas region.
//   Pennsylvania had one state championship in 2014-15, and one for the East from 2015-16.
//   California has had 4 regions since August 2022 ("California is now 4 Regions", VEX Forum). Before that there were a north and a south.
export function notYet(years) {
  const y = Number(years.slice(0, 4)), out = {};
  if (y < 2019) for (const n of [1, 2, 3, 4, 5, 6]) out[`Texas Region ${n}`] = "Texas";
  else if (y < 2023) Object.assign(out, { "Texas Region 5": "Texas Region 2", "Texas Region 6": "Texas Region 4" });
  if (y < 2022) Object.assign(out, { "California Region 1": "California North", "California Region 2": "California North", "California Region 3": "California South", "California Region 4": "California South" });
  if (y < 2018) out["Florida South"] = "Florida";
  if (y < 2015) for (const n of ["East", "West", "(region not known)"]) out[`Pennsylvania ${n}`] = "Pennsylvania";
  return out;
}

// Older seasons often have no province for teams in China, only the city.
const CITIES = Object.fromEntries(Object.entries({
  "North China": "beijing|tianjin|baotou|hohhot|shijiazhuang|taiyuan|shenyang|dalian|harbin|changchun|qinhuangdao|inner mongolia",
  "East China": "shanghai|xiamen|fuzhou|nanjing|suzhou|wuxi|changzhou|nantong|hangzhou|ningbo|wenzhou|hefei|nanchang|jinan|qingdao|quanzhou",
  "Middle China": "wuhan|changsha|zhengzhou|luoyang", "South China": "guangzhou|foshan|shenzhen|dongguan|zhuhai|nanning|haikou|zhongshan",
  "West China": "xi'an|xian|chengdu|chongqing|xianyang|kunming|guiyang|lanzhou|urumqi|yinchuan|xining",
}).flatMap(([r, l]) => l.split("|").map((c) => [c, r])));

// Teams in split areas whose town VEX's events do not place: the region that the same town, or else the same team number, has in recent seasons.
// Only when at least 4 of 5 agree. (Site owner, 2026-12-29: do this for every season.)
let known;
function recent(root) {
  if (known) return known;
  known = new Map();
  for (const y of ["2023-24", "2024-25", "2025-26"]) {
    const f = path.join(root, y, "teams.json");
    if (!existsSync(f)) continue;
    const [info, ...teams] = JSON.parse(readFileSync(f, "utf8"));
    for (const t of teams) {
      const [state, , region] = info.places[t[4]];
      if (!region || region.includes("not known")) continue;
      for (const k of [`${state}#${/^\d+/.exec(t[0])?.[0]}`, `${state}|${String(t[3]).trim().toLowerCase()}`]) { const c = known.get(k) ?? known.set(k, {}).get(k); c[region] = (c[region] ?? 0) + 1; }
    }
  }
  return known;
}
const agreed = (c) => { const l = Object.entries(c ?? {}).sort((a, b) => b[1] - a[1]), n = l.reduce((s, x) => s + x[1], 0); return n && l[0][1] >= 0.8 * n ? l[0][0] : null; };
function likely(root, state, number, town) {
  const k = recent(root);
  return agreed(k.get(`${state}|${String(town).trim().toLowerCase()}`)) ?? agreed(k.get(`${state}#${/^\d+/.exec(number)?.[0]}`));
}

export function applyPastFixes(dir, years) {
  const n = move(path.join(dir, "teams.json"), years);
  move(path.join(dir, "top.json"), years, true); // the first 50 ranks, shown while the rest loads
  for (const d of [dir, path.join(dir, "vexu")]) for (const f of ["teams.json", "top.json", "events.json"]) relabel(path.join(d, f), notYet(years));
  return n;
}

// Puts the older name on every place and event that has a region from later years.
function relabel(file, names) {
  if (!Object.keys(names).length || !existsSync(file)) return;
  const [info, ...rows] = JSON.parse(readFileSync(file, "utf8")), events = path.basename(file) === "events.json";
  if (events) for (const r of rows) r[7] = names[r[7]] ?? r[7];
  else for (const p of info.places) p[2] = names[p[2]] ?? p[2];
  writeFileSync(file, `[\n${[info, ...rows].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
}

function move(file, years, some) {
  const fixes = PAST_FIXED[years] ?? {}, later = notYet(years);
  if (!existsSync(file)) return 0;
  const lines = readFileSync(file, "utf8").split("\n");
  const at = lines.findIndex((l) => l.startsWith('{"updated"')), info = JSON.parse(lines[at].replace(/,$/, "")), { places } = info;
  const left = new Set(Object.keys(fixes));
  let changed = 0;
  for (let i = at + 1; i < lines.length; i++) {
    if (!lines[i].startsWith("[")) continue;
    const comma = lines[i].endsWith(","), row = JSON.parse(comma ? lines[i].slice(0, -1) : lines[i]), wanted = fixes[String(row[0]).toUpperCase()] ?? (places[row[4]][2]?.startsWith("China (") ? CITIES[String(row[3]).trim().toLowerCase()] : places[row[4]][2]?.includes("not known") ? likely(path.dirname(path.dirname(file)), places[row[4]][0], row[0], row[3]) : null);
    if (!wanted) continue;
    // A region outside the VEX list, such as Lebanon, has to be there already, from other teams of that season.
    const known = places.findIndex((x) => x[2] === wanted);
    if (!REGIONS.includes(wanted) && known < 0) throw new Error(`${wanted} is not a VEX region.`);
    const region = later[wanted] ?? wanted;
    left.delete(String(row[0]).toUpperCase());
    const [state, country, old] = places[row[4]];
    if (old === region) continue;
    let p = !country && known >= 0 ? known : places.findIndex((x) => x[0] === state && x[1] === country && x[2] === region);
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
