/* ==========================================================================
   G&L MOTORS E.A.S. — Official Meta WhatsApp Cloud API Webhook + Gemini AI
   Zero npm dependencies • Ultra-low token usage (free tier optimized)
   100% Moto-Only (zero trading/financial offers to protect verified WABA)
   Flows:
     1) Active Drivers (daily check-in, breakdown alerts, J+2 reminders)
     2) Prospect State Machine: Greeting -> 3-msg Details + Maps -> [HANDOFF]
     3) Incoming PDF/Image docs -> Immediate Admin WhatsApp notification
     4) Lead tracking in Upstash Redis for 24h & 48h automated follow-ups
   ========================================================================== */

const DB_KEY = "glmotors_erp_state_v1";
const HIST_PREFIX = "glmotors_wa_hist_";
const LEAD_PREFIX = "glmotors_wa_lead_";
const LEADS_LIST_KEY = "glmotors_wa_leads_list";
const HANDOFFS_KEY = "glmotors_wa_handoffs";
const HANDOFF_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MAX_HISTORY_MESSAGES = 4;
const HIST_TTL_SECONDS = 60 * 60 * 48; // 48 hours
const LEAD_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const MAX_LEADS_TRACKED = 300;
const MAPS_URL = "https://maps.app.goo.gl/qwPeBmJQ6Aks47R29";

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function detectLang(text, fallback = "es") {
  const s = String(text || "").toLowerCase();
  if (/\b(bonjour|salut|bonsoir|louer|permis|merci|oui|comment vas|combien|détails)\b/.test(s)) return "fr";
  if (/\b(hello|hi|hey|rent|motorcycle|bike|license|thanks|yes|how much|details)\b/.test(s)) return "en";
  if (/\b(hola|buenas|buen día|buen dia|quiero|alquilar|moto|bolt|precio|cuanto|cuánto|si|sí|dale|gracias)\b/.test(s)) return "es";
  return fallback || "es";
}

function isOptOut(text) {
  return /\b(no gracias|no me interesa|ya consegui|ya conseguí|no quiero|stop|baja|cancelar|pas intéressé|not interested|no thanks)\b/i.test(
    text || ""
  );
}

function wantsMotoDetails(text) {
  return /\b(moto|alquil|rent|louer|bolt|precio|cuanto|cuánto|requisit|disponib|info|detall|si|sí|dale|quiero|interesa|1|oui|yes|claro|obvio|por favor|please)\b/i.test(
    text || ""
  );
}

function isEmergencyOrIssue(text) {
  return /\b(falla|roto|rota|pinch|accidente|choque|robo|robar|panne|accident|polic|no arranca|freno|cadena|aceite|emergencia|ayuda|urgente|sos)\b/i.test(
    text || ""
  );
}

function getGreetingMessage(lang) {
  if (lang === "fr") {
    return (
      `Bonjour ! 👋 Comment vas-tu ? Tout va bien ?\n` +
      `Tu veux les infos pour louer une moto avec compte *Bolt 100 % OFFERT* ? 🏍️⚡`
    );
  }
  if (lang === "en") {
    return (
      `Hi! 👋 How are you doing?\n` +
      `Would you like info on renting a motorcycle with a *FREE Bolt account*? 🏍️⚡`
    );
  }
  return (
    `¡Hola! 👋 ¿Cómo estás? ¿Todo bien?\n` +
    `¿Querés info para alquilar una moto con cuenta *Bolt 100% GRATIS*? 🏍️⚡`
  );
}

