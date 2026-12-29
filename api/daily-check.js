/* ==========================================================================
   G&L MOTORS E.A.S. — Daily Automated WhatsApp Control & J+2 GPS Alert Cron
   0 Gemini tokens used • Runs automatically via Vercel Cron or Admin button
   ========================================================================== */

const DB_KEY = "glmotors_erp_state_v1";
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

function normalizePhone(raw) {
  return String(raw || "").replace(/\D/g, "");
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
  const isVercelCron = Boolean(req.headers["x-vercel-cron"]) || (cronSecret && authHeader === `Bearer ${cronSecret}`);
  const expectedAdmin = process.env.ADMIN_PASSWORD || "BigLuck";
  const isAdmin = req.headers["x-admin-pass"] === expectedAdmin;

  if (!isVercelCron && !isAdmin) {
    return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  }

  const metaConfigured = Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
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
    const dbRes = await fetch(upstash.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(["GET", DB_KEY])
    });
    if (!dbRes.ok) {
      return res.status(502).json({ ok: false, error: "UPSTASH_READ_ERROR" });
    }
    const dbPayload = await dbRes.json();
    const raw = dbPayload?.result;
    const erp = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null;

    if (!erp || !Array.isArray(erp.rentals)) {
      return res.status(200).json({ ok: true, configured: true, sentDrivers: 0, sentAdminAlerts: 0, date: getParaguayTodayIso() });
    }

    const todayIso = getParaguayTodayIso();
    const activeRentals = erp.rentals.filter((r) => r.status === "active");
    const adminPhones = getAdminPhones();
    const checkinTemplate = process.env.WHATSAPP_TEMPLATE_CHECKIN || "";

    let sentDrivers = 0;
    let sentAdminAlerts = 0;
    const gpsAlerts = [];

    for (const rental of activeRentals) {
      const bike = erp.bikes?.find((b) => b.id === rental.bikeId);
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

    // Send private urgent J+2 summary to admins (Meta Official API cannot post to groups)
    if (gpsAlerts.length > 0) {
      const lines = gpsAlerts.map(
        (a) => `• *${a.client}* (+${a.phone}) — ${a.bike} [${a.plate} / ${a.gpsId}] : *${a.unpaidCount} impagos* (${formatGs(a.debt)})`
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

    return res.status(200).json({
      ok: true,
      configured: true,
      date: todayIso,
      activeRentals: activeRentals.length,
      gpsAlerts: gpsAlerts.length,
      sentDrivers,
      sentAdminAlerts
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
