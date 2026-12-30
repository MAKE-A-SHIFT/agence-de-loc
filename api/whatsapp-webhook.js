/* ==========================================================================
   G&L MOTORS E.A.S. — Official Meta WhatsApp Cloud API Webhook + Gemini AI
   Zero npm dependencies • Ultra-low token usage (free tier optimized)
   Handles BOTH:
     1) Active Drivers (daily check-in, breakdown alerts, payment reminders)
     2) Marketplace / Incoming Prospects (qualification & conversion)
   ========================================================================== */

const DB_KEY = "glmotors_erp_state_v1";
const HIST_PREFIX = "glmotors_wa_hist_";
const MAX_HISTORY_MESSAGES = 4; // Minimal context to preserve free tier tokens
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

function normalizePhone(raw) {
  return String(raw || "").replace(/\D/g, "");
}

function phonesMatch(a, b) {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  // Match last 8 digits for Paraguay mobile variants (+595 9xx vs 09xx)
  return na.length >= 8 && nb.length >= 8 && na.slice(-8) === nb.slice(-8);
}

function getParaguayTodayIso() {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Asuncion",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return fmt.format(new Date());
}

function countUnpaidDays(rental, todayIso) {
  if (!rental || rental.status !== "active" || !rental.startDate) return 0;
  const payments = rental.payments || {};
  let unpaid = 0;
  const [sy, sm, sd] = rental.startDate.split("-").map(Number);
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));
  const end = new Date(Date.UTC(ty, tm - 1, td, 12, 0, 0));
  let guard = 0;
  while (cur <= end && guard < 365) {
    const iso = cur.toISOString().slice(0, 10);
    const entry = payments[iso];
    if (entry?.status === "unpaid") unpaid++;
    else if (!entry && iso < todayIso) unpaid++;
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return unpaid;
}

function buildSystemPrompt(mode, context) {
  if (mode === "driver") {
    return [
      "Asistente WhatsApp de G&L MOTORS E.A.S. (Areguá, Paraguay).",
      `Hablas con el chofer activo ${context.clientName} (moto: ${context.bikeName}, placa: ${context.plate}).`,
      `Días impagos: ${context.unpaidCount} (${context.unpaidCount * 50000} Gs).`,
      "Reglas: responde en español paraguayo amable y MUY breve (máx 2 frases).",
      "Tarifa fija: 50.000 Gs/día (Efectivo o SIPAP Banco Mango Alias C.I. 4274384).",
      "Si reporta falla, accidente o problema con la moto, dile que avisaste al taller ahora mismo.",
      "Si tiene 2+ impagos, recuerda que debe regularizar hoy para evitar bloqueo remoto GPS."
    ].join(" ");
  }

  return [
    "Asistente comercial WhatsApp de G&L MOTORS E.A.S. (Areguá & Gran Asunción, Paraguay).",
    "Tarifa estándar: 50.000 Gs/día (Efectivo o SIPAP Banco Mango Alias C.I. 4274384).",
    "Promo 5 días adelantados (si preguntan por 250.000 Gs): 250.000 Gs NO es entrega extra — son tus primeros 5 días YA PAGADOS (del día 1 al día 5 pagás 0 Gs, y recién desde el día 6 pagás 50.000 Gs/día).",
    "Beneficios: cuenta Bolt GRATIS, mantenimiento semanal incluido en taller propio, asistencia 7/7.",
    "Requisitos: Cédula o pasaporte, registro moto, antecedentes policiales y garantía.",
    "Ubicación: Av. Gobernador Irala, Cacique Areguá. WhatsApp agencia: +595 985 887 271. Web: glmotors.online.",
    "Reglas: responde en el idioma del cliente (es/fr/en), MUY conciso (máx 2-3 frases), termina pidiendo fecha deseada o si quiere enviar sus docs para reservar."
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
      maxOutputTokens: 140,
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

async function sendMetaWhatsAppText(to, body) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId || !to || !body) return false;

  const r = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizePhone(to),
      type: "text",
      text: { body: body.slice(0, 1000) }
    })
  });
  return r.ok;
}

