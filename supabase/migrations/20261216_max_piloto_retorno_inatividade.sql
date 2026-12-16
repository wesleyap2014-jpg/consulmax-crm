alter table public.max_whatsapp_piloto add column retorno_em timestamptz, add column retorno_id uuid;
create function public.max_piloto_retorno() returns trigger language plpgsql set search_path='' as $$
declare prevista timestamptz:=new.retorno_em; venda uuid; lead uuid; titulo_base text:='Follow-up Sucesso do Cliente — [Teste MAX #949]'; 
begin
 if new.lote_seq>old.lote_seq or (not new.ativo and new.fase in ('Concluído','Interrompido','Bloqueado','Especialista solicitado')) then
 update public.agenda_eventos e set completed_at=now(),completion_notes=case when new.lote_seq>old.lote_seq then 'Conversa retomada no WhatsApp.' else 'Teste encerrado.' end
 where e.user_id=new.operador and e.id in (select p.retorno_id from public.max_whatsapp_piloto p where p.operador=new.operador and p.retorno_id is not null)
 and e.completed_at is null and e.cancelled_at is null and e.origem='auto' and e.titulo like titulo_base||'%';
 new.retorno_id:=null;new.retorno_em:=null;
 elsif new.retorno_em is not null and old.retorno_id is null and jsonb_array_length(new.fila)=0 then
 select v.id,v.lead_id into venda,lead from public.vendas v where v.id=new.venda_id and v.status='encarteirada' and v.cancelada_em is null and v.registro_comercial->>'lote'='15023d55-7f51-410d-985a-b2352089a705';
 if venda is null then new.retorno_em:=null;return new;end if;
 select e.id,e.inicio_at into new.retorno_id,new.retorno_em from public.agenda_eventos e where e.user_id=new.operador and e.titulo like titulo_base||'%' and e.completed_at is null and e.cancelled_at is null and e.origem='auto' order by inicio_at limit 1;
 if new.retorno_id is null then
 new.retorno_em:=prevista;
 insert into public.agenda_eventos(tipo,titulo,user_id,lead_id,relacao_id,inicio_at,fim_at,origem,descricao)
 values ('contato',titulo_base,new.operador,lead,venda,new.retorno_em,new.retorno_em+interval '30 minutes','auto',
 concat('Piloto pessoal. Não contatar clientes. ',case when new.etapa<0 then 'Aguardando aceite.' else concat('Pergunta pendente ',new.etapa+1,' de 21.') end,' Teste ',new.id)) returning id into new.retorno_id;
 end if;
 end if;
 return new;
end $$;
revoke all on function public.max_piloto_retorno() from public,anon,authenticated;
create trigger max_piloto_retorno before update of retorno_em,lote_seq,ativo on public.max_whatsapp_piloto for each row execute function public.max_piloto_retorno();
alter table public.max_whatsapp_piloto add column campos jsonb not null default '{}';
