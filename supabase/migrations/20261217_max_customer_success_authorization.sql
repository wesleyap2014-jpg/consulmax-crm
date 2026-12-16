alter table public.max_whatsapp_piloto
  add column if not exists autorizacao_em timestamptz,
  add column if not exists autorizacao_tipo text;
