// The Overall ranking formula, carried over from the Pave app.
//   Rank = E×75 + W×40 + N×0.303125 + ...
// Pave used E×4. It was raised to 75 so the order follows Elo now that every win adds its full weight.
// Pave used W×0.3503125. It was raised to 40 so teams that win often are not stuck behind teams that just played more.
// Wins are counted one by one: each win adds its full weight (a Signature finals win adds 1).
// A and S are real averages: a team's autonomous (AP) and strength (SP) points from every competition, added up,
// then divided by all its qualification matches. The other variables (E, W, N, M) are on a 0 to 1 scale.
export const VARIABLES = [
  { key: "E", col: "e", weight: 75, name: "Elo Rating" },
  { key: "W", col: "w", weight: 40, name: "Win Percentage" },
  { key: "N", col: "n", weight: 0.303125, name: "Average Points Score" },
  { key: "A", col: "a", weight: 0.203125, name: "Autonomous Points per Qualification Match" },
  { key: "S", col: "s", weight: 0.1503125, name: "Strength Points per Qualification Match" },
  { key: "M", col: "m", weight: 0.025, name: "Matches Played" },
  { key: "QW", col: "qw", weight: 0.25, name: "Qualification Match Wins" },
  { key: "SQW", col: "sqw", weight: 0.33, name: "Sig Qualification Wins" },
  { key: "EW", col: "ew", weight: 0.5, name: "Elimination Match Wins" },
  { key: "SEW", col: "sew", weight: 0.67, name: "Sig Elimination Wins" },
  { key: "FW", col: "fw", weight: 0.75, name: "Finals Match Wins" },
  { key: "SFW", col: "sfw", weight: 1, name: "Sig Finals Match Wins" },
  // High School World Championship. Counted in worlds.js when the site's files are written.
  { key: "WQ", col: "wq", weight: 0.5, name: "Worlds Division Qualification Wins" },
  { key: "WE", col: "we", weight: 0.75, name: "Worlds Division Elimination Wins" },
  { key: "WF", col: "wf", weight: 2.5, name: "Worlds Division Final Wins" },
  { key: "WFE", col: "wfe", weight: 5, name: "Worlds Finals Elimination Wins" },
  { key: "WFF", col: "wff", weight: 10, name: "Worlds Finals Final Wins" },
];
// D, the difficulty of the team's region (lib/difficulty.js) from 0 to 1, counts as much as win percentage (site owner, 2026-12-30: "have region
// difficulty be calculated in the ranking formula"). Tested on five World Championships: ranked on what came before, the better-ranked
// alliance won 65.9% of matches without it and 67.6% with a weight of 40; the fit got better in every season. More than 80 made it worse.
// It is added in worlds.js, because the difficulty is worked out from the finished files. VEX U has no regions and leaves it out.
export const REGION_WEIGHT = 40;
export const MIN_MATCHES = 5; // sets the top of each scale; in finished seasons, teams with fewer scored matches are not ranked
export const MIN_LIVE = 1; // from Override on, one scored match is enough for a rank (site owner, 2026-12-28)

export function readWeights(params = {}) {
  return Object.fromEntries(VARIABLES.map(({ key, weight }) => {
    const v = params[key], n = typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    return [key, Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : weight];
  }));
}

// matches: scored, no practice; `sig` is 1 at Signature events. standings: VEX's qualification tables.
export function computeFormula(teams, matches, sides, standings) {
  const T = new Map(teams.map((t) => [t.id, { id: t.id, ranked: !!t.ranked, elo: t.elo, played: 0, won: 0, points: 0,
    ap: 0, sp: 0, quals: 0, qw: 0, sqw: 0, ew: 0, sew: 0, fw: 0, sfw: 0 }]));
  const byId = new Map(matches.map((m) => [m.id, m]));
  for (const s of sides) {
    const m = byId.get(s.match_id), t = T.get(s.team_id);
    if (!m || !t) continue;
    const [mine, theirs] = s.color === "red" ? [m.red, m.blue] : [m.blue, m.red];
    t.played++;
    t.points += mine;
    if (mine > theirs) {
      t.won++;
      // A win counts once: in the Sig column at Signature events, in the ordinary column elsewhere.
      t[(m.sig ? "s" : "") + (m.round === 2 ? "qw" : m.round === 5 ? "fw" : "ew")]++;
    }
  }
  for (const r of standings) {
    const t = T.get(r.team_id);
    if (t) { t.ap += r.ap; t.sp += r.sp; t.quals += r.played; }
  }
  const list = [...T.values()].filter((t) => t.ranked && t.played);
  for (const t of list) Object.assign(t, { avg: t.points / t.played, apm: t.quals ? t.ap / t.quals : 0, spm: t.quals ? t.sp / t.quals : 0 });

  // The top of each scale is the best team with enough matches, so one lucky match cannot stretch it.
  const steady = list.filter((t) => t.played >= MIN_MATCHES);
  const pool = steady.length ? steady : list;
  const max = (k) => pool.reduce((m, t) => Math.max(m, t[k]), 0);
  const share = (k) => { const top = max(k); return (t) => (top > 0 ? Math.min(1, t[k] / top) : 0); };
  const hi = max("elo"), lo = pool.reduce((m, t) => Math.min(m, t.elo), Infinity);
  const average = share("avg");
  return list.map((t) => ({ id: t.id, played: t.played, elo: t.elo, avg: t.avg, apm: t.apm, spm: t.spm,
    e: hi > lo ? Math.min(1, Math.max(0, (t.elo - lo) / (hi - lo))) : 0.5,
    w: t.won / t.played, n: average(t), a: t.apm, s: t.spm, m: t.played / (t.played + 2),
    ...Object.fromEntries(["qw", "sqw", "ew", "sew", "fw", "sfw"].map((k) => [k, t[k]])) }));
}
