// Livestream and video links for whole events. Event organizers put them on their VEX Events page, and VEX lists them all
// at events.vex.com/webcasts. VEX's data feed does not have them, so that one page is read about twice an hour.
// Links are typed in by organizers, so only well-known video sites are kept, and YouTube is asked what each video is.
const PAGE = "https://events.vex.com/webcasts", DAY = 864e5;
const SITES = /^(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|vimeo\.com|twitch\.tv|facebook\.com|fb\.watch)$/;
const text = (s) => s.replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"');

export function cleanLink(raw) {
  try {
    const u = new URL(text(raw.trim()));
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
// { "RE-V5RC-26-4952": ["https://www.youtube.com/watch?v=..."] }
export function readWebcasts(html) {
  const out = {};
  for (const row of html.split(/<tr\b/i).slice(1)) {
    const sku = /\b([A-Z]{2}-[A-Z0-9]+-\d\d-\d+)\.html/.exec(row)?.[1];
    if (!sku) continue;
    for (const [, href] of row.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
      const link = cleanLink(href);
      if (link && !(out[sku] ??= []).includes(link)) out[sku].push(link);
    }
    if (!out[sku]?.length) delete out[sku];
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

// Kept in the database, so a day when either site cannot be reached changes nothing.
export async function updateWebcasts(meta, setMeta, { now = Date.now(), key = process.env.YOUTUBE_API_KEY?.trim(), get = fetch, log = () => {} } = {}) {
  const saved = JSON.parse((await meta("webcasts")) ?? "{}");
  const kept = { at: 0, links: {}, facts: {}, ...saved };
  if (now - kept.at > 25 * 60_000) try {
    const res = await get(PAGE, { headers: { Accept: "text/html", "User-Agent": "vex-scout (+https://github.com/stataboy/vex-scout)" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`VEX answered ${res.status}`);
    const found = readWebcasts(await res.text());
    if (Object.keys(found).length < 5) throw new Error("the page had no list");
    Object.assign(kept.links, found); // an organizer's newer link replaces the old one; links VEX no longer lists stay
    kept.at = now;
  } catch (e) { log(`Webcast links were not updated: ${e.message}`); }
  if (key) try {
    const ids = [...new Set(Object.values(kept.links).flat().map(youTubeId).filter(Boolean))];
    kept.facts = { ...kept.facts, ...await videoFacts(ids, key, get) };
  } catch (e) { log(`Videos were not checked: ${e.message}`); }
  await setMeta("webcasts", JSON.stringify(kept));
  return kept;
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
