// Records, Elo and skills. The Overall ranking formula is in formula.js.
const K = 32;        // how fast a strength rating moves after each match
const RECENT = 10;   // matches counted as "recent form"

// Order for matches that share a timestamp: qualifiers, R64/R32, R16, QF, SF, final.
const ORDER = { 2: 0, 8: 1, 7: 2, 6: 3, 3: 4, 4: 5, 5: 6 };

// Pulls small samples toward 50%, so 2-0 does not beat 18-2.
const smoothed = (points, n) => (100 * (points + 2)) / (n + 4);

function percentiles(list, key, include) {
  const vals = list.filter(include).map((t) => t[key]).sort((a, b) => a - b);
  const below = (v) => { let lo = 0, hi = vals.length; while (lo < hi) { const m = (lo + hi) >> 1; vals[m] < v ? (lo = m + 1) : (hi = m); } return lo; };
  return (t) => (!include(t) ? 0 : vals.length < 2 ? 50 : (100 * below(t[key])) / (vals.length - 1));
}

export function computeStats(teams, matches, sides, skills) {
  const T = new Map(teams.map((t) => [t.id, { id: t.id, ranked: t.ranked !== 0, wins: 0, losses: 0, ties: 0, driver: 0, auto: 0, combined: 0, elo: 1500, results: [] }]));
  const lineup = new Map();
  for (const s of sides) {
    if (!lineup.has(s.match_id)) lineup.set(s.match_id, { red: [], blue: [] });
    const t = T.get(s.team_id);
    if (t) lineup.get(s.match_id)[s.color].push(t);
  }
  const sorted = [...matches].sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") ||
    (ORDER[a.round] ?? 1) - (ORDER[b.round] ?? 1) || a.instance - b.instance || a.matchnum - b.matchnum);
  const avg = (l) => l.reduce((n, t) => n + t.elo, 0) / l.length;

  for (const m of sorted) {
    const { red = [], blue = [] } = lineup.get(m.id) ?? {};
    const r = m.red > m.blue ? 1 : m.red < m.blue ? 0 : 0.5;
    const change = red.length && blue.length ? K * (r - 1 / (1 + 10 ** ((avg(blue) - avg(red)) / 400))) : 0;
    for (const [list, pts, d] of [[red, r, change], [blue, 1 - r, -change]])
      for (const t of list) {
        t[pts === 1 ? "wins" : pts === 0 ? "losses" : "ties"]++;
        t.elo += d;
        t.results.push(pts);
      }
  }

  // Season highs per type, plus best combined score from a single event.
  const byEvent = new Map();
  for (const s of skills) {
    const t = T.get(s.team_id);
    if (!t) continue;
    const kind = s.type === "driver" ? "driver" : "auto";
    t[kind] = Math.max(t[kind], s.score);
    const key = `${s.event_id}:${s.team_id}`;
    const sum = (byEvent.get(key) ?? 0) + s.score;
    byEvent.set(key, sum);
    t.combined = Math.max(t.combined, sum);
  }

  const list = [...T.values()];
  const strength = percentiles(list, "elo", (t) => t.ranked && t.results.length > 0);
  const skillPct = percentiles(list, "combined", (t) => t.ranked && t.combined > 0);
  const total = (a) => a.reduce((x, y) => x + y, 0);
  return list.map((t) => {
    const recent = t.results.slice(-RECENT);
    return { ...t, strength: strength(t), skills: skillPct(t),
      winrate: smoothed(total(t.results), t.results.length), form: smoothed(total(recent), recent.length) };
  });
}
