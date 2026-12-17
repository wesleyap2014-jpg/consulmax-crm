import { createHash } from "node:crypto";

const table = "max_whatsapp_piloto";
const opening = "sucesso_cliente_pos_venda";
const graph = "https://graph.facebook.com/v25.0/";

function phone(value: unknown) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = "55" + digits;
  if (digits.length === 12 && digits.startsWith("55"))
    digits = digits.slice(0, 4) + "9" + digits.slice(4);
  return /^55\d{10,11}$/.test(digits) ? digits : "";
}
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

async function permitted(db: any, value: string) {
  const p = phone(value);
  const short = p.slice(0, 4) + p.slice(5);
  const { data, error } = await db
    .from("whatsapp_opt_outs")
    .select("telefone_digits")
    .in("telefone_digits", [p, short, p.slice(2), short.slice(2)])
    .limit(1);
  return !error && !data?.length;
}

async function meta(path: string, token: string, numberId: string, body?: any) {
  const response = await fetch(graph + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await response.json();
  if (!response.ok)
    throw Error(json?.error?.message || `Meta ${response.status}`);
  return json;
}

async function template(token: string, numberId: string) {
  const waba = process.env.META_WHATSAPP_WABA_ID || process.env.META_WABA_ID;
  if (!waba) throw Error("WABA não configurada.");
  const result = await meta(
    `${waba}/message_templates?name=${opening}&fields=name,status,language,components`,
    token,
    numberId,
  );
  return result.data?.find(
    (item: any) =>
      item.name === opening &&
      item.language === "pt_BR" &&
      item.status === "APPROVED",
  );
}

function parsePayload(raw: string | null | undefined) {
  const value = String(raw || "").trim();
  if (!value) return {};
  try {
    return JSON.parse(value.startsWith("CMX_JSON:") ? value.slice(9) : value);
  } catch {
    return {};
  }
}

function serializePayload(value: any) {
  return `CMX_JSON:${JSON.stringify(value)}`;
}

async function registerAttempt(
  db: any,
  clientId: string,
  vendaIds: string[],
  timestamp: string,
) {
  const current = await db
    .from("clientes")
    .select("observacoes")
    .eq("id", clientId)
    .maybeSingle();
  if (current.error) throw current.error;
  const payload = parsePayload(current.data?.observacoes);
  const map = payload.customer_success_by_venda || {};
  const record = {
    status: "em_validacao",
    tentativas: 1,
    contato_em: timestamp,
    responsavel_nome: "MAX",
    updated_at: timestamp,
  };
  for (const vendaId of vendaIds) {
    const previous = map[vendaId] || {};
    map[vendaId] = {
      ...previous,
      ...record,
      tentativas: Math.max(Number(previous.tentativas || 0), 1),
    };
  }
  payload.customer_success_by_venda = map;
  const updated = await db
    .from("clientes")
    .update({ observacoes: serializePayload(payload) })
    .eq("id", clientId);
  if (updated.error) throw updated.error;
}

async function conversation(db: any, contactId: string, leadId: string) {
  const existing = await db
    .from("whatsapp_conversations")
    .select("id")
    .eq("contact_id", contactId)
    .not("status", "in", "(fechada,finalizado,finalizada,closed)")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing.data?.id) return existing.data.id;
  const created = await db
    .from("whatsapp_conversations")
    .insert({
      contact_id: contactId,
      lead_id: leadId,
      queue: "pos_sucesso",
      stage: "sucesso_cliente",
      status: "bot",
      unread_count: 0,
    })
    .select("id")
    .single();
  if (created.error) throw created.error;
  return created.data.id;
}

async function sendOpening(
  db: any,
  session: any,
  convId: string,
  name: string,
  token: string,
  numberId: string,
  body: string,
) {
  const payload = {
    messaging_product: "whatsapp",
    to: session.telefone,
    type: "template",
    template: {
      name: opening,
      language: { code: "pt_BR" },
      components: [
        {
          type: "body",
          parameters: [
            {
              type: "text",
              parameter_name: "nome_cliente",
              text: name.split(/\s+/)[0] || "cliente",
            },
          ],
        },
      ],
    },
  };
  const result = await meta(`${numberId}/messages`, token, numberId, payload);
  const messageId = result?.messages?.[0]?.id;
  if (!messageId) throw Error("Meta não retornou o ID da mensagem.");
  const logged = await db.from("whatsapp_messages").insert({
    conversation_id: convId,
    direction: "outbound",
    sender_type: "bot",
    message_type: "template",
    body,
    meta_message_id: messageId,
    raw_payload: {
      ...result,
      template_name: opening,
      automation_type: "max_customer_success",
      session_id: session.id,
    },
  });
  if (logged.error) throw logged.error;
  await db
    .from("whatsapp_conversations")
    .update({
      last_message: body,
      last_message_at: new Date().toISOString(),
      status: "bot",
      stage: "sucesso_cliente",
      queue: "pos_sucesso",
    })
    .eq("id", convId);
  return messageId;
}

