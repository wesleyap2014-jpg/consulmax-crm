drop policy if exists commission_config_active_read on public.commission_config_tables;
create policy commission_config_active_read
on public.commission_config_tables for select
to authenticated
using (is_active is true);

drop policy if exists commission_config_seller_split_read on public.commission_config_splits;
create policy commission_config_seller_split_read
on public.commission_config_splits for select
to authenticated
using (
  exists (
    select 1
    from public.users u
    where u.auth_user_id = (select auth.uid())
      and u.is_active is true
      and u.unit_id = commission_config_splits.unit_id
      and (commission_config_splits.seller_id = u.id or commission_config_splits.seller_id is null)
  )
);

drop policy if exists commission_config_tax_read on public.commission_config_settings;
create policy commission_config_tax_read
on public.commission_config_settings for select
to authenticated
using (true);
