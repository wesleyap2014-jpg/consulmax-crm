import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import {
  GOOGLE_REVIEW_URL,
  normalizeCs,
  waNumber,
} from "./customerSuccessModel";
import type {
  CsRecord,
  CustomerSuccessReport,
  WorkItem,
} from "./customerSuccessModel";
import {
  loadCustomerSuccess,
  saveCustomerSuccess,
} from "./customerSuccessRepository";
import {
  completeCustomerSuccessFollowUps,
  formatFollowUpDateBR,
  isCustomerSuccessFinishedStatus,
  scheduleCustomerSuccessFollowUp,
} from "./customerSuccessFollowUp";

async function requestCustomerSuccessReport(
  item: WorkItem,
): Promise<CustomerSuccessReport> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessão inválida ou expirada.");
  const response = await fetch("/api/clientes/customer-success-report", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ venda_id: item.venda.id }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.ok || !payload?.report) {
    throw new Error(
      typeof payload?.error === "string"
        ? payload.error
        : "Não foi possível gerar o relatório do atendimento.",
    );
  }
  return payload.report as CustomerSuccessReport;
}

export function useCustomerSuccess() {
  const [adminLab, setAdminLab] = useState(false);
  const [items, setItems] = useState<WorkItem[]>([]);
  const [pilot, setPilot] = useState<any>(null);
  const pilotId = items.find(
    (i) => i.venda.negociacao === "15023d55-7f51-410d-985a-b2352089a705",
  )?.venda.id;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState<WorkItem | null>(null);
  const [form, setForm] = useState<CsRecord | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState("");

  async function load() {
    setLoading(true);
    try {
      const a = await supabase.auth.getUser();
      const id = a.data.user?.id || null;
      setUserId(id);
      if (id) {
        const { data } = await supabase
          .from("users")
          .select("nome,role,user_role,is_active")
          .eq("auth_user_id", id)
          .maybeSingle();
        setAdminLab(
          !!data?.is_active &&
            [data.role, data.user_role].some(
              (x) => String(x).toLowerCase() === "admin",
            ),
        );
        setUserName(String((data as any)?.nome || a.data.user?.email || ""));
      }
      setItems(await loadCustomerSuccess());
    } catch (e: any) {
      alert(e?.message || "Erro ao carregar Sucesso do Cliente.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (
      !pilotId ||
      !adminLab ||
      saving ||
      userId !== "22db241f-19d7-429f-a692-fe73b4929b60" ||
      (active && active.venda.id !== pilotId)
    )
      return;
    let closed = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    async function sync() {
      if (running || closed) return;
      running = true;
      clearTimeout(timer);
      try {
        const token = (await supabase.auth.getSession()).data.session
          ?.access_token;
        if (!token || closed) return;
        const r = await fetch("/api/clientes/max-piloto", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ action: "poll", venda_id: pilotId }),
        });
        if (!r.ok) throw Error();
        const { session: s } = await r.json();
        if (closed || !s) return;
        setPilot(s);
        if (active)
          setForm((old) => {
            if (!old) return old;
            const next: any = { ...old };
            const previous = (old as any).maxDraft;
            if (previous && previous.id !== s.id) return old;
            for (const [key, value] of Object.entries(s.campos || {})) {
              if (
                previous && key in previous.campos
                  ? next[key] === previous.campos[key]
                  : next[key] == null ||
                    next[key] === "" ||
                    (key === "tentativas" && next[key] === 0) ||
                    (key === "status" &&
                      ["pendente", "agendado", "em_validacao"].includes(
                        next[key],
                      ) &&
                      next[key] === active.cs.status)
              )
                next[key] = value;
            }
            Object.defineProperty(next, "maxDraft", {
              value: { id: s.id, campos: s.campos },
              enumerable: false,
            });
            return next;
          });
        if (s.ativo || ["Gerando", "Pendente"].includes(s.auditoria))
          timer = setTimeout(sync, 6000);
      } catch {
        if (!closed) {
          console.warn("Falha ao sincronizar respostas do piloto MAX");
          timer = setTimeout(sync, 15000);
        }
      } finally {
        running = false;
      }
    }
    const refresh = () => {
      clearTimeout(timer);
      void sync();
    };
    window.addEventListener("max-piloto-atualizado", refresh);
    void sync();
    return () => {
      window.removeEventListener("max-piloto-atualizado", refresh);
      closed = true;
      clearTimeout(timer);
    };
  }, [pilotId, active?.venda.id, adminLab, saving, userId]);
  function open(i: WorkItem) {
    if ((i as any).baseCS) i = { ...i, cs: (i as any).baseCS };
    setActive({
      ...i,
      maxPiloto:
        adminLab &&
        userId === "22db241f-19d7-429f-a692-fe73b4929b60" &&
        i.venda.negociacao === "15023d55-7f51-410d-985a-b2352089a705",
    } as WorkItem);
    setForm(normalizeCs(i.cs));
  }
  function close() {
    if (!saving) {
      setActive(null);
      setForm(null);
    }
  }

  async function persist(r: CsRecord) {
    if (!active) return;
    await saveCustomerSuccess(active, r);
    setItems((current) =>
      current.map((i) =>
        i.venda.id === active.venda.id ? { ...i, cs: normalizeCs(r) } : i,
      ),
    );
    setActive({ ...active, cs: normalizeCs(r) });
    setForm(normalizeCs(r));
  }

  async function attempt() {
    if (!active || !form) return;
    if (isCustomerSuccessFinishedStatus(form.status))
      return alert(
        "Este Sucesso do Cliente já foi concluído. Não é necessário agendar outra tentativa.",
      );
    try {
      setSaving(true);
      const now = new Date().toISOString();
      const attemptNumber = Number(form.tentativas || 0) + 1;
      const baseRecord: CsRecord = {
        ...form,
        status:
          form.status === "pendente" || form.status === "agendado"
            ? "em_validacao"
            : form.status,
        tentativas: attemptNumber,
        contato_em: now,
        responsavel_id: userId,
        responsavel_nome: userName,
        updated_at: now,
      };
      await persist(baseRecord);
      try {
        const followUp = await scheduleCustomerSuccessFollowUp(
          active,
          userId,
          attemptNumber,
        );
        const updatedRecord = {
          ...baseRecord,
          proximo_contato_em: followUp.startIso,
          updated_at: new Date().toISOString(),
        };
        await persist(updatedRecord);
        alert(
          `Tentativa registrada. Follow-up agendado para ${formatFollowUpDateBR(followUp.dueYmd)}.`,
        );
      } catch (scheduleError: any) {
        console.error(
          "Erro ao criar follow-up do Sucesso do Cliente:",
          scheduleError,
        );
        alert(
          `Tentativa registrada, mas não foi possível criar o follow-up automático. ${scheduleError?.message || ""}`.trim(),
        );
      }
    } catch (e: any) {
      alert(e?.message || "Erro ao registrar tentativa.");
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    if (!active || !form) return;
    try {
      setSaving(true);
      const completed = isCustomerSuccessFinishedStatus(form.status);
      const savedRecord: CsRecord = {
        ...form,
        ...(completed ? { proximo_contato_em: null } : {}),
        responsavel_id: form.responsavel_id || userId,
        responsavel_nome: form.responsavel_nome || userName,
        updated_at: new Date().toISOString(),
      };
      await persist(savedRecord);

      // A conclusão do atendimento dispensa os retornos de tentativas anteriores,
      // mas não altera outros eventos agendados para o cliente.
      let followUpWarning = "";
      if (completed) {
        try {
          await completeCustomerSuccessFollowUps(active, savedRecord.status);
        } catch (followUpError: any) {
          console.error(
            "Sucesso do Cliente concluído, mas houve falha ao encerrar o follow-up:",
            followUpError,
          );
          followUpWarning = ` Atenção: o follow-up automático não pôde ser encerrado. ${followUpError?.message || ""}`;
        }
      }
      try {
        const report = await requestCustomerSuccessReport(active);
        await persist({
          ...savedRecord,
          report,
          updated_at: new Date().toISOString(),
        });
        alert(
          `Atendimento salvo e relatório da venda gerado pela IA.${followUpWarning}`,
        );
      } catch (reportError: any) {
        console.error(
          "Erro ao gerar relatório do Sucesso do Cliente:",
          reportError,
        );
        alert(
          `Atendimento salvo, mas o relatório não pôde ser gerado agora. ${reportError?.message || ""}${followUpWarning}`.trim(),
        );
      }
    } catch (e: any) {
      alert(e?.message || "Erro ao salvar atendimento.");
    } finally {
      setSaving(false);
    }
  }

  async function review() {
    if (!active || !form) return;
    if (!GOOGLE_REVIEW_URL)
      return alert("Configure VITE_GOOGLE_REVIEW_URL no Vercel.");
    const tel = waNumber(
      active.cliente?.telefone ||
        active.lead?.telefone ||
        active.venda.telefone,
    );
    if (!tel) return alert("Cliente sem telefone para WhatsApp.");
    const n =
      String(active.cliente?.nome || active.lead?.nome || "").split(/\s+/)[0] ||
      "Olá";
    const msg = `Olá, ${n}! Como combinamos, sua opinião é muito importante para nós. Se puder, deixe uma avaliação sobre sua experiência com a Consulmax no Google: ${GOOGLE_REVIEW_URL}`;
    window.open(
      `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`,
      "_blank",
    );
    const now = new Date().toISOString();
    await persist({
      ...form,
      google_review: true,
      google_review_em: now,
      updated_at: now,
    });
  }

  return {
    adminLab,
    items: items.map((i) =>
      i.venda.id === pilotId &&
      pilot?.campos?.status &&
      adminLab &&
      !isCustomerSuccessFinishedStatus(i.cs.status)
        ? {
            ...i,
            cs: {
              ...i.cs,
              status: pilot.campos.status,
              tentativas: Math.max(
                i.cs.tentativas || 0,
                pilot.campos.tentativas || 0,
              ),
            },
            baseCS: i.cs,
          }
        : i,
    ),
    loading,
    saving,
    active,
    form,
    setForm,
    userName,
    load,
    open,
    close,
    attempt,
    save,
    review,
  };
}
