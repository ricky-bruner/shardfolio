-- =============================================================================
-- Set ideas: tighten column rights
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after 20261216000000_set_ideas.sql.
--
-- Supabase grants anon and authenticated every right on new tables by
-- default, so the column limits in the set ideas migration had no effect:
-- an author could un-hide an idea a moderator hid, or change published_at.
-- Take everything back, then grant only what the site uses. Row-level
-- security still decides which rows each user can touch.

revoke all on public.design_refs, public.set_ideas, public.set_idea_slots,
  public.set_idea_likes, public.set_idea_reports, public.set_idea_cards
  from anon, authenticated;

grant select on public.design_refs, public.set_ideas, public.set_idea_slots,
  public.set_idea_cards to anon, authenticated;

-- Admins can correct a cached design; the edge function writes new ones.
grant update (name, artist_name, artist_nick, image_url) on public.design_refs to authenticated;

-- Not hidden (admins use set_idea_hidden) or published_at (set by trigger).
grant insert (author_id, title, theme, drop_type_id, status) on public.set_ideas to authenticated;
grant update (title, theme, drop_type_id, status) on public.set_ideas to authenticated;
grant delete on public.set_ideas to authenticated;

grant insert, update, delete on public.set_idea_slots to authenticated;
grant select, insert, delete on public.set_idea_likes to authenticated;
grant select, insert, delete on public.set_idea_reports to authenticated;
