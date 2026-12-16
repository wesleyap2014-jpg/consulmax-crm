import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { runCustomerSuccessAutomation } from "../../server/maxAutomation.js";
import { maintainAutomated } from "../../server/maxPilot.js";

const db = createClient(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET" && req.method !== "POST")
    return res.status(405).end();
  const expected = process.env.CRON_SECRET;
  const authorization = String(req.headers.authorization || "");
  if (expected && authorization !== `Bearer ${expected}`)
    return res.status(401).json({ ok: false, error: "Não autorizado." });
  try {
    const automation = await runCustomerSuccessAutomation(db);
    await maintainAutomated(db);
    return res.status(200).json(automation);
  } catch (error: any) {
    console.error("CUSTOMER_SUCCESS_AUTOMATION_ERROR", error);
    return res.status(500).json({
      ok: false,
      error: error?.message || "Falha na automação do Sucesso do Cliente.",
    });
  }
}
