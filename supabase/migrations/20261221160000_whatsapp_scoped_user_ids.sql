-- Apply before deploying the BSUID-compatible handlers. Existing phone records are unchanged.
alter table public.whatsapp_contacts
  alter column wa_id drop not null,
  alter column telefone drop not null,
  add column if not exists meta_waba_id text,
  add column if not exists meta_bsuid text,
  add column if not exists meta_bsuid_opted_out boolean not null default false;

create unique index if not exists whatsapp_contacts_scoped_bsuid_key
  on public.whatsapp_contacts (meta_waba_id, meta_bsuid);
