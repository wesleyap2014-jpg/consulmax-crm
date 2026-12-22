drop policy if exists meta_renda_submissions_update_own_pending on public.meta_renda_submissions;
create policy meta_renda_submissions_update_own_pending on public.meta_renda_submissions for update to authenticated
using (auth_user_id=(select auth.uid()) and status='pendente')
with check (auth_user_id=(select auth.uid()) and status='pendente');
