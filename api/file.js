/* ==========================================================================
   G&L MOTORS E.A.S. — Isolated Per-File Cloud Storage API (/api/file)
   Stores each scanned invoice / client document as its own Redis key so
   the main ERP state JSON stays lightweight, fast, and never hits 413 limits.
   100% Free tier on existing Upstash Redis connection • Protected by ADMIN_PASSWORD
   ========================================================================== */

const FILE_KEY_PREFIX = "glmotors_file:";
const VALID_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
const MAX_DATA_URL_LENGTH = 2_000_000;

function findUpstashCredentials() {
  const candidates = [
    ["KV_REST_API_URL", "KV_REST_API_TOKEN"],
    ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
    ["REDIS_REST_API_URL", "REDIS_REST_API_TOKEN"]
  ];
  for (const [urlKey, tokenKey] of candidates) {
    if (process.env[urlKey] && process.env[tokenKey]) {
      return { url: process.env[urlKey].replace(/\/+$/, ""), token: process.env[tokenKey] };
    }
  }
  for (const key of Object.keys(process.env)) {
    if (key.endsWith("_REST_API_URL") || key.endsWith("_REDIS_REST_URL")) {
      const prefix = key.replace(/_(REST_API_URL|REDIS_REST_URL)$/, "");
      const token =
        process.env[`${prefix}_REST_API_TOKEN`] ||
        process.env[`${prefix}_REDIS_REST_TOKEN`];
      if (process.env[key] && token) {
        return { url: process.env[key].replace(/\/+$/, ""), token };
      }
    }
  }
  return null;
}

async function upstashCmd(upstash, args) {
  const r = await fetch(upstash.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstash.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args)
  });
  return r;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const expectedPassword = process.env.ADMIN_PASSWORD || "BigLuck";
  const providedPassword = req.headers["x-admin-pass"] || "";
  if (providedPassword !== expectedPassword) {
    return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  }

  const upstash = findUpstashCredentials();
  if (!upstash) {
    return res.status(503).json({
      ok: false,
      error: "CLOUD_DB_NOT_CONNECTED",
      message: "Connect Upstash Redis in Vercel Dashboard -> Storage."
    });
  }

  try {
    // GET /api/file?id=<id>
    if (req.method === "GET") {
      const id = String(req.query?.id || "").trim();
      if (!VALID_ID_RE.test(id)) {
        return res.status(400).json({ ok: false, error: "INVALID_FILE_ID" });
      }
      const r = await upstashCmd(upstash, ["GET", FILE_KEY_PREFIX + id]);
      if (!r.ok) {
        return res.status(502).json({ ok: false, error: "UPSTASH_READ_ERROR", status: r.status });
      }
      const payload = await r.json();
      if (!payload?.result) {
        return res.status(404).json({ ok: false, error: "FILE_NOT_FOUND" });
      }
      const parsed = typeof payload.result === "string" ? JSON.parse(payload.result) : payload.result;
      return res.status(200).json({ ok: true, id, ...parsed });
    }

    // POST / PUT /api/file
    if (req.method === "POST" || req.method === "PUT") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const id = String(body.id || "").trim();
      const dataUrl = String(body.dataUrl || "");
      const mimeType = String(body.mimeType || "image/jpeg").slice(0, 100);
      const name = String(body.name || "scan.jpg").slice(0, 200);

      if (!VALID_ID_RE.test(id)) {
        return res.status(400).json({ ok: false, error: "INVALID_FILE_ID" });
      }
      if (!dataUrl) {
        return res.status(400).json({ ok: false, error: "MISSING_DATA_URL" });
      }
      if (dataUrl.length > MAX_DATA_URL_LENGTH) {
        return res.status(413).json({ ok: false, error: "FILE_TOO_LARGE" });
      }

      const record = JSON.stringify({ dataUrl, mimeType, name, savedAt: Date.now() });
      const r = await upstashCmd(upstash, ["SET", FILE_KEY_PREFIX + id, record]);
      if (!r.ok) {
        const detail = await r.text();
        return res.status(502).json({ ok: false, error: "UPSTASH_WRITE_ERROR", detail });
      }
      return res.status(200).json({ ok: true, id });
    }

    // DELETE /api/file?id=<id>
    if (req.method === "DELETE") {
      const id = String(req.query?.id || "").trim();
      if (!VALID_ID_RE.test(id)) {
        return res.status(400).json({ ok: false, error: "INVALID_FILE_ID" });
      }
      const r = await upstashCmd(upstash, ["DEL", FILE_KEY_PREFIX + id]);
      if (!r.ok) {
        return res.status(502).json({ ok: false, error: "UPSTASH_DELETE_ERROR", status: r.status });
      }
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "SERVER_ERROR", detail: err.message });
  }
};
