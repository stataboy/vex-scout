// Score prediction. Each team gets two numbers, worked out from every alliance score this season:
//   off  points it adds to its own alliance, compared with an average team
//   def  points it takes away from the other alliance
// Predicted score = LIFT * (base + both partners' off - both opponents' def).
// Recent matches count more, and teams with few matches stay close to average.
const HALF_LIFE = 45, PULL_OFF = 3, PULL_DEF = 10, DAY = 864e5;

// Checked on 6,395 matches from three later weeks that the ratings had not seen:
//   teams kept improving, so raw predictions ran about 10% low, which LIFT corrects
//   72% of winners were right, and calls made with 75% confidence came true 75% of the time
//   about 70% of real scores fell inside predicted score +/- (20 + 0.22 * predicted score)
// The web page (site/index.html) turns a margin into a chance to win with 1 / (1 + e^(-0.036 * margin)).
const LIFT = 1.1;

// rows: { at: ms, score, us: [team ids], them: [team ids] }, one per alliance per match
export function rateTeams(rows, now = Date.now()) {
  const T = new Map();
  const team = (id) => { if (!T.has(id)) T.set(id, { off: 0, def: 0, o: [], d: [], ow: PULL_OFF, dw: PULL_DEF }); return T.get(id); };
  let sw = 0, sy = 0;
  const data = rows.map((r) => {
    const w = 0.5 ** (Math.max(0, now - r.at) / DAY / HALF_LIFE);
    sw += w; sy += w * r.score;
    return { w, at: r.at, err: r.score, us: r.us.map(team), them: r.them.map(team) };
  });
  if (!sw) return { base: 0, teams: new Map() };
  let base = sy / sw;
  for (const r of data) {
    r.err -= base; // what is still unexplained
    for (const t of r.us) { t.o.push(r); t.ow += r.w; }
    for (const t of r.them) { t.d.push(r); t.dw += r.w; }
  }
  // Adjust one number at a time to its best value until nothing moves (ridge regression).
  for (let pass = 0; pass < 200; pass++) {
    let moved = 0;
    for (const t of T.values()) {
      let s = 0; for (const r of t.o) s += r.w * r.err;
      const a = (s - PULL_OFF * t.off) / t.ow; t.off += a; for (const r of t.o) r.err -= a;
      s = 0; for (const r of t.d) s -= r.w * r.err;
      const b = (s - PULL_DEF * t.def) / t.dw; t.def += b; for (const r of t.d) r.err += b;
      moved = Math.max(moved, Math.abs(a), Math.abs(b));
    }
    if (moved < 0.01) break;
  }
  // Scores climb as the season goes on, so set the level from the last two weeks played.
  const last = data.reduce((m, r) => Math.max(m, r.at), 0), recent = data.filter((r) => last - r.at < 14 * DAY);
  base += recent.reduce((s, r) => s + r.err, 0) / (recent.length + 50);
  return { base: base * LIFT, teams: new Map([...T].map(([id, t]) => [id, { off: t.off * LIFT, def: t.def * LIFT }])) };
}

