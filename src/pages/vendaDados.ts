type Lead = {
  id: string;
  nome: string;
  telefone?: string | null;
  email?: string | null;
};

type Produto =
  | "Automóvel"
  | "Imóvel"
  | "Serviço"
  | "Motocicleta"
  | "Pesados"
  | "Imóvel Estendido"
  | "Consórcio Ouro";
const PRODUTOS: Produto[] = [
  "Automóvel",
  "Imóvel",
  "Serviço",
  "Motocicleta",
  "Pesados",
  "Imóvel Estendido",
  "Consórcio Ouro",
];
const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");
const formatCPF = (s: string) => {
  const d = onlyDigits(s);

  if (d.length <= 11) {
    const cpf = d.slice(0, 11);
    const p1 = cpf.slice(0, 3);
    const p2 = cpf.slice(3, 6);
    const p3 = cpf.slice(6, 9);
    const p4 = cpf.slice(9, 11);

    if (cpf.length <= 3) return p1;
    if (cpf.length <= 6) return `${p1}.${p2}`;
    if (cpf.length <= 9) return `${p1}.${p2}.${p3}`;
    return `${p1}.${p2}.${p3}-${p4}`;
  }

  const cnpj = d.slice(0, 14);
  const p1 = cnpj.slice(0, 2);
  const p2 = cnpj.slice(2, 5);
  const p3 = cnpj.slice(5, 8);
  const p4 = cnpj.slice(8, 12);
  const p5 = cnpj.slice(12, 14);

  if (cnpj.length <= 2) return p1;
  if (cnpj.length <= 5) return `${p1}.${p2}`;
  if (cnpj.length <= 8) return `${p1}.${p2}.${p3}`;
  if (cnpj.length <= 12) return `${p1}.${p2}.${p3}/${p4}`;
  return `${p1}.${p2}.${p3}/${p4}-${p5}`;
};

const validateCPF = (doc: string) => {
  const d = onlyDigits(doc);

  if (d.length === 11) {
    if (/^(\d)\1{10}$/.test(d)) return false;
    const calc = (base: string, factor: number) => {
      let sum = 0;
      for (let i = 0; i < base.length; i++)
        sum += parseInt(base[i], 10) * (factor - i);
      const rest = (sum * 10) % 11;
      return rest === 10 ? 0 : rest;
    };
    const d1 = calc(d.slice(0, 9), 10);
    const d2 = calc(d.slice(0, 10), 11);
    return d1 === parseInt(d[9], 10) && d2 === parseInt(d[10], 10);
  }

  if (d.length === 14) {
    if (/^(\d)\1{13}$/.test(d)) return false;

    const calc = (weights: number[], digits: string) => {
      let sum = 0;
      for (let i = 0; i < weights.length; i++)
        sum += weights[i] * parseInt(digits[i], 10);
      const rest = sum % 11;
      return rest < 2 ? 0 : 11 - rest;
    };

    const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const w2 = [6, ...w1];

    const d1 = calc(w1, d.slice(0, 12));
    const d2 = calc(w2, d.slice(0, 13));

    return d1 === parseInt(d[12], 10) && d2 === parseInt(d[13], 10);
  }

  return false;
};

function normalizeProdutoToSegmento(
  produto: Produto | string | null | undefined,
): string | null {
  const p = (produto || "").toString().trim();
  if (!p) return null;
  if (p === "Imóvel Estendido") return "Imóvel";
  if (p === "Serviço") return "Serviços";
  return p;
}

