/* ==========================================================================
   G&L MOTORS E.A.S. — Official Meta Messenger AI Webhook + Gemini Flash-Lite
   Zero npm dependencies • Ultra-low token usage (free tier optimized)
   Handles incoming Facebook Page & Marketplace Messenger inquiries safely.
   ========================================================================== */

const HIST_PREFIX = "glmotors_fb_hist_";
const MAX_HISTORY_MESSAGES = 4;
const HIST_TTL_SECONDS = 60 * 60 * 48; // 48 hours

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
  if (!upstash) return null;
  const r = await fetch(upstash.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstash.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args)
  });
  if (!r.ok) return null;
  const payload = await r.json();
  return payload?.result ?? null;
}

function buildSalesPrompt() {
  return [
    "Asistente comercial oficial de Facebook Messenger de G&L MOTORS E.A.S. (Areguá & Gran Asunción, Paraguay).",
    "Tarifa diaria: 50.000 Gs/día (Efectivo, Transferencia SIPAP Banco Mango Alias C.I. 4274384 o Tarjeta).",
    "Promo 5 días adelantados (250.000 Gs): ¡OJO, aclaralo super claro si preguntan! 250.000 Gs NO es entrega extra — son tus primeros 5 días YA PAGADOS (del día 1 al día 5 pagás 0 Gs, y recién desde el día 6 pagás 50.000 Gs/día).",
    "Todo incluido: cuenta Bolt 100% GRATIS, mantenimiento semanal incluido en taller propio, asistencia 7/7.",
    "Requisitos: Cédula o pasaporte, registro de moto y antecedentes policiales.",
    "Ubicación: Av. Gobernador Irala, Cacique Areguá (cerca de Asunción, Luque, San Lorenzo, Capiatá).",
    "Reglas: responde en el idioma del cliente (es/fr/en), tono amable y directo, MÁXIMO 2-3 frases.",
    "Cierra invitando a escribir al WhatsApp +595 985 887 271 (https://wa.me/595985887271) o enviar sus documentos para reservar hoy."
  ].join(" ");
}

async function callGemini(apiKey, systemPrompt, history, userMessage) {
  const models = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
  const contents = [
    ...history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.text }]
    })),
    { role: "user", parts: [{ text: userMessage }] }
  ];

  const payload = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: {
      maxOutputTokens: 150,
      temperature: 0.4
    }
  };

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!r.ok) continue;
    const data = await r.json();
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (reply) return reply;
  }
  return null;
}

async function sendMessengerReply(psid, text, pageToken) {
  if (!psid || !text || !pageToken) return false;
  const url = `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: psid },
      messaging_type: "RESPONSE",
      message: { text: text.slice(0, 1000) }
    })
  });
  return r.ok;
}

module.exports = async function handler(req, res) {
  // 1) Meta Webhook Verification (GET)
  if (req.method === "GET") {
    const mode = req.query?.["hub.mode"];
    const token = req.query?.["hub.verify_token"];
    const challenge = req.query?.["hub.challenge"];
    const expected =
      process.env.MESSENGER_VERIFY_TOKEN ||
      process.env.WHATSAPP_VERIFY_TOKEN ||
      "glmotors_bigluck_2026";

    if (mode === "subscribe" && token === expected) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send("Forbidden");
  }

  // 2) Incoming Messenger Events (POST)
  if (req.method === "POST") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (body?.object !== "page") {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      const pageToken =
        process.env.MESSENGER_PAGE_ACCESS_TOKEN ||
        process.env.FACEBOOK_PAGE_TOKEN ||
        "";

      if (!apiKey || !pageToken) {
        return res.status(200).json({
          ok: false,
          error: !apiKey ? "GEMINI_API_KEY_MISSING" : "MESSENGER_PAGE_ACCESS_TOKEN_MISSING"
        });
      }

      const upstash = findUpstashCredentials();
      const systemPrompt = buildSalesPrompt();
      let handled = 0;

      for (const entry of body.entry || []) {
        for (const event of entry.messaging || []) {
          // Ignore echoes, delivery/read receipts, and non-text messages
          if (!event?.message || event.message.is_echo) continue;
          const psid = String(event.sender?.id || "").trim();
          const userText = String(event.message.text || "").trim();
          if (!psid || !userText) continue;

          const histKey = `${HIST_PREFIX}${psid}`;
          const rawHist = await upstashCmd(upstash, ["GET", histKey]);
          const history = rawHist
            ? (typeof rawHist === "string" ? JSON.parse(rawHist) : rawHist).slice(-MAX_HISTORY_MESSAGES)
            : [];

          const aiReply = await callGemini(apiKey, systemPrompt, history, userText);
          const finalReply =
            aiReply ||
            "¡Hola! Gracias por escribir a G&L MOTORS 🏍️. Alquiler a 50.000 Gs/día (o 250.000 Gs por tus primeros 5 días YA PAGADOS, sin entrega extra). Escribinos directo al WhatsApp +595 985 887 271 (https://wa.me/595985887271) para reservar hoy.";

          await sendMessengerReply(psid, finalReply, pageToken);

          const nextHist = [
            ...history,
            { role: "user", text: userText.slice(0, 300) },
            { role: "assistant", text: finalReply.slice(0, 300) }
          ].slice(-MAX_HISTORY_MESSAGES);

          await upstashCmd(upstash, [
            "SET",
            histKey,
            JSON.stringify(nextHist),
            "EX",
            String(HIST_TTL_SECONDS)
          ]);
          handled++;
        }
      }

      return res.status(200).json({ ok: true, handled });
    } catch (err) {
      return res.status(200).json({ ok: false, error: err.message });
    }
  }

  return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
};
