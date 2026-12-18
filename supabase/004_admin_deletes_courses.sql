-- The Ball Passport: let admins delete a course from the admin page.
-- Paste into Supabase > SQL Editor > New query, then press Run. Safe to run more than once.
-- A course that already has finds logged at it cannot be deleted (the finds point to it).

drop policy if exists "admin deletes courses" on public.courses;
create policy "admin deletes courses" on public.courses for delete to authenticated
  using (public.is_admin());

grant delete on public.courses to authenticated;
