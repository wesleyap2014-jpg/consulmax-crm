// Registers the three requested Pró Max notification templates on the production WABA.
// Idempotent: existing templates are never changed.
const templates = [
  { name: "promax_proposta_aprovada", text: "O cliente {{1}} aprovou a proposta nº {{2}}. Entre em contato para orientar sobre a documentação e os próximos passos.", examples: ["Ana Silva", "123456"] },
  { name: "promax_proposta_ajuste_apos_recusa", text: "O cliente {{1}} recusou a proposta nº {{2}}, mas aceitou avaliar uma nova versão. Consulte o motivo no CRM.", examples: ["Ana Silva", "123456"] },
  { name: "promax_proposta_recusada", text: "O cliente {{1}} recusou a proposta nº {{2}} e informou que não deseja continuar neste momento. O motivo está registrado no CRM.", examples: ["Ana Silva", "123456"] }
];

async function run() {
  if (process.env.VERCEL_ENV !== "production") return;
  const token = process.env.META_WHATSAPP_TOKEN || process.env.WHATSAPP_TOKEN;
  const version = process.env.META_GRAPH_VERSION || "v21.0";
  const base = "https://graph.facebook.com/" + version;
  if (!token) throw new Error("Token Meta não configurado");
  async function graph(path, options = {}) {
    const response = await fetch(base + "/" + path, {
      ...options,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...options.headers },
      signal: AbortSignal.timeout(20000)
    });
    const data = await response.json();
    if (!response.ok) throw new Error("Meta HTTP " + response.status + " código " + (data.error?.code || "desconhecido"));
    return data;
  }
  let waba = process.env.META_WHATSAPP_WABA_ID || process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID || process.env.META_WABA_ID || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!waba && process.env.META_WHATSAPP_PHONE_NUMBER_ID) {
    waba = (await graph(process.env.META_WHATSAPP_PHONE_NUMBER_ID + "?fields=whatsapp_business_account")).whatsapp_business_account?.id;
  }
  if (!waba) throw new Error("Conta WhatsApp Business não localizada");
  for (const template of templates) {
    try {
      const existing = await graph(waba + "/message_templates?name=" + encodeURIComponent(template.name) + "&fields=name,language,status,category");
      const found = (existing.data || []).find(item => item.name === template.name && item.language === "pt_BR");
      if (found) {
        console.log("PROMAX_META_TEMPLATE", template.name, "existing", found.status, found.category);
        continue;
      }
      const result = await graph(waba + "/message_templates", {
        method: "POST",
        body: JSON.stringify({
          name: template.name, language: "pt_BR", category: "UTILITY", allow_category_change: false,
          components: [{ type: "BODY", text: template.text, example: { body_text: [template.examples] } }]
        })
      });
      console.log("PROMAX_META_TEMPLATE", template.name, "created", result.status || "submitted", result.category || "UTILITY requested");
    } catch (error) {
      console.warn("PROMAX_META_TEMPLATE", template.name, "failed", String(error.message || "erro").replaceAll(token, "***"));
    }
  }
}

run().catch(error => console.warn("PROMAX_META_SETUP", String(error.message || "erro").replaceAll(process.env.META_WHATSAPP_TOKEN || "__none__", "***")));
