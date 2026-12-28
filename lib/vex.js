// Small client for the VEX Events API. Only ever runs on the server or in scripts.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function vexClient({ key, base = process.env.VEX_API_BASE || "https://events.vex.com/api/v2", gap = 800, patience = 15000 }) {
  // `gap` can be a function, so a long download can slow down while something more urgent needs the key.
  let last = 0;
  async function get(path, params = {}, tries = 0) {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.append(k, v);
    await wait(Math.max(0, last + (typeof gap === "function" ? await gap() : gap) - Date.now())); // VEX refuses requests that come faster than about two a second
    last = Date.now();
    let res;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    } catch (e) {
      if (tries >= 4) throw new Error(`Could not reach VEX (${e.cause?.code ?? e.message})`);
      await wait(1000 * 2 ** tries);
      return get(path, params, tries + 1);
    }
    if (res.status === 401 || res.status === 403)
      throw Object.assign(new Error(`VEX rejected the API key (error ${res.status}). Check VEX_API_KEY in .env.local.`), { fatal: true });
    if (res.status === 429 || res.status >= 500) {
      if (tries >= (res.status === 429 ? 12 : 4)) throw Object.assign(new Error(`VEX returned error ${res.status} for ${path}`), { fatal: res.status === 429, limited: res.status === 429 });
      const after = Number(res.headers.get("retry-after"));
      // The limit is shared by everything using this key, so wait up to two minutes at a time for a turn.
      await wait(after > 0 ? after * 1000 : res.status === 429 ? Math.min(120000, patience * 2 ** tries) : 2000 * 2 ** tries);
      return get(path, params, tries + 1);
    }
    if (!res.ok) throw new Error(`VEX returned error ${res.status} for ${path}`);
    return res.json();
  }
  async function list(path, params = {}) {
    const out = [];
    for (let page = 1; ; page++) {
      const { data = [], meta } = await get(path, { ...params, per_page: 250, page });
      out.push(...data);
      if (!data.length || page >= (meta?.last_page ?? 1)) return out;
    }
  }
  return { get, list };
}
