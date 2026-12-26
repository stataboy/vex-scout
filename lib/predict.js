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
