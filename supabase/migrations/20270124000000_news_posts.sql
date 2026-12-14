-- News: posts from the site's admins to the community (a welcome, how shards
-- work, new lines, word from Displate).
--
-- Admins write posts on the admin page. A post with no published_at is a
-- draft that only admins can see; once published (and the time has come),
-- everyone can read it. The site builds a page for each published post, so
-- publishing starts a rebuild. Read-only: collectors can't respond.

create table if not exists public.news_posts (
  id           bigint generated always as identity primary key,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title        text not null check (char_length(btrim(title)) between 1 and 140),
  summary      text not null default '' check (char_length(summary) <= 300),
  body         text not null default '' check (char_length(body) <= 40000),
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists news_posts_published_idx on public.news_posts (published_at desc);
create trigger set_updated_at before update on public.news_posts
  for each row execute function public.set_updated_at();

alter table public.news_posts enable row level security;
revoke all on public.news_posts from anon, authenticated;
grant select on public.news_posts to anon, authenticated;
grant insert, update, delete on public.news_posts to authenticated;

create policy "Published news is readable by everyone" on public.news_posts
  for select to anon, authenticated
  using ((published_at is not null and published_at <= now()) or (select public.is_admin()));
create policy "Admins can add news" on public.news_posts
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can edit news" on public.news_posts
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete news" on public.news_posts
  for delete to authenticated using ((select public.is_admin()));
