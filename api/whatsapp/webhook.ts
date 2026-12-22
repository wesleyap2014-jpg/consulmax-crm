import { inboundIdentity, whatsappRecipient } from "./_identity.js";
import {waitUntil} from "@vercel/functions";
import { inboundPilot } from "../../server/maxPilot.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL!;
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const VERIFY_TOKEN =
  process.env.META_WHATSAPP_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN!;
const META_TOKEN = process.env.META_WHATSAPP_TOKEN || "";
const MEDIA_BUCKET = process.env.WHATSAPP_MEDIA_BUCKET || "whatsapp-media";
const GRAPH_BASE = "https://graph.facebook.com/v25.0";

const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE);

function onlyDigits(value?: string | null) {
  return String(value || "").replace(/\D/g, "");
}

function brPhoneVariants(value?: string | null) {
  const digits = onlyDigits(value);
  const set = new Set<string>();
  if (!digits) return [];
  set.add(digits);
  if (digits.startsWith("55")) {
    const local = digits.slice(2);
    set.add(local);
    if (local.length === 11 && local[2] === "9") {
      const withoutNine = local.slice(0, 2) + local.slice(3);
      set.add(withoutNine);
      set.add("55" + withoutNine);
    }
    if (local.length === 10) {
      const withNine = local.slice(0, 2) + "9" + local.slice(2);
      set.add(withNine);
      set.add("55" + withNine);
    }
  } else {
    set.add("55" + digits);
    if (digits.length === 11 && digits[2] === "9") {
      const withoutNine = digits.slice(0, 2) + digits.slice(3);
      set.add(withoutNine);
      set.add("55" + withoutNine);
    }
    if (digits.length === 10) {
      const withNine = digits.slice(0, 2) + "9" + digits.slice(2);
      set.add(withNine);
      set.add("55" + withNine);
    }
  }
  return Array.from(set).filter(Boolean);
}

