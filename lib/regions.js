// VEX regions shown in the app, and how each team is placed in one.
import { readFileSync } from "node:fs";
import path from "node:path";

export const REGIONS = `Alabama|Alberta/Saskatchewan|American Samoa|Andorra|Arizona|Arkansas|Australia|Bahrain|Bangladesh|Belgium|Bolivia|British Columbia|California Region 1|California Region 2|California Region 3|California Region 4|Colombia|Colorado|Connecticut|Czech Republic|Delaware|Delmarva|D.C.|Dominican Republic|East China|Finland|Florida|Florida South|France|Georgia|Germany|Guam|Hawaii|Hong Kong|Idaho|Illinois|India|Indiana|Indonesia|Iowa|Iraq|Ireland|Japan|Kansas|Kazakhstan|Kentucky|Kuwait|Kyrgyzstan|Louisiana|Luxembourg|Macau|Maine|Manitoba|Maryland|Massachusetts|Mexico|Michigan|Middle China|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire/Vermont|New Jersey|New Mexico|New York North|New York South|New Zealand|North Carolina|North China|North Dakota|Northern Mariana Islands|Ohio|Oklahoma|Ontario|Oregon|Panama|Paraguay|Pennsylvania East|Pennsylvania West|Philippines|Puerto Rico|Quebec|Rhode Island|Romania|Saudi Arabia|Singapore|South Carolina|South China|South Dakota|South Korea|Spain|Switzerland|Taiwan|Tennessee|Texas Region 1|Texas Region 2|Texas Region 3|Texas Region 4|Texas Region 5|Texas Region 6|Thailand|Turkiye|Uganda|U.A.E.|U.K.|Utah|Vancouver Island|Vietnam|Virginia|Washington|West China|West Virginia|Wisconsin|Wyoming`.split("|");
const KNOWN = new Set(REGIONS);

// Areas VEX divides further. A team's address alone cannot say which part it is in.
// `base` is the safe answer when nothing more is known.
const starts = (s) => REGIONS.filter((r) => r.startsWith(s));
export const SPLIT = {
  California: { parts: starts("California Region") },
  Texas: { parts: starts("Texas Region") },
  "New York": { parts: starts("New York ") },
  Pennsylvania: { parts: starts("Pennsylvania ") },
  Florida: { parts: ["Florida", "Florida South"] },
  China: { parts: REGIONS.filter((r) => r.endsWith(" China")) },
  Delaware: { parts: ["Delaware", "Delmarva"], base: "Delaware" },
  Maryland: { parts: ["Maryland", "Delmarva"], base: "Maryland" },
  Virginia: { parts: ["Virginia", "Delmarva"], base: "Virginia" },
};
export const SPLIT_NAMES = [...new Set(Object.values(SPLIT).flatMap((s) => s.parts))];
export const unknownLabel = (area) => `${area} (region not known)`;

const COUNTRY = { "Chinese Taipei": "Taiwan", "Hong Kong, China": "Hong Kong", "Macau, China": "Macau", Macao: "Macau",
  "Korea, Republic of": "South Korea", Korea: "South Korea", "Türkiye": "Turkiye", Turkey: "Turkiye", "United Kingdom": "U.K.",
  "United Arab Emirates": "U.A.E.", Czechia: "Czech Republic", "Viet Nam": "Vietnam", Georgia: "Georgia (country)" };
const STATE = { "District of Columbia": "D.C.", "New Hampshire": "New Hampshire/Vermont", Vermont: "New Hampshire/Vermont" };
const ISLAND = new Set(["victoria", "saanich", "north saanich", "central saanich", "saanichton", "sidney", "langford", "colwood", "esquimalt",
  "oak bay", "sooke", "duncan", "north cowichan", "ladysmith", "nanaimo", "lantzville", "parksville", "qualicum beach", "port alberni",
  "courtenay", "comox", "cumberland", "campbell river", "port hardy", "port mcneill", "tofino", "ucluelet", "mill bay", "shawnigan lake", "chemainus"]);

// Returns { region } when the address settles it, or { area } when VEX splits that area.
export function fromAddress({ country, region: state, city }) {
  if (!country) return {};
  if (country === "United States") {
    if (SPLIT[state]) return { area: state };
    return { region: STATE[state] ?? state };
  }
  if (country === "China") return { area: "China" };
  if (country === "Canada") {
    if (state === "Alberta" || state === "Saskatchewan") return { region: "Alberta/Saskatchewan" };
    if (state === "British Columbia") return { region: ISLAND.has((city ?? "").trim().toLowerCase()) ? "Vancouver Island" : "British Columbia" };
    return { region: state };
  }
  return { region: COUNTRY[country] ?? country };
}

// Some event names say it outright, e.g. "... Tournament - CA Region 3".
export function fromEventName(name = "") {
  const m = /\b(CA|California|TX|Texas)\b[\s,:-]*Region\s*(\d)\b/i.exec(name);
  const r = m && `${/^c/i.test(m[1]) ? "California" : "Texas"} Region ${m[2]}`;
  return KNOWN.has(r) ? r : null;
}

const top = (votes) => {
  const s = [...(votes ?? new Map())].sort((a, b) => b[1] - a[1]);
  return s.length && (s.length === 1 || s[0][1] > s[1][1]) ? s[0][0] : null; // a tie is not an answer
};
const vote = (map, key, r) => { if (!map.has(key)) map.set(key, new Map()); const v = map.get(key); v.set(r, (v.get(r) ?? 0) + 1); };