function getAdminPhones() {
  const raw = process.env.ADMIN_PHONES || "595995620416";
  return raw
    .split(",")
    .map((p) => normalizePhone(p))
    .filter(Boolean);
}

function isEmergencyOrIssue(text) {
  return /\b(falla|roto|rota|pinch|accidente|choque|robo|robar|panne|accident|polic|no arranca|freno|cadena|aceite|emergencia|ayuda|urgente|sos)\b/i.test(
    text || ""
  );
}

module.exports = async function handler(req, res) {
  // 1) Meta Webhook Verification (GET)
  if (req.method === "GET") {
    const mode = req.query?.["hub.mode"];
    const token = req.query?.["hub.verify_token"];
    const challenge = req.query?.["hub.challenge"];
    const expected = process.env.WHATSAPP_VERIFY_TOKEN || "glmotors_bigluck_2026";

    if (mode === "subscribe" && token === expected) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send("Forbidden");
  }

  // 2) Incoming WhatsApp Messages (POST)
  if (req.method === "POST") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      const entry = body?.entry?.[0];
      const change = entry?.changes?.[0]?.value;
      const message = change?.messages?.[0];

      // Ignore status updates / non-text events cleanly with 200 OK
      if (!message || message.type !== "text") {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const from = normalizePhone(message.from);
      const userText = (message.text?.body || "").trim();
      if (!from || !userText) {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(200).json({ ok: false, error: "GEMINI_API_KEY_MISSING" });
      }

      const upstash = findUpstashCredentials();
      const rawErp = await upstashCmd(upstash, ["GET", DB_KEY]);
      const erp = rawErp ? (typeof rawErp === "string" ? JSON.parse(rawErp) : rawErp) : null;

      // Check if sender is an active driver
      const activeRental = erp?.rentals?.find(
        (r) => r.status === "active" && phonesMatch(r.clientPhone, from)
      );
      const bike = activeRental
        ? erp?.bikes?.find((b) => b.id === activeRental.bikeId)
        : null;
      const todayIso = getParaguayTodayIso();
      const unpaidCount = activeRental ? countUnpaidDays(activeRental, todayIso) : 0;

      const mode = activeRental ? "driver" : "prospect";
      const systemPrompt = buildSystemPrompt(mode, {
        clientName: activeRental?.clientName || "Cliente",
        bikeName: bike?.name || "Moto 150cc",
        plate: bike?.plate || "—",
        unpaidCount
      });

      // Load compact rolling history (max 4 msgs)
      const histKey = `${HIST_PREFIX}${from}`;
      const rawHist = await upstashCmd(upstash, ["GET", histKey]);
      const history = rawHist
        ? (typeof rawHist === "string" ? JSON.parse(rawHist) : rawHist).slice(-MAX_HISTORY_MESSAGES)
        : [];

      const aiReply = await callGemini(apiKey, systemPrompt, history, userText);
      const finalReply =
        aiReply ||
        "¡Hola! Recibimos tu mensaje en G&L MOTORS. En breve te respondemos (o escribinos para coordinar en Areguá).";

      // Send reply via Official Meta API
      await sendMetaWhatsAppText(from, finalReply);

      // Save updated compact history (48h TTL)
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

      // Notify admins privately if active driver reports breakdown/accident
      if (activeRental && isEmergencyOrIssue(userText)) {
        const alertMsg = `⚠️ ALERTA TALLER G&L\nChofer: ${activeRental.clientName} (+${from})\nMoto: ${bike?.name || "—"} (${bike?.plate || "—"})\nMensaje: "${userText.slice(0, 220)}"`;
        for (const adminPhone of getAdminPhones()) {
          if (!phonesMatch(adminPhone, from)) {
            await sendMetaWhatsAppText(adminPhone, alertMsg);
          }
        }
      }

      return res.status(200).json({ ok: true, mode });
    } catch (err) {
      // Always return 200 to Meta so webhook isn't retried aggressively
      return res.status(200).json({ ok: false, error: err.message });
    }
  }

  return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
};