export async function runCustomerSuccessAutomation(db: any) {
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Porto_Velho",
    hour: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(new Date());
  const hour = Number(clock.find((part) => part.type === "hour")?.value || 0);
  const weekday = clock.find((part) => part.type === "weekday")?.value || "";
  if (hour < 9 || hour >= 17 || weekday === "Sat" || weekday === "Sun")
    return { ok: true, created: 0, reason: "Fora do horário de atendimento." };
  const token = process.env.META_WHATSAPP_TOKEN;
  const numberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !numberId)
    throw Error("WhatsApp da Consulmax não configurado.");
  const approved = await template(token, numberId);
  if (!approved)
    return {
      ok: false,
      reason: "Modelo de abertura ainda não aprovado.",
      created: 0,
    };
  const { data: sales, error } = await db
    .from("vendas")
    .select(
      "id,lead_id,vendedor_id,telefone,encarteirada_em,data_venda,status,cancelada_em",
    )
    .eq("status", "encarteirada")
    .is("cancelada_em", null)
    .gte("encarteirada_em", "2026-08-01")
    .order("encarteirada_em", { ascending: true })
    .limit(500);
  if (error) throw error;
  const leadIds = [
    ...new Set((sales || []).map((row: any) => row.lead_id).filter(Boolean)),
  ];
  const [{ data: leads }, { data: clients }, { data: users }] =
    await Promise.all([
      db.from("leads").select("id,nome,telefone").in("id", leadIds),
      db
        .from("clientes")
        .select("id,lead_id,nome,telefone,observacoes")
        .in("lead_id", leadIds),
      db
        .from("users")
        .select("auth_user_id,nome,is_active")
        .in("auth_user_id", [
          ...new Set(
            (sales || []).map((row: any) => row.vendedor_id).filter(Boolean),
          ),
        ]),
    ]);
  const leadMap = new Map(
    (leads || []).map((row: any) => [String(row.id), row]),
  );
  const clientMap = new Map(
    (clients || []).map((row: any) => [String(row.lead_id), row]),
  );
  const userMap = new Map(
    (users || []).map((row: any) => [String(row.auth_user_id), row]),
  );
  const groups = new Map<string, any>();
  for (const sale of sales || []) {
    const lead = leadMap.get(String(sale.lead_id));
    const client = clientMap.get(String(sale.lead_id));
    const p = phone(client?.telefone || lead?.telefone || sale.telefone);
    if (!p || !lead || !client || !(await permitted(db, p))) continue;
    const day = String(sale.encarteirada_em || sale.data_venda).slice(0, 10);
    const key = `${sale.lead_id}:${day}`;
    const record = parsePayload(client.observacoes)
      ?.customer_success_by_venda?.[sale.id];
    if (
      record &&
      !["pendente", "agendado", "em_validacao"].includes(record.status)
    )
      continue;
    const group = groups.get(key) || {
      lead,
      client,
      phone: p,
      day,
      vendedor_id: sale.vendedor_id,
      venda_ids: [],
      sales: [],
    };
    group.venda_ids.push(sale.id);
    group.sales.push(sale);
    groups.set(key, group);
  }
  let created = 0;
  for (const group of groups.values()) {
    const existing = await db
      .from(table)
      .select("id,ativo,fase")
      .eq("lead_id", group.lead.id)
      .eq("data_base", group.day)
      .maybeSingle();
    if (existing.data?.id) continue;
    const seller = userMap.get(String(group.vendedor_id));
    if (!seller?.is_active) continue;
    const inserted = await db
      .from(table)
      .insert({
        automacao: true,
        operador: group.vendedor_id,
        vendedor_id: group.vendedor_id,
        lead_id: group.lead.id,
        venda_id: group.venda_ids[0],
        venda_ids: group.venda_ids,
        telefone: group.phone,
        telefone_hash: hash(group.phone),
        cliente_nome: group.client.nome || group.lead.nome,
        data_base: group.day,
        fase: "Enviando modelo",
        expira_em: new Date(Date.now() + 48 * 3600000).toISOString(),
      })
      .select("*")
      .single();
    if (inserted.error) continue;
    try {
      const contact = await db
        .from("whatsapp_contacts")
        .upsert(
          {
            wa_id: group.phone,
            telefone: group.phone,
            nome: group.client.nome || group.lead.nome,
            lead_id: group.lead.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "wa_id" },
        )
        .select("id")
        .single();
      const convId = await conversation(db, contact.data.id, group.lead.id);
      const text =
        approved.components
          ?.find((part: any) => part.type === "BODY")
          ?.text?.replace(
            "{{nome_cliente}}",
            group.client.nome || group.lead.nome,
          ) || "Olá! Podemos conversar sobre a sua contratação?";
      const messageId = await sendOpening(
        db,
        inserted.data,
        convId,
        group.client.nome || group.lead.nome,
        token,
        numberId,
        text,
      );
      const sentAt = new Date().toISOString();
      await db
        .from(table)
        .update({
          fase: "Aguardando aceite",
          abertura_id: messageId,
          conversa: convId,
          ultima_em: sentAt,
          contatos: [
            { id: messageId, em: sentAt, tipo: "Abertura", etapa: -1 },
          ],
          campos: {
            status: "em_validacao",
            tentativas: 1,
            contato_em: sentAt,
            responsavel_nome: "MAX",
            updated_at: sentAt,
          },
        })
        .eq("id", inserted.data.id);
      await registerAttempt(db, group.client.id, group.venda_ids, sentAt);
      created += 1;
    } catch (sendError: any) {
      await db
        .from(table)
        .update({
          ativo: false,
          fase: "Falha na abertura",
          aviso: sendError?.message || "Falha ao enviar o modelo.",
        })
        .eq("id", inserted.data.id);
    }
  }
  return { ok: true, created, candidates: groups.size };
}
