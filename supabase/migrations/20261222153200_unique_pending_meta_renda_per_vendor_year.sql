create unique index if not exists meta_renda_pending_vendor_year_ux
  on public.meta_renda_submissions(vendedor_id, ano)
  where status = 'pendente';