function getMotoDetailsMessages(lang) {
  if (lang === "fr") {
    return [
      `Bien sûr ! Un instant, je t'envoie tous les détails 👌`,
      `📋 *DOCUMENTS REQUIS :*\n` +
        `• Cédula de Identidad (ou Passeport)\n` +
        `• Permis de conduire moto\n` +
        `• Antecedentes Policiales à jour\n\n` +
        `💰 *CONDITIONS :*\n` +
        `• *50.000 Gs / jour* (Compte Bolt *OFFERT* + entretien 100 % inclus)\n` +
        `• Au retrait : *5 premiers jours payés d'avance (250.000 Gs)* — *PAS de caution/entrega perdue* : du jour 1 au jour 5 tu paies *0 Gs*, puis 50.000 Gs/jour dès le jour 6.\n\n` +
        `📎 Envoie tes documents ici en *PDF/photo* ou apporte-les directement à l'agence.`,
      `📍 *Localisation de l'atelier (Cacique Areguá) :*\n` +
        `${MAPS_URL}\n\n` +
        `Si tu as tout, tu peux louer *dès maintenant* 🏍️ N'oublie pas d'apporter ta *Cédula* et ton *Permis de conduire originaux*, on t'attend à l'atelier !`
    ];
  }
  if (lang === "en") {
    return [
      `Of course! One second, sending you all the details right now 👌`,
      `📋 *REQUIRED DOCUMENTS:*\n` +
        `• Cédula de Identidad (or Passport)\n` +
        `• Motorcycle driver's license\n` +
        `• Valid Police Background Check (Antecedentes)\n\n` +
        `💰 *TERMS:*\n` +
        `• *50.000 Gs / day* (*FREE* Bolt account + maintenance 100% included)\n` +
        `• At pickup: *first 5 days prepaid (250.000 Gs)* — *NOT an extra fee*: days 1–5 you pay *0 Gs*, then 50.000 Gs/day starting day 6.\n\n` +
        `📎 Send your docs here as *PDF/photo* or bring them in person to our shop.`,
      `📍 *Workshop Location (Cacique Areguá):*\n` +
        `${MAPS_URL}\n\n` +
        `If you have everything ready you can rent *right now* 🏍️ Don't forget to bring your *original ID (Cédula)* and *original driver's license* — see you at the shop!`
    ];
  }
  return [
    `¡Claro que sí! Un segundo, ya te paso todos los detalles 👌`,
    `📋 *DOCUMENTOS REQUISITOS:*\n` +
      `• Cédula de Identidad (o Pasaporte)\n` +
      `• Registro de conducir moto\n` +
      `• Antecedentes Policiales vigentes\n\n` +
      `💰 *CONDICIONES:*\n` +
      `• *50.000 Gs / día* (Cuenta Bolt *GRATIS* + mantenimiento 100% incluido)\n` +
      `• Al retirar se abonan los *5 primeros días adelantados (250.000 Gs)* — *NO es entrega extra*: del día 1 al día 5 pagás *0 Gs*, y recién desde el día 6 pagás 50.000 Gs/día.\n\n` +
      `📎 Podés enviar tus documentos acá mismo en *PDF/foto* o traerlos en persona al taller.`,
    `📍 *Ubicación del taller (Cacique Areguá):*\n` +
      `${MAPS_URL}\n\n` +
      `Si tenés todo listo podés alquilar *ahora mismo* 🏍️ ¡No te olvides de traer tu *Cédula* y tu *Licencia de conducir originales* y vení, te esperamos en el taller!`
  ];
}

function getDocsReceivedReply(lang) {
  if (lang === "fr") return `Bien reçu ! 🙌 Je viens de prévenir le responsable pour vérifier tes documents et préparer la moto. On te répond tout de suite.`;
  if (lang === "en") return `Got it! 🙌 I just notified the manager to review your documents and get your bike ready. We'll reply shortly.`;
  return `¡Recibido! 🙌 Ya le avisé al encargado para revisar tus documentos y prepararte la moto. Te respondemos enseguida.`;
}

function getOptOutReply(lang) {
  if (lang === "fr") return `Compris ! Si tu en as besoin plus tard, on reste disponibles. Bonne continuation ! 🙌`;
  if (lang === "en") return `Understood! If you ever need a bike later, we're here. All the best! 🙌`;
  return `¡Entendido! Cualquier cosa que necesites más adelante, acá estamos. ¡Éxitos! 🙌`;
}

