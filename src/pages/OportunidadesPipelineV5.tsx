// src/pages/OportunidadesPipelineV5.tsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { supabase } from "@/lib/supabaseClient";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

type Lead = {
  id: string;
  nome: string;
  telefone?: string | null;
  email?: string | null;
  origem?: string | null;
  partner_id?: string | null;
  owner_id?: string | null;
  created_at?: string | null;
};
type PartnerType = "amigo" | "institucional";
type Partner = { id: string; nome: string; tipo: PartnerType };
type LeadForm = {
  nome: string;
  pais: CountryCode;
  telefone: string;
  email: string;
  origem: string;
  partnerType: PartnerType | "";
  partnerId: string;
};
type Vendedor = {
  id: string;
  auth_user_id: string;
  nome: string;
  role?: string | null;
  user_role?: string | null;
  unit_id?: string | null;
  hierarchy_level?: string | null;
};
type StageUI =
  | "novo"
  | "contato_andamento"
  | "qualificacao_diagnostico"
  | "negociacao_follow_up"
  | "fechamento_documentacao"
  | "fechado_ganho"
  | "fechado_perdido";
type LostDestination = "descartado" | "nutricao";
type Opp = {
  id: string;
  codigo?: string | null;
  next_follow_up_at?: string | null;
  lead_id: string;
  vendedor_id: string;
  owner_id?: string | null;
  segmento: string | null;
  valor_credito: number | null;
  observacao?: string | null;
  score?: number | null;
  estagio: string | null;
  expected_close_at?: string | null;
  created_at: string;
  credito_desejado?: number | null;
  parcela_desejada?: number | null;
  lance_disponivel?: number | null;
  prazo_contemplacao?: string | null;
  finalidade_recurso?: string | null;
  reuniao_at?: string | null;
  reuniao_tipo?: string | null;
  reuniao_link?: string | null;
  proposta_id?: string | null;
  fechamento_previsto_em?: string | null;
  documentos_pendentes?: string | null;
  lost_reason?: string | null;
  lost_details?: string | null;
  lost_destination?: LostDestination | null;
  won_at?: string | null;
  lost_at?: string | null;
};
type Note = {
  id: string;
  opportunity_id: string;
  lead_id?: string | null;
  user_id?: string | null;
  note: string;
  kind: string;
  created_at: string;
};
type Proposal = {
  id: string;
  lead_id?: string | null;
  created_at?: string | null;
  modelo?: string | null;
  tipo?: string | null;
  segmento?: string | null;
  valor_credito?: number | null;
  credito?: number | null;
  [key: string]: any;
};

const C = {
  red: "#A11C27",
  navy: "#1E293F",
  gold: "#B5A573",
  goldLight: "#E0CE8C",
  off: "#F5F5F5",
  ink2: "#334155",
  ok: "#0f766e",
  warn: "#b45309",
  danger: "#991b1b",
  slate: "#64748b",
};
const PAGE_SIZE = 5;
const segmentos = [
  "Automóvel",
  "Imóvel",
  "Motocicleta",
  "Serviços",
  "Pesados",
  "Imóvel Estendido",
];
const origins = [
  "Porta a Porta",
  "Network",
  "WhatsApp",
  "Facebook",
  "TikTok",
  "LinkedIn",
  "Kwai",
  "Instagram",
  "Indicação",
];
const EMPTY_LEAD_FORM: LeadForm = {
  nome: "",
  pais: "BR",
  telefone: "",
  email: "",
  origem: "WhatsApp",
  partnerType: "",
  partnerId: "",
};
const countryNames =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["pt-BR"], { type: "region" })
    : null;
const phoneCountries = getCountries()
  .map((code) => ({
    code,
    name: countryNames?.of(code) || code,
    dialCode: getCountryCallingCode(code),
  }))
  .sort((a, b) => {
    if (a.code === "BR") return -1;
    if (b.code === "BR") return 1;
    return a.name.localeCompare(b.name, "pt-BR");
  });
const chartColors = [
  C.red,
  C.navy,
  C.gold,
  C.goldLight,
  "#7f1d1d",
  "#475569",
  "#a16207",
  "#0f766e",
];

// Mantém os valores já gravados no CRM para preservar a posição dos cartões.
const stageDbLabels: Record<StageUI, string> = {
  novo: "Novo",
  contato_andamento: "Contato em Andamento",
  qualificacao_diagnostico: "Qualificação e Diagnóstico",
  negociacao_follow_up: "Negociação e Follow-up",
  fechamento_documentacao: "Fechamento e Documentação",
  fechado_ganho: "Fechado (Ganho)",
  fechado_perdido: "Fechado (Perdido)",
};
const stageLabels: Record<StageUI, string> = {
  novo: "Início",
  contato_andamento: "Qualificação",
  qualificacao_diagnostico: "Aguardando proposta",
  negociacao_follow_up: "Negociação e follow-up",
  fechamento_documentacao: "Fechamento / aguardando documentação",
  fechado_ganho: "Venda ganha",
  fechado_perdido: "Venda perdida",
};
const stageDescriptions: Record<Exclude<StageUI, "fechado_ganho" | "fechado_perdido">, string> = {
  novo: "Novo contato cadastrado. Mova para Qualificação quando iniciar a conversa e começar a identificar o objetivo.",
  contato_andamento: "Investigue objetivo, prazo, orçamento e disponibilidade para lance. Avance quando houver informações suficientes para preparar a proposta.",
  qualificacao_diagnostico: "Diagnóstico concluído e proposta em preparação. Mova quando a proposta tiver sido apresentada ao cliente.",
  negociacao_follow_up: "O cliente já recebeu a proposta. Registre dúvidas, negociações e o próximo contato. Avance quando ele decidir contratar.",
  fechamento_documentacao: "Cliente decidiu contratar. Acompanhe documentos e formalização até confirmar a venda.",
};
const oldToStage: Record<string, StageUI> = {
  Novo: "novo",
  "Novo Lead": "novo",
  "Contato em Andamento": "contato_andamento",
  Qualificando: "qualificacao_diagnostico",
  Qualificação: "qualificacao_diagnostico",
  Qualificacao: "qualificacao_diagnostico",
  "Qualificando/Diagnóstico": "qualificacao_diagnostico",
  "Qualificação e Diagnóstico": "qualificacao_diagnostico",
  "Reunião Agendada": "qualificacao_diagnostico",
  Proposta: "negociacao_follow_up",
  "Proposta Apresentada": "negociacao_follow_up",
  proposta_apresentada: "negociacao_follow_up",
  negociacao_follow_up: "negociacao_follow_up",
  Negociação: "negociacao_follow_up",
  Negociacao: "negociacao_follow_up",
  "Proposta Apresentada/Negociação": "negociacao_follow_up",
  "Negociação e Follow-up": "negociacao_follow_up",
  "Fechamento Programado/Aguardando Documentos": "fechamento_documentacao",
  "Fechamento e Documentação": "fechamento_documentacao",
  "Fechado (Ganho)": "fechado_ganho",
  "Fechado (Perdido)": "fechado_perdido",
};
type ActiveStage = Exclude<StageUI, "fechado_ganho" | "fechado_perdido">;
const activeStages: ActiveStage[] = [
  "novo",
  "contato_andamento",
  "qualificacao_diagnostico",
  "negociacao_follow_up",
  "fechamento_documentacao",
];
const allStages: StageUI[] = [
  ...activeStages,
  "fechado_ganho",
  "fechado_perdido",
];
const lostReasons = [
  "Sem renda",
  "Não respondeu",
  "Achou caro",
  "Comprou financiamento",
  "Consultou terceiro e travou",
  "Sem urgência",
  "Crédito/parcela incompatível",
  "Prazo de contemplação não atendia",
  "Outro",
];

const onlyDigits = (v?: string | null) => String(v || "").replace(/\D/g, "");
const normalizeText = (v?: string | null) =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
const normalizeStage = (s?: string | null): StageUI =>
  oldToStage[String(s || "").trim()] ||
  Object.entries(oldToStage).find(([label]) => normalizeText(label) === normalizeText(s))?.[1] ||
  "novo";
const dbStage = (s: StageUI) => stageDbLabels[s];
const moneyBase = (o: Opp) =>
  Number(o.valor_credito || o.credito_desejado || 0);
const fmtBRL = (n?: number | null) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(Number(n || 0));
const fmtBRLCompact = (n?: number | null) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(Number(n || 0));
const todayYMD = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysBetween = (iso?: string | null) => {
  if (!iso) return null;
  const a = new Date(`${todayYMD()}T00:00:00`).getTime();
  const b = new Date(`${iso.slice(0, 10)}T00:00:00`).getTime();
  return Math.round((b - a) / 86400000);
};
const opportunityAge = (iso?: string | null) => {
  if (!iso) return "Tempo indisponível";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Tempo indisponível";
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.max(0, Math.round((today - start) / 86400000));
  return days === 0 ? "Hoje" : days === 1 ? "Há 1 dia" : `Há ${days} dias`;
};
const fmtDateBR = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};
const fmtDateShortBR = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
};
const fmtDateTimeBR = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};
const storedPhone = (phone?: string | null) => {
  const raw = String(phone || "").trim();
  if (!raw) return null;
  return (
    parsePhoneNumberFromString(
      raw.startsWith("+") ? raw : raw,
      raw.startsWith("+") ? undefined : "BR",
    ) || null
  );
};
const formatPhone = (phone?: string | null) =>
  storedPhone(phone)?.formatInternational() || phone || "—";
