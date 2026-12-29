import { useProposalRevision, RevisionBanner, normalizedName } from "@/components/propostas/ProposalRevision";
// src/pages/simuladores/BBConsorciosSimulator.tsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertTriangle,
  Bike,
  Building2,
  Calculator,
  Car,
  CheckCircle2,
  Copy,
  Download,
  Home,
  Loader2,
  PackageCheck,
  Search, ChevronsUpDown,
  ShieldCheck,
  Truck,
  UserRound,
} from "lucide-react";

import { Popover, PopoverButton, PopoverContent, PopoverClose } from "@/components/ui/popover";

type SegmentoBB = "auto_ipca" | "auto_fipe" | "pesados" | "imoveis" | "outros_bens" | "motocicleta";
type LanceKey = "livre" | "primeiro_fixo" | "segundo_fixo" | "limitado" | "fidelidade";
type RegraPos = "saldo_devedor_prazo_restante" | "mantem_parcela_reduz_prazo";
type AnyRow = Record<string, any>;

type CreditRange = {
  id: string;
  label: string;
  valor: number;
  parcela?: number;
  prazo?: number;
  vagas?: number;
  bem?: string;
  taxaAdmPct?: number;
  fundoReservaPct?: number;
  seguroPct?: number;
  minContemplacaoPct?: number;
  assembleia?: string;
  vencimento?: string;
};

type PrazoRule = { id: string; prazo: number; taxaAdmPct: number; fundoReservaPct: number };
type LanceOption = { key: LanceKey; enabled: boolean; nomeComercial: string; pct: number };
type BBConfig = {
  creditRanges: CreditRange[];
  prazoRules: PrazoRule[];
  lanceOptions: LanceOption[];
  maxLanceEmbutidoPct: number;
  regraPosContemplacao: RegraPos;
  observacoesRegra?: string;
  assemblyResult?: AnyRow | null;
};
type BBGroup = AnyRow & {
  id: string;
  grupo: string;
  segmento: string;
  nome_grupo?: string | null;
  observacoes?: string | null;
  config?: BBConfig | AnyRow | string | null;
  is_active?: boolean | null;
};
type Lead = { id: string; nome: string; telefone: string | null; email: string | null };
type LoggedUserProfile = { id: string; nome?: string | null; name?: string | null; phone?: string | null; telefone?: string | null; role?: string | null; user_role?: string | null };

type BBResult = {
  credito: number;
  creditoLiquido: number;
  prazo: number;
  taxaAdm: number;
  fundoReserva: number;
  seguroPct: number;
  valorCategoria: number;
  parcelaAntes: number;
  parcelaApos: number;
  parcelaBase: number;
  seguroMensal: number;
  parcelaPortal: number;
  parcelaContemplacao: number;
  prazoRestanteAposContemplacao: number;
  lancePct: number;
  lanceNome: string;
  lanceOfertadoValor: number;
  lanceEmbutidoValor: number;
  lanceProprioValor: number;
  saldoAposLance: number;
  investimentoAteContemplacao: number;
};

const C = { ruby: "#A11C27", navy: "#1E293F", gold: "#B5A573", lightGold: "#E0CE8C", red: "#EC111A" };
const SELECTED_OFFER_STORAGE = "@consulmax:radar-ofertas:selected-offer-v1";

const segmentos = [
  { key: "auto_ipca" as const, label: "Auto IPCA", statusLabel: "Automóvel", icon: Car },
  { key: "auto_fipe" as const, label: "Auto FIPE", statusLabel: "Automóvel", icon: ShieldCheck },
  { key: "pesados" as const, label: "Pesados", statusLabel: "Pesados", icon: Truck },
  { key: "motocicleta" as const, label: "Motocicleta", statusLabel: "Moto", icon: Bike },
  { key: "imoveis" as const, label: "Imóveis", statusLabel: "Imóvel", icon: Home },
  { key: "outros_bens" as const, label: "Outros Bens", statusLabel: "Serviços e bens", icon: PackageCheck },
];

const LANCE_LABELS: Record<LanceKey, string> = {
  livre: "Lance Livre",
  primeiro_fixo: "1º Lance Fixo",
  segundo_fixo: "2º Lance Fixo",
  limitado: "Lance Limitado",
  fidelidade: "Lance Fidelidade",
};

const DEFAULT_LANCES: LanceOption[] = [
  { key: "livre", enabled: true, nomeComercial: "Lance Livre", pct: 0 },
  { key: "primeiro_fixo", enabled: false, nomeComercial: "1º Lance Fixo", pct: 0 },
  { key: "segundo_fixo", enabled: false, nomeComercial: "2º Lance Fixo", pct: 0 },
  { key: "limitado", enabled: false, nomeComercial: "Lance Limitado", pct: 0 },
  { key: "fidelidade", enabled: false, nomeComercial: "Lance Fidelidade", pct: 0 },
];

const MEDIAN_KEYS = ["medianaPct", "mediana_pct_contemplado", "mediana_pct_lance_livre", "mediana_lance_livre", "mediana_lance", "median_lance", "media_lance_livre", "media_lance", "avg_lance", "lance_medio", "median", "mediana", "medianaLance", "medianaLancePct", "mediaLance", "mediaLancePct", "lanceMedio", "lanceMedioPct", "averageBidPct", "avgBidPct", "medianBidPct"];
const MIN_KEYS = ["menorPct", "menor_pct_contemplado", "menor_pct_lance_livre", "menor_lance_livre", "menor_lance_pct", "lance_minimo_pct", "lowest_bid_pct", "menor_lance", "lowestBidPct", "menorLancePct", "minBidPct", "min_bid_pct", "lowestBid"];
const MAX_KEYS = ["maiorPct", "maior_pct_contemplado", "maior_pct_lance_livre", "maior_lance_livre", "maior_lance_pct", "lance_maximo_pct", "highest_bid_pct", "maior_lance", "highestBidPct", "maiorLancePct", "maxBidPct", "max_bid_pct", "highestBid"];
const BID_KEYS = ["percentual_lance", "lance_pct", "lance_percentual", "percentual", "pct", "bidPct", "bid_percent", "valor_lance_percentual", "lancePct", "lancePercentual", "percentualLance", "bid"];

