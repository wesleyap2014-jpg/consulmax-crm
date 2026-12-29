import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Método inválido." });
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  const token = String(req.headers.authorization || "").match(/^Bearer (.+)$/)?.[1];
  if (!url || !anon || !service) return res.status(503).json({ error: "Serviço indisponível." });
  if (!token) return res.status(401).json({ error: "Sessão inválida." });
  const codes: number[] = Array.isArray(req.body?.codes)
    ? [...new Set<number>(req.body.codes.filter((n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0))].slice(0,100)
    : [];
  if (!codes.length) return res.status(200).json({});
  try {
    const userDb = createClient(url, anon, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await userDb.auth.getUser(token);
    if (authError || !auth.user) return res.status(401).json({ error: "Sessão inválida." });
    const { data: visible, error: visibleError } = await userDb.from("sim_simulations").select("code").in("code",codes);
    if (visibleError) throw visibleError;
    const allowed = new Set((visible || []).map(r => Number(r.code)));
    if (!allowed.size) return res.status(200).json({});
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: shares, error: shareError } = await db.from("proposal_pro_max_shares")
      .select("id,simulation_codes").overlaps("simulation_codes", [...allowed]);
    if (shareError) throw shareError;
    if (!shares?.length) return res.status(200).json({});
    const { data: decisions, error: decisionError } = await db.from("promax_decision_notifications")
      .select("share_id,scope_key,simulation_code,decision,created_at").in("share_id",shares.map(s => s.id))
      .order("created_at",{ascending:false}).limit(2000);
    if (decisionError) throw decisionError;
    const byShare = new Map(shares.map(s => [s.id, (s.simulation_codes || []).map(Number) as number[]]));
    const result: Record<number, {decision:string;created_at:string}> = {};
    for (const d of decisions || []) {
      const targets = d.scope_key === "group" ? byShare.get(d.share_id) || [] : [Number(d.simulation_code || d.scope_key)];
      for (const n of targets) if (allowed.has(n) && !result[n]) result[n] = { decision:d.decision, created_at:d.created_at };
    }
    return res.status(200).json(result);
  } catch { return res.status(500).json({ error: "Não foi possível consultar os status." }); }
}
