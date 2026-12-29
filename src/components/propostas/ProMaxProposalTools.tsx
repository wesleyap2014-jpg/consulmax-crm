import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { CheckCircle2, XCircle, MessageSquareMore, Clock, Eye, X, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { normalizedName } from "@/components/propostas/ProposalRevision";

type Decision = "approved" | "adjustment" | "declined_yes" | "declined_no";
type Entry = { decision: Decision; created_at: string; reason: string | null; client_name: string; current: boolean };
type DecisionInfo = { decision: Decision | null; created_at: string; history: Entry[] };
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
const decisionLabel: Record<Decision,string> = {
  approved:"Aprovada", adjustment:"Ajuste solicitado", declined_yes:"Negada, aceita ajustes", declined_no:"Negada"
};
export function ProposalStatusIcon({ info, autoOpen = false }: { info?: DecisionInfo; autoOpen?: boolean }) {
  const [open,setOpen] = useState(false);
  const openedFromAlert = useRef(false);
  useEffect(() => {
    if (autoOpen && info?.history.length && !openedFromAlert.current) {
      openedFromAlert.current = true;
      setOpen(true);
    }
  }, [autoOpen, info]);
  const kind = info?.decision;
  const item = kind === "approved" ? { Icon: CheckCircle2, text: "Aprovada", color: "text-emerald-600" }
    : kind === "adjustment" ? { Icon: MessageSquareMore, text: "Ajuste solicitado", color: "text-amber-600" }
    : kind ? { Icon: XCircle, text: decisionLabel[kind], color: "text-red-600" }
    : { Icon: Clock, text: info?.history.length ? "Aguardando novo retorno" : "Sem decisão registrada", color: "text-slate-400" };
  return <>
    <button type="button" title={item.text + (info?.history.length ? " · Ver retorno do cliente" : "")}
      aria-label={item.text + " · Ver retorno do cliente"} disabled={!info?.history.length}
      onClick={e => { e.stopPropagation(); setOpen(true); }} className={"inline-flex rounded-lg p-1 " + item.color}><item.Icon size={19}/></button>
    {open && info && createPortal(<div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/55 p-4" onClick={e => { e.stopPropagation(); if(e.target === e.currentTarget) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-label="Retorno do cliente" className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <header className="flex items-center justify-between"><h2 className="text-xl font-bold text-[#1E293F]">Retorno do cliente</h2>
          <button type="button" aria-label="Fechar" onClick={() => setOpen(false)} className="rounded-lg border p-2"><X size={18}/></button></header>
        <div className="mt-4 space-y-3">{info.history.map((entry,i) => <article key={entry.created_at + i} className="rounded-xl border border-slate-200 p-3">
          <p className="font-bold text-[#1E293F]">{decisionLabel[entry.decision] || entry.decision}</p>
          <p className="text-xs text-slate-500">{entry.client_name} · {new Date(entry.created_at).toLocaleString("pt-BR",{timeZone:"America/Manaus"})}{entry.current ? "" : " · Versão anterior"}</p>
          {entry.reason && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-700"><strong>Motivo informado</strong><br/>{entry.reason}</p>}
        </article>)}</div>
      </section>
    </div>,document.body)}
  </>;
}
type CommissionRow = { code:number; table_id?:unknown; admin_id?:unknown; credito:number|null; segmento:string|null; nome_tabela?:unknown; vendedor_id?:string|null; unidade_id?:string|null; administradora?:string|null };
type Rule = {id:string;administradora:string;segmento:string;nome_tabela:string;percent_total:number|null;fluxo_percentuais:number[];is_active:boolean};
const money = (n:number) => n.toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
const pct = (n:number) => n.toLocaleString("pt-BR", {maximumFractionDigits:6}) + "%";
const round = (n:number) => Math.round((n + Number.EPSILON)*100)/100;
export function CommissionPreview({ row, onClose }: { row:CommissionRow; onClose:()=>void }) {
  const [loading,setLoading] = useState(true), [error,setError] = useState("");
  const [data,setData] = useState<{rule:Rule; share:number; tax:number|null}|null>(null);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const [rules, tax, auth] = await Promise.all([
          supabase.from("commission_config_tables").select("*").eq("is_active",true),
          supabase.from("commission_config_settings").select("tax_pct").eq("id",1).maybeSingle(),
          supabase.auth.getUser()
        ]);
        if (rules.error || tax.error || auth.error) throw new Error("Não foi possível consultar a configuração de comissão.");
        const norm = normalizedName;
        const candidates = (rules.data as Rule[] || []).filter(r => norm(r.administradora) === norm(row.administradora)
          && norm(r.segmento) === norm(row.segmento) && norm(r.nome_tabela) === norm(row.nome_tabela));
        let rule: Rule | undefined;
        if (candidates.length === 1) rule = candidates[0];
        if (candidates.length > 1) {
          let catalogName = "";
          if (typeof row.table_id === "string" && row.table_id) {
            const table = await supabase.from("sim_tables").select("nome_tabela,segmento,admin_id")
              .eq("id",row.table_id).maybeSingle();
            if (table.error) throw new Error("Não foi possível consultar a tabela vinculada à simulação.");
            if (table.data && norm(table.data.segmento) === norm(row.segmento)
              && (!row.admin_id || table.data.admin_id === row.admin_id)) catalogName = table.data.nome_tabela;
          }
          if (catalogName) rule = candidates.find(r => r.nome_tabela.trim() === catalogName.trim());
          if (!rule && typeof row.admin_id === "string" && row.admin_id) {
            const catalog = await supabase.from("sim_tables").select("nome_tabela,segmento")
              .eq("admin_id",row.admin_id).eq("tabela_ativa",true);
            if (catalog.error) throw new Error("Não foi possível consultar o catálogo da administradora.");
            const names = new Set((catalog.data || []).filter(t => norm(t.segmento) === norm(row.segmento)
              && norm(t.nome_tabela) === norm(row.nome_tabela)).map(t => String(t.nome_tabela).trim()));
            if (names.size === 1) rule = candidates.find(r => r.nome_tabela.trim() === [...names][0]);
          }
          if (!rule) throw new Error("Há configurações duplicadas para esta tabela. Confira o cadastro em Tabelas/Comissões.");
        }
        if (!rule || rule.percent_total == null || !rule.fluxo_percentuais?.length)
          throw new Error("Não há comissão ativa com fluxo configurado para esta tabela e segmento.");
        const query = () => supabase.from("users").select("id,unit_id");
        let user = row.vendedor_id ? await query().eq("id",row.vendedor_id).maybeSingle() : null;
        if (!user?.data && row.vendedor_id) user = await query().eq("auth_user_id",row.vendedor_id).maybeSingle();
        if (!row.vendedor_id && auth.data.user?.id) user = await query().eq("auth_user_id",auth.data.user.id).maybeSingle();
        if (user?.error || !user?.data) throw new Error("Vendedor da proposta não localizado.");
        const uid = user.data.id, unit = row.unidade_id || user.data.unit_id;
        if (!unit) throw new Error("Unidade do vendedor não localizada.");
        const splits = await supabase.from("commission_config_splits").select("seller_id,seller_pct")
          .eq("table_id",rule.id).eq("unit_id",unit);
        if (splits.error) throw new Error("Não foi possível consultar o particionamento.");
        const split = splits.data?.find(s => s.seller_id === uid) || splits.data?.find(s => s.seller_id == null);
        if (!split || split.seller_pct == null) throw new Error("A parte do vendedor não está configurada ou disponível para esta tabela e unidade.");
        if (alive) setData({rule,share:Number(split.seller_pct),tax:tax.data?.tax_pct == null ? null : Number(tax.data.tax_pct)});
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
  const effective = data ? Number(data.rule.percent_total) * data.share / 100 : 0;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" onMouseDown={e => {if(e.target === e.currentTarget) onClose();}}>
    <section role="dialog" aria-modal="true" aria-label="Comissão do vendedor" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
      <header className="flex items-start justify-between gap-3">
        <div><h2 className="text-xl font-bold text-[#1E293F]">Comissão do vendedor · #{row.code}</h2><p className="text-sm text-slate-500">{row.administradora} · {String(row.nome_tabela || "Tabela")}</p></div>
        <button type="button" aria-label="Fechar" onClick={onClose} className="rounded-lg border p-2"><X size={18}/></button>
      </header>
      {loading && <p className="mt-5 flex items-center gap-2"><Loader2 className="animate-spin" size={16}/> Consultando configuração...</p>}
      {error && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
      {data && <div className="mt-5 space-y-4">
        <div className="rounded-xl bg-emerald-50 p-4 text-emerald-900">
          <p className="text-xs font-semibold">Comissão bruta do vendedor</p>
          <strong className="text-2xl">{money(round(base * effective / 100))}</strong>
          <p className="text-sm">{pct(effective)} do crédito contratado</p>
        </div>
        <h3 className="font-bold text-[#1E293F]">Seu fluxo de recebimento estimado</h3>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-xs text-slate-500"><tr><th>Mês</th><th>Percentual do vendedor</th><th>Bruto</th><th>Líquido</th></tr></thead>
          <tbody>{data.rule.fluxo_percentuais.map((v,i) => {
            const sellerPct = Number(v)*data.share/100, gross = round(base*sellerPct/100);
            return <tr key={i} className="border-b"><td className="py-2">M{i+1}</td><td>{pct(sellerPct)}</td><td>{money(gross)}</td><td>{data.tax == null ? "—" : money(round(gross*(1-data.tax/100)))}</td></tr>;
          })}</tbody></table></div>
        <p className="text-xs text-slate-500">{data.tax == null ? "Imposto não configurado. " : "Imposto configurado: " + pct(data.tax) + ". "}Valores estimados sobre o crédito contratado.</p>
      </div>}
      <Link to={href} onClick={onClose} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1E293F] px-4 py-2 text-sm font-semibold text-white"><Eye size={16}/> Abrir Tabelas/Comissões</Link>
    </section>
  </div>;
}