function normalizeSegmentLabel(s: string | null | undefined): string {
  return (s || "")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function segmentCandidatesForProduto(
  produto: Produto | string | null | undefined,
): string[] {
  const p = (produto || "").toString().trim();
  if (!p) return [];

  const key = (x: string) => normalizeSegmentLabel(x);
  const set = new Set<string>();

  const add = (x: string) => {
    const k = key(x);
    if (k) set.add(k);
  };

  add(p);

  if (p === "Automóvel") {
    add("Automóveis");
  } else if (p === "Imóvel") {
    add("Imóveis");
  } else if (p === "Imóvel Estendido") {
    add("Imóveis Estendidos");
    add("Imóvel-Estendido");
    add("Imóveis-Estendidos");
  } else if (p === "Serviço") {
    add("Serviços");
    add("Servico");
    add("Servicos");
  } else if (p === "Motocicleta") {
    add("Motocicletas");
  } else if (p === "Pesados") {
    add("Pesado");
  } else if (p === "Consórcio Ouro") {
    add("Consorcio Ouro");
    add("Consórcio de Ouro");
    add("Consorcio de Ouro");
  }

  return Array.from(set);
}

function produtoMatchesTableSegment(
  produto: Produto,
  tableSegment: string | null | undefined,
): boolean {
  const segNorm = normalizeSegmentLabel(tableSegment);
  if (!segNorm) return false;
  const candidates = segmentCandidatesForProduto(produto);
  return candidates.includes(segNorm);
}
const emptyLanceStrategy = () => ({
  livre: false,
  livre_pct: "",
  fixo1: false,
  fixo1_pct: "",
  fixo2: false,
  fixo2_pct: "",
});

const normalizedAdminForLance = (raw?: string | null) => {
  const s = (raw || "")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (s.includes("embracon")) return "EMBRACON";
  if (s.includes("maggi")) return "MAGGI";
  if (
    s.includes("bb") ||
    s.includes("banco do brasil") ||
    s.includes("bancodobrasil")
  )
    return "BB CONSÓRCIOS";
  if (s.includes("hs")) return "HS";
  return "";
};

const lanceConfigForAdmin = (raw?: string | null) => {
  const adm = normalizedAdminForLance(raw);
  if (adm === "EMBRACON") {
    return {
      adm,
      required: true,
      single: true,
      note: "Selecione exatamente uma estratégia para Embracon.",
      options: [
        {
          key: "livre",
          tipo: "Lance Livre",
          label: "Lance Livre",
          requiresPct: true,
        },
        {
          key: "fixo1",
          tipo: "Primeiro Lance Fixo 50%",
          label: "Primeiro Lance Fixo 50%",
          requiresPct: false,
          fixedPct: 50,
        },
        {
          key: "fixo2",
          tipo: "Segundo Lance Fixo 25%",
          label: "Segundo Lance Fixo 25%",
          requiresPct: false,
          fixedPct: 25,
        },
      ],
    };
  }
  if (adm === "MAGGI") {
    return {
      adm,
      required: true,
      single: false,
      max: 3,
      note: "Selecione uma ou mais estratégias para Maggi. Todas exigem percentual.",
      options: [
        {
          key: "livre",
          tipo: "Lance Livre",
          label: "Lance Livre",
          requiresPct: true,
        },
        {
          key: "fixo1",
          tipo: "Primeiro Lance Fixo",
          label: "Primeiro Lance Fixo",
          requiresPct: true,
        },
        {
          key: "fixo2",
          tipo: "Segundo Lance Fixo",
          label: "Segundo Lance Fixo",
          requiresPct: true,
        },
      ],
    };
  }
  if (adm === "BB CONSÓRCIOS") {
    return {
      adm,
      required: true,
      single: false,
      max: 2,
      note: "Selecione ao menos uma estratégia para BB Consórcios.",
      options: [
        {
          key: "livre",
          tipo: "Lance Livre",
          label: "Lance Livre",
          requiresPct: true,
        },
        {
          key: "fixo1",
          tipo: "Lance Fixo",
          label: "Lance Fixo",
          requiresPct: true,
        },
      ],
    };
  }
  if (adm === "HS") {
    return {
      adm,
      required: false,
      single: false,
      max: 0,
      note: "HS dispensado por ora.",
      options: [],
    };
  }
  return {
    adm,
    required: false,
    single: false,
    max: 0,
    note: "Selecione uma administradora para configurar a estratégia de lance.",
    options: [],
  };
};

export {
  type Lead,
  type Produto,
  PRODUTOS,
  onlyDigits,
  formatCPF,
  validateCPF,
  normalizeProdutoToSegmento,
  produtoMatchesTableSegment,
  emptyLanceStrategy,
  lanceConfigForAdmin,
};
export function estrategiaSimulada(administradora: string, s: any) {
  const config = lanceConfigForAdmin(administradora);
  const modelo = String(s.modelo_lance || "").trim();
  if (!modelo || /sorteio/i.test(modelo)) return null;
  const raw = s.lance_ofertado_pct;
  const percentual =
    raw == null ? null : Number((Number(raw) * 100).toFixed(4));
  if (percentual === null || !Number.isFinite(percentual) || percentual <= 0)
    return null;
  const fixed = /fixo/i.test(modelo);
  if (!fixed && !/livre/i.test(modelo)) return null;
  const opt = config.options.find((x: any) =>
    fixed
      ? x.key.startsWith("fixo") &&
        (x.fixedPct === percentual ||
          (x.fixedPct == null && config.adm === "BB CONSÓRCIOS"))
      : x.key === "livre",
  );
  // Preservar a modalidade original quando a simulação não identifica a ordem do lance fixo.
  return {
    administradora: config.adm || administradora,
    opcoes: [
      {
        chave: opt?.key || (fixed ? "fixo" : "livre"),
        tipo: opt?.tipo || modelo,
        percentual,
        percentual_formatado:
          percentual.toLocaleString("pt-BR", { minimumFractionDigits: 4 }) +
          "%",
      },
    ],
    atualizado_em: new Date().toISOString(),
  };
}