// This season's ratings (December 29, 2026). The same two numbers per team, but they know more than the scores: the team's school, region and level,
// how it did last season (lib/last-season.json), its best skills runs and how much it has played. How far each one counts is worked out from this season's matches.
// Checked on 11,661 matches of December 2026, each predicted only from earlier days: right 71.8% of the time, where the older way above got 67.6%. While an event is on: 73.4% and 71.0%.
// teams: { id, number, org, region, level }, rows: as above with one row per alliance, skills: Map of id to [driver, autonomous], last: last season's file.
const HALF = 110, PENALTY = [7, 8, 12, 20, 2, 25, 45, 60, 40, 4]; // pull toward zero: team, school, region, level, facts; first for points added, then for points held back
const PLAYED = 0.036; // each step in ln(1 + matches played) is worth this share of an average score at both ends
const CLIMB = 1.025; // scores keep rising after the last results, so predictions ran a little low
export const SLOPE = 2.05; // chance to win = 1 / (1 + e^(-SLOPE * margin / average score))
export function rateSeason(teams, rows, { now = Date.now(), skills = new Map(), last = {}, passes = 60 } = {}) {
  const n = teams.length, at = new Map(teams.map((t, i) => [t.id, i]));
  const data = rows.filter((r) => [...r.us, ...r.them].every((k) => at.has(k)));
  if (!data.length) return { base: 0, slope: 0, teams: new Map() };
  // Groups with only one team say nothing the team itself does not.
  const starts = [0], groups = teams.map((_, i) => [i]);
  let size = n;
  for (const f of [(t) => t.org && `${t.org}|${t.city ?? ""}`, (t) => t.region, (t) => t.level]) {
    const count = new Map(), ids = new Map();
    for (const t of teams) { const k = f(t); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
    starts.push(size);
    teams.forEach((t, i) => { const k = f(t); if (!k || count.get(k) < 2) return; if (!ids.has(k)) ids.set(k, size + ids.size); groups[i].push(ids.get(k)); });
    size += ids.size;
  }
  const F = size, P = F + 9;
  starts.push(F);
  const kind = (k) => (k >= starts[4] ? 4 : k >= starts[3] ? 3 : k >= starts[2] ? 2 : k >= starts[1] ? 1 : 0);
  const pen = new Float64Array(2 * P);
  for (let k = 0; k < P; k++) { pen[k] = PENALTY[kind(k)]; pen[P + k] = PENALTY[5 + kind(k)]; }
  // Facts about a team: last season's two numbers, its skills runs this season, and its skills last season.
  const mean = (l, j) => (l.length ? l.reduce((s, x) => s + x[j], 0) / l.length || 1 : 1);
  const ran = [...skills.values()].filter((x) => x[0] + x[1] > 0), before = Object.values(last).filter((x) => x[2] + x[3] > 0);
  const m = [mean(ran, 0), mean(ran, 1), mean(before, 2), mean(before, 3)];
  const terms = teams.map((t, i) => {
    const out = groups[i].map((g) => [g, 1]), p = last[String(t.number).toUpperCase()], s = skills.get(t.id);
    if (p) { const sure = p[4] / (p[4] + 10); out.push([F, p[0] * sure], [F + 1, p[1] * sure], [F + 2, 1]); }
    if (s && s[0] + s[1] > 0) out.push([F + 3, s[0] / m[0] - 1], [F + 4, s[1] / m[1] - 1], [F + 5, 1]);
    if (p && p[2] + p[3] > 0) out.push([F + 6, p[2] / m[2] - 1], [F + 7, p[3] / m[3] - 1], [F + 8, 1]);
    return out;
  });
  // Scores climb during a season, so each one is measured against what alliances scored around that day.
  const days = new Map(), dayOf = (t) => Math.floor(t / DAY);
  let sum = 0;
  for (const r of data) { const x = days.get(dayOf(r.at)) ?? [0, 0]; x[0] += r.score; x[1]++; days.set(dayOf(r.at), x); sum += r.score; }
  const usual = (d) => { let s = 150 * sum / data.length, c = 150; for (const [k, x] of days) { const w = Math.exp(-0.5 * ((k - d) / 14) ** 2); if (w > 0.01) { s += w * x[0]; c += w * x[1]; } } return s / c; };
  const level = new Map([...days.keys()].map((d) => [d, usual(d)])), scale = usual(dayOf(now));
  const N = data.length, w = new Float64Array(N), e = new Float64Array(N), start = new Int32Array(2 * P + 1), who = [];
  const played = new Float64Array(n);
  data.forEach((r, j) => {
    const l = [];
    for (const k of r.us) { played[at.get(k)]++; for (const [x, v] of terms[at.get(k)]) l.push([x, v]); }
    for (const k of r.them) for (const [x, v] of terms[at.get(k)]) l.push([P + x, -v]);
    for (const [x] of l) start[x + 1]++;
    who.push(l); w[j] = 0.5 ** (Math.max(0, now - r.at) / DAY / HALF); e[j] = r.score / level.get(dayOf(r.at)) - 1;
  });
  for (let k = 0; k < 2 * P; k++) start[k + 1] += start[k];
  const row = new Int32Array(start[2 * P]), val = new Float64Array(start[2 * P]), next = start.slice(), sq = Float64Array.from(pen), x = new Float64Array(2 * P);
  who.forEach((l, j) => { for (const [k, v] of l) { row[next[k]] = j; val[next[k]++] = v; sq[k] += w[j] * v * v; } });
  for (let pass = 0; pass < passes; pass++) { // one number at a time, as above
    let moved = 0;
    for (let k = 0; k < 2 * P; k++) {
      let s = -pen[k] * x[k];
      for (let z = start[k]; z < start[k + 1]; z++) s += w[row[z]] * e[row[z]] * val[z];
      const d = s / sq[k];
      if (Math.abs(d) < 1e-6) continue;
      x[k] += d; moved = Math.max(moved, Math.abs(d));
      for (let z = start[k]; z < start[k + 1]; z++) e[row[z]] -= d * val[z];
    }
    if (moved < 0.002) break;
  }
  let late = 0, c = 30;
  data.forEach((r, j) => { if (now - r.at < 14 * DAY) { late += e[j]; c++; } });
  const raw = teams.map((t, i) => { let off = PLAYED * Math.log1p(played[i]), def = off; for (const [k, v] of terms[i]) { off += v * x[k]; def += v * x[P + k]; } return [off, def]; });
  // Numbers are read as "compared with an average team", so the average of the teams that have played is taken out and goes into the base.
  const known = raw.filter((_, i) => played[i] >= 5), used = known.length ? known : raw, mid = [0, 1].map((j) => used.reduce((s, v) => s + v[j], 0) / used.length);
  const base = Math.max(0.1, 1 + late / c + 2 * mid[0] - 2 * mid[1]) * scale * CLIMB;
  return { base, slope: SLOPE / scale, teams: new Map(teams.map((t, i) => [t.id, { off: (raw[i][0] - mid[0]) * scale, def: (raw[i][1] - mid[1]) * scale }])) };
}

// What the site uses since December 31, 2026: the average of the ratings above and of a second set that starts from this morning's ratings and moves after every match of the day.
// The second set reacts faster to a robot that is better or worse today than it has been.
// Checked on 8,089 weekend matches of December 2026, rated again every 15 minutes as the site does: 74.3% of winners right, 74.0% without this. A chance of 72% or more ("Strong pick"
// on the site) covers half of the matches and was right 85% of the time. Knowing the whole season afterwards, the match itself included, gives only 80%, so 85% of all matches is out of reach.
// Between event days both are the same. rows need "event" for this.
const QUICK_OFF = 0.1, QUICK_DEF = 0.05, MORNING = 8 * 36e5; // 08:00 UTC is the middle of the night in North America
export function rateLive(teams, rows, { now = Date.now(), ...more } = {}) {
  const all = rateSeason(teams, rows, { now, ...more }), dawn = Math.floor((now - MORNING) / DAY) * DAY + MORNING;
  const before = rows.filter((r) => r.at < dawn), today = rows.filter((r) => r.at >= dawn).sort((a, b) => a.at - b.at);
  if (!today.length || before.length < 2000) return all;
  const start = rateSeason(teams, before, { now: dawn, ...more }), s = start.base, moved = new Map(), level = new Map();
  if (!s) return all;
  const of = (k) => { if (!moved.has(k)) { const t = start.teams.get(k); moved.set(k, { off: (t?.off ?? 0) / s, def: (t?.def ?? 0) / s, n: 0 }); } return moved.get(k); };
  for (const r of today) {
    const l = level.get(r.event) ?? { sum: 0, n: 0 }, us = r.us.map(of), them = r.them.map(of);
    level.set(r.event, l);
    const said = 1 + l.sum + us.reduce((a, x) => a + x.off, 0) - them.reduce((a, x) => a + x.def, 0), miss = Math.max(-1.2, Math.min(1.2, r.score / s - said));
    for (const x of us) { x.n++; x.off += miss * QUICK_OFF / (1 + QUICK_OFF * x.n / 2); }
    for (const x of them) x.def -= miss * QUICK_DEF / (1 + QUICK_DEF * x.n);
    l.n++; l.sum += miss / (l.n + 12);
  }
  const out = new Map();
  for (const [k, a] of all.teams) { const b = moved.get(k); out.set(k, b ? { off: (a.off + b.off * all.base) / 2, def: (a.def + b.def * all.base) / 2 } : a); }
  return { ...all, teams: out };
}