async function findWhatsAppContactByAliases(phone: string) {
  const variants = brPhoneVariants(phone);
  if (!variants.length) return null;
  const byWa = await supabaseAdmin
    .from("whatsapp_contacts")
    .select("id,lead_id,wa_id,telefone,nome,meta_waba_id,meta_bsuid")
    .in("wa_id", variants)
    .order("updated_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!byWa.error && byWa.data?.id) return byWa.data;
  const byTel = await supabaseAdmin
    .from("whatsapp_contacts")
    .select("id,lead_id,wa_id,telefone,nome,meta_waba_id,meta_bsuid")
    .in("telefone", variants)
    .order("updated_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!byTel.error && byTel.data?.id) return byTel.data;
  return null;
}

function normalizeText(value?: string | null) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function extractMessageBody(message: any) {
  return (
    message?.text?.body ||
    message?.button?.text ||
    message?.interactive?.button_reply?.title ||
    message?.interactive?.list_reply?.title ||
    message?.image?.caption ||
    message?.document?.caption ||
    message?.video?.caption ||
    message?.audio?.caption ||
    ""
  );
}


/** Resumo legível para a lista de conversas, inclusive eventos sem texto (ex.: contatos). */
function extractConversationPreview(message: any, body: string, mediaId: string | null) {
  if (body?.trim()) return body;
  const type = String(message?.type || "text").toLowerCase();

  if (type === "contacts" || type === "contact") {
    const contacts = Array.isArray(message?.contacts) ? message.contacts : [];
    const names = contacts.slice(0, 2).map((contact: any) =>
      String(contact?.name?.formatted_name || contact?.name?.first_name || contact?.phones?.[0]?.phone || "Contato")
    );
    return "Contato compartilhado" + (names.length ? ": " + names.join(", ") : "") + (contacts.length > 2 ? " e outros" : "");
  }
  if (type === "location" || type === "live_location")
    return "Localização compartilhada" + (message?.location?.name ? ": " + message.location.name : "");
  if (type === "reaction")
    return message?.reaction?.emoji ? "Reagiu com " + message.reaction.emoji : "Reação removida";
  if (type === "image") return "Imagem recebida";
  if (type === "video") return "Vídeo recebido";
  if (type === "audio" || type === "voice") return "Áudio recebido";
  if (type === "document") return "Documento recebido";
  if (type === "sticker") return "Figurinha recebida";
  if (type === "button") return "Botão selecionado";
  if (type === "interactive") return "Resposta interativa";
  if (type === "order") return "Pedido compartilhado";
  if (type === "call") return "Ligação do WhatsApp";
  if (type === "system") return "Aviso do WhatsApp";
  if (type === "unsupported") return "Mensagem não suportada pela API do WhatsApp";
  return mediaId ? "Mídia recebida" : "Mensagem do WhatsApp (" + type + ")";
}

function extractMediaId(message: any) {
  return (
    message?.image?.id ||
    message?.audio?.id ||
    message?.video?.id ||
    message?.document?.id ||
    message?.sticker?.id ||
    null
  );
}
function extractMimeType(message: any) {
  return (
    message?.image?.mime_type ||
    message?.audio?.mime_type ||
    message?.video?.mime_type ||
    message?.document?.mime_type ||
    message?.sticker?.mime_type ||
    null
  );
}
function extractFileName(message: any, mediaId?: string | null) {
  return message?.document?.filename || `${mediaId || "media"}`;
}

function extensionFromMime(mime?: string | null, type?: string | null) {
  const clean = String(mime || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const map: Record<string, string> = {
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/amr": "amr",
    "video/mp4": "mp4",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };
  if (map[clean]) return map[clean];
  const messageType = String(type || "").toLowerCase();
  if (messageType === "audio") return "ogg";
  if (messageType === "video") return "mp4";
  if (messageType === "image") return "jpg";
  if (messageType === "sticker") return "webp";
  if (messageType === "document") return "bin";
  return "bin";
}

function isRatingResponse(body?: string | null) {
  const raw = String(body || "").trim();
  const digits = onlyDigits(raw);
  return (
    !!digits && digits.length === 1 && /[1-5]/.test(digits) && raw.length <= 20
  );
}
function ratingValue(body?: string | null) {
  const digits = onlyDigits(body);
  return digits.length === 1 ? digits : null;
}
function isRecentClosedConversation(value?: string | null) {
  if (!value) return true;
  const closedAt = new Date(value).getTime();
  if (Number.isNaN(closedAt)) return true;
  return (Date.now() - closedAt) / (1000 * 60 * 60 * 24) <= 7;
}

function isOptOutMessage(body?: string | null) {
  const text = normalizeText(body);
  if (!text) return false;
  const exact = new Set([
    "sair",
    "parar",
    "cancelar",
    "descadastrar",
    "descadastro",
    "stop",
    "unsubscribe",
    "nao quero",
    "nao receber",
    "remover",
  ]);
  if (exact.has(text)) return true;
  return (
    /\b(sair|parar|cancelar|descadastrar|descadastro|stop|unsubscribe|remover)\b/i.test(
      text,
    ) ||
    text.includes("nao quero receber") ||
    text.includes("não quero receber") ||
    text.includes("nao me envie") ||
    text.includes("não me envie")
  );
}

function isOptInMessage(body?: string | null) {
  const text = normalizeText(body);
  return (
    !!text &&
    [
      "voltar",
      "receber",
      "ativar",
      "quero receber",
      "sim quero receber",
      "permitir",
    ].includes(text)
  );
}
function extractCallId(call: any) {
  return (
    call?.id || call?.call_id || call?.meta_call_id || call?.call?.id || null
  );
}
function extractCallStatus(call: any) {
  return String(
    call?.event || call?.status || call?.type || call?.state || "received",
  ).toLowerCase();
}
function extractCallPhone(value: any, call: any) {
  return onlyDigits(
    call?.from ||
      call?.to ||
      call?.caller ||
      call?.callee ||
      call?.customer?.wa_id ||
      call?.contact?.wa_id ||
      value?.contacts?.[0]?.wa_id ||
      value?.contacts?.[0]?.input ||
      "",
  );
}

const MESSAGE_STATUS_RANK: Record<string, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

async function handleMessageStatus(statusEvent: any) {
  const metaMessageId = statusEvent?.id || null;
  const nextStatus = String(statusEvent?.status || "").toLowerCase();
  if (!metaMessageId || !MESSAGE_STATUS_RANK[nextStatus]) return;

  const { data: message, error } = await supabaseAdmin
    .from("whatsapp_messages")
    .select("id,raw_payload")
    .eq("meta_message_id", metaMessageId)
    .maybeSingle();

  if (error) {
    console.error("WHATSAPP_STATUS_LOOKUP_ERROR", error);
    return;
  }
  if (!message?.id) {
    console.warn("WHATSAPP_STATUS_MESSAGE_NOT_FOUND", {
      metaMessageId,
      nextStatus,
    });
    return;
  }

  const currentStatus = String(
    message.raw_payload?.meta_status || "sent",
  ).toLowerCase();
  if (currentStatus === "failed" && nextStatus !== "failed") return;

  if (
    nextStatus !== "failed" &&
    MESSAGE_STATUS_RANK[nextStatus] < (MESSAGE_STATUS_RANK[currentStatus] || 0)
  )
    return;

  const statusAt = statusEvent?.timestamp
    ? new Date(Number(statusEvent.timestamp) * 1000).toISOString()
    : new Date().toISOString();
  const history = Array.isArray(message.raw_payload?.meta_status_history)
    ? message.raw_payload.meta_status_history
    : [];
  const historyEntry = { status: nextStatus, at: statusAt };
  const nextHistory = [
    ...history.filter((item: any) => item?.status !== nextStatus),
    historyEntry,
  ].slice(-8);
  const metaError =
    nextStatus === "failed"
      ? statusEvent?.errors?.[0] || { message: "Falha informada pela Meta." }
      : null;

  const { error: updateError } = await supabaseAdmin
    .from("whatsapp_messages")
    .update({
      raw_payload: {
        ...(message.raw_payload || {}),
        meta_status: nextStatus,
        meta_status_at: statusAt,
        meta_status_history: nextHistory,
        meta_status_event: statusEvent,
        meta_error: metaError,
      },
    })
    .eq("id", message.id);

  if (updateError) console.error("WHATSAPP_STATUS_UPDATE_ERROR", updateError);
}

async function resolveReplyMetadata(message: any) {
  const replyToMetaMessageId = message?.context?.id || null;
  if (!replyToMetaMessageId) return null;

  const { data } = await supabaseAdmin
    .from("whatsapp_messages")
    .select("id,body,message_type")
    .eq("meta_message_id", replyToMetaMessageId)
    .maybeSingle();

  return {
    meta_message_id: replyToMetaMessageId,
    message_id: data?.id || null,
    body: data?.body || null,
    message_type: data?.message_type || null,
  };
}

async function ensureMediaBucket() {
  try {
    const { error } = await supabaseAdmin.storage.createBucket(MEDIA_BUCKET, {
      public: false,
      fileSizeLimit: 50 * 1024 * 1024,
    });
    if (
      error &&
      !String(error.message || "")
        .toLowerCase()
        .includes("already exists")
    )
      console.warn("WHATSAPP_MEDIA_BUCKET_CREATE_WARN", error);
  } catch (error) {
    console.warn("WHATSAPP_MEDIA_BUCKET_CREATE_IGNORED", error);
  }
}

async function sendPlainText(params: {
  phoneNumberId: string | null;
  to: string;
  bsuid?: string | null;
  body: string;
  conversationId?: string | null;
  senderType?: string;
}) {
  const {
    phoneNumberId,
    to,
    bsuid,
    body,
    conversationId,
    senderType = "bot",
  } = params;
  const target = whatsappRecipient(to, bsuid);
  if (!META_TOKEN || !phoneNumberId || !target) return null;
  try {
    const response = await fetch(`${GRAPH_BASE}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${META_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        ...target,
        type: "text",
        text: { preview_url: false, body },
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      console.error("WHATSAPP_SEND_PLAIN_TEXT_ERROR", data);
      return null;
    }
    if (conversationId) {
      await supabaseAdmin.from("whatsapp_messages").insert({
        conversation_id: conversationId,
        direction: "outbound",
        sender_type: senderType,
        user_id: null,
        message_type: "text",
        body,
        meta_message_id: data?.messages?.[0]?.id || null,
        raw_payload: data,
      });
      await supabaseAdmin
        .from("whatsapp_conversations")
        .update({
          last_message: body,
          last_message_at: new Date().toISOString(),
          unread_count: 0,
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId);
    }
    return data;
  } catch (error) {
    console.error("WHATSAPP_SEND_PLAIN_TEXT_EXCEPTION", error);
    return null;
  }
}

async function registerOptOut(params: {
  telefoneDigits: string;
  nome?: string | null;
  body?: string | null;
  source?: string;
}) {
  const phone = onlyDigits(params.telefoneDigits);
  if (!phone) return;
  const { error } = await supabaseAdmin.from("whatsapp_opt_outs").upsert(
    {
      telefone_digits: phone,
      nome: params.nome || null,
      reason: params.body || "Opt-out via WhatsApp",
      source: params.source || "whatsapp_inbound",
      opted_out_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "telefone_digits" },
  );
  if (error) console.error("WHATSAPP_OPT_OUT_UPSERT_ERROR", error);
}
async function removeOptOut(params: { telefoneDigits: string }) {
  const phone = onlyDigits(params.telefoneDigits);
  if (!phone) return;
  const { error } = await supabaseAdmin
    .from("whatsapp_opt_outs")
    .delete()
    .eq("telefone_digits", phone);
  if (error) console.error("WHATSAPP_OPT_OUT_DELETE_ERROR", error);
}

async function downloadAndStoreMedia(params: {
  mediaId: string | null;
  messageType: string;
  mimeType: string | null;
  conversationId: string;
  metaMessageId: string | null;
  originalFileName?: string | null;
}) {
  const {
    mediaId,
    messageType,
    conversationId,
    metaMessageId,
    originalFileName,
  } = params;
  if (!META_TOKEN || !mediaId) return null;
  try {
    const metaInfoResponse = await fetch(`${GRAPH_BASE}/${mediaId}`, {
      headers: { Authorization: `Bearer ${META_TOKEN}` },
    });
    const metaInfo = await metaInfoResponse.json();
    if (!metaInfoResponse.ok || !metaInfo?.url) {
      console.error("WHATSAPP_MEDIA_INFO_ERROR", metaInfo);
      return null;
    }
    const mediaResponse = await fetch(metaInfo.url, {
      headers: { Authorization: `Bearer ${META_TOKEN}` },
    });
    if (!mediaResponse.ok) {
      console.error("WHATSAPP_MEDIA_DOWNLOAD_ERROR", {
        status: mediaResponse.status,
        statusText: mediaResponse.statusText,
      });
      return null;
    }
    await ensureMediaBucket();
    const mimeType =
      metaInfo?.mime_type ||
      params.mimeType ||
      mediaResponse.headers.get("content-type") ||
      "application/octet-stream";
    const extension = extensionFromMime(mimeType, messageType);
    const safeBaseName = String(originalFileName || metaMessageId || mediaId)
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .slice(0, 80);
    const storagePath = `${conversationId}/${Date.now()}-${safeBaseName}.${extension}`;
    const arrayBuffer = await mediaResponse.arrayBuffer();
    const { error: uploadError } = await supabaseAdmin.storage
      .from(MEDIA_BUCKET)
      .upload(storagePath, Buffer.from(arrayBuffer), {
        contentType: mimeType,
        upsert: true,
      });
    if (uploadError) {
      console.error("WHATSAPP_MEDIA_UPLOAD_ERROR", uploadError);
      return null;
    }
    return {
      bucket: MEDIA_BUCKET,
      storage_path: storagePath,
      mime_type: mimeType,
      file_size: metaInfo?.file_size || arrayBuffer.byteLength,
      sha256: metaInfo?.sha256 || null,
      media_id: mediaId,
      original_file_name: originalFileName || null,
    };
  } catch (error) {
    console.error("WHATSAPP_MEDIA_STORE_ERROR", error);
    return null;
  }
}

async function upsertAccount(
  phoneNumberId?: string | null,
  displayPhoneNumber?: string | null,
) {
  if (!phoneNumberId) return null;
  const { data, error } = await supabaseAdmin
    .from("whatsapp_accounts")
    .upsert(
      {
        phone_number_id: phoneNumberId,
        display_phone_number: displayPhoneNumber || null,
        status: "active",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "phone_number_id" },
    )
    .select("id")
    .single();
  if (error) {
    console.error("WHATSAPP_ACCOUNT_UPSERT_ERROR", error);
    return null;
  }
  return data?.id ?? null;
}

async function sendEvaluationThanks(params: {
  conversationId: string;
  phoneNumberId: string | null;
  to: string;
  bsuid?: string | null;
  rating: string | null;
}) {
  const body = params.rating
    ? `Obrigado pela sua avaliação ${params.rating}/5! 😊\n\nA Consulmax agradece seu retorno. Ele nos ajuda a melhorar cada vez mais o nosso atendimento.`
    : "Obrigado pela sua avaliação! 😊\n\nA Consulmax agradece seu retorno. Ele nos ajuda a melhorar cada vez mais o nosso atendimento.";
  await sendPlainText({
    phoneNumberId: params.phoneNumberId,
    to: params.to,
    bsuid: params.bsuid,
    body,
    conversationId: params.conversationId,
    senderType: "bot",
  });
  await supabaseAdmin
    .from("whatsapp_conversations")
    .update({
      last_message: body,
      last_message_at: new Date().toISOString(),
      unread_count: 0,
      status: "fechada",
      stage: "finalizado",
      queue: "finalizado",
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.conversationId);
}

async function findActiveConversation(contactId: string, accountId?: string | null) {
  let query = supabaseAdmin
    .from("whatsapp_conversations")
    .select(
      "id, unread_count, status, stage, queue, closed_at, last_message_at, created_at",
    )
    .eq("contact_id", contactId);
  if (accountId) query = query.eq("account_id", accountId);
  const { data, error } = await query
    .not("status", "in", "(fechada,finalizado)")
    .not("stage", "in", "(finalizado)")
    .not("queue", "in", "(finalizado,fechado_ganho,fechado_perdido)")
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("WHATSAPP_CONVERSATION_FIND_ERROR", error);
    return null;
  }
  return data;
}

async function findRecentlyClosedConversationForRating(contactId: string, accountId?: string | null) {
  let query = supabaseAdmin
    .from("whatsapp_conversations")
    .select(
      "id, unread_count, status, stage, queue, closed_at, last_message_at, created_at",
    )
    .eq("contact_id", contactId);
  if (accountId) query = query.eq("account_id", accountId);
  const { data, error } = await query
    .or(
      "status.eq.fechada,status.eq.finalizado,stage.eq.finalizado,queue.eq.finalizado",
    )
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("WHATSAPP_CLOSED_CONVERSATION_FIND_ERROR", error);
    return null;
  }
  if (!data?.id) return null;
  const refDate = data.closed_at || data.last_message_at;
  if (!isRecentClosedConversation(refDate)) return null;
  return data;
}

async function handleSingleInboundMessage(
  payload: any,
  value: any,
  message: any,
  entryId: unknown,
) {
  const phoneNumberId = value?.metadata?.phone_number_id || null;
  const displayPhoneNumber = value?.metadata?.display_phone_number || null;
  const accountId = await upsertAccount(phoneNumberId, displayPhoneNumber);
  const { phone: waId, bsuid, wabaId, name: nome } = inboundIdentity(value, message, entryId);
  if (!message || (!waId && (!bsuid || !accountId))) return;

  const messageType = message?.type || "text";
  const body = extractMessageBody(message);
  const metaMessageId = message?.id || null;
  const inboundAt = new Date().toISOString();
  const isRating = isRatingResponse(body);
  const mediaId = extractMediaId(message);
  const mediaMimeType = extractMimeType(message);
  const conversationPreview = extractConversationPreview(message, body, mediaId);
  const optOut = isOptOutMessage(body);
  const optIn = isOptInMessage(body);

  console.log("WHATSAPP_INBOUND_MESSAGE", {
    waId,
    nome,
    messageType,
    bodyPreview: body?.slice?.(0, 80),
    metaMessageId,
    isRating,
    optOut,
    optIn,
    hasMedia: !!mediaId,
  });

  const aliasResult = bsuid
    ? await supabaseAdmin.from("whatsapp_contacts")
        .select("id, lead_id, nome, telefone, meta_bsuid_opted_out")
        .eq("meta_waba_id", wabaId).eq("meta_bsuid", bsuid).maybeSingle()
    : null;
  if (aliasResult?.error) throw aliasResult.error;
  const alias = aliasResult?.data;
  const phoneContact = waId ? await findWhatsAppContactByAliases(waId) : null;
  // When both pre-existing records are distinct, keep their histories separate.
  // Prefer the known phone contact for phone traffic while retaining the ID-only thread.
  const existingContact = phoneContact || alias;
  const phoneHasOtherAlias = !!phoneContact?.meta_bsuid &&
    (phoneContact.meta_bsuid !== bsuid || phoneContact.meta_waba_id !== wabaId);
  const bindAlias = !!bsuid && !phoneHasOtherAlias && (!alias || alias.id === existingContact?.id);
  const identity = bindAlias ? { meta_waba_id: wabaId, meta_bsuid: bsuid } : {};
  const enrichPhone = waId && alias && !phoneContact
    ? { wa_id: waId, telefone: waId }
    : {};
  const contactColumns = "id, lead_id";
  const contactResult = existingContact?.id
    ? await supabaseAdmin.from("whatsapp_contacts")
        .update({ ...identity, ...enrichPhone, nome: existingContact.nome || nome, updated_at: inboundAt })
        .eq("id", existingContact.id).select(contactColumns).single()
    : await supabaseAdmin.from("whatsapp_contacts").upsert(
        { ...identity, wa_id: waId || null, telefone: waId || null, nome, updated_at: inboundAt },
        { onConflict: waId ? "wa_id" : "meta_waba_id,meta_bsuid" },
      ).select(contactColumns).single();

  if (waId && alias?.meta_bsuid_opted_out && !optIn) {
    await registerOptOut({ telefoneDigits: waId, nome, source: "whatsapp_inbound" });
  }

  const contact = contactResult.data;
  const contactError = contactResult.error;
  if (contactError || !contact?.id) {
    console.error("WHATSAPP_CONTACT_UPSERT_ERROR", contactError);
    return;
  }

  const scopedAccountId = waId ? null : accountId;
  let conversation = await findActiveConversation(contact.id, scopedAccountId);
  let handledAsClosedRating = false;
  if (!conversation?.id && isRating) {
    const closedConversation = await findRecentlyClosedConversationForRating(
      contact.id,
      scopedAccountId,
    );
    if (closedConversation?.id) {
      conversation = closedConversation;
      handledAsClosedRating = true;
    }
  }

  if (!conversation?.id) {
    const { data: createdConversation, error: createConversationError } =
      await supabaseAdmin
        .from("whatsapp_conversations")
        .insert({
          account_id: accountId,
          contact_id: contact.id,
          lead_id: contact.lead_id,
          status: "bot",
          stage: "com_novo",
          queue: "com_novo",
          last_message: conversationPreview,
          last_message_at: inboundAt,
          unread_count: 1,
        })
        .select(
          "id, unread_count, status, stage, queue, closed_at, last_message_at, created_at",
        )
        .single();
    if (createConversationError || !createdConversation?.id) {
      console.error(
        "WHATSAPP_CONVERSATION_CREATE_ERROR",
        createConversationError,
      );
      return;
    }
    conversation = createdConversation;
  } else {
    const updatePayload = handledAsClosedRating
      ? {
          last_message: `Avaliação recebida: ${ratingValue(body) || body}`,
          last_message_at: inboundAt,
          unread_count: 0,
          status: "fechada",
          stage: "finalizado",
          queue: "finalizado",
          updated_at: inboundAt,
        }
      : {
          last_message: conversationPreview,
          last_message_at: inboundAt,
          unread_count:
            optOut || optIn
              ? conversation.unread_count || 0
              : (conversation.unread_count || 0) + 1,
          updated_at: inboundAt,
        };
    const { error: updateConversationError } = await supabaseAdmin
      .from("whatsapp_conversations")
      .update(updatePayload)
      .eq("id", conversation.id);
    if (updateConversationError)
      console.error(
        "WHATSAPP_CONVERSATION_UPDATE_ERROR",
        updateConversationError,
      );
  }

  const storedMedia = mediaId
    ? await downloadAndStoreMedia({
        mediaId,
        messageType,
        mimeType: mediaMimeType,
        conversationId: conversation.id,
        metaMessageId,
        originalFileName: extractFileName(message, mediaId),
      })
    : null;
  const replyMetadata = await resolveReplyMetadata(message);
  const rawPayloadWithMedia = {
    ...payload,
    ...(storedMedia ? { _consulmax_media: storedMedia } : {}),
    ...(replyMetadata ? { _reply_to: replyMetadata } : {}),
  };
  const messagePayload = {
    conversation_id: conversation.id,
    direction: "inbound",
    sender_type: handledAsClosedRating
      ? "avaliacao"
      : optOut
        ? "opt_out"
        : optIn
          ? "opt_in"
          : "cliente",
    message_type: messageType,
    body,
    media_id: mediaId,
    media_mime_type: storedMedia?.mime_type || mediaMimeType,
    meta_message_id: metaMessageId,
    raw_payload: rawPayloadWithMedia,
  };
  const { error: messageError } = metaMessageId
    ? await supabaseAdmin
        .from("whatsapp_messages")
        .upsert(messagePayload, { onConflict: "meta_message_id" })
    : await supabaseAdmin.from("whatsapp_messages").insert(messagePayload);
  if (messageError) {
    console.error("WHATSAPP_MESSAGE_INSERT_ERROR", messageError);
    return;
  }

  if (waId && await inboundPilot(supabaseAdmin,message,phoneNumberId,body,conversation.id,optOut,storedMedia,waitUntil)) return;
  if (handledAsClosedRating) {
    await sendEvaluationThanks({
      conversationId: conversation.id,
      phoneNumberId,
      to: waId,
      bsuid: waId ? null : bsuid,
      rating: ratingValue(body),
    });
    console.log("WHATSAPP_RATING_RECEIVED", {
      conversationId: conversation.id,
      waId,
      rating: ratingValue(body),
    });
    return;
  }
  if (optOut || optIn) {
    const aliasContactId = alias?.id || (bindAlias || (!bsuid && phoneContact?.meta_bsuid) ? contact.id : null);
    if (aliasContactId) {
      const { error } = await supabaseAdmin.from("whatsapp_contacts")
        .update({ meta_bsuid_opted_out: optOut }).eq("id", aliasContactId);
      if (error) throw error;
    }
  }
  const optedPhone = waId || alias?.telefone || "";
  if (optOut) {
    await registerOptOut({
      telefoneDigits: optedPhone,
      nome,
      body,
      source: "whatsapp_inbound",
    });
    await sendPlainText({
      phoneNumberId,
      to: waId,
      bsuid: waId ? null : bsuid,
      conversationId: conversation.id,
      senderType: "bot",
      body: "Pronto, você foi descadastrado da nossa lista de mensagens. Se quiser voltar a receber mensagens futuramente, responda VOLTAR.",
    });
    console.log("WHATSAPP_OPT_OUT_REGISTERED", {
      waId,
      conversationId: conversation.id,
    });
    return;
  }
  if (optIn) {
    await removeOptOut({ telefoneDigits: optedPhone });
    await sendPlainText({
      phoneNumberId,
      to: waId,
      bsuid: waId ? null : bsuid,
      conversationId: conversation.id,
      senderType: "bot",
      body: "Combinado! Você voltou a receber mensagens da Consulmax.",
    });
    console.log("WHATSAPP_OPT_IN_REGISTERED", {
      waId,
      conversationId: conversation.id,
    });
    return;
  }

  const { error: sessionError } = await supabaseAdmin
    .from("whatsapp_bot_sessions")
    .upsert(
      {
        conversation_id: conversation.id,
        current_step: "inicio",
        updated_at: inboundAt,
      },
      { onConflict: "conversation_id" },
    );
  if (sessionError)
    console.error("WHATSAPP_BOT_SESSION_UPSERT_ERROR", sessionError);
}

async function handleSingleCallEvent(payload: any, value: any, call: any) {
  const now = new Date().toISOString();
  const phoneNumberId = value?.metadata?.phone_number_id || null;
  const displayPhoneNumber = value?.metadata?.display_phone_number || null;
  await upsertAccount(phoneNumberId, displayPhoneNumber);
  const waId = extractCallPhone(value, call);
  const metaCallId = extractCallId(call);
  const status = extractCallStatus(call);
  const direction =
    call?.from || call?.caller || call?.customer ? "inbound" : "outbound";
  console.log("WHATSAPP_CALL_EVENT", {
    waId,
    metaCallId,
    status,
    direction,
    keys: Object.keys(call || {}),
  });
  const { error: insertCallError } = await supabaseAdmin
    .from("whatsapp_calls")
    .insert({
      phone: waId || null,
      wa_id: waId || null,
      direction,
      status,
      raw_payload: {
        payload,
        value,
        call,
        meta_call_id: metaCallId,
        provider: "meta_whatsapp_calling_api",
      },
    });
  if (insertCallError)
    console.error("WHATSAPP_CALL_INSERT_ERROR", insertCallError);
}

async function handleInboundWebhook(payload: any) {
  const entries = payload?.entry || [];
  for (const entry of entries) {
    const changes = entry?.changes || [];
    for (const change of changes) {
      const value = change?.value || {};
      console.log("WHATSAPP_WEBHOOK_RAW_CHANGE", {
        field: change?.field,
        valueKeys: Object.keys(value || {}),
        hasCalls: Array.isArray(value?.calls),
        callsLength: Array.isArray(value?.calls) ? value.calls.length : 0,
        hasStatuses: Array.isArray(value?.statuses),
        hasMessages: Array.isArray(value?.messages),
      });
      if (Array.isArray(value?.statuses) && value.statuses.length > 0) {
        console.log("WHATSAPP_STATUS_EVENT", value.statuses);
        for (const statusEvent of value.statuses)
          await handleMessageStatus(statusEvent);
      }
      const calls = value?.calls || value?.call_events || [];
      if (Array.isArray(calls) && calls.length > 0)
        for (const call of calls)
          await handleSingleCallEvent(payload, value, call);
      const messages = value?.messages || [];
      if (!Array.isArray(messages) || messages.length === 0) {
        console.log("WHATSAPP_WEBHOOK_WITHOUT_MESSAGES", {
          field: change?.field,
          hasStatuses: Array.isArray(value?.statuses),
          hasCalls: Array.isArray(value?.calls),
          callsLength: Array.isArray(value?.calls) ? value.calls.length : 0,
          keys: Object.keys(value || {}),
        });
        continue;
      }
      for (const message of messages)
        await handleSingleInboundMessage(payload, value, message, entry?.id);
    }
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "GET") {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (mode === "subscribe" && token === VERIFY_TOKEN)
      return res.status(200).send(challenge);
    return res.status(403).send("Verification failed");
  }
  if (req.method === "POST") {
    try {
      await handleInboundWebhook(req.body);
      return res.status(200).json({ ok: true });
    } catch (error: any) {
      console.error("WHATSAPP_WEBHOOK_ERROR", error);
      return res.status(500).json({
        ok: false,
        error: error?.message || "Erro ao processar webhook.",
      });
    }
  }
  return res.status(405).json({ error: "Method not allowed" });
}

