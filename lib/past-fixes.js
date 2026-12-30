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
    "381B": "Maryland", "8034A": "Maryland", "28558B": "Maryland", "36407A": "Maryland", "37493B": "Maryland", "37493C": "Maryland", "64840A": "Maryland", "72987A": "Maryland",
    "70565D": "California Region 3", "70565E": "California Region 3", "70565F": "California Region 3",
    "310C": "California Region 4",
    "18191A": "North China",
    "36005A": "Texas Region 1", "85961A": "Texas Region 1",
  },
  "2015-16": {
    "75A": "Maryland", "115F": "Maryland", "115G": "Maryland", "347A": "Maryland", "593A": "Maryland", "593B": "Maryland", "748A": "Maryland", "944A": "Maryland", "944B": "Maryland", "944C": "Maryland", "950A": "Maryland", "2528C": "Maryland", "2546X": "Maryland", "3087A": "Maryland", "3087B": "Maryland", "3087C": "Maryland", "3087D": "Maryland", "3720A": "Maryland", "3720B": "Maryland", "3720C": "Maryland", "3922A": "Maryland", "3922B": "Maryland", "3922C": "Maryland", "3922D": "Maryland", "5608A": "Maryland", "5839A": "Maryland", "5839B": "Maryland", "5839C": "Maryland", "5839D": "Maryland", "5839E": "Maryland", "6163B": "Maryland", "6274A": "Maryland", "6274G": "Maryland", "6274X": "Maryland", "6298A": "Maryland", "6298B": "Maryland", "6828A": "Maryland", "7651M": "Maryland", "8005A": "Maryland", "8557A": "Maryland", "8557B": "Maryland", "8587B": "Maryland", "8612A": "Maryland", "8678A": "Maryland", "8902A": "Maryland", "9075A": "Maryland", "9075B": "Maryland", "9075C": "Maryland", "9290A": "Maryland", "9290B": "Maryland", "9290C": "Maryland", "9290E": "Maryland", "9760A": "Maryland", "97503Z": "Maryland", "97919A": "Maryland", "97919B": "Maryland", "98977A": "Maryland",
    "9559A": "New York South",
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
  "2014-15": {
    "46A": "Virginia", "46B": "Virginia", "46C": "Virginia", "46D": "Virginia", "46E": "Virginia", "154A": "Virginia", "154C": "Virginia", "718A": "Virginia", "718B": "Virginia", "718C": "Virginia", "718D": "Virginia", "718E": "Virginia", "983A": "Virginia", "983B": "Virginia", "983C": "Virginia", "983D": "Virginia", "983E": "Virginia", "983F": "Virginia", "983G": "Virginia", "983H": "Virginia", "1113A": "Virginia", "1113B": "Virginia", "1113C": "Virginia", "1113D": "Virginia", "1113E": "Virginia", "1214A": "Virginia", "1214B": "Virginia", "1214C": "Virginia", "1214D": "Virginia", "1214E": "Virginia", "1231A": "Virginia", "1231B": "Virginia", "1231C": "Virginia", "1231D": "Virginia", "1231E": "Virginia", "1481A": "Virginia", "1481B": "Virginia", "1481C": "Virginia", "1481D": "Virginia", "1481E": "Virginia", "1481F": "Virginia", "1481G": "Virginia", "1489A": "Virginia", "1489B": "Virginia", "1489C": "Virginia", "1489D": "Virginia", "1489E": "Virginia", "1575A": "Virginia", "1575B": "Virginia", "1575C": "Virginia", "1575D": "Virginia", "1575E": "Virginia", "1575W": "Virginia", "1575X": "Virginia", "1575Z": "Virginia", "2068A": "Virginia", "2068D": "Virginia", "2068F": "Virginia", "2068G": "Virginia", "2068H": "Virginia", "4303A": "Virginia", "4303B": "Virginia", "4303C": "Virginia", "5000R": "Virginia", "5000S": "Virginia", "5000V": "Virginia", "5000X": "Virginia", "5000Z": "Virginia", "5173E": "Virginia", "5173G": "Virginia", "5173M": "Virginia", "5173S": "Virginia", "5173Z": "Virginia", "5270P": "Virginia", "5270Y": "Virginia", "6097A": "Virginia", "6097B": "Virginia", "6476Z": "Virginia", "6751A": "Virginia", "6751B": "Virginia", "6751C": "Virginia", "6751D": "Virginia", "6751E": "Virginia", "6800B": "Virginia", "6800G": "Virginia", "6883A": "Virginia", "6883C": "Virginia", "7492A": "Virginia", "7492B": "Virginia", "7492C": "Virginia", "8450B": "Virginia", "8450C": "Virginia", "8567S": "Virginia", "8567T": "Virginia", "8567U": "Virginia", "8579A": "Virginia", "8579B": "Virginia", "8579C": "Virginia", "8579D": "Virginia", "9332G": "Virginia", "9377B": "Virginia", "9759A": "Virginia", "9759B": "Virginia", "9916B": "Virginia", "9916C": "Virginia", "9916D": "Virginia",
    "140B": "New York South", "144A": "New York South", "144B": "New York South", "144C": "New York South", "144D": "New York South", "1312A": "New York South", "1312B": "New York South", "1312D": "New York South", "5059A": "New York South", "5059B": "New York South", "5059C": "New York South", "9234A": "New York South", "9412M": "New York South", "9785B": "New York South", "9785C": "New York South",
    "3433A": "New York North", "3433B": "New York North", "6333B": "New York North", "6333C": "New York North",
    "3288A": "West China", "3288B": "West China", "7125A": "West China", "7125B": "West China", "7726A": "West China", "7726B": "West China", "7745B": "West China", "7745C": "West China", "7745D": "West China", "7972E": "West China", "7972F": "West China", "8032A": "West China", "8165A": "West China", "8165B": "West China", "8165C": "West China", "8360A": "West China", "8360B": "West China", "8360C": "West China", "8407A": "West China", "8407B": "West China",
    "7060A": "East China", "7060B": "East China", "7922A": "East China", "7932A": "East China", "7932B": "East China", "8227A": "East China", "8227G": "East China", "8432A": "East China", "8432B": "East China", "8432C": "East China", "8432D": "East China", "8713A": "East China", "8713B": "East China", "8759C": "East China", "8834A": "East China", "8834B": "East China", "8865A": "East China", "8865B": "East China", "8865C": "East China", "8865D": "East China", "8982A": "East China", "8982B": "East China", "8982C": "East China", "8982D": "East China", "8982E": "East China", "9463A": "East China", "9463B": "East China", "9593A": "East China",
    "7165B": "South China", "7905A": "South China", "7905B": "South China", "8480A": "South China", "8480B": "South China", "8693A": "South China", "8693B": "South China", "8693C": "South China",
    "7765B": "Middle China", "7765C": "Middle China",
    "7949A": "North China", "7949B": "North China", "8827A": "North China", "8827B": "North China", "8827C": "North China",
    "7204A": "Hong Kong",
    "81785B": "Ireland",
  },
  "2013-14": {
    "42A": "Virginia", "46A": "Virginia", "46B": "Virginia", "46C": "Virginia", "46D": "Virginia", "460A": "Virginia", "460B": "Virginia", "460C": "Virginia", "718A": "Virginia", "718B": "Virginia", "718C": "Virginia", "718D": "Virginia", "757B": "Virginia", "983A": "Virginia", "1231A": "Virginia", "1231B": "Virginia", "1231C": "Virginia", "1231D": "Virginia", "1231E": "Virginia", "1481A": "Virginia", "1481B": "Virginia", "1481C": "Virginia", "1481D": "Virginia", "1481E": "Virginia", "1481F": "Virginia", "1481G": "Virginia", "1481H": "Virginia", "1481J": "Virginia", "1481K": "Virginia", "1489A": "Virginia", "1489B": "Virginia", "1489C": "Virginia", "1489D": "Virginia", "1489E": "Virginia", "1575B": "Virginia", "1575D": "Virginia", "1575E": "Virginia", "1575W": "Virginia", "2068F": "Virginia", "2068H": "Virginia", "4061H": "Virginia", "4303A": "Virginia", "5173Z": "Virginia", "5198B": "Virginia", "5198P": "Virginia", "5198W": "Virginia", "5270A": "Virginia", "5270B": "Virginia", "5337A": "Virginia", "5337B": "Virginia", "6002A": "Virginia", "6096A": "Virginia", "6096B": "Virginia", "6096C": "Virginia", "6097B": "Virginia", "6479A": "Virginia", "6479B": "Virginia", "6568A": "Virginia", "6568B": "Virginia", "6568C": "Virginia", "6568D": "Virginia", "6568Z": "Virginia", "6704A": "Virginia", "6740A": "Virginia", "6740B": "Virginia", "6740C": "Virginia", "6740D": "Virginia", "6751B": "Virginia", "6751E": "Virginia", "6800B": "Virginia", "6800G": "Virginia", "7064W": "Virginia", "9017V": "Virginia", "9028A": "Virginia", "9028B": "Virginia", "9038V": "Virginia", "9133B": "Virginia", "9133C": "Virginia", "9332G": "Virginia", "9332H": "Virginia", "9376B": "Virginia", "9543G": "Virginia", "9883A": "Virginia", "9960G": "Virginia", "9960Z": "Virginia", "9964R": "Virginia", "9964S": "Virginia", "9964T": "Virginia", "6883A": "Virginia",
    "836A": "Maryland", "836B": "Maryland", "855A": "Maryland", "856X": "Maryland", "863A": "Maryland", "895A": "Maryland", "895B": "Maryland", "895D": "Maryland", "895E": "Maryland", "895F": "Maryland", "898A": "Maryland", "899B": "Maryland", "1668A": "Maryland", "1668X": "Maryland", "3077X": "Maryland", "4447A": "Maryland", "4447B": "Maryland", "5525A": "Maryland", "5525B": "Maryland", "5525C": "Maryland", "5525D": "Maryland", "5977A": "Maryland", "5977B": "Maryland", "5977C": "Maryland", "7395A": "Maryland", "7395B": "Maryland", "7395C": "Maryland", "7433A": "Maryland", "7433B": "Maryland",
    "140A": "New York South", "140B": "New York South", "9412M": "New York South", "9873A": "New York South",
    "7115A": "West China", "7115B": "West China", "7125A": "West China", "7304A": "West China", "7304B": "West China", "7385A": "West China", "7385B": "West China", "7745B": "West China", "7745C": "West China", "7898A": "West China", "7898B": "West China", "7972A": "West China", "7972B": "West China", "7972C": "West China", "7972D": "West China", "8165A": "West China", "8165B": "West China", "9327A": "West China",
    "7060A": "East China", "7134A": "East China", "7317A": "East China", "7317B": "East China", "7317C": "East China", "7317D": "East China", "7563A": "East China", "7785A": "East China", "8227A": "East China", "8227B": "East China", "8227C": "East China", "8227D": "East China",
    "7486A": "North China", "7486B": "North China", "7949A": "North China", "7949B": "North China",
    "7782A": "Middle China", "7782B": "Middle China", "7782C": "Middle China",
    "7814A": "South China", "7814B": "South China", "7905A": "South China", "7905B": "South China",
    "7204A": "Hong Kong",
  },
};

