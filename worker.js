// Cloudflare Worker: serves your site files AND the /api/stats endpoint.
// GET  /api/stats -> { likes, saves }
// POST /api/stats -> body { type: "like" | "save", delta: 1 | -1 }

const KEYS = { like: "likes", save: "saves" };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });

async function readCounts(db) {
  const { results } = await db.prepare("SELECT key, value FROM stats").all();
  const out = { likes: 0, saves: 0 };
  for (const row of results) {
    if (row.key in out) out[row.key] = row.value;
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/stats") {
      if (!env.DB) return json({ error: "D1 binding 'DB' is missing" }, 500);

      if (request.method === "GET") {
        return json(await readCounts(env.DB));
      }

      if (request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "Bad JSON" }, 400); }

        const key = KEYS[body.type];
        const delta = body.delta === 1 ? 1 : body.delta === -1 ? -1 : 0;
        if (!key || !delta) return json({ error: "Invalid request" }, 400);

        await env.DB
          .prepare(
            "INSERT INTO stats (key, value) VALUES (?1, MAX(0, ?2)) " +
            "ON CONFLICT(key) DO UPDATE SET value = MAX(0, value + ?2)"
          )
          .bind(key, delta)
          .run();

        return json(await readCounts(env.DB));
      }

      return json({ error: "Method not allowed" }, 405);
    }

    // Everything else: serve the normal website files
    return env.ASSETS.fetch(request);
  }
};
