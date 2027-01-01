// The driver and autonomous scores behind each team's best combined skills score. VEX adds runs from one event only,
// so a team's season highs can come from two events and then do not add up to its combined score.
// Gives { "3219Y": [128, 98] } for just those teams; for every other team the season highs are the pair.
export const skillRuns = async (db) => bestRuns((await db.execute(`SELECT s.event_id, s.team_id, s.type, s.score, t.number FROM skills s JOIN teams t ON t.id=s.team_id`)).rows);
export function bestRuns(rows) {
  const at = new Map();
  for (const r of rows) {
    const k = `${r.event_id}:${r.team_id}`, x = at.get(k) ?? { team: r.number, run: [0, 0] };
    const i = r.type === "driver" ? 0 : 1;
    x.run[i] = Math.max(x.run[i], r.score);
    at.set(k, x);
  }
  const best = new Map();
  for (const { team, run: [d, a] } of at.values()) {
    const b = best.get(team) ?? { high: [0, 0], run: [0, 0] };
    b.high = [Math.max(b.high[0], d), Math.max(b.high[1], a)];
    // Same total twice: the one with the better autonomous run.
    if (d + a > b.run[0] + b.run[1] || (d + a === b.run[0] + b.run[1] && a > b.run[1])) b.run = [d, a];
    best.set(team, b);
  }
  return Object.fromEntries([...best].filter(([, b]) => b.high[0] + b.high[1] !== b.run[0] + b.run[1]).map(([n, b]) => [n, b.run]));
}
