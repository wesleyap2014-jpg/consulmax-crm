alter table public.users
  add column if not exists cadastra_metas boolean not null default false;

comment on column public.users.cadastra_metas is
  'Indica se o vendedor pode usar o painel de planejamento e cadastro de metas.';
