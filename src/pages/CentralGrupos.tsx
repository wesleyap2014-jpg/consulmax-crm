import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Clock3,
  Database,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";

type AnyRow = Record<string, any>;
type MedianSort = "none" | "asc" | "desc";
type GrupoCentral = {
  id: string;
  origem: "bb" | "maggi";
  administradora: string;
  grupo: string;
  nome: string;
  segmento: string;
  creditoMin: number;
  creditoMax: number;
  taxaAdmPct: number | null;
  fundoReservaPct: number | null;
  prazoMax: number;
  maiorPct: number | null;
  menorPct: number | null;
  medianaPct: number | null;
  lanceEmbutidoMaxPct: number | null;
  ativo: boolean;
};

const C = { ruby: "#A11C27", navy: "#1E293F", gold: "#B5A573" };
function brMoney(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 2,
  });
}
function brPct(v?: number | null) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "—";
  const value = Number(v) <= 1 ? Number(v) * 100 : Number(v);
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}
function formatSyncDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Porto_Velho",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(date)
    .replace(",", " às");
}
function n(v: unknown) {
  const value = Number(v || 0);
  return Number.isFinite(value) ? value : 0;
}
function normalizePct(v: unknown) {
  const value = n(v);
  if (!value) return null;
  return value <= 1 ? value * 100 : value;
}
function normalizeSegmento(value: unknown) {
  const raw = String(value || "").trim();
  const map: Record<string, string> = {
    auto_ipca: "Auto IPCA",
    auto_fipe: "Auto FIPE",
    automoveis: "Automóveis",
    imoveis: "Imóveis",
    pesados: "Pesados",
    outros_bens: "Outros Bens",
    motocicleta: "Motocicleta",
  };
  return map[raw] || raw || "Não informado";
}
function creditRangeFromConfig(row: AnyRow) {
  const ranges = Array.isArray(row?.config?.creditRanges)
    ? row.config.creditRanges
    : [];
  const values = ranges
    .map((r: AnyRow) => n(r.valor))
    .filter((v: number) => v > 0);
  const legacyMin = n(row.credito_min);
  const legacyMax = n(row.credito_max);
  if (values.length)
    return { min: Math.min(...values), max: Math.max(...values) };
  return { min: legacyMin || legacyMax || 0, max: legacyMax || legacyMin || 0 };
}
function prazoMaxFrom(row: AnyRow) {
  const rules = Array.isArray(row?.config?.prazoRules)
    ? row.config.prazoRules
    : [];
  const prazos = rules
    .map((r: AnyRow) => n(r.prazo))
    .filter((v: number) => v > 0);
  if (prazos.length) return Math.max(...prazos);
  return n(
    row.prazo_max || row.prazo_restante || row.prazo_original || row.prazo_min,
  );
}
function normalizeFeeDecimal(value: unknown) {
  const parsed = n(value);
  if (!parsed) return null;
  return parsed >= 1 ? parsed / 100 : parsed;
}
function groupFeeDecimal(
  row: AnyRow,
  topLevelKeys: string[],
  configKey: "taxaAdmPct" | "fundoReservaPct",
) {
  const direct = topLevelKeys
    .map((key) => row?.[key])
    .find((value) => n(value) > 0);
  if (direct !== undefined) return normalizeFeeDecimal(direct);

  const rules = Array.isArray(row?.config?.prazoRules)
    ? row.config.prazoRules
    : [];
  const ruleValue = rules
    .map((rule: AnyRow) => rule?.[configKey])
    .find((value: unknown) => n(value) > 0);
  if (ruleValue !== undefined) return normalizeFeeDecimal(ruleValue);

  const ranges = Array.isArray(row?.config?.creditRanges)
    ? row.config.creditRanges
    : [];
  const rangeValue = ranges
    .map((range: AnyRow) => range?.[configKey])
    .find((value: unknown) => n(value) > 0);
  return rangeValue !== undefined ? normalizeFeeDecimal(rangeValue) : null;
}
function lanceLivreFromConfig(row: AnyRow) {
  const opts = Array.isArray(row?.config?.lanceOptions)
    ? row.config.lanceOptions
    : [];
  const livre = opts.find((o: AnyRow) => String(o.key || "").includes("livre"));
  return normalizePct(livre?.pct);
}
function assemblyValue(
  row: AnyRow,
  field: "maiorPct" | "menorPct" | "medianaPct",
) {
  const fromConfig = row?.config?.assemblyResult?.[field];
  if (fromConfig !== undefined && fromConfig !== null)
    return normalizePct(fromConfig);
  if (field === "maiorPct")
    return normalizePct(
      row.maior_pct_contemplado ||
        row.maior_pct_lance_livre ||
        row.maior_lance_livre,
    );
  if (field === "menorPct")
    return normalizePct(
      row.menor_pct_contemplado ||
        row.menor_pct_lance_livre ||
        row.menor_lance_livre,
    );
  return normalizePct(
    row.mediana_pct_contemplado ||
      row.mediana_pct_lance_livre ||
      row.mediana_lance_livre,
  );
}

