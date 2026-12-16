alter table public.max_whatsapp_piloto
 add column fila jsonb not null default '[]',
 add column lote_seq bigint not null default 0,
 add column processar_em timestamptz,
 add column ultima_em timestamptz,
 add column conversa uuid,
 add column destino text,
 add column lembrado_em timestamptz,
 add column relatorio jsonb,
 add column auditoria text,
 add column tentativas int not null default 0,
 add column revisar_em timestamptz,
 add column atividades jsonb not null default '[]';
create function public.max_piloto_fragmento(sessao uuid, parte jsonb) returns boolean
language plpgsql set search_path='' as $$
begin
 update public.max_whatsapp_piloto set
 fila=fila||jsonb_build_array(parte), lote_seq=lote_seq+1,
 processar_em=clock_timestamp()+interval '4 seconds',
 ultima_em=greatest(ultima_em,(parte->>'time')::timestamptz),
 expira_em=greatest(expira_em,(parte->>'time')::timestamptz+interval '48 hours'),
 destino=parte->>'from', conversa=(parte->>'conversation')::uuid, lembrado_em=null
 where id=sessao and ativo and expira_em>now() and jsonb_array_length(fila)<40
 and not (recebidos ? (parte->>'id')) and not fila @> jsonb_build_array(jsonb_build_object('id',parte->>'id'));
 return found;
end $$;
revoke all on function public.max_piloto_fragmento(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.max_piloto_fragmento(uuid,jsonb) to service_role;

create function public.max_piloto_pendencias() returns trigger language plpgsql set search_path='' as $$
declare r jsonb; motivo text; tarefa uuid; inicio timestamptz;
begin
 if jsonb_array_length(new.registros)<=jsonb_array_length(old.registros) then return new; end if;
 r:=new.registros->-1;
 if r->>'tipo' in ('duvida','ambos') then motivo:='Retorno do especialista';
 elsif r->>'etapa'='13' and lower(trim(r->>'texto')) ~ '^(n[aã]o([ !.,]*$| (sei|lembro|tenho|me|fa[cç]o|fui|conhe[cç]o|recordo|recebi|informaram))|sei n[aã]o|desconhe[cç]o|esqueci|nem ideia|nunca soube|sem ideia|tenho d[uú]vida)' then motivo:='Confirmar vencimento';
 elsif r->>'etapa'='17' and lower(trim(r->>'texto')) ~ '^(sim|fui|me senti|houve)' then motivo:='Revisar pressão comercial';
 elsif r->>'etapa'='8' and lower(trim(r->>'texto')) ~ '^(sim|foi([ !.,]*$| garantid)|garantiu)' then motivo:='Revisar relato de garantia';
 elsif r->>'etapa' in ('6','9','10','11','12','16','18') and lower(trim(r->>'texto')) ~ '^n[aã]o([ !.,]|$)' then motivo:='Esclarecer informação da contratação';
 end if;
 if motivo is not null then
 inicio:=date_trunc('minute',now())+interval '30 minutes';
 insert into public.agenda_eventos(tipo,titulo,user_id,inicio_at,fim_at,origem,descricao)
 values ('contato','[Teste MAX #949] '||motivo,new.operador,inicio,inicio+interval '15 minutes','auto',
 concat('Piloto pessoal. Não contatar clientes. ',r->>'pergunta',E'\nResposta: ',r->>'texto',E'\nTeste: ',new.id)) returning id into tarefa;
 new.atividades:=new.atividades||jsonb_build_array(jsonb_build_object('id',tarefa,'titulo',motivo,'inicio',inicio));
 end if;
 return new;
end $$;
revoke all on function public.max_piloto_pendencias() from public,anon,authenticated;
create trigger max_piloto_agenda before update of registros on public.max_whatsapp_piloto for each row execute function public.max_piloto_pendencias();
alter table public.max_whatsapp_piloto add column reabertura_em timestamptz;
