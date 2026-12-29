// Lists the events that had matches on a day (env DAY = 2026-12-29) and whether their final is decided.
const FROM = "https://stataboy.github.io/vex-scout", DAY = process.env.DAY;
for (const dir of ["", "vexu/"]) {
  const get = async (n) => (await fetch(`${FROM}/${dir}${n}?t=${Date.now()}`)).json();
  const [[events, ...M], [, ...cal], [aw, ...awards]] = await Promise.all(["matches.json", "events.json", "awards.json"].map(get));
  events.forEach((e, i) => {
    const l = M.filter((m) => m[0] === i), today = l.filter((m) => String(m[3]).startsWith(DAY)), ev = cal.find((x) => x[0] === e[3]);
    if (!today.length && !(ev && ev[2] <= DAY && (ev[3] || ev[2]) >= DAY)) return;
    const n = (r) => l.filter((m) => m[2] === r).length, a = awards.find((x) => x[0] === e[3])?.[1]?.map((x) => aw.names[x[0]]) ?? [];
    console.log("EVENT", JSON.stringify({ dir, sku: e[3], name: ev?.[1] ?? e, dates: ev?.slice(2, 7), matches: l.length, today: today.length, quals: n(2), r16: n(6), qf: n(3), sf: n(4), finals: l.filter((m) => m[2] === 5).map((m) => [m[1], m[4], m[5], m[8]]), awards: a.length, champs: a.some((x) => /champion/i.test(x)) }));
  });
  for (const e of cal) if (e[2] <= DAY && (e[3] || e[2]) >= DAY && !events.some((x) => x[3] === e[0]) && (e[3] || e[2]) <= DAY.slice(0, 8) + "31") console.log("NORESULTS", JSON.stringify([dir, ...e.slice(0, 7)]));
}
