import { preencher, complemento, interpretar } from "./maxFields.js";
import { retorno } from "./maxCalendar.js";
import { laboratorio } from "./maxAudit.js";
import { createHash, randomInt } from "node:crypto";
import {
  roteiro,
  abertura,
  registrar,
  proxima,
  falas,
  fim,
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
const indicationPrompt =
  "Antes de encerrarmos, queria te pedir uma última gentileza. 😊\n\nVocê conhece alguém que também gostaria de conquistar um imóvel, trocar de veículo ou investir por meio do consórcio?\n\nFicaremos felizes em ajudar essa pessoa também!\n\nFaz o seguinte: entra agora na sua agenda e seleciona o contato dessas pessoas e me manda aqui que eu já vou direcionar para um de nossos especialistas.";
const indicationAskContact =
  "Pode compartilhar os contatos diretamente por aqui. Assim que eu receber, vou direcionar para um de nossos especialistas.";
const indicationNo =
  "Sem problema. Obrigado pelo seu tempo e pela confiança na Consulmax! Foi um prazer conversar com você. Até mais!";
const indicationScript = (specialist: string) =>
  `Opa, tudo bem? Eu realizei um planejamento com consórcio e gostei muito do projeto que montaram para mim. Pensei que você também poderia se interessar por algo, então passei seu contato. O ${specialist} vai entrar em contato com você. Pode ficar tranquilo, fui eu mesmo que passei seu contato, tá bom?\n\nAbraço`;
function allowed(value: string) {
  let d = String(value || "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  if (d.length === 12 && d.startsWith("55"))
    d = d.slice(0, 4) + "9" + d.slice(4);
  return /^55\d{10,11}$/.test(d) ? d : "";
}
const hashPhone = (phone: string) =>
  createHash("sha256").update(phone).digest("hex");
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
  if (
    !model &&
    session.ultima_em &&
    Date.now() - Date.parse(session.ultima_em) >= 86400000
  )
    throw Error("Janela encerrada.");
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
                  text: session.cliente_nome || "cliente",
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
  const log = await db.from("whatsapp_messages").insert({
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
  let query = db
    .from(table)
    .update({ ...patch, versao: s.versao + 1 })
    .eq("id", s.id)
    .eq("versao", s.versao);
  if (
    patch.retorno_em ||
    patch.fila ||
    patch.lembrado_em ||
    patch.reabertura_em
  )
    query = query.eq("lote_seq", s.lote_seq);
  const r = await query.eq("ativo", true).select("*").maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}
function indicationContactParts(parts: any[]) {
  return parts
    .flatMap((part: any) => (Array.isArray(part.contacts) ? part.contacts : []))
    .flatMap((contact: any) => {
      const p = allowed(contact?.phones?.[0]?.phone || contact?.phone || "");
      const name = String(
        contact?.name?.formatted_name || contact?.name?.first_name || "Contato",
      ).trim();
      return p
        ? [{ name, phone: p, phone_hash: hashPhone(p), raw: contact }]
        : [];
    });
}
async function registerIndications(db: any, s: any, parts: any[]) {
  const contacts = indicationContactParts(parts);
  const seller = await db
    .from("users")
    .select("nome")
    .eq("auth_user_id", s.vendedor_id || s.operador)
    .maybeSingle();
  const specialist =
    String(seller.data?.nome || "um especialista")
      .trim()
      .split(/\s+/)[0] || "um especialista";
  const result: any[] = [];
  for (const contact of contacts.slice(0, 10)) {
    const duplicate = await db
      .from("max_customer_success_indications")
      .select("id")
      .eq("session_id", s.id)
      .eq("telefone_hash", contact.phone_hash)
      .maybeSingle();
    if (duplicate.data?.id) continue;
    let lead = await db
      .from("leads")
      .select("id,nome,telefone")
      .or(
        `telefone_unique_key.eq.${contact.phone},telefone.eq.${contact.phone}`,
      )
      .limit(1)
      .maybeSingle();
    if (!lead.data?.id) {
      lead = await db
        .from("leads")
        .insert({
          nome: contact.name,
          telefone: contact.phone,
          origem: "Indicação - Sucesso do Cliente",
          descricao: `Indicado por ${s.cliente_nome || "cliente"} durante o atendimento do Sucesso do Cliente.`,
          owner_id: s.vendedor_id || s.operador,
        })
        .select("id,nome,telefone")
        .single();
    }
    if (lead.error || !lead.data?.id) continue;
    const activeOpportunity = await db
      .from("opportunities")
      .select("id")
      .eq("lead_id", lead.data.id)
      .not("estagio", "in", "(Fechado (Ganho),Fechado (Perdido))")
      .limit(1)
      .maybeSingle();
    let opportunityId = activeOpportunity.data?.id || null;
    if (!opportunityId) {
      const opportunity = await db
        .from("opportunities")
        .insert({
          lead_id: lead.data.id,
          vendedor_id: s.vendedor_id || s.operador,
          owner_id: s.vendedor_id || s.operador,
          stage: "novo",
          estagio: "Novo",
          score: 1,
          valor_credito: 0,
          observacao: `Indicação recebida pelo MAX. Indicado por ${s.cliente_nome || "cliente"}.`,
        })
        .select("id")
        .single();
      opportunityId = opportunity.data?.id || null;
    }
    const saved = await db
      .from("max_customer_success_indications")
      .insert({
        session_id: s.id,
        indicated_by_lead_id: s.lead_id,
        nome: contact.name,
        telefone: contact.phone,
        telefone_hash: contact.phone_hash,
        lead_id: lead.data.id,
        opportunity_id: opportunityId,
        vendedor_id: s.vendedor_id || s.operador,
        observacao: `Contato compartilhado durante o Sucesso do Cliente por ${s.cliente_nome || "cliente"}.`,
        raw_payload: contact.raw,
      })
      .select("id")
      .single();
    if (!saved.error)
      result.push({
        ...contact,
        lead_id: lead.data.id,
        opportunity_id: opportunityId,
        script: indicationScript(specialist),
      });
  }
  return result;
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
  const pilot =
    r?.lote === lot &&
    r?.simulacoes?.some(
      (x: any) => x.id === r.referencia && Number(x.code) === 949,
    );
  const { data: l } = await db
    .from("leads")
    .select("nome,telefone")
    .eq("id", v.lead_id)
    .maybeSingle();
  const phone = allowed(v.telefone);
  if (!phone || allowed(l?.telefone) !== phone) return null;
  return { phone, lead: v.lead_id, pilot };
}
function tentativa(s: any, id: string, tipo: string) {
  const em = new Date().toISOString();
  const contatos = [...(s.contatos || []), { id, em, tipo, etapa: s.etapa }];
  const retorno_em = retorno(em);
  return {
    contatos,
    retorno_em,
    campos: preencher({ ...s, contatos, retorno_em }),
  };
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
  if (!scope?.pilot || uid !== owner)
    throw Error("Venda ou telefone fora do piloto 949.");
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
    const manual =
      session?.ativo &&
      action === "template" &&
      body.id === session.id &&
      session.etapa >= 0 &&
      session.etapa < 21 &&
      session.fase === "Em entrevista" &&
      !session.fila.length &&
      !session.reabertura_em;
    if (session?.ativo && !manual) throw Error("Já há um teste em andamento.");
    if (action === "template" && template?.status !== "APPROVED")
      throw Error("Aguarde a aprovação do modelo pela Meta.");
    if (!(await permitted(db, phone)))
      throw Error("Envio bloqueado. Confira as preferências do contato.");
    const resume =
      manual ||
      (session &&
        session.etapa >= 0 &&
        session.etapa < roteiro.length &&
        session.registros.length > 0 &&
        ["Adiado", "Expirado", "Erro de envio", "Falha na retomada"].includes(
          session.fase,
        ));
    if (resume) {
      if (action !== "template" || body.id !== session.id)
        throw Error("Use o modelo para continuar a entrevista pendente.");
      const { data: next, error } = await db
        .from(table)
        .update({
          ativo: true,
          versao: session.versao + 1,
          expira_em: new Date(Date.now() + 86400000).toISOString(),
          fase: "Enviando modelo",
          reabertura_em: now,
          lembrado_em: null,
          auditoria: null,
          relatorio: null,
          revisar_em: null,
          tentativas: 0,
          aviso: null,
        })
        .eq("id", session.id)
        .eq("ativo", session.ativo)
        .eq("lote_seq", session.lote_seq)
        .eq("versao", session.versao)
        .select("*")
        .maybeSingle();
      if (!next || error) throw Error("Atualize o painel antes de reenviar.");
      session = next;
    } else {
      const inserted = await db
        .from(table)
        .insert({
          expira_em: new Date(
            Date.now() + (action === "code" ? 2 : 48) * 3600000,
          ).toISOString(),
          operador: uid,
          venda_id,
          fase: action === "code" ? "Aguardando código" : "Enviando modelo",
          codigo:
            action === "code" ? "MAX " + randomInt(100000, 1000000) : null,
        })
        .select("*")
        .single();
      if (inserted.error)
        throw Error("Não foi possível iniciar. Atualize o painel.");
      session = inserted.data;
    }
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
          ...tentativa(session, mid, resume ? "Retomada" : "Abertura"),
          fase: "Aguardando aceite",
          abertura_id: mid,
        });
      } catch (e: any) {
        session = await change(db, session, {
          ativo: false,
          fase: resume ? "Falha na retomada" : "Falha na abertura",
          aviso: e.message,
        });
      }
    }
  }
  if (session) {
    let google_em = null;
    if (session.aviso === "Convite Google aceito pela Meta.") {
      const { data: sent } = await db
        .from("whatsapp_messages")
        .select("created_at")
        .eq("raw_payload->>pilot_id", session.id)
        .eq("raw_payload->>template_name", google)
        .limit(1)
        .maybeSingle();
      google_em = sent?.created_at;
    }
    const campos = preencher({ ...session, google_em });
    if (
      !session.ativo &&
      session.registros.length > 1 &&
      !Object.keys(session.campos || {}).length
    ) {
      await db
        .from(table)
        .update({ campos })
        .eq("id", session.id)
        .eq("versao", session.versao)
        .eq("ativo", false);
    }
    session = { ...session, campos };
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
  media: any,
  defer: (job: Promise<any>) => void,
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
    .eq("telefone_hash", hashPhone(phone))
    .gt("expira_em", now)
    .maybeSingle();
  if (error) throw error;
  if (!s || (!s.automacao && s.operador !== owner)) return false;
  if (s.recebidos.includes(message.id)) return true;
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
  const audio = message.type === "audio" || message.type === "voice";
  const contactMessage =
    message.type === "contacts" || message.type === "contact";
  if (
    !audio &&
    !contactMessage &&
    (!["text", "button", "interactive"].includes(message.type) || !body.trim())
  )
    return false;
  const text = body.trim(),
    t = clean(text);
  if (s.codigo && t !== clean(s.codigo) && t !== "encerrar teste") return false;

  if (
    (s.etapa < 0 || s.reabertura_em) &&
    s.abertura_id &&
    message.context?.id &&
    message.context.id !== s.abertura_id
  )
    return false;
  const { data: queued, error: failure } = await db.rpc(
    "max_piloto_fragmento",
    {
      sessao: s.id,
      parte: {
        id: message.id,
        from,
        conversation,
        time: new Date(time).toISOString(),
        audio,
        path: audio ? media?.storage_path : null,
        contacts: message?.contacts || null,
        body: text.slice(0, 1400),
      },
    },
  );
  if (failure) throw failure;
  if (queued)
    defer(
      (async () => {
        await new Promise((resolve) => setTimeout(resolve, 4200));
        await drain(db, s.id);
      })().catch(() => console.error("MAX_PILOT_RETRY")),
    );
  return true;
}
async function transcribe(db: any, part: any) {
  if (
    !part.path?.startsWith(part.conversation + "/") ||
    !process.env.OPENAI_API_KEY
  )
    throw Error("audio");
  const { data } = await db.storage
    .from(process.env.WHATSAPP_MEDIA_BUCKET || "whatsapp-media")
    .download(part.path);
  if (!data || data.size > 24 * 1024 * 1024) throw Error("audio");
  const form = new FormData();
  form.append("file", data, part.path.split("/").pop());
  form.append("language", "pt");
  form.append("model", "gpt-4o-mini-transcribe");
  const response = await fetch(
    "https://api.openai.com/v1/audio/transcriptions",
    {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY },
      body: form,
      signal: AbortSignal.timeout(24000),
    },
  );
  if (!response.ok) throw Error("audio");
  const text = (await response.json()).text?.trim();
  if (!text) throw Error("audio");
  return text;
}
async function drain(db: any, id: string) {
  const { data: s } = await db
    .from(table)
    .select("*")
    .eq("id", id)
    .eq("ativo", true)
    .gt("expira_em", new Date().toISOString())
    .maybeSingle();
  if (
    !s ||
    s.operador !== owner ||
    !s.fila.length ||
    Date.parse(s.processar_em) > Date.now() ||
    ["Respondendo", "Enviando modelo"].includes(s.fase)
  )
    return;
  const from = s.destino,
    phone = allowed(from),
    conversation = s.conversa;
  if (!phone || Date.now() - Date.parse(s.ultima_em) >= 86400000) return;
  const parts = s.fila.sort(
    (a: any, b: any) => Date.parse(a.time) - Date.parse(b.time),
  );
  let text = "",
    failed = false;
  try {
    if (parts.filter((p: any) => p.audio).length > 5) throw Error();
    const texts = await Promise.all(
      parts.map((p: any) => (p.audio ? transcribe(db, p) : p.body)),
    );
    text = texts.join(" ").trim();
    if (text.length > 1400) throw Error();
    if (
      texts.some((v: string) =>
        /^(encerrar teste|parar|sair|cancelar|stop|encerrar|nao quero receber)$/.test(
          clean(v),
        ),
      )
    )
      text = "Encerrar teste";
  } catch {
    failed = true;
  }
  const t = clean(text);
  if (
    (!s.automacao && !(await getScope(db, s.venda_id))?.pilot) ||
    !(await permitted(db, phone))
  ) {
    await change(db, s, { ativo: false, fase: "Bloqueado" });
    return false;
  }
  const cancel = /^(encerrar teste|fim do teste|encerrar|sair do teste)$/.test(
    t,
  );
  const later =
    (s.etapa < 0 || s.reabertura_em) &&
    /^(outro momento|depois|agora nao|nao|mais tarde)$/.test(t);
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
  let indicacaoEtapa = s.indicacao_etapa || null;
  let indicationResult: any[] = [];
  let askIndication = false;
  const sharedContacts = indicationContactParts(parts);
  const yes =
    /^(sim|sim quero|pode|pode sim|claro|tenho|tenho sim|vou enviar|vou mandar|ok|vamos|pode falar)$/.test(
      t,
    );
  const no =
    /^(nao|não|agora nao|agora não|nao tenho|não tenho|nenhum|nenhuma|sem indicação)$/.test(
      t,
    );
  if (failed) {
    replies = [
      "Não consegui registrar a resposta completa. Pode reenviar em uma mensagem de texto ou em um áudio mais curto?",
    ];
  } else if (indicacaoEtapa === "perguntar") {
    if (sharedContacts.length) {
      indicationResult = await registerIndications(db, s, parts);
      indicacaoEtapa = null;
      terminal = "Concluído";
      replies = indicationResult.length
        ? [
            "Perfeito! Registrei os contatos e vou direcionar cada indicação para um de nossos especialistas. Vou te mandar abaixo uma mensagem para você copiar e enviar para eles, tá bom? Assim, quando nossos especialistas entrarem em contato, eles já estarão esperando. 😊",
            indicationResult[0].script,
          ]
        : [indicationAskContact];
      if (!indicationResult.length) {
        terminal = "";
        indicacaoEtapa = "aguardando_contato";
      }
    } else if (yes) {
      indicacaoEtapa = "aguardando_contato";
      replies = [indicationAskContact];
    } else if (no) {
      indicacaoEtapa = null;
      terminal = "Concluído";
      replies = [indicationNo];
    } else {
      replies = [indicationPrompt];
    }
  } else if (indicacaoEtapa === "aguardando_contato") {
    if (sharedContacts.length) {
      indicationResult = await registerIndications(db, s, parts);
      if (indicationResult.length) {
        indicacaoEtapa = null;
        terminal = "Concluído";
        replies = [
          "Perfeito! Registrei os contatos e vou direcionar cada indicação para um de nossos especialistas. Vou te mandar abaixo uma mensagem para você copiar e enviar para eles, tá bom? Assim, quando nossos especialistas entrarem em contato, eles já estarão esperando. 😊",
          indicationResult[0].script,
        ];
      } else replies = [indicationAskContact];
    } else if (no) {
      indicacaoEtapa = null;
      terminal = "Concluído";
      replies = [indicationNo];
    } else {
      replies = [indicationAskContact];
    }
  } else if (cancel || later || specialist) {
    if (specialist)
      records = [
        ...records,
        {
          etapa: s.etapa,
          pergunta: s.etapa < 0 ? abertura : roteiro[s.etapa],
          tipo: "duvida",
          texto: text,
        },
      ];
    terminal = cancel
      ? "Interrompido"
      : later
        ? "Adiado"
        : "Especialista solicitado";
    replies = [
      specialist
        ? "Seu pedido de retorno foi registrado. Obrigado pelo seu tempo!"
        : "Obrigado pelo seu tempo! Encerramos este teste.",
    ];
  } else if (s.reabertura_em) {
    if (accept) replies = [s.etapa < 0 ? roteiro[0] : roteiro[s.etapa]];
    else {
      const r = registrar(-1, text);
      if (r.tipo === "parar") {
        terminal = "Interrompido";
        replies = falas(r);
      } else if (r.tipo === "duvida" || r.tipo === "ambos") {
        records = [...records, { ...r, tipo: "duvida", pergunta: abertura }];
        replies = falas({ ...r, tipo: "duvida" });
      } else
        replies = [
          "Para retomar, responda Sim. Para interromper, escreva Encerrar teste.",
        ];
    }
  } else if (
    s.etapa === 2 &&
    complemento(text) &&
    records.at(-1)?.etapa === 1
  ) {
    const previous = records.at(-1);
    records = [
      ...records.slice(0, -1),
      {
        ...previous,
        texto: (previous.texto + " " + text).slice(0, 1400),
        audio: previous.audio || parts.some((p: any) => p.audio),
        fragmentos: (previous.fragmentos || 1) + parts.length,
      },
    ];
    replies = [roteiro[2]];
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
      if (etapa === roteiro.length) {
        terminal = r.tipo === "parar" ? "Interrompido" : "";
        if (!terminal) askIndication = true;
      }
    }
    records = [
      ...records,
      {
        ...r,
        fragmentos: parts.length,
        audio: parts.some((p: any) => p.audio),
        pergunta: s.etapa < 0 ? abertura : roteiro[s.etapa],
      },
    ];
    if (askIndication) {
      const finalFields = preencher({ ...s, etapa, registros: records });
      const score = Number(finalFields.nota_vendedor);
      const critical = finalFields.promessa_contemplacao === true;
      if (score >= 7 && score <= 10 && !critical) {
        indicacaoEtapa = "perguntar";
        replies = [fim, indicationPrompt];
      } else {
        terminal = "Concluído";
        replies = [fim];
      }
    }
  }
  if (records.length > s.registros.length) {
    const last = records.at(-1);
    last.interpretacao = await interpretar(last, s.registros);
  }
  if (records.length >= 120) terminal = "Limite do teste";
  const claimed = await change(db, s, {
    fila: [],
    reabertura_em: accept || terminal ? null : s.reabertura_em,
    processar_em: null,
    fase: "Respondendo",
    recebidos: [...s.recebidos, ...parts.map((p: any) => p.id)],
    registros: records,
    campos: preencher({ ...s, etapa, registros: records }),
    indicacao_etapa: indicacaoEtapa,
    ...(accept && !s.autorizacao_em
      ? {
          autorizacao_em: new Date().toISOString(),
          autorizacao_tipo: "aceite_do_modelo",
        }
      : {}),
    ...(terminal && records.length > 1
      ? { auditoria: "Pendente", revisar_em: new Date().toISOString() }
      : {}),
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

      campos: preencher({
        ...claimed,
        aviso,
        google_em: invite ? new Date().toISOString() : null,
      }),
      ...(s.codigo && !terminal
        ? tentativa(claimed, parts[0].id, "Código")
        : {}),
      ...(terminal === "Adiado"
        ? { retorno_em: retorno(claimed.ultima_em) }
        : {}),
      aviso,
    });
  } catch {
    await change(db, claimed, {
      fase: "Erro de envio",
      ativo: false,
      aviso: "Confira a conversa no WhatsApp antes de reiniciar.",
    });
  }
  if (terminal && records.length > 1) await audit(db, s.id);
  return true;
}
async function audit(db: any, id: string) {
  const now = new Date().toISOString();
  const { data: s } = await db
    .from(table)
    .update({
      revisar_em: new Date(Date.now() + 180000).toISOString(),
      auditoria: "Gerando",
    })
    .eq("id", id)
    .eq("operador", owner)
    .eq("ativo", false)
    .is("relatorio", null)
    .lte("revisar_em", now)
    .select("*")
    .maybeSingle();
  if (!s) return;
  try {
    const { data: v } = await db
      .from("sucesso_negociacoes")
      .select("cotas,pendentes,lead_id")
      .eq("negociacao", lot)
      .maybeSingle();
    if (!v?.cotas.some((c: any) => c.id === s.venda_id)) throw Error();
    const result = await laboratorio(
      {
        body: {
          registros: s.registros,
          finalizar: true,
          completo: s.fase === "Concluído",
        },
      },
      { status: () => ({ json: (value: any) => value }) },
      v,
      db,
    );
    if (!result?.relatorio?.resumo) throw Error();
    const saved = await db
      .from(table)
      .update({
        relatorio: result.relatorio,
        campos: preencher({
          ...s,
          relatorio: result.relatorio,
          google_em: s.campos?.google_review_em,
        }),
        auditoria: "Salvo",
        revisar_em: null,
      })
      .eq("id", id);
    if (saved.error) throw saved.error;
  } catch {
    await db
      .from(table)
      .update({
        tentativas: s.tentativas + 1,
        auditoria: s.tentativas >= 2 ? "Falha" : "Pendente",
        revisar_em:
          s.tentativas >= 2 ? null : new Date(Date.now() + 60000).toISOString(),
      })
      .eq("id", id);
  }
}
export async function maintain(db: any) {
  const now = new Date().toISOString();
  const { data: list, error } = await db
    .from(table)
    .select("id")
    .eq("ativo", false)
    .lte("revisar_em", now)
    .limit(1);
  if (error) throw error;
  if (list?.length) await audit(db, list[0].id);
  let { data: s } = await db
    .from(table)
    .select("*")
    .eq("ativo", true)
    .eq("operador", owner)
    .maybeSingle();
  if (!s) return;
  const base = s.ultima_em || s.criado_em;
  if (
    !s.retorno_id &&
    !s.contatos?.length &&
    !s.codigo &&
    !s.fila.length &&
    ["Em entrevista", "Aguardando aceite"].includes(s.fase) &&
    Date.now() - Date.parse(base) >= 23 * 3600000
  ) {
    const safe = await getScope(db, s.venda_id);
    if (!safe || !(await permitted(db, safe.phone))) return;
    s = await change(db, s, { retorno_em: retorno(base) });
    if (!s) return;
  }
  if (s.expira_em <= now) {
    await change(db, s, { ativo: false, fase: "Expirado" });
    return;
  }
  if (s.fila.length) {
    await drain(db, s.id);
    return;
  }
  if (
    s.etapa < 0 ||
    s.indicacao_etapa ||
    !s.ultima_em ||
    s.reabertura_em ||
    s.fase !== "Em entrevista"
  )
    return;
  const elapsed = Date.now() - Date.parse(s.ultima_em);
  const reopen = elapsed >= 46 * 3600000;
  if (
    !reopen &&
    (s.lembrado_em || elapsed < 23 * 3600000 || elapsed >= 86400000 - 60000)
  )
    return;
  const scope = await getScope(db, s.venda_id);
  if (
    !scope ||
    allowed(s.destino) !== scope.phone ||
    !(await permitted(db, scope.phone))
  )
    return;
  if (reopen) {
    const template = await definition(opening);
    if (template?.status !== "APPROVED") return;
    const locked = await change(db, s, {
      reabertura_em: now,
      expira_em: new Date(Date.now() + 86400000).toISOString(),
    });
    if (!locked) return;
    try {
      const mid = await outbound(
        db,
        locked,
        s.destino,
        s.conversa,
        template.components
          .find((x: any) => x.type === "BODY")
          ?.text?.replace("{{nome_cliente}}", "Wesley") || abertura,
        opening,
      );
      await change(db, locked, {
        ...tentativa(locked, mid, "Retomada"),
        abertura_id: mid,
      });
    } catch {
      await db
        .from(table)
        .update({
          aviso: "Reabertura não confirmada pela Meta.",
          reabertura_em: null,
          fase: "Erro de envio",
          ativo: false,
        })
        .eq("id", s.id);
    }
    return;
  }
  const claimed = await change(db, s, { lembrado_em: now });
  if (!claimed) return;
  try {
    const mid = await outbound(
      db,
      claimed,
      s.destino,
      s.conversa,
      "Oi, Wesley! Para continuar de onde paramos, responda à pergunta pendente.\n\n" +
        roteiro[s.etapa] +
        "\n\nPara interromper, escreva Encerrar teste.",
    );
    await change(db, claimed, tentativa(claimed, mid, "Lembrete"));
  } catch {
    await db
      .from(table)
      .update({ aviso: "Envio do lembrete não confirmado." })
      .eq("id", s.id);
  }
}

