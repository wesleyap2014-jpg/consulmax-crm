import React, { useState, useEffect } from "react";
import { supabase } from "@/lib/supabaseClient";
import { roteiro } from "./roteiroMax";
export default function Piloto({ v }: { v: any }) {
  const [id, choose] = useState(v.id),
    [session, set] = useState<any>(null),
    [model, status] = useState(""),
    [number, phone] = useState("");
  const [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [report, finish] = useState<any>(null);
  const resume =
    session?.etapa >= 0 &&
    session.etapa < roteiro.length &&
    [
      "Em entrevista",
      "Adiado",
      "Expirado",
      "Erro de envio",
      "Falha na retomada",
    ].includes(session.fase);
  async function request(action: string) {
    if (
      action === "template" &&
      !confirm(
        (resume
          ? "Reenviar o modelo e retomar a pergunta " +
            (session.etapa + 1) +
            " para +"
          : "Enviar agora o modelo de abertura pelo WhatsApp para +") +
          number +
          "?",
      )
    )
      return;
    if (
      action === "code" &&
      !confirm(
        "Ativar o teste apenas para +" +
          number +
          "? A conversa começa quando você enviar o código.",
      )
    )
      return;
    if (action !== "poll") {
      wait(true);
      warn("");
    }
    try {
      const token = (await supabase.auth.getSession()).data.session
        ?.access_token;
      if (!token) throw Error("Sessão expirada.");
      const audit = action === "report";
      const r = await fetch(
        audit
          ? "/api/clientes/customer-success-report"
          : "/api/clientes/max-piloto",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            audit
              ? {
                  venda_id: v.id,
                  modo: "laboratorio",
                  registros: session.registros,
                  finalizar: true,
                  completo: session.fase === "Concluído",
                }
              : { action, venda_id: id, id: session?.id },
          ),
        },
      );
      const result = await r.json();
      if (!r.ok) throw Error(result.error || "Falha ao consultar o teste.");
      if (audit) {
        finish(result.relatorio);
        return;
      }
      if (action === "code" || action === "template") finish(null);
      set(result.session);
      window.dispatchEvent(new Event("max-piloto-atualizado"));
      if (result.session?.relatorio) finish(result.session.relatorio);
      phone(result.telefone);
      if (action === "check") status(result.modelo || "INDISPONÍVEL");
      if (result.session?.ativo) choose(result.session.venda_id);
    } catch (e: any) {
      warn(e.message);
    } finally {
      if (action !== "poll") wait(false);
    }
  }
  useEffect(() => {
    void request("check");
  }, []);
  useEffect(() => {
    if (
      (!session?.ativo &&
        !["Gerando", "Pendente"].includes(session?.auditoria)) ||
      busy
    )
      return;
    const timer = setTimeout(() => void request("poll"), 6000);
    return () => clearTimeout(timer);
  }, [session, busy, error]);
  const button = "rounded-lg border bg-white px-3 py-2 disabled:opacity-50";
  return (
    <section className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm space-y-3">
      <h3 className="font-bold text-emerald-950">
        WhatsApp pessoal · Piloto 949
      </h3>
      <p>
        Mensagens reais para {number ? "+" + number : "o número de teste"}. Não
        altera o Sucesso do Cliente. O aceite final envia o convite real do
        Google.
      </p>
      <p>
        Respostas em até 4 segundos são agrupadas. Áudios são transcritos.
        Pendências geram atividades de teste na sua agenda. Após o aceite, o MAX
        pode enviar dois lembretes por pausa, em 23h e 46h.
      </p>
      <label className="block">
        Venda de teste
        <select
          className="block rounded-lg w-full border p-2"
          value={id}
          disabled={busy || session?.ativo}
          onChange={(e) => choose(e.target.value)}
        >
          {v.cotas.map((c: any) => (
            <option key={c.id} value={c.id}>
              Proposta {c.proposta} · Grupo {c.grupo} · Cota {c.cota}
            </option>
          ))}
        </select>
      </label>
      <div>
        Modelo de abertura ·{" "}
        {model === "APPROVED"
          ? "Aprovado"
          : model === "PENDING"
            ? "Em análise"
            : model || "Consultando…"}
      </div>
      <div className="flex gap-2 flex-wrap">
        <button
          className={button}
          disabled={busy}
          onClick={() => request("check")}
        >
          Atualizar
        </button>
        {session?.ativo && resume && !session.reabertura_em && (
          <button
            className={button}
            disabled={busy || model !== "APPROVED" || session.fila?.length > 0}
            onClick={() => request("template")}
          >
            Reenviar modelo e retomar
          </button>
        )}
        {session?.ativo ? (
          <button
            className={button}
            disabled={busy}
            onClick={() => request("stop")}
          >
            Interromper teste
          </button>
        ) : (
          <>
            <button
              className={button}
              disabled={busy || !number || resume}
              onClick={() => request("code")}
            >
              Ativar por código
            </button>
            <button
              className={button}
              disabled={busy || model !== "APPROVED"}
              onClick={() => request("template")}
            >
              {resume
                ? "Reenviar modelo e retomar"
                : "Enviar modelo pelo WhatsApp"}
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      {session && (
        <div className="space-y-2 rounded-lg bg-white p-3">
          <b>
            {session.fase}{" "}
            {session.ativo &&
            session.etapa >= 0 &&
            session.etapa < roteiro.length
              ? " · Pergunta " + (session.etapa + 1) + " de " + roteiro.length
              : ""}
          </b>
          {session.ativo && session.codigo && (
            <p>
              Do seu WhatsApp pessoal, envie <b>{session.codigo}</b> para o
              WhatsApp da Consulmax.
            </p>
          )}
          {session.ativo && (
            <p>
              O teste expira em{" "}
              {new Date(session.expira_em).toLocaleString("pt-BR")}. Para sair,
              responda “Encerrar teste”. Use respostas fictícias.
            </p>
          )}
          {session.ativo && session.ultima_em && (
            <p>
              {session.reabertura_em
                ? "Aguardando novo aceite"
                : session.lembrado_em
                  ? "Lembrete de 23h processado."
                  : session.etapa >= 0
                    ? "Um lembrete após 23h sem resposta."
                    : ""}
            </p>
          )}
          {session.atividades?.map((a: any) => (
            <p key={a.id}>
              Agenda · {a.titulo} · {new Date(a.inicio).toLocaleString("pt-BR")}
            </p>
          ))}
          {session.auditoria && (
            <p>Relatório automático · {session.auditoria}</p>
          )}
          <p>
            Na tabela de Sucesso do Cliente, clique em Abrir na negociação #949
            para revisar as respostas nos campos da ficha.
          </p>
          {session.retorno_em && (
            <p>
              Follow-up de contato ·{" "}
              {new Date(session.retorno_em).toLocaleString("pt-BR")}
            </p>
          )}
          {session.contatos?.length > 0 && (
            <details>
              <summary>
                Tentativas de contato · {session.contatos.length}
              </summary>
              {session.contatos.map((c: any, i: number) => (
                <p key={c.id}>
                  {i + 1}ª · {c.tipo} · {new Date(c.em).toLocaleString("pt-BR")}
                </p>
              ))}
            </details>
          )}
          {session.aviso && <p>{session.aviso}</p>}
          <details>
            <summary>
              Histórico do último teste ({session.registros.length})
            </summary>
            <div className="max-h-72 overflow-auto">
              {session.registros.map((r: any, i: number) => (
                <div className="py-2 border-b" key={i}>
                  <b>{r.pergunta}</b>
                  <p>{r.texto}</p>
                  {r.interpretacao && (
                    <p className="text-xs">
                      {r.interpretacao.valor === "revisar"
                        ? "Revisão necessária"
                        : "Interpretação do MAX · " +
                          r.interpretacao.valor +
                          " · " +
                          r.interpretacao.evidencia}
                    </p>
                  )}
                  {r.audio && <small>Áudio transcrito </small>}
                  {r.fragmentos > 1 && (
                    <small>{r.fragmentos} mensagens agrupadas</small>
                  )}
                  {["duvida", "ambos"].includes(r.tipo) && (
                    <span>Pedido de retorno</span>
                  )}
                </div>
              ))}
            </div>
          </details>
          {!session.ativo &&
            (!session.auditoria || session.auditoria === "Falha") &&
            session.registros.length > 1 && (
              <button
                className={button}
                disabled={busy}
                onClick={() => request("report")}
              >
                Gerar relatório do teste
              </button>
            )}
          {report && (
            <div>
              <b>{report.risco}</b>
              <p>{report.resumo}</p>
              <p>{report.evidencia}</p>
              <p>{report.providencia}</p>
            </div>
          )}
        </div>
      )}
      <p className="text-xs">
        O simulador abaixo é independente do piloto pelo WhatsApp.
      </p>
    </section>
  );
}
