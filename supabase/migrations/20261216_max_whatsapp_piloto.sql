create table public.max_whatsapp_piloto (
 id uuid primary key default gen_random_uuid(),
 venda_id uuid not null,
 operador uuid not null,
 criado_em timestamptz not null default now(),
 expira_em timestamptz not null default now()+interval '2 hours',
 ativo boolean not null default true,
 fase text not null,
 codigo text,
 etapa integer not null default -1,
 versao integer not null default 0,
 registros jsonb not null default '[]',
 recebidos jsonb not null default '[]',
 aviso text,
 abertura_id text
);
alter table public.max_whatsapp_piloto enable row level security;
revoke all on table public.max_whatsapp_piloto from public,anon,authenticated;
grant select,insert,update,delete on public.max_whatsapp_piloto to service_role;
create unique index max_piloto_unico on public.max_whatsapp_piloto(ativo) where ativo;