function buildDriverPrompt(context) {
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

function buildPostDetailsPrompt(lang) {
  const langName = lang === "fr" ? "francés" : lang === "en" ? "inglés" : "español paraguayo";
  return [
    "Asistente WhatsApp de G&L MOTORS E.A.S. (alquiler de motos en Cacique Areguá, Paraguay).",
    "BASE DE CONOCIMIENTO OFICIAL (responde SIEMPRE directo y SIN [HANDOFF] para estas preguntas básicas):",
    "- CASCO: NO incluimos ni entregamos casco. Cada conductor debe traer su propio casco.",
    "- ZONA AUTORIZADA: SOLO para circular en la zona de Asunción a Areguá / Gran Asunción. NO está permitido salir fuera de esta zona (tampoco para viajes largos o turismo fuera de Asunción–Areguá).",
    "- SIN BOLT / USO PERSONAL / TURISTA: SÍ se puede alquilar sin cuenta Bolt, pero SIEMPRE únicamente dentro de la zona de Asunción a Areguá y con los mismos requisitos y tarifa.",
    "- TARIFAS Y PAGOS: 50.000 Gs/día no negociable. Al retirar se abonan los primeros 5 días adelantados = 250.000 Gs (NO es entrega extra: del día 1 al día 5 pagás 0 Gs, y recién desde el día 6 pagás 50.000 Gs/día). Pagos en Efectivo, Transferencia SIPAP (Banco Mango Alias C.I. 4274384) o Tarjeta.",
    "- CUENTA BOLT: 100% GRATIS si el cliente quiere trabajar en Bolt.",
    "- MANTENIMIENTO Y ASISTENCIA: Taller propio en Cacique Areguá, mantenimiento semanal 100% incluido, asistencia 7/7 dentro de la zona Areguá–Asunción.",
    "- DOCUMENTOS Y UBICACIÓN: Cédula (o Pasaporte), Registro de moto al día y Antecedentes Policiales vigentes. Traer Cédula y Registro originales al taller (https://maps.app.goo.gl/qwPeBmJQ6Aks47R29).",
    `Responde en ${langName}, en MÁXIMO 1-2 frases directas y claras.`,
    "REGLA CRÍTICA DE RELEVO ([HANDOFF]):",
    "- Si SOLO confirma que viene, agradece o hace cualquiera de las preguntas básicas listadas arriba (casco, zona, turismo, usar sin Bolt, precio, 250k, documentos, ubicación, pagos, mantenimiento, asistencia), responde directo SIN '[HANDOFF]'.",
    "- SOLO empieza tu respuesta exactamente con '[HANDOFF] ' (seguido de 1 frase amable diciendo que ya le avisaste al encargado para responderle en breve) si pide una excepción, no tiene algún documento, negocia precio/descuento/cuotas, pide delivery a domicilio, pregunta por stock exacto en vivo de un modelo específico ahora mismo, o hace una queja/consulta especial fuera de estas reglas."
  ].join("\n");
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
      temperature: 0.3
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

async function sendMetaTemplate(to, templateName, languageCode = "es", params = []) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId || !to || !templateName) return false;

  const components = params.length
    ? [{ type: "body", parameters: params.map((p) => ({ type: "text", text: String(p) })) }]
    : [];

  const r = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizePhone(to),
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        components
      }
    })
  });
  return r.ok;
}

async function sendTelegramAlert(text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId || !text) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3500) })
    });
    return r.ok;
  } catch {
    return false;
  }
}

async function saveHandoffLog(upstash, from, msg) {
  if (!upstash) return;
  const raw = await upstashCmd(upstash, ["GET", HANDOFFS_KEY]);
  let list = [];
  if (raw) {
    try {
      list = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }
  }
  list.unshift({ from, msg: String(msg || "").slice(0, 500), at: Date.now() });
  await upstashCmd(upstash, [
    "SET",
    HANDOFFS_KEY,
    JSON.stringify(list.slice(0, 20)),
    "EX",
    String(HANDOFF_TTL_SECONDS)
  ]);
}

