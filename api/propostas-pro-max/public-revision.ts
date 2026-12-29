function proposalRevisionKey(rows: Array<{code:number;promax_revision?:number|null}>) {
  if (!rows.some(r => Number(r.promax_revision || 0) > 0)) return "0";
  return [...rows].sort((a,b) => a.code-b.code)
    .map(r => String(r.code) + ":" + String(r.promax_revision || 0)).join(",");
}

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Método inválido." });
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return res.status(503).json({ error: "Serviço indisponível." });
  const { slug, pin } = req.body || {};
  if (typeof slug !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(slug) || typeof pin !== "string" || !/^\d{4}$/.test(pin))
    return res.status(400).json({ error: "Acesso inválido." });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: share, error } = await db.from("proposal_pro_max_shares")
      .select("access_pin,expires_at,simulation_codes").eq("public_slug",slug).maybeSingle();
    if (error) throw error;
    const digest = (v:string) => createHmac("sha256",key).update(v).digest();
    const valid = share && timingSafeEqual(digest(pin),digest(String(share.access_pin)))
      && (!share.expires_at || new Date(share.expires_at).getTime() > Date.now());
    if (!valid) {
      const ip = String(req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
      const hash = createHmac("sha256",key).update(slug + "|" + ip).digest("hex");
      const attempt = await db.rpc("promax_decision_allow_attempt",{p_key:hash});
      return res.status(attempt.error || !attempt.data ? 429 : 403).json({ error: "Acesso inválido ou expirado." });
    }
    const { data: rows, error: rowsError } = await db.from("sim_simulations")
      .select("code,promax_revision").in("code",share.simulation_codes || []);
    if (rowsError) throw rowsError;
    return res.status(200).json({ revisionKey: proposalRevisionKey(rows || []) });
  } catch { return res.status(500).json({ error: "Não foi possível consultar a versão." }); }
}
