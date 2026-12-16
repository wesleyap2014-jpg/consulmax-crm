update public.max_whatsapp_piloto p
set telefone = regexp_replace(v.telefone, '\\D', '', 'g'),
    telefone_hash = encode(sha256(convert_to(regexp_replace(v.telefone, '\\D', '', 'g'), 'utf8')), 'hex'),
    lead_id = v.lead_id,
    vendedor_id = v.vendedor_id,
    cliente_nome = l.nome
from public.vendas v
left join public.leads l on l.id = v.lead_id
where p.venda_id = v.id and p.telefone_hash is null;
