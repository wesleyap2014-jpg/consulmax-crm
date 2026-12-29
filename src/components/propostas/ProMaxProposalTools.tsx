import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, XCircle, MessageSquareMore, Clock, Eye, X, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { normalizedName } from "@/components/propostas/ProposalRevision";

type Decision = "approved" | "adjustment" | "declined_yes" | "declined_no";
type DecisionInfo = { decision: Decision; created_at: string };
export function useProposalStatuses(codes: number[]) {
  const key = codes.join(",");
  const [statuses, setStatuses] = useState<Record<number, DecisionInfo>>({});
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true, busy = false;
    const list = key.split(",").map(Number).filter(n => Number.isSafeInteger(n) && n > 0);
    if (!list.length) { setStatuses({}); return; }
    async function refresh() {
      if (busy) return;
      busy = true;
      try {
        const { data: session } = await supabase.auth.getSession();
        if (!session.session?.access_token) throw new Error("Sessão indisponível.");
        const response = await fetch("/api/propostas-pro-max/status", {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.session.access_token },
          body: JSON.stringify({ codes: list })
        });
        if (!response.ok) throw new Error("Status indisponível.");
        const result: Record<number, DecisionInfo> = await response.json();
        if (active) { setStatuses(result); setError(""); }
      } catch { if (active) setError("Não foi possível atualizar os status das propostas."); }
      finally { busy = false; }
    }
    refresh();
    const channel = supabase.channel("promax-list-status-" + Math.random())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "promax_decision_notifications" }, () => { refresh(); })
      .subscribe();
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.clearInterval(timer); supabase.removeChannel(channel); };
  }, [key]);
  return { statuses, error };
}
export function ProposalStatusIcon({ info }: { info?: DecisionInfo }) {
  const kind = info?.decision;
  const item = kind === "approved" ? { Icon: CheckCircle2, text: "Aprovada", color: "text-emerald-600" }
    : kind === "adjustment" ? { Icon: MessageSquareMore, text: "Ajuste solicitado", color: "text-amber-600" }
    : kind ? { Icon: XCircle, text: kind === "declined_yes" ? "Negada, aceita ajustes" : "Negada", color: "text-red-600" }
    : { Icon: Clock, text: "Sem decisão registrada", color: "text-slate-400" };
  return <span title={item.text} aria-label={item.text} className={"inline-flex " + item.color}><item.Icon size={19}/></span>;
}
type CommissionRow = { code:number; credito:number|null; segmento:string|null; nome_tabela?:unknown; vendedor_id?:string|null; unidade_id?:string|null; administradora?:string|null };
type Rule = {id:string;administradora:string;segmento:string;nome_tabela:string;percent_total:number|null;fluxo_percentuais:number[];is_active:boolean};
const money = (n:number) => n.toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
const pct = (n:number) => n.toLocaleString("pt-BR", {maximumFractionDigits:6}) + "%";
const round = (n:number) => Math.round((n + Number.EPSILON)*100)/100;
export function CommissionPreview({ row, onClose }: { row:CommissionRow; onClose:()=>void }) {
  const [loading,setLoading] = useState(true), [error,setError] = useState("");
  const [data,setData] = useState<{rule:Rule; share:number|null; tax:number|null}|null>(null);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const [rules, tax, auth] = await Promise.all([
          supabase.from("commission_config_tables").select("*").eq("is_active",true),
          supabase.from("commission_config_settings").select("tax_pct").eq("id",1).maybeSingle(),
          supabase.auth.getUser()
        ]);
        if (rules.error || tax.error) throw new Error("Não foi possível consultar a configuração de comissão.");
        const norm = normalizedName;
        const rule = (rules.data as Rule[] || []).find(r => norm(r.administradora) === norm(row.administradora)
          && norm(r.segmento) === norm(row.segmento) && norm(r.nome_tabela) === norm(row.nome_tabela));
        if (!rule || rule.percent_total == null || !rule.fluxo_percentuais?.length) {
          if (alive) setError("Não há comissão ativa com fluxo configurado para esta tabela e segmento.");
          return;
        }
        let userQuery = supabase.from("users").select("id,unit_id");
        const user = row.vendedor_id
          ? await userQuery.eq("id",row.vendedor_id).maybeSingle()
          : await userQuery.eq("auth_user_id",auth.data.user?.id || "").maybeSingle();
        const uid = user.data?.id, unit = row.unidade_id || user.data?.unit_id;
        let share: number|null = null;
        if (unit && uid) {
          const splits = await supabase.from("commission_config_splits").select("seller_id,seller_pct")
            .eq("table_id",rule.id).eq("unit_id",unit);
          if (splits.error) throw new Error("Não foi possível consultar o particionamento.");
          const split = splits.data?.find(s => s.seller_id === uid) || splits.data?.find(s => s.seller_id == null);
          if (split) share = Number(split.seller_pct);
        }
        if (alive) setData({rule,share,tax:tax.data?.tax_pct == null ? null : Number(tax.data.tax_pct)});
      } catch(e) { if (alive) setError(e instanceof Error ? e.message : "Falha ao consultar comissão."); }
      finally { if (alive) setLoading(false); }
    }
    load();
    return () => { alive = false; };
  }, [row.code]);
  useEffect(() => {
    const handler = (e:KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown",handler);
    return () => window.removeEventListener("keydown",handler);
  }, [onClose]);
  const base = Number(row.credito || 0);
  const href = "/tabelas-comissoes?" + new URLSearchParams({administradora:row.administradora || "",segmento:row.segmento || "",tabela:String(row.nome_tabela || "")});
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" onMouseDown={e => {if(e.target === e.currentTarget) onClose();}}>
    <section role="dialog" aria-modal="true" aria-label="Comissão da proposta" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
      <header className="flex items-start justify-between gap-3">
        <div><h2 className="text-xl font-bold text-[#1E293F]">Comissão · #{row.code}</h2><p className="text-sm text-slate-500">{row.administradora} · {String(row.nome_tabela || "Tabela")}</p></div>
        <button type="button" aria-label="Fechar" onClick={onClose} className="rounded-lg border p-2"><X size={18}/></button>
      </header>
      {loading && <p className="mt-5 flex items-center gap-2"><Loader2 className="animate-spin" size={16}/> Consultando configuração...</p>}
      {error && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
      {data && <div className="mt-5 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-100 p-3"><p className="text-xs text-slate-500">Comissão total bruta</p><strong>{money(base * Number(data.rule.percent_total) / 100)}</strong><p className="text-xs">{pct(Number(data.rule.percent_total))}</p></div>
          <div className="rounded-xl bg-emerald-50 p-3 text-emerald-900"><p className="text-xs">Sua comissão bruta</p><strong>{data.share == null ? "Sem partição" : money(base * Number(data.rule.percent_total) / 100 * data.share / 100)}</strong></div>
        </div>
        <h3 className="font-bold text-[#1E293F]">Fluxo de recebimento estimado</h3>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-xs text-slate-500"><tr><th>Mês</th><th>Total bruto</th><th>Seu bruto</th><th>Seu líquido</th></tr></thead>
          <tbody>{data.rule.fluxo_percentuais.map((v,i) => {
            const gross = round(base * Number(v)/100), seller = data.share == null ? null : round(gross * data.share/100);
            return <tr key={i} className="border-b"><td className="py-2">M{i+1} <span className="text-xs text-slate-500">{pct(Number(v))}</span></td><td>{money(gross)}</td><td>{seller == null ? "—" : money(seller)}</td><td>{seller == null || data.tax == null ? "—" : money(round(seller * (1-data.tax/100)))}</td></tr>;
          })}</tbody></table></div>
        <p className="text-xs text-slate-500">{data.share == null ? "Particionamento do vendedor não localizado. " : ""}{data.tax == null ? "Imposto não configurado. " : "Imposto configurado: " + pct(data.tax) + ". "}Valores estimados sobre o crédito contratado.</p>
      </div>}
      <Link to={href} onClick={onClose} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1E293F] px-4 py-2 text-sm font-semibold text-white"><Eye size={16}/> Abrir Tabelas/Comissões</Link>
    </section>
  </div>;
}
