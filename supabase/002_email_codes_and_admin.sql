-- The Ball Passport: email confirmation + admin
-- Run this AFTER schema.sql. Paste it into Supabase > SQL Editor > New query and press Run.
-- Safe to run again.
--
-- What it does:
--  * Logging a find now needs a signed-in (email-confirmed) visitor. The find's email
--    is taken from their confirmed sign-in, so nobody can log with someone else's address.
--  * Adds an admins list. People on it can edit balls and courses, add balls,
--    and see or delete finds (emails included) from /admin.
--
-- After running it, add yourself as an admin with (use your own email):
--   insert into public.admins (email) values ('you@example.com');

-- ---------- finds: tie each find to a confirmed email ----------
alter table public.finds add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.finds alter column user_id set default auth.uid();
alter table public.finds alter column email set default (auth.jwt() ->> 'email');

drop policy if exists "log a find" on public.finds;
create policy "log a find" on public.finds for insert to authenticated
  with check (
    exists (select 1 from public.balls b where b.code = ball_code and b.active)
    and user_id = auth.uid()
    and lower(email) = lower(auth.jwt() ->> 'email')
  );

revoke insert on public.finds from anon, authenticated;
grant insert (ball_code, place_type, course_id, place_name, hole, lat, lon, message, username)
  on public.finds to authenticated;

-- ---------- admins ----------
create table if not exists public.admins (
  email text primary key check (email = lower(email))
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;   -- not readable through the API at all

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.email = lower(auth.jwt() ->> 'email'));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- balls
drop policy if exists "admin reads all balls" on public.balls;
create policy "admin reads all balls" on public.balls for select to authenticated using (public.is_admin());
drop policy if exists "admin adds balls" on public.balls;
create policy "admin adds balls" on public.balls for insert to authenticated with check (public.is_admin());
drop policy if exists "admin edits balls" on public.balls;
create policy "admin edits balls" on public.balls for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant insert (code, name, owner_name, owner_message, active) on public.balls to authenticated;
grant update (name, owner_name, owner_message, active) on public.balls to authenticated;

-- courses
drop policy if exists "admin adds courses" on public.courses;
create policy "admin adds courses" on public.courses for insert to authenticated with check (public.is_admin());
drop policy if exists "admin edits courses" on public.courses;
create policy "admin edits courses" on public.courses for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant insert (id, name, city, lat, lon), update (name, city, lat, lon) on public.courses to authenticated;

-- finds (full rows with email, and delete) for admins only
drop policy if exists "admin reads finds" on public.finds;
create policy "admin reads finds" on public.finds for select to authenticated using (public.is_admin());
drop policy if exists "admin deletes finds" on public.finds;
create policy "admin deletes finds" on public.finds for delete to authenticated using (public.is_admin());
grant select, delete on public.finds to authenticated;
