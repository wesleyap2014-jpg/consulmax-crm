type Recipient = { to: string } | { recipient: string; recipient_type: "individual" };

const digits = (value: unknown) =>
  typeof value === "string" ? value.replace(/\D/g, "") : "";
const opaque = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(value) ? value : null;

export function inboundIdentity(value: any, message: any, entryId: unknown) {
  const from = digits(message?.from);
  const fromId = opaque(message?.from_user_id);
  const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
  const contact = contacts.find((c: any) =>
    (fromId && opaque(c?.user_id) === fromId) ||
    (from && digits(c?.wa_id) === from)
  );
  const matchedId = opaque(contact?.user_id);
  const wabaId = opaque(entryId);
  return {
    phone: from || digits(contact?.wa_id),
    bsuid: wabaId && (!fromId || !matchedId || fromId === matchedId) ? fromId || matchedId : null,
    wabaId,
    name: typeof contact?.profile?.name === "string" ? contact.profile.name : null,
  };
}

export function whatsappRecipient(phone?: string | null, bsuid?: string | null): Recipient | null {
  const to = digits(phone);
  if (to) return { to };
  const recipient = opaque(bsuid);
  return recipient ? { recipient, recipient_type: "individual" } : null;
}
