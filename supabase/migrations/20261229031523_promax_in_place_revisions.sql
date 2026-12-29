alter table public.sim_simulations
  add column if not exists promax_revision integer not null default 0,
  add column if not exists promax_revised_at timestamptz;

create table if not exists public.promax_simulation_revision_history (
  simulation_code integer not null,
  revision integer not null,
  previous_data jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  primary key (simulation_code, revision)
);
alter table public.promax_simulation_revision_history enable row level security;
revoke all on public.promax_simulation_revision_history from anon, authenticated;

create or replace function public.promax_record_simulation_revision()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if new.promax_revision is distinct from old.promax_revision then
    if new.promax_revision <> old.promax_revision + 1 then
      raise exception 'Revisão inválida';
    end if;
    insert into public.promax_simulation_revision_history
      (simulation_code, revision, previous_data, changed_by)
      values (old.code, old.promax_revision, to_jsonb(old), auth.uid());
    new.promax_revised_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.promax_record_simulation_revision() from public, anon, authenticated;
drop trigger if exists promax_record_simulation_revision on public.sim_simulations;
create trigger promax_record_simulation_revision before update on public.sim_simulations
for each row execute function public.promax_record_simulation_revision();

alter table public.promax_decision_notifications
  add column if not exists revision_key text not null default '0';
alter table public.promax_decision_notifications
  drop constraint if exists promax_decision_notifications_share_id_scope_key_decision_key;
create unique index if not exists promax_decision_revision_unique
  on public.promax_decision_notifications (share_id, scope_key, decision, revision_key);
