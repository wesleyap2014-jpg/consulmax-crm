import { proposalRevisionKey } from "@/lib/proposalRevisionKey";
import { useProposalStatuses, ProposalStatusIcon, CommissionPreview } from "@/components/propostas/ProMaxProposalTools";
import { normalizedName } from "@/components/propostas/ProposalRevision";
// src/pages/PropostasProMax.tsx
import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ProMaxModelosHub from "./propostas-pro-max/modelos/ProMaxModelosHub";
import ProposalDecisionActions from "@/components/propostas/ProposalDecisionActions";
import {
  ArrowLeft,
  Pencil,
  BarChart3,
  Building2,
  ChevronDown,
  CalendarDays,
  Copy,
  Download,
  Eye,
  FileText,
  Link2,
  Loader2,
  Search,
  Settings2,
  X,
} from "lucide-react";

type SimRow = {
  code: number;
  promax_revision?: number;
  created_at: string;
  admin_id?: string | null;
  lead_id?: string | null;
  lead_nome: string | null;
  lead_telefone: string | null;
  segmento: string | null;
  grupo: string | null;
  credito: number | null;
  prazo_venda: number | null;
  parcela_contemplacao: number | null;
  novo_credito: number | null;
  parcela_escolhida: number | null;
  novo_prazo: number | null;
  parcela_ate_1_ou_2: number | null;
  parcela_demais: number | null;
  valor_categoria?: number | null;
  lance_ofertado_valor?: number | null;
  lance_embutido_valor?: number | null;
  lance_proprio_valor?: number | null;
  lance_embutido_pct?: number | null;
  lance_proprio_pct?: number | null;
  lance_ofertado_pct?: number | null;
  lance_base?: string | null;
  ofert_base?: string | null;
  embut_base?: string | null;
  modelo_lance_base?: string | null;
  administradora?: string | null;
  admin?: string | null;
  vendedor_id?: string | null;
  vendedor_nome?: string | null;
  vendedor_telefone?: string | null;
  vendedor_email?: string | null;
  vendedor_foto_url?: string | null;
  unidade_id?: string | null;
  unidade_nome?: string | null;
  [key: string]: unknown;
};

type ProMaxMetadata = {
  simulation_code: number;
  administradora?: string | null;
  vendedor_id?: string | null;
  vendedor_nome?: string | null;
  vendedor_telefone?: string | null;
  vendedor_email?: string | null;
  vendedor_foto_url?: string | null;
  unidade_id?: string | null;
  unidade_nome?: string | null;
  status?: string | null;
  public_token?: string | null;
};

type ProposalEvent = {
  simulation_code: number | null;
  event_type: "generated" | "sent" | "opened" | "downloaded" | string;
  created_at: string;
};

type Proposal = SimRow & {
  promax?: ProMaxMetadata;
};

type ModelKey = "extrato" | "aquisicao" | "previdencia" | "alav_financeira" | "alav_patrimonial" | "equity";
type ShareModelKey =
  | ModelKey
  | "alav_financeira_tradicional"
  | "alav_patrimonial_tradicional"
  | "alav_patrimonial_otimizada"
  | "equity_direto"
  | "equity_cadenciado";

type ShareResult = {
  link: string;
  pin: string;
  message: string;
};

type UserDirectoryRow = {
  id: string;
  authUserId?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  photoUrl?: string | null;
  unitId?: string | null;
  unitName?: string | null;
  role?: string | null;
  hierarchyLevel?: string | null;
  active?: boolean;
  scopes?: string[];
};

type AdminDirectoryRow = {
  id: string;
  name: string;
  slug?: string | null;
};

type UnitDirectoryRow = {
  id: string;
  name: string;
  active?: boolean;
};

type ProposalParams = {
  selic_anual: number;
  cdi_anual: number;
  reforco_pct: number;
  ipca12m: number;
  igpm12m: number;
  incc12m: number;
  inpc12m: number;
  fin_veic_mensal: number;
  fin_imob_anual: number;
  aluguel_pct: number;
  airbnb_pct: number;
  condominio_pct: number;
  alav_agio_pct: number;
  equity_home_anual: number;
  equity_pronaf_anual: number;
  equity_pronamp_anual: number;
  equity_demais_anual: number;
};

const DEFAULT_PARAMS: ProposalParams = {
  selic_anual: 0.105,
  cdi_anual: 0.104,
  reforco_pct: 0.25,
  ipca12m: 0.045,
  igpm12m: 0.04,
  incc12m: 0.06,
  inpc12m: 0.045,
  fin_veic_mensal: 0.018,
  fin_imob_anual: 0.122,
  aluguel_pct: 0.006,
  airbnb_pct: 0.15,
  condominio_pct: 0.08,
  alav_agio_pct: 0.2,
  equity_home_anual: 0.149,
  equity_pronaf_anual: 0.08,
  equity_pronamp_anual: 0.12,
  equity_demais_anual: 0.18,
};

const C = {
  ruby: "#A11C27",
  navy: "#1E293F",
  gold: "#B5A573",
};

const PROPOSAL_DISCLAIMER =
  "Esta proposta possui caráter exclusivamente informativo e não representa promessa ou garantia de contemplação ou rentabilidade. A contemplação poderá ocorrer antes ou após o prazo estimado, e os resultados efetivos poderão ser inferiores ou superiores aos valores projetados. As simulações apresentadas foram elaboradas com base em premissas, estimativas e dados históricos, que não asseguram a repetição do mesmo desempenho no futuro.";

function PublicDisclaimerGate({ onAccept }: { onAccept: () => void }) {
  return (
    <section className="mx-auto mt-10 max-w-2xl rounded-xl border bg-white p-6 shadow-sm">
      <div className="text-xs font-black uppercase tracking-[.14em] text-slate-500">Aviso importante</div>
      <h1 className="mt-3 text-2xl font-black" style={{ color: C.navy }}>Antes de visualizar a proposta</h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">{PROPOSAL_DISCLAIMER}</p>
      <Button
        type="button"
        className="mt-5 h-11 rounded-lg px-6 text-white"
        style={{ background: C.ruby }}
        onClick={onAccept}
      >
        OK, entendi
      </Button>
    </section>
  );
}

