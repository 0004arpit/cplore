create table public.telegram_links (
  user_id   uuid primary key references public.profiles(id) on delete cascade,
  chat_id   bigint not null unique,
  linked_at timestamptz not null default now()
);
alter table public.telegram_links enable row level security;
grant select on public.telegram_links to authenticated;       -- so the UI can show "linked"
create policy telegram_links_select on public.telegram_links for select to authenticated
  using (user_id = (select auth.uid()));
-- writes: server only (webhook route).

-- One-time link tokens, stored HASHED; one outstanding token per user.
create table public.telegram_link_tokens (
  token_hash text primary key,
  user_id    uuid not null unique references public.profiles(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.telegram_link_tokens enable row level security;   -- server only

-- Revision-aware dedup: a rescheduled contest alerts again.
create table public.notifications_sent (
  user_id          uuid not null references public.profiles(id) on delete cascade,
  contest_id       text not null,
  kind             text not null check (kind in ('digest','one_hour')),
  contest_revision int  not null default 0,
  sent_at          timestamptz not null default now(),
  primary key (user_id, contest_id, kind, contest_revision)
);
alter table public.notifications_sent enable row level security;     -- server only
