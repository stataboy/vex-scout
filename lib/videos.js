// Match videos. VEX's results have no videos, but many events put their YouTube livestream on their VEX Events page.
// lib/streams.json lists the ones we know. One stream covers every match of its day and division, because VEX records
// when each match started:
//   "RE-V5RC-26-4727": [{ "day": 1, "division": "Tech Bridge", "id": "JXlVUI5TcXU", "first": 1234 }]
// day      which day of matches it shows: 1 is the first day that had any. Leave it out if one video shows the whole event.
// division only needed when the event has several
// id       the part of the YouTube address after /live/ or watch?v=
// first    how many seconds into the video its first match starts. Leave it out if you don't know: with a
//          YOUTUBE_API_KEY secret the site looks it up, and without one it makes a guess visitors can correct.
import { readFileSync } from "node:fs";

export const readStreams = () => JSON.parse(readFileSync(new URL("./streams.json", import.meta.url), "utf8"));
const NIGHT = 5 * 36e5; // a gap this long between matches means a new day, whatever the time zone

// Asks YouTube when each livestream began, how long the recording is and whether it is over. Finished ones are asked about once.
// Answers: { id: { start, secs, over, title } }
export async function streamStarts(ids, known = {}, key = process.env.YOUTUBE_API_KEY?.trim(), get = fetch) {
  const starts = Object.fromEntries(Object.entries(known).filter(([, v]) => typeof v === "object")), need = key ? [...new Set(ids)].filter((id) => !starts[id]?.over) : [];
  const seconds = (d) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d ?? ""); return m ? (m[1] ?? 0) * 86400 + (m[2] ?? 0) * 3600 + (m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0; };
  for (let i = 0; i < need.length; i += 50) {
    try {
      const res = await get(`https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails,contentDetails,snippet&id=${need.slice(i, i + 50).join(",")}`,
        { headers: { "X-Goog-Api-Key": key }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) { console.log(`YouTube answered ${res.status}, so stream start times were not updated.`); break; }
      for (const v of (await res.json()).items ?? []) {
        const live = v.liveStreamingDetails, secs = seconds(v.contentDetails?.duration);
        starts[v.id] = { start: live?.actualStartTime ?? null, secs, over: !live || Boolean(live.actualEndTime && secs), title: v.snippet?.title ?? "", put: v.snippet?.publishedAt, end: live?.actualEndTime };
        console.log("Stream", v.id, JSON.stringify(starts[v.id]));
      }
    } catch (e) { console.log("YouTube could not be reached:", e.name); break; }
  }
  return starts;
}

// For one event: [streams, times], or 0 when no stream shows any of its matches.
//   streams [YouTube id, seconds into the video its first match starts (null: not known, below 0: filming began later),
//            seconds from its first match to its last, seconds of the day that are missing from the recording]
//   times   one per match, in the given order: 0, or [stream, seconds after that stream's first match]
// Matches that were not filmed get 0, and so does everything in a video that turns out to be of another day.
export function eventVideos(matches, streams = [], starts = {}) {
  const days = new Map();
  let n = 0, last = -Infinity;
  for (const m of matches.filter((x) => x.at).sort((a, b) => (a.at < b.at ? -1 : 1))) {
    const t = Date.parse(m.at);
    if (t - last > NIGHT) n++;
    days.set(m, n);
    last = t;
  }
  const out = [], times = matches.map(() => 0);
  for (const s of streams) {
    const shown = matches.map((m, i) => [m, i]).filter(([m, i]) => !times[i] && days.has(m) && (!s.day || days.get(m) === s.day) && (!s.division || m.division === s.division));
    if (!shown.length) continue;
    const at = shown.map(([m]) => Date.parse(m.at)), first = Math.min(...at), last = Math.max(...at), y = starts[s.id];
    if (y && !y.start && !y.over) continue; // a stream that has not begun
    const began = Date.parse(y?.start ?? ""), into = s.first ?? (began ? Math.round((first - began) / 1000) : null);
    if (began && (first - began > 12 * 36e5 || began > last)) { console.log(`${s.id} ("${y.title}") is from another day, so it is not used.`); continue; }
    // A recording shorter than the broadcast lost something. Over half an hour is a stream left open at the end of the day.
    const gone = y?.over && y.end && y.secs ? Math.round((Date.parse(y.end) - began) / 1000 - y.secs) : 0;
    let any = false;
    shown.forEach(([, i], j) => {
      const t = Math.round((at[j] - first) / 1000), x = into + t;
      if (into !== null && (x < -10 || (y?.over && y.secs && x > y.secs - 20))) return;
      times[i] = [out.length, t]; any = true;
    });
    if (any) out.push([s.id, into, Math.round((last - first) / 1000), gone > 90 && gone < 1800 ? gone : 0]);
  }
  return out.length ? [out, times] : 0;
}