// Town coordinates for the split US states (from the "zipcodes" npm package, BSD licence).
let towns;
function townAt(state, city) {
  towns ??= JSON.parse(readFileSync(path.join(process.cwd(), "lib", "us-cities.json"), "utf8"));
  const k = (city ?? "").toLowerCase().replace(/,?\s+(ca|tx|ny|pa|fl|de|md|va)\.?\s*$/, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  return towns[state]?.[k] ?? towns[state]?.[k.replace(/^st /, "saint ")] ?? towns[state]?.[k.replace(/^ft /, "fort ")] ?? null;
}

// How VEX writes each split region on its own site, most likely spelling first.
export function vexNames(region) {
  if (region === "Florida") return ["Florida - North/Central"];
  if (region === "Florida South") return ["Florida - South", region];
  const m = /^(California|Texas) (Region \d)$/.exec(region) ?? /^(Pennsylvania) (East|West)$/.exec(region);
  if (m) return [`${m[1]} - ${m[2]}`, region];
  const ny = /^New York (North|South)$/.exec(region);
  return ny ? [`New York-${ny[1]}`, region] : [region];
}

// Places VEX itself has labelled: event listings on events.vex.com, 2025-26 and 2026-27 seasons.
// The sync adds every event VEX will match to a region, so this is only the starting point.
const LABELLED = {
  California: { "California Region 1": "Chico", "California Region 2": "Dublin|East Palo Alto|Roseville|Granite Bay",
    "California Region 3": "Bakersfield|Fresno|San Luis Obispo",
    "California Region 4": "Pomona|Fullerton|Solana Beach|Downey|Chula Vista|Pico Rivera|Whittier|Long Beach|Los Angeles|San Diego" },
  Texas: { "Texas Region 1": "El Paso", "Texas Region 2": "Terrell|Texarkana|Trenton|Cumby", "Texas Region 3": "Houston",
    "Texas Region 4": "Austin", "Texas Region 5": "Wylie|Joshua|Southlake", "Texas Region 6": "Edinburg" },
  Florida: { Florida: "Orlando|Tampa|Fish Hawk", "Florida South": "Naples|Tamarac|Miramar|Weston|Davie" },
  "New York": { "New York North": "Chittenango|Belfast", "New York South": "Flushing|Mineola|Garden City" },
  Pennsylvania: { "Pennsylvania East": "Malvern|Villanova|Downingtown|Berwyn|Norristown", "Pennsylvania West": "Tionesta|North Versailles" },
};
export const START_POINTS = Object.entries(LABELLED).flatMap(([area, regions]) => Object.entries(regions).flatMap(([region, cities]) =>
  cities.split("|").map((city) => ({ area, region, at: townAt(area, city) })).filter((p) => p.at)));

// Turns a VEX event into a labelled point, using its coordinates or its town.
export function eventPoint(event, region) {
  const l = event.location ?? {}, area = l.region;
  if (!SPLIT[area]?.parts.includes(region)) return null;
  const lat = Number(l.coordinates?.lat), lon = Number(l.coordinates?.lon);
  const at = lat && lon ? [lat, lon] : townAt(area, l.city);
  return at && { area, region, at };
}

const miles = ([a, b], [c, d]) => {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(x));
};

// VEX publishes no province list for China, so this follows the usual geographic groupings.
const PROVINCES = { "North China": "Beijing|Tianjin|Hebei|Shanxi|Inner Mongolia|Nei Mongol|Liaoning|Jilin|Heilongjiang",
  "East China": "Shanghai|Jiangsu|Zhejiang|Anhui|Fujian|Jiangxi|Shandong", "Middle China": "Henan|Hubei|Hunan", "South China": "Guangdong|Guangxi|Hainan",
  "West China": "Chongqing|Sichuan|Guizhou|Yunnan|Tibet|Xizang|Shaanxi|Gansu|Qinghai|Ningxia|Xinjiang" };
const BY_PROVINCE = new Map(Object.entries(PROVINCES).flatMap(([r, l]) => l.split("|").map((p) => [p, r])));

// Teams whose region is known for certain. "1723" covers every team at the school (1723A, 1723B, ...); "79536B" is that team only.
const FIXED = { 1723: "Pennsylvania East", "79536B": "Texas Region 5",
  "49637A": "California Region 3", "81391R": "California Region 4" };
const fixedRegion = (number) => FIXED[String(number ?? "").toUpperCase()] ?? FIXED[/^(\d+)[A-Z]*$/i.exec(number ?? "")?.[1]];

// entries: { team_id, event_region } for ordinary events each team played in.
// points: places with a known region. Location decides; events played settle towns near a border.
export function placeTeams(teams, entries, points = START_POINTS) {
  const played = new Map(), out = new Map();
  for (const e of entries) vote(played, e.team_id, e.event_region);
  for (const t of teams) {
    const fixed = fixedRegion(t.number);
    if (fixed) { out.set(t.id, fixed); continue; }
    const { region, area } = fromAddress(t);
    if (!area) { out.set(t.id, region ?? null); continue; }
    if (area === "China") { out.set(t.id, BY_PROVINCE.get(t.region) ?? unknownLabel(area)); continue; }
    const votes = top(new Map([...(played.get(t.id) ?? [])].filter(([r]) => SPLIT[area].parts.includes(r))));
    const home = townAt(area, t.city), best = new Map();
    if (home) for (const p of points) if (p.area === area) best.set(p.region, Math.min(best.get(p.region) ?? Infinity, miles(home, p.at)));
    const [first, second] = [...best].sort((a, b) => a[1] - b[1]);
    const clear = first && first[1] <= 150 && (!second || first[1] < 0.6 * second[1]);
    const near = first && first[1] <= 150 ? first[0] : null;
    out.set(t.id, (clear ? first[0] : votes ?? near) ?? SPLIT[area].base ?? unknownLabel(area));
  }
  return out;
}
