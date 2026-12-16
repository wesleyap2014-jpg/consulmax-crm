alter table public.max_whatsapp_piloto add column contatos jsonb not null default '[]';
update public.max_whatsapp_piloto p set contatos=x.hist,campos=p.campos||jsonb_build_object('tentativas',jsonb_array_length(x.hist),'contato_em',x.hist->-1->>'em','responsavel_id',p.operador,'responsavel_nome','MAX','status',case when fase='Concluído' and etapa=21 and (select count(distinct (r->>'etapa')::int) from jsonb_array_elements(p.registros) r where r->>'tipo' in ('resposta','ambos') and (r->>'etapa')::int between 0 and 20)=21 then 'validado' else 'em_validacao' end)
from (select raw_payload->>'pilot_id' as pid,jsonb_agg(jsonb_build_object('id',meta_message_id,'em',created_at,'tipo','Abertura') order by created_at) hist from public.whatsapp_messages where raw_payload->>'template_name'='sucesso_cliente_pos_venda' and raw_payload->>'pilot_id' is not null and direction='outbound' group by 1) x where x.pid=p.id::text and p.ativo=false;
create function public.max_piloto_contato() returns trigger language plpgsql set search_path='' as $$
begin
 if jsonb_array_length(new.contatos)>jsonb_array_length(old.contatos) then
  update public.agenda_eventos set completed_at=now(),completion_notes='Nova tentativa de contato do MAX.' where id=old.retorno_id and user_id=new.operador and completed_at is null and cancelled_at is null and origem='auto' and titulo like 'Follow-up Sucesso do Cliente — [Teste MAX #949]%';
  new.retorno_id:=null;
 end if;
 return new;
end $$;
revoke all on function public.max_piloto_contato() from public,anon,authenticated;
create trigger max_piloto_contato before update of contatos on public.max_whatsapp_piloto for each row execute function public.max_piloto_contato();
create or replace function public.max_piloto_retorno() returns trigger language plpgsql set search_path='' as $$
declare prevista timestamptz:=new.retorno_em; venda uuid; lead uuid; titulo_base text:='Follow-up Sucesso do Cliente — [Teste MAX #949]'; 
begin
 if new.lote_seq>old.lote_seq or (not new.ativo and new.fase in ('Concluído','Interrompido','Bloqueado','Especialista solicitado')) then
 update public.agenda_eventos e set completed_at=now(),completion_notes=case when new.lote_seq>old.lote_seq then 'Conversa retomada no WhatsApp.' else 'Teste encerrado.' end
 where e.user_id=new.operador and e.id in (select p.retorno_id from public.max_whatsapp_piloto p where p.operador=new.operador and p.retorno_id is not null)
 and e.completed_at is null and e.cancelled_at is null and e.origem='auto' and e.titulo like titulo_base||'%';
 new.retorno_id:=null;new.retorno_em:=null;
 elsif new.retorno_em is not null and new.retorno_id is null and jsonb_array_length(new.fila)=0 then
 select v.id,v.lead_id into venda,lead from public.vendas v where v.id=new.venda_id and v.status='encarteirada' and v.cancelada_em is null and v.registro_comercial->>'lote'='15023d55-7f51-410d-985a-b2352089a705';
 if venda is null then new.retorno_em:=null;return new;end if;
 select e.id,e.inicio_at into new.retorno_id,new.retorno_em from public.agenda_eventos e where e.user_id=new.operador and e.titulo like titulo_base||'%' and e.completed_at is null and e.cancelled_at is null and e.origem='auto' order by inicio_at limit 1;
 if new.retorno_id is null then
 new.retorno_em:=prevista;
 update public.agenda_eventos set relacao_id=null,descricao=concat(descricao,' Venda ',venda) where origem='auto' and relacao_id=venda and titulo like titulo_base||'%' and user_id=new.operador and (completed_at is not null or cancelled_at is not null);
 insert into public.agenda_eventos(tipo,titulo,user_id,lead_id,relacao_id,inicio_at,fim_at,origem,descricao)
 values ('contato',titulo_base,new.operador,lead,case when exists(select from public.agenda_eventos where origem='auto' and relacao_id=venda) then null else venda end,new.retorno_em,new.retorno_em+interval '30 minutes','auto',
 concat('Piloto pessoal. Não contatar clientes. ',case when new.etapa<0 then 'Aguardando aceite.' else concat('Pergunta pendente ',new.etapa+1,' de 21.') end,' Tentativa ',jsonb_array_length(new.contatos),'. Teste ',new.id)) returning id into new.retorno_id;
 end if;
 end if;
 return new;
end $$;

