import type { VercelRequest,VercelResponse } from "@vercel/node";
import {createClient} from "@supabase/supabase-js";
import {timingSafeEqual} from "node:crypto";

function authorized(req:VercelRequest){
  const secret=process.env.CRON_SECRET;
  if(!secret)return false;
  const actual=Buffer.from(String(req.headers.authorization||""));
  const expected=Buffer.from("Bearer "+secret);
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
export default async function handler(req:VercelRequest,res:VercelResponse){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET")return res.status(405).json({ok:false});
  if(!authorized(req))return res.status(401).json({ok:false,error:"Não autorizado."});
  const url=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL;
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token=process.env.GITHUB_ACTIONS_TOKEN;
  if(!url||!service||!token)return res.status(503).json({ok:false,error:"Configuração do disparo BB incompleta."});
  const repo=process.env.GITHUB_ACTIONS_REPOSITORY||"wesleyap2014-jpg/consulmax-crm";
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo))return res.status(503).json({ok:false,error:"Repositório inválido."});
  try{
    const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const local=new Date(Date.now()-4*60*60*1000);
    const start=local.toISOString().slice(0,10)+"T04:00:00.000Z";
    const {data:active,error:activeError}=await db.from("robot_sync_jobs").select("id")
      .eq("administradora","bb").in("status",["pending","running"]).limit(1);
    if(activeError)throw activeError;
    if(active?.length)return res.status(200).json({ok:true,skipped:"sincronização BB em andamento"});
    const {data:today,error:todayError}=await db.from("robot_sync_jobs").select("status")
      .eq("administradora","bb").eq("source","cron").eq("mode","full").gte("requested_at",start).limit(2);
    if(todayError)throw todayError;
    if(today?.length)return res.status(200).json({ok:true,skipped:"execução automática já registrada hoje"});
    const response=await fetch("https://api.github.com/repos/"+repo+"/actions/workflows/sync-bb-consorcios.yml/dispatches",{
      method:"POST",
      headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"Content-Type":"application/json","User-Agent":"consulmax-crm","X-GitHub-Api-Version":"2026-03-10"},
      body:JSON.stringify({ref:process.env.GITHUB_ACTIONS_REF||"main",inputs:{mode:"full",automatic:true}}),
      signal:AbortSignal.timeout(20000)
    });
    if(!response.ok){
      console.error("[bb-cron] GitHub recusou disparo",response.status);
      return res.status(502).json({ok:false,error:"GitHub recusou disparo automático",http_status:response.status});
    }
    console.log("[bb-cron] Disparo automático aceito pelo GitHub.");
    return res.status(202).json({ok:true,dispatched:true});
  }catch{
    console.error("[bb-cron] Falha ao consultar fila ou disparar GitHub.");
    return res.status(500).json({ok:false,error:"Falha no disparo BB."});
  }
}
