// Livestream and video links for whole events. Event organizers put them on their VEX Events page, and VEX lists them all
// at events.vex.com/webcasts. VEX's data feed does not have them and VEX turns GitHub's computers away from that page, so
// the links are kept in lib/webcasts.json and a daily job adds new ones: { "event code": ["link", ...] }
// An empty list means the event's page was read and had no link.
// Organizers type them in, so only well-known video sites are used, and YouTube is asked what each video is.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 864e5;
const SITES = /^(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|vimeo\.com|twitch\.tv|facebook\.com|fb\.watch|nfhsnetwork\.com|sportsengineplay\.com|striv\.tv|vexworlds\.tv)$/;

export function cleanLink(raw) {
  try {
    const u = new URL(raw.trim());
    if (!/^https?:$/.test(u.protocol) || !SITES.test(u.hostname) || u.username || u.port) return null;
    const id = youTubeId(u.href);
    return id ? `https://www.youtube.com/watch?v=${id}` : u.href.replace(/^http:/, "https:");
  } catch { return null; }
}
export function youTubeId(link) {
  const u = new URL(link);
  if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) return null;
  const id = u.hostname.endsWith("youtu.be") ? u.pathname.slice(1).split("/")[0] : u.pathname === "/watch" ? u.searchParams.get("v") : /^\/(?:live|embed|shorts)\/([^/]+)/.exec(u.pathname)?.[1];
  return /^[\w-]{11}$/.test(id ?? "") ? id : null;
}
export function readLinks(file = new URL("./webcasts.json", import.meta.url)) {
  const out = {};
  for (const [sku, links] of Object.entries(JSON.parse(readFileSync(file, "utf8")))) {
    const good = [...new Set([links].flat().map((l) => cleanLink(String(l))).filter(Boolean))];
    if (good.length) out[sku] = good;
  }
  return out;
}

// What YouTube says about each video: [1 live now, 2 over, 3 not started, and when it began or was put up].
async function videoFacts(ids, key, get) {
  const facts = {};
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    const res = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${part.join(",")}`, { headers: { "X-Goog-Api-Key": key }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    for (const id of part) facts[id] = 0; // 0: removed or private, unless it is in the answer
    for (const v of (await res.json()).items ?? []) {
      const now = v.snippet?.liveBroadcastContent;
      facts[v.id] = [now === "live" ? 1 : now === "upcoming" ? 3 : 2, v.liveStreamingDetails?.actualStartTime ?? v.snippet?.publishedAt ?? "", v.liveStreamingDetails ? 1 : 0];
    }
  }
  return facts;
}

// What YouTube said last is kept in the database, for when it cannot be reached.
export async function checkWebcasts(meta, setMeta, { key = process.env.YOUTUBE_API_KEY?.trim(), get = fetch, log = () => {}, links = readLinks() } = {}) {
  let facts = JSON.parse((await meta("videos")) ?? "{}");
  if (key) try {
    const ids = [...new Set(Object.values(links).flat().map(youTubeId).filter(Boolean))];
    facts = await videoFacts(ids, key, get);
    await setMeta("videos", JSON.stringify(facts));
  } catch (e) { log(`Videos were not checked: ${e.message}`); }
  return { links, facts };
}

// The links worth showing for one event: [link, kind], best first.
//   1 live now   2 a video of this event   3 a stream that has not started   4 a channel, or a video that could not be checked
export function eventLinks(row, { links = {}, facts = {} } = {}, streams = []) {
  const [sku, , start, end] = row, from = Date.parse(start) - DAY, to = Date.parse(end || start) + 2 * DAY, out = [];
  for (const link of links[sku] ?? []) {
    const id = youTubeId(link), f = id ? facts[id] : undefined;
    if (!id || f === undefined) { out.push([link, 4]); continue; }
    if (f === 0) continue;
    const [kind, at, wasLive] = f, t = Date.parse(at);
    if (kind === 2 && !(t >= from && t <= to + (wasLive ? 0 : 60 * DAY))) continue; // a video from another day
    out.push([link, kind]);
  }
  for (const s of streams) if (!out.some(([l]) => youTubeId(l) === s.id)) out.push([`https://www.youtube.com/watch?v=${s.id}`, 2]);
  return out.sort((a, b) => a[1] - b[1]).slice(0, 6);
}

// Finished seasons: the same links for events in site/past, written to one small file the page loads: { "event code": [[link, kind], ...] }
export function pastWebcasts(casts, dir = "site/past") {
  const out = {};
  if (!existsSync(dir)) return out;
  for (const d of readdirSync(dir)) {
    const file = path.join(dir, d, "events.json");
    if (!/^\d{4}-\d\d$/.test(d) || !existsSync(file)) continue;
    for (const row of JSON.parse(readFileSync(file, "utf8")).slice(1)) if (casts.links[row[0]]) {
      const watch = eventLinks(row, casts).filter(([, kind]) => kind !== 3);
      if (watch.length) out[row[0]] = watch;
    }
  }
  writeFileSync(path.join(dir, "videos.json"), JSON.stringify(out) + "\n");
  return out;
}
