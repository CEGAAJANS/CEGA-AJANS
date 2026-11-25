-- ============================================================================
-- CEGAAJANS — HABER & ALBÜM TASLAK MODU (DRAFT MODE)
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basmanız yeterlidir.
-- Tekrar çalıştırmaya (idempotent) uygundur; mevcut kayıtlar 'published' kalır.
-- ============================================================================

ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';

ALTER TABLE public.news
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';

CREATE INDEX IF NOT EXISTS idx_albums_status_created
  ON public.albums (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_news_status_published
  ON public.news (status, published_at DESC);