export async function maintainAutomated(db: any) {
  const now = new Date();
  const { data: sessions, error } = await db
    .from(table)
    .select("*")
    .eq("automacao", true)
    .eq("ativo", true)
    .limit(100);
  if (error) throw error;
  for (const session of sessions || []) {
    if (new Date(session.expira_em) <= now) {
      await change(db, session, { ativo: false, fase: "Expirado" });
      continue;
    }
    if (
      session.indicacao_etapa ||
      session.fase !== "Em entrevista" ||
      !session.ultima_em ||
      !session.conversa
    )
      continue;
    const elapsed = now.getTime() - Date.parse(session.ultima_em);
    const scope = await getScope(db, session.venda_id);
    if (!scope || !(await permitted(db, session.telefone))) continue;
    if (elapsed >= 46 * 3600000 && !session.reabertura_em) {
      const approved = await definition(opening);
      if (!approved) continue;
      const locked = await change(db, session, {
        reabertura_em: now.toISOString(),
        expira_em: new Date(now.getTime() + 24 * 3600000).toISOString(),
        fase: "Enviando modelo",
      });
      if (!locked) continue;
      try {
        const body =
          approved.components
            ?.find((part: any) => part.type === "BODY")
            ?.text?.replace(
              "{{nome_cliente}}",
              session.cliente_nome || "cliente",
            ) || abertura;
        const mid = await outbound(
          db,
          locked,
          session.telefone,
          session.conversa,
          body,
          opening,
        );
        await change(db, locked, {
          abertura_id: mid,
          fase: "Aguardando aceite",
          contatos: [
            ...(locked.contatos || []),
            { id: mid, em: now.toISOString(), tipo: "Retomada" },
          ],
          ultima_em: now.toISOString(),
        });
      } catch (error: any) {
        await db
          .from(table)
          .update({
            ativo: false,
            fase: "Falha na retomada",
            aviso: error?.message || "Falha na retomada.",
          })
          .eq("id", session.id);
      }
    } else if (elapsed >= 23 * 3600000 && !session.lembrado_em) {
      const locked = await change(db, session, {
        lembrado_em: now.toISOString(),
        retorno_em: retorno(session.ultima_em),
      });
      if (!locked) continue;
      try {
        await outbound(
          db,
          locked,
          session.telefone,
          session.conversa,
          `Oi, ${String(session.cliente_nome || "tudo bem").split(/\s+/)[0]}! Para continuar de onde paramos, responda à pergunta pendente.\n\n${roteiro[session.etapa]}\n\nPara interromper, escreva Encerrar teste.`,
        );
      } catch (error: any) {
        await db
          .from(table)
          .update({ aviso: error?.message || "Lembrete não confirmado." })
          .eq("id", session.id);
      }
    }
  }
}