function ConsulmaxLogoMark({ compact = false, featured = false }: { compact?: boolean; featured?: boolean }) {
  const [failed, setFailed] = useState(false);
  const wrapClass = featured
    ? "flex h-24 shrink-0 items-center justify-center overflow-visible lg:w-[380px] xl:w-[460px]"
    : compact
    ? "flex shrink-0 items-center justify-center overflow-visible lg:w-[430px] xl:w-[520px]"
    : "flex shrink-0 items-center justify-center overflow-visible lg:w-[460px]";
  const imgClass = featured
    ? "h-24 w-auto max-w-[460px] scale-[2.45] object-contain drop-shadow-[0_16px_34px_rgba(0,0,0,.24)] md:h-28 md:scale-[2.65]"
    : compact
    ? "h-24 w-auto max-w-[520px] scale-[2.05] object-contain drop-shadow-[0_16px_34px_rgba(0,0,0,.24)] md:h-28 md:scale-[2.2]"
    : "h-28 w-auto max-w-[460px] scale-125 object-contain drop-shadow-[0_16px_34px_rgba(0,0,0,.24)]";

  return (
    <div className={wrapClass}>
      {failed ? (
        <div className="text-center text-3xl font-black tracking-tight text-white drop-shadow-[0_12px_26px_rgba(0,0,0,.24)]">Consulmax</div>
      ) : (
        <img
          src="/logo-consulmax.png"
          alt="Consulmax"
          className={imgClass}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

const PAGE_SIZE = 10;

const SHARE_MODEL_OPTIONS: Array<{ key: ModelKey; label: string }> = [
  { key: "extrato", label: "Extrato" },
  { key: "aquisicao", label: "Aquisição" },
  { key: "previdencia", label: "Previdência" },
  { key: "alav_financeira", label: "Alav. Financeira" },
  { key: "alav_patrimonial", label: "Alav. Patrimonial" },
  { key: "equity", label: "Equity" },
];

const DEFAULT_SHARE_MODELS: ShareModelKey[] = ["extrato"];
const SHARE_MODEL_KEYS = new Set<ShareModelKey>([
  "extrato",
  "aquisicao",
  "previdencia",
  "alav_financeira",
  "alav_financeira_tradicional",
  "alav_patrimonial",
  "alav_patrimonial_tradicional",
  "alav_patrimonial_otimizada",
  "equity",
  "equity_direto",
  "equity_cadenciado",
]);

function onlyNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return 0;
  const cleaned = value
    .replace(/[^0-9,.-]/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function brMoney(value: unknown) {
  return onlyNumber(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}

function normalizeText(value: unknown) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function parseMoneyInput(raw: string): number {
  return Math.max(0, onlyNumber(raw));
}

function formatMoneyDraft(value: number) {
  return brMoney(value);
}

function parsePercentInput(raw: string): number {
  const value = raw.trim().replace(/\s+/g, "");
  if (!value) return 0;
  const hasPercent = value.endsWith("%");
  const number = Number(value.replace("%", "").replace(".", "").replace(",", "."));
  if (!Number.isFinite(number)) return 0;
  if (hasPercent) return number / 100;
  return number > 1 ? number / 100 : number;
}

function formatPercentFraction(value: number) {
  return `${((Number(value) || 0) * 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function randomSlug(length = 8) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(length);
  window.crypto?.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("").toLowerCase();
}

function randomPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function cleanModels(models: string[] | null | undefined): ShareModelKey[] {
  const cleaned = (models || []).filter((model): model is ShareModelKey => SHARE_MODEL_KEYS.has(model as ShareModelKey));
  return cleaned;
}

function formatRondoniaDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Porto_Velho",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date).replace(",", " às");
}

function aggregateProposal(rows: Proposal[]): Proposal | null {
  if (!rows.length) return null;
  if (rows.length === 1) return rows[0];

  const first = rows[0];
  const sum = (key: string) => rows.reduce((total, row) => total + onlyNumber(row[key]), 0);

  return {
    ...first,
    code: Number(String(rows.map((row) => row.code).join("")).slice(0, 12)) || first.code,
    lead_nome: `${first.lead_nome || "Cliente"} - proposta unificada`,
    lead_telefone: first.lead_telefone,
    segmento: "Unificado",
    grupo: rows.map((row) => row.grupo).filter(Boolean).join(" + "),
    administradora: [...new Set(rows.map((row) => getAdminName(row)).filter(Boolean))].join(" + ") || first.administradora,
    credito: sum("credito"),
    valor_categoria: sum("valor_categoria"),
    novo_credito: sum("novo_credito"),
    parcela_ate_1_ou_2: sum("parcela_ate_1_ou_2"),
    parcela_demais: sum("parcela_demais"),
    parcela_escolhida: sum("parcela_escolhida"),
    lance_ofertado_valor: sum("lance_ofertado_valor"),
    lance_embutido_valor: sum("lance_embutido_valor"),
    lance_proprio_valor: sum("lance_proprio_valor"),
    promax: {
      ...first.promax,
      simulation_code: first.code,
      administradora: "Múltiplas propostas",
      cadenced_rows: rows,
    },
  };
}

function rowText(row: Proposal, keys: string[], fallback = "Não informado") {
  for (const key of keys) {
    const value = row.promax?.[key as keyof ProMaxMetadata] ?? row[key];
    if (value !== null && value !== undefined && String(value).trim()) return String(value);
  }
  return fallback;
}

function firstText(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = source[key];
    if (value !== null && value !== undefined && String(value).trim()) return String(value);
  }
  return "";
}

function unitLabel(unitId?: string | null, explicitName?: string | null) {
  if (explicitName?.trim()) return explicitName.trim();
  if (!unitId?.trim()) return "";
  return `Unidade ${unitId.slice(0, 8)}`;
}

function rowIsActive(source: Record<string, unknown>) {
  if ("is_active" in source) return source.is_active !== false;
  if ("ativo" in source) return source.ativo !== false;
  if ("active" in source) return source.active !== false;
  const status = normalizeText(source.status);
  return !status || status === "ativo" || status === "ativa" || status === "active";
}

function revisionRoute(admin: string) {
  const name = normalizedName(admin);
  if (name.includes("embracon")) return "/simuladores/embracon";
  if (name.includes("maggi")) return "/simuladores/maggi";
  if (name.includes("banco do brasil") || name.includes("bb consorcios") || name === "bb") return "/simuladores/bb-consorcios";
  return "";
}

function getAdminName(row: Proposal) {
  const explicit = rowText(
    row,
    [
      "administradora",
      "admin",
      "admin_name",
      "administradora_nome",
      "nome_administradora",
      "adminName",
      "administrator",
      "administrator_name",
      "source_admin",
    ],
    ""
  );
  if (explicit) return explicit;

  return "Não informado";
}

function adminIdFromRow(row: Proposal) {
  return firstText(row, ["admin_id", "administradora_id", "administrator_id"]);
}

function userIdFromRow(row: Proposal) {
  return firstText(row, ["vendedor_id", "seller_id", "consultor_id", "user_id", "usuario_id", "created_by", "owner_id"]);
}

function getSellerName(row: Proposal, usersById: Map<string, UserDirectoryRow>) {
  const explicit = rowText(row, ["vendedor_nome", "seller_name", "consultor_nome", "usuario_nome", "created_by_name"], "");
  if (explicit) return explicit;
  const userId = userIdFromRow(row);
  return usersById.get(userId)?.name || "";
}

function getUnitName(row: Proposal, usersById: Map<string, UserDirectoryRow>) {
  const explicit = rowText(row, ["unidade_nome", "unidade", "unit_name", "filial_nome"], "");
  if (explicit) return explicit;
  const userId = userIdFromRow(row);
  return usersById.get(userId)?.unitName || "";
}

function creditoContratado(row: Proposal) {
  return onlyNumber(row.credito) || onlyNumber(row.valor_categoria) || onlyNumber(row.novo_credito);
}

function normalizeFraction(value: unknown) {
  const parsed = onlyNumber(value);
  if (!parsed) return 0;
  return parsed > 1 ? parsed / 100 : parsed;
}

function baseUsesCategory(value: unknown) {
  const normalized = normalizeText(value);
  return (
    normalized.includes("categoria") ||
    normalized.includes("valor_categoria") ||
    normalized.includes("valor categoria") ||
    normalized.includes("parcela_termo") ||
    normalized.includes("termo") ||
    normalized.includes("taxa")
  );
}

function categoryForCredit(row: Proposal, credit: number) {
  const category = onlyNumber(row.valor_categoria);
  const contracted = creditoContratado(row);
  if (category > 0 && contracted > 0) return credit * (category / contracted);

  const adm = normalizeFraction(row.adm_tax_pct);
  const fr = normalizeFraction(row.fr_tax_pct);
  return credit * (1 + adm + fr);
}

function bidBaseValue(row: Proposal, baseKey: string, credit: number) {
  return baseUsesCategory(baseKey) ? categoryForCredit(row, credit) : credit;
}

function embeddedBidValue(row: Proposal) {
  const saved = onlyNumber(row.lance_embutido_valor);
  if (saved > 0) return saved;

  const credit = creditoContratado(row);
  const baseKey = firstText(row, ["embut_base", "lance_base", "modelo_lance_base"]);
  const base = bidBaseValue(row, baseKey, credit);
  return base * normalizeFraction(row.lance_embutido_pct);
}

function parcelaInicial(row: Proposal) {
  return onlyNumber(row.parcela_ate_1_ou_2) || onlyNumber(row.parcela_escolhida) || onlyNumber(row.parcela_contemplacao);
}

function demaisParcelas(row: Proposal) {
  return onlyNumber(row.parcela_demais) || onlyNumber(row.parcela_escolhida) || parcelaInicial(row);
}

function creditoLiquido(row: Proposal) {
  const novoCredito = onlyNumber(row.novo_credito);
  if (novoCredito > 0) return novoCredito;
  const contratado = creditoContratado(row);
  const embutido = embeddedBidValue(row);
  return Math.max(0, contratado - embutido);
}

function tipoLance(row: Proposal) {
  const proprio = onlyNumber(row.lance_proprio_valor);
  const embutido = onlyNumber(row.lance_embutido_valor);
  const total = onlyNumber(row.lance_ofertado_valor);
  if (proprio > 0 && embutido > 0) return "Proprio + embutido";
  if (embutido > 0) return "Embutido";
  if (proprio > 0) return "Proprio";
  if (total > 0) return "Lance informado";
  return "Sem lance";
}

function proposalLink(row: Proposal) {
  const token = row.promax?.public_token;
  if (token) return `${window.location.origin}/propostas-pro-max/publica/${token}`;
  return `${window.location.origin}/propostas-pro-max/${row.code}`;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfWeek() {
  const d = startOfToday();
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return d;
}

function startOfMonth() {
  const d = startOfToday();
  d.setDate(1);
  return d;
}

function isAfter(value: string | null | undefined, start: Date) {
  if (!value) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date >= start;
}

function KpiCard({ title, generated, sent, opened }: { title: string; generated: number; sent: number; opened: number }) {
  return (
    <div className="rounded-lg border bg-white/95 p-4 shadow-sm">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-slate-500">
        <CalendarDays className="h-4 w-4" /> {title}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div>
          <div className="text-xs text-slate-500">Geradas</div>
          <div className="text-xl font-black" style={{ color: C.navy }}>{generated}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Enviadas</div>
          <div className="text-xl font-black" style={{ color: C.ruby }}>{sent}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Abertas</div>
          <div className="text-xl font-black" style={{ color: C.gold }}>{opened}</div>
        </div>
      </div>
    </div>
  );
}

function ParamInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(formatPercentFraction(value));

  useEffect(() => {
    setDraft(formatPercentFraction(value));
  }, [value]);

  function commit() {
    const parsed = parsePercentInput(draft);
    const formatted = formatPercentFraction(parsed);
    setDraft(formatted);
    if (parsed !== value) onChange(parsed);
  }

  return (
    <label className="space-y-1 text-xs font-semibold text-slate-600">
      <span>{label}</span>
      <Input
        className="h-10 rounded-lg"
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

function MoneyParamInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(formatMoneyDraft(value));

  useEffect(() => {
    setDraft(formatMoneyDraft(value));
  }, [value]);

  function commit() {
    const parsed = parseMoneyInput(draft);
    setDraft(formatMoneyDraft(parsed));
    if (parsed !== value) onChange(parsed);
  }

  return (
    <label className="space-y-1 text-xs font-semibold text-slate-600">
      <span>{label}</span>
      <Input
        className="h-10 rounded-lg"
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

function PublicProposalCard({ row, onOpen }: { row: Proposal; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="rounded-xl border bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-black uppercase tracking-[.12em] text-slate-500">Proposta #{row.code}</div>
          <div className="mt-1 text-lg font-black" style={{ color: C.navy }}>{row.lead_nome || "Cliente"}</div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black" style={{ color: C.ruby }}>
          {row.segmento || "Proposta"}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">Crédito contratado</div>
          <div className="font-black" style={{ color: C.navy }}>{brMoney(creditoContratado(row))}</div>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">Crédito líquido</div>
          <div className="font-black" style={{ color: C.ruby }}>{brMoney(creditoLiquido(row))}</div>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">Parcela inicial</div>
          <div className="font-black" style={{ color: C.navy }}>{brMoney(parcelaInicial(row))}</div>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs font-semibold text-slate-500">Administradora</div>
          <div className="font-black" style={{ color: C.gold }}>{getAdminName(row)}</div>
        </div>
      </div>

      <div className="mt-4 text-xs font-black uppercase tracking-[.1em]" style={{ color: C.ruby }}>
        Ver detalhes
      </div>
    </button>
  );
}

function SelectFilter({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  label: string;
}) {
  return (
    <label className="space-y-1 text-xs font-semibold text-slate-600">
      <span>{label}</span>
      <select
        className="h-10 w-full rounded-lg border bg-white px-3 text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="todos">Todos</option>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

export default function PropostasProMax() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const activeCode = params.code ? Number(params.code) : null;
  const shareSlug = params.shareSlug || "";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Proposal[]>([]);
  const [events, setEvents] = useState<ProposalEvent[]>([]);
  const [users, setUsers] = useState<UserDirectoryRow[]>([]);
  const [unitRows, setUnitRows] = useState<UnitDirectoryRow[]>([]);
  const [q, setQ] = useState(() => new URLSearchParams(location.search).get("codigo") || "");
  const [selected, setSelected] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const [unitFilter, setUnitFilter] = useState("todos");
  const [sellerFilter, setSellerFilter] = useState("todos");
  const [adminFilter, setAdminFilter] = useState("todos");
  const [segmentFilter, setSegmentFilter] = useState("todos");
  const [paramsOpen, setParamsOpen] = useState(false);
  const [proposalParams, setProposalParams] = useState<ProposalParams>(DEFAULT_PARAMS);
  const [paramsSaving, setParamsSaving] = useState(false);
  const [shareRows, setShareRows] = useState<Proposal[]>([]);
  const [shareModels, setShareModels] = useState<ShareModelKey[]>(DEFAULT_SHARE_MODELS);
  const [shareViewMode, setShareViewMode] = useState<"grouped" | "individual">("grouped");
  const [shareResult, setShareResult] = useState<ShareResult | null>(null);
  const [shareSaving, setShareSaving] = useState(false);
  const [publicPin, setPublicPin] = useState("");
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicRows, setPublicRows] = useState<Proposal[]>([]);
  const [publicAllowedModels, setPublicAllowedModels] = useState<ShareModelKey[]>(DEFAULT_SHARE_MODELS);
  const [publicViewMode, setPublicViewMode] = useState<"grouped" | "individual">("grouped");
  const [publicActiveCode, setPublicActiveCode] = useState<number | null>(null);
  const [publicDisclaimerAccepted, setPublicDisclaimerAccepted] = useState(false);
  const [publicError, setPublicError] = useState("");

  useEffect(() => {
    let alive = true;

    async function load() {
      setLoading(true);
      setError("");

      if (shareSlug) {
        const paramsRes = await supabase
          .from("proposal_pro_max_parameters")
          .select("params")
          .eq("id", "global")
          .maybeSingle();

        if (!alive) return;
        if (!paramsRes.error && paramsRes.data?.params) {
          setProposalParams({ ...DEFAULT_PARAMS, ...(paramsRes.data.params as Partial<ProposalParams>) });
        }
        setLoading(false);
        return;
      }

      const { data, error: rowsError } = await supabase
        .from("sim_simulations")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000);

      if (rowsError) {
        if (!alive) return;
        setError(rowsError.message);
        setLoading(false);
        return;
      }

      const codes = ((data || []) as SimRow[]).map((row) => row.code).filter(Boolean);
      const leadIds = [
        ...new Set(((data || []) as SimRow[]).map((row) => String(row.lead_id || "")).filter(Boolean)),
      ];
      const metadataByCode = new Map<number, ProMaxMetadata>();
      const eventsList: ProposalEvent[] = [];
      const userDirectory: UserDirectoryRow[] = [];
      const unitDirectory: UnitDirectoryRow[] = [];
      const unitNameById = new Map<string, string>();
      const adminDirectory = new Map<string, AdminDirectoryRow>();
      const ownerByLeadId = new Map<string, string>();

      if (codes.length) {
        const metadataRes = await supabase
          .from("proposal_pro_max_metadata")
          .select("*")
          .in("simulation_code", codes);

        if (!metadataRes.error) {
          for (const item of (metadataRes.data || []) as ProMaxMetadata[]) {
            metadataByCode.set(item.simulation_code, item);
          }
        }

        const eventsRes = await supabase
          .from("proposal_pro_max_events")
          .select("simulation_code,event_type,created_at")
          .in("simulation_code", codes);

        if (!eventsRes.error) eventsList.push(...((eventsRes.data || []) as ProposalEvent[]));
      }

      for (const table of ["units", "unidades", "filiais"]) {
        const unitsRes = await supabase.from(table).select("*").limit(1000);
        if (unitsRes.error || !unitsRes.data?.length) continue;

        for (const item of unitsRes.data as Record<string, unknown>[]) {
          const id = firstText(item, ["id", "unit_id", "unidade_id", "filial_id"]);
          const name = firstText(item, ["nome", "name", "nome_unidade", "unidade", "filial", "title", "razao_social"]);
          if (!id || !name || !rowIsActive(item)) continue;

          unitDirectory.push({ id, name, active: true });
          unitNameById.set(id, name);
        }

        if (unitDirectory.length) break;
      }

      const usersRes = await supabase
        .from("users")
        .select("*")
        .eq("is_active", true)
        .order("nome", { ascending: true })
        .limit(1000);

      if (!usersRes.error) {
        for (const item of (usersRes.data || []) as Record<string, unknown>[]) {
          const id = firstText(item, ["id"]);
          const authUserId = firstText(item, ["auth_user_id"]) || null;
          const name = firstText(item, ["nome", "email"]);
          const unitId = firstText(item, ["unit_id"]) || null;
          const resolvedUnitName = unitDirectory.length
            ? unitNameById.get(unitId || "") || ""
            : unitLabel(unitId);
          const role = firstText(item, ["user_role", "role"]) || null;

          if (!id || !name) continue;

          userDirectory.push({
            id,
            authUserId,
            name,
            email: firstText(item, ["email"]) || null,
            phone: firstText(item, ["phone", "telefone"]) || null,
            photoUrl: firstText(item, ["avatar_url", "photo_url", "foto_url", "profile_photo_url", "image_url", "picture", "foto", "avatar"]) || null,
            unitId,
            unitName: resolvedUnitName,
            role,
            hierarchyLevel: firstText(item, ["hierarchy_level"]) || null,
            active: item.is_active !== false,
            scopes: Array.isArray(item.scopes) ? (item.scopes as string[]) : [],
          });
        }
      }

      const adminsRes = await supabase
        .from("sim_admins")
        .select("id,name,slug")
        .order("name", { ascending: true });

      if (!adminsRes.error) {
        for (const item of (adminsRes.data || []) as Record<string, unknown>[]) {
          const id = firstText(item, ["id"]);
          const name = firstText(item, ["name", "nome", "slug"]);
          if (!id || !name) continue;

          adminDirectory.set(id, {
            id,
            name,
            slug: firstText(item, ["slug"]) || null,
          });
        }
      }

      if (leadIds.length) {
        const opportunitiesRes = await supabase
          .from("opportunities")
          .select("lead_id,vendedor_id,owner_id,updated_at,created_at")
          .in("lead_id", leadIds)
          .order("updated_at", { ascending: false });

        if (!opportunitiesRes.error) {
          for (const item of (opportunitiesRes.data || []) as Record<string, unknown>[]) {
            const leadId = firstText(item, ["lead_id"]);
            const ownerId = firstText(item, ["vendedor_id", "owner_id"]);
            if (leadId && ownerId && !ownerByLeadId.has(leadId)) ownerByLeadId.set(leadId, ownerId);
          }
        }

        const leadsRes = await supabase
          .from("leads")
          .select("id,owner_id")
          .in("id", leadIds);

        if (!leadsRes.error) {
          for (const item of (leadsRes.data || []) as Record<string, unknown>[]) {
            const leadId = firstText(item, ["id"]);
            const ownerId = firstText(item, ["owner_id"]);
            if (leadId && ownerId && !ownerByLeadId.has(leadId)) ownerByLeadId.set(leadId, ownerId);
          }
        }

        const clientesRes = await supabase
          .from("clientes")
          .select("lead_id,vendedor_auth_user_id,created_by,updated_at")
          .in("lead_id", leadIds)
          .order("updated_at", { ascending: false });

        if (!clientesRes.error) {
          for (const item of (clientesRes.data || []) as Record<string, unknown>[]) {
            const leadId = firstText(item, ["lead_id"]);
            const ownerId = firstText(item, ["vendedor_auth_user_id", "created_by"]);
            if (leadId && ownerId && !ownerByLeadId.has(leadId)) ownerByLeadId.set(leadId, ownerId);
          }
        }
      }

      const paramsRes = await supabase
        .from("proposal_pro_max_parameters")
        .select("params")
        .eq("id", "global")
        .maybeSingle();

      if (!alive) return;

      const usersByAnyId = new Map<string, UserDirectoryRow>();
      for (const user of userDirectory) {
        usersByAnyId.set(user.id, user);
        if (user.authUserId) usersByAnyId.set(user.authUserId, user);
      }

      setRows(
        ((data || []) as SimRow[]).map((row) => {
          const metadata = metadataByCode.get(row.code);
          const adminName = metadata?.administradora || adminDirectory.get(adminIdFromRow(row))?.name || null;
          const leadOwnerId = row.lead_id ? ownerByLeadId.get(row.lead_id) : "";
          const sellerId = metadata?.vendedor_id || row.vendedor_id || leadOwnerId || null;
          const seller = sellerId ? usersByAnyId.get(sellerId) : null;

          return {
            ...row,
            administradora: adminName,
            vendedor_id: sellerId,
            vendedor_nome: metadata?.vendedor_nome || row.vendedor_nome || seller?.name || null,
            vendedor_telefone: metadata?.vendedor_telefone || row.vendedor_telefone || seller?.phone || null,
            vendedor_email: metadata?.vendedor_email || row.vendedor_email || seller?.email || null,
            vendedor_foto_url: metadata?.vendedor_foto_url || row.vendedor_foto_url || seller?.photoUrl || null,
            unidade_id: metadata?.unidade_id || row.unidade_id || seller?.unitId || null,
            unidade_nome: metadata?.unidade_nome || row.unidade_nome || seller?.unitName || null,
            promax: metadata,
          };
        })
      );
      setEvents(eventsList);
      setUsers(userDirectory);
      setUnitRows(unitDirectory);
      if (!paramsRes.error && paramsRes.data?.params) {
        setProposalParams({ ...DEFAULT_PARAMS, ...(paramsRes.data.params as Partial<ProposalParams>) });
      }
      setLoading(false);
    }

    load();

    return () => {
      alive = false;
    };
  }, [shareSlug]);

  const usersById = useMemo(() => {
    const map = new Map<string, UserDirectoryRow>();
    for (const user of users) {
      map.set(user.id, user);
      if (user.authUserId) map.set(user.authUserId, user);
    }
    return map;
  }, [users]);

  const options = useMemo(() => {
    const unitOptions = new Set<string>();
    const sellers = new Set<string>();
    const admins = new Set<string>();
    const segments = new Set<string>();

    const selectedUnitUsers = users.filter((user) => unitFilter === "todos" || user.unitName === unitFilter);

    for (const unit of unitRows) {
      if (unit.name) unitOptions.add(unit.name);
    }

    for (const user of users) {
      if (user.unitName) unitOptions.add(user.unitName);
    }

    for (const user of selectedUnitUsers) {
      if (user.name) sellers.add(user.name);
    }

    for (const row of rows) {
      const unitName = getUnitName(row, usersById);
      const sellerName = getSellerName(row, usersById);

      unitOptions.add(unitName);
      if (unitFilter === "todos" || unitName === unitFilter) sellers.add(sellerName);
      admins.add(getAdminName(row));
      segments.add(row.segmento || "");
    }

    const clean = (set: Set<string>) => [...set].filter(Boolean).sort((a, b) => a.localeCompare(b));
    return {
      units: clean(unitOptions),
      sellers: clean(sellers),
      admins: clean(admins),
      segments: clean(segments),
    };
  }, [rows, unitFilter, unitRows, users, usersById]);

  useEffect(() => {
    if (sellerFilter !== "todos" && !options.sellers.includes(sellerFilter)) {
      setSellerFilter("todos");
    }
  }, [options.sellers, sellerFilter]);

  const filteredRows = useMemo(() => {
    const query = normalizeText(q);

    return rows.filter((row) => {
      const adminName = getAdminName(row);
      const sellerName = getSellerName(row, usersById);
      const unitName = getUnitName(row, usersById);

      if (unitFilter !== "todos" && unitName !== unitFilter) return false;
      if (sellerFilter !== "todos" && sellerName !== sellerFilter) return false;
      if (adminFilter !== "todos" && adminName !== adminFilter) return false;
      if (segmentFilter !== "todos" && (row.segmento || "") !== segmentFilter) return false;

      if (!query) return true;

      const searchable = [
        row.code,
        row.lead_nome,
        row.lead_telefone,
        row.segmento,
        row.grupo,
        adminName,
        sellerName,
        unitName,
      ].map(normalizeText).join(" ");

      return searchable.includes(query);
    });
  }, [adminFilter, q, rows, segmentFilter, sellerFilter, unitFilter, usersById]);

  const activeRow = useMemo(() => rows.find((row) => row.code === activeCode) || null, [activeCode, rows]);
  const selectedRows = useMemo(() => rows.filter((row) => selected.includes(row.code)), [rows, selected]);
  const unifiedCodes = useMemo(() => {
    const search = new URLSearchParams(location.search);
    const raw = search.get("codes") || "";
    return raw.split(",").map((code) => Number(code.trim())).filter((code) => Number.isFinite(code));
  }, [location.search]);
  const unifiedRows = useMemo(() => rows.filter((row) => unifiedCodes.includes(row.code)), [rows, unifiedCodes]);
  const unifiedRow = useMemo(() => aggregateProposal(unifiedRows), [unifiedRows]);
  const totalCredit = useMemo(() => filteredRows.reduce((sum, row) => sum + creditoContratado(row), 0), [filteredRows]);
  const totalLiquidCredit = useMemo(() => filteredRows.reduce((sum, row) => sum + creditoLiquido(row), 0), [filteredRows]);
  const selectedTotalCredit = useMemo(() => selectedRows.reduce((sum, row) => sum + creditoContratado(row), 0), [selectedRows]);
  const filteredCodeSet = useMemo(() => new Set(filteredRows.map((row) => row.code)), [filteredRows]);
  const filteredEvents = useMemo(
    () => events.filter((event) => event.simulation_code !== null && filteredCodeSet.has(event.simulation_code)),
    [events, filteredCodeSet]
  );
  const totalSent = useMemo(
    () => new Set(filteredEvents.filter((event) => event.event_type === "sent").map((event) => event.simulation_code)).size,
    [filteredEvents]
  );
  const totalOpened = useMemo(
    () => new Set(filteredEvents.filter((event) => event.event_type === "opened").map((event) => event.simulation_code)).size,
    [filteredEvents]
  );
  const openedStats = useMemo(() => {
    const map = new Map<number, { count: number; lastOpenedAt: string }>();
    for (const event of events) {
      if (event.event_type !== "opened" || event.simulation_code === null) continue;
      const current = map.get(event.simulation_code);
      if (!current || new Date(event.created_at).getTime() > new Date(current.lastOpenedAt).getTime()) {
        map.set(event.simulation_code, { count: (current?.count || 0) + 1, lastOpenedAt: event.created_at });
      } else if (current) {
        current.count += 1;
      }
    }
    return map;
  }, [events]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(
    () => filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredRows, page]
  );

  const { statuses, error: statusError } = useProposalStatuses(paginatedRows.map(row => row.code));
  const [commissionRow, setCommissionRow] = useState<Proposal | null>(null);

  useEffect(() => {
    setPage(1);
  }, [adminFilter, q, segmentFilter, sellerFilter, unitFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const kpis = useMemo(() => {
    const ranges = [
      { key: "today", title: "Hoje", start: startOfToday() },
      { key: "week", title: "Semana", start: startOfWeek() },
      { key: "month", title: "Mês", start: startOfMonth() },
    ];

    return ranges.map((range) => ({
      ...range,
      generated: filteredRows.filter((row) => isAfter(row.created_at, range.start)).length,
      sent: filteredEvents.filter((event) => event.event_type === "sent" && isAfter(event.created_at, range.start)).length,
      opened: new Set(
        filteredEvents
          .filter((event) => event.event_type === "opened" && event.simulation_code !== null && isAfter(event.created_at, range.start))
          .map((event) => event.simulation_code)
      ).size,
    }));
  }, [filteredEvents, filteredRows]);

  function toggleSelected(code: number) {
    setSelected((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]));
  }

  function openShareDialog(targetRows: Proposal[]) {
    setShareRows(targetRows);
    setShareModels(DEFAULT_SHARE_MODELS);
    setShareViewMode(targetRows.length > 1 ? "grouped" : "individual");
    setShareResult(null);
  }

  function toggleShareModel(model: ModelKey) {
    setShareModels((prev) => {
      if (prev.includes(model)) {
        return prev.filter((item) => !String(item).startsWith(model));
      }

      if (model === "alav_financeira") {
        return [...prev, "alav_financeira", "alav_financeira_tradicional"];
      }

      if (model === "alav_patrimonial") {
        return [...prev, "alav_patrimonial", "alav_patrimonial_tradicional", "alav_patrimonial_otimizada"];
      }

      if (model === "equity") {
        return [...prev, "equity", "equity_direto", "equity_cadenciado"];
      }

      return [...prev, model];
    });
  }

  function toggleAllShareModels() {
    setShareModels((prev) => {
      const all = Array.from(SHARE_MODEL_KEYS);
      return prev.length === all.length ? [] : all;
    });
  }

  function toggleShareSubModel(model: ShareModelKey, parent: ModelKey) {
    setShareModels((prev) => {
      const next = prev.includes(model) ? prev.filter((item) => item !== model) : [...prev, model];
      const parentSubs = next.filter((item) => String(item).startsWith(`${parent}_`) && item !== parent);
      if (!next.includes(parent)) next.push(parent);
      if (!parentSubs.length && prev.includes(model)) return prev;
      return next;
    });
  }

  function shareMessage(targetRows: Proposal[], link: string, pin: string) {
    const lead = targetRows[0]?.lead_nome || "cliente";
    const title = targetRows.length > 1 ? "suas propostas Consulmax" : "sua proposta Consulmax";
    return [
      `Olá, ${lead}. Segue ${title}:`,
      "",
      `Acesse: ${link}`,
      `Senha: ${pin}`,
      "",
      "Clique no link e digite a senha para visualizar a proposta.",
    ].join("\n");
  }

  async function createShare(openWhatsapp = false) {
    if (!shareRows.length) return;

    setShareSaving(true);
    const authRes = await supabase.auth.getUser();
    const codes = shareRows.map((row) => row.code);
    const pin = randomPin();
    const slug = randomSlug();
    const payload = {
      public_slug: slug,
      access_pin: pin,
      title: shareRows.length > 1 ? `Propostas ${codes.join(", ")}` : `Proposta #${codes[0]}`,
      simulation_codes: codes,
      allowed_models: cleanModels(shareModels),
      view_mode: shareViewMode,
      consultant: {
        vendedor_nome: shareRows[0]?.vendedor_nome || shareRows[0]?.promax?.vendedor_nome || null,
        vendedor_telefone: shareRows[0]?.vendedor_telefone || shareRows[0]?.promax?.vendedor_telefone || null,
        vendedor_email: shareRows[0]?.vendedor_email || shareRows[0]?.promax?.vendedor_email || null,
        vendedor_foto_url: shareRows[0]?.vendedor_foto_url || shareRows[0]?.promax?.vendedor_foto_url || null,
      },
      total_credito: shareRows.reduce((sum, row) => sum + creditoContratado(row), 0),
      total_credito_liquido: shareRows.reduce((sum, row) => sum + creditoLiquido(row), 0),
      created_by: authRes.data.user?.id ?? null,
    };

    if (!payload.allowed_models.length) {
      setShareSaving(false);
      alert("Selecione pelo menos um modelo para o cliente visualizar.");
      return;
    }

    const { error: insertError } = await supabase.from("proposal_pro_max_shares").insert(payload);

    if (insertError) {
      setShareSaving(false);
      alert(`Não foi possível criar o link seguro: ${insertError.message}`);
      return;
    }

    await supabase.from("proposal_pro_max_events").insert(
      codes.map((code) => ({
        simulation_code: code,
        event_type: "sent",
        channel: openWhatsapp ? "whatsapp" : "link",
        metadata: { public_slug: slug, allowed_models: payload.allowed_models },
      }))
    );

    const link = `${window.location.origin}/pm/${slug}`;
    const message = shareMessage(shareRows, link, pin);
    await navigator.clipboard?.writeText(message);
    setEvents((prev) => [
      ...prev,
      ...codes.map((code) => ({ simulation_code: code, event_type: "sent", created_at: new Date().toISOString() })),
    ]);
    setShareResult({ link, pin, message });
    setShareSaving(false);

    if (openWhatsapp) {
      const phone = shareRows.length === 1 ? String(shareRows[0].lead_telefone || "").replace(/\D/g, "") : "";
      const normalizedPhone = phone ? (phone.startsWith("55") ? phone : `55${phone}`) : "";
      const url = normalizedPhone
        ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`
        : `https://wa.me/?text=${encodeURIComponent(message)}`;
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  useEffect(() => {
    if (!shareSlug || publicPin.length !== 4 || !publicRows.length) return;
    let active = true, busy = false;
    const current = proposalRevisionKey(publicRows);
    async function check() {
      if (busy) return;
      busy = true;
      try {
        const response = await fetch("/api/propostas-pro-max/public-revision", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: shareSlug, pin: publicPin })
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!active || data.revisionKey === current) return;
        const refreshed = await supabase.rpc("open_proposal_pro_max_share", { p_slug: shareSlug, p_pin: publicPin });
        if (active && !refreshed.error && refreshed.data?.ok) {
          setPublicRows((refreshed.data.rows || []) as Proposal[]);
          setProposalParams({ ...DEFAULT_PARAMS, ...(refreshed.data.params || {}) });
        }
      } catch { /* Uma próxima consulta tentará novamente. */ }
      finally { busy = false; }
    }
    const timer = window.setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [shareSlug, publicPin, publicRows]);

  async function unlockPublicShare() {
    if (!shareSlug || publicPin.length < 4) return;

    setPublicLoading(true);
    setPublicError("");

    const { data, error: rpcError } = await supabase.rpc("open_proposal_pro_max_share", {
      p_slug: shareSlug,
      p_pin: publicPin,
    });

    if (rpcError || !data?.ok) {
      setPublicError("Senha inválida ou link expirado.");
      setPublicLoading(false);
      return;
    }

    const response = data as {
      rows?: Proposal[];
      params?: Partial<ProposalParams>;
      share?: { allowed_models?: string[]; view_mode?: "grouped" | "individual" };
    };

    setPublicRows((response.rows || []) as Proposal[]);
    setPublicAllowedModels(cleanModels(response.share?.allowed_models));
    setPublicViewMode(response.share?.view_mode === "individual" ? "individual" : "grouped");
    setPublicActiveCode(null);
    setPublicDisclaimerAccepted(false);
    setProposalParams({ ...DEFAULT_PARAMS, ...(response.params || {}) });
    setPublicLoading(false);
  }

  async function persistProposalParams(next: ProposalParams) {
    setParamsSaving(true);
    const authRes = await supabase.auth.getUser();
    const { data: saved, error: saveError } = await supabase
      .from("proposal_pro_max_parameters")
      .upsert(
        {
          id: "global",
          params: next,
          updated_by: authRes.data.user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("params")
      .single();

    if (saveError) {
      alert(`Não foi possível salvar os parâmetros: ${saveError.message}`);
    } else if (saved?.params) {
      setProposalParams({ ...DEFAULT_PARAMS, ...(saved.params as Partial<ProposalParams>) });
    }
    setParamsSaving(false);
  }

  function updateProposalParam<K extends keyof ProposalParams>(key: K, value: ProposalParams[K]) {
    setProposalParams((prev) => {
      const next = { ...prev, [key]: value };
      persistProposalParams(next);
      return next;
    });
  }

  async function copyLink(row: Proposal) {
    const link = proposalLink(row);
    await navigator.clipboard?.writeText(link);
  }

  async function markSent(row: Proposal) {
    await supabase.from("proposal_pro_max_events").insert({
      simulation_code: row.code,
      event_type: "sent",
      channel: "manual",
    });
    setEvents((prev) => [...prev, { simulation_code: row.code, event_type: "sent", created_at: new Date().toISOString() }]);
  }

  async function generatePdf(targetRows: Proposal[], fileName: string) {
    const { default: jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 54;

    doc.setFillColor(30, 41, 63);
    doc.rect(0, 0, pageWidth, 92, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text(targetRows.length > 1 ? "Propostas Pró Max - Unificadas" : "Proposta Pró Max", 36, y);
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 36, y + 18);

    y = 128;
    doc.setTextColor(30, 41, 63);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`Resumo: ${targetRows.length} proposta(s) | Crédito total ${brMoney(targetRows.reduce((sum, row) => sum + creditoContratado(row), 0))}`, 36, y);
    y += 28;

    for (const row of targetRows) {
      if (y > 720) {
        doc.addPage();
        y = 54;
      }

      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(36, y, pageWidth - 72, 104, 8, 8, "FD");

      doc.setTextColor(30, 41, 63);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(`#${row.code} - ${row.lead_nome || "Lead não informado"}`, 52, y + 24);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(`Segmento: ${row.segmento || "-"} | Administradora: ${getAdminName(row)}`, 52, y + 43);
      doc.text(`Crédito contratado: ${brMoney(creditoContratado(row))} | Crédito líquido: ${brMoney(creditoLiquido(row))}`, 52, y + 62);
      doc.text(`Parcela inicial: ${brMoney(parcelaInicial(row))} | Demais parcelas: ${brMoney(demaisParcelas(row))}`, 52, y + 81);
      doc.text(`Tipo de lance: ${tipoLance(row)}`, 52, y + 100);
      y += 122;
    }

    doc.save(fileName);
  }

  async function generateUnifiedLink() {
    if (selectedRows.length < 2) return;

    const codes = selectedRows.map((row) => row.code);
    const payload = {
      title: `Unificação ${codes.join(", ")}`,
      simulation_codes: codes,
      total_credito: selectedRows.reduce((sum, row) => sum + creditoContratado(row), 0),
      total_credito_liquido: selectedRows.reduce((sum, row) => sum + creditoLiquido(row), 0),
    };

    const { data, error: insertError } = await supabase
      .from("proposal_pro_max_unifications")
      .insert(payload)
      .select("id")
      .single();

    const link = insertError || !data?.id
      ? `${window.location.origin}/propostas-pro-max/unificar?codes=${codes.join(",")}`
      : `${window.location.origin}/propostas-pro-max/unificadas/${data.id}`;

    await navigator.clipboard?.writeText(link);
  }

  if (shareSlug) {
    const publicProposal = aggregateProposal(publicRows);
    const publicActiveProposal = publicRows.find((row) => row.code === publicActiveCode) || null;

    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-6">
        <div className="mx-auto w-full max-w-none space-y-4">
          {!publicProposal ? (
            <section className="mx-auto mt-10 max-w-md rounded-xl border bg-white p-6 shadow-sm">
              <div className="text-xs font-black uppercase tracking-[.14em] text-slate-500">Proposta Consulmax</div>
              <h1 className="mt-3 text-2xl font-black" style={{ color: C.navy }}>Acesso seguro</h1>
              <p className="mt-2 text-sm text-slate-600">
                Digite a senha de 4 dígitos enviada pelo consultor para visualizar a proposta.
              </p>
              <Input
                className="mt-5 h-12 rounded-lg text-center text-xl font-black tracking-[.35em]"
                value={publicPin}
                onChange={(event) => setPublicPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
                onKeyDown={(event) => {
                  if (event.key === "Enter") unlockPublicShare();
                }}
                placeholder="0000"
              />
              {publicError ? <div className="mt-3 text-sm font-semibold text-red-700">{publicError}</div> : null}
              <Button
                type="button"
                className="mt-5 h-11 w-full rounded-lg text-white"
                style={{ background: C.ruby }}
                onClick={unlockPublicShare}
                disabled={publicLoading || publicPin.length < 4}
              >
                {publicLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
                Acessar proposta
              </Button>
            </section>
          ) : !publicDisclaimerAccepted ? (
            <PublicDisclaimerGate onAccept={() => setPublicDisclaimerAccepted(true)} />
          ) : publicViewMode === "individual" && !publicActiveProposal ? (
            <>
              <section
                className="relative overflow-hidden rounded-xl border p-5 shadow-sm"
                style={{ background: "linear-gradient(135deg, #1E293F 0%, #A11C27 100%)", borderColor: "rgba(255,255,255,.22)" }}
              >
                <div className="relative z-[1] flex flex-col gap-5 text-white lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-black uppercase tracking-[.12em]">
                      <FileText className="h-3.5 w-3.5" /> Propostas Consulmax
                    </div>
                    <h1 className="mt-3 text-2xl font-black md:text-4xl">Escolha a proposta para visualizar</h1>
                    <p className="mt-2 max-w-3xl text-sm text-white/78">
                      Estas são as propostas liberadas pelo consultor. Clique em uma delas para abrir os detalhes.
                    </p>
                  </div>
                  <ConsulmaxLogoMark featured />
                </div>
              </section>
              <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {publicRows.map((row) => (
                  <PublicProposalCard key={row.code} row={row} onOpen={() => setPublicActiveCode(row.code)} />
                ))}
              </section>
            </>
          ) : publicActiveProposal ? (
            <>
              <Button type="button" variant="outline" className="rounded-lg" onClick={() => setPublicActiveCode(null)}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Voltar para propostas
              </Button>
              <ProMaxModelosHub proposal={publicActiveProposal} params={proposalParams} allowedModels={publicAllowedModels} />
              <ProposalDecisionActions key={publicActiveProposal.code + ":" + proposalRevisionKey([publicActiveProposal])} slug={shareSlug} pin={publicPin} code={publicActiveProposal.code} revisionKey={proposalRevisionKey([publicActiveProposal])} />
            </>
          ) : (
            <>
              <ProMaxModelosHub proposal={publicProposal} params={proposalParams} allowedModels={publicAllowedModels} />
              <ProposalDecisionActions key={shareSlug + proposalRevisionKey(publicRows)} slug={shareSlug} pin={publicPin} revisionKey={proposalRevisionKey(publicRows)} />
            </>
          )}
        </div>
      </div>
    );
  }

  if (location.pathname.endsWith("/unificar")) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-6">
        <div className="mx-auto w-full max-w-none space-y-4">
          <Button type="button" variant="outline" className="rounded-lg" onClick={() => navigate("/propostas-pro-max")}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Voltar para lista
          </Button>

          {loading ? (
            <section className="flex items-center gap-2 rounded-lg border bg-white p-6 text-sm text-slate-600 shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando propostas selecionadas...
            </section>
          ) : unifiedRow ? (
            <ProMaxModelosHub proposal={unifiedRow} params={proposalParams} />
          ) : (
            <section className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
              Nenhuma proposta válida foi encontrada para a visualização unificada.
            </section>
          )}
        </div>
      </div>
    );
  }

  if (activeCode) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-6">
        <div className="mx-auto w-full max-w-none space-y-4">
          <Button type="button" variant="outline" className="rounded-lg" onClick={() => navigate("/propostas-pro-max")}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Voltar para lista
          </Button>

          {loading ? (
            <section className="flex items-center gap-2 rounded-lg border bg-white p-6 text-sm text-slate-600 shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando ambiente da proposta...
            </section>
          ) : error ? (
            <section className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-700">
              {error}
            </section>
          ) : activeRow ? (
            <ProMaxModelosHub proposal={activeRow} params={proposalParams} />
          ) : (
            <section className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
              Proposta não encontrada na lista carregada.
            </section>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-3 py-4 md:px-5 md:py-5">
      <div className="mx-auto w-full max-w-none space-y-4">
        <section
          className="relative overflow-hidden rounded-xl border p-5 shadow-sm"
          style={{ background: "linear-gradient(135deg, #1E293F 0%, #A11C27 100%)", borderColor: "rgba(255,255,255,.22)" }}
        >
          <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute right-24 top-8 h-32 w-32 rounded-full blur-3xl" style={{ background: "rgba(181,165,115,.30)" }} />

          <div className="relative z-[1] flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="max-w-3xl text-white">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-black uppercase tracking-[.14em]">
                <FileText className="h-3.5 w-3.5" /> Consulmax
              </div>
              <h1 className="mt-3 text-2xl font-black md:text-4xl">Propostas Pró Max</h1>
              <p className="mt-2 text-sm text-white/78 md:text-base">
                Controle, envio e unificação das propostas salvas, com filtros comerciais e base pronta para os modelos visuais.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg border-white/25 bg-white/10 text-white hover:bg-white/20"
                  onClick={() => setParamsOpen((prev) => !prev)}
                >
                  <Settings2 className="mr-2 h-4 w-4" /> Parâmetros
                  <ChevronDown className={`ml-2 h-4 w-4 transition ${paramsOpen ? "rotate-180" : ""}`} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg border-white/25 bg-white/10 text-white hover:bg-white/20"
                  onClick={() => setSelected(filteredRows.map((row) => row.code))}
                >
                  Selecionar lista filtrada
                </Button>
              </div>
            </div>

            <div className="hidden xl:flex xl:flex-1 xl:justify-center">
              <ConsulmaxLogoMark compact />
            </div>

            <div className="grid gap-2 sm:grid-cols-2 xl:min-w-[430px] xl:grid-cols-2">
              <div className="rounded-lg border border-white/20 bg-white/95 p-3">
                <div className="text-xs font-semibold text-slate-500">Propostas</div>
                <div className="mt-1 text-2xl font-black" style={{ color: C.navy }}>{filteredRows.length}</div>
              </div>
              <div className="rounded-lg border border-white/20 bg-white/95 p-3">
                <div className="text-xs font-semibold text-slate-500">Crédito total</div>
                <div className="mt-1 text-xl font-black" style={{ color: C.ruby }}>{brMoney(totalCredit)}</div>
              </div>
              <div className="rounded-lg border border-white/20 bg-white/95 p-3">
                <div className="text-xs font-semibold text-slate-500">Crédito líquido</div>
                <div className="mt-1 text-xl font-black" style={{ color: C.navy }}>{brMoney(totalLiquidCredit)}</div>
              </div>
              <div className="rounded-lg border border-white/20 bg-white/95 p-3">
                <div className="text-xs font-semibold text-slate-500">Enviadas / abertas</div>
                <div className="mt-1 text-2xl font-black" style={{ color: C.gold }}>{totalSent} / {totalOpened}</div>
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-3 md:grid-cols-3">
          {kpis.map((kpi) => (
            <KpiCard key={kpi.key} title={kpi.title} generated={kpi.generated} sent={kpi.sent} opened={kpi.opened} />
          ))}
        </div>

        {paramsOpen && (
          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-black" style={{ color: C.navy }}>
                  <Settings2 className="h-4 w-4" /> Parâmetros da apresentação
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Mesmo conjunto base usado na guia Propostas. Esses índices alimentarão os modelos visuais e projeções futuras.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => {
                  setProposalParams(DEFAULT_PARAMS);
                  persistProposalParams(DEFAULT_PARAMS);
                }}
                disabled={paramsSaving}
              >
                Restaurar padrão
              </Button>
            </div>
            {paramsSaving && <div className="mt-2 text-xs font-semibold text-slate-500">Salvando parâmetros para todos os usuários...</div>}
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
              <ParamInput label="SELIC anual" value={proposalParams.selic_anual} onChange={(value) => updateProposalParam("selic_anual", value)} />
              <ParamInput label="CDI anual" value={proposalParams.cdi_anual} onChange={(value) => updateProposalParam("cdi_anual", value)} />
              <ParamInput label="Reforço venda" value={proposalParams.reforco_pct} onChange={(value) => updateProposalParam("reforco_pct", value)} />
              <ParamInput label="IPCA 12m" value={proposalParams.ipca12m} onChange={(value) => updateProposalParam("ipca12m", value)} />
              <ParamInput label="IGP-M 12m" value={proposalParams.igpm12m} onChange={(value) => updateProposalParam("igpm12m", value)} />
              <ParamInput label="INCC 12m" value={proposalParams.incc12m} onChange={(value) => updateProposalParam("incc12m", value)} />
              <ParamInput label="INPC 12m" value={proposalParams.inpc12m} onChange={(value) => updateProposalParam("inpc12m", value)} />
              <ParamInput label="Fin. veículos mês" value={proposalParams.fin_veic_mensal} onChange={(value) => updateProposalParam("fin_veic_mensal", value)} />
              <ParamInput label="Fin. imóvel ano" value={proposalParams.fin_imob_anual} onChange={(value) => updateProposalParam("fin_imob_anual", value)} />
              <ParamInput label="Aluguel mês" value={proposalParams.aluguel_pct} onChange={(value) => updateProposalParam("aluguel_pct", value)} />
              <ParamInput label="Airbnb" value={proposalParams.airbnb_pct} onChange={(value) => updateProposalParam("airbnb_pct", value)} />
              <ParamInput label="Condomínio" value={proposalParams.condominio_pct} onChange={(value) => updateProposalParam("condominio_pct", value)} />
              <ParamInput label="Ágio revenda carta" value={proposalParams.alav_agio_pct} onChange={(value) => updateProposalParam("alav_agio_pct", value)} />
              <ParamInput label="Home Equity ano" value={proposalParams.equity_home_anual} onChange={(value) => updateProposalParam("equity_home_anual", value)} />
              <ParamInput label="Pronaf ano" value={proposalParams.equity_pronaf_anual} onChange={(value) => updateProposalParam("equity_pronaf_anual", value)} />
              <ParamInput label="Pronamp ano" value={proposalParams.equity_pronamp_anual} onChange={(value) => updateProposalParam("equity_pronamp_anual", value)} />
              <ParamInput label="Demais linhas ano" value={proposalParams.equity_demais_anual} onChange={(value) => updateProposalParam("equity_demais_anual", value)} />
            </div>
          </section>
        )}

        <section className="rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <label className="space-y-1 text-xs font-semibold text-slate-600 xl:flex-[1.7]">
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5" /> Buscar por número, lead ou celular
              </span>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="h-10 rounded-lg pl-9"
                  value={q}
                  onChange={(event) => setQ(event.target.value)}
                  placeholder="Ex.: 497, Letícia, 2394..."
                />
              </div>
            </label>
            <div className="grid flex-[2] gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SelectFilter label="Unidade" value={unitFilter} onChange={setUnitFilter} options={options.units} />
              <SelectFilter label="Vendedor" value={sellerFilter} onChange={setSellerFilter} options={options.sellers} />
              <SelectFilter label="Administradora" value={adminFilter} onChange={setAdminFilter} options={options.admins} />
              <SelectFilter label="Segmento" value={segmentFilter} onChange={setSegmentFilter} options={options.segments} />
            </div>
            <Button
              type="button"
              variant="outline"
              className="rounded-lg xl:w-[120px]"
              onClick={() => {
                setQ("");
                setUnitFilter("todos");
                setSellerFilter("todos");
                setAdminFilter("todos");
                setSegmentFilter("todos");
              }}
            >
              Limpar
            </Button>
          </div>
        </section>

        {selectedRows.length > 0 && (
          <section className="flex flex-col gap-3 rounded-lg border bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-sm font-black" style={{ color: C.navy }}>{selectedRows.length} proposta(s) selecionada(s)</div>
              <div className="text-sm text-slate-600">Crédito contratado selecionado: {brMoney(selectedTotalCredit)}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="rounded-lg" onClick={() => openShareDialog(selectedRows)} disabled={selectedRows.length < 1}>
                <Link2 className="mr-2 h-4 w-4" /> Enviar link seguro
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => navigate(`/propostas-pro-max/unificar?codes=${selectedRows.map((row) => row.code).join(",")}`)}
                disabled={selectedRows.length < 2}
              >
                <Eye className="mr-2 h-4 w-4" /> Visualizar unificado
              </Button>
              <Button
                type="button"
                className="rounded-lg text-white"
                style={{ background: C.ruby }}
                disabled={selectedRows.length < 2}
                onClick={() => generatePdf(selectedRows, `Propostas_Pro_Max_Unificadas_${selectedRows.map((row) => row.code).join("_")}.pdf`)}
              >
                <Download className="mr-2 h-4 w-4" /> PDF unificado
              </Button>
            </div>
          </section>
        )}

        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          {!loading && !error && (
            <div className="flex flex-col gap-3 border-b bg-white px-4 py-3 text-sm md:flex-row md:items-center md:justify-between">
              <div className="font-semibold text-slate-600">
                Exibindo {filteredRows.length ? (page - 1) * PAGE_SIZE + 1 : 0}
                {" - "}
                {Math.min(page * PAGE_SIZE, filteredRows.length)} de {filteredRows.length} propostas filtradas
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                >
                  Anterior
                </Button>
                <span className="min-w-[88px] text-center text-xs font-bold text-slate-500">
                  Página {page} de {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  disabled={page >= totalPages}
                >
                  Próxima
                </Button>
              </div>
            </div>
          )}
          {loading ? (
            <div className="flex items-center gap-2 p-6 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando propostas...
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-red-700">{error}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[1180px] w-full border-collapse text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[.08em] text-slate-500">
                  <tr>
                    <th className="w-10 p-3 text-left"></th>
                    <th className="p-3 text-left">Número</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-left">Lead</th>
                    <th className="p-3 text-left">Segmento</th>
                    <th className="p-3 text-left">Administradora</th>
                    <th className="p-3 text-right">Crédito contratado</th>
                    <th className="p-3 text-right">Parcela inicial</th>
                    <th className="p-3 text-right">Demais parcelas</th>
                    <th className="p-3 text-left">Tipo de lance</th>
                    <th className="p-3 text-right">Crédito líquido</th>
                    <th className="p-3 text-center">Link</th>
                    <th className="p-3 text-center">Edição</th>
                    <th className="p-3 text-center">$</th>
                    <th className="p-3 text-center">PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((row) => {
                    const opened = openedStats.get(row.code);
                    const openedTitle = opened
                      ? `Proposta visualizada em ${formatRondoniaDate(opened.lastOpenedAt)}. Total de aberturas: ${opened.count}`
                      : "Proposta não Visualizada";

                    return (
                    <tr
                      key={row.code}
                      className="cursor-pointer border-t hover:bg-slate-50"
                      onClick={() => navigate(`/propostas-pro-max/${row.code}`)}
                    >
                      <td className="p-3" onClick={(event) => event.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300"
                          checked={selected.includes(row.code)}
                          onChange={() => toggleSelected(row.code)}
                        />
                      </td>
                      <td className="p-3 font-black" style={{ color: C.navy }}>#{row.code}</td>
                      <td className="p-3 text-center"><ProposalStatusIcon info={statuses[row.code]} autoOpen={new URLSearchParams(location.search).get("retorno") === "1" && Number(new URLSearchParams(location.search).get("codigo")) === row.code}/></td>
                      <td className="p-3">
                        <div className="font-semibold" style={{ color: C.navy }}>{row.lead_nome || "-"}</div>
                        <div className="text-xs text-slate-500">{row.lead_telefone || "-"}</div>
                      </td>
                      <td className="p-3">{row.segmento || "-"}</td>
                      <td className="p-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold" style={{ color: C.navy }}>
                          <Building2 className="h-3.5 w-3.5" /> {getAdminName(row)}
                        </span>
                      </td>
                      <td className="p-3 text-right font-semibold">{brMoney(creditoContratado(row))}</td>
                      <td className="p-3 text-right">{brMoney(parcelaInicial(row))}</td>
                      <td className="p-3 text-right">{brMoney(demaisParcelas(row))}</td>
                      <td className="p-3">{tipoLance(row)}</td>
                      <td className="p-3 text-right font-black" style={{ color: C.ruby }}>{brMoney(creditoLiquido(row))}</td>
                      <td className="p-3 text-center" onClick={(event) => event.stopPropagation()}>
                        <div className="flex justify-center gap-1">
                          <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => openShareDialog([row])}>
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="relative rounded-lg"
                            title={openedTitle}
                            onClick={() => navigate(`/propostas-pro-max/${row.code}`)}
                            style={{
                              borderColor: opened ? `${C.gold}88` : undefined,
                              color: opened ? C.gold : undefined,
                              background: opened ? "rgba(181,165,115,.10)" : undefined,
                            }}
                          >
                            <Eye className="h-4 w-4" />
                            {opened ? (
                              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-black text-white" style={{ background: C.ruby }}>
                                {opened.count}
                              </span>
                            ) : null}
                          </Button>
                        </div>
                      </td>
                      <td className="p-3 text-center" onClick={(event) => event.stopPropagation()}>
                        <Button type="button" variant="outline" size="sm" className="rounded-lg" title="Revisar proposta" aria-label="Revisar proposta"
                          disabled={!revisionRoute(getAdminName(row))}
                          onClick={() => { const route = revisionRoute(getAdminName(row)); if (route) navigate(route + "?revisar=" + row.code); }}>
                          <Pencil className="h-4 w-4"/>
                        </Button>
                      </td>
                      <td className="p-3 text-center" onClick={(event) => event.stopPropagation()}>
                        <Button type="button" variant="outline" size="sm" className="rounded-lg" title="Ver comissão" aria-label="Ver comissão" onClick={() => setCommissionRow(row)}>
                          <Eye className="h-4 w-4"/>
                        </Button>
                      </td>
                      <td className="p-3 text-center" onClick={(event) => event.stopPropagation()}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-lg"
                          onClick={() => generatePdf([row], `Proposta_Pro_Max_${row.code}.pdf`)}
                        >
                          <FileText className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                    );
                  })}
                  {!paginatedRows.length && (
                    <tr>
                      <td className="p-6 text-center text-sm text-slate-500" colSpan={15}>
                        Nenhuma proposta encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border bg-white p-4 text-xs text-slate-500 shadow-sm">
          <div className="flex items-center gap-2 font-bold text-slate-600">
            <BarChart3 className="h-4 w-4" /> Próximas etapas
          </div>
          <p className="mt-2">
            Ao abrir uma linha, a proposta já entra no ambiente Pró Max. Nas próximas fases, esse ambiente recebe
            os modelos visuais por estratégia, correção de crédito antes/depois da contemplação e link público rastreável.
          </p>
        </section>

        {statusError && <p role="status" className="text-sm text-amber-700">{statusError}</p>}
        {commissionRow && <CommissionPreview row={commissionRow} onClose={() => setCommissionRow(null)}/>}
        {shareRows.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
            <section className="w-full max-w-2xl overflow-hidden rounded-xl border bg-white shadow-2xl">
              <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
                <div>
                  <h3 className="text-xl font-black" style={{ color: C.navy }}>
                    Enviar proposta segura
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Escolha os modelos liberados. O cliente acessa pelo link curto e senha de 4 dígitos.
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-lg border p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                  onClick={() => {
                    setShareRows([]);
                    setShareResult(null);
                  }}
                  aria-label="Fechar envio"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 p-5">
                <div className="rounded-lg bg-slate-50 p-4 text-sm">
                  <div className="font-black" style={{ color: C.navy }}>
                    {shareRows.length === 1 ? `#${shareRows[0].code} - ${shareRows[0].lead_nome || "Cliente"}` : `${shareRows.length} propostas selecionadas`}
                  </div>
                  <div className="mt-1 text-slate-600">
                    Crédito total: {brMoney(shareRows.reduce((sum, row) => sum + creditoContratado(row), 0))}
                  </div>
                </div>

                {shareRows.length > 1 ? (
                  <div>
                    <div className="text-xs font-black uppercase tracking-[.1em] text-slate-500">Modo de visualização</div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        className="rounded-lg border p-3 text-left text-sm font-semibold"
                        style={{ borderColor: shareViewMode === "grouped" ? C.ruby : undefined, color: shareViewMode === "grouped" ? C.navy : undefined }}
                        onClick={() => setShareViewMode("grouped")}
                      >
                        <div className="font-black">Agrupada</div>
                        <div className="mt-1 text-xs text-slate-500">Somar propostas em uma visão única.</div>
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border p-3 text-left text-sm font-semibold"
                        style={{ borderColor: shareViewMode === "individual" ? C.ruby : undefined, color: shareViewMode === "individual" ? C.navy : undefined }}
                        onClick={() => setShareViewMode("individual")}
                      >
                        <div className="font-black">Individualizada</div>
                        <div className="mt-1 text-xs text-slate-500">Mostrar cards separados para cada proposta.</div>
                      </button>
                    </div>
                  </div>
                ) : null}

                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs font-black uppercase tracking-[.1em] text-slate-500">Modelos visíveis para o cliente</div>
                    <label className="flex items-center gap-2 text-xs font-black text-slate-600">
                      <input
                        type="checkbox"
                        checked={shareModels.length === SHARE_MODEL_KEYS.size}
                        onChange={toggleAllShareModels}
                      />
                      Marcar todos
                    </label>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {SHARE_MODEL_OPTIONS.map((option) => {
                      const checked = shareModels.includes(option.key);
                      return (
                        <div key={option.key} className="space-y-2">
                          <label
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${checked ? "bg-slate-50" : "bg-white"}`}
                            style={{ borderColor: checked ? C.ruby : undefined, color: checked ? C.navy : undefined }}
                          >
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300"
                              checked={checked}
                              onChange={() => toggleShareModel(option.key)}
                            />
                            {option.label}
                          </label>

                          {option.key === "alav_patrimonial" && checked ? (
                            <div className="ml-6 grid gap-1 rounded-lg bg-slate-50 p-2 text-xs font-semibold text-slate-600">
                              <label className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={shareModels.includes("alav_patrimonial_tradicional")}
                                  onChange={() => toggleShareSubModel("alav_patrimonial_tradicional", "alav_patrimonial")}
                                />
                                Tradicional
                              </label>
                              <label className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={shareModels.includes("alav_patrimonial_otimizada")}
                                  onChange={() => toggleShareSubModel("alav_patrimonial_otimizada", "alav_patrimonial")}
                                />
                                Otimizada
                              </label>
                            </div>
                          ) : null}

                          {option.key === "equity" && checked ? (
                            <div className="ml-6 grid gap-1 rounded-lg bg-slate-50 p-2 text-xs font-semibold text-slate-600">
                              <label className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={shareModels.includes("equity_direto")}
                                  onChange={() => toggleShareSubModel("equity_direto", "equity")}
                                />
                                Direto
                              </label>
                              <label className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={shareModels.includes("equity_cadenciado")}
                                  onChange={() => toggleShareSubModel("equity_cadenciado", "equity")}
                                />
                                Cadenciado
                              </label>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {shareResult ? (
                  <div className="rounded-lg border bg-slate-50 p-4 text-sm">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-[.08em] text-slate-500">Link curto</div>
                        <div className="mt-1 break-all font-black" style={{ color: C.navy }}>{shareResult.link}</div>
                      </div>
                      <div>
                        <div className="text-xs font-bold uppercase tracking-[.08em] text-slate-500">Senha</div>
                        <div className="mt-1 text-2xl font-black tracking-[.25em]" style={{ color: C.ruby }}>{shareResult.pin}</div>
                      </div>
                    </div>
                    <textarea
                      className="mt-3 h-32 w-full rounded-lg border bg-white p-3 text-sm"
                      value={shareResult.message}
                      readOnly
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 rounded-lg"
                      onClick={() => navigator.clipboard?.writeText(shareResult.message)}
                    >
                      <Copy className="mr-2 h-4 w-4" /> Copiar mensagem
                    </Button>
                  </div>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                  <Button type="button" variant="outline" className="rounded-lg" onClick={() => createShare(false)} disabled={shareSaving || !shareModels.length}>
                    {shareSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Copy className="mr-2 h-4 w-4" />}
                    Gerar e copiar
                  </Button>
                  <Button type="button" className="rounded-lg text-white" style={{ background: C.ruby }} onClick={() => createShare(true)} disabled={shareSaving || !shareModels.length}>
                    {shareSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}
                    Gerar e abrir WhatsApp
                  </Button>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
