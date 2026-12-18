-- The Ball Passport: let admins edit a find (place, hole, location, username, message).
-- Paste into Supabase > SQL Editor > New query, then press Run. Safe to run more than once.

drop policy if exists "admin edits finds" on public.finds;
create policy "admin edits finds" on public.finds for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant update (place_type, course_id, place_name, hole, lat, lon, message, username)
  on public.finds to authenticated;
