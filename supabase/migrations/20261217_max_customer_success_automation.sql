alter table public.max_whatsapp_piloto
  add column if not exists automacao boolean not null default false,
  add column if not exists telefone_hash text,
  add column if not exists telefone text,
  add column if not exists cliente_nome text,
  add column if not exists lead_id uuid,
  add column if not exists vendedor_id uuid,
  add column if not exists venda_ids jsonb not null default '[]',
  add column if not exists data_base date,
  add column if not exists indicacao_etapa text,
  add column if not exists indicacoes jsonb not null default '[]',
  add column if not exists autorizacao_em timestamptz,
  add column if not exists autorizacao_tipo text;

drop index if exists public.max_piloto_unico;
create unique index if not exists max_whatsapp_piloto_active_phone
  on public.max_whatsapp_piloto (telefone_hash) where ativo and telefone_hash is not null;
create unique index if not exists max_whatsapp_piloto_customer_day
  on public.max_whatsapp_piloto (lead_id, data_base)
  where automacao and lead_id is not null and data_base is not null;
create index if not exists max_whatsapp_piloto_automation_queue
  on public.max_whatsapp_piloto (automacao, ativo, data_base);

create table if not exists public.max_customer_success_indications (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.max_whatsapp_piloto(id) on delete cascade,
  indicated_by_lead_id uuid,
  nome text not null,
  telefone text not null,
  telefone_hash text not null,
  lead_id uuid references public.leads(id) on delete set null,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  vendedor_id uuid,
  status text not null default 'registrada',
  origem text not null default 'Indicacao - Sucesso do Cliente',
  observacao text,
  raw_payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.max_customer_success_indications enable row level security;
revoke all on public.max_customer_success_indications from public, anon, authenticated;
grant select, insert, update on public.max_customer_success_indications to service_role;
create unique index if not exists max_customer_success_indication_phone
  on public.max_customer_success_indications(session_id, telefone_hash);
create index if not exists max_customer_success_indication_lookup
  on public.max_customer_success_indications(telefone_hash, created_at desc);