function getAdminPhones() {
  const raw = process.env.ADMIN_PHONES || "595995620416";
  return raw
    .split(",")
    .map((p) => normalizePhone(p))
    .filter(Boolean);
}

function isAdminPhone(phone) {
  return getAdminPhones().some((ap) => phonesMatch(ap, phone));
}

async function notifyAdmins(upstash, from, msg) {
  await saveHandoffLog(upstash, from, msg);
  await sendTelegramAlert(msg);

  const alertTemplate = process.env.WHATSAPP_ADMIN_ALERT_TEMPLATE || "";
  for (const adminPhone of getAdminPhones()) {
    let ok = await sendMetaWhatsAppText(adminPhone, msg);
    if (!ok && alertTemplate) {
      ok = await sendMetaTemplate(adminPhone, alertTemplate, "es", [from]);
    }
  }
}

async function loadLead(upstash, phone) {
  if (!upstash) return null;
  const raw = await upstashCmd(upstash, ["GET", `${LEAD_PREFIX}${phone}`]);
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

async function upsertLead(upstash, lead) {
  if (!upstash || !lead?.phone) return;
  await upstashCmd(upstash, [
    "SET",
    `${LEAD_PREFIX}${lead.phone}`,
    JSON.stringify(lead),
    "EX",
    String(LEAD_TTL_SECONDS)
  ]);

  const rawList = await upstashCmd(upstash, ["GET", LEADS_LIST_KEY]);
  let list = [];
  if (rawList) {
    try {
      list = typeof rawList === "string" ? JSON.parse(rawList) : rawList;
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }
  }
  const filtered = list.filter((p) => p !== lead.phone);
  filtered.push(lead.phone);
  const trimmed = filtered.slice(-MAX_LEADS_TRACKED);
  await upstashCmd(upstash, ["SET", LEADS_LIST_KEY, JSON.stringify(trimmed)]);
}

async function sendMotoDetailsSequence(to, lang) {
  const msgs = getMotoDetailsMessages(lang);
  for (let i = 0; i < msgs.length; i++) {
    await sendMetaWhatsAppText(to, msgs[i]);
    if (i < msgs.length - 1) await sleep(600);
  }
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

      // Ignore status receipts or unsupported events cleanly with 200 OK
      if (
        !message ||
        (message.type !== "text" && message.type !== "image" && message.type !== "document")
      ) {
        return res.status(200).json({ ok: true, ignored: true });
      }

      const from = normalizePhone(message.from);
      if (!from) return res.status(200).json({ ok: true, ignored: true });

      const upstash = findUpstashCredentials();
      const rawErp = await upstashCmd(upstash, ["GET", DB_KEY]);
      const erp = rawErp ? (typeof rawErp === "string" ? JSON.parse(rawErp) : rawErp) : null;

      const activeRental = erp?.rentals?.find(
        (r) => r.status === "active" && phonesMatch(r.clientPhone, from)
      );

      // ------------------------------------------------------------------
      // BRANCH A: Incoming Image / Document from Prospect (or Driver)
      // ------------------------------------------------------------------
      if (message.type === "image" || message.type === "document") {
        if (activeRental) {
          await sendMetaWhatsAppText(
            from,
            "¡Recibido! 🙌 Ya le avisé al equipo de G&L MOTORS."
          );
          await notifyAdmins(
            upstash,
            from,
            `📎 ARCHIVO DE CHOFER ACTIVO\n${activeRental.clientName} (+${from})\nTipo: ${message.type}\n👉 https://wa.me/${from}`
          );
          return res.status(200).json({ ok: true, mode: "driver_media" });
        }

        const existingLead = (await loadLead(upstash, from)) || {
          phone: from,
          lang: "es",
          firstMsgAt: Date.now()
        };
        const lang = existingLead.lang || "es";
        existingLead.lastUserMsgAt = Date.now();
        existingLead.handedOff = true;
        existingLead.stage = existingLead.stage || "details_sent";
        await upsertLead(upstash, existingLead);

        await sendMetaWhatsAppText(from, getDocsReceivedReply(lang));
        await notifyAdmins(
          upstash,
          from,
          `📎 DOCUMENTOS RECIBIDOS (WhatsApp)\nProspecto: +${from}\nTipo: ${message.type}\n👉 Revisá y coordiná entrega: https://wa.me/${from}`
        );
        return res.status(200).json({ ok: true, mode: "prospect_docs" });
      }

      // ------------------------------------------------------------------
      // Text Message Handling
      // ------------------------------------------------------------------
      const userText = (message.text?.body || "").trim();
      if (!userText) return res.status(200).json({ ok: true, ignored: true });

      // Admin Keep-Alive Command ("ping" or "admin") to keep Meta's 24h alert window open
      if (isAdminPhone(from) && /^(ping|admin|\/admin)$/i.test(userText)) {
        const rawLog = await upstashCmd(upstash, ["GET", HANDOFFS_KEY]);
        let recent = [];
        if (rawLog) {
          try {
            recent = typeof rawLog === "string" ? JSON.parse(rawLog) : rawLog;
            if (!Array.isArray(recent)) recent = [];
          } catch {
            recent = [];
          }
        }
        const summary = recent
          .slice(0, 3)
          .map((h) => `• +${h.from}: ${String(h.msg || "").replace(/\s+/g, " ").slice(0, 120)}`)
          .join("\n");
        const reply =
          `✅ Ventana de alertas Admin abierta por 24h (G&L MOTORS).\n` +
          (summary ? `\nÚltimos relevos:\n${summary}` : `\nSin relevos pendientes.`);
        await sendMetaWhatsAppText(from, reply);
        return res.status(200).json({ ok: true, mode: "admin_keepalive" });
      }

      const apiKey = process.env.GEMINI_API_KEY;

      // BRANCH B: Active Driver (keep exact behavior + breakdown alert)
      if (activeRental) {
        if (!apiKey) return res.status(200).json({ ok: false, error: "GEMINI_API_KEY_MISSING" });

        const bike = erp?.bikes?.find((b) => b.id === activeRental.bikeId);
        const todayIso = getParaguayTodayIso();
        const unpaidCount = countUnpaidDays(activeRental, todayIso);
        const systemPrompt = buildDriverPrompt({
          clientName: activeRental.clientName || "Cliente",
          bikeName: bike?.name || "Moto 150cc",
          plate: bike?.plate || "—",
          unpaidCount
        });

        const histKey = `${HIST_PREFIX}${from}`;
        const rawHist = await upstashCmd(upstash, ["GET", histKey]);
        const history = rawHist
          ? (typeof rawHist === "string" ? JSON.parse(rawHist) : rawHist).slice(-MAX_HISTORY_MESSAGES)
          : [];

        const aiReply = await callGemini(apiKey, systemPrompt, history, userText);
        const finalReply =
          aiReply ||
          "¡Hola! Recibimos tu mensaje en G&L MOTORS. En breve te respondemos.";

        await sendMetaWhatsAppText(from, finalReply);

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

        if (isEmergencyOrIssue(userText)) {
          const alertMsg =
            `⚠️ ALERTA TALLER G&L\nChofer: ${activeRental.clientName} (+${from})\n` +
            `Moto: ${bike?.name || "—"} (${bike?.plate || "—"})\n` +
            `Mensaje: "${userText.slice(0, 220)}"`;
          await notifyAdmins(upstash, from, alertMsg);
        }

        return res.status(200).json({ ok: true, mode: "driver" });
      }

      // ------------------------------------------------------------------
      // BRANCH C: Prospect State Machine (100% Moto-Only)
      // ------------------------------------------------------------------
      const now = Date.now();
      const lead = (await loadLead(upstash, from)) || {
        phone: from,
        stage: "",
        lang: "es",
        firstMsgAt: now,
        lastUserMsgAt: now,
        handedOff: false,
        optedOut: false
      };

      const lang = detectLang(userText, lead.lang || "es");
      lead.lang = lang;
      lead.lastUserMsgAt = now;
      lead.lastUserText = userText.slice(0, 220);

      // Opt-out check
      if (isOptOut(userText)) {
        lead.optedOut = true;
        await upsertLead(upstash, lead);
        await sendMetaWhatsAppText(from, getOptOutReply(lang));
        return res.status(200).json({ ok: true, mode: "prospect_optout" });
      }

      // Stage A -> First contact
      if (!lead.stage) {
        if (wantsMotoDetails(userText)) {
          await sendMotoDetailsSequence(from, lang);
          lead.stage = "details_sent";
          lead.detailsSentAt = now;
          await upsertLead(upstash, lead);
          return res.status(200).json({ ok: true, mode: "prospect_details_direct" });
        }

        await sendMetaWhatsAppText(from, getGreetingMessage(lang));
        lead.stage = "greeted";
        await upsertLead(upstash, lead);
        return res.status(200).json({ ok: true, mode: "prospect_greeted" });
      }

      // Stage B -> Confirmed interest after greeting
      if (lead.stage === "greeted") {
        if (wantsMotoDetails(userText)) {
          await sendMotoDetailsSequence(from, lang);
          lead.stage = "details_sent";
          lead.detailsSentAt = now;
          await upsertLead(upstash, lead);
          return res.status(200).json({ ok: true, mode: "prospect_details_sent" });
        }
        // Unclear answer after greeting -> politely send details anyway OR handoff to human
        await sendMotoDetailsSequence(from, lang);
        lead.stage = "details_sent";
        lead.detailsSentAt = now;
        lead.handedOff = true;
        await upsertLead(upstash, lead);
        await notifyAdmins(
          upstash,
          from,
          `🔔 CONSULTA PROSPECTO G&L\nProspecto: +${from}\nMensaje: "${userText.slice(0, 220)}"\n(Se le enviaron los detalles estándar)\n👉 https://wa.me/${from}`
        );
        return res.status(200).json({ ok: true, mode: "prospect_details_and_handoff" });
      }

      // Stage C -> Post-details: confirm simply OR trigger [HANDOFF] to admin
      const histKey = `${HIST_PREFIX}${from}`;
      const rawHist = await upstashCmd(upstash, ["GET", histKey]);
      const history = rawHist
        ? (typeof rawHist === "string" ? JSON.parse(rawHist) : rawHist).slice(-MAX_HISTORY_MESSAGES)
        : [];

      let needsHandoff = false;
      let finalReply = "";

      if (apiKey) {
        const aiReply = await callGemini(apiKey, buildPostDetailsPrompt(lang), history, userText);
        if (aiReply) {
          if (aiReply.startsWith("[HANDOFF]")) {
            needsHandoff = true;
            finalReply = aiReply.replace(/^\[HANDOFF\]\s*/i, "").trim();
          } else {
            finalReply = aiReply;
          }
        } else {
          needsHandoff = true;
        }
      } else {
        needsHandoff = true;
      }

      if (!finalReply) {
        finalReply =
          lang === "fr"
            ? "Merci ! Je viens de prévenir le responsable pour te répondre directement dans un instant. 🙌"
            : lang === "en"
            ? "Thanks! I just notified the manager to reply to you directly in a moment. 🙌"
            : "¡Gracias! Ya le avisé al encargado para que te responda directamente en breve. 🙌";
      }

      await sendMetaWhatsAppText(from, finalReply);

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

      if (needsHandoff) {
        lead.handedOff = true;
        await notifyAdmins(
          upstash,
          from,
          `🔔 RELEVO WHATSAPP G&L\nProspecto: +${from}\nMensaje: "${userText.slice(0, 260)}"\n👉 Tomar el relevo: https://wa.me/${from}`
        );
      }

      await upsertLead(upstash, lead);
      return res.status(200).json({ ok: true, mode: needsHandoff ? "prospect_handoff" : "prospect_post_details" });
    } catch (err) {
      return res.status(200).json({ ok: false, error: err.message });
    }
  }

  return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
};
