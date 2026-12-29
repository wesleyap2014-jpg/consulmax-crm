import React, { useState } from "react";

type Decision = "approved" | "adjustment" | "declined_yes" | "declined_no";
type Props = { slug: string; pin: string; code?: number; revisionKey: string };

export default function ProposalDecisionActions({ slug, pin, code, revisionKey }: Props) {
  const [step, setStep] = useState<"actions" | "reason" | "continuation" | "done">("actions");
  const [reason, setReason] = useState("");
  const [continuation, setContinuation] = useState<"yes" | "no" | null>(null);
  const [result, setResult] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState("");

  async function submit(decision: Decision) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/propostas-pro-max/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, pin, code, decision, revisionKey, reason: decision.startsWith("declined") ? reason : undefined })
      });
      const data = await response.json().catch(() => null);
      if (!data) throw new Error("Não foi possível registrar seu retorno agora. Tente novamente em instantes.");
      if (!response.ok || !data.ok) throw new Error(data.error || "Não foi possível registrar sua decisão.");
      if (decision === "adjustment") {
        if (typeof data.whatsapp_url !== "string" || !/^https:\/\/wa\.me\/55\d{10,11}\?text=/.test(data.whatsapp_url))
          throw new Error("WhatsApp do consultor indisponível.");
        setWhatsappUrl(data.whatsapp_url);
        try { window.location.assign(data.whatsapp_url); } catch { /* O link permanece disponível na tela. */ }
        return;
      }
      setResult(decision);
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Tente novamente.");
    } finally { setBusy(false); }
  }

  const secondary = "rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6" aria-label="Decisão sobre a proposta">
      {whatsappUrl ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">
          <h2 className="text-xl font-black">Ajuste solicitado</h2>
          <p className="mt-2 text-sm">Seu retorno foi registrado. Continue a conversa com seu consultor pelo WhatsApp.</p>
          <a href={whatsappUrl} className="mt-4 inline-flex rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white">Abrir WhatsApp</a>
        </div>
      ) : step === "done" ? (
        <div role="status" className={"rounded-xl border p-5 " + (result === "approved" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50 text-slate-800")}>
          <h2 className="text-xl font-black">{result === "approved" ? "Proposta aprovada!" : "Retorno registrado"}</h2>
          <p className="mt-2 text-sm leading-relaxed">
            {result === "approved"
              ? "Parabéns pela sua decisão de iniciar seu investimento com a Consulmax! Estamos muito felizes em fazer parte dos seus projetos. Em breve, seu consultor entrará em contato para orientar você sobre a documentação e os próximos passos para efetivar sua proposta."
              : result === "declined_yes"
                ? "Obrigado pelo seu retorno! Seu consultor entrará em contato para entender melhor suas necessidades e avaliar uma nova proposta com você."
                : "Agradecemos por considerar a Consulmax. Entendemos sua decisão e estaremos à disposição sempre que desejar retomar seus projetos."}
          </p>
        </div>
      ) : step === "actions" ? (
        <>
          <h2 className="text-xl font-black text-[#1E293F]">Como deseja prosseguir?</h2>
          <p className="mt-1 text-sm text-slate-600">Escolha uma opção para informar seu consultor.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy} className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50" onClick={() => submit("approved")}>Aprovar Proposta</button>
            <button type="button" disabled={busy} className={secondary} onClick={() => submit("adjustment")}>Pedir Ajustes</button>
            <button type="button" disabled={busy} className="rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50" onClick={() => { setError(""); setStep("reason"); }}>Negar Proposta</button>
          </div>
        </>
      ) : step === "reason" ? (
        <>
          <h2 className="text-xl font-black text-[#1E293F]">Queremos entender sua decisão</h2>
          <label className="mt-2 block text-sm text-slate-600" htmlFor="promax-reason">Conte o que não atendeu às suas expectativas nesta proposta.</label>
          <textarea id="promax-reason" maxLength={1500} value={reason} onChange={e => setReason(e.target.value)} className="mt-3 min-h-24 w-full rounded-xl border border-slate-300 p-3 text-sm" />
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={!reason.trim()} className="rounded-xl bg-[#1E293F] px-4 py-3 text-sm font-bold text-white disabled:opacity-50" onClick={() => setStep("continuation")}>Continuar</button>
            <button type="button" className={secondary} onClick={() => setStep("actions")}>Voltar</button>
          </div>
        </>
      ) : (
        <>
          <h2 className="text-lg font-black text-[#1E293F]">Se conseguirmos ajustar a proposta às suas necessidades, você estaria disposto a dar continuidade?</h2>
          <div className="mt-4 space-y-2">
            {(["yes", "no"] as const).map(value => (
              <label key={value} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm">
                <input type="radio" name="promax-continuation" checked={continuation === value} onChange={() => setContinuation(value)} />
                {value === "yes" ? "Sim, gostaria de avaliar uma nova proposta" : "Não, prefiro encerrar por enquanto"}
              </label>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={!continuation || busy} className="rounded-xl bg-[#1E293F] px-4 py-3 text-sm font-bold text-white disabled:opacity-50" onClick={() => submit(continuation === "yes" ? "declined_yes" : "declined_no")}>Enviar retorno</button>
            <button type="button" disabled={busy} className={secondary} onClick={() => setStep("reason")}>Voltar</button>
          </div>
        </>
      )}
      {busy && <p role="status" className="mt-3 text-sm text-slate-500">Registrando...</p>}
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
    </section>
  );
}