function brMoney(v: number) {
  return (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
}

function toNumber(value: any) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;
  const raw = String(value).trim();
  if (!raw) return 0;
  const cleaned = raw.replace(/R\$/gi, "").replace(/%/g, "").replace(/\s/g, "").replace(/[^0-9,.-]/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned.replace(/\.(?=\d{3}(\D|$))/g, "");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

function pctToDecimal(value: any) {
  const n = toNumber(value);
  if (!n) return 0;
  return n > 1 ? n / 100 : n;
}

function pctToPercent(value: any) {
  const n = toNumber(value);
  if (!n) return 0;
  return n <= 1 ? n * 100 : n;
}

function parseMoney(value: string) {
  const digits = (value || "").replace(/\D/g, "");
  return digits ? Number(digits) / 100 : 0;
}

function formatMoneyInput(value: number) {
  return brMoney(value || 0);
}

function parsePercent(value: string) {
  return toNumber(value) / 100;
}

function formatPercentInput(decimal?: number | null) {
  return ((Number(decimal || 0) * 100).toFixed(4)).replace(".", ",");
}

function pctHuman(decimal?: number | null, digits = 2) {
  return `${(Number(decimal || 0) * 100).toFixed(digits).replace(".", ",")}%`;
}

function pctTextFromPercent(percent?: number | null, digits = 1) {
  return percent && percent > 0 ? `${percent.toFixed(digits).replace(".", ",")}%` : "Livre";
}

function numberFrom(value: string) {
  const n = Number(String(value || "").replace(/\D/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function onlyDigits(value?: string | null) {
  return String(value || "").replace(/\D/g, "");
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function normalizeSegmento(segmento?: string | null): SegmentoBB | string {
  const value = String(segmento || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (["motocicleta", "motocicletas", "moto", "motos"].includes(value)) return "motocicleta";
  if (["automovel", "automoveis", "auto", "veiculo", "veiculos"].includes(value)) return "auto_ipca";
  if (["imovel", "imoveis"].includes(value)) return "imoveis";
  return value || "auto_ipca";
}

function getSegmentoLabel(segmento?: string | null) {
  const normalized = normalizeSegmento(segmento);
  return segmentos.find((s) => s.key === normalized)?.label || segmento || "—";
}

function getStatusSegmentoLabel(segmento?: string | null) {
  const normalized = normalizeSegmento(segmento);
  return segmentos.find((s) => s.key === normalized)?.statusLabel || getSegmentoLabel(segmento);
}

function brDate(value?: string | null) {
  if (!value) return "A definir";
  const raw = String(value).trim();
  const br = raw.match(/(\d{2}\/\d{2}\/\d{4})/);
  if (br) return br[1];
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleDateString("pt-BR");
}

function getUserPhone(user?: LoggedUserProfile | null) {
  return onlyDigits(user?.phone || user?.telefone || "");
}

function buildWhatsappLink(user?: LoggedUserProfile | null) {
  const phone = getUserPhone(user);
  if (!phone) return "";
  return `https://wa.me/${phone.startsWith("55") ? phone : `55${phone}`}`;
}

function rawConfig(group?: BBGroup | null): AnyRow {
  const cfg = group?.config;
  if (typeof cfg === "string") {
    try { return JSON.parse(cfg); } catch { return {}; }
  }
  return (cfg || {}) as AnyRow;
}

function assemblyRow(group?: BBGroup | null): AnyRow {
  const cfg = rawConfig(group);
  const assembly = group?.assembly_result || cfg.assemblyResult || cfg.assembly_result || cfg.resultadoAssembleia || cfg.assembly || cfg.assemblies || cfg.resultados;
  return assembly && !Array.isArray(assembly) && typeof assembly === "object" ? assembly : {};
}

function asRows(value: unknown): AnyRow[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((v) => v && typeof v === "object") as AnyRow[];
  if (typeof value !== "object") return [];
  const row = value as AnyRow;
  const nested = row.items || row.rows || row.data || row.results || row.resultados || row.contemplados || row.lances || row.assemblyRows || row.assembly_rows || row.creditRanges;
  if (Array.isArray(nested)) return nested.filter((v) => v && typeof v === "object") as AnyRow[];
  return [row];
}

function nestedRows(value: unknown): AnyRow[] {
  const direct = asRows(value);
  const nested: AnyRow[] = [];
  direct.forEach((row) => {
    nested.push(row);
    Object.values(row).forEach((item) => {
      if (Array.isArray(item)) nested.push(...asRows(item));
      else if (item && typeof item === "object") nested.push(...asRows(item));
    });
  });
  return nested;
}

function pickPercent(row: AnyRow | null | undefined, keys: string[]) {
  if (!row) return 0;
  for (const key of keys) {
    const pct = pctToPercent(row[key]);
    if (pct > 0) return pct;
  }
  return 0;
}

function median(values: number[]) {
  const nums = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!nums.length) return 0;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function normalizeConfig(group?: BBGroup | null): BBConfig {
  const raw = rawConfig(group);
  if (!raw.creditRanges && raw.credit_ranges) raw.creditRanges = raw.credit_ranges;
  if (!raw.prazoRules && raw.prazo_rules) raw.prazoRules = raw.prazo_rules;
  if (!raw.lanceOptions && raw.lance_options) raw.lanceOptions = raw.lance_options;
  if (!raw.assemblyResult && raw.assembly_result) raw.assemblyResult = raw.assembly_result;

  const ranges: CreditRange[] = Array.isArray(raw.creditRanges) && raw.creditRanges.length
    ? raw.creditRanges.map((r: any, index: number) => {
        const valor = toNumber(r?.valor ?? r?.credito ?? r?.valor_credito ?? r?.credit_value ?? r?.value ?? r);
        return {
          id: String(r?.id || r?.key || `faixa-${index + 1}`),
          label: String(r?.label || r?.nome || r?.name || brMoney(valor)),
          valor,
          parcela: toNumber(r?.parcela || r?.parcelaPortal || r?.parcela_portal) || undefined,
          prazo: toNumber(r?.prazo || r?.prazo_meses || r?.months || r?.term) || undefined,
          vagas: toNumber(r?.vagas || r?.slots) || undefined,
          bem: r?.bem ? String(r.bem) : undefined,
          taxaAdmPct: r?.taxaAdmPct !== undefined || r?.taxa_adm_pct !== undefined ? pctToDecimal(r?.taxaAdmPct ?? r?.taxa_adm_pct) : undefined,
          fundoReservaPct: r?.fundoReservaPct !== undefined || r?.fundo_reserva_pct !== undefined ? pctToDecimal(r?.fundoReservaPct ?? r?.fundo_reserva_pct) : undefined,
          seguroPct: r?.seguroPct !== undefined || r?.seguro_pct !== undefined ? pctToDecimal(r?.seguroPct ?? r?.seguro_pct) : undefined,
          minContemplacaoPct: r?.minContemplacaoPct !== undefined || r?.min_contemplacao_pct !== undefined ? pctToDecimal(r?.minContemplacaoPct ?? r?.min_contemplacao_pct) : undefined,
          assembleia: r?.assembleia ? String(r.assembleia) : undefined,
          vencimento: r?.vencimento ? String(r.vencimento) : undefined,
        };
      })
    : [
        { id: "legacy-min", label: brMoney(toNumber(group?.credito_min)), valor: toNumber(group?.credito_min) },
        { id: "legacy-max", label: brMoney(toNumber(group?.credito_max)), valor: toNumber(group?.credito_max) },
      ];

  const prazoRules: PrazoRule[] = Array.isArray(raw.prazoRules) && raw.prazoRules.length
    ? raw.prazoRules.map((r: any, index: number) => ({
        id: String(r?.id || `prazo-${index + 1}`),
        prazo: toNumber(r?.prazo || r?.prazo_meses || r?.months || r?.term || 1),
        taxaAdmPct: pctToDecimal(r?.taxaAdmPct ?? r?.taxa_adm_pct ?? group?.taxa_adm_pct),
        fundoReservaPct: pctToDecimal(r?.fundoReservaPct ?? r?.fundo_reserva_pct ?? group?.fundo_reserva_pct),
      }))
    : [{
        id: "legacy-prazo",
        prazo: toNumber(group?.prazo_max || group?.prazo_min || 80),
        taxaAdmPct: pctToDecimal(group?.taxa_adm_pct),
        fundoReservaPct: pctToDecimal(group?.fundo_reserva_pct),
      }];

  const byKey = new Map<LanceKey, LanceOption>();
  DEFAULT_LANCES.forEach((l) => byKey.set(l.key, { ...l }));
  if (Array.isArray(raw.lanceOptions)) {
    raw.lanceOptions.forEach((l: any) => {
      if (l?.key && byKey.has(l.key)) {
        byKey.set(l.key, { key: l.key, enabled: l.enabled !== false, nomeComercial: String(l.nomeComercial || LANCE_LABELS[l.key as LanceKey]), pct: pctToDecimal(l.pct) });
      }
    });
  } else {
    byKey.set("livre", { key: "livre", enabled: group?.permite_lance_livre !== false, nomeComercial: "Lance Livre", pct: 0 });
    byKey.set("primeiro_fixo", { key: "primeiro_fixo", enabled: group?.permite_fixo_25 !== false, nomeComercial: "Fixo 25%", pct: 0.25 });
    byKey.set("segundo_fixo", { key: "segundo_fixo", enabled: group?.permite_fixo_50 !== false, nomeComercial: "Fixo 50%", pct: 0.5 });
  }

  return {
    creditRanges: ranges.filter((r, index, arr) => r.valor > 0 && arr.findIndex((x) => x.valor === r.valor && x.prazo === r.prazo) === index).sort((a, b) => a.valor - b.valor),
    prazoRules: prazoRules.filter((r) => r.prazo > 0).sort((a, b) => a.prazo - b.prazo),
    lanceOptions: Array.from(byKey.values()),
    maxLanceEmbutidoPct: pctToDecimal(raw.maxLanceEmbutidoPct ?? raw.max_lance_embutido_pct ?? group?.lance_embutido_max_pct ?? 0.25),
    regraPosContemplacao: (raw.regraPosContemplacao as RegraPos) || "saldo_devedor_prazo_restante",
    observacoesRegra: String(raw.observacoesRegra || ""),
    assemblyResult: assemblyRow(group),
  };
}

function findBestCreditRange(ranges: CreditRange[], credito: number, prazo?: number) {
  const valid = ranges.filter((range) => Number(range.valor || 0) > 0);
  if (!valid.length || !credito) return null;
  const exact = valid.find((range) => Math.abs(Number(range.valor || 0) - credito) < 0.01 && (!prazo || !range.prazo || Number(range.prazo) === prazo));
  if (exact) return exact;
  const samePrazo = prazo ? valid.filter((range) => !range.prazo || Number(range.prazo) === prazo) : valid;
  const pool = samePrazo.length ? samePrazo : valid;
  return [...pool].sort((a, b) => Math.abs(Number(a.valor || 0) - credito) - Math.abs(Number(b.valor || 0) - credito))[0] || null;
}

function groupNextAssembly(group?: BBGroup | null) {
  const cfg = rawConfig(group);
  const assembly = assemblyRow(group);
  const direct =
    group?.proxima_assembleia ||
    group?.data_proxima_assembleia ||
    group?.next_assembly_date ||
    group?.nextAssemblyDate ||
    cfg.proximaAssembleia ||
    cfg.nextAssemblyDate ||
    cfg.next_assembly_date ||
    assembly.proximaAssembleia ||
    assembly.nextAssemblyDate ||
    assembly.next_assembly_date ||
    assembly.proxima_assembleia ||
    assembly.data_proxima_assembleia ||
    assembly.dataAssembleia ||
    assembly.data;
  if (direct) return String(direct);
  const text = `${group?.observacoes || ""} ${cfg.observacoesRegra || ""}`;
  return text.match(/(?:pr[oó]x\.?|proxima|próxima)\s*(?:assem\.?|assembleia)?\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1] || null;
}

function groupMedianLancePercent(group?: BBGroup | null) {
  if (!group) return 0;
  const cfg = rawConfig(group);
  const assembly = assemblyRow(group);
  const direct = pickPercent(assembly, MEDIAN_KEYS) || pickPercent(group, MEDIAN_KEYS) || pickPercent(cfg, MEDIAN_KEYS);
  if (direct) return direct;
  const bids = nestedRows(assembly).map((row) => pickPercent(row, BID_KEYS)).filter((pct) => pct > 0);
  const med = median(bids);
  if (med) return med;
  const high = pickPercent(assembly, MAX_KEYS) || pickPercent(group, MAX_KEYS) || pickPercent(cfg, MAX_KEYS);
  const low = pickPercent(assembly, MIN_KEYS) || pickPercent(group, MIN_KEYS) || pickPercent(cfg, MIN_KEYS);
  if (high && low) return (high + low) / 2;
  return high || low || 0;
}

function calcBB(input: { group: BBGroup | null; credito: number; prazo: number; parcelaContemplacao: number; lanceKey: LanceKey; lanceLivrePct: number; usarEmbutido: boolean; lanceEmbutidoPct: number }) {
  const { group, credito, prazo, parcelaContemplacao, lanceKey, lanceLivrePct, usarEmbutido, lanceEmbutidoPct } = input;
  if (!group) return { result: null as BBResult | null, error: "Selecione um grupo/tabela BB." };
  const creditoDesejado = Number(credito || 0);
  if (!creditoDesejado) return { result: null as BBResult | null, error: "Selecione ou informe o crédito desejado." };

  const cfg = normalizeConfig(group);
  const selectedRange = findBestCreditRange(cfg.creditRanges, creditoDesejado, prazo);
  const selectedRangeMatchesCredit = Boolean(selectedRange && Math.abs(Number(selectedRange.valor || 0) - creditoDesejado) < 0.01);
  const sortedPrazoRules = [...cfg.prazoRules].sort((a, b) => a.prazo - b.prazo);
  const prazoReferencia = Number((selectedRangeMatchesCredit ? selectedRange?.prazo : undefined) || prazo || 0);
  const exactRule = sortedPrazoRules.find((r) => r.prazo === prazoReferencia);
  const nearestRule = exactRule || sortedPrazoRules.find((r) => r.prazo >= prazoReferencia) || sortedPrazoRules[sortedPrazoRules.length - 1];
  const prazoMin = sortedPrazoRules.length ? Math.min(...sortedPrazoRules.map((r) => r.prazo)) : toNumber(group.prazo_min || 1);
  const prazoMax = sortedPrazoRules.length ? Math.max(...sortedPrazoRules.map((r) => r.prazo)) : toNumber(group.prazo_max || prazoReferencia || 1);
  const prazoFinal = clamp(Math.max(1, prazoReferencia || prazoMax), prazoMin || 1, prazoMax || prazoReferencia || 1);

  const taxaAdm = Number((selectedRangeMatchesCredit ? selectedRange?.taxaAdmPct : undefined) ?? nearestRule?.taxaAdmPct ?? pctToDecimal(group.taxa_adm_pct));
  const fundoReserva = Number((selectedRangeMatchesCredit ? selectedRange?.fundoReservaPct : undefined) ?? nearestRule?.fundoReservaPct ?? pctToDecimal(group.fundo_reserva_pct));
  const seguroPct = Number((selectedRangeMatchesCredit ? selectedRange?.seguroPct : undefined) ?? pctToDecimal(group.seguro_pct));
  const permiteEmbutido = group.permite_lance_embutido !== false;
  const maxEmbutidoPct = permiteEmbutido ? Number(cfg.maxLanceEmbutidoPct || 0) : 0;

  const valorCategoria = creditoDesejado * (1 + taxaAdm + fundoReserva);
  const parcelaPortal = Number(selectedRange?.parcela || 0);
  // Regra principal: a Parcela Antes sempre usa o Credito Desejado digitado.
  // A parcelaPortal existe apenas para exibir a tabela importada pelo robo.
  const parcelaBase = valorCategoria / prazoFinal;
  const seguroMensal = valorCategoria * seguroPct;
  const parcelaAntes = parcelaBase + seguroMensal;

  const lanceOption = cfg.lanceOptions.find((l) => l.key === lanceKey && l.enabled);
  if (!lanceOption) return { result: null as BBResult | null, error: "A modalidade de lance selecionada não está habilitada para este grupo." };

  const lancePct = lanceKey === "livre" ? Math.max(0, lanceLivrePct) : Math.max(0, Number(lanceOption.pct || 0));
  const parcelaContempl = clamp(Math.max(1, parcelaContemplacao || 1), 1, prazoFinal);
  const prazoRestanteAposContemplacao = Math.max(1, prazoFinal - parcelaContempl);
  const totalPagoAteContemplacao = parcelaBase * parcelaContempl;
  const lanceOfertadoValor = creditoDesejado * lancePct;

  let embutidoPctFinal = 0;
  if (usarEmbutido) {
    if (!permiteEmbutido) return { result: null as BBResult | null, error: "Este grupo não permite lance embutido." };
    embutidoPctFinal = Math.max(0, lanceEmbutidoPct);
    if (maxEmbutidoPct > 0 && embutidoPctFinal > maxEmbutidoPct) return { result: null as BBResult | null, error: `Lance embutido acima do máximo permitido (${pctHuman(maxEmbutidoPct)}).` };
  }

  const lanceEmbutidoValor = creditoDesejado * embutidoPctFinal;
  if (lanceEmbutidoValor > lanceOfertadoValor + 0.01) return { result: null as BBResult | null, error: "O lance embutido não pode ser maior que o lance ofertado." };

  const lanceProprioValor = Math.max(0, lanceOfertadoValor - lanceEmbutidoValor);
  const creditoLiquido = Math.max(0, creditoDesejado - lanceEmbutidoValor);
  const saldoAposPagamentos = Math.max(0, valorCategoria - totalPagoAteContemplacao);
  const saldoAposLance = Math.max(0, saldoAposPagamentos - lanceOfertadoValor);
  let parcelaApos = saldoAposLance / prazoRestanteAposContemplacao + seguroMensal;
  let prazoRestanteFinal = prazoRestanteAposContemplacao;

  if (cfg.regraPosContemplacao === "mantem_parcela_reduz_prazo" && parcelaAntes > 0) {
    prazoRestanteFinal = Math.max(1, Math.ceil(saldoAposLance / Math.max(1, parcelaAntes - seguroMensal)));
    parcelaApos = parcelaAntes;
  }

  const investimentoAteContemplacao = parcelaAntes * parcelaContempl + lanceProprioValor;
  return {
    result: {
      credito: creditoDesejado,
      creditoLiquido,
      prazo: prazoFinal,
      taxaAdm,
      fundoReserva,
      seguroPct,
      valorCategoria,
      parcelaAntes,
      parcelaApos,
      parcelaBase,
      seguroMensal,
      parcelaPortal,
      parcelaContemplacao: parcelaContempl,
      prazoRestanteAposContemplacao: prazoRestanteFinal,
      lancePct,
      lanceNome: lanceOption.nomeComercial,
      lanceOfertadoValor,
      lanceEmbutidoValor,
      lanceProprioValor,
      saldoAposLance,
      investimentoAteContemplacao,
    },
    error: "",
  };
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="rounded-[22px] border bg-white/75 p-4 shadow-sm backdrop-blur"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div><div className="mt-1 text-xl font-black" style={{ color: C.navy }}>{value}</div>{hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}</div>;
}

function fillRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  ctx.beginPath();
  const anyCtx = ctx as any;
  if (typeof anyCtx.roundRect === "function") anyCtx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
}

async function loadLogo() {
  for (const path of ["/logo.png", "/logo-consulmax.png", "/consulmax-logo.png", "/LOGO - VERS 01.png"]) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const ok = await new Promise<HTMLImageElement | null>((resolve) => { img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = path; });
    if (ok) return ok;
  }
  return null;
}

function drawLogo(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, maxW: number, maxH: number) {
  if (!img) {
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 64px Arial";
    ctx.fillText("CONSULMAX", x, y + 70);
    ctx.fillStyle = C.lightGold;
    ctx.font = "700 24px Arial";
    ctx.fillText("CONSÓRCIOS", x + 5, y + 104);
    return;
  }
  const ratio = Math.min(maxW / img.width, maxH / img.height);
  const w = img.width * ratio;
  const h = img.height * ratio;
  ctx.drawImage(img, x, y + (maxH - h) / 2, w, h);
}

function drawSegmentScene(ctx: CanvasRenderingContext2D, segmento?: string | null) {
  const s = normalizeSegmento(segmento);
  fillRoundRect(ctx, 0, 1120, 1080, 800, 0, "#FFFFFF");
  ctx.beginPath();
  ctx.arc(540, 1160, 690, Math.PI, Math.PI * 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = C.red;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = C.navy;
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const oy = 1235;
  if (s === "imoveis") {
    ctx.strokeRect(210, oy + 130, 520, 255);
    ctx.beginPath(); ctx.moveTo(170, oy + 145); ctx.lineTo(470, oy - 70); ctx.lineTo(780, oy + 145); ctx.stroke();
    ctx.fillStyle = "rgba(30,41,63,.10)"; ctx.fillRect(310, oy + 215, 115, 170); ctx.fillRect(535, oy + 205, 125, 92);
  } else if (s === "pesados") {
    ctx.strokeRect(120, oy + 190, 500, 170); ctx.strokeRect(620, oy + 245, 210, 115);
    ctx.beginPath(); [240, 560, 725].forEach((cx) => ctx.arc(cx, oy + 390, 58, 0, Math.PI * 2)); ctx.stroke();
  } else if (s === "motocicleta") {
    ctx.beginPath(); ctx.arc(260, oy + 360, 75, 0, Math.PI * 2); ctx.arc(735, oy + 360, 75, 0, Math.PI * 2); ctx.moveTo(260, oy + 360); ctx.lineTo(430, oy + 175); ctx.lineTo(575, oy + 360); ctx.lineTo(735, oy + 360); ctx.moveTo(430, oy + 175); ctx.lineTo(640, oy + 175); ctx.lineTo(760, oy + 90); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(120, oy + 280); ctx.lineTo(220, oy + 130); ctx.lineTo(675, oy + 130); ctx.lineTo(830, oy + 280); ctx.closePath(); ctx.stroke();
    ctx.strokeRect(160, oy + 280, 630, 150); ctx.beginPath(); [280, 680].forEach((cx) => ctx.arc(cx, oy + 455, 65, 0, Math.PI * 2)); ctx.stroke();
  }
}

function statusRows(group: BBGroup) {
  const cfg = normalizeConfig(group);
  const prazo = [...cfg.prazoRules].sort((a, b) => b.prazo - a.prazo)[0];
  const lancePct = groupMedianLancePercent(group);
  return cfg.creditRanges.map((range) => {
    const prazoFinal = Number(range.prazo || prazo?.prazo || group.prazo_max || group.prazo_min || 1);
    const taxa = Number(range.taxaAdmPct ?? prazo?.taxaAdmPct ?? pctToDecimal(group.taxa_adm_pct));
    const fr = Number(range.fundoReservaPct ?? prazo?.fundoReservaPct ?? pctToDecimal(group.fundo_reserva_pct));
    const valorCategoria = range.valor * (1 + taxa + fr);
    return {
      credito: brMoney(range.valor),
      parcela: brMoney(prazoFinal ? valorCategoria / prazoFinal : 0),
      prazo: `${prazoFinal || "—"}x`,
      lance: pctTextFromPercent(lancePct, 1),
    };
  });
}

async function saveStatusImage(group: BBGroup) {
  const rows = statusRows(group);
  if (!rows.length) return alert("Este grupo não possui faixas de crédito para gerar a imagem.");
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const grad = ctx.createLinearGradient(0, 0, 0, 1920);
  grad.addColorStop(0, "#07182F");
  grad.addColorStop(0.62, C.navy);
  grad.addColorStop(1, "#101827");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1920);
  drawLogo(ctx, await loadLogo(), 245, 80, 410, 150);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 76px Arial";
  ctx.fillText("Cartas de", 70, 390);
  ctx.fillText("Crédito", 70, 470);
  ctx.font = "700 31px Arial";
  ctx.fillText(`Próxima assembleia: ${brDate(groupNextAssembly(group))}`, 72, 610);
  ctx.fillStyle = C.lightGold;
  ctx.font = "800 34px Arial";
  ctx.fillText(`Categoria: ${getStatusSegmentoLabel(group.segmento)}`, 72, 670);

  const tableX = 448, tableY = 265, tableW = 585, headerH = 72;
  const rowH = clamp(Math.floor(665 / Math.max(rows.length, 1)), 28, 54);
  fillRoundRect(ctx, tableX, tableY, tableW, headerH + rowH * rows.length, 20, C.red);
  ctx.strokeStyle = "rgba(30,41,63,.72)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  [190, 365, 455].forEach((offset) => { ctx.moveTo(tableX + offset, tableY); ctx.lineTo(tableX + offset, tableY + headerH + rowH * rows.length); });
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 24px Arial";
  ctx.fillText("CRÉDITO", tableX + 18, tableY + 45);
  ctx.fillText("PARCELA", tableX + 208, tableY + 45);
  ctx.fillText("PRAZO", tableX + 378, tableY + 45);
  ctx.font = "900 19px Arial";
  ctx.fillText("% LANCE", tableX + 466, tableY + 45);
  rows.forEach((row, index) => {
    const y = tableY + headerH + rowH * index;
    ctx.strokeStyle = "rgba(30,41,63,.55)";
    ctx.beginPath(); ctx.moveTo(tableX, y); ctx.lineTo(tableX + tableW, y); ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `900 ${clamp(rowH * 0.39, 15, 23)}px Arial`;
    ctx.fillText(row.credito, tableX + 12, y + rowH * 0.68);
    ctx.fillText(row.parcela, tableX + 202, y + rowH * 0.68);
    ctx.fillText(row.prazo, tableX + 382, y + rowH * 0.68);
    ctx.fillText(row.lance, tableX + 468, y + rowH * 0.68);
  });
  drawSegmentScene(ctx, group.segmento);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 48px Arial";
  ctx.fillText("Tire seus sonhos do papel", 70, 1045);
  ctx.fillText("com a Consulmax", 70, 1100);
  ctx.fillStyle = C.lightGold;
  ctx.font = "800 30px Arial";
  ctx.fillText("Vagas limitadas", 72, 1150);
  ctx.fillStyle = C.navy;
  ctx.font = "900 38px Arial";
  ctx.fillText(`Grupo BB Consórcios Nº ${group.grupo}`, 70, 1790);
  ctx.fillStyle = C.ruby;
  ctx.font = "800 26px Arial";
  ctx.fillText("Consulmax - Maximize as suas conquistas", 70, 1834);
  const link = document.createElement("a");
  link.download = `status-bb-consorcios-grupo-${String(group.grupo || "bb").replace(/[^a-zA-Z0-9_-]/g, "-")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function GrupoTabela({ group, onSelectRange }: { group: BBGroup | null; onSelectRange?: (range: CreditRange) => void }) {
  const cfg = normalizeConfig(group);
  if (!group || !cfg.creditRanges.length || !cfg.prazoRules.length) return null;
  const prazos = [...cfg.prazoRules].sort((a, b) => a.prazo - b.prazo);
  const hasPortalRows = cfg.creditRanges.some((range) => Number(range.parcela || 0) > 0 || Number(range.prazo || 0) > 0);
  const rows = hasPortalRows
    ? cfg.creditRanges.map((range) => ({
        key: range.id,
        range,
        label: range.label || brMoney(range.valor),
        valor: Number(range.valor || 0),
        bem: range.bem || "—",
        prazo: Number(range.prazo || group.prazo_max || group.prazo_min || 0),
        vagas: Number(range.vagas || 0),
        taxaAdmPct: Number(range.taxaAdmPct ?? pctToDecimal(group.taxa_adm_pct)),
        fundoReservaPct: Number(range.fundoReservaPct ?? pctToDecimal(group.fundo_reserva_pct)),
        parcela: Number(range.parcela || 0),
      }))
    : cfg.creditRanges.flatMap((range) => prazos.map((prazo) => {
        const valorCategoria = range.valor * (1 + prazo.taxaAdmPct + prazo.fundoReservaPct);
        const parcela = prazo.prazo > 0 ? valorCategoria / prazo.prazo : 0;
        return { key: `${range.id}_${prazo.id}`, range: { ...range, prazo: prazo.prazo, taxaAdmPct: prazo.taxaAdmPct, fundoReservaPct: prazo.fundoReservaPct }, label: range.label || brMoney(range.valor), valor: Number(range.valor || 0), bem: range.bem || "—", prazo: prazo.prazo, vagas: Number(range.vagas || 0), taxaAdmPct: prazo.taxaAdmPct, fundoReservaPct: prazo.fundoReservaPct, parcela };
      }));

  return <Card className="rounded-[28px] border bg-white/78 shadow-sm backdrop-blur"><CardHeader><div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><CardTitle style={{ color: C.navy }}>Tabela do grupo selecionado</CardTitle><Button type="button" variant="secondary" className="rounded-2xl" onClick={() => saveStatusImage(group)}><Download className="mr-2 h-4 w-4" />Salvar imagem</Button></div></CardHeader><CardContent><div className="overflow-auto rounded-2xl border"><table className="w-full min-w-[920px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3">Faixa</th><th className="p-3">Crédito</th><th className="p-3">Bem</th><th className="p-3">Prazo</th><th className="p-3">Vagas</th><th className="p-3">Taxa adm</th><th className="p-3">Fundo reserva</th><th className="p-3">Parcela portal</th></tr></thead><tbody>{rows.map((row) => <tr key={row.key} className="border-t cursor-pointer transition hover:bg-slate-50" title="Clique para usar esta faixa na simulação" onClick={() => onSelectRange?.(row.range)}><td className="p-3 font-semibold text-slate-700">{row.label}</td><td className="p-3">{brMoney(row.valor)}</td><td className="p-3">{row.bem}</td><td className="p-3">{row.prazo ? `${row.prazo} meses` : "—"}</td><td className="p-3">{row.vagas || "—"}</td><td className="p-3">{pctHuman(row.taxaAdmPct)}</td><td className="p-3">{pctHuman(row.fundoReservaPct)}</td><td className="p-3 font-semibold">{row.parcela ? brMoney(row.parcela) : "—"}</td></tr>)}</tbody></table></div><div className="mt-2 text-xs text-slate-500">Clique em uma faixa para preencher automaticamente crédito, prazo e lance mínimo quando o robô BB tiver lido esses dados no portal.</div></CardContent></Card>;
}

function normalizeText(s: string) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
function SectionTitle({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle?: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-2xl" style={{ background: "rgba(161,28,39,.10)", color: C.ruby }}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <h2 className="text-lg font-black" style={{ color: C.navy }}>{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
    </div>
  );
}
function LeadPicker({ leads, leadInfo, onLeadSelected }: {
  leads: Lead[]; leadInfo: Lead | null; onLeadSelected: (lead: Lead) => void;
}) {
  const [searchError, setSearchError] = useState(false);
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadQuery, setLeadQuery] = useState("");
  const [remoteLeads, setRemoteLeads] = useState<Lead[]>([]);
  const [searchingLead, setSearchingLead] = useState(false);

  useEffect(() => {
    if (!leadOpen) {
      setLeadQuery("");
      setRemoteLeads([]);
      setSearchingLead(false);
    }
  }, [leadOpen]);

  useEffect(() => {
    setSearchError(false);
    if (!leadOpen) return;

    const qRaw = leadQuery.trim();
    const qDigits = onlyDigits(qRaw);

    if (qRaw.length < 2 && qDigits.length < 4) {
      setRemoteLeads([]);
      setSearchingLead(false);
      return;
    }

    let stale = false;
    const timer = window.setTimeout(async () => {
      setSearchingLead(true);

      const nameQuery = supabase
        .from("leads")
        .select("id, nome, telefone, email")
        .ilike("nome", `%${qRaw}%`)
        .limit(50)
        .order("nome", { ascending: true });

      const phoneQuery =
        qDigits.length >= 4
          ? supabase
              .from("leads")
              .select("id, nome, telefone, email")
              .ilike("telefone", `%${qDigits}%`)
              .limit(50)
              .order("nome", { ascending: true })
          : Promise.resolve({ data: [], error: null } as any);

      const [nameRes, phoneRes] = await Promise.all([nameQuery, phoneQuery]);

      if (stale) return;
      if (nameRes.error || phoneRes.error) setSearchError(true);
      const rows = [...(nameRes.data ?? []), ...(phoneRes.data ?? [])];
      const unique = new Map<string, Lead>();

      rows.forEach((x: any) => {
        if (!x?.id) return;
        unique.set(x.id, {
          id: x.id,
          nome: x.nome,
          telefone: x.telefone, email: x.email,
        });
      });

      setRemoteLeads(Array.from(unique.values()));
      setSearchingLead(false);
    }, 350);

    return () => { stale = true; window.clearTimeout(timer); };
  }, [leadOpen, leadQuery]);

  const filteredLeads = useMemo(() => {
    const qRaw = leadQuery.trim();
    const q = normalizeText(qRaw);
    const qDigits = onlyDigits(qRaw);

    const local = leads
      .filter((l) => {
        if (!q && !qDigits) return true;
        return normalizeText(l.nome || "").includes(q) || (!!qDigits && onlyDigits(l.telefone).includes(qDigits));
      })
      .slice(0, 60);

    const source = qRaw.length >= 2 || qDigits.length >= 4 ? [...remoteLeads, ...local] : local;

    const unique = new Map<string, Lead>();
    source.forEach((l) => unique.set(l.id, l));

    return Array.from(unique.values()).slice(0, 60);
  }, [leads, remoteLeads, leadQuery]);

  return (
      <div className="min-w-0">
        <Label>Selecionar lead</Label>
        <Popover onOpenChange={setLeadOpen}>
          <PopoverButton className="h-10 w-full justify-between">
            {leadInfo?.nome || "Escolher lead"}
            <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
          </PopoverButton>
          <PopoverContent className="z-50 w-[min(90vw,380px)] p-2">
            <div className="mb-2 flex items-center gap-2">
              <Search className="h-4 w-4 opacity-60" />
              <Input
                placeholder="Buscar lead por nome ou telefone..."
                value={leadQuery}
                onChange={(e) => setLeadQuery(e.target.value)}
                className="h-8"
              />
            </div>

            <div className="max-h-64 space-y-1 overflow-y-auto">
              {searchError && <p role="alert">Busca indisponível. Exibindo apenas os leads locais.</p>}
              {searchingLead && (
                <div className="flex items-center justify-center gap-2 px-2 py-3 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Buscando no banco...
                </div>
              )}

              {filteredLeads.length > 0 ? (
                filteredLeads.map((l) => (
                  <PopoverClose asChild key={l.id}>
                    <button
                      type="button"
                      className="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                      onClick={() => {
                        onLeadSelected(l);
                        setLeadQuery("");
                        setRemoteLeads([]);
                      }}
                    >
                      <div className="text-sm font-medium">{l.nome}</div>
                      {(l.telefone || l.email) && <div className="text-xs text-muted-foreground">{l.telefone || l.email}</div>}
                    </button>
                  </PopoverClose>
                ))
              ) : (
                !searchingLead && (
                  <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                    {leadQuery.trim().length > 0
                      ? "Nenhum lead encontrado"
                      : "Digite ao menos 2 letras do nome ou 4 números do telefone"}
                  </div>
                )
              )}
            </div>
          </PopoverContent>
        </Popover>
        {leadInfo && <p className="mt-1 text-xs text-muted-foreground">{leadInfo.nome} • {leadInfo.telefone || "sem telefone"}</p>}
      </div>
  );
}

export default function BBConsorciosSimulator() {
  const creditoInputRef = useRef<HTMLInputElement | null>(null);
  const revisionState = useProposalRevision();
  const { revision, lead: revisionLead } = revisionState;
  const revisionApplied = useRef(false);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [userProfile, setUserProfile] = useState<LoggedUserProfile | null>(null);
  const [bbAdminId, setBbAdminId] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [groups, setGroups] = useState<BBGroup[]>([]);
  const [leadId, setLeadId] = useState("");
  const [segmento, setSegmento] = useState<SegmentoBB>("auto_ipca");
  const [groupId, setGroupId] = useState("");
  const [creditoInput, setCreditoInput] = useState(formatMoneyInput(0));
  const [prazoInput, setPrazoInput] = useState("80");
  const [parcelaContemplacaoInput, setParcelaContemplacaoInput] = useState("1");
  const [lanceKey, setLanceKey] = useState<LanceKey>("livre");
  const [lanceLivrePct, setLanceLivrePct] = useState("0,0000");
  const [usarEmbutido, setUsarEmbutido] = useState(true);
  const [lanceEmbutidoPct, setLanceEmbutidoPct] = useState("25,0000");
  const [copied, setCopied] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const savingRef = useRef(false);
  const [saved, setSaved] = useState<{key: string; code: number; result: BBResult} | null>(null);
  const [failure, setFailure] = useState<{key: string; message: string} | null>(null);
  const [radarApplied, setRadarApplied] = useState(false);

  async function load() {
    setLoading(true);
    setTableMissing(false);
    const { data: authData } = await supabase.auth.getUser();
    const authUserId = authData?.user?.id ?? null;
    if (authUserId) {
      const { data: me } = await supabase.from("users").select("id,nome,phone,telefone,role,user_role").eq("auth_user_id", authUserId).maybeSingle();
      setUserProfile((me as LoggedUserProfile) || null);
    }
    const [leadsReq, adminReq, groupsReq] = await Promise.all([
      supabase.from("leads").select("id,nome,telefone,email").order("created_at", { ascending: false }).limit(500),
      supabase.from("sim_admins").select("id,name").or("name.ilike.%BB%,name.ilike.%Banco do Brasil%").limit(1),
      supabase.from("sim_bb_groups").select("*").order("segmento", { ascending: true }).order("grupo", { ascending: true }),
    ]);
    setLeads((leadsReq.data || []) as Lead[]);
    setBbAdminId((adminReq.data?.[0] as any)?.id ?? null);
    if (groupsReq.error) {
      if (String(groupsReq.error.message || "").toLowerCase().includes("does not exist")) setTableMissing(true);
      setGroups([]);
    } else {
      setGroups((groupsReq.data || []) as BBGroup[]);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const activeGroups = useMemo(() => groups.filter((g) => g.is_active !== false), [groups]);
  const segmentGroups = useMemo(() => activeGroups.filter((g) => normalizeSegmento(g.segmento) === normalizeSegmento(segmento)), [activeGroups, segmento]);

  useEffect(() => {
    if (!segmentGroups.length) return setGroupId("");
    if (!segmentGroups.some((g) => g.id === groupId)) setGroupId(segmentGroups[0].id);
  }, [segmentGroups, groupId]);

  const selectedGroup = useMemo(() => groups.find((g) => g.id === groupId) || null, [groups, groupId]);
  const selectedConfig = useMemo(() => normalizeConfig(selectedGroup), [selectedGroup]);
  const selectedLead = useMemo(() => leads.find((l) => l.id === leadId) || null, [leads, leadId]);
  const availableLances = useMemo(() => selectedConfig.lanceOptions.filter((l) => l.enabled), [selectedConfig]);
  const availablePrazos = useMemo(() => selectedConfig.prazoRules, [selectedConfig]);
  const grupoPermiteEmbutido = selectedGroup?.permite_lance_embutido !== false;

  useEffect(() => {
    if (radarApplied || loading || !groups.length) return;
    const params = new URLSearchParams(window.location.search);
    const groupIdParam = params.get("groupId");
    const grupoParam = params.get("grupo");
    const creditoParam = params.get("credito");
    const lanceProprioPctParam = params.get("lanceProprioPct");
    const lanceEmbutidoPctParam = params.get("lanceEmbutidoPct");
    let offer: AnyRow | null = null;
    try { offer = JSON.parse(sessionStorage.getItem(SELECTED_OFFER_STORAGE) || "null")?.offer || null; } catch { offer = null; }
    const target = groups.find((g) => groupIdParam && g.id === groupIdParam) || groups.find((g) => grupoParam && String(g.grupo) === grupoParam) || groups.find((g) => offer?.group?.id && g.id === offer.group.id) || null;
    if (target) {
      setSegmento(normalizeSegmento(target.segmento) as SegmentoBB);
      setGroupId(target.id);
    }
    const creditoRadar = toNumber(creditoParam || offer?.creditoContratado);
    if (creditoRadar > 0) setCreditoInput(formatMoneyInput(creditoRadar));
    const lanceLivreRadar = toNumber(lanceProprioPctParam || offer?.lanceProprioPct);
    if (lanceLivreRadar > 0) setLanceLivrePct(formatPercentInput(lanceLivreRadar / 100));
    const embRadar = toNumber(lanceEmbutidoPctParam || offer?.lanceEmbutidoPct);
    if (embRadar > 0) setLanceEmbutidoPct(formatPercentInput(embRadar / 100));
    setRadarApplied(true);
  }, [groups, loading, radarApplied]);

  useEffect(() => {
    if (availablePrazos.length && !availablePrazos.some((p) => String(p.prazo) === prazoInput)) setPrazoInput(String(availablePrazos[availablePrazos.length - 1].prazo));
    if (availableLances.length && !availableLances.some((l) => l.key === lanceKey)) setLanceKey(availableLances[0].key);
    if (!grupoPermiteEmbutido) setUsarEmbutido(false);
  }, [selectedGroup?.id, availablePrazos, availableLances, prazoInput, lanceKey, grupoPermiteEmbutido]);

  useEffect(() => {
    const livre = selectedConfig.lanceOptions.find((l) => l.key === "livre");
    const medianaPct = groupMedianLancePercent(selectedGroup);
    setLanceLivrePct(formatPercentInput(medianaPct ? medianaPct / 100 : livre?.pct || 0));

  }, [selectedGroup?.id]);

  function selecionarFaixa(range: CreditRange) {
    const credito = toNumber(range.valor);
    if (!credito) return;
    setCreditoInput(formatMoneyInput(credito));
    if (range.prazo) setPrazoInput(String(range.prazo));
    if (range.minContemplacaoPct) setLanceLivrePct(formatPercentInput(range.minContemplacaoPct));

    requestAnimationFrame(() => {
      creditoInputRef.current?.focus();
      creditoInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  const credito = parseMoney(creditoInput);
  const prazo = numberFrom(prazoInput);
  const parcelaContemplacao = numberFrom(parcelaContemplacaoInput);
  useEffect(() => {
    if (!revision || loading || !groups.length || revisionApplied.current) return;
    if (revisionLead) {
      setLeads(prev => [revisionLead, ...prev.filter(l => l.id !== revisionLead.id)]);
      setLeadId(revisionLead.id);
    }
    const target = groups.find(g => g.id === revision.sim_bb_group_id);
    if (!target || target.is_active === false) return;
    const segment = normalizeSegmento(target.segmento) as SegmentoBB;
    if (segmento !== segment) { setSegmento(segment); return; }
    if (groupId !== target.id) { setGroupId(target.id); return; }
    revisionApplied.current = true;
    setCreditoInput(formatMoneyInput(Number(revision.credito)));
    setPrazoInput(String(revision.prazo_venda));
    setParcelaContemplacaoInput(String(revision.parcela_contemplacao || 1));
    const opt = normalizeConfig(target).lanceOptions.find(o => normalizedName(o.nomeComercial) === normalizedName(revision.modelo_lance));
    if (opt?.enabled) setLanceKey(opt.key);
    setLanceLivrePct(formatPercentInput(Number(revision.lance_ofertado_pct)));
    setUsarEmbutido(Number(revision.lance_embutido_pct) > 0);
    setLanceEmbutidoPct(formatPercentInput(Number(revision.lance_embutido_pct)));
  }, [revision, revisionLead, loading, groups, segmento, groupId]);
  const key = JSON.stringify([leadId, segmento, groupId, credito, prazo, parcelaContemplacao,
    lanceKey, lanceLivrePct, usarEmbutido, lanceEmbutidoPct]);
  const result = saved?.key === key ? saved.result : null;
  const simCode = result ? saved?.code : null;
  useEffect(() => { setSaved(null); setFailure(null); setCopied(false); }, [key]);
  const resumoTexto = useMemo(() => {
    if (!result || !selectedGroup) return "";
    const wa = buildWhatsappLink(userProfile);
    const cliente = selectedLead ? `👤 Cliente: ${selectedLead.nome}\n\n` : "";
    const embutido = result.lanceEmbutidoValor > 0 ? `💼 Lance embutido: ${brMoney(result.lanceEmbutidoValor)}\n` : "";
    return `${cliente}📋 Proposta nº ${simCode}\n🎯 *Simulação BB Consórcios ${getSegmentoLabel(selectedGroup.segmento)} - Grupo ${selectedGroup.grupo}*

💰 Crédito contratado: ${brMoney(result.credito)}
📄 Prazo contratado: ${result.prazo} meses
💳 Parcela antes da contemplação: ${brMoney(result.parcelaAntes)}

📈 Após a contemplação na parcela ${result.parcelaContemplacao}:
🏦 Lance próprio: ${brMoney(result.lanceProprioValor)}
${embutido}✅ Crédito líquido liberado: ${brMoney(result.creditoLiquido)}
💳 Parcela estimada após contemplação: ${brMoney(result.parcelaApos)}
⏳ Prazo restante: ${result.prazoRestanteAposContemplacao} meses

Me chama aqui e eu te mostro o melhor caminho 👇
${wa}`;
  }, [simCode, result, selectedGroup, selectedLead, userProfile]);

  async function copyResumo() {
    if (!resumoTexto) return;
    await navigator.clipboard.writeText(resumoTexto);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function calcularESalvar() {
    if (savingRef.current || !selectedLead || !selectedGroup || !bbAdminId || result || credito <= 0) return;
    savingRef.current = true;
    setSalvando(true);
    setFailure(null);
    try {
      const calculation = calcBB({ group: selectedGroup, credito, prazo, parcelaContemplacao, lanceKey, lanceLivrePct: parsePercent(lanceLivrePct), usarEmbutido: grupoPermiteEmbutido && usarEmbutido, lanceEmbutidoPct: parsePercent(lanceEmbutidoPct) });
      const result = calculation.result;
      if (!result) throw new Error(calculation.error);
      const payload: any = {
        admin_id: bbAdminId,
        table_id: null,
        sim_bb_group_id: selectedGroup.id,
        lead_id: selectedLead.id,
        lead_nome: selectedLead?.nome || null,
        lead_telefone: selectedLead?.telefone || null,
        grupo: selectedGroup.grupo || null,
        segmento: getSegmentoLabel(selectedGroup.segmento),
        nome_tabela: selectedGroup.nome_grupo || `Grupo ${selectedGroup.grupo}`,
        credito: result.credito,
        prazo_venda: result.prazo,
        forma_contratacao: "Parcela Cheia",
        seguro_prestamista: result.seguroPct > 0,
        lance_modelo: "percentual",
        lance_base: "credito",
        ofert_base: "credito",
        embut_base: "credito",
        modelo_lance: result.lanceNome,
        lance_ofertado_pct: result.lancePct,
        lance_embutido_pct: result.lanceEmbutidoValor > 0 ? parsePercent(lanceEmbutidoPct) : 0,
        parcela_contemplacao: result.parcelaContemplacao,
        valor_categoria: result.valorCategoria,
        parcela_termo: result.parcelaBase,
        parcela_ate_1_ou_2: result.parcelaAntes,
        parcela_demais: result.parcelaAntes,
        lance_ofertado_valor: result.lanceOfertadoValor,
        lance_embutido_valor: result.lanceEmbutidoValor,
        lance_proprio_valor: result.lanceProprioValor,
        lance_percebido_pct: result.lancePct,
        novo_credito: result.creditoLiquido,
        nova_parcela_sem_limite: result.parcelaApos,
        parcela_limitante: result.parcelaApos,
        parcela_escolhida: result.parcelaApos,
        saldo_devedor_final: result.saldoAposLance,
        novo_prazo: result.prazoRestanteAposContemplacao,
        adm_tax_pct: result.taxaAdm,
        fr_tax_pct: result.fundoReserva,
        lance_ofertado_parcelas: 0,
        lance_embutido_parcelas: 0,
        antecip_parcelas: 0,
      };
      const { data, error } = await supabase.from("sim_simulations").insert(payload).select("id,code").single();
      if (error) throw error;
      const code = Number(data?.code);
      if (!data?.id || !Number.isSafeInteger(code) || code < 1) {
        throw new Error("O CRM não confirmou o número. Consulte Propostas antes de tentar novamente.");
      }
      setSaved({ key, code, result });
    } catch (err: any) {
      setFailure({ key, message: err?.message || "Não foi possível confirmar a gravação no CRM." });
    } finally {
      savingRef.current = false;
      setSalvando(false);
    }
  }

  const card = "rounded-[24px] border bg-white/80 shadow-sm backdrop-blur";
  if (loading) return <div className="p-6 flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-5 w-5 animate-spin" /> Carregando simulador BB Consórcios...</div>;
  if (revisionState.code && (!revision || loading)) return <RevisionBanner code={revisionState.code} error={revisionState.error || "Carregando proposta..."}/>;
  if (revision && !groups.some(g => g.id === revision.sim_bb_group_id && g.is_active !== false)) return <RevisionBanner code={revisionState.code} error="O grupo original não está disponível para revisão."/>;
  return (
    <div className="space-y-6 p-4 md:p-6">
      <RevisionBanner code={revisionState.code} error={revisionState.error} savedCode={simCode}/>
      <section
        className="relative overflow-hidden rounded-[24px] border p-4 shadow-sm md:p-5"
        style={{
          background: "linear-gradient(135deg, rgba(30,41,63,.98), rgba(161,28,39,.94))",
          borderColor: "rgba(255,255,255,.22)",
        }}
      >
        <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full blur-3xl" style={{ background: "rgba(181,165,115,.28)" }} />

        <div className="relative z-[1] flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl text-white">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur">
              <Calculator className="h-3.5 w-3.5" /> Simulador BB Consórcios
            </div>
            <h1 className="text-xl font-black tracking-tight md:text-2xl">Simulação de consórcio BB</h1>
            <p className="mt-1 text-sm text-white/85">
              Preencha as condições, clique em Calcular e gere automaticamente uma simulação numerada.
            </p>
          </div>

        </div>
      </section>
    {tableMissing && <Card className="rounded-[28px] border border-amber-200 bg-amber-50/80 shadow-sm"><CardContent className="p-5 text-sm text-amber-800"><AlertTriangle className="mr-2 inline h-5 w-5" /> Tabela sim_bb_groups ainda não existe.</CardContent></Card>}
      <fieldset className="min-w-0 space-y-4" disabled={salvando}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,.95fr)]">
          <div className="min-w-0 space-y-4">
            <Card className={card}>
              <CardHeader><SectionTitle icon={UserRound} title="Lead e grupo" subtitle="Selecione o cliente para liberar a simulação." /></CardHeader>
              <CardContent>
                <LeadPicker leads={leads} leadInfo={selectedLead} onLeadSelected={(lead) => {
                  setLeads(prev => [lead, ...prev.filter(item => item.id !== lead.id)]);
                  setLeadId(lead.id);
                }} />
              </CardContent>
            </Card>
            {selectedLead && <>
              <Card className={card}>
                <CardHeader><SectionTitle icon={Building2} title="Plano e tabela" subtitle="Grupos e faixas de crédito importados pelo robô BB." /></CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <Label>Segmento</Label>
                    <select className="h-10 w-full rounded-md border px-3" value={segmento} disabled={!!revisionState.code} onChange={e => { if (!revisionState.code) setSegmento(e.target.value as SegmentoBB); }}>
                      {segmentos.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-2"><Label>Grupo/Tabela BB</Label><select className="h-10 min-w-0 w-full max-w-full rounded-md border px-3" value={groupId} onChange={(e) => setGroupId(e.target.value)}>{!segmentGroups.length && <option value="">Nenhum grupo cadastrado para este segmento</option>}{segmentGroups.map((g) => { const cfg = normalizeConfig(g); const min = cfg.creditRanges.length ? Math.min(...cfg.creditRanges.map((r) => r.valor)) : 0; const max = cfg.creditRanges.length ? Math.max(...cfg.creditRanges.map((r) => r.valor)) : 0; return <option key={g.id} value={g.id}>{g.nome_grupo || g.grupo} • {brMoney(min)} a {brMoney(max)}</option>; })}</select>{selectedGroup && <div className="mt-2 rounded-2xl border bg-slate-50 px-3 py-2 text-sm text-slate-700"><strong>Próxima assembleia:</strong> {brDate(groupNextAssembly(selectedGroup))} <span className="mx-2 text-slate-300">•</span> <strong>Mediana lance:</strong> {pctTextFromPercent(groupMedianLancePercent(selectedGroup), 1)}</div>}</div>
              <div><Label>Crédito desejado</Label><Input ref={creditoInputRef} value={creditoInput} onChange={(e) => { setCreditoInput(formatMoneyInput(parseMoney(e.target.value))); }} /></div>
              <div><Label>Prazo</Label><select className="h-10 min-w-0 w-full max-w-full rounded-md border px-3" value={prazoInput} onChange={(e) => setPrazoInput(e.target.value)}>{availablePrazos.map((p) => <option key={p.id} value={p.prazo}>{p.prazo} meses • Adm {pctHuman(p.taxaAdmPct)} • FR {pctHuman(p.fundoReservaPct)}</option>)}</select></div>
              </CardContent>
          </Card>
          <Card className={card}>
            <CardHeader><SectionTitle icon={Calculator} title="Contemplação e lance" subtitle="Confira os limites do grupo antes de calcular." /></CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div><Label>Contemplação estimada na parcela</Label><Input value={parcelaContemplacaoInput} onChange={(e) => setParcelaContemplacaoInput(e.target.value)} /></div>
              <div><Label>Estratégia de lance</Label><select className="h-10 min-w-0 w-full max-w-full rounded-md border px-3" value={lanceKey} onChange={(e) => setLanceKey(e.target.value as LanceKey)}>{availableLances.map((l) => <option key={l.key} value={l.key}>{l.nomeComercial}{l.key !== "livre" ? ` • ${pctHuman(l.pct)}` : ""}</option>)}</select></div>{lanceKey === "livre" && <div><Label>Lance Livre Sugerido</Label><Input value={lanceLivrePct} onChange={(e) => setLanceLivrePct(e.target.value)} /></div>}<div className="rounded-2xl border bg-slate-50/70 p-3"><label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={grupoPermiteEmbutido && usarEmbutido} disabled={!grupoPermiteEmbutido} onChange={(e) => setUsarEmbutido(e.target.checked)} />Usar lance embutido</label><div className="mt-1 text-xs text-slate-500">Máximo do grupo: {pctHuman(selectedConfig.maxLanceEmbutidoPct)}</div></div>{grupoPermiteEmbutido && usarEmbutido && <div><Label>Percentual do lance embutido</Label><Input value={lanceEmbutidoPct} onChange={(e) => setLanceEmbutidoPct(e.target.value)} /></div>}
                </CardContent>
              </Card>
              {!bbAdminId && <p role="alert">Administradora BB não encontrada. Confira o cadastro antes de calcular.</p>}
              {failure?.key === key && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{failure.message}</p>}
              <Button type="button" className="h-12 w-full rounded-2xl bg-[#A11C27] font-bold text-white hover:bg-[#881821]"
                onClick={calcularESalvar} disabled={salvando || !!result || !selectedGroup || !bbAdminId || !(credito > 0)}>
                {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Calculator className="mr-2 h-4 w-4" />}
                {salvando ? "Calculando e salvando..." : result ? "Proposta nº " + simCode + " salva" : "Calcular"}
              </Button>
            </>}
          </div>
          <div className="min-w-0 space-y-4" aria-live="polite">
            <Card className={card}>
              <CardHeader><SectionTitle icon={ShieldCheck} title="Resultado da simulação"
                subtitle={result ? "Proposta nº " + simCode + " • " + selectedLead?.nome : "A proposta será salva automaticamente ao calcular."} /></CardHeader>
              <CardContent>
                {!result ? <div className="rounded-2xl border border-dashed bg-slate-50 p-5 text-sm text-slate-600">
                  {!selectedLead ? "Escolha um lead para começar." : salvando ? "Salvando no CRM..." : !credito ? "Informe o crédito ou escolha uma faixa na tabela do grupo." : "Clique em Calcular para gerar a proposta numerada."}
                </div> : <div className="grid gap-3 md:grid-cols-2">
                <Metric label="Crédito contratado" value={brMoney(result.credito)} hint={`Líquido: ${brMoney(result.creditoLiquido)}`} />
                <Metric label="Parcela antes" value={brMoney(result.parcelaAntes)} hint={`Categoria: ${brMoney(result.valorCategoria)} ÷ ${result.prazo}`} />
                <Metric label="Lance ofertado" value={brMoney(result.lanceOfertadoValor)} hint={`${result.lanceNome} • ${pctHuman(result.lancePct)}`} />
                <Metric label="Lance próprio" value={brMoney(result.lanceProprioValor)} hint={`Embutido: ${brMoney(result.lanceEmbutidoValor)}`} />
                <Metric label="Parcela pós" value={brMoney(result.parcelaApos)} hint={`${result.prazoRestanteAposContemplacao} restantes`} />
                <Metric label="Investimento até contemplação" value={brMoney(result.investimentoAteContemplacao)} hint={`Até parcela ${result.parcelaContemplacao}`} /></div>}
              </CardContent>
            </Card>
            {result && <>
              <Card className={card}>
                <CardHeader><CardTitle className="text-base">Memória de cálculo</CardTitle></CardHeader>
                <CardContent>
                  <dl className="divide-y text-sm">
                    {[
                      ["Prazo contratado", result.prazo + " meses"],
                      ["Taxa de administração", pctHuman(result.taxaAdm)],
                      ["Fundo de reserva", pctHuman(result.fundoReserva)],
                      ["Seguro mensal", brMoney(result.seguroMensal)],
                      ["Lance embutido", brMoney(result.lanceEmbutidoValor)],
                      ["Saldo após o lance", brMoney(result.saldoAposLance)],
                      ["Crédito líquido", brMoney(result.creditoLiquido)],
                    ].map(([label, value]) => <div className="flex justify-between gap-2 py-2" key={label}><dt>{label}</dt><dd className="font-semibold">{value}</dd></div>)}
                  </dl>
                </CardContent>
              </Card>
              <Card className={card}>
                <CardHeader><SectionTitle icon={CheckCircle2} title="Resumo para WhatsApp" /></CardHeader>
                <CardContent className="space-y-3"><textarea className="min-h-[260px] w-full rounded-2xl border bg-slate-50 p-3 text-sm" readOnly value={resumoTexto} /><div className="flex flex-wrap items-center gap-2"><Button onClick={copyResumo} className="rounded-2xl"><Copy className="mr-2 h-4 w-4" />{copied ? "Copiado!" : "Copiar resumo"}</Button></div></CardContent>
              </Card>
            </>}
          </div>
        </div>
        {selectedLead && <div className={salvando ? "pointer-events-none" : ""}>
          <GrupoTabela group={selectedGroup} onSelectRange={salvando ? undefined : selecionarFaixa} />
        </div>}
      </fieldset>
    </div>
  );
}
