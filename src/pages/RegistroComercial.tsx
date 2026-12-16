import React, { useState, useEffect } from "react";
import { supabase } from "@/lib/supabaseClient";

const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const panel =
  "md:col-span-2 rounded-xl bg-white border border-slate-200 p-4 space-y-3 text-sm";
const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
const money = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const rate = (x: any) =>
  x == null ? "" : String(Number((Number(x) * 100).toFixed(5)));
const show = (x: any) => (x == null ? "—" : money(Number(x)));
export function cents(value: string) {
  const v = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(v)) return 0;
  const [r, d = ""] = v.replace(/\./g, "").split(",");
  const n = Number(r) * 100 + Number(d.padEnd(2, "0"));
  return Number.isSafeInteger(n) ? n : 0;
}
export function totals(d: any) {
  const previsto = d.simulacoes.reduce(
    (n: number, s: any) => n + Math.round(Number(s.credito) * 100),
    0,
  );
  const vendido = d.propostas.reduce(
    (n: number, p: any) => n + cents(p.valor),
    0,
  );
  const diff = vendido - previsto;
  return {
    previsto,
    vendido,
    diff,
    label:
      money(Math.abs(diff) / 100) +
      (diff > 0 ? " a mais" : diff < 0 ? " a menos" : ""),
  };
}
export function initial() {
  return {
    simulacoes: [] as any[],
    propostas: [{ numero: "", valor: "" }],
    amortizacao: "Reduzir parcela",
    frequencia: "Mensal",
    responsavel: "Consulmax",
  };
}
export function validate(d: any, lead: string) {
  if (!d.simulacoes.length || d.simulacoes.some((s: any) => s.lead_id !== lead))
    throw Error("Vincule ao menos uma simulação deste cliente.");
  const seen = new Set();
  for (const row of d.propostas) {
    const key = row.numero.trim().toUpperCase();
    if (!key || !cents(row.valor))
      throw Error(
        "Informe o número e um valor positivo em reais para cada proposta. Use vírgula para os centavos.",
      );
    if (seen.has(key)) throw Error("Número de proposta repetido.");
    seen.add(key);
  }
  if (d.objetivo && !d.detalhe?.trim()) throw Error("Preencha o detalhamento do objetivo do cliente.");
  if (
    ![
      d.objetivo,
      d.detalhe,
      d.necessidade,
      d.compromisso,
      d.urgencia,
      d.compromisso === "Sim" ? d.descricaoCompromisso : "ok",
    ].every((x) => x?.trim())
  )
    throw Error(
      "Complete o objetivo do cliente e os dados de prazo e compromisso.",
    );
}
function field(
  d: any,
  set: any,
  key: string,
  label: string,
  options?: string[],
  type = "text",
) {
  const props = {
    className: input,
    value: d[key] ?? "",
    onChange: (e: any) =>
      set({
        ...d,
        [key]: e.target.value,
        ...(key === "compromisso" && e.target.value !== "Sim"
          ? { descricaoCompromisso: "" }
          : {}),
      }),
  };
  return (
    <label key={key} className="block text-xs text-slate-600">
      {label}
      {options ? (
        <select {...props}>
          <option value="">Selecione…</option>
          {options.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      ) : (
        <input {...props} type={type} />
      )}
    </label>
  );
}
export function flows(s: any) {
  const n = Number(s.prazo_venda),
    k = Number(s.antecip_parcelas ?? s.tabelaRef?.antecip_parcelas);
  const a = s.parcela_ate_1_ou_2,
    b = s.parcela_demais;
  if (!n) return [];
  if (k > 0 && k <= n)
    return [{ ate: k, valor: a }, ...(k < n ? [{ ate: n, valor: b }] : [])];
  if (a != null && b != null && Number(a) !== Number(b)) return [];
  return [{ ate: n, valor: b ?? a }];
}
function Mirror({ s }: { s: any }) {
  const rows = flows(s);
  return (
    <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1">
      <b>
        Simulação #{s.code} · {s.nome_tabela} · {show(s.credito)}
      </b>
      <div>
        {s.forma_contratacao} · {s.prazo_venda} meses · Grupo {s.grupo || "—"}
      </div>
      {rows.map((r, i) => (
        <div className="flex justify-between border-t py-1" key={i}>
          <span>
            {r.ate === 1
              ? "Parcela 1"
              : "Parcelas " + (i ? rows[i - 1].ate + 1 : 1) + " a " + r.ate}
          </span>
          <b>{show(r.valor)}</b>
        </div>
      ))}
      {!rows.length && (
        <div>
          Períodos sem definição. Inicial {show(s.parcela_ate_1_ou_2)} · Demais{" "}
          {show(s.parcela_demais)}
        </div>
      )}
      <div>
        Estratégia da simulação · {s.modelo_lance || "Modalidade não informada"} ·{" "}
        {rate(s.lance_ofertado_pct) || "—"}% · {show(s.lance_ofertado_valor)}
      </div>
      <div>
        Embutido {rate(s.lance_embutido_pct) || "—"}% ·{" "}
        {show(s.lance_embutido_valor)} · Próprio {show(s.lance_proprio_valor)} ·
        FGTS {show(s.fgts_valor)}
      </div>
      <div>
        Crédito líquido {show(s.novo_credito)} · Contemplação simulada na
        parcela {s.parcela_contemplacao ?? "—"} · Parcela projetada{" "}
        {show(s.parcela_escolhida)}
      </div>
    </div>
  );
}
export function Commercial({ lead, d, set, admins }: any) {
  const [options, list] = useState<any[]>([]);
  const [msg, status] = useState("");
  useEffect(() => {
    let active = true;
    list([]);
    if (!lead) return;
    status("Buscando simulações…");
    void supabase
      .from("sim_simulations")
      .select(
        "*,tabelaRef:sim_tables!sim_simulations_table_id_fkey(antecip_pct,antecip_parcelas,indice_correcao,reajusta_cada_meses,embut_cap_pct,permite_lance_fixo_25,permite_lance_fixo_50,permite_lance_livre)",
      )
      .eq("lead_id", lead)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        list((data || []).filter((x: any) => x.lead_id === lead));
        status(
          error
            ? error.message
            : data?.length
              ? ""
              : "Este cliente ainda não possui simulação. Gere uma no simulador antes de registrar.",
        );
      });
    return () => {
      active = false;
    };
  }, [lead]);
  const sims = d.simulacoes,
    rows = d.propostas;
  const name = (s: any) => admins.find((a: any) => a.id === s.admin_id)?.name;
  const change = (i: number, patch: any) =>
    set({
      ...d,
      propostas: rows.map((r: any, j: number) =>
        i === j ? { ...r, ...patch } : r,
      ),
    });
  const t = totals(d);
  return (
    <>
      <section className={panel}>
        <h3 className="font-semibold">Simulações vinculadas *</h3>
        <select
          aria-label="Adicionar simulação"
          className={input}
          disabled={!lead}
          value=""
          onChange={(e) => {
            const s = options.find((x) => String(x.code) === e.target.value);
            if (s) {
              const { lead_nome, lead_telefone, ...snapshot } = s;
              set({ ...d, simulacoes: [...sims, snapshot] });
            }
          }}
        >
          <option value="">
            {lead ? "Adicionar simulação…" : "Selecione o cliente primeiro"}
          </option>
          {options
            .filter((x) => !sims.some((s: any) => s.id === x.id))
            .map((s) => (
              <option key={s.id} value={s.code}>
                #{s.code} · {name(s)} · {s.segmento} · {show(s.credito)} ·{" "}
                {s.nome_tabela}
              </option>
            ))}
        </select>
        {msg && <p>{msg}</p>}
        {sims.map((s: any) => (
          <div key={s.id}>
            <button
              className="float-right p-2 text-red-800"
              onClick={() =>
                set({
                  ...d,
                  simulacoes: sims.filter((x: any) => x.id !== s.id),
                })
              }
            >
              Remover #{s.code}
            </button>
            <div className="font-medium">
              Administradora · {name(s)} · {s.segmento}
            </div>
            <Mirror s={s} />
          </div>
        ))}
        <h3 className="font-semibold">Propostas da administradora</h3>
        {rows.map((p: any, i: number) => (
          <div className="flex gap-2 items-end" key={i}>
            <label className="flex-1">
              Número da proposta
              <input
                className={input}
                value={p.numero}
                onChange={(e) => change(i, { numero: e.target.value })}
              />
            </label>
            <label className="flex-1">
              Valor (R$)
              <input
                inputMode="decimal"
                placeholder="0,00"
                className={input}
                value={p.valor}
                onChange={(e) => change(i, { valor: e.target.value })}
              />
            </label>
            {rows.length > 1 && (
              <button
                aria-label={"Excluir proposta " + (i + 1)}
                className="p-2 text-red-800"
                onClick={() =>
                  set({
                    ...d,
                    propostas: rows.filter((_: any, j: number) => j !== i),
                  })
                }
              >
                ✕
              </button>
            )}
          </div>
        ))}
        <button
          className="rounded-lg border px-3 py-2 font-medium"
          onClick={() =>
            set({ ...d, propostas: [...rows, { numero: "", valor: "" }] })
          }
        >
          + Adicionar proposta
        </button>
        <div
          aria-live="polite"
          className={grid + " bg-[#1E293F] text-white p-4 rounded-xl"}
        >
          <div>
            Na simulação
            <br />
            <b>{money(t.previsto / 100)}</b>
          </div>
          <div>
            Soma das propostas
            <br />
            <b>{money(t.vendido / 100)}</b>
          </div>
          <div>
            Diferença
            <br />
            <b className={t.diff ? "text-amber-200" : "text-green-200"}>
              {t.label}
            </b>
          </div>
        </div>
        {rows.map((p: any, i: number) => (
          <div key={i}>
            {sims.length > 1 && (
              <label>
                Referência da proposta {p.numero || i + 1}
                <select
                  className={input}
                  value={sims.find((s: any) => s.id === p.ref)?.id || ""}
                  onChange={(e) => change(i, { ref: e.target.value })}
                >
                  <option value="">
                    Selecione a simulação para o encarteiramento…
                  </option>
                  {sims.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      #{s.code} · {name(s)} · {s.nome_tabela} ·{" "}
                      {show(s.credito)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        ))}
      </section>
      <section className={panel}>
        <h3 className="font-semibold">Objetivo do cliente</h3>
        <div className={grid}>
          {field(d, set, "objetivo", "Objetivo", [
            "Uso próprio",
            "Atividade profissional",
            "Construção",
            "Reforma",
            "Imóvel para renda",
            "Quitação de financiamento",
            "Investimento",
            "Alavancagem patrimonial",
            "Alavancagem financeira",
            "Capital de giro – ConsorEquity",
            "Previdência aplicada",
            "Renovação de frota",
            "Expansão empresarial",
            "Outro",
          ])}
          {field(d, set, "detalhe", "Detalhamento do objetivo *")}
          {field(d, set, "necessidade", "Prazo para utilização", [
            "Sem prazo definido",
            "Até 6 meses",
            "7 a 12 meses",
            "13 a 24 meses",
            "25 a 36 meses",
            "Acima de 36 meses",
            "Até o encerramento do grupo",
          ])}
          {field(
            d,
            set,
            "compromisso",
            "Há compromisso que depende da contemplação?",
            ["Sim", "Não"],
          )}
          {d.compromisso === "Sim" &&
            field(d, set, "descricaoCompromisso", "Qual compromisso?")}
          {field(d, set, "urgencia", "Urgência", [
            "Baixa",
            "Moderada",
            "Alta",
            "Imediata",
          ])}
          {field(d, set, "amortizacao", "Amortização", [
            "Reduzir parcela",
            "Reduzir prazo",
          ])}
        </div>
      </section>
    </>
  );
}

export function reference(v: any) {
  const r = v.registro_comercial;
  return r?.simulacoes?.find((x: any) => x.id === r.referencia);
}
export function Summary({ v }: { v: any }) {
  const d = v.registro_comercial,
    c = v.conferencia_contrato;
  if (!d) return null;
  return (
    <div className={panel}>
      <b>
        {d.objetivo} · {d.urgencia}
      </b>
      <p>
        {d.detalhe} · {d.necessidade} · Compromisso {d.compromisso}{" "}
        {d.descricaoCompromisso}
      </p>
      <p>
        {d.amortizacao} · {d.frequencia} · {d.responsavel}
      </p>
      {d.simulacoes.map((s: any) => (
        <Mirror key={s.id} s={s} />
      ))}
      {c && (
        <>
          <b>Contrato conferido</b>
          <p>
            {c.prazo} meses · {c.forma} · Administração {c.taxa}% · Reserva{" "}
            {c.fundo}% · Seguro {c.seguro}
          </p>
          {c.fluxo.map((x: any, i: number) => (
            <p key={i}>
              Até a parcela {x.ate} · {show(x.valor)}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
export function Review({ v, grupo, close, save }: any) {
  const s = reference(v),
    t = s.tabelaRef || {};
  const [busy, wait] = useState(false);
  const [info, note] = useState("Consultando grupo…");
  const [d, set] = useState<any>(() => ({
    prazo: s.prazo_venda,
    taxa: rate(s.adm_tax_pct),
    fundo: rate(s.fr_tax_pct),
    seguro:
      s.seguro_prestamista == null ? "" : s.seguro_prestamista ? "Sim" : "Não",
    antecipacao: rate(t.antecip_pct),
    quantidade: s.antecip_parcelas ?? t.antecip_parcelas,
    forma: s.forma_contratacao === "Maggi" ? "" : s.forma_contratacao,
    indice: s.index_code || t.indice_correcao,
    periodo: t.reajusta_cada_meses,
    original: String(s.grupo) === grupo ? s.prazo_original_grupo : "",
    base: s.lance_base,
    limite: rate(t.embut_cap_pct),
    fixos: [
      t.permite_lance_fixo_25 ? "25%" : "",
      t.permite_lance_fixo_50 ? "50%" : "",
    ]
      .filter(Boolean)
      .join(", "),
    modalidades: [
      t.permite_lance_livre ? "Livre" : "",
      t.permite_lance_fixo_25 || t.permite_lance_fixo_50 ? "Fixo" : "",
    ]
      .filter(Boolean)
      .join(", "),
    fluxo: flows(s).map((r) => ({
      ...r,
      valor: r.valor == null ? "" : Number(r.valor).toFixed(2),
    })),
  }));
  useEffect(() => {
    let active = true;
    void supabase
      .from("groups")
      .select(
        "participantes,prox_vencimento,prox_assembleia,prazo_encerramento_meses",
      )
      .ilike("administradora", v.administradora)
      .eq("codigo", grupo)
      .maybeSingle()
      .then(({ data: g, error }) => {
        if (!active) return;
        note(
          error || !g
            ? "Sem correspondência única na Gestão de Grupos. Confira manualmente."
            : "Dados da Gestão de Grupos carregados. Confira as datas.",
        );
        if (g)
          set((prev: any) => ({
            participantes: g.participantes,
            vencimento: g.prox_vencimento,
            dia: g.prox_vencimento?.slice(-2),
            assembleia: g.prox_assembleia,
            restante: g.prazo_encerramento_meses,
            ...prev,
          }));
      });
    return () => {
      active = false;
    };
  }, []);
  const row = (i: number, key: string, value: string) =>
    set({
      ...d,
      fluxo: d.fluxo.map((x: any, j: number) =>
        j === i ? { ...x, [key]: value } : x,
      ),
    });
  const submit = async () => {
    if (!d.forma || !Number.isInteger(+d.prazo) || +d.prazo < 1)
      return alert("Confirme prazo e forma de contratação.");
    if (
      !d.fluxo.length ||
      d.fluxo.some(
        (r: any, i: number) =>
          !Number.isInteger(+r.ate) ||
          +r.ate <= Number(d.fluxo[i - 1]?.ate || 0) ||
          !(+r.valor > 0),
      ) ||
      +d.fluxo.at(-1).ate !== +d.prazo
    )
      return alert(
        "Informe valores positivos e períodos crescentes até o fim do prazo.",
      );
    wait(true);
    try {
      await save({
        ...d,
        reducao: Number(d.forma.match(/\d+/)?.[0] || 0),
        fluxo: d.fluxo.map((r: any) => ({ ate: +r.ate, valor: +r.valor })),
      });
    } finally {
      wait(false);
    }
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 whitespace-normal text-left font-normal"
    >
      <div className="w-full max-w-5xl max-h-[92vh] overflow-auto bg-white rounded-2xl p-5 space-y-4">
        <h2 className="text-lg font-semibold">
          Encarteirar · Grupo {grupo} · Proposta {v.numero_proposta} ·{" "}
          {show(v.valor_venda)}
        </h2>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <h3 className="font-semibold mb-2">Espelho da simulação</h3>
            <Mirror s={s} />
          </div>
          <div className="space-y-2">
            <b>Fluxo contratado</b>
            {d.fluxo.map((r: any, i: number) => (
              <div key={i} className="flex items-end gap-2">
                <label>
                  De {i ? Number(d.fluxo[i - 1].ate) + 1 : 1} até
                  <input
                    type="number"
                    className={input}
                    value={r.ate}
                    onChange={(e) => row(i, "ate", e.target.value)}
                  />
                </label>
                <label>
                  Parcela (R$)
                  <input
                    className={input}
                    type="number"
                    step=".01"
                    value={r.valor}
                    onChange={(e) => row(i, "valor", e.target.value)}
                  />
                </label>
                <button
                  className="p-2"
                  onClick={() =>
                    set({
                      ...d,
                      fluxo: d.fluxo.filter((_: any, j: number) => i !== j),
                    })
                  }
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              className="border px-3 py-2 rounded-lg"
              onClick={() =>
                set({ ...d, fluxo: [...d.fluxo, { ate: d.prazo, valor: "" }] })
              }
            >
              + Período
            </button>
          </div>
        </div>
        <b>Condições do contrato</b>
        <div className={grid}>
          {field(d, set, "forma", "Forma de contratação", [
            "Parcela Cheia",
            "Reduzida 25%",
            "Reduzida 50%",
          ])}
          {field(d, set, "seguro", "Seguro prestamista", ["Sim", "Não"])}
          {Object.entries({
            prazo: "Prazo da venda",
            taxa: "Administração (%)",
            fundo: "Reserva (%)",
            antecipacao: "Antecipação (%)",
            quantidade: "Parcelas antecipadas",
            indice: "Índice",
            periodo: "Reajuste a cada (meses)",
            reajuste: "Próximo reajuste",
            vencimento: "Próximo vencimento",
          }).map(([k, l]) =>
            field(
              d,
              set,
              k,
              l,
              undefined,
              ["reajuste", "vencimento"].includes(k)
                ? "date"
                : k === "indice"
                  ? "text"
                  : "number",
            ),
          )}
        </div>
        <b>Grupo</b>
        <p>{info}</p>
        <div className={grid}>
          {Object.entries({
            original: "Prazo original",
            restante: "Prazo restante",
            participantes: "Participantes",
            assembleia: "Próxima assembleia",
            dia: "Dia de vencimento",
            modalidades: "Modalidades de lance",
            fixos: "Lances fixos",
            limite: "Embutido máximo (%)",
            base: "Base de cálculo",
            desempate: "Desempate",
          }).map(([k, l]) =>
            field(
              d,
              set,
              k,
              l,
              undefined,
              k === "assembleia" ? "date" : "text",
            ),
          )}
        </div>
        <div className="flex justify-end gap-3">
          <button disabled={busy} onClick={close}>
            Cancelar
          </button>
          <button
            disabled={busy}
            className="rounded-xl bg-[#A11C27] px-4 py-2 text-white"
            onClick={submit}
          >
            Confirmar encarteiramento
          </button>
        </div>
      </div>
    </div>
  );
}

