alter table public.vendas
  add column registro_comercial jsonb,
  add column conferencia_contrato jsonb,
  add constraint vendas_registro_simulacoes check (registro_comercial is null or
    coalesce(jsonb_array_length(registro_comercial->'simulacoes'),0)>0);
