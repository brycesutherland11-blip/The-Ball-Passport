-- The Ball Passport database
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run again: it only creates what is missing and re-applies the rules.

-- ---------- Tables ----------
create table if not exists public.courses (
  id    text primary key,                 -- short id, e.g. 'deerfield'
  name  text not null,
  city  text,
  lat   double precision,                 -- approximate centre of the course
  lon   double precision
);

create table if not exists public.balls (
  code           text primary key check (code ~ '^BP-[0-9]{4}$'),
  name           text check (char_length(name) <= 40),
  owner_name     text check (char_length(owner_name) <= 60),
  owner_message  text check (char_length(owner_message) <= 280),
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists public.finds (
  id          bigint generated always as identity primary key,
  ball_code   text not null references public.balls(code),
  place_type  text not null check (place_type in ('course','simulator','other')),
  course_id   text references public.courses(id),
  place_name  text check (char_length(place_name) <= 80),
  hole        smallint check (hole between 1 and 18),
  lat         double precision check (lat between -90 and 90),
  lon         double precision check (lon between -180 and 180),
  message     text check (char_length(message) <= 280),
  username    text not null check (char_length(btrim(username)) between 2 and 24),
  email       text not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at  timestamptz not null default now()
);
create index if not exists finds_ball_idx on public.finds (ball_code, created_at);
create index if not exists finds_recent_idx on public.finds (created_at desc);

-- Public view of finds: no email, GPS rounded to about 100 m.
create or replace view public.finds_public as
  select id, ball_code, place_type, course_id, place_name, hole,
         round(lat::numeric, 3)::double precision as lat,
         round(lon::numeric, 3)::double precision as lon,
         message, username, created_at
  from public.finds;

-- ---------- Rules (row level security) ----------
alter table public.courses enable row level security;
alter table public.balls   enable row level security;
alter table public.finds   enable row level security;

drop policy if exists "read courses" on public.courses;
create policy "read courses" on public.courses for select to anon, authenticated using (true);

drop policy if exists "read active balls" on public.balls;
create policy "read active balls" on public.balls for select to anon, authenticated using (active);

drop policy if exists "log a find" on public.finds;
create policy "log a find" on public.finds for insert to anon, authenticated
  with check (exists (select 1 from public.balls b where b.code = ball_code and b.active));

-- Visitors can read courses, balls and the public view, and add finds.
-- They can never read the finds table itself (so emails stay private), edit or delete.
grant usage on schema public to anon, authenticated;
revoke all on public.courses, public.balls, public.finds, public.finds_public from anon, authenticated;
grant select on public.courses, public.balls, public.finds_public to anon, authenticated;
grant insert (ball_code, place_type, course_id, place_name, hole, lat, lon, message, username, email)
  on public.finds to anon, authenticated;

-- ---------- Starting data ----------
-- Course locations are approximate. Fix them in Table Editor > courses if a distance looks wrong.
insert into public.courses (id, name, city, lat, lon) values
  ('deerfield',          'Deerfield Golf Club',              'Oakville',    43.4730, -79.7470),
  ('bantys-roost',       'Banty''s Roost Golf Club',         'Brampton',    43.7260, -79.7900),
  ('oakville-executive', 'Oakville Executive Golf Club',     'Oakville',    43.4680, -79.7120),
  ('glen-abbey',         'Glen Abbey Golf Club',             'Oakville',    43.4416, -79.7240),
  ('lionhead',           'Lionhead Golf Club',               'Brampton',    43.6350, -79.7750),
  ('braeben',            'BraeBen Golf Course',              'Mississauga', 43.6180, -79.7110),
  ('lakeview',           'Lakeview Golf Course',             'Mississauga', 43.5780, -79.5510),
  ('mississaugua',       'Mississaugua Golf & Country Club', 'Mississauga', 43.5530, -79.6170)
on conflict (id) do nothing;

-- Twenty pilot balls, BP-0001 to BP-0020. Give them names and messages in Table Editor > balls.
insert into public.balls (code)
  select 'BP-' || lpad(n::text, 4, '0') from generate_series(1, 20) as n
on conflict (code) do nothing;
