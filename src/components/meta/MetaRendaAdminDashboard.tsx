import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Loader2, RefreshCw, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import CurrencyInput from "@/components/meta/CurrencyInput";

const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const money = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 }).format(Number(n) || 0);
const percent = (n: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(Number(n) || 0)}%`;
const monthKey = (i: number) => `m${String(i + 1).padStart(2, "0")}`;
type Submission = { id: string; vendedor_id: string; auth_user_id: string; ano: number; renda_desejada: number; cenario: string; tabela_comissao: string; comissao_efetiva: number; status: string; criado_em: string; observacao_matriz: string | null; [key: string]: any };
type Goal = { vendedor_id: string; ano: number; [key: string]: any };
type Person = { id: string; nome: string; role: string; is_active: boolean | null; cadastra_metas: boolean | null };

function valuesFor(row: Record<string, any>) { return MONTHS.map((_, i) => Number(row[monthKey(i)] || 0)); }

export default function MetaRendaAdminDashboard({ currentUserId }: { currentUserId: string }) {
  const [tab, setTab] = useState<"sellers" | "pending" | "registered">("sellers");
  const [submissions, setSubmissions] = useState<Submission[]>([]); const [goals, setGoals] = useState<Goal[]>([]); const [people, setPeople] = useState<Person[]>([]);
  const [drafts, setDrafts] = useState<Record<string, number[]>>({}); const [notes, setNotes] = useState<Record<string, string>>({});
  const [year, setYear] = useState(2027); const [loading, setLoading] = useState(true); const [busyId, setBusyId] = useState(""); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [p, g, u] = await Promise.all([
      supabase.from("meta_renda_submissions").select("*").order("criado_em", { ascending: false }).limit(1000),
      supabase.from("metas_vendedores").select("*").order("ano", { ascending: false }),
      supabase.from("users").select("id,nome,role,is_active,cadastra_metas").eq("is_active", true),
    ]);
    const failure = p.error || g.error || u.error;
    if (failure) setError(failure.message);
    else { setSubmissions((p.data || []) as Submission[]); setGoals((g.data || []) as Goal[]); setPeople((u.data || []) as Person[]); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const names = useMemo(() => new Map(people.map(p => [p.id, p.nome])), [people]);
  const pending = useMemo(() => submissions.filter(item => item.status === "pendente"), [submissions]);
  const sellers = useMemo(() => people.filter(person => person.role === "vendedor" && person.cadastra_metas === true && person.id !== currentUserId), [people, currentUserId]);
  const latestSubmissionBySeller = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const submission of submissions) {
      if (Number(submission.ano) !== year) continue;
      const key = submission.vendedor_id;
      const existing = map.get(key);
      if (!existing || new Date(submission.criado_em).getTime() > new Date(existing.criado_em).getTime()) map.set(key, submission);
    }
    return map;
  }, [submissions, year]);
  const latestApprovedBySeller = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const submission of submissions) {
      if (Number(submission.ano) !== year || submission.status !== "aprovada") continue;
      const existing = map.get(submission.vendedor_id);
      if (!existing || new Date(submission.criado_em).getTime() > new Date(existing.criado_em).getTime()) map.set(submission.vendedor_id, submission);
    }
    return map;
  }, [submissions, year]);
  const visibleGoals = goals.filter(g => Number(g.ano) === year);
  const consulmaxMonthlyTotals = MONTHS.map((_, monthIndex) =>
    visibleGoals.reduce((sum, goal) => sum + Number(goal[monthKey(monthIndex)] || 0), 0)
  );
  const consulmaxAnnualTotal = consulmaxMonthlyTotals.reduce((sum, value) => sum + value, 0);
  const review = async (submission: Submission, status: "aprovada" | "reprovada") => {
    if (busyId) return;
    const values = drafts[submission.id] || valuesFor(submission);
    setBusyId(submission.id); setError(""); setNotice("");
    const { error: reviewError } = await supabase.rpc("review_meta_renda_submission", {
      p_submission_id: submission.id, p_status: status, p_monthly_values: values, p_note: notes[submission.id] || null,
    });
    setBusyId("");
    if (reviewError) { setError(reviewError.message); return; }
    setNotice(status === "aprovada" ? "Meta aprovada e lançada em Metas Comerciais." : "Proposta reprovada. O vendedor poderá enviar outra proposta.");
    await load();
  };
  if (loading) return <div className="flex min-h-[45vh] items-center justify-center gap-2 text-sm text-slate-600"><Loader2 className="h-5 w-5 animate-spin"/> Carregando metas da equipe...</div>;
  return <main className="mx-auto max-w-7xl space-y-5 px-1 pb-10">
    <header className="rounded-3xl bg-[#1E293F] px-6 py-7 text-white"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#E0CE8C]">Consulmax · Matriz</p><h1 className="mt-2 text-3xl font-black">Planejamento de metas</h1><p className="mt-2 text-sm text-slate-200">Revise as propostas dos vendedores e acompanhe as metas oficiais lançadas em Metas Comerciais.</p></header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><CircleAlert className="mr-2 inline h-4 w-4"/>{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="inline-flex flex-wrap rounded-xl border bg-white p-1"><button type="button" onClick={()=>setTab("sellers")} className={`rounded-lg px-4 py-2 text-sm font-bold ${tab==="sellers"?"bg-[#1E293F] text-white":"text-slate-600"}`}>Vendedores ({sellers.length})</button><button type="button" onClick={()=>setTab("pending")} className={`rounded-lg px-4 py-2 text-sm font-bold ${tab==="pending"?"bg-[#1E293F] text-white":"text-slate-600"}`}>Metas pendentes ({pending.length})</button><button type="button" onClick={()=>setTab("registered")} className={`rounded-lg px-4 py-2 text-sm font-bold ${tab==="registered"?"bg-[#1E293F] text-white":"text-slate-600"}`}>Metas cadastradas</button></div><button type="button" onClick={()=>void load()} className="inline-flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-xs font-bold text-slate-700"><RefreshCw className="h-4 w-4"/>Atualizar</button></div>
    {tab === "sellers" ? <section className="overflow-hidden rounded-3xl border bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="font-extrabold text-[#1E293F]">Acompanhamento dos vendedores · {year}</h2><p className="mt-1 text-xs text-slate-500">Lista todos os vendedores ativos e mostra a renda desejada, a meta total e o estado da aprovação.</p></div><select aria-label="Ano das propostas de metas" className="rounded-xl border px-3 py-2 text-sm" value={year} onChange={e=>setYear(Number(e.target.value))}>{[2026,2027,2028,2029,2030].map(y=><option key={y}>{y}</option>)}</select></div><div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{sellers.map(seller=>{const latest=latestSubmissionBySeller.get(seller.id);const goal=visibleGoals.find(item=>item.vendedor_id===seller.id);const submission=latest?.status==="pendente"||!goal?latest:latestApprovedBySeller.get(seller.id);const isPending=!!submission&&submission.status==="pendente";const isApproved=!!goal;const amounts=isPending&&submission?valuesFor(submission):goal?valuesFor(goal):submission?valuesFor(submission):[];const total=amounts.reduce((a,b)=>a+b,0);const status=isPending?"Pendente de aprovação":isApproved?"Aprovada / cadastrada":submission?.status==="reprovada"?"Reprovada": "Ainda não cadastrou";const badge=isPending?"bg-amber-100 text-amber-800":isApproved?"bg-emerald-100 text-emerald-800":submission?.status==="reprovada"?"bg-rose-100 text-rose-800":"bg-slate-100 text-slate-600";return <article key={seller.id} className="rounded-2xl border border-slate-200 p-4"><div className="flex items-start justify-between gap-2"><h3 className="font-bold text-[#1E293F]">{seller.nome||"Vendedor"}</h3><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${badge}`}>{status}</span></div><div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Renda desejada</p><p className="mt-1 text-sm font-extrabold text-[#1E293F]">{submission?`${money(Number(submission.renda_desejada))}/mês`:"—"}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Meta total do ano</p><p className="mt-1 text-sm font-extrabold text-[#1E293F]">{amounts.length?money(total):"—"}</p></div></div>{submission&&<p className="mt-3 text-[11px] text-slate-500">Cenário: {submission.cenario}</p>}{!submission&&!goal&&<p className="mt-3 text-[11px] text-slate-500">Nenhuma proposta ou meta oficial para {year}.</p>}</article>})}{sellers.length===0&&<p className="col-span-full py-8 text-center text-sm text-slate-500">Nenhum vendedor ativo encontrado.</p>}</div><div className="flex flex-wrap gap-4 border-t px-4 py-3 text-xs text-slate-600"><span><b className="text-slate-800">{sellers.filter(s=>!latestSubmissionBySeller.has(s.id)&&!visibleGoals.some(g=>g.vendedor_id===s.id)).length}</b> sem cadastro</span><span><b className="text-amber-700">{sellers.filter(s=>latestSubmissionBySeller.get(s.id)?.status==="pendente").length}</b> pendentes</span><span><b className="text-emerald-700">{sellers.filter(s=>visibleGoals.some(g=>g.vendedor_id===s.id)).length}</b> cadastradas</span></div></section> : tab === "pending" ? pending.length === 0 ? <div className="rounded-2xl border bg-white p-8 text-center text-sm text-slate-500">Nenhuma proposta pendente de aprovação.</div> : <div className="space-y-4">{pending.map(item=>{const values=drafts[item.id]||valuesFor(item);const seller=names.get(item.vendedor_id)||"Vendedor";const proposed=values.reduce((a,b)=>a+b,0);return <article key={item.id} className="rounded-3xl border border-amber-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-amber-800">Pendente · {item.ano}</p><h2 className="mt-1 text-lg font-extrabold text-[#1E293F]">{seller}</h2><p className="mt-1 text-xs text-slate-600">Cenário: {item.cenario} · {item.tabela_comissao}</p><p className="mt-1 text-xs text-slate-600">Renda desejada: <b>{money(Number(item.renda_desejada))}/mês</b> · Comissão efetiva: <b>{percent(Number(item.comissao_efetiva))}</b></p></div><div className="rounded-xl bg-slate-50 px-4 py-3 text-right"><p className="text-[10px] font-bold uppercase text-slate-500">Total de vendas proposto</p><p className="text-lg font-black text-[#1E293F]">{money(proposed)}</p></div></div><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{MONTHS.map((m,i)=><label key={m} className="text-xs font-bold text-slate-600">{m}<CurrencyInput compact value={values[i]} label={`Meta de vendas de ${m} ${item.ano} para ${seller}`} className="mt-1" onChange={value=>{const next=[...values];next[i]=value;setDrafts(prev=>({...prev,[item.id]:next}));}}/></label>)}</div><label className="mt-3 block text-xs font-semibold text-slate-600">Observação para o vendedor (opcional)<input className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal" value={notes[item.id]||""} onChange={e=>setNotes(prev=>({...prev,[item.id]:e.target.value}))} placeholder="Explique ajustes ou motivo da reprovação"/></label><div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={busyId===item.id} onClick={()=>void review(item,"aprovada")} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Check className="h-4 w-4"/>{busyId===item.id?"Salvando…":"Aprovar e lançar meta"}</button><button type="button" disabled={busyId===item.id} onClick={()=>void review(item,"reprovada")} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-xs font-bold text-rose-700 disabled:opacity-50"><X className="h-4 w-4"/>Reprovar proposta</button></div></article>})}</div> : <section className="overflow-hidden rounded-3xl border bg-white shadow-sm"><div className="flex items-center justify-between border-b p-4"><div><h2 className="font-extrabold text-[#1E293F]">Metas cadastradas</h2><p className="mt-1 text-xs text-slate-500">Valores oficiais que alimentam Vendas &gt; Metas Comerciais.</p></div><select aria-label="Ano das metas cadastradas" className="rounded-xl border px-3 py-2 text-sm" value={year} onChange={e=>setYear(Number(e.target.value))}>{[2026,2027,2028,2029,2030].map(y=><option key={y}>{y}</option>)}</select></div><div className="border-b bg-[#1E293F] p-4 text-white">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#E0CE8C]">Total Consulmax · {year}</p>
            <h3 className="mt-1 text-xl font-black">{money(consulmaxAnnualTotal)} <span className="text-xs font-semibold text-slate-300">no ano</span></h3>
          </div>
          <p className="text-xs text-slate-300">Soma das metas aprovadas de todos os vendedores, mês a mês.</p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">
          {MONTHS.map((month, index) => <div key={month} className="rounded-xl bg-white/10 px-2 py-2">
            <p className="text-[10px] font-bold text-slate-300">{month}</p>
            <p className="mt-1 text-xs font-extrabold text-white">{money(consulmaxMonthlyTotals[index])}</p>
          </div>)}
        </div>
      </div>
      {visibleGoals.length===0?<p className="p-8 text-center text-sm text-slate-500">Nenhuma meta cadastrada para {year}.</p>:<div className="divide-y">{visibleGoals.map(goal=><div key={`${goal.vendedor_id}-${goal.ano}`} className="p-4"><div className="mb-3 flex flex-wrap justify-between gap-2"><b className="text-sm text-[#1E293F]">{names.get(goal.vendedor_id)||"Vendedor"}</b><b className="text-sm">Total anual: {money(valuesFor(goal).reduce((a,b)=>a+b,0))}</b></div><div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12">{MONTHS.map((m,i)=><div key={m} className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] font-bold text-slate-500">{m}</p><p className="text-xs font-bold text-slate-800">{money(Number(goal[monthKey(i)]||0))}</p></div>)}</div></div>)}</div>}
    </section>}
    <p className="text-xs text-slate-500">Ao aprovar, os valores mensais editados serão gravados em Metas Comerciais. A proposta fica registrada como aprovada para consulta.</p>
  </main>;
}