// Regions that did not exist yet in a season (site owner, 2026-12-29), and the region their teams belonged to then. From the names of the
// championships of those years: California and Texas had fewer parts, and Florida was one region.
//   Texas had 4 regions until 2022-23: today's Region 5 was in Region 2 (championships in Southlake and Granbury), Region 6 in Region 4.
//   No championship before 2019-20 names a numbered Texas region.
//   California had one state championship in 2013-14 (Santa Clara), and one each for the north and the south from 2014-15.
//   Pennsylvania had one state championship in 2014-15, and one for the East from 2015-16.
//   California has had 4 regions since August 2022 ("California is now 4 Regions", VEX Forum). Before that there were a north and a south.
export function notYet(years) {
  const y = Number(years.slice(0, 4)), out = {};
  if (y < 2019) for (const n of ["Region 1", "Region 2", "Region 3", "Region 4", "Region 5", "Region 6", "(region not known)"]) out[`Texas ${n}`] = "Texas";
  else if (y < 2023) Object.assign(out, { "Texas Region 5": "Texas Region 2", "Texas Region 6": "Texas Region 4" });
  if (y < 2022) Object.assign(out, { "California Region 1": "California North", "California Region 2": "California North", "California Region 3": "California South", "California Region 4": "California South" });
  if (y < 2018) out["Florida South"] = "Florida";
  if (y < 2014) for (const n of ["California Region 1", "California Region 2", "California Region 3", "California Region 4", "California North", "California South", "California (region not known)"]) out[n] = "California";
  if (y < 2015) for (const n of ["East", "West", "(region not known)"]) out[`Pennsylvania ${n}`] = "Pennsylvania";
  return out;
}

// Older seasons often have no province for teams in China, only the city.
export const CITIES = Object.fromEntries(Object.entries({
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