const waNumber = (phone?: string | null) =>
  storedPhone(phone)?.number.replace("+", "") || null;
const parseLeadPhone = (country: CountryCode, phone: string) => {
  const parsed = parsePhoneNumberFromString(phone, country);
  return parsed?.isValid() ? parsed.number : null;
};
const formatBRLInput = (raw: string) =>
  fmtBRL(Number(onlyDigits(raw) || "0") / 100);
const parseBRL = (raw: string) =>
  Number(
    String(raw || "")
      .replace(/\s/g, "")
      .replace("R$", "")
      .replace(/\./g, "")
      .replace(",", "."),
  ) || 0;
const brlInputFromNumber = (n?: number | null) => fmtBRL(Number(n || 0));
const tempLabel = (score?: number | null) => {
  const s = Number(score || 1);
  if (s >= 4) return { label: "Quente", color: C.red };
  if (s === 3) return { label: "Morno", color: C.warn };
  return { label: "Frio", color: C.navy };
};
const urgencyLabel = (o: Opp) => {
  const d = daysBetween(
    o.expected_close_at || o.fechamento_previsto_em || null,
  );
  if (d === null) return { label: "Sem data", color: C.slate };
  if (d < 0) return { label: `${Math.abs(d)}d atraso`, color: C.danger };
  if (d === 0) return { label: "Hoje", color: C.red };
  if (d <= 3) return { label: `${d}d`, color: C.warn };
  return { label: `${d}d`, color: C.ok };
};
function MoneyInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      style={inputStyle}
      value={value}
      placeholder={placeholder || "R$ 0,00"}
      onChange={(e) => onChange(formatBRLInput(e.target.value))}
    />
  );
}

function StageInfo({ stage }: { stage: ActiveStage }) {
  const description = stageDescriptions[stage];
  return (
    <abbr
      style={stageInfoIcon}
      title={description}
      aria-label={`${stageLabels[stage]}: ${description}`}
      tabIndex={0}
    >
      i
    </abbr>
  );
}

