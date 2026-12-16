import { createHash, randomInt } from "node:crypto";
import {
  roteiro,
  abertura,
  registrar,
  proxima,
  falas,
  autorizouGoogle,
} from "../src/components/clientes/roteiroMax.js";

const owner = "22db241f-19d7-429f-a692-fe73b4929b60";
const lot = "15023d55-7f51-410d-985a-b2352089a705";
const pin = "cbaf4d7f801d85a452708bea90517af03477252a2305edc02544924df9519b06";
const table = "max_whatsapp_piloto";
const opening = "sucesso_cliente_pos_venda";
const google = "avaliacao_google_pos_venda";
const numberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
const token = process.env.META_WHATSAPP_TOKEN;
const graph = "https://graph.facebook.com/v25.0/";
function allowed(value: string) {
  let d = String(value || "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  if (d.length === 12 && d.startsWith("55"))
    d = d.slice(0, 4) + "9" + d.slice(4);
  return createHash("sha256").update(d).digest("hex") === pin ? d : "";
}
const clean = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .trim()
    .replace(/ +/g, " ");
async function meta(path: string, payload?: any) {
  if (!numberId || !token) throw Error("Conta WhatsApp indisponível.");
  const response = await fetch(graph + path, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const json = await response.json();
  if (!response.ok)
    throw Error(
      "Meta não confirmou a operação (" +
        (json?.error?.code || response.status) +
        ").",
    );
  return json;
}
async function definition(name: string) {
  const waba =
    process.env.META_WHATSAPP_WABA_ID ||
    process.env.META_WABA_ID ||
    process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID ||
    (await meta(numberId + "?fields=whatsapp_business_account"))
      .whatsapp_business_account?.id;
  const { data } = await meta(
    waba +
      "/message_templates?name=" +
      name +
      "&fields=name,status,language,components",
  );
  return data?.find((x: any) => x.name === name && x.language === "pt_BR");
}
async function permitted(db: any, phone: string) {
  const short = phone.slice(0, 4) + phone.slice(5);
  const r = await db
    .from("whatsapp_opt_outs")
    .select("telefone_digits")
    .in("telefone_digits", [phone, short, phone.slice(2), short.slice(2)])
    .limit(1);
  return !r.error && r.data?.length === 0;
}
async function outbound(
  db: any,
  session: any,
  phone: string,
  conversation: string,
  body: string,
  model?: string,
) {
  if (!allowed(phone) || !conversation) throw Error("Destino fora do piloto.");
  const current = await db
    .from(table)
    .select("id")
    .eq("id", session.id)
    .eq("ativo", true)
    .gt("expira_em", new Date().toISOString())
    .maybeSingle();
  if (!current.data) throw Error("Sessão encerrada.");
  const content = model
    ? {
        type: "template",
        template: {
          name: model,
          language: { code: "pt_BR" },
          components: [
            {
              type: "body",
              parameters: [
                {
                  type: "text",
                  parameter_name: "nome_cliente",
                  text: "Wesley",
                },
              ],
            },
          ],
        },
      }
    : { type: "text", text: { body, preview_url: false } };
  const result = await meta(numberId + "/messages", {
    messaging_product: "whatsapp",
    to: phone,
    ...content,
  });
  const mid = result?.messages?.[0]?.id;
  if (!mid) throw Error("Mensagem sem confirmação da Meta.");
  const log = await db
    .from("whatsapp_messages")
    .insert({
      conversation_id: conversation,
      direction: "outbound",
      sender_type: "bot",
      message_type: content.type,
      body,
      meta_message_id: mid,
      raw_payload: {
        ...result,
        template_name: model,
        automation_type: "max_piloto",
        pilot_id: session.id,
      },
    });
  if (log.error)
    throw Error("Envio aceito, mas o registro no WhatsApp falhou.");
  const now = new Date().toISOString();
  await db
    .from("whatsapp_conversations")
    .update({ last_message: body, last_message_at: now, updated_at: now })
    .eq("id", conversation);
  return mid;
}
async function change(db: any, s: any, patch: any) {
  const r = await db
    .from(table)
    .update({ ...patch, versao: s.versao + 1 })
    .eq("id", s.id)
    .eq("versao", s.versao)
    .eq("ativo", true)
    .select("*")
    .maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
async function getScope(db: any, id: string) {
  const { data: v } = await db
    .from("vendas")
    .select("id,lead_id,telefone,registro_comercial")
    .eq("id", id)
    .eq("status", "encarteirada")
    .is("cancelada_em", null)
    .maybeSingle();
  const r = v?.registro_comercial;
  if (
    r?.lote !== lot ||
    !r.simulacoes?.some(
      (x: any) => x.id === r.referencia && Number(x.code) === 949,
    )
  )
    return null;
  const { data: l } = await db
    .from("leads")
    .select("nome,telefone")
    .eq("id", v.lead_id)
    .maybeSingle();
  const phone = allowed(v.telefone);
  if (
    !phone ||
    allowed(l?.telefone) !== phone ||
    clean(l?.nome || "") !== "wesley alves pereira"
  )
    return null;
  return { phone, lead: v.lead_id };
}
export async function manage(db: any, uid: string, body: any) {
  if (uid !== owner) throw Error("Piloto restrito ao responsável pelo teste.");
  const { data: u } = await db
    .from("users")
    .select("role,user_role,is_active")
    .eq("auth_user_id", uid)
    .maybeSingle();
  if (!u?.is_active || ![u.role, u.user_role].includes("admin"))
    throw Error("Acesso administrativo necessário.");
  const { action, venda_id } = body;
  const scope = await getScope(db, venda_id);
  if (!scope) throw Error("Venda ou telefone fora do piloto 949.");
  const { phone } = scope;
  const now = new Date().toISOString();
  const last = await db
    .from(table)
    .select("*")
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last.error) throw last.error;
  let session = last.data;
  if (session?.ativo && session.expira_em <= now)
    session = await change(db, session, { ativo: false, fase: "Expirado" });
  let template;
  if (action === "check" || action === "template") {
    try {
      template = await definition(opening);
    } catch {
      if (action === "template")
        throw Error("Não foi possível consultar a Meta.");
    }
  }
  if (action === "stop" && session?.ativo && session.id === body.id) {
    const stopped = await db
      .from(table)
      .update({ ativo: false, fase: "Interrompido" })
      .eq("id", session.id)
      .select("*")
      .single();
    if (stopped.error) throw stopped.error;
    session = stopped.data;
  }
  if (action === "code" || action === "template") {
    if (session?.ativo) throw Error("Já há um teste em andamento.");
    if (action === "template" && template?.status !== "APPROVED")
      throw Error("Aguarde a aprovação do modelo pela Meta.");
    if (!(await permitted(db, phone)))
      throw Error("Envio bloqueado. Confira as preferências do contato.");
    const inserted = await db
      .from(table)
      .insert({
        operador: uid,
        venda_id,
        fase: action === "code" ? "Aguardando código" : "Enviando modelo",
        codigo: action === "code" ? "MAX " + randomInt(100000, 1000000) : null,
      })
      .select("*")
      .single();
    if (inserted.error)
      throw Error("Não foi possível iniciar. Atualize o painel.");
    session = inserted.data;
    if (action === "template") {
      try {
        const { data: contact } = await db
          .from("whatsapp_contacts")
          .select("id")
          .eq("wa_id", phone)
          .maybeSingle();
        if (!contact)
          throw Error("Use a abertura por código para identificar o contato.");
        let { data: conv } = await db
          .from("whatsapp_conversations")
          .select("id")
          .eq("contact_id", contact.id)
          .not("status", "in", "(fechada,finalizado,finalizada,closed)")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!conv)
          conv = (
            await db
              .from("whatsapp_conversations")
              .insert({
                contact_id: contact.id,
                lead_id: scope.lead,
                queue: "pos_sucesso",
                stage: "sucesso_cliente",
                status: "humano",
                unread_count: 0,
              })
              .select("id")
              .single()
          ).data;
        const mid = await outbound(
          db,
          session,
          phone,
          conv?.id,
          template.components
            .find((x: any) => x.type === "BODY")
            ?.text?.replace("{{nome_cliente}}", "Wesley") || abertura,
          opening,
        );
        session = await change(db, session, {
          fase: "Aguardando aceite",
          abertura_id: mid,
        });
      } catch (e: any) {
        session = await change(db, session, {
          ativo: false,
          fase: "Falha na abertura",
          aviso: e.message,
        });
      }
    }
  }
  return { session, telefone: phone, modelo: template?.status || undefined };
}

export async function inboundPilot(
  db: any,
  message: any,
  phoneNumberId: string | null,
  body: string,
  conversation: string,
  blocked: boolean,
) {
  const from = String(message?.from || "");
  const phone = allowed(from);
  if (
    !/^55\d{10,11}$/.test(from) ||
    !phone ||
    !numberId ||
    phoneNumberId !== numberId ||
    !message.id
  )
    return false;
  const now = new Date().toISOString();
  const { data: s, error } = await db
    .from(table)
    .select("*")
    .eq("ativo", true)
    .gt("expira_em", now)
    .maybeSingle();
  if (error) throw error;
  if (!s || s.operador !== owner || s.recebidos.includes(message.id))
    return false;
  if (blocked) {
    await change(db, s, { ativo: false, fase: "Interrompido" });
    return false;
  }
  const time = Number(message.timestamp) * 1000;
  if (
    !time ||
    time + 1000 < Date.parse(s.criado_em) ||
    Math.abs(Date.now() - time) > 7200000
  )
    return false;
  if (!["text", "button", "interactive"].includes(message.type) || !body.trim())
    return false;
  const text = body.trim(),
    t = clean(text);
  if (s.codigo && t !== clean(s.codigo) && t !== "encerrar teste") return false;
  if (s.fase === "Enviando modelo" || s.fase === "Respondendo") return false;
  if (
    s.etapa < 0 &&
    s.abertura_id &&
    message.context?.id &&
    message.context.id !== s.abertura_id
  )
    return false;
  if (!(await getScope(db, s.venda_id)) || !(await permitted(db, phone))) {
    await change(db, s, { ativo: false, fase: "Bloqueado" });
    return false;
  }
  const cancel = /^(encerrar teste|fim do teste|encerrar|sair do teste)$/.test(
    t,
  );
  const later =
    s.etapa < 0 && /^(outro momento|depois|agora nao|nao|mais tarde)$/.test(t);
  const specialist =
    /^(falar com especialista|falar com um especialista|atendente|especialista)$/.test(
      t,
    );
  const accept =
    /^(podemos conversar|sim|sim podemos|sim pode|sim claro|claro|pode|pode falar|podemos|ok|vamos|tudo bem|pode sim|bora)$/.test(
      t,
    ) && !text.includes("?");
  let replies: string[] = [],
    etapa = s.etapa,
    terminal = "",
    records = s.registros,
    invite = false;
  if (cancel || later || specialist) {
    terminal = cancel
      ? "Interrompido"
      : later
        ? "Adiado"
        : "Especialista solicitado";
    replies = [
      specialist
        ? "Pedido registrado no laboratório. Como este é um teste, nenhum especialista será acionado."
        : "Obrigado pelo seu tempo! Encerramos este teste.",
    ];
  } else if (s.codigo) {
    replies = [abertura];
  } else {
    const r = registrar(s.etapa, text.slice(0, 1400));
    if (s.etapa === -1 && !accept && r.tipo !== "parar") {
      if (r.tipo === "duvida" || r.tipo === "ambos") {
        r.tipo = "duvida";
        replies = falas(r);
      } else {
        replies = [
          "Para iniciar o teste, responda Sim. Para interromper, escreva Encerrar teste.",
        ];
      }
    } else {
      replies = falas(r);
      etapa = proxima(r);
      invite = autorizouGoogle(r);
      if (etapa === roteiro.length)
        terminal = r.tipo === "parar" ? "Interrompido" : "Concluído";
    }
    records = [
      ...records,
      { ...r, pergunta: s.etapa < 0 ? abertura : roteiro[s.etapa] },
    ];
  }
  if (records.length >= 120) terminal = "Limite do teste";
  const claimed = await change(db, s, {
    fase: "Respondendo",
    recebidos: [...s.recebidos, message.id],
    registros: records,
    codigo: null,
    etapa,
  });
  if (!claimed) return true;
  let aviso = s.aviso;
  try {
    if (invite) {
      try {
        await outbound(
          db,
          claimed,
          from,
          conversation,
          "[Convite de avaliação no Google]",
          google,
        );
        aviso = "Convite Google aceito pela Meta.";
      } catch {
        aviso = "Envio do convite Google não confirmado.";
      }
    }
    for (const reply of replies)
      await outbound(db, claimed, from, conversation, reply);
    await change(db, claimed, {
      fase: terminal || (etapa < 0 ? "Aguardando aceite" : "Em entrevista"),
      ativo: !terminal,
      aviso,
    });
  } catch {
    await change(db, claimed, {
      fase: "Erro de envio",
      ativo: false,
      aviso: "Confira a conversa no WhatsApp antes de reiniciar.",
    });
  }
  return true;
}
