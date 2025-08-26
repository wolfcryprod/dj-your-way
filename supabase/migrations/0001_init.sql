-- DJ Your Way initial schema
-- Enable required extensions
create extension if not exists "uuid-ossp";

-- DJs table linked to auth.users
create table if not exists public.djs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  photo_url text,
  website_url text,
  slug text unique not null,
  average_rating numeric(3,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists djs_user_id_uidx on public.djs(user_id);

-- Sessions table
create table if not exists public.sessions (
  id uuid primary key default uuid_generate_v4(),
  dj_id uuid not null references public.djs(id) on delete cascade,
  name text not null,
  photo_url text,
  is_live boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sessions_dj_id_idx on public.sessions(dj_id);

-- Requests table
create table if not exists public.requests (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  guest_name text,
  song_title text,
  song_artist text,
  spotify_track_id text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists requests_session_id_idx on public.requests(session_id);

-- Reviews table
create table if not exists public.reviews (
  id uuid primary key default uuid_generate_v4(),
  dj_id uuid not null references public.djs(id) on delete cascade,
  request_id uuid references public.requests(id) on delete set null,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists reviews_dj_id_idx on public.reviews(dj_id);

-- Updated at trigger
create or replace function public.set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger djs_set_updated_at before update on public.djs
for each row execute function public.set_updated_at();

create trigger sessions_set_updated_at before update on public.sessions
for each row execute function public.set_updated_at();

-- Average rating maintenance
create or replace function public.recalculate_dj_average_rating(p_dj_id uuid)
returns void as $$
begin
  update public.djs d
  set average_rating = coalesce(
    (select round(avg(r.rating)::numeric, 2) from public.reviews r where r.dj_id = p_dj_id),
    0
  )
  where d.id = p_dj_id;
end;
$$ language plpgsql security definer;

create or replace function public.handle_review_change() returns trigger as $$
begin
  perform public.recalculate_dj_average_rating(
    case when tg_op = 'DELETE' then old.dj_id else new.dj_id end
  );
  return coalesce(new, old);
end;
$$ language plpgsql;

create trigger reviews_after_change
after insert or update or delete on public.reviews
for each row execute function public.handle_review_change();

-- RLS
alter table public.djs enable row level security;
alter table public.sessions enable row level security;
alter table public.requests enable row level security;
alter table public.reviews enable row level security;

-- Policies
-- DJs: owner can read/write their profile
create policy if not exists djs_owner_rw on public.djs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Sessions: owners manage, public read live sessions
create policy if not exists sessions_owner_rw on public.sessions
  for all
  using (auth.uid() = (select user_id from public.djs where id = dj_id))
  with check (auth.uid() = (select user_id from public.djs where id = dj_id));

create policy if not exists sessions_live_read on public.sessions
  for select
  using (is_live = true);

-- Requests: public can insert to live sessions, owners can read
create policy if not exists requests_public_insert on public.requests
  for insert
  with check (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_live = true)
  );

create policy if not exists requests_owner_select on public.requests
  for select
  using (
    exists (
      select 1 from public.sessions s
      join public.djs d on d.id = s.dj_id
      where s.id = requests.session_id and d.user_id = auth.uid()
    )
  );

-- Reviews: public can insert, owners can read
create policy if not exists reviews_public_insert on public.reviews
  for insert
  with check (true);

create policy if not exists reviews_owner_select on public.reviews
  for select
  using (dj_id in (select id from public.djs where user_id = auth.uid()));
