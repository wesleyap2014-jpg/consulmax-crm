function proposalRevisionKey(rows: Array<{code:number;promax_revision?:number|null}>) {
  if (!rows.some(r => Number(r.promax_revision || 0) > 0)) return "0";
  return [...rows].sort((a,b) => a.code-b.code)
    .map(r => String(r.code) + ":" + String(r.promax_revision || 0)).join(",");
}

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

const names: Record<string, string> = {
  approved: "promax_proposta_aprovada",
  declined_yes: "promax_proposta_ajuste_apos_recusa",
  declined_no: "promax_proposta_recusada"
};
const digits = (value: unknown) => String(value || "").replace(/\D/g, "");
const brazilPhone = (value: unknown) => {
  const n = digits(value);
  return n.length === 10 || n.length === 11 ? "55" + n : n.startsWith("55") && (n.length === 12 || n.length === 13) ? n : "";
};
const reply = (res: VercelResponse, status: number, data: object) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(data);
};

async function notifyMeta(phone: string, template: string, client: string, code: string) {
  const token = process.env.META_WHATSAPP_TOKEN || process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId || !phone) return "not_configured";
  try {
    const response = await fetch("https://graph.facebook.com/" + (process.env.META_GRAPH_VERSION || "v21.0") + "/" + phoneId + "/messages", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: phone, type: "template",
        template: { name: template, language: { code: "pt_BR" }, components: [
          { type: "body", parameters: [{ type: "text", text: client.slice(0, 100) }, { type: "text", text: code }] }
        ] }
      }),
      signal: AbortSignal.timeout(12000)
    });
    return response.ok ? "sent" : "meta_rejected_" + response.status;
  } catch { return "send_failed"; }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return reply(res, 405, { error: "Método inválido." });
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return reply(res, 503, { error: "Serviço indisponível." });
  const { slug, pin, decision, code, reason, revisionKey } = req.body || {};
  if (typeof slug !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(slug) ||
      typeof pin !== "string" || !/^\d{4}$/.test(pin) ||
      !["approved", "adjustment", "declined_yes", "declined_no"].includes(decision) ||
      (code != null && (!Number.isSafeInteger(code) || code <= 0)) ||
      (reason != null && typeof reason !== "string")) return reply(res, 400, { error: "Dados inválidos." });
  const explanation = String(reason || "").trim().slice(0, 1500);
  if (decision.startsWith("declined") && !explanation) return reply(res, 400, { error: "Conte o motivo da recusa." });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const ip = String(req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
    const hash = createHmac("sha256", key).update(slug + "|" + ip).digest("hex");
    const { data: allowed, error: limitError } = await db.rpc("promax_decision_allow_attempt", { p_key: hash });
    if (limitError || !allowed) return reply(res, 429, { error: "Muitas tentativas. Tente novamente em alguns minutos." });
    const { data: share, error } = await db.from("proposal_pro_max_shares")
      .select("id,access_pin,expires_at,simulation_codes,consultant,created_by,view_mode")
      .eq("public_slug", slug).maybeSingle();
    if (error || !share || share.access_pin !== pin || (share.expires_at && new Date(share.expires_at).getTime() <= Date.now()))
      return reply(res, 403, { error: "Acesso inválido ou expirado." });
    const codes: number[] = (share.simulation_codes || []).map(Number);
    if (!codes.length || (code != null && !codes.includes(code)) ||
        (share.view_mode === "individual" && codes.length > 1 && code == null))
      return reply(res, 400, { error: "Proposta inválida." });
    const scope = code != null ? String(code) : "group";
    const targetCodes = code != null ? [code] : codes;
    const { data: sims, error: simError } = await db.from("sim_simulations").select("code,lead_nome,promax_revision").in("code", targetCodes);
    if (simError || !sims?.length) return reply(res, 404, { error: "Proposta não encontrada." });
    const currentRevision = proposalRevisionKey(sims);
    if (String(revisionKey ?? "0") !== currentRevision)
      return reply(res, 409, { error: "A proposta foi atualizada. Aguarde a atualização da tela e confira os novos valores." });
    const client = String(sims[0].lead_nome || "Cliente").slice(0, 100);
    const consultant = share.consultant || {};
    let recipient: any = null;
    const email = String(consultant.vendedor_email || "").trim().toLowerCase();
    const phone = brazilPhone(consultant.vendedor_telefone);
    if (email || phone) {
      const { data: users } = await db.from("users").select("auth_user_id,nome,email,phone,telefone").eq("is_active", true).limit(2000);
      const matches = (users || []).filter(u => u.auth_user_id && ((email && String(u.email || "").toLowerCase() === email) ||
        (phone && [u.phone, u.telefone].some(p => brazilPhone(p) === phone))));
      if (matches.length === 1) recipient = matches[0];
    }
    if (!recipient && share.created_by) {
      const { data } = await db.from("users").select("auth_user_id,nome,email,phone,telefone")
        .eq("auth_user_id", share.created_by).eq("is_active", true).maybeSingle();
      recipient = data;
    }
    if (!recipient?.auth_user_id) return reply(res, 503, { error: "Consultor não localizado. Entre em contato com a Consulmax." });
    const contactPhone = phone || brazilPhone(recipient.telefone) || brazilPhone(recipient.phone);
    if (decision === "adjustment" && !contactPhone) return reply(res, 503, { error: "WhatsApp do consultor indisponível." });
    const { data: inserted, error: insertError } = await db.from("promax_decision_notifications").insert({
      share_id: share.id, scope_key: scope, simulation_code: code ?? (codes.length === 1 ? codes[0] : null),
      recipient_auth_id: recipient.auth_user_id, decision, revision_key: currentRevision, client_name: client, reason: explanation || null,
      meta_status: decision === "adjustment" ? "not_applicable" : "pending"
    }).select("id").single();
    if (insertError && insertError.code !== "23505") return reply(res, 500, { error: "Não foi possível registrar a decisão." });
    if (inserted && names[decision]) {
      const status = await notifyMeta(brazilPhone(recipient.telefone) || brazilPhone(recipient.phone) || phone,
        names[decision], client, targetCodes.join(", "));
      await db.from("promax_decision_notifications").update({ meta_status: status }).eq("id", inserted.id);
    }
    if (decision === "adjustment") {
      const who = String(consultant.vendedor_nome || recipient.nome || "consultor").trim().split(/\s+/)[0];
      const message = "Olá, " + who + "! Analisei a proposta nº " + targetCodes.join(", ") + " e gostaria de conversar sobre alguns ajustes. Podemos falar sobre as possibilidades?";
      return reply(res, 200, { ok: true, whatsapp_url: "https://wa.me/" + contactPhone + "?text=" + encodeURIComponent(message) });
    }
    return reply(res, 200, { ok: true });
  } catch { return reply(res, 500, { error: "Não foi possível registrar a decisão." }); }
}
