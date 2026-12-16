create or replace view public.sucesso_negociacoes with (security_invoker=true) as
with base as (
 select id,lead_id,vendedor_id,data_venda,administradora,grupo,cota,numero_proposta,telefone,valor_venda,cancelada_em,encarteirada_em,status,
 coalesce(nullif(registro_comercial->>'lote',''),id::text) as negociacao,
 registro_comercial->>'objetivo' as objetivo,
 (select s->>'code' from jsonb_array_elements(registro_comercial->'simulacoes') s where s->>'id'=registro_comercial->>'referencia' limit 1) as simulacao
 from public.vendas where cancelada_em is null and lead_id is not null and status in ('nova','encarteirada')
), agrupadas as (
 select *,row_number() over w as ordem,
 sum(valor_venda) filter(where status='encarteirada') over w as total,
 count(*) filter(where status='nova') over w as pendentes,
 jsonb_agg(jsonb_build_object('id',id,'grupo',grupo,'cota',cota,'credito',valor_venda,'proposta',numero_proposta,'simulacao',simulacao,'administradora',administradora)) filter(where status='encarteirada') over w as cotas
 from base window w as (partition by lead_id,vendedor_id,negociacao order by (status='encarteirada') desc,encarteirada_em nulls last,id rows between unbounded preceding and unbounded following)
)
select id,lead_id,vendedor_id,data_venda,administradora,grupo,cota,numero_proposta,telefone,total as valor_venda,cancelada_em,negociacao,objetivo,cotas,pendentes
from agrupadas where ordem=1 and status='encarteirada';
revoke all on public.sucesso_negociacoes from public,anon,authenticated;
grant select on public.sucesso_negociacoes to authenticated,service_role;
