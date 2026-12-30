/* ==========================================================================
   G&L MOTORS E.A.S. — Daily Automated WhatsApp Control, J+2 GPS Alerts
   & Automated Prospect Follow-Ups (24h inside free window + 48h special offer)
   0 Gemini tokens used • Runs automatically via Vercel Cron or Admin button
   ========================================================================== */

const DB_KEY = "glmotors_erp_state_v1";
const LEAD_PREFIX = "glmotors_wa_lead_";
const LEADS_LIST_KEY = "glmotors_wa_leads_list";
const LEAD_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const DAILY_RATE = 50000;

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

function formatGs(amount) {
  const abs = Math.abs(Math.round(amount || 0))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `₲ ${abs}`;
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

function getAdminPhones() {
  const raw = process.env.ADMIN_PHONES || "595995620416";
  return raw
    .split(",")
    .map((p) => normalizePhone(p))
    .filter(Boolean);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  // Auth: Vercel Cron OR Admin Password
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers["authorization"] || "";
  const isVercelCron =
    Boolean(req.headers["x-vercel-cron"]) ||
    (cronSecret && authHeader === `Bearer ${cronSecret}`);
  const expectedAdmin = process.env.ADMIN_PASSWORD || "BigLuck";
  const isAdmin = req.headers["x-admin-pass"] === expectedAdmin;

  if (!isVercelCron && !isAdmin) {
    return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  }

  const metaConfigured = Boolean(
    process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
  if (!metaConfigured) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error: "META_WHATSAPP_NOT_CONFIGURED",
      message: "Add WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Vercel Environment Variables."
    });
  }

  const upstash = findUpstashCredentials();
  if (!upstash) {
    return res.status(503).json({ ok: false, configured: false, error: "CLOUD_DB_NOT_CONNECTED" });
  }

  try {
    const raw = await upstashCmd(upstash, ["GET", DB_KEY]);
    const erp = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null;

    const todayIso = getParaguayTodayIso();
    const allRentals = Array.isArray(erp?.rentals) ? erp.rentals : [];
    const activeRentals = allRentals.filter((r) => r.status === "active");
    const adminPhones = getAdminPhones();
    const checkinTemplate = process.env.WHATSAPP_TEMPLATE_CHECKIN || "";

    let sentDrivers = 0;
    let sentAdminAlerts = 0;
    const gpsAlerts = [];

    // ------------------------------------------------------------------
    // 1) Active Drivers Daily Check & J+2 GPS Shutoff Alerts
    // ------------------------------------------------------------------
    for (const rental of activeRentals) {
      const bike = erp?.bikes?.find((b) => b.id === rental.bikeId);
      const bikeName = bike?.name || "Moto 150cc";
      const plate = bike?.plate || "—";
      const gpsId = bike?.gpsId || "GPS";
      const unpaidCount = countUnpaidDays(rental, todayIso);
      const driverPhone = normalizePhone(rental.clientPhone);

      if (unpaidCount >= 2) {
        const debt = unpaidCount * DAILY_RATE;
        gpsAlerts.push({
          client: rental.clientName,
          phone: driverPhone,
          bike: bikeName,
          plate,
          gpsId,
          unpaidCount,
          debt
        });

        if (driverPhone) {
          const warnMsg =
            `⚠️ *G&L MOTORS — Aviso Urgente*\n` +
            `Hola ${rental.clientName}, registrás *${unpaidCount} días impagos* (${formatGs(debt)}) por la moto ${bikeName}.\n` +
            `Regularizá hoy (Efectivo o SIPAP Banco Mango Alias C.I. 4274384) para evitar el *bloqueo remoto por GPS*.`;
          const ok = await sendMetaWhatsAppText(driverPhone, warnMsg);
          if (ok) sentDrivers++;
        }
      } else if (driverPhone) {
        let ok = false;
        if (checkinTemplate) {
          ok = await sendMetaTemplate(driverPhone, checkinTemplate, "es", [
            rental.clientName,
            bikeName
          ]);
        } else {
          const msg =
            `🏍️ *Control Diario G&L MOTORS*\n` +
            `Hola ${rental.clientName}, ¿cómo estás hoy?\n` +
            `1️⃣ ¿Cómo está la ${bikeName}? (OK / Algún detalle)\n` +
            `2️⃣ Recordatorio del pago diario: *${formatGs(DAILY_RATE)}* (Efectivo o SIPAP Alias C.I. 4274384).`;
          ok = await sendMetaWhatsAppText(driverPhone, msg);
        }
        if (ok) sentDrivers++;
      }
    }

    if (gpsAlerts.length > 0) {
      const lines = gpsAlerts.map(
        (a) =>
          `• *${a.client}* (+${a.phone}) — ${a.bike} [${a.plate} / ${a.gpsId}] : *${a.unpaidCount} impagos* (${formatGs(a.debt)})`
      );
      const adminMsg =
        `🚨 *ALERTA COUPURE GPS — G&L MOTORS (${todayIso})*\n\n` +
        `Clientes con 2+ días impagos (cortar moto vía app GPS):\n` +
        lines.join("\n");

      for (const adminPhone of adminPhones) {
        const ok = await sendMetaWhatsAppText(adminPhone, adminMsg);
        if (ok) sentAdminAlerts++;
      }
    }

    // ------------------------------------------------------------------
    // 2) Prospect Follow-Ups (24h free window + 48h special offer)
    // ------------------------------------------------------------------
    let sentFup24 = 0;
    let sentFup48 = 0;
    let fup48AdminNotified = 0;

    const rawList = await upstashCmd(upstash, ["GET", LEADS_LIST_KEY]);
    let leadPhones = [];
    if (rawList) {
      try {
        leadPhones = typeof rawList === "string" ? JSON.parse(rawList) : rawList;
        if (!Array.isArray(leadPhones)) leadPhones = [];
      } catch {
        leadPhones = [];
      }
    }

    const fup48Template = process.env.WHATSAPP_FUP48_TEMPLATE || "";
    const now = Date.now();
    const keptPhones = [];

    for (const phone of leadPhones) {
      const isAlreadyClient = allRentals.some((r) => phonesMatch(r.clientPhone, phone));
      if (isAlreadyClient) continue;

      const rawLead = await upstashCmd(upstash, ["GET", `${LEAD_PREFIX}${phone}`]);
      if (!rawLead) continue;

      let lead = null;
      try {
        lead = typeof rawLead === "string" ? JSON.parse(rawLead) : rawLead;
      } catch {
        continue;
      }
      if (!lead) continue;

      const lastMsgAt = Number(lead.lastUserMsgAt || lead.firstMsgAt || 0);
      const hoursSilent = lastMsgAt ? (now - lastMsgAt) / 3600000 : 0;

      // Prune stale leads older than 7 days
      if (hoursSilent > 168) continue;
      keptPhones.push(phone);

      if (lead.optedOut) continue;

      // FUP #1 — Inside Meta's FREE 24h window (18h..23.5h)
      if (!lead.fup1SentAt && hoursSilent >= 18 && hoursSilent < 23.5) {
        const fup1Msg =
          `¡Hola! 👋 Te aviso que tenemos una moto disponible *ahora mismo* con creación de cuenta Bolt *100% GRATIS* 🏍️⚡\n` +
          `¿Querés aprovechar y venir a retirarla hoy?`;
        const ok = await sendMetaWhatsAppText(phone, fup1Msg);
        if (ok) {
          lead.fup1SentAt = now;
          sentFup24++;
          await upstashCmd(upstash, [
            "SET",
            `${LEAD_PREFIX}${phone}`,
            JSON.stringify(lead),
            "EX",
            String(LEAD_TTL_SECONDS)
          ]);
        }
        continue;
      }

      // FUP #2 — 48h Special Offer (44h..120h) — No 5 days upfront!
      if (!lead.fup2SentAt && hoursSilent >= 44 && hoursSilent <= 120) {
        const fup2Msg =
          `🔥 *OFERTA ESPECIAL G&L MOTORS* 🏍️\n` +
          `Solo por hoy podés alquilar tu moto *SIN tener que pagar los 5 días adelantados* (arrancás pagando solo el día: 50.000 Gs + cuenta Bolt GRATIS).\n` +
          `¿Querés que te la reservemos para hoy?`;

        let sent = false;
        if (fup48Template) {
          sent = await sendMetaTemplate(phone, fup48Template, "es");
        } else {
          sent = await sendMetaWhatsAppText(phone, fup2Msg);
        }

        if (sent) {
          sentFup48++;
        } else {
          // Outside 24h window without an approved template -> notify admins with 1-tap wa.me link
          const adminAlert =
            `🔁 *FUP 48h PENDIENTE (Oferta sin 5 días)*\n` +
            `Prospecto: +${phone}\n` +
            `Meta cerró la ventana de 24h. Enviá la promo con 1 clic:\n` +
            `👉 https://wa.me/${phone}?text=${encodeURIComponent(fup2Msg)}`;
          for (const adminPhone of adminPhones) {
            const ok = await sendMetaWhatsAppText(adminPhone, adminAlert);
            if (ok) fup48AdminNotified++;
          }
        }

        lead.fup2SentAt = now;
        await upstashCmd(upstash, [
          "SET",
          `${LEAD_PREFIX}${phone}`,
          JSON.stringify(lead),
          "EX",
          String(LEAD_TTL_SECONDS)
        ]);
      }
    }

    await upstashCmd(upstash, ["SET", LEADS_LIST_KEY, JSON.stringify(keptPhones)]);

    return res.status(200).json({
      ok: true,
      configured: true,
      date: todayIso,
      activeRentals: activeRentals.length,
      gpsAlerts: gpsAlerts.length,
      sentDrivers,
      sentAdminAlerts,
      trackedLeads: keptPhones.length,
      sentFup24,
      sentFup48,
      fup48AdminNotified
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
