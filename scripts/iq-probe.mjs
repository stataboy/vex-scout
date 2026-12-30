import { vexClient } from "../lib/vex.js";
const api = vexClient({ key: process.env.VEX_API_KEY.trim(), patience: 5000 });
const show = (n, x) => console.log("PROBE", n, JSON.stringify(x).slice(0, 1800));
show("programs", (await api.list("/programs")).map((p) => [p.id, p.abbr, p.name]));
const seasons = (await api.list("/seasons", { "program[]": 41 })).map((s) => [s.id, s.name, s.start, s.end]);
show("seasons", seasons);
const now = Date.now(), cur = seasons.filter((s) => Date.parse(s[2]) <= now).sort((a, b) => Date.parse(b[2]) - Date.parse(a[2]))[0];
const ev = await api.list("/events", { "season[]": cur[0] });
const past = ev.filter((e) => Date.parse(e.end) < now - 3 * 864e5), c = (f) => ev.reduce((o, e) => ({ ...o, [f(e)]: (o[f(e)] ?? 0) + 1 }), {});
show("events", { all: ev.length, past: past.length, level: c((e) => e.level), type: c((e) => e.event_type) });
show("sig", ev.filter((e) => e.level === "Signature").map((e) => [e.name, e.start]));
show("event", ev[0]);
const pick = past.sort((a, b) => Date.parse(b.start) - Date.parse(a.start)).slice(0, 60);
let shown = 0;
for (const e of pick) {
  if (shown >= 3) break;
  const teams = await api.list(`/events/${e.id}/teams`);
  if (teams.length < 16) continue;
  shown++;
  show("EVENT " + e.name, { id: e.id, n: teams.length, div: e.divisions?.map((d) => d.name), grades: teams.reduce((o, t) => ({ ...o, [t.grade]: (o[t.grade] ?? 0) + 1 }), {}) });
  show("team", teams[0]);
  const m = await api.list(`/events/${e.id}/divisions/${e.divisions[0].id}/matches`);
  show("rounds", m.reduce((o, x) => { const k = x.round + " " + x.alliances?.map((a) => a.teams.length).join("v") + " scored:" + x.scored + " same:" + (x.alliances?.[0]?.score === x.alliances?.[1]?.score); o[k] = (o[k] ?? 0) + 1; return o; }, {}));
  show("first", m[0]); show("last", m.at(-1)); show("finals", m.filter((x) => x.round > 2).slice(0, 14).map((x) => [x.name, x.round, x.instance, x.matchnum, x.scored, x.alliances.map((a) => [a.color, a.score, a.teams.map((t) => t.team.name)])]));
  show("ranking", (await api.list(`/events/${e.id}/divisions/${e.divisions[0].id}/rankings`)).slice(0, 2));
  show("skills", (await api.list(`/events/${e.id}/skills`)).slice(0, 3));
  show("awards", (await api.list(`/events/${e.id}/awards`)).slice(0, 12).map((a) => [a.title, a.qualifications, a.teamWinners?.map((t) => t.team.name)]));
}
