create table if not exists public.meta_renda_submissions (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.users(id) on delete cascade,
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  ano integer not null check (ano between 2020 and 2100),
  m01 numeric not null default 0 check (m01 >= 0), m02 numeric not null default 0 check (m02 >= 0),
  m03 numeric not null default 0 check (m03 >= 0), m04 numeric not null default 0 check (m04 >= 0),
  m05 numeric not null default 0 check (m05 >= 0), m06 numeric not null default 0 check (m06 >= 0),
  m07 numeric not null default 0 check (m07 >= 0), m08 numeric not null default 0 check (m08 >= 0),
  m09 numeric not null default 0 check (m09 >= 0), m10 numeric not null default 0 check (m10 >= 0),
  m11 numeric not null default 0 check (m11 >= 0), m12 numeric not null default 0 check (m12 >= 0),
  renda_desejada numeric not null check (renda_desejada > 0),
  cenario text not null,
  tabela_comissao text not null,
  comissao_efetiva numeric not null check (comissao_efetiva >= 0),
  status text not null default 'pendente' check (status in ('pendente','aprovada','reprovada')),
  observacao_matriz text,
  revisado_por uuid references public.users(id),
  revisado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists meta_renda_submissions_status_year_idx on public.meta_renda_submissions(status, ano, criado_em desc);
create index if not exists meta_renda_submissions_vendor_idx on public.meta_renda_submissions(vendedor_id, criado_em desc);
alter table public.meta_renda_submissions enable row level security;
drop policy if exists meta_renda_submissions_select on public.meta_renda_submissions;
create policy meta_renda_submissions_select on public.meta_renda_submissions for select to authenticated
using ((select public.is_admin()) or auth_user_id = (select auth.uid()));
drop policy if exists meta_renda_submissions_insert_self on public.meta_renda_submissions;
create policy meta_renda_submissions_insert_self on public.meta_renda_submissions for insert to authenticated
with check (
  auth_user_id = (select auth.uid())
  and vendedor_id = (select u.id from public.users u where u.auth_user_id = (select auth.uid()) and u.is_active is true)
  and status = 'pendente'
  and revisado_por is null
  and revisado_em is null
);
drop policy if exists meta_renda_submissions_update_admin on public.meta_renda_submissions;
create policy meta_renda_submissions_update_admin on public.meta_renda_submissions for update to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists meta_renda_submissions_update_own_pending on public.meta_renda_submissions;
create policy meta_renda_submissions_update_own_pending on public.meta_renda_submissions for update to authenticated
using (auth_user_id=(select auth.uid()) and status='pendente')
with check (auth_user_id=(select auth.uid()) and status='pendente');
grant select, insert, update on public.meta_renda_submissions to authenticated;

create or replace function public.review_meta_renda_submission(
  p_submission_id uuid, p_status text, p_monthly_values numeric[], p_note text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_submission public.meta_renda_submissions%rowtype;
  v_month integer;
begin
  if not (select public.is_admin()) then raise exception 'Somente a matriz pode revisar propostas de metas.'; end if;
  if p_status not in ('aprovada','reprovada') then raise exception 'Status de revisão inválido.'; end if;
  if coalesce(array_length(p_monthly_values, 1), 0) <> 12 then raise exception 'Informe os doze valores mensais.'; end if;
  for v_month in 1..12 loop
    if p_monthly_values[v_month] is null or p_monthly_values[v_month] < 0 then raise exception 'As metas mensais devem ser valores válidos e não negativos.'; end if;
  end loop;
  select * into v_submission from public.meta_renda_submissions where id = p_submission_id for update;
  if not found then raise exception 'Proposta de meta não encontrada.'; end if;
  if v_submission.status <> 'pendente' then raise exception 'Esta proposta já foi revisada.'; end if;
  update public.meta_renda_submissions set
    m01=p_monthly_values[1],m02=p_monthly_values[2],m03=p_monthly_values[3],m04=p_monthly_values[4],
    m05=p_monthly_values[5],m06=p_monthly_values[6],m07=p_monthly_values[7],m08=p_monthly_values[8],
    m09=p_monthly_values[9],m10=p_monthly_values[10],m11=p_monthly_values[11],m12=p_monthly_values[12],
    status=p_status,observacao_matriz=nullif(trim(coalesce(p_note,'')),''),
    revisado_por=(select u.id from public.users u where u.auth_user_id=(select auth.uid()) limit 1),
    revisado_em=now(),atualizado_em=now()
  where id=p_submission_id;
  if p_status = 'aprovada' then
    insert into public.metas_vendedores(vendedor_id,auth_user_id,ano,m01,m02,m03,m04,m05,m06,m07,m08,m09,m10,m11,m12,created_by)
    values (v_submission.vendedor_id,v_submission.auth_user_id,v_submission.ano,
      p_monthly_values[1],p_monthly_values[2],p_monthly_values[3],p_monthly_values[4],p_monthly_values[5],p_monthly_values[6],
      p_monthly_values[7],p_monthly_values[8],p_monthly_values[9],p_monthly_values[10],p_monthly_values[11],p_monthly_values[12],
      (select auth.uid()))
    on conflict (vendedor_id,ano) do update set
      auth_user_id=excluded.auth_user_id,m01=excluded.m01,m02=excluded.m02,m03=excluded.m03,m04=excluded.m04,
      m05=excluded.m05,m06=excluded.m06,m07=excluded.m07,m08=excluded.m08,m09=excluded.m09,m10=excluded.m10,
      m11=excluded.m11,m12=excluded.m12,updated_at=now();
  end if;
end;
$$;
revoke all on function public.review_meta_renda_submission(uuid,text,numeric[],text) from public, anon;
grant execute on function public.review_meta_renda_submission(uuid,text,numeric[],text) to authenticated;
