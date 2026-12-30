/* ==========================================================================
   G&L MOTORS E.A.S. — Gemini Vision OCR Auto-Fill API (/api/ocr)
   Extracts structured fields from Paraguayan invoices (RG 90) and Cédulas.
   Zero npm dependencies • Uses GEMINI_API_KEY env var • Protected by ADMIN_PASSWORD
   ========================================================================== */

const MAX_DATA_URL_LENGTH = 3_500_000;
const DATA_URL_RE = /^data:([^;]+);base64,(.+)$/;

function buildPrompt(mode) {
  if (mode === "id_card") {
    return [
      "Analiza esta imagen de una Cédula de Identidad paraguaya, pasaporte o registro de conducir.",
      "Devuelve SOLO un objeto JSON válido con exactamente estas claves:",
      '{ "fullName": "", "ciNumber": "", "address": "" }',
      "Reglas:",
      "- fullName: Nombre completo en formato natural (Nombres Apellidos).",
      "- ciNumber: Número de documento / C.I. (tal como aparece o sin espacios extras).",
      "- address: Dirección si es visible en el documento, o cadena vacía si no figura.",
      "- Si un campo no es legible, usa cadena vacía \"\".",
      "- No agregues explicaciones ni bloques markdown."
    ].join("\n");
  }

  return [
    "Analiza esta factura, boleta o comprobante de Paraguay (DNIT / SET / RG 90 / e-Kuatia / ticket).",
    "Devuelve SOLO un objeto JSON válido con exactamente estas claves:",
    '{ "supplierName": "", "supplierRuc": "", "invoiceNumber": "", "timbrado": "", "date": "", "totalAmount": 0, "iva10": 0, "description": "", "category": "Repuesto", "paymentMethod": "cash" }',
    "Reglas:",
    "- supplierName: Nombre o razón social del proveedor.",
    "- supplierRuc: RUC del proveedor (ej: 80012345-6).",
    "- invoiceNumber: Número de factura (ej: 001-001-0001234).",
    "- timbrado: Número de timbrado (8 dígitos normalmente).",
    "- date: Fecha de emisión en formato YYYY-MM-DD (vacío si no legible).",
    "- totalAmount: Monto total en Guaraníes como número entero sin puntos ni comas (0 si no legible).",
    "- iva10: Monto IVA 10% incluido en Guaraníes como número entero (si no figura explícito, calcula Math.round(totalAmount / 11)).",
    "- description: Resumen breve en español (máx 6 palabras) de los ítems o concepto.",
    '- category: Exactamente una de: "Repuesto", "Alquiler", "Taller", "GPS / Seguro", "Otro".',
    '- paymentMethod: "transferencia" si menciona transferencia/SIPAP/banco/tarjeta/QR, sino "cash".',
    "- Si un campo no es legible, usa \"\" para texto o 0 para números.",
    "- No agregues explicaciones ni bloques markdown."
  ].join("\n");
}

function parseJsonSafe(rawText) {
  if (!rawText) return null;
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }

  const expectedPassword = process.env.ADMIN_PASSWORD || "BigLuck";
  const providedPassword = req.headers["x-admin-pass"] || "";
  if (providedPassword !== expectedPassword) {
    return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      ok: false,
      error: "GEMINI_NOT_CONFIGURED",
      message: "Add GEMINI_API_KEY in Vercel Environment Variables to enable AI auto-fill."
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const mode = body.mode === "id_card" ? "id_card" : body.mode === "invoice" ? "invoice" : "";
    const dataUrl = String(body.dataUrl || "");

    if (!mode) {
      return res.status(400).json({ ok: false, error: "INVALID_MODE" });
    }
    if (!dataUrl) {
      return res.status(400).json({ ok: false, error: "MISSING_DATA_URL" });
    }
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      return res.status(413).json({ ok: false, error: "IMAGE_TOO_LARGE" });
    }

    const match = DATA_URL_RE.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, error: "INVALID_DATA_URL" });
    }
    const mimeType = match[1];
    const base64Data = match[2];

    const prompt = buildPrompt(mode);
    const models = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
    const payload = {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 350,
        responseMimeType: "application/json"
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
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const extracted = parseJsonSafe(rawText);
      if (extracted && typeof extracted === "object") {
        return res.status(200).json({ ok: true, mode, model, extracted });
      }
    }

    return res.status(502).json({ ok: false, error: "OCR_FAILED" });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "SERVER_ERROR", detail: err.message });
  }
};
