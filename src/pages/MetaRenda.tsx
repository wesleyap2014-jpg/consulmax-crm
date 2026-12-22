import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowDown, Calculator, CalendarDays, Loader2, Sparkles, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

type Rule = { id: string; administradora: string; segmento: string; nome_tabela: string; percent_total: number | null; fluxo_percentuais: number[] | null; is_active: boolean };
type Split = { table_id: string; unit_id: string; seller_id: string | null; seller_pct: number; unit_pct: number };
type Scenario = { title: string; subtitle: string; rule: Rule; sellerPct: number; grossRate: number; netRate: number; gross: number; tax: number; net: number; monthlySales: number; annualSales: number; weightedMonth: number };
const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const money = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);
const pct = (n: number) => `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(n)}%`;
const inputClass = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-lg font-semibold text-[#1E293F] outline-none focus:border-[#B5A573] focus:ring-2 focus:ring-amber-100";

export default function MetaRenda() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sellerName, setSellerName] = useState("");
  const [rules, setRules] = useState<Rule[]>([]);
  const [splits, setSplits] = useState<Split[]>([]);
  const [sellerId, setSellerId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [taxPct, setTaxPct] = useState(0);
  const [incomeText, setIncomeText] = useState("5.000,00");
  const [year, setYear] = useState(new Date().getFullYear() + 1);

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true); setError("");
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) throw authError || new Error("Entre no CRM para acessar esta página.");
        const { data: user, error: userError } = await supabase.from("users").select("id,auth_user_id,nome,unit_id,is_active").eq("auth_user_id", auth.user.id).maybeSingle();
        if (userError || !user) throw userError || new Error("Perfil não encontrado no CRM.");
        if (user.is_active === false) throw new Error("Seu usuário está inativo.");
        const [rulesRes, splitsRes, taxRes] = await Promise.all([
          supabase.from("commission_config_tables").select("id,administradora,segmento,nome_tabela,percent_total,fluxo_percentuais,is_active").eq("is_active", true),
          supabase.from("commission_config_splits").select("table_id,unit_id,seller_id,seller_pct,unit_pct").eq("unit_id", user.unit_id),
          supabase.from("commission_config_settings").select("tax_pct").eq("id", 1).single(),
        ]);
        const err = rulesRes.error || splitsRes.error || taxRes.error;
        if (err) throw err;
        if (live) {
          setSellerId(user.id); setUnitId(user.unit_id || ""); setSellerName(user.nome || "");
          setRules((rulesRes.data || []) as Rule[]); setSplits((splitsRes.data || []) as Split[]); setTaxPct(Number(taxRes.data?.tax_pct || 0));
        }
      } catch (e: any) { if (live) setError(e?.message || "Não foi possível carregar as regras de comissão."); }
      finally { if (live) setLoading(false); }
    })();
    return () => { live = false; };
  }, []);

  const desiredNet = useMemo(() => {
    const normalized = incomeText.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }, [incomeText]);

  const scenarios = useMemo(() => {
    const candidates = rules.flatMap((rule) => {
      const applicable = splits.filter((split) => split.table_id === rule.id && split.unit_id === unitId);
      const exact = applicable.find((split) => split.seller_id === sellerId);
      const unitDefault = applicable.find((split) => split.seller_id == null);
      const split = exact || unitDefault;
      if (!split || Number(rule.percent_total) <= 0) return [];
      const totalPct = Number(rule.percent_total);
      const sellerShare = Number(split.seller_pct);
      const grossRate = totalPct * sellerShare / 100;
      const netRate = grossRate * (1 - taxPct / 100);
      if (netRate <= 0) return [];
      const flow = (rule.fluxo_percentuais || []).map(Number);
      const flowTotal = flow.reduce((sum, value) => sum + Math.max(0, value), 0);
      const weightedMonth = flowTotal > 0 ? flow.reduce((sum, value, index) => sum + Math.max(0, value) * (index + 1), 0) / flowTotal : 99;
      const monthlySales = desiredNet / (netRate / 100);
      const gross = monthlySales * (grossRate / 100);
      const tax = gross * (taxPct / 100);
      return [{ rule, sellerPct: sellerShare, grossRate, netRate, gross, tax, net: gross - tax, monthlySales, annualSales: monthlySales * 12, weightedMonth }];
    });
    if (!candidates.length || desiredNet <= 0) return [] as Scenario[];
    const fastest = [...candidates].sort((a, b) => a.weightedMonth - b.weightedMonth || b.netRate - a.netRate)[0];
    const best = [...candidates].sort((a, b) => b.netRate - a.netRate || a.weightedMonth - b.weightedMonth)[0];
    const worst = [...candidates].sort((a, b) => a.netRate - b.netRate || b.weightedMonth - a.weightedMonth)[0];
    return [
      { ...fastest, title: "Recebimento mais rápido", subtitle: "Tabela com comissão mais concentrada nos primeiros pagamentos" },
      { ...best, title: "Maior potencial de ganho", subtitle: "Maior comissão líquida por real vendido" },
      { ...worst, title: "Pior cenário", subtitle: "Menor comissão líquida; em empate, fluxo mais longo" },
    ];
  }, [rules, splits, sellerId, unitId, taxPct, desiredNet]);

  if (loading) return <div className="flex min-h-[55vh] items-center justify-center gap-2 text-sm text-slate-600"><Loader2 className="h-5 w-5 animate-spin"/> Carregando seus dados de comissão...</div>;
  if (error) return <div role="alert" className="mx-auto mt-8 max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800"><AlertCircle className="mr-2 inline h-5 w-5"/>{error}</div>;

  return <main className="mx-auto max-w-6xl space-y-5 px-1 pb-10">
    <header className="overflow-hidden rounded-3xl bg-[#1E293F] px-5 py-7 text-white shadow-sm sm:px-8">
      <p className="text-xs font-bold uppercase tracking-[.18em] text-[#E0CE8C]">Consulmax · Planejamento de renda</p>
      <h1 className="mt-2 text-2xl font-black sm:text-3xl">Quanto preciso vender para ganhar o que quero?</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-200">Informe sua renda mensal desejada. O cálculo considera as tabelas ativas, sua partição de comissão e os impostos cadastrados no CRM.</p>
      {sellerName && <p className="mt-4 text-xs text-slate-300">Simulação para <strong className="text-white">{sellerName}</strong></p>}
    </header>

    <section className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[1fr_190px_auto] md:items-end sm:p-6">
      <label className="text-sm font-bold text-slate-700">Quanto você quer ganhar líquido por mês?
        <div className="relative"><span className="absolute left-3 top-[17px] text-sm text-slate-400">R$</span><input className={inputClass + " pl-10"} inputMode="decimal" value={incomeText} onChange={(e) => setIncomeText(e.target.value)} aria-label="Renda líquida desejada por mês"/></div>
      </label>
      <label className="text-sm font-bold text-slate-700">Ano da meta
        <select className={inputClass + " text-base"} value={year} onChange={(e) => setYear(Number(e.target.value))}>{[year - 1, year, year + 1, year + 2].map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </label>
      <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900"><Sparkles className="h-4 w-4 shrink-0"/>A simulação não grava nem altera as metas comerciais.</div>
    </section>

    {!scenarios.length ? <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Não encontrei uma tabela ativa com particionamento de comissão para sua unidade. Peça ao administrador para conferir Tabelas/Comissões.</div> : <>
      <div className="grid gap-4 xl:grid-cols-3">
        {scenarios.map((s, i) => <article key={s.title} className={`rounded-3xl border bg-white p-5 shadow-sm ${i === 1 ? "border-[#B5A573] ring-1 ring-[#B5A573]/30" : "border-slate-200"}`}>
          <div className="flex items-start justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-[#A11C27]">Cenário {i + 1}</p><h2 className="mt-1 text-lg font-extrabold text-[#1E293F]">{s.title}</h2></div>{i === 1 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-900">RECOMENDADO</span>}</div>
          <p className="mt-1 min-h-10 text-xs leading-relaxed text-slate-500">{s.subtitle}</p>
          <div className="mt-4 rounded-2xl bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">Vendas necessárias por mês</p><p className="mt-1 text-2xl font-black tabular-nums text-[#1E293F]">{money(s.monthlySales)}</p><p className="mt-1 text-xs text-slate-500">Meta anual: <strong className="text-slate-800">{money(s.annualSales)}</strong></p></div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-xl border border-slate-100 p-2"><p className="text-[10px] text-slate-500">Comissão bruta</p><p className="mt-1 text-xs font-bold text-slate-800">{money(s.gross)}</p></div><div className="rounded-xl border border-slate-100 p-2"><p className="text-[10px] text-slate-500">Impostos</p><p className="mt-1 text-xs font-bold text-rose-700">−{money(s.tax)}</p></div><div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-2"><p className="text-[10px] text-slate-500">Líquido estimado</p><p className="mt-1 text-xs font-bold text-emerald-800">{money(s.net)}</p></div></div>
          <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600"><p className="font-bold text-slate-800">{s.rule.administradora} · {s.rule.nome_tabela}</p><p className="mt-1">{s.rule.segmento} · Comissão total {pct(Number(s.rule.percent_total || 0))} · Partição vendedor {pct(s.sellerPct)} · Imposto {pct(taxPct)}</p><p className="mt-1">Taxa líquida efetiva sobre as vendas: <strong>{pct(s.netRate)}</strong></p></div>
          <details className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600"><summary className="cursor-pointer font-bold text-slate-700">Ver previsão de recebimento</summary><div className="mt-2 space-y-1">{(s.rule.fluxo_percentuais || []).map((flow, j) => <div key={j} className="flex justify-between"><span>M{j + 1} · {pct(Number(flow))} da comissão</span><strong>{money(s.gross * Number(flow) / 100 * (s.sellerPct / 100) * (1 - taxPct / 100))}</strong></div>)}</div></details>
        </article>)}
      </div>
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4"><div><h2 className="flex items-center gap-2 font-extrabold text-[#1E293F]"><CalendarDays className="h-5 w-5 text-[#A11C27]"/>Meta recomendada · {year}</h2><p className="mt-1 text-xs text-slate-500">Meta mensal uniforme pelo cenário de maior potencial de ganho</p></div><span className="rounded-xl bg-[#1E293F] px-3 py-2 text-xs font-bold text-white">{money(scenarios[1].monthlySales)} / mês</span></div>
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{months.map((m) => <div key={m} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3"><p className="text-xs font-bold text-slate-500">{m}/{String(year).slice(-2)}</p><p className="mt-1 text-sm font-extrabold tabular-nums text-[#1E293F]">{money(scenarios[1].monthlySales)}</p></div>)}</div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-500"><Calculator className="h-4 w-4"/>Cálculo: renda líquida desejada ÷ (comissão da tabela × partição do vendedor × (1 − imposto)); meta anual = meta mensal × 12.</div>
      </section>
    </>}
    <p className="flex items-center gap-2 text-xs leading-relaxed text-slate-500"><Wallet className="h-4 w-4 shrink-0"/>Estimativa baseada no recebimento integral da comissão configurada. Estornos, cancelamentos e mudanças nas regras podem alterar o valor efetivamente recebido.</p>
  </main>;
}
