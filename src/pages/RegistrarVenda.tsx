import {
  type Lead,
  type Produto,
  PRODUTOS,
  onlyDigits,
  formatCPF,
  validateCPF,
  normalizeProdutoToSegmento,
  produtoMatchesTableSegment,
  estrategiaSimulada,
} from "./vendaDados";
import {
  Commercial,
  initial,
  validate,
  cents,
  totals,
} from "./RegistroComercial";
import { useNavigate } from "react-router-dom";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { supabase } from "@/lib/supabaseClient";

type Venda = {
  cpf: string;
  data_nascimento: string;
  data_venda: string;
  grupo: string;
  descricao: string;
  tipo_venda: string;
  lead_id: string;
};
export default function RegistrarVenda() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<any>(initial);
  const [savingSale, setSavingSale] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [sellers, setSellers] = useState<
    { auth_user_id: string; nome: string }[] | null
  >(null);
  const [seller, setSeller] = useState("");
  const [userName, setUserName] = useState<string>("");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadMap, setLeadMap] = useState<Record<string, Lead>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [err, setErr] = useState<string>("");
  const opportunitySalePrefillHandled = useRef(false);

  const blank = (): Partial<Venda> => ({
    data_venda: new Date().toLocaleDateString("sv-SE", {
      timeZone: "America/Porto_Velho",
    }),
    tipo_venda: "Normal",
  });
  const [form, setForm] = useState(blank);
  const [simAdmins, setSimAdmins] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [leadSearch, setLeadSearch] = useState<string>("");

  const closeSale = () => navigate("/carteira");
  useEffect(() => {
    let active = true;
    async function load() {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id ?? "";
      const uemail = authData.user?.email ?? "";

      const [res, admins] = await Promise.all([
        (async () => {
          const data: Lead[] = [];
          for (;;) {
            const page = await supabase
              .from("leads")
              .select("id,nome,telefone,email")
              .order("nome")
              .order("id")
              .range(data.length, data.length + 499);
            if (page.error) throw page.error;
            data.push(...(page.data || []));
            if (!page.data?.length || page.data.length < 500) return { data };
          }
        })(),
        supabase
          .from("sim_admins")
          .select("id,name")
          .order("name", { ascending: true }),
      ]);
      if (!active) return;
      if (admins.error) throw admins.error;
      if (!uid) throw Error("Acesse o CRM novamente.");
      setSimAdmins(admins.data || []);
      setLeads(res.data);
      setLeadMap(Object.fromEntries(res.data.map((l) => [l.id, l])));
      setUserId(uid);
      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("nome,role,user_role,unit_id")
        .eq("auth_user_id", uid)
        .maybeSingle();
      if (profileError) throw profileError;
      const roles = [profile?.role, profile?.user_role].map((x) =>
        String(x || "").toLowerCase(),
      );
      if (
        roles.some((x) => ["admin", "operacoes", "operações"].includes(x)) ||
        roles[0] === "viewer"
      ) {
        const unit = profile?.unit_id
          ? await supabase
              .from("units")
              .select("tipo")
              .eq("id", profile.unit_id)
              .maybeSingle()
          : null;
        if (unit?.error) throw unit.error;
        const branch = unit?.data?.tipo?.toLowerCase() === "filial";
        const scope = branch
          ? null
          : await supabase.rpc("get_visible_users", { p_auth_user_id: uid });
        if (scope?.error) throw scope.error;
        const visible = new Set(
          (scope?.data || []).map((x: any) => String(x.id)),
        );
        const { data: users, error } = await supabase
          .from("users")
          .select("id,auth_user_id,nome,unit_id,role,user_role")
          .eq("is_active", true)
          .order("nome");
        if (error) throw error;
        setSellers(
          (users || []).filter(
            (u: any) =>
              u.auth_user_id &&
              [u.role, u.user_role].some(
                (x) => x?.toLowerCase() === "vendedor",
              ) &&
              (branch
                ? u.unit_id === profile.unit_id
                : visible.has(String(u.id))),
          ),
        );
      }
      setUserName(
        profile?.nome ??
          authData.user?.user_metadata?.nome ??
          uemail ??
          "Vendedor",
      );
    }
    load()
      .catch((e) => {
        if (active) setErr(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const onFormChange = (k: keyof Venda, val: any) =>
    setForm((f) => ({ ...f, [k]: val }));
  const prefillFromLead = useCallback(async (leadId: string) => {
    if (!leadId) return;

    const { data: cliente } = await supabase
      .from("clientes")
      .select("cpf,data_nascimento")
      .eq("lead_id", leadId)
      .maybeSingle();

    if (cliente?.cpf || cliente?.data_nascimento) {
      setForm((f) =>
        f.lead_id !== leadId
          ? f
          : {
              ...f,
              cpf: cliente.cpf ?? f.cpf,
              data_nascimento: cliente.data_nascimento ?? f.data_nascimento,
            },
      );
      return;
    }

    const { data: lastVenda } = await supabase
      .from("vendas")
      .select("cpf,data_nascimento:nascimento")
      .eq("lead_id", leadId)
      .eq("status", "encarteirada")
      .order("encarteirada_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastVenda) {
      setForm((f) =>
        f.lead_id !== leadId
          ? f
          : {
              ...f,
              cpf: lastVenda.cpf ?? f.cpf,
              data_nascimento: lastVenda.data_nascimento ?? f.data_nascimento,
            },
      );
    }
  }, []);

  useEffect(() => {
    if (loading || opportunitySalePrefillHandled.current) return;

    const params = new URLSearchParams(window.location.search);
    const leadId = params.get("lead_id");
    if (!leadId) {
      opportunitySalePrefillHandled.current = true;
      return;
    }
    if (!leads.some((lead) => lead.id === leadId)) return;

    opportunitySalePrefillHandled.current = true;
    setForm((current) => ({ ...current, lead_id: leadId }));
    void prefillFromLead(leadId);

    params.delete("lead_id");
    params.delete("opportunity_id");
    const nextSearch = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`,
    );
  }, [loading, leads, prefillFromLead]);

  const registrarVenda = async () => {
    if (savingSale) return;
    try {
      if (!form.lead_id) throw new Error("Selecione o Lead.");
      if (!form.cpf?.trim()) throw new Error("CPF/CNPJ é obrigatório.");
      if (!validateCPF(form.cpf)) throw new Error("CPF ou CNPJ inválido.");
      if (!userId || !form.data_venda)
        throw Error("Confira o vendedor e a data da venda.");
      validate(draft, form.lead_id);
      if (sellers && !sellers.some((x) => x.auth_user_id === seller))
        throw Error("Selecione um vendedor da sua unidade ou equipe.");
      const lote = crypto.randomUUID();
      const { propostas, ...shared } = draft;
      const payload = propostas.map((p: any) => {
        const s =
          draft.simulacoes.length === 1
            ? draft.simulacoes[0]
            : draft.simulacoes.find((x: any) => x.id === p.ref);
        if (!s)
          throw Error("Selecione a simulação de referência de cada proposta.");
        const administradora = simAdmins.find((a) => a.id === s.admin_id)?.name;
        if (!administradora)
          throw Error("Administradora da simulação não encontrada.");
        const produto =
          PRODUTOS.find((x) => produtoMatchesTableSegment(x, s.segmento)) ||
          (/^auto/i.test(s.segmento) ? "Automóvel" : s.segmento);
        const grupo =
          form.tipo_venda === "Bolsão" ? form.grupo?.trim() || s.grupo : null;
        if (form.tipo_venda === "Bolsão" && !grupo)
          throw Error("Informe o grupo do Bolsão.");
        return {
          lead_id: form.lead_id,
          cpf: onlyDigits(form.cpf!),
          nascimento: form.data_nascimento || null,
          telefone: leadMap[form.lead_id!]?.telefone || null,
          data_venda: form.data_venda,
          vendedor_id: sellers ? seller : userId,
          administradora,
          estrategia_lance: estrategiaSimulada(administradora, s),
          produto,
          segmento: normalizeProdutoToSegmento(produto),
          tabela: s.nome_tabela,
          numero_proposta: p.numero.trim(),
          valor_venda: cents(p.valor) / 100,
          forma_venda: s.forma_contratacao || "A confirmar",
          tipo_venda: form.tipo_venda,
          descricao: form.descricao,
          status: "nova",
          grupo,
          codigo: "00",
          registro_comercial: {
            ...shared,
            lote,
            referencia: s.id,
            totaisCentavos: totals(draft),
          },
        };
      });
      for (const row of payload) {
        const siblings = payload.filter((x:any)=>x.registro_comercial.referencia===row.registro_comercial.referencia)
        row.registro_comercial.rateio = {pesos:siblings.map((x:any)=>Math.round(x.valor_venda*100)), indice:siblings.indexOf(row)}
      }
      setSavingSale(true);
      const { error } = await supabase.from("vendas").insert(payload);
      if (error)
        throw Error(
          error.code === "23505"
            ? "Uma proposta já existe. Nenhuma venda deste lote foi registrada."
            : error.message,
        );
      setDraft(initial());
      alert(
        payload.length === 1
          ? "Venda registrada."
          : payload.length + " vendas registradas.",
      );

      setForm(blank());
      setSeller("");
      setLeadSearch("");
      window.scrollTo(0, 0);
    } catch (e: any) {
      alert(e.message ?? "Erro ao registrar venda.");
    } finally {
      setSavingSale(false);
    }
  };
  const filteredLeads = useMemo(() => {
    if (!leadSearch.trim()) return leads;
    const s = leadSearch.toLowerCase();
    return leads.filter((l) => l.nome.toLowerCase().includes(s));
  }, [leadSearch, leads]);
  const onSelectLead = async (leadId: string) => {
    setDraft(initial());
    setForm((f) => ({
      ...f,
      lead_id: leadId,
      cpf: "",
      data_nascimento: "",
      grupo: "",
      descricao: "",
    }));
    await prefillFromLead(leadId);
  };

  if (err) return <p role="alert">{err}</p>;
  if (loading) return <p className="p-6">Carregando cadastro…</p>;
  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-7">
      <header>
        <p className="text-xs font-bold tracking-widest text-[#A11C27]">
          VENDAS
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-[#1E293F]">
          Registrar Venda
        </h1>
      </header>
      <fieldset
        disabled={savingSale}
        className="grid min-w-0 gap-5 md:grid-cols-2"
      >
        <section className="rounded-xl border bg-white p-5 md:col-span-2">
          <h2 className="mb-4 font-semibold">Cliente e venda</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="text-sm text-gray-600">Pessoa (Lead)</label>
              <div className="flex flex-col gap-2">
                <input
                  className="w-full border rounded-xl px-3 py-2"
                  placeholder="Buscar pelo nome do lead…"
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                />
                <select
                  className="w-full border rounded-xl px-3 py-2"
                  value={form.lead_id ?? ""}
                  onChange={(e) => onSelectLead(e.target.value)}
                >
                  <option value="">Selecione um lead…</option>
                  {filteredLeads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome} {l.telefone ? `• ${l.telefone}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-sm text-gray-600">Telefone</label>
              <input
                className="w-full border rounded-xl px-3 py-2 bg-gray-50"
                value={leadMap[form.lead_id as string]?.telefone ?? ""}
                readOnly
              />
            </div>

            <div>
              <label className="text-sm text-gray-600">CPF / CNPJ *</label>
              <input
                className="w-full border rounded-xl px-3 py-2"
                value={formatCPF(form.cpf ?? "")}
                onChange={(e) => onFormChange("cpf", e.target.value)}
                placeholder="000.000.000-00 ou 00.000.000/0000-00"
              />
            </div>

            <div>
              <label className="text-sm text-gray-600">Data da Venda</label>
              <input
                type="date"
                className="w-full border rounded-xl px-3 py-2"
                value={form.data_venda ?? ""}
                onChange={(e) => onFormChange("data_venda", e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-gray-600">
                Data de Nascimento
              </label>
              <input
                type="date"
                className="w-full border rounded-xl px-3 py-2"
                value={form.data_nascimento ?? ""}
                onChange={(e) =>
                  onFormChange("data_nascimento", e.target.value)
                }
              />
            </div>

            <div>
              <label className="text-sm text-gray-600">Vendedor</label>
              {sellers ? (
                <select
                  aria-label="Vendedor"
                  className="w-full border rounded-xl px-3 py-2"
                  value={seller}
                  onChange={(e) => setSeller(e.target.value)}
                >
                  <option value="">
                    {sellers.length
                      ? "Selecione o vendedor…"
                      : "Nenhum vendedor disponível na sua equipe"}
                  </option>
                  {sellers.map((u) => (
                    <option key={u.auth_user_id} value={u.auth_user_id}>
                      {u.nome}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="w-full border rounded-xl px-3 py-2 bg-gray-50"
                  value={userName}
                  readOnly
                />
              )}
            </div>

            <div>
              <label className="text-sm text-gray-600">Tipo da Venda</label>
              <select
                className="w-full border rounded-xl px-3 py-2"
                value={form.tipo_venda ?? "Normal"}
                onChange={(e) => onFormChange("tipo_venda", e.target.value)}
              >
                <option>Normal</option>
                <option>Contemplada</option>
                <option>Bolsão</option>
              </select>
            </div>

            {form.tipo_venda === "Bolsão" && (
              <div>
                <label className="text-sm text-gray-600">Grupo (Bolsão)</label>
                <input
                  className="w-full border rounded-xl px-3 py-2"
                  value={form.grupo ?? ""}
                  onChange={(e) => onFormChange("grupo", e.target.value)}
                  placeholder="Informe o número do grupo"
                />
              </div>
            )}
          </div>
        </section>
        <Commercial
          key={form.lead_id || "none"}
          lead={form.lead_id}
          d={draft}
          set={setDraft}
          admins={simAdmins}
        />
        <div className="md:col-span-2">
          <label className="text-sm text-gray-600">Descrição da Venda</label>
          <textarea
            className="w-full border rounded-xl px-3 py-2"
            rows={3}
            value={form.descricao ?? ""}
            onChange={(e) => onFormChange("descricao", e.target.value)}
            placeholder="Observações adicionais (opcional)"
          />
        </div>
      </fieldset>
      <div className="flex items-center justify-end gap-3">
        <button
          onClick={() => {
            closeSale();
            setLeadSearch("");
          }}
          className="px-4 py-2 rounded-xl border"
        >
          Cancelar
        </button>
        <button
          disabled={savingSale}
          onClick={registrarVenda}
          className="px-4 py-2 rounded-xl bg-[#A11C27] text-white hover:opacity-90"
        >
          Registrar Venda
        </button>
      </div>
    </main>
  );
}
