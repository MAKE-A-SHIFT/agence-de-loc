/* ==========================================================================
   G&L MOTORS E.A.S. — Official Meta Messenger Redirect Bot
   Zero Gemini tokens • Zero off-script risk • Always 200 OK to Meta
   Greets visitors on the G&L Motors Facebook Page and redirects them directly
   to WhatsApp (+595 985 887 271) with a pre-filled link to launch the flow.
   ========================================================================== */

const WA_NUMBER = "595985887271";

function detectLang(text) {
  const s = String(text || "").toLowerCase();
  if (/\b(bonjour|salut|bonsoir|louer|moto|prix|disponible|merci|oui)\b/.test(s)) return "fr";
  if (/\b(hello|hi|hey|rent|motorcycle|bike|price|available|thanks|yes)\b/.test(s)) return "en";
  return "es";
}

function buildRedirectMessage(lang) {
  if (lang === "fr") {
    const waUrl = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent("Bonjour ! Je veux louer une moto")}`;
    return (
      `Bonjour ! 👋 Merci d'avoir écrit à *G&L MOTORS*.\n` +
      `Pour t'envoyer tous les détails (documents, conditions, localisation et compte Bolt offert), écris-moi directement sur WhatsApp 👇\n\n` +
      `👉 ${waUrl}\n` +
      `(+595 985 887 271)`
    );
  }
  if (lang === "en") {
    const waUrl = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent("Hi! I want to rent a motorcycle")}`;
    return (
      `Hi! 👋 Thanks for messaging *G&L MOTORS*.\n` +
      `To receive all details (requirements, pricing, location & FREE Bolt account), message me directly on WhatsApp 👇\n\n` +
      `👉 ${waUrl}\n` +
      `(+595 985 887 271)`
    );
  }
  const waUrl = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent("Hola! Quiero alquilar una moto")}`;
  return (
    `¡Hola! 👋 Gracias por escribir a *G&L MOTORS*.\n` +
    `Para pasarte todos los detalles al instante (documentos, condiciones, ubicación y cuenta Bolt GRATIS), escribime directo por WhatsApp 👇\n\n` +
    `👉 ${waUrl}\n` +
    `(+595 985 887 271)`
  );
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

      const pageToken =
        process.env.MESSENGER_PAGE_ACCESS_TOKEN ||
        process.env.FACEBOOK_PAGE_TOKEN ||
        "";

      if (!pageToken) {
        return res.status(200).json({ ok: false, error: "MESSENGER_PAGE_ACCESS_TOKEN_MISSING" });
      }

      let handled = 0;
      for (const entry of body.entry || []) {
        for (const event of entry.messaging || []) {
          // Ignore echoes, read/delivery receipts, postbacks without message
          if (!event?.message || event.message.is_echo) continue;
          const psid = String(event.sender?.id || "").trim();
          if (!psid) continue;

          const userText = String(event.message.text || "");
          const lang = detectLang(userText);
          const reply = buildRedirectMessage(lang);
          await sendMessengerReply(psid, reply, pageToken);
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
