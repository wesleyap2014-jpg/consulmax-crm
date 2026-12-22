create or replace function public.meta_renda_historico_mensal()
returns table (ano integer, mes integer, quantidade bigint, valor_total numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select extract(year from v.data_venda)::integer,
         extract(month from v.data_venda)::integer,
         count(*)::bigint,
         coalesce(sum(v.valor_venda), 0)::numeric
  from public.vendas v
  where v.data_venda >= date '2025-01-01'
    and v.data_venda < date '2027-01-01'
    and exists (
      select 1 from public.users u
      where u.auth_user_id = (select auth.uid())
        and u.is_active is true
    )
  group by 1, 2
  order by 1, 2
$$;
revoke all on function public.meta_renda_historico_mensal() from public, anon;
grant execute on function public.meta_renda_historico_mensal() to authenticated;
