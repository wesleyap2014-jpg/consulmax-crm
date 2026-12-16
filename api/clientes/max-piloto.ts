import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { manage, maintain } from "../../server/maxPilot.js";
const db = createClient(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (
    req.method === "GET" &&
    process.env.CRON_SECRET &&
    req.headers.authorization === "Bearer " + process.env.CRON_SECRET
  ) {
    await maintain(db);
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") return res.status(405).end();
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return res.status(401).end();
  const { data } = await db.auth.getUser(header.slice(7));
  if (!data.user) return res.status(401).end();
  try {
    return res.status(200).json(await manage(db, data.user.id, req.body));
  } catch (e: any) {
    return res.status(400).json({
      error: e instanceof Error ? e.message : "Falha ao consultar o piloto.",
    });
  }
}