export default function OportunidadesPipelineV5() {
  const navigate = useNavigate();
  const [meId, setMeId] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [vendedores, setVendedores] = useState<Vendedor[]>([]);
  const [opps, setOpps] = useState<Opp[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposalCodes, setProposalCodes] = useState<Map<string, number | null>>(new Map());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [vendorFilter, setVendorFilter] = useState("__all__");
  const [segmentFilter, setSegmentFilter] = useState("__all__");
  const [tempFilter, setTempFilter] = useState("__all__");
  const [dueFilter, setDueFilter] = useState("__all__");
  const [dragOver, setDragOver] = useState<StageUI | null>(null);
  const [stagePages, setStagePages] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<Opp | null>(null);
  const [newNote, setNewNote] = useState("");
  const [lostModal, setLostModal] = useState<Opp | null>(null);
  const [lostDestination, setLostDestination] = useState<LostDestination | "">("");
  const [lostReason, setLostReason] = useState("Não respondeu");
  const [lostDetails, setLostDetails] = useState("");
  const [wonModal, setWonModal] = useState<Opp | null>(null);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [leadForm, setLeadForm] = useState<LeadForm>(EMPTY_LEAD_FORM);
  const [newOppOpen, setNewOppOpen] = useState(false);
  const [oppLeadId, setOppLeadId] = useState("");
  const [oppLeadSearch, setOppLeadSearch] = useState("");

  async function loadAll() {
    setLoading(true);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id || null;
    setMeId(uid);
    if (!uid) {
      setLoading(false);
      return;
    }
    const { data: profile } = await supabase
      .from("users")
      .select("id,auth_user_id,nome,role,user_role,unit_id,hierarchy_level")
      .eq("auth_user_id", uid)
      .maybeSingle();
    if (!profile) {
      setLoading(false);
      return;
    }
    let unitType = "";
    if (profile.unit_id) {
      const { data: unit } = await supabase
        .from("units")
        .select("tipo")
        .eq("id", profile.unit_id)
        .maybeSingle();
      unitType = normalizeText(unit?.tipo);
    }
    const matrix =
      normalizeText(profile.hierarchy_level) === "matriz" ||
      (normalizeText(profile.role || profile.user_role) === "admin" &&
        unitType === "matriz");
    const branch =
      !matrix && normalizeText(profile.hierarchy_level) === "gestor_filial";
    let userQ = supabase
      .from("users")
      .select("id,auth_user_id,nome,role,user_role,unit_id,hierarchy_level")
      .eq("is_active", true)
      .order("nome");
    if (branch && profile.unit_id) userQ = userQ.eq("unit_id", profile.unit_id);
    if (!matrix && !branch) userQ = userQ.eq("id", profile.id);
    const { data: userRows } = await userQ;
    const scopedUsers = (userRows || [profile]) as Vendedor[];
    const authIds = Array.from(
      new Set(scopedUsers.map((u) => u.auth_user_id).filter(Boolean)),
    );
    let oppQ = supabase
      .from("opportunities")
      .select(
        "id,codigo,next_follow_up_at,lead_id,vendedor_id,owner_id,segmento,valor_credito,observacao,score,estagio,expected_close_at,created_at,credito_desejado,parcela_desejada,lance_disponivel,prazo_contemplacao,finalidade_recurso,reuniao_at,reuniao_tipo,reuniao_link,proposta_id,fechamento_previsto_em,documentos_pendentes,lost_reason,lost_details,lost_destination,won_at,lost_at",
      )
      .order("created_at", { ascending: false });
    if (!matrix)
      oppQ = authIds.length
        ? oppQ.in("vendedor_id", authIds)
        : oppQ.eq("vendedor_id", "00000000-0000-0000-0000-000000000000");
    const oppRes = await oppQ;
    const scopedOpps = (oppRes.data || []) as Opp[];
    let leadRows: Lead[] = [];
    if (matrix) {
      const { data } = await supabase
        .from("leads")
        .select("id,nome,telefone,email,origem,partner_id,owner_id,created_at")
        .order("created_at", { ascending: false });
      leadRows = (data || []) as Lead[];
    } else {
      const linkedIds = Array.from(
        new Set(scopedOpps.map((o) => o.lead_id).filter(Boolean)),
      );
      const [owned, linked] = await Promise.all([
        authIds.length
          ? supabase
              .from("leads")
              .select(
                "id,nome,telefone,email,origem,partner_id,owner_id,created_at",
              )
              .in("owner_id", authIds)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] as any[] }),
        linkedIds.length
          ? supabase
              .from("leads")
              .select(
                "id,nome,telefone,email,origem,partner_id,owner_id,created_at",
              )
              .in("id", linkedIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      leadRows = Array.from(
        new Map(
          [...(owned.data || []), ...(linked.data || [])].map((lead: any) => [
            lead.id,
            lead as Lead,
          ]),
        ).values(),
      );
    }
    const { data: partnerRows } = await supabase
      .from("partners")
      .select("id,nome,tipo")
      .order("nome", { ascending: true });
    setLeads(leadRows);
    setPartners((partnerRows || []) as Partner[]);
    setVendedores(scopedUsers);
    setOpps(scopedOpps);
    const codes = new Map<string, number | null>();
    const byLead = new Map<string, Opp[]>();
    for (const op of scopedOpps) {
      byLead.set(op.lead_id, [...(byLead.get(op.lead_id) || []), op]);
    }
    for (const list of byLead.values()) {
      list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
    }
    const leadIds = Array.from(byLead.keys());
    for (let i = 0; i < leadIds.length; i += 50) {
      const batch = leadIds.slice(i, i + 50);
      const start = new Date(Math.min(...batch.flatMap((id) => (byLead.get(id) || []).map((op) => Date.parse(op.created_at))))).toISOString();
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.from("sim_simulations")
          .select("id,code,lead_id,created_at")
          .in("lead_id", batch).gte("created_at", start)
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .range(offset, offset + 999);
        if (error) { console.warn("Falha ao carregar simulações", error.message); break; }
        for (const sim of data || []) {
          const at = Date.parse(sim.created_at);
          const op = byLead.get(sim.lead_id)?.find((item) => Date.parse(item.created_at) <= at);
          if (op && !codes.has(op.id)) codes.set(op.id, sim.code ?? null);
        }
        if (!data || data.length < 1000) break;
      }
    }
    const explicitIds = Array.from(new Set(scopedOpps.filter((op) => !codes.has(op.id) && op.proposta_id).map((op) => op.proposta_id!)));
    const explicitCodes = new Map<string, number | null>();
    for (let i = 0; i < explicitIds.length; i += 100) {
      const { data } = await supabase.from("sim_simulations").select("id,code").in("id", explicitIds.slice(i, i + 100));
      for (const row of data || []) explicitCodes.set(row.id, row.code ?? null);
    }
    for (const op of scopedOpps) {
      if (!codes.has(op.id) && op.proposta_id && explicitCodes.has(op.proposta_id)) codes.set(op.id, explicitCodes.get(op.proposta_id) ?? null);
    }
    setProposalCodes(codes);
    const ids = scopedOpps.map((o) => o.id);
    if (ids.length) {
      const nres = await supabase
        .from("opportunity_notes")
        .select("id,opportunity_id,lead_id,user_id,note,kind,created_at")
        .in("opportunity_id", ids)
        .order("created_at", { ascending: false });
      if (!nres.error) setNotes((nres.data || []) as Note[]);
    } else setNotes([]);
    setLoading(false);
  }
  useEffect(() => {
    loadAll();
  }, []);

  const leadMap = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const vendorMap = useMemo(
    () => new Map(vendedores.map((v) => [v.auth_user_id, v.nome])),
    [vendedores],
  );
  const noteMap = useMemo(() => {
    const m = new Map<string, Note[]>();
    for (const n of notes)
      m.set(n.opportunity_id, [...(m.get(n.opportunity_id) || []), n]);
    return m;
  }, [notes]);
  const availablePartners = useMemo(
    () => partners.filter((partner) => partner.tipo === leadForm.partnerType),
    [partners, leadForm.partnerType],
  );
  const opportunityLeadMatches = useMemo(() => {
    const textNeedle = normalizeText(oppLeadSearch);
    const digitNeedle = onlyDigits(oppLeadSearch);
    if (!textNeedle && !digitNeedle) return leads.slice(0, 8);
    return leads
      .filter((lead) => {
        const text = normalizeText(`${lead.nome} ${lead.email || ""}`);
        const digits = onlyDigits(lead.telefone);
        return (
          text.includes(textNeedle) ||
          (!!digitNeedle && digits.includes(digitNeedle))
        );
      })
      .slice(0, 12);
  }, [leads, oppLeadSearch]);
  const selectedOpportunityLead = useMemo(
    () => leads.find((lead) => lead.id === oppLeadId) || null,
    [leads, oppLeadId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opps.filter((o) => {
      const lead = leadMap.get(o.lead_id);
      const vendor = vendorMap.get(o.vendedor_id) || "";
      const temp = tempLabel(o.score).label.toLowerCase();
      const due = urgencyLabel(o);
      const hay =
        `${lead?.nome || ""} ${lead?.telefone || ""} ${vendor} ${o.segmento || ""} ${o.estagio || ""} ${o.finalidade_recurso || ""}`.toLowerCase();
      if (vendorFilter !== "__all__" && o.vendedor_id !== vendorFilter)
        return false;
      if (segmentFilter !== "__all__" && o.segmento !== segmentFilter)
        return false;
      if (tempFilter !== "__all__" && temp !== tempFilter) return false;
      if (dueFilter === "late" && !due.label.includes("atraso")) return false;
      if (dueFilter === "today" && due.label !== "Hoje") return false;
      if (dueFilter === "nodate" && due.label !== "Sem data") return false;
      return !q || hay.includes(q);
    });
  }, [
    opps,
    leadMap,
    vendorMap,
    search,
    vendorFilter,
    segmentFilter,
    tempFilter,
    dueFilter,
  ]);

  const openPipeline = useMemo(
    () =>
      filtered.filter(
        (o) =>
          !["fechado_ganho", "fechado_perdido"].includes(
            normalizeStage(o.estagio),
          ),
      ),
    [filtered],
  );
  const wonOpps = useMemo(
    () => filtered.filter((o) => normalizeStage(o.estagio) === "fechado_ganho"),
    [filtered],
  );
  const lostOpps = useMemo(
    () =>
      filtered.filter((o) => normalizeStage(o.estagio) === "fechado_perdido"),
    [filtered],
  );
  const stageData = useMemo(
    () =>
      activeStages.map((s) => {
        const rows = openPipeline.filter(
          (o) => normalizeStage(o.estagio) === s,
        );
        return {
          stage: s,
          label: stageLabels[s],
          qtd: rows.length,
          total: rows.reduce((a, o) => a + moneyBase(o), 0),
        };
      }),
    [openPipeline],
  );
  const wonBySegment = useMemo(() => groupBySegment(wonOpps), [wonOpps]);
  const lostBySegment = useMemo(() => groupBySegment(lostOpps), [lostOpps]);
  const lossReasonData = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of lostOpps)
      m.set(
        o.lost_reason || "Não informado",
        (m.get(o.lost_reason || "Não informado") || 0) + 1,
      );
    return Array.from(m.entries()).map(([name, value]) => ({ name, value }));
  }, [lostOpps]);

  function byStage(stage: StageUI) {
    return openPipeline
      .filter((o) => normalizeStage(o.estagio) === stage)
      .sort((a, b) => {
        const da = daysBetween(
          a.expected_close_at || a.fechamento_previsto_em || null,
        );
        const db = daysBetween(
          b.expected_close_at || b.fechamento_previsto_em || null,
        );
        const va = da === null ? 999999 : da;
        const vb = db === null ? 999999 : db;
        if (va !== vb) return va - vb;
        return Number(b.score || 0) - Number(a.score || 0);
      });
  }
  const pageFor = (stage: StageUI) => Math.max(1, stagePages[stage] || 1);
  const setPageFor = (stage: StageUI, page: number, totalPages: number) =>
    setStagePages((p) => ({
      ...p,
      [stage]: Math.min(Math.max(1, page), Math.max(1, totalPages)),
    }));

  async function addNote(opportunity: Opp, text: string, kind = "manual") {
    const note = text.trim();
    if (!note) return;
    const { data, error } = await supabase
      .from("opportunity_notes")
      .insert({
        opportunity_id: opportunity.id,
        lead_id: opportunity.lead_id,
        user_id: meId,
        note,
        kind,
      })
      .select()
      .single();
    if (!error && data) setNotes((s) => [data as Note, ...s]);
  }
  async function updateOpp(
    op: Opp,
    patch: Partial<Opp>,
    noteText?: string,
    kind = "system",
  ) {
    setSaving(true);
    const { data, error } = await supabase
      .from("opportunities")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", op.id)
      .select()
      .single();
    setSaving(false);
    if (error) return alert(error.message);
    setOpps((s) => s.map((x) => (x.id === op.id ? (data as Opp) : x)));
    if (noteText) await addNote(data as Opp, noteText, kind);
    return data as Opp;
  }
  async function createLead() {
    const nome = leadForm.nome.trim();
    if (!nome) return alert("Informe o nome do lead.");
    const telefone = parseLeadPhone(leadForm.pais, leadForm.telefone);
    if (!telefone)
      return alert("Informe um telefone válido para o país selecionado.");
    const email = leadForm.email.trim().toLowerCase();
    if (email && !/^\S+@\S+\.\S+$/.test(email))
      return alert("Informe um e-mail válido ou deixe o campo vazio.");
    if (leadForm.origem === "Indicação" && !leadForm.partnerType)
      return alert("Selecione o tipo de parceiro indicador.");
    if (leadForm.origem === "Indicação" && !leadForm.partnerId)
      return alert("Selecione o parceiro indicador.");
    if (!meId) return alert("Usuário ainda não carregou.");

    setSaving(true);
    const { data: lead, error } = await supabase
      .from("leads")
      .insert({
        nome,
        telefone,
        email: email || null,
        origem: leadForm.origem,
        partner_id: leadForm.origem === "Indicação" ? leadForm.partnerId : null,
        owner_id: meId,
      })
      .select()
      .single();

    if (error) {
      setSaving(false);
      if (error.code === "23505")
        return alert(
          "Este telefone já está cadastrado no CRM. Pesquise o lead existente e crie a oportunidade por ele.",
        );
      return alert(error.message);
    }

    const { data: opp, error: opportunityError } = await supabase
      .from("opportunities")
      .insert({
        lead_id: lead.id,
        vendedor_id: meId,
        owner_id: meId,
        segmento: null,
        valor_credito: 0,
        score: 1,
        estagio: dbStage("novo"),
      })
      .select()
      .single();
    setSaving(false);

    if (opportunityError)
      return alert(
        "Lead criado, mas falhou ao criar oportunidade: " +
          opportunityError.message,
      );
    setLeads((current) => [lead as Lead, ...current]);
    setOpps((current) => [opp as Opp, ...current]);
    setLeadForm(EMPTY_LEAD_FORM);
    setNewLeadOpen(false);
  }

  async function createOpp() {
    if (!oppLeadId) return alert("Pesquise e selecione o lead.");
    if (!meId) return alert("Usuário ainda não carregou.");

    setSaving(true);
    const { data, error } = await supabase
      .from("opportunities")
      .insert({
        lead_id: oppLeadId,
        vendedor_id: meId,
        owner_id: meId,
        segmento: null,
        valor_credito: 0,
        score: 1,
        estagio: dbStage("novo"),
      })
      .select()
      .single();
    setSaving(false);

    if (error) return alert(error.message);
    setOpps((current) => [data as Opp, ...current]);
    setOppLeadId("");
    setOppLeadSearch("");
    setNewOppOpen(false);
  }
  async function saveEditing() {
    if (!editing) return;
    const patch: Partial<Opp> = {
      segmento: editing.segmento,
      valor_credito: Number(editing.valor_credito || 0),
      score: Number(editing.score || 1),
      expected_close_at: editing.expected_close_at || null,
      credito_desejado: Number(editing.credito_desejado || 0),
      parcela_desejada: Number(editing.parcela_desejada || 0),
      lance_disponivel: Number(editing.lance_disponivel || 0),
      prazo_contemplacao: editing.prazo_contemplacao || null,
      finalidade_recurso: editing.finalidade_recurso || null,
      reuniao_at: editing.reuniao_at || null,
      reuniao_tipo: editing.reuniao_tipo || null,
      reuniao_link: editing.reuniao_link || null,
      proposta_id: editing.proposta_id || null,
      fechamento_previsto_em: editing.fechamento_previsto_em || null,
      documentos_pendentes: editing.documentos_pendentes || null,
    };
    const saved = await updateOpp(editing, patch, newNote, "manual");
    if (saved) {
      setEditing(null);
      setNewNote("");
    }
  }
  async function moveStage(op: Opp, target: StageUI) {
    if (target === "fechado_perdido") {
      openLostModal(op);
      return;
    }
    if (target === "fechado_ganho") {
      setWonModal(op);
      return;
    }
    await updateOpp(
      op,
      { estagio: dbStage(target) },
      `Estágio alterado para ${stageLabels[target]}.`,
      "stage",
    );
  }
  function openLostModal(op: Opp) {
    setLostModal(op);
    setLostDestination(op.lost_destination || "");
    setLostReason(op.lost_reason || "Não respondeu");
    setLostDetails(op.lost_details || "");
  }
  async function confirmLost() {
    if (!lostModal) return;
    if (!lostDestination) return alert("Selecione o destino do lead.");
    const details = lostDetails.trim();
    if (lostDestination === "descartado" && !lostReason)
      return alert("Selecione o motivo da perda.");
    if (lostDestination === "descartado" && !details)
      return alert("Informe um resumo do motivo da perda.");
    const discarded = lostDestination === "descartado";
    const msg = discarded
      ? `Lead descartado. Motivo: ${lostReason}. Resumo: ${details}`
      : "Oportunidade encerrada e lead enviado para nutrição.";
    await updateOpp(
      lostModal,
      {
        estagio: dbStage("fechado_perdido"),
        lost_destination: lostDestination,
        lost_reason: discarded ? lostReason : null,
        lost_details: discarded ? details : null,
      },
      msg,
      "lost",
    );
    setLostModal(null);
    setLostDestination("");
    setLostReason("Não respondeu");
    setLostDetails("");
  }
  async function confirmWon(goCarteira: boolean) {
    if (!wonModal) return;
    const saved = await updateOpp(
      wonModal,
      { estagio: dbStage("fechado_ganho") },
      "Marcado como fechado ganho. Data de conversão registrada.",
      "won",
    );
    setWonModal(null);
    if (saved && goCarteira)
      navigate(`/carteira?lead_id=${saved.lead_id}&opportunity_id=${saved.id}`);
  }
  async function scheduleMeeting(op: Opp) {
    if (!op.reuniao_at) return alert("Informe data e hora da reunião.");
    const lead = leadMap.get(op.lead_id);
    const end = new Date(
      new Date(op.reuniao_at).getTime() + 60 * 60 * 1000,
    ).toISOString();
    const { error } = await supabase
      .from("agenda_eventos")
      .insert({
        tipo: "reuniao",
        titulo: `Reunião • ${lead?.nome || "Lead"}`,
        lead_id: op.lead_id,
        user_id: op.vendedor_id,
        inicio_at: op.reuniao_at,
        fim_at: end,
        origem: "manual",
        opportunity_id: op.id,
        meeting_link: op.reuniao_link || null,
        descricao: `Oportunidade: ${op.segmento || "—"}. Tipo: ${op.reuniao_tipo || "Reunião"}`,
      } as any);
    if (error) return alert(error.message);
    await addNote(
      op,
      `Reunião agendada para ${fmtDateTimeBR(op.reuniao_at)}${op.reuniao_link ? ` • Link: ${op.reuniao_link}` : ""}`,
      "meeting",
    );
    alert("Reunião criada na Agenda.");
  }
  async function loadProposalsForLead(leadId: string) {
    const { data, error } = await supabase
      .from("sim_simulations")
      .select("*")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(20);
    setProposals(!error ? ((data || []) as Proposal[]) : []);
  }
  function openEdit(op: Opp) {
    setEditing({ ...op });
    setNewNote("");
    loadProposalsForLead(op.lead_id);
  }
  function whatsappLink(op: Opp) {
    const lead = leadMap.get(op.lead_id);
    const phone = waNumber(lead?.telefone);
    if (!phone) return "";
    const st = normalizeStage(op.estagio);
    const first = (lead?.nome || "Olá").split(" ")[0];
    const messages: Record<StageUI, string> = {
      novo: `${first}, vi seu interesse em consórcio. Posso te fazer 2 perguntas rápidas para entender seu objetivo e montar uma estratégia melhor?`,
      contato_andamento: `${first}, tudo bem? Quero entender melhor seu objetivo para te orientar com uma estratégia adequada. Podemos conversar?`,
      qualificacao_diagnostico: `${first}, com base no que você me passou, vou organizar crédito, parcela, lance e prazo de contemplação para te orientar melhor.`,
      negociacao_follow_up: `${first}, ficou alguma dúvida ou ponto que você gostaria de ajustar na proposta? Posso comparar novas possibilidades para você.`,
      fechamento_documentacao: `${first}, estamos na etapa final. Vou te orientar nos documentos para avançarmos com segurança.`,
      fechado_ganho: `${first}, parabéns pela conquista! Vamos acompanhar tudo até a entrega do bem.`,
      fechado_perdido: `${first}, obrigado pela conversa. Quando fizer sentido retomar seu planejamento, fico à disposição.`,
    };
    return `https://wa.me/${phone}?text=${encodeURIComponent(messages[st])}`;
  }

  return (
    <div style={pageStyle}>
      <div style={bgStyle} />
      <header style={headerStyle}>
        <div>
          <div style={eyebrow}>CRM Consulmax</div>
          <h1 style={titleStyle}>Oportunidades</h1>
          <p style={subtitleStyle}>
            Funil comercial em cinco fases, do novo lead ao fechamento.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button style={btnGhost} onClick={loadAll}>
            Atualizar
          </button>
          <button
            style={btnSecondary}
            onClick={() => {
              setOppLeadId("");
              setOppLeadSearch("");
              setNewOppOpen(true);
            }}
          >
            + Oportunidade
          </button>
          <button style={btnPrimary} onClick={() => setNewLeadOpen(true)}>
            + Novo lead
          </button>
        </div>
      </header>

      <section style={filterCard}>
        <input
          style={inputStyle}
          placeholder="Buscar por lead, telefone, vendedor, estágio..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          style={inputStyle}
          value={vendorFilter}
          onChange={(e) => setVendorFilter(e.target.value)}
        >
          <option value="__all__">Todos vendedores</option>
          {vendedores.map((v) => (
            <option key={v.auth_user_id} value={v.auth_user_id}>
              {v.nome}
            </option>
          ))}
        </select>
        <select
          style={inputStyle}
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value)}
        >
          <option value="__all__">Todos segmentos</option>
          {segmentos.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          style={inputStyle}
          value={tempFilter}
          onChange={(e) => setTempFilter(e.target.value)}
        >
          <option value="__all__">Todas temperaturas</option>
          <option value="quente">Quente</option>
          <option value="morno">Morno</option>
          <option value="frio">Frio</option>
        </select>
        <select
          style={inputStyle}
          value={dueFilter}
          onChange={(e) => setDueFilter(e.target.value)}
        >
          <option value="__all__">Todas datas</option>
          <option value="late">Atrasadas</option>
          <option value="today">Hoje</option>
          <option value="nodate">Sem data</option>
        </select>
      </section>

      <section style={kpiScroller} aria-label="Indicadores do funil ativo">
        <div style={kpiGrid}>
          {stageData.map((item) => (
            <article key={item.stage} style={kpiCard}>
              <div style={kpiHeader}>
                <span>{item.label}</span>
                <StageInfo stage={item.stage} />
              </div>
              <strong style={kpiValue}>{item.qtd}</strong>
              <span style={kpiTotal}>{fmtBRLCompact(item.total)}</span>
            </article>
          ))}
        </div>
      </section>

      <section style={graphGridV2Style}>
        <div style={chartCard}>
          <div style={chartTitle}>Funil em aberto</div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={stageData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" hide />
              <YAxis allowDecimals={false} />
              <Tooltip
                formatter={(v: any, n: any) => (n === "total" ? fmtBRL(v) : v)}
              />
              <Bar dataKey="qtd" fill={C.navy} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ClosedDonutsCard wonRows={wonBySegment} lostRows={lostBySegment} />
        <LossReasonCard rows={lossReasonData} />
      </section>

      {loading ? (
        <div style={loadingStyle}>Carregando oportunidades…</div>
      ) : (
        <main style={boardStyleV5}>
          {activeStages.map((stage) => {
            const allRows = byStage(stage);
            const totalPages = Math.max(
              1,
              Math.ceil(allRows.length / PAGE_SIZE),
            );
            const current = Math.min(pageFor(stage), totalPages);
            const rows = allRows.slice(
              (current - 1) * PAGE_SIZE,
              current * PAGE_SIZE,
            );
            return (
              <section
                key={stage}
                style={{
                  ...columnStyle,
                  ...(dragOver === stage
                    ? { outline: `2px solid ${C.gold}` }
                    : {}),
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(stage);
                }}
                onDragLeave={() => setDragOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(null);
                  const id = e.dataTransfer.getData("text/plain");
                  const op = opps.find((x) => x.id === id);
                  if (op) moveStage(op, stage);
                }}
              >
                <div style={{ display: "grid", gridRow: "span 3", gridTemplateRows: "subgrid", paddingBottom: 12 }}>
                <div style={columnHeader}>
                  <div style={columnTitleWithInfo}>
                    <span>{stageLabels[stage]}</span>
                    <StageInfo stage={stage} />
                  </div>
                  <div style={pill}>{allRows.length}</div>
                </div>
                <p style={{ margin: "6px 0 10px", fontSize: 12, lineHeight: 1.45, color: C.slate }}>
                  {stageDescriptions[stage]}
                </p>
                <div style={columnTotal}>
                  {fmtBRLCompact(allRows.reduce((a, o) => a + moneyBase(o), 0))}
                </div>
                </div>
                <div style={{ display: "grid", gap: 10, alignSelf: "start" }}>
                  {rows.map((op) => (
                    <OppCard
                      key={op.id}
                      op={op}
                      lead={leadMap.get(op.lead_id)}
                      vendor={vendorMap.get(op.vendedor_id)}
                      proposalCode={proposalCodes.get(op.id)}
                      onEdit={() => openEdit(op)}
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", op.id)
                      }
                      whatsapp={whatsappLink(op)}
                    />
                  ))}
                  {!rows.length && (
                    <div style={emptyCol}>Nenhuma oportunidade</div>
                  )}
                </div>
                <div style={pagerStyle}>
                  <button
                    style={pagerBtn}
                    disabled={current <= 1}
                    onClick={() => setPageFor(stage, current - 1, totalPages)}
                  >
                    ‹
                  </button>
                  <span style={pagerText}>
                    {current}/{totalPages}
                  </span>
                  <button
                    style={pagerBtn}
                    disabled={current >= totalPages}
                    onClick={() => setPageFor(stage, current + 1, totalPages)}
                  >
                    ›
                  </button>
                </div>
              </section>
            );
          })}
        </main>
      )}

      {editing && (
        <EditModal
          editing={editing}
          setEditing={setEditing}
          leadName={leadMap.get(editing.lead_id)?.nome}
          proposals={proposals}
          newNote={newNote}
          setNewNote={setNewNote}
          noteMap={noteMap}
          saving={saving}
          saveEditing={saveEditing}
          moveStage={moveStage}
          scheduleMeeting={scheduleMeeting}
          openLostModal={openLostModal}
          setWonModal={setWonModal}
        />
      )}
      {lostModal && (
        <Modal
          title="Marcar como Fechado Perdido"
          onClose={() => setLostModal(null)}
        >
          <label style={labelStyle}>Destino do lead *</label>
          <select
            style={inputStyle}
            value={lostDestination}
            onChange={(e) =>
              setLostDestination(e.target.value as LostDestination | "")
            }
          >
            <option value="">Selecione o destino</option>
            <option value="descartado">Descartado</option>
            <option value="nutricao">Nutrição</option>
          </select>
          {lostDestination === "descartado" && (
            <>
              <label style={labelStyle}>Motivo da perda *</label>
              <select
                style={inputStyle}
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
              >
                {lostReasons.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <label style={labelStyle}>Resumo do motivo *</label>
              <textarea
                style={textareaStyle}
                value={lostDetails}
                onChange={(e) => setLostDetails(e.target.value)}
                placeholder="Resuma por que esta oportunidade foi descartada."
              />
            </>
          )}
          {lostDestination === "nutricao" && (
            <div style={nutritionHint}>
              A oportunidade será finalizada, mas o lead permanecerá disponível
              para uma retomada futura.
            </div>
          )}
          <div style={footerActions}>
            <button style={btnGhost} onClick={() => setLostModal(null)}>
              Cancelar
            </button>
            <button
              style={btnPrimary}
              disabled={saving || !lostDestination}
              onClick={confirmLost}
            >
              {lostDestination === "nutricao"
                ? "Finalizar em nutrição"
                : "Confirmar descarte"}
            </button>
          </div>
        </Modal>
      )}
      {wonModal && (
        <Modal title="Fechado Ganho" onClose={() => setWonModal(null)}>
          <p style={{ color: C.ink2 }}>
            A data de conversão será registrada. Deseja realizar o lançamento da
            venda agora?
          </p>
          <div style={footerActions}>
            <button style={btnGhost} onClick={() => confirmWon(false)}>
              Não, apenas marcar como ganho
            </button>
            <button style={btnPrimary} onClick={() => confirmWon(true)}>
              Sim, lançar venda agora
            </button>
          </div>
        </Modal>
      )}
      {newLeadOpen && (
        <Modal title="Novo Lead" onClose={() => setNewLeadOpen(false)}>
          <label style={labelStyle}>Nome *</label>
          <input
            style={inputStyle}
            value={leadForm.nome}
            onChange={(e) => setLeadForm({ ...leadForm, nome: e.target.value })}
            autoFocus
          />

          <div style={phoneFieldGrid}>
            <div>
              <label style={labelStyle}>País *</label>
              <select
                style={inputStyle}
                value={leadForm.pais}
                onChange={(e) =>
                  setLeadForm({
                    ...leadForm,
                    pais: e.target.value as CountryCode,
                    telefone: "",
                  })
                }
              >
                {phoneCountries.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.name} (+{country.dialCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Telefone *</label>
              <input
                type="tel"
                style={inputStyle}
                value={leadForm.telefone}
                onChange={(e) =>
                  setLeadForm({ ...leadForm, telefone: e.target.value })
                }
                placeholder="DDD + número"
              />
            </div>
          </div>

          <label style={labelStyle}>E-mail (opcional)</label>
          <input
            type="email"
            style={inputStyle}
            value={leadForm.email}
            onChange={(e) =>
              setLeadForm({ ...leadForm, email: e.target.value })
            }
          />

          <label style={labelStyle}>Origem</label>
          <select
            style={inputStyle}
            value={leadForm.origem}
            onChange={(e) =>
              setLeadForm({
                ...leadForm,
                origem: e.target.value,
                partnerType: "",
                partnerId: "",
              })
            }
          >
            {origins.map((origin) => (
              <option key={origin} value={origin}>
                {origin}
              </option>
            ))}
          </select>

          {leadForm.origem === "Indicação" && (
            <div style={partnerBox}>
              <label style={labelStyle}>Tipo de parceiro *</label>
              <select
                style={inputStyle}
                value={leadForm.partnerType}
                onChange={(e) =>
                  setLeadForm({
                    ...leadForm,
                    partnerType: e.target.value as PartnerType,
                    partnerId: "",
                  })
                }
              >
                <option value="">Selecione o tipo</option>
                <option value="amigo">Parceiro Amigo</option>
                <option value="institucional">Parceiro Institucional</option>
              </select>

              <label style={labelStyle}>Parceiro *</label>
              <select
                style={inputStyle}
                value={leadForm.partnerId}
                onChange={(e) =>
                  setLeadForm({ ...leadForm, partnerId: e.target.value })
                }
                disabled={
                  !leadForm.partnerType || availablePartners.length === 0
                }
              >
                <option value="">Selecione o parceiro</option>
                {availablePartners.map((partner) => (
                  <option key={partner.id} value={partner.id}>
                    {partner.nome}
                  </option>
                ))}
              </select>
              {leadForm.partnerType && availablePartners.length === 0 && (
                <div style={formHint}>
                  Nenhum parceiro deste tipo está disponível para o seu usuário.
                </div>
              )}
            </div>
          )}

          <div style={footerActions}>
            <button style={btnGhost} onClick={() => setNewLeadOpen(false)}>
              Cancelar
            </button>
            <button style={btnPrimary} disabled={saving} onClick={createLead}>
              {saving ? "Criando..." : "Criar lead"}
            </button>
          </div>
        </Modal>
      )}

      {newOppOpen && (
        <Modal title="Nova Oportunidade" onClose={() => setNewOppOpen(false)}>
          <label style={labelStyle}>Pesquisar lead</label>
          <input
            style={inputStyle}
            value={oppLeadSearch}
            onChange={(e) => {
              setOppLeadSearch(e.target.value);
              setOppLeadId("");
            }}
            placeholder="Nome, telefone ou e-mail"
            autoFocus
          />

          <div style={leadResults}>
            {opportunityLeadMatches.map((lead) => (
              <button
                type="button"
                key={lead.id}
                style={{
                  ...leadResultButton,
                  ...(lead.id === oppLeadId ? selectedLeadResult : {}),
                }}
                onClick={() => setOppLeadId(lead.id)}
              >
                <strong>{lead.nome}</strong>
                <span>
                  {formatPhone(lead.telefone)}
                  {lead.email ? ` • ${lead.email}` : ""}
                </span>
              </button>
            ))}
            {opportunityLeadMatches.length === 0 && (
              <div style={emptyLeadResults}>Nenhum lead encontrado.</div>
            )}
          </div>

          {selectedOpportunityLead && (
            <div style={selectedLeadPreview}>
              <strong>{selectedOpportunityLead.nome}</strong>
              <span>
                {formatPhone(selectedOpportunityLead.telefone)}
                {selectedOpportunityLead.email
                  ? ` • ${selectedOpportunityLead.email}`
                  : ""}
              </span>
              <small>
                A oportunidade será criada automaticamente no estágio Novo.
              </small>
            </div>
          )}

          <div style={footerActions}>
            <button style={btnGhost} onClick={() => setNewOppOpen(false)}>
              Cancelar
            </button>
            <button
              style={btnPrimary}
              disabled={saving || !oppLeadId}
              onClick={createOpp}
            >
              {saving ? "Criando..." : "Criar oportunidade"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function groupBySegment(rows: Opp[]) {
  const map = new Map<string, { name: string; value: number; total: number }>();
  for (const o of rows) {
    const key = o.segmento || "Sem segmento";
    const prev = map.get(key) || { name: key, value: 0, total: 0 };
    prev.value += 1;
    prev.total += moneyBase(o);
    map.set(key, prev);
  }
  const ordered = [
    ...segmentos,
    ...Array.from(map.keys()).filter((s) => !segmentos.includes(s)),
  ];
  return ordered.map((s) => map.get(s)).filter(Boolean) as {
    name: string;
    value: number;
    total: number;
  }[];
}
function ClosedDonutsCard({
  wonRows,
  lostRows,
}: {
  wonRows: { name: string; value: number; total: number }[];
  lostRows: { name: string; value: number; total: number }[];
}) {
  return (
    <div style={chartCard}>
      <div style={chartTitle}>Fechados por segmento</div>
      <div style={closedDonutGrid}>
        <MiniDonut title="Ganho" rows={wonRows} />
        <MiniDonut title="Perdido" rows={lostRows} />
      </div>
    </div>
  );
}
function MiniDonut({
  title,
  rows,
}: {
  title: string;
  rows: { name: string; value: number; total: number }[];
}) {
  const totalQtd = rows.reduce((a, r) => a + r.value, 0);
  const totalValor = rows.reduce((a, r) => a + r.total, 0);
  return (
    <div style={miniDonutBox}>
      <div style={miniDonutTitle}>{title}</div>
      {rows.length ? (
        <>
          <div style={{ height: 126 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={34}
                  outerRadius={52}
                  paddingAngle={3}
                >
                  {rows.map((_, i) => (
                    <Cell key={i} fill={chartColors[i % chartColors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v: any, _n: any, p: any) => [
                    `${v} • ${fmtBRLCompact(p.payload.total)}`,
                    p.payload.name,
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div style={miniDonutTotal}>
            <b>{totalQtd}</b>
            <span>{fmtBRLCompact(totalValor)}</span>
          </div>
          <div style={miniLegend}>
            {rows.slice(0, 4).map((r, i) => (
              <div key={r.name} style={legendItem}>
                <span
                  style={{
                    ...legendDot,
                    background: chartColors[i % chartColors.length],
                  }}
                />{" "}
                <span>{r.name}</span>
                <b>{r.value}</b>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div style={miniEmpty}>Sem dados</div>
      )}
    </div>
  );
}
function LossReasonCard({ rows }: { rows: { name: string; value: number }[] }) {
  return (
    <div style={chartCard}>
      <div style={chartTitle}>Motivos da perda</div>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie
              data={rows}
              dataKey="value"
              nameKey="name"
              outerRadius={78}
              label
            >
              {rows.map((_, i) => (
                <Cell key={i} fill={chartColors[i % chartColors.length]} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      ) : (
        <div style={emptyChart}>Sem perdas no filtro atual.</div>
      )}
    </div>
  );
}

function EditModal(props: {
  editing: Opp;
  setEditing: (o: Opp | null) => void;
  leadName?: string;
  proposals: Proposal[];
  newNote: string;
  setNewNote: (v: string) => void;
  noteMap: Map<string, Note[]>;
  saving: boolean;
  saveEditing: () => void;
  moveStage: (op: Opp, stage: StageUI) => void;
  scheduleMeeting: (op: Opp) => void;
  openLostModal: (o: Opp) => void;
  setWonModal: (o: Opp) => void;
}) {
  const {
    editing,
    setEditing,
    leadName,
    proposals,
    newNote,
    setNewNote,
    noteMap,
    saving,
    saveEditing,
    moveStage,
    scheduleMeeting,
    openLostModal,
    setWonModal,
  } = props;
  return (
    <Modal
      title={`Tratar oportunidade • ${leadName || "Lead"}`}
      onClose={() => setEditing(null)}
      wide
    >
      <div style={modalGrid}>
        <div style={modalSection}>
          <h3 style={sectionTitle}>Dados comerciais</h3>
          <label style={labelStyle}>Estágio atual</label>
          <select
            style={inputStyle}
            value={normalizeStage(editing.estagio)}
            onChange={(e) => moveStage(editing, e.target.value as StageUI)}
          >
            {allStages.map((s) => (
              <option key={s} value={s}>
                {stageLabels[s]}
              </option>
            ))}
          </select>
          <label style={labelStyle}>Segmento</label>
          <select
            style={inputStyle}
            value={editing.segmento || "Automóvel"}
            onChange={(e) =>
              setEditing({ ...editing, segmento: e.target.value })
            }
          >
            {segmentos.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <label style={labelStyle}>Valor do crédito</label>
          <MoneyInput
            value={brlInputFromNumber(editing.valor_credito)}
            onChange={(v) =>
              setEditing({ ...editing, valor_credito: parseBRL(v) })
            }
          />
          <label style={labelStyle}>Score / Temperatura</label>
          <select
            style={inputStyle}
            value={String(editing.score || 1)}
            onChange={(e) =>
              setEditing({ ...editing, score: Number(e.target.value) })
            }
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} • {tempLabel(n).label}
              </option>
            ))}
          </select>
          <label style={labelStyle}>Previsão de fechamento</label>
          <input
            style={inputStyle}
            type="date"
            value={editing.expected_close_at || ""}
            onChange={(e) =>
              setEditing({ ...editing, expected_close_at: e.target.value })
            }
          />
        </div>
        <div style={modalSection}>
          <h3 style={sectionTitle}>Qualificação e Diagnóstico</h3>
          <label style={labelStyle}>Crédito desejado</label>
          <MoneyInput
            value={brlInputFromNumber(editing.credito_desejado)}
            onChange={(v) =>
              setEditing({ ...editing, credito_desejado: parseBRL(v) })
            }
          />
          <label style={labelStyle}>Parcela desejada</label>
          <MoneyInput
            value={brlInputFromNumber(editing.parcela_desejada)}
            onChange={(v) =>
              setEditing({ ...editing, parcela_desejada: parseBRL(v) })
            }
          />
          <label style={labelStyle}>Valor disponível para lance</label>
          <MoneyInput
            value={brlInputFromNumber(editing.lance_disponivel)}
            onChange={(v) =>
              setEditing({ ...editing, lance_disponivel: parseBRL(v) })
            }
          />
          <label style={labelStyle}>Prazo pretendido para contemplação</label>
          <input
            style={inputStyle}
            value={editing.prazo_contemplacao || ""}
            onChange={(e) =>
              setEditing({ ...editing, prazo_contemplacao: e.target.value })
            }
          />
          <label style={labelStyle}>Finalidade do recurso</label>
          <textarea
            style={textareaStyle}
            value={editing.finalidade_recurso || ""}
            onChange={(e) =>
              setEditing({ ...editing, finalidade_recurso: e.target.value })
            }
          />
        </div>
        <div style={modalSection}>
          <h3 style={sectionTitle}>Agendamento de reunião</h3>
          <label style={labelStyle}>Data e hora</label>
          <input
            style={inputStyle}
            type="datetime-local"
            value={editing.reuniao_at ? editing.reuniao_at.slice(0, 16) : ""}
            onChange={(e) =>
              setEditing({
                ...editing,
                reuniao_at: e.target.value
                  ? new Date(e.target.value).toISOString()
                  : null,
              })
            }
          />
          <label style={labelStyle}>Tipo</label>
          <select
            style={inputStyle}
            value={editing.reuniao_tipo || "WhatsApp"}
            onChange={(e) =>
              setEditing({ ...editing, reuniao_tipo: e.target.value })
            }
          >
            <option>WhatsApp</option>
            <option>Ligação</option>
            <option>Presencial</option>
            <option>Google Meet</option>
            <option>Outro</option>
          </select>
          <label style={labelStyle}>Link da sala</label>
          <input
            style={inputStyle}
            value={editing.reuniao_link || ""}
            onChange={(e) =>
              setEditing({ ...editing, reuniao_link: e.target.value })
            }
          />
          <button style={btnSecondary} onClick={() => scheduleMeeting(editing)}>
            Criar na Agenda
          </button>
        </div>
        <div style={modalSection}>
          <h3 style={sectionTitle}>Proposta e follow-up</h3>
          <label style={labelStyle}>Propostas salvas para este lead</label>
          <select
            style={inputStyle}
            value={editing.proposta_id || ""}
            onChange={(e) =>
              setEditing({ ...editing, proposta_id: e.target.value || null })
            }
          >
            <option value="">Nenhuma proposta selecionada</option>
            {proposals.map((p) => (
              <option key={p.id} value={p.id}>
                {p.modelo || p.tipo || "Proposta"} • {fmtDateBR(p.created_at)} •{" "}
                {fmtBRLCompact(p.valor_credito || p.credito)}
              </option>
            ))}
          </select>
        </div>
        <div style={modalSection}>
          <h3 style={sectionTitle}>Fechamento e documentação</h3>
          <label style={labelStyle}>Data prevista</label>
          <input
            style={inputStyle}
            type="date"
            value={editing.fechamento_previsto_em || ""}
            onChange={(e) =>
              setEditing({ ...editing, fechamento_previsto_em: e.target.value })
            }
          />
          <label style={labelStyle}>Documentos pendentes</label>
          <textarea
            style={textareaStyle}
            value={editing.documentos_pendentes || ""}
            onChange={(e) =>
              setEditing({ ...editing, documentos_pendentes: e.target.value })
            }
          />
        </div>
        <div style={modalSection}>
          <h3 style={sectionTitle}>Histórico de anotações</h3>
          <textarea
            style={textareaStyle}
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Digite uma nova anotação..."
          />
          <div style={timelineStyle}>
            {(noteMap.get(editing.id) || []).map((n) => (
              <div key={n.id} style={timelineItem}>
                <strong>
                  {fmtDateTimeBR(n.created_at)} • {n.kind}
                </strong>
                <p>{n.note}</p>
              </div>
            ))}
            {!(noteMap.get(editing.id) || []).length && (
              <div style={emptyCol}>Sem anotações ainda.</div>
            )}
          </div>
        </div>
      </div>
      <div style={footerActions}>
        <button style={btnGhost} onClick={() => openLostModal(editing)}>
          Marcar perdido
        </button>
        <button style={btnGhost} onClick={() => setWonModal(editing)}>
          Marcar ganho
        </button>
        <button style={btnGhost} onClick={() => setEditing(null)}>
          Cancelar
        </button>
        <button style={btnPrimary} disabled={saving} onClick={saveEditing}>
          {saving ? "Salvando..." : "Salvar alterações"}
        </button>
      </div>
    </Modal>
  );
}

function OppCard({
  op,
  lead,
  vendor,
  proposalCode,
  onEdit,
  onDragStart,
  whatsapp,
}: {
  op: Opp;
  lead?: Lead;
  vendor?: string;
  proposalCode?: number | null;
  onEdit: () => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  whatsapp: string;
}) {
  const t = tempLabel(op.score);
  const followUpAt = op.next_follow_up_at || null;
  const daysToContact = daysBetween(followUpAt);
  const u = daysToContact === null ? { label: "Sem data", color: C.slate }
    : daysToContact < 0 ? { label: `${Math.abs(daysToContact)}d atraso`, color: C.danger }
    : daysToContact === 0 ? { label: "Hoje", color: C.red }
    : { label: `${daysToContact}d`, color: daysToContact <= 3 ? C.warn : C.ok };
  const phone = storedPhone(lead?.telefone)?.number || "";
  const phoneHref = phone ? `tel:${phone}` : "";

  const openReassign = () => {
    window.dispatchEvent(
      new CustomEvent("crm:reassign-opportunity", {
        detail: { opportunityId: op.id },
      }),
    );
  };

  return (
    <div style={cardStyle} data-opportunity-id={op.id} draggable onDragStart={onDragStart}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <strong style={{ color: C.navy, display: "block", overflowWrap: "anywhere" }}>
          {lead?.nome || "Lead não localizado"}
        </strong>
        {op.codigo && <span title="Código da oportunidade" style={{ color: C.slate, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>{op.codigo}</span>}
      </div>
      <div style={{ display: "grid", gap: 5, fontSize: 12, color: C.slate }}>
        <div><b>Propostas</b> · {proposalCode === undefined ? "Nenhuma encontrada" : proposalCode === null ? "Simulação registrada" : `#${proposalCode}`}</div>
        <div><b>Vendedor</b> · {vendor || "Sem vendedor"}</div>
        <div><b>Origem</b> · {lead?.origem || "Não informada"}</div>
        <div><b>Entrada</b> · {fmtDateBR(op.created_at)} · {opportunityAge(op.created_at)}</div>
      </div>

      <div style={cardMoney}>{fmtBRL(moneyBase(op))}</div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <span
          style={{ ...tagStyle, background: `${t.color}16`, color: t.color }}
        >
          {t.label}
        </span>
        <span style={tagStyle}>{op.segmento || "—"}</span>
      </div>

      <div style={followUpLine}>
        <span>Próximo contato: {fmtDateBR(followUpAt)}</span>
        <span style={followUpDivider}>|</span>
        <span>Dias:</span>
        <span
          style={{ ...tagStyle, background: `${u.color}18`, color: u.color }}
        >
          {u.label}
        </span>
      </div>

      <div style={cardActions}>
        <button style={miniTextAction} onClick={onEdit}>
          Tratar
        </button>

        {whatsapp ? (
          <a
            style={{ ...miniTextAction, textDecoration: "none" }}
            href={whatsapp}
            aria-label="WhatsApp"
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
        ) : (
          <span style={{ ...miniTextAction, ...miniDisabled }}>WhatsApp</span>
        )}

        <button
          type="button"
          style={miniIconBtn}
          title="Reatribuir"
          aria-label="Reatribuir"
          onClick={openReassign}
        >
          ⇄
        </button>

        {phoneHref ? (
          <a
            style={miniIconLink}
            href={phoneHref}
            title="Ligar"
            aria-label="Ligar"
          >
            ☎
          </a>
        ) : (
          <span
            style={{ ...miniIconLink, ...miniDisabled }}
            title="Telefone não disponível"
            aria-label="Telefone não disponível"
          >
            ☎
          </span>
        )}
      </div>
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div style={modalBackdrop} onMouseDown={onClose}>
      <div
        style={{ ...modalCard, maxWidth: wide ? 1120 : 620 }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={modalHeader}>
          <h2>{title}</h2>
          <button style={xBtn} onClick={onClose}>
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const pageStyle: React.CSSProperties = {
  minHeight: "100vh",
  padding: 24,
  position: "relative",
  overflow: "hidden",
  background: C.off,
};
const bgStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: `radial-gradient(circle at 10% 10%, ${C.red}18, transparent 28%), radial-gradient(circle at 90% 15%, ${C.navy}1f, transparent 30%), radial-gradient(circle at 80% 90%, ${C.gold}22, transparent 28%)`,
  pointerEvents: "none",
};
const headerStyle: React.CSSProperties = {
  position: "relative",
  zIndex: 1,
  display: "flex",
  justifyContent: "space-between",
  gap: 16,
  alignItems: "center",
  marginBottom: 18,
  flexWrap: "wrap",
};
const eyebrow: React.CSSProperties = {
  color: C.gold,
  fontWeight: 800,
  letterSpacing: 1.4,
  textTransform: "uppercase",
  fontSize: 12,
};
const titleStyle: React.CSSProperties = {
  margin: 0,
  color: C.navy,
  fontSize: 34,
  lineHeight: 1.1,
};
const subtitleStyle: React.CSSProperties = {
  margin: "6px 0 0",
  color: C.ink2,
  maxWidth: 760,
};
const filterCard: React.CSSProperties = {
  position: "relative",
  zIndex: 1,
  display: "grid",
  gridTemplateColumns: "minmax(240px, 1.4fr) repeat(4, minmax(150px, 1fr))",
  gap: 10,
  background: "rgba(255,255,255,.78)",
  border: "1px solid rgba(255,255,255,.7)",
  boxShadow: "0 20px 60px rgba(30,41,63,.12)",
  borderRadius: 24,
  padding: 14,
  marginBottom: 16,
};
const kpiScroller: React.CSSProperties = {
  position: "relative",
  zIndex: 1,
  overflowX: "auto",
  paddingBottom: 8,
  marginBottom: 8,
};
const kpiGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: `repeat(${activeStages.length}, minmax(160px, 1fr))`,
  gap: 10,
};
const kpiCard: React.CSSProperties = {
  background: "rgba(255,255,255,.84)",
  border: "1px solid rgba(255,255,255,.78)",
  borderRadius: 20,
  padding: 14,
  boxShadow: "0 14px 38px rgba(30,41,63,.09)",
};
const kpiHeader: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "space-between",
  gap: 8,
  minHeight: 38,
  color: C.navy,
  fontSize: 13,
  fontWeight: 900,
  lineHeight: 1.2,
};
const kpiValue: React.CSSProperties = {
  display: "block",
  color: C.red,
  fontSize: 28,
  lineHeight: 1,
  marginTop: 7,
};
const kpiTotal: React.CSSProperties = {
  display: "block",
  color: C.gold,
  fontSize: 12,
  fontWeight: 900,
  marginTop: 6,
};
const stageInfoIcon: React.CSSProperties = {
  width: 20,
  height: 20,
  flex: "0 0 20px",
  display: "inline-grid",
  placeItems: "center",
  borderRadius: 999,
  border: "1px solid rgba(30,41,63,.18)",
  background: "rgba(255,255,255,.92)",
  color: C.navy,
  fontFamily: "Georgia, serif",
  fontSize: 12,
  fontWeight: 800,
  textDecoration: "none",
  cursor: "help",
};
const inputStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid rgba(30,41,63,.14)",
  borderRadius: 14,
  padding: "10px 12px",
  background: "rgba(255,255,255,.92)",
  color: C.navy,
  outline: "none",
  boxSizing: "border-box",
};
const textareaStyle: React.CSSProperties = {
  ...inputStyle,
  minHeight: 86,
  resize: "vertical",
};
const graphGridV2Style: React.CSSProperties = {
  position: "relative",
  zIndex: 1,
  display: "grid",
  gridTemplateColumns: "1.25fr 1fr 1fr",
  gap: 14,
  marginBottom: 16,
};
const chartCard: React.CSSProperties = {
  background: "rgba(255,255,255,.82)",
  border: "1px solid rgba(255,255,255,.7)",
  boxShadow: "0 18px 50px rgba(30,41,63,.10)",
  borderRadius: 24,
  padding: 16,
  position: "relative",
};
const chartTitle: React.CSSProperties = {
  fontWeight: 900,
  color: C.navy,
  marginBottom: 10,
};
const emptyChart: React.CSSProperties = {
  height: 220,
  display: "grid",
  placeItems: "center",
  color: C.slate,
  fontSize: 13,
};
const closedDonutGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 10,
};
const miniDonutBox: React.CSSProperties = {
  border: "1px solid rgba(30,41,63,.09)",
  borderRadius: 18,
  background: "#fff",
  padding: 10,
  position: "relative",
  minHeight: 218,
};
const miniDonutTitle: React.CSSProperties = {
  color: C.navy,
  fontSize: 12,
  fontWeight: 900,
  textAlign: "center",
};
const miniDonutTotal: React.CSSProperties = {
  position: "absolute",
  top: 74,
  left: "50%",
  transform: "translateX(-50%)",
  display: "grid",
  placeItems: "center",
  color: C.navy,
  fontSize: 12,
};
const miniLegend: React.CSSProperties = {
  display: "grid",
  gap: 4,
  marginTop: 4,
};
const miniEmpty: React.CSSProperties = {
  height: 180,
  display: "grid",
  placeItems: "center",
  color: C.slate,
  fontSize: 12,
};
const legendItem: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "10px 1fr auto",
  alignItems: "center",
  gap: 6,
  fontSize: 11,
  color: C.ink2,
};
const legendDot: React.CSSProperties = {
  width: 9,
  height: 9,
  borderRadius: 999,
};
const boardStyleV5: React.CSSProperties = {
  position: "relative",
  zIndex: 1,
  display: "grid",
  gridTemplateColumns: `repeat(${activeStages.length}, minmax(230px, 1fr))`,
  gridTemplateRows: "auto auto auto 1fr auto",
  columnGap: 12,
  rowGap: 0,
  overflowX: "auto",
  paddingBottom: 18,
};
const columnStyle: React.CSSProperties = {
  gridRow: "span 5",
  display: "grid",
  gridTemplateRows: "subgrid",
  rowGap: 0,
  background: "rgba(255,255,255,.70)",
  border: "1px solid rgba(255,255,255,.75)",
  borderRadius: 24,
  padding: 12,
  minHeight: 360,
  boxShadow: "0 20px 55px rgba(30,41,63,.09)",
};
const columnHeader: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "start",
  gap: 8,
};
const columnTitle: React.CSSProperties = {
  color: C.navy,
  fontWeight: 900,
  fontSize: 14,
  lineHeight: 1.2,
};
const columnTitleWithInfo: React.CSSProperties = {
  ...columnTitle,
  display: "flex",
  alignItems: "flex-start",
  gap: 7,
};
const pill: React.CSSProperties = {
  minWidth: 28,
  height: 28,
  display: "grid",
  placeItems: "center",
  borderRadius: 999,
  background: C.navy,
  color: "white",
  fontWeight: 800,
  fontSize: 12,
};
const columnTotal: React.CSSProperties = {
  color: C.gold,
  fontWeight: 900,
  margin: "8px 0 12px",
};
const pagerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  marginTop: 12,
};
const pagerBtn: React.CSSProperties = {
  border: 0,
  borderRadius: 10,
  width: 32,
  height: 30,
  background: C.navy,
  color: "white",
  fontWeight: 900,
  cursor: "pointer",
};
const pagerText: React.CSSProperties = {
  fontSize: 12,
  color: C.ink2,
  fontWeight: 800,
};
const cardStyle: React.CSSProperties = {
  background: "rgba(255,255,255,.94)",
  border: "1px solid rgba(30,41,63,.08)",
  borderRadius: 18,
  padding: 12,
  boxShadow: "0 10px 25px rgba(30,41,63,.08)",
  cursor: "grab",
};
const muted: React.CSSProperties = {
  color: C.slate,
  fontSize: 12,
  marginTop: 8,
  fontWeight: 700,
};
const tagStyle: React.CSSProperties = {
  borderRadius: 999,
  padding: "4px 8px",
  fontSize: 11,
  fontWeight: 800,
  background: "#f1f5f9",
  color: C.ink2,
};
const cardMoney: React.CSSProperties = {
  color: C.red,
  fontSize: 20,
  fontWeight: 950,
  margin: "8px 0",
};
const followUpLine: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  flexWrap: "wrap",
  color: C.ink2,
  fontSize: 11,
  lineHeight: 1.35,
  marginTop: 9,
};
const followUpDivider: React.CSSProperties = {
  color: C.slate,
};
const cardActions: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.35fr) 32px 32px",
  gap: 5,
  marginTop: 10,
  alignItems: "stretch",
};
const miniIconBtn: React.CSSProperties = {
  border: "1px solid rgba(30,41,63,.14)",
  borderRadius: 12,
  background: "#f8fafc",
  color: C.navy,
  fontSize: 18,
  fontWeight: 900,
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};
const miniTextAction: React.CSSProperties = {
  ...miniIconBtn,
  fontSize: 11,
  fontWeight: 700,
  padding: "6px 3px",
  minHeight: 32,
};
const miniIconLink: React.CSSProperties = {
  ...miniIconBtn,
  textDecoration: "none",
  boxSizing: "border-box",
};
const miniDisabled: React.CSSProperties = {
  opacity: 0.4,
  cursor: "not-allowed",
};
const btnPrimary: React.CSSProperties = {
  border: 0,
  borderRadius: 14,
  padding: "11px 14px",
  background: `linear-gradient(135deg, ${C.red}, ${C.navy})`,
  color: "white",
  fontWeight: 900,
  cursor: "pointer",
};
const btnSecondary: React.CSSProperties = { ...btnPrimary, background: C.navy };
const btnGhost: React.CSSProperties = {
  border: `1px solid rgba(30,41,63,.16)`,
  borderRadius: 14,
  padding: "10px 14px",
  background: "rgba(255,255,255,.78)",
  color: C.navy,
  fontWeight: 850,
  cursor: "pointer",
};
const loadingStyle: React.CSSProperties = {
  position: "relative",
  zIndex: 1,
  padding: 30,
  color: C.navy,
  fontWeight: 800,
};
const emptyCol: React.CSSProperties = {
  color: "#94a3b8",
  fontSize: 13,
  padding: 12,
  textAlign: "center",
};
const modalBackdrop: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 50,
  background: "rgba(15,23,42,.48)",
  backdropFilter: "blur(8px)",
  display: "grid",
  placeItems: "center",
  padding: 18,
};
const modalCard: React.CSSProperties = {
  width: "100%",
  maxHeight: "88vh",
  overflow: "auto",
  background: "rgba(255,255,255,.96)",
  borderRadius: 26,
  padding: 18,
  boxShadow: "0 30px 90px rgba(0,0,0,.25)",
};
const modalHeader: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 12,
  color: C.navy,
};
const xBtn: React.CSSProperties = {
  border: 0,
  background: "#f1f5f9",
  color: C.navy,
  borderRadius: 12,
  width: 36,
  height: 36,
  fontSize: 24,
  cursor: "pointer",
};
const modalGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: 14,
};
const modalSection: React.CSSProperties = {
  border: "1px solid rgba(30,41,63,.10)",
  borderRadius: 20,
  padding: 14,
  background: "#fff",
};
const sectionTitle: React.CSSProperties = {
  margin: "0 0 10px",
  color: C.navy,
  fontSize: 16,
};
const labelStyle: React.CSSProperties = {
  display: "block",
  margin: "10px 0 6px",
  color: C.navy,
  fontWeight: 850,
  fontSize: 13,
};
const phoneFieldGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: 12,
};
const partnerBox: React.CSSProperties = {
  marginTop: 12,
  padding: 14,
  borderRadius: 18,
  border: `1px solid ${C.gold}55`,
  background: `${C.gold}12`,
};
const formHint: React.CSSProperties = {
  color: C.slate,
  fontSize: 12,
  marginTop: 8,
};
const nutritionHint: React.CSSProperties = {
  marginTop: 12,
  padding: 12,
  borderRadius: 14,
  border: "1px solid rgba(181,165,115,.35)",
  background: "rgba(224,206,140,.16)",
  color: C.ink2,
  fontSize: 13,
  lineHeight: 1.45,
};
const leadResults: React.CSSProperties = {
  display: "grid",
  gap: 8,
  maxHeight: 300,
  overflowY: "auto",
  padding: 2,
};
const leadResultButton: React.CSSProperties = {
  display: "grid",
  gap: 3,
  width: "100%",
  padding: 12,
  textAlign: "left",
  borderRadius: 14,
  border: "1px solid rgba(30,41,63,.12)",
  background: "white",
  color: C.navy,
  cursor: "pointer",
};
const selectedLeadResult: React.CSSProperties = {
  borderColor: C.red,
  background: `${C.red}0c`,
  boxShadow: `0 0 0 2px ${C.red}18`,
};
const emptyLeadResults: React.CSSProperties = {
  padding: 20,
  textAlign: "center",
  color: C.slate,
  fontSize: 13,
};
const selectedLeadPreview: React.CSSProperties = {
  display: "grid",
  gap: 3,
  marginTop: 12,
  padding: 13,
  borderRadius: 16,
  background: "#f8fafc",
  color: C.ink2,
  fontSize: 13,
};
const timelineStyle: React.CSSProperties = {
  display: "grid",
  gap: 8,
  marginTop: 10,
  maxHeight: 260,
  overflow: "auto",
};
const timelineItem: React.CSSProperties = {
  background: "#f8fafc",
  border: "1px solid #e2e8f0",
  borderRadius: 14,
  padding: 10,
  color: C.ink2,
  fontSize: 12,
};
const footerActions: React.CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
  gap: 10,
  flexWrap: "wrap",
  marginTop: 16,
};