function toBBGroup(row: AnyRow): GrupoCentral {
  const credit = creditRangeFromConfig(row);
  const minCont = lanceLivreFromConfig(row);
  const maior = assemblyValue(row, "maiorPct");
  const menor = assemblyValue(row, "menorPct") || minCont;
  const medianaFromRobot = assemblyValue(row, "medianaPct");
  const mediana =
    medianaFromRobot ||
    (maior && menor ? (maior + menor) / 2 : maior || menor || minCont || null);
  return {
    id: `bb-${row.id}`,
    origem: "bb",
    administradora: "BB Consórcios",
    grupo: String(row.grupo || "—"),
    nome: String(row.nome_grupo || `Grupo ${row.grupo || ""}`),
    segmento: normalizeSegmento(row.segmento),
    creditoMin: credit.min,
    creditoMax: credit.max,
    taxaAdmPct: groupFeeDecimal(
      row,
      ["taxa_adm_pct", "taxa_administracao_pct", "adm_tax_pct"],
      "taxaAdmPct",
    ),
    fundoReservaPct: groupFeeDecimal(
      row,
      ["fundo_reserva_pct", "fr_tax_pct"],
      "fundoReservaPct",
    ),
    prazoMax: prazoMaxFrom(row),
    maiorPct: maior,
    menorPct: menor,
    medianaPct: mediana,
    lanceEmbutidoMaxPct: normalizePct(
      row.lance_embutido_max_pct || row.config?.maxLanceEmbutidoPct,
    ),
    ativo: row.is_active !== false,
  };
}
function toMaggiGroup(row: AnyRow): GrupoCentral {
  const credit = creditRangeFromConfig(row);
  const maior = normalizePct(
    row.maior_pct_contemplado ||
      row.maior_pct_lance_livre ||
      row.maior_lance_livre,
  );
  const menor = normalizePct(
    row.menor_pct_contemplado ||
      row.menor_pct_lance_livre ||
      row.menor_lance_livre,
  );
  const mediana =
    maior && menor
      ? (maior + menor) / 2
      : maior || menor || lanceLivreFromConfig(row) || null;
  return {
    id: `maggi-${row.id}`,
    origem: "maggi",
    administradora: "Maggi",
    grupo: String(row.grupo || "—"),
    nome: String(row.nome_grupo || `Grupo ${row.grupo || ""}`),
    segmento: normalizeSegmento(row.segmento),
    creditoMin: credit.min,
    creditoMax: credit.max,
    taxaAdmPct: groupFeeDecimal(
      row,
      ["taxa_adm_pct", "taxa_administracao_pct", "adm_tax_pct"],
      "taxaAdmPct",
    ),
    fundoReservaPct: groupFeeDecimal(
      row,
      ["fundo_reserva_pct", "fr_tax_pct"],
      "fundoReservaPct",
    ),
    prazoMax: prazoMaxFrom(row),
    maiorPct: maior,
    menorPct: menor,
    medianaPct: mediana,
    lanceEmbutidoMaxPct: normalizePct(
      row.lance_embutido_max_pct || row.config?.maxLanceEmbutidoPct,
    ),
    ativo: row.is_active !== false,
  };
}
export default function CentralGrupos() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [bb, setBb] = useState<AnyRow[]>([]);
  const [maggi, setMaggi] = useState<AnyRow[]>([]);
  const [query, setQuery] = useState("");
  const [admin, setAdmin] = useState("todas");
  const [status, setStatus] = useState("ativos");
  const [segmento, setSegmento] = useState("todos");
  const [medianSort, setMedianSort] = useState<MedianSort>("none");
  const [lastBBCronSuccess, setLastBBCronSuccess] = useState<string | null>(
    null,
  );
  const [lastMaggiCronSuccess, setLastMaggiCronSuccess] = useState<
    string | null
  >(null);
  const [loadError, setLoadError] = useState("");
  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const [bbRes, maggiRes, bbStatusRes, maggiStatusRes] = await Promise.all([
      supabase
        .from("sim_bb_groups")
        .select("*")
        .order("grupo", { ascending: true }),
      supabase
        .from("sim_maggi_groups")
        .select("*")
        .order("grupo", { ascending: true }),
      supabase
        .from("robot_sync_status")
        .select("last_success_at")
        .eq("key", "bb_groups_cron")
        .maybeSingle(),
      supabase
        .from("robot_sync_status")
        .select("last_success_at")
        .eq("key", "maggi_groups_cron")
        .maybeSingle(),
      ]);
      if (!bbRes.error) setBb((bbRes.data || []) as AnyRow[]);
      if (!maggiRes.error) setMaggi((maggiRes.data || []) as AnyRow[]);
      setLastBBCronSuccess(bbStatusRes.data?.last_success_at || null);
      setLastMaggiCronSuccess(maggiStatusRes.data?.last_success_at || null);
      const error = bbRes.error || maggiRes.error;
      if (error) setLoadError(error.message);
    } catch (error: any) { setLoadError(error?.message || "Falha ao carregar grupos."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  const grupos = useMemo(
    () => [...bb.map(toBBGroup), ...maggi.map(toMaggiGroup)],
    [bb, maggi],
  );
  const segmentos = useMemo(
    () =>
      Array.from(new Set(grupos.map((g) => g.segmento).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      ),
    [grupos],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = grupos.filter((g) => {
      if (admin !== "todas" && g.origem !== admin) return false;
      if (status === "ativos" && !g.ativo) return false;
      if (status === "inativos" && g.ativo) return false;
      if (segmento !== "todos" && g.segmento !== segmento) return false;
      if (!q) return true;
      return `${g.administradora} ${g.grupo} ${g.nome} ${g.segmento}`
        .toLowerCase()
        .includes(q);
    });
    if (medianSort === "none") return list;
    return [...list].sort((a, b) => {
      const av = a.medianaPct ?? Number.POSITIVE_INFINITY;
      const bv = b.medianaPct ?? Number.POSITIVE_INFINITY;
      return medianSort === "asc" ? av - bv : bv - av;
    });
  }, [grupos, query, admin, status, segmento, medianSort]);

  const ativos = grupos.filter((g) => g.ativo).length;
  const comMediana = grupos.filter((g) => g.medianaPct !== null).length;
  const lastBBCronSuccessLabel = formatSyncDate(lastBBCronSuccess);
  const lastMaggiCronSuccessLabel = formatSyncDate(lastMaggiCronSuccess);
  function toggleMedianSort() {
    setMedianSort((current) =>
      current === "none" ? "asc" : current === "asc" ? "desc" : "none",
    );
  }
  if (loading)
    return (
      <div className="p-6 flex items-center gap-2 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin" /> Carregando Central de
        Grupos...
      </div>
    );

  return (
    <div className="p-4 md:p-6 space-y-6">
      <section
        className="rounded-[30px] border p-6 md:p-8 text-white shadow-sm"
        style={{ background: `linear-gradient(135deg, ${C.navy}, ${C.ruby})` }}
      >
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium">
          <Database className="h-3.5 w-3.5" /> Central de Grupos
        </div>
        <h1 className="text-2xl md:text-4xl font-black tracking-tight">
          Grupos ativos e disponíveis para o Radar de Ofertas
        </h1>
        <p className="mt-3 max-w-3xl text-sm md:text-base text-white/80">
          Base consolidada dos grupos BB Consórcios e Maggi para uso no Radar de
          Ofertas.
        </p>
      </section>
      <div className="grid gap-4 md:grid-cols-3">
        <Metric
          title="Total de grupos"
          value={String(grupos.length)}
          hint="BB + Maggi cadastrados"
        />
        <Metric
          title="Grupos ativos"
          value={String(ativos)}
          hint="Entram no Radar de Ofertas"
        />
        <Metric
          title="Com mediana/média"
          value={String(comMediana)}
          hint="Base para ranquear lance livre"
        />
      </div>
      <Card className="rounded-[28px] border bg-white/80 shadow-sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="space-y-1 text-sm text-slate-600">
            <div className="flex items-center gap-2 font-semibold"><Clock3 className="h-4 w-4"/>Últimas atualizações automáticas (RO)</div>
            <div>BB: {lastBBCronSuccessLabel || "Não registrada"} · Maggi: {lastMaggiCronSuccessLabel || "Não registrada"}</div>
          </div>
          <Button className="rounded-2xl text-white" style={{ background: C.ruby }} onClick={() => navigate("/radar-ofertas")}>Abrir Radar <ArrowRight className="ml-2 h-4 w-4"/></Button>
        </CardContent>
      </Card>
      {loadError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Não foi possível atualizar todos os grupos: {loadError}</div>}
      <Card className="rounded-[28px] border bg-white/80 shadow-sm backdrop-blur">
        <CardContent className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5" style={{ color: C.ruby }} />
            <h2 className="font-black" style={{ color: C.navy }}>
              Filtros
            </h2>
          </div>
          <div className="grid gap-3 md:grid-cols-[1.5fr_.8fr_.8fr_.8fr_auto]">
            <label className="relative block">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-2xl border py-2 pl-9 pr-3 text-sm"
                placeholder="Buscar por grupo, segmento ou administradora"
              />
            </label>
            <select
              value={admin}
              onChange={(e) => setAdmin(e.target.value)}
              className="rounded-2xl border px-3 py-2 text-sm"
            >
              <option value="todas">Todas</option>
              <option value="bb">BB Consórcios</option>
              <option value="maggi">Maggi</option>
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-2xl border px-3 py-2 text-sm"
            >
              <option value="ativos">Ativos</option>
              <option value="todos">Todos</option>
              <option value="inativos">Inativos</option>
            </select>
            <select
              value={segmento}
              onChange={(e) => setSegmento(e.target.value)}
              className="rounded-2xl border px-3 py-2 text-sm"
            >
              <option value="todos">Todos segmentos</option>
              {segmentos.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <Button variant="outline" className="rounded-2xl" onClick={load}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Atualizar
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card className="rounded-[28px] border bg-white/80 shadow-sm backdrop-blur">
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full min-w-[1120px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Administradora</th>
                <th className="px-4 py-3">Grupo</th>
                <th className="px-4 py-3">Segmento</th>
                <th className="px-4 py-3">Faixa de crédito</th>
                <th className="px-4 py-3">Taxa Adm.</th>
                <th className="px-4 py-3">FR</th>
                <th className="px-4 py-3">Prazo máx.</th>
                <th className="px-4 py-3">Maior %</th>
                <th className="px-4 py-3">Menor %</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={toggleMedianSort}
                    className="font-bold underline-offset-2 hover:underline"
                  >
                    Mediana{" "}
                    {medianSort === "asc"
                      ? "↑"
                      : medianSort === "desc"
                        ? "↓"
                        : "↕"}
                  </button>
                </th>
                <th className="px-4 py-3">Embutido máx.</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((g) => (
                <tr key={g.id} className="border-t hover:bg-slate-50/70">
                  <td
                    className="px-4 py-3 font-semibold"
                    style={{ color: C.navy }}
                  >
                    {g.administradora}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold">{g.grupo}</div>
                    <div className="max-w-[220px] truncate text-xs text-slate-500">
                      {g.nome}
                    </div>
                  </td>
                  <td className="px-4 py-3">{g.segmento}</td>
                  <td className="px-4 py-3">
                    {brMoney(g.creditoMin)} até {brMoney(g.creditoMax)}
                  </td>
                  <td className="px-4 py-3">{brPct(g.taxaAdmPct)}</td>
                  <td className="px-4 py-3">{brPct(g.fundoReservaPct)}</td>
                  <td className="px-4 py-3">{g.prazoMax || "—"} meses</td>
                  <td className="px-4 py-3">{brPct(g.maiorPct)}</td>
                  <td className="px-4 py-3">{brPct(g.menorPct)}</td>
                  <td className="px-4 py-3 font-bold" style={{ color: C.ruby }}>
                    {brPct(g.medianaPct)}
                  </td>
                  <td className="px-4 py-3">{brPct(g.lanceEmbutidoMaxPct)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${g.ativo ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                    >
                      {g.ativo ? "Ativo" : "Inativo"}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={12}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Nenhum grupo encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
function Metric({
  title,
  value,
  hint,
}: {
  title: string;
  value: string;
  hint: string;
}) {
  return (
    <Card className="rounded-[28px] border bg-white/80 shadow-sm backdrop-blur">
      <CardContent className="p-5">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {title}
        </div>
        <div className="mt-1 text-3xl font-black" style={{ color: C.navy }}>
          {value}
        </div>
        <div className="mt-1 text-xs text-slate-500">{hint}</div>
      </CardContent>
    </Card>
  );
}

