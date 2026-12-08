-- =============================================================================
-- Teased status
-- =============================================================================
--
-- Run once in the Supabase SQL Editor after the earlier migrations.

-- 'teased': shown in Displate's promotional material but not announced as a
-- release. Comes before 'announced' (officially coming) in the lifecycle.
-- Teased and announced shards can be wishlisted and favorited but not owned,
-- and the site leaves them out of totals and set progress.
alter type public.catalog_status add value if not exists 'teased' before 'announced';
