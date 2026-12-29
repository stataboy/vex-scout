import { createClient } from "@libsql/client"; import { writeFileSync } from "node:fs";
const db = createClient({ url: "file:data/vex.db" }), q = async (s) => (await db.execute(s)).rows.map((r) => [...Object.values(r)]);
const skills = await q(`SELECT c.sku, c.end, t.number, s.type, s.score FROM skills s JOIN calendar c ON c.id=s.event_id JOIN teams t ON t.id=s.team_id WHERE s.score>0`);
const teams = await q(`SELECT number,name,org,city,vex_region,region,country,grade FROM teams`);
const matches = await q(`SELECT m.id, c.sku, c.start, c.end, m.division, m.round, m.instance, m.matchnum, m.at, m.red, m.blue, (SELECT group_concat(t.number) FROM match_teams x JOIN teams t ON t.id=x.team_id WHERE x.match_id=m.id AND x.color='red') r, (SELECT group_concat(t.number) FROM match_teams x JOIN teams t ON t.id=x.team_id WHERE x.match_id=m.id AND x.color='blue') b FROM matches m JOIN calendar c ON c.id=m.event_id WHERE m.scored=1 AND m.round<>1 ORDER BY m.at`);
const st = await q(`SELECT c.sku, t.number, s.ap, s.sp, s.played, s.rank FROM standings s JOIN calendar c ON c.id=s.event_id JOIN teams t ON t.id=s.team_id`);
const cal = await q(`SELECT COUNT(*), SUM(lat IS NOT NULL) FROM calendar`);
writeFileSync("out.json", JSON.stringify({ skills, teams, matches, st, cal })); console.log(skills.length, matches.length, st.length, cal);
