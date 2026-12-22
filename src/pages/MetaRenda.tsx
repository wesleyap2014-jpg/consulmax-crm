import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, Check, Loader2, Sparkles, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import MetaRendaAdminDashboard from "@/components/meta/MetaRendaAdminDashboard";

type Rule = { id: string; administradora: string; segmento: string; nome_tabela: string; percent_total: number | null; fluxo_percentuais: number[] | null; is_active: boolean };
type Split = { table_id: string; unit_id: string; seller_id: string | null; seller_pct: number; unit_pct: number };
type History = { ano: number; mes: number; quantidade: number; valor_total: number };
type Scenario = { title: string; subtitle: string; rule: Rule; sellerShare: number; sellerRate: number; netRate: number; monthlyRates: number[]; monthlySales: number[]; annualSales: number; weightedMonth: number; cashflow: number[] };
const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const money = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);
const pct = (n: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(n)}%`;
const inputClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-[#1E293F] outline-none focus:border-[#B5A573] focus:ring-2 focus:ring-amber-100";
const parseMoney = (s: string) => { const n = Number(s.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? Math.max(0, n) : 0; };

export default function MetaRenda() {
  const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [sellerName, setSellerName] = useState("");
  const [isMatrix, setIsMatrix] = useState(false); const [authUserId, setAuthUserId] = useState(""); const [showManualTargets, setShowManualTargets] = useState(false); const [submitMessage, setSubmitMessage] = useState(""); const [submitBusy, setSubmitBusy] = useState(false);
  const [rules, setRules] = useState<Rule[]>([]); const [splits, setSplits] = useState<Split[]>([]); const [history, setHistory] = useState<History[]>([]);
  const [sellerId, setSellerId] = useState(""); const [unitId, setUnitId] = useState(""); const [taxPct, setTaxPct] = useState(0);
  const [incomeText, setIncomeText] = useState("5.000,00"); const [year, setYear] = useState(2027); const [customTargets, setCustomTargets] = useState<number[] | null>(null); const [selectedScenarioIndex, setSelectedScenarioIndex] = useState(1);
  useEffect(() => { let live = true; (async () => { try {
    const { data: auth, error: ae } = await supabase.auth.getUser(); if (ae || !auth.user) throw ae || new Error("Entre no CRM para acessar esta página.");
    const { data: user, error: ue } = await supabase.from("users").select("id,auth_user_id,nome,unit_id,is_active,role,user_role,hierarchy_level").eq("auth_user_id", auth.user.id).maybeSingle();
    if (ue || !user) throw ue || new Error("Perfil não encontrado no CRM."); if (!user.is_active) throw new Error("Seu usuário está inativo.");
    const matrixProfile = user.role === "admin" || user.user_role === "admin" || user.hierarchy_level === "matriz";
    if (matrixProfile) { if (live) { setSellerId(user.id); setAuthUserId(user.auth_user_id); setSellerName(user.nome || ""); setIsMatrix(true); } return; }
    const [rr, sr, tr, hr, adminRes] = await Promise.all([
      supabase.from("commission_config_tables").select("id,administradora,segmento,nome_tabela,percent_total,fluxo_percentuais,is_active").eq("is_active", true),
      supabase.from("commission_config_splits").select("table_id,unit_id,seller_id,seller_pct,unit_pct").eq("unit_id", user.unit_id),
      supabase.from("commission_config_settings").select("tax_pct").eq("id", 1).single(),
      supabase.rpc("meta_renda_historico_mensal"),
      supabase.from("sim_admins").select("id").eq("slug", "embracon").single(),
    ]);
    const err = rr.error || sr.error || tr.error || hr.error || adminRes.error; if (err) throw err;
    const { data: catalogRows, error: catalogError } = await supabase.from("sim_tables").select("segmento,nome_tabela").eq("admin_id", adminRes.data.id);
    if (catalogError) throw catalogError;
    const embraconCatalog = new Set((catalogRows || []).map(t => JSON.stringify([t.segmento, t.nome_tabela])));
    const currentRules = ((rr.data || []) as Rule[]).filter(rule => rule.administradora !== "EMBRACON" || embraconCatalog.has(JSON.stringify([rule.segmento, rule.nome_tabela])));
    const currentRuleIds = new Set(currentRules.map(rule => rule.id));
    if (live) { setSellerId(user.id); setAuthUserId(user.auth_user_id); setUnitId(user.unit_id || ""); setSellerName(user.nome || ""); setRules(currentRules); setSplits(((sr.data || []) as Split[]).filter(split => currentRuleIds.has(split.table_id))); setTaxPct(Number(tr.data?.tax_pct || 0)); setHistory((hr.data || []) as History[]); }
  } catch (e: any) { if (live) setError(e?.message || "Não foi possível carregar os dados."); } finally { if (live) setLoading(false); } })(); return () => { live = false; }; }, []);
  const desiredNet = useMemo(() => parseMoney(incomeText), [incomeText]);
  const weights = useMemo(() => {
    const totals = months.map((_, i) => history.filter(h => Number(h.mes) === i + 1).reduce((s, h) => s + Number(h.valor_total || 0), 0));
    const sum = totals.reduce((a,b) => a+b, 0); return sum > 0 ? totals.map(v => v / sum) : months.map(() => 1 / 12);
  }, [history]);
  const histYears = useMemo(() => [2025, 2026].map(y => { const rows = months.map((_, i) => history.find(h => Number(h.ano) === y && Number(h.mes) === i + 1)); return { year: y, amounts: rows.map(r => Number(r?.valor_total || 0)), counts: rows.map(r => Number(r?.quantidade || 0)) }; }), [history]);
  const baseScenarios = useMemo(() => {
    const candidates = rules.flatMap(rule => {
      const matching = splits.filter(s => s.table_id === rule.id && s.unit_id === unitId); const split = matching.find(s => s.seller_id === sellerId) || matching.find(s => s.seller_id == null);
      if (!split) return []; const flow = (rule.fluxo_percentuais || []).map(Number); const total = Number(rule.percent_total || flow.reduce((a,b)=>a+Number(b||0),0));
      if (total <= 0) return []; const sellerShare = Number(split.seller_pct); const normalized = flow.length ? flow : [total]; const flowSum = normalized.reduce((s,v)=>s+Math.max(0,v),0) || 1;
      const monthlyRates = normalized.map(v => total * Math.max(0,v) / flowSum * sellerShare / 100); const sellerRate = monthlyRates.reduce((a,b)=>a+b,0); const netRate = sellerRate * (1-taxPct/100);
      if (netRate <= 0) return []; const weightedMonth = monthlyRates.reduce((s,v,i)=>s+v*(i+1),0)/sellerRate;
      const annualSales = desiredNet * 12 / (netRate/100); const monthlySales = weights.map(w=>annualSales*w);
      return [{ rule, sellerShare, sellerRate, netRate, monthlyRates, monthlySales, annualSales, weightedMonth }];
    });
    if (!candidates.length || desiredNet <= 0) return [] as Scenario[];
    const fastest = [...candidates].sort((a,b)=>a.weightedMonth-b.weightedMonth || b.netRate-a.netRate)[0];
    const best = [...candidates].sort((a,b)=>b.netRate-a.netRate || a.weightedMonth-b.weightedMonth)[0];
    const worst = [...candidates].sort((a,b)=>a.netRate-b.netRate || b.weightedMonth-a.weightedMonth)[0];
    return [ { ...fastest, title:"Recebimento mais rápido", subtitle:"Maior concentração de pagamentos nos primeiros meses" }, { ...best, title:"Maior potencial de ganho", subtitle:"Maior comissão líquida efetiva por venda" }, { ...worst, title:"Pior cenário", subtitle:"Menor comissão líquida e fluxo mais alongado" } ];
  }, [rules,splits,sellerId,unitId,taxPct,desiredNet,weights]);
  const recommendedTargets = baseScenarios[selectedScenarioIndex]?.monthlySales || months.map(()=>0);
  const targets = customTargets || recommendedTargets;
  const scenarios = useMemo(() => baseScenarios.map(s => {
    const cashflow = months.map((_, receiptIndex) => { let value = 0; for (let saleIndex=0; saleIndex<=receiptIndex; saleIndex++) { const installment = receiptIndex-saleIndex; if (installment < s.monthlyRates.length) value += targets[saleIndex] * s.monthlyRates[installment]/100 * (1-taxPct/100); } return value; });
    return { ...s, cashflow };
  }), [baseScenarios,targets,taxPct]);
  const acceptRecommendation = () => setCustomTargets([...recommendedTargets]);
  const selectedRule = baseScenarios[selectedScenarioIndex];
  const plannedSales = targets.reduce((a,b)=>a+b,0);
  const projectedNet = plannedSales * Number(selectedRule?.netRate || 0) / 100;
  const desiredYearlyNet = desiredNet * 12;
  const goalCoverage = desiredYearlyNet > 0 ? projectedNet / desiredYearlyNet * 100 : 0;
  const submitGoals = async (values: number[], isCustom: boolean) => {
    if (submitBusy || !selectedRule || values.length !== 12) return;
    setSubmitBusy(true); setSubmitMessage("");
    try {
      const payload: Record<string, any> = {
        vendedor_id: sellerId, auth_user_id: authUserId, ano: year, renda_desejada: desiredNet,
        cenario: selectedRule.title, tabela_comissao: `${selectedRule.rule.administradora} · ${selectedRule.rule.nome_tabela}`,
        comissao_efetiva: selectedRule.sellerRate, status: "pendente",
      };
      values.forEach((value, i) => { payload[`m${String(i + 1).padStart(2, "0")}`] = value; });
      const existing = await supabase.from("meta_renda_submissions").select("id").eq("vendedor_id", sellerId).eq("ano", year).eq("status", "pendente").maybeSingle();
      if (existing.error) throw existing.error;
      const result = existing.data?.id
        ? await supabase.from("meta_renda_submissions").update(payload).eq("id", existing.data.id)
        : await supabase.from("meta_renda_submissions").insert(payload);
      if (result.error) throw result.error;
      setShowManualTargets(false);
      setSubmitMessage(isCustom
        ? `Sua proposta foi enviada para aprovação da matriz. A projeção cobre ${pct(goalCoverage)} da renda anual desejada. Você poderá acompanhar a meta oficial em Vendas > Metas Comerciais depois da aprovação.`
        : "Sua meta recomendada foi enviada para aprovação da matriz. Após a aprovação, ela será lançada em Vendas > Metas Comerciais.");
    } catch (e: any) { setSubmitMessage(`Não foi possível enviar a meta: ${e?.message || "tente novamente."}`); }
    finally { setSubmitBusy(false); }
  };
  if (loading) return <div className="flex min-h-[55vh] items-center justify-center gap-2 text-sm text-slate-600"><Loader2 className="h-5 w-5 animate-spin"/> Carregando suas metas...</div>;
  if (error) return <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"><AlertCircle className="mr-2 inline h-5 w-5"/>{error}</div>;
  if (isMatrix) return <MetaRendaAdminDashboard currentUserId={sellerId}/>;
  const maxHeat = Math.max(1, ...histYears.flatMap(y=>y.amounts));
  return <main className="mx-auto max-w-7xl space-y-5 px-1 pb-10">
    <header className="overflow-hidden rounded-3xl bg-[#1E293F] px-5 py-7 text-white shadow-sm sm:px-8"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#E0CE8C]">Consulmax · Planejamento de renda</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">Quanto preciso vender para ganhar o que quero?</h1><p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-200">A projeção usa suas comissões efetivas, os impostos cadastrados e a distribuição histórica das vendas da carteira em 2025 e 2026.</p>{sellerName && <p className="mt-4 text-xs text-slate-300">Simulação para <strong className="text-white">{sellerName}</strong></p>}</header>
    <section className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[1fr_190px_auto] md:items-end sm:p-6"><label className="text-sm font-bold text-slate-700">Quanto você quer ganhar líquido por mês?<div className="relative"><span className="absolute left-3 top-[17px] text-sm text-slate-400">R$</span><input className={inputClass+" pl-10 text-lg"} inputMode="decimal" value={incomeText} onChange={e=>setIncomeText(e.target.value)}/></div></label><label className="text-sm font-bold text-slate-700">Ano da meta<select className={inputClass} value={year} onChange={e=>setYear(Number(e.target.value))}>{[2027,2028,2029,2030].map(y=><option key={y}>{y}</option>)}</select></label><div className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900"><Sparkles className="h-4 w-4 shrink-0"/>A proposta só entra em Metas Comerciais depois da aprovação da matriz.</div></section>
    {submitMessage && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{submitMessage}</div>}
    {!scenarios.length ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Não encontrei tabela ativa com partição de comissão aplicável ao seu usuário. Peça ao administrador para conferir Tabelas/Comissões.</div> : <>
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="flex items-center gap-2 font-extrabold text-[#1E293F]"><CalendarDays className="h-5 w-5 text-[#A11C27]"/>Sazonalidade de vendas · 2025 e 2026</h2><p className="mt-1 text-xs text-slate-500">Toda a carteira, inclusive vendas canceladas. O peso de cada ano acompanha seu volume vendido.</p></div><span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700">Distribuição ponderada pelo valor vendido</span></div><div className="mt-4 grid gap-4 lg:grid-cols-2">{histYears.map(y=><div key={y.year}><p className="mb-2 text-sm font-bold text-slate-700">{y.year}</p><div className="grid grid-cols-6 gap-2">{months.map((m,i)=><div key={m} title={`${m}: ${money(y.amounts[i])} · ${y.counts[i]} vendas`} className="rounded-lg border border-slate-100 p-2 text-center" style={{backgroundColor:`rgba(161,28,39,${0.05+0.55*y.amounts[i]/maxHeat})`}}><div className="text-[10px] font-bold text-slate-600">{m}</div><div className="mt-1 text-[10px] font-semibold text-slate-800">{y.counts[i]} venda{y.counts[i]===1?"":"s"}</div><div className="mt-0.5 text-[9px] text-slate-600">{money(y.amounts[i])}</div></div>)}</div></div>)}</div><div className="mt-4 border-t border-slate-100 pt-3"><p className="mb-2 text-xs font-bold text-slate-600">Peso sugerido para {year}</p><div className="grid grid-cols-6 gap-2 md:grid-cols-12">{months.map((m,i)=><div key={m} className="rounded-lg bg-amber-50 p-2 text-center"><div className="text-[10px] font-bold text-slate-600">{m}</div><div className="text-xs font-black text-[#1E293F]">{pct(weights[i]*100)}</div></div>)}</div></div></section>
      <section className="grid gap-4 xl:grid-cols-3">{scenarios.map((s,i)=>{const gross=targets.reduce((a,b)=>a+b,0)*s.sellerRate/100;const tax=gross*taxPct/100;const chosen=i===selectedScenarioIndex;return <button type="button" aria-pressed={chosen} onClick={()=>{setSelectedScenarioIndex(i);setCustomTargets(null);}} key={s.title} className={`rounded-3xl border bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${chosen?"border-[#A11C27] ring-2 ring-[#A11C27]/20":"border-slate-200"}`}><div className="flex items-start justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-[#A11C27]">{`Cenário ${i+1} · ${chosen ? "SELECIONADO" : "Clique para escolher"}`}</p><h2 className="mt-1 text-lg font-extrabold text-[#1E293F]">{s.title}</h2></div>{i===1&&<span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-900">MAIOR POTENCIAL</span>}</div><p className="mt-1 min-h-8 text-xs text-slate-500">{s.subtitle}</p><div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600"><p className="font-bold text-slate-800">{s.rule.administradora} · {s.rule.nome_tabela}</p><p className="mt-1">Comissão da tabela {pct(Number(s.rule.percent_total||0))} · Sua comissão efetiva {pct(s.sellerRate)} · Imposto {pct(taxPct)}</p><div className="mt-2 flex flex-wrap gap-1">{s.monthlyRates.map((rate,j)=><span key={j} className="rounded-md bg-slate-100 px-2 py-1">M{j+1}: {pct(rate)}</span>)}</div></div><div className="mt-3 rounded-xl bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-500">Vendas necessárias no ano</p><p className="text-xl font-black text-[#1E293F]">{money(s.annualSales)}</p><p className="text-[11px] text-slate-500">Meta mensal média: {money(s.annualSales/12)}</p></div><div className="mt-3 grid grid-cols-3 gap-1.5 text-center"><div className="rounded-lg border border-slate-100 p-2"><p className="text-[10px] text-slate-500">Comissão bruta*</p><p className="text-xs font-bold text-slate-800">{money(gross)}</p></div><div className="rounded-lg border border-slate-100 p-2"><p className="text-[10px] text-slate-500">Impostos*</p><p className="text-xs font-bold text-rose-700">−{money(tax)}</p></div><div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-2"><p className="text-[10px] text-slate-500">Líquido total*</p><p className="text-xs font-bold text-emerald-800">{money(gross-tax)}</p></div></div><p className="mt-1 text-[9px] text-slate-400">*Total estimado sobre as vendas planejadas; parcelas podem cair após dezembro.</p><p className="mt-3 text-xs font-bold text-slate-700">Recebimento líquido projetado por mês</p><div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4">{s.cashflow.map((v,j)=><div key={j} className="rounded-lg border border-slate-100 bg-white px-2 py-1.5"><p className="text-[10px] text-slate-500">{months[j]}</p><p className="text-xs font-bold tabular-nums text-emerald-800">{money(v)}</p></div>)}</div><p className="mt-2 text-[10px] leading-relaxed text-slate-500">Inclui M1 das vendas do mês e parcelas M2+ das vendas anteriores. Pagamentos posteriores a dezembro ficam fora deste quadro.</p></button>})}</section>
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="font-extrabold text-[#1E293F]">Metas que você quer perseguir · {year}</h2><p className="mt-1 text-xs text-slate-500">Cenário selecionado: {scenarios[selectedScenarioIndex]?.title}. Você pode aceitar a recomendação ou editar cada mês.</p></div><button onClick={acceptRecommendation} className="inline-flex items-center gap-2 rounded-xl bg-[#1E293F] px-4 py-2.5 text-xs font-bold text-white"><Check className="h-4 w-4"/>Restaurar metas recomendadas</button></div>{showManualTargets && <><div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{months.map((m,i)=><label key={m} className="text-xs font-bold text-slate-600">{m}/{String(year).slice(-2)}<div className="relative"><span className="absolute left-2.5 top-3 text-xs text-slate-400">R$</span><input className={inputClass+" pl-8"} inputMode="decimal" value={money(targets[i]).replace("R$ ","")} onChange={e=>{const copy=[...targets];copy[i]=parseMoney(e.target.value);setCustomTargets(copy);}}/></div><span className="mt-1 block text-[10px] font-medium text-slate-400">Sugerido: {money(recommendedTargets[i])}</span></label>)}</div></>}<div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-600"><span>Total de vendas planejadas</span><strong className="text-sm text-[#1E293F]">{money(targets.reduce((a,b)=>a+b,0))}</strong></div>{showManualTargets && <div className="mx-4 mb-4 rounded-xl border border-slate-100 bg-slate-50 p-4"><p className={`text-sm font-bold ${goalCoverage>=100?"text-emerald-800":"text-amber-800"}`}>{goalCoverage>=100?"Potencial para atingir a renda desejada":"A projeção fica abaixo da renda desejada"}</p><p className="mt-1 text-xs text-slate-600">Com este cenário e estas metas, a comissão líquida projetada é {money(projectedNet)} no ano, equivalente a {pct(goalCoverage)} dos {money(desiredYearlyNet)} desejados.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={submitBusy} onClick={()=>void submitGoals(targets,true)} className="rounded-xl bg-[#A11C27] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{submitBusy?"Enviando…":"Salvar e enviar para aprovação"}</button><button type="button" onClick={()=>{setCustomTargets([...recommendedTargets]);setSubmitMessage("Valores restaurados para a recomendação. Edite os meses acima se quiser ajustar.");}} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700">Restaurar recomendação e ajustar</button></div></div>}{!showManualTargets && <div className="flex flex-wrap gap-2 p-4 pt-0"><button type="button" disabled={submitBusy} onClick={()=>void submitGoals(recommendedTargets,false)} className="rounded-xl bg-[#A11C27] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{submitBusy?"Enviando…":"Aceitar Metas"}</button><button type="button" onClick={()=>{setCustomTargets([...recommendedTargets]);setShowManualTargets(true);setSubmitMessage("");}} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700">Definir Minhas Metas</button></div>}</section>
    </>}
    <p className="flex items-center gap-2 text-xs leading-relaxed text-slate-500"><Wallet className="h-4 w-4 shrink-0"/>A comissão efetiva aplica a partição cadastrada à comissão total e depois o imposto. Estornos, cancelamentos e alterações nas regras podem mudar os recebimentos reais.</p>
  </main>;
}
