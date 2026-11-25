-- ============================================================================
-- CEGAAJANS — ALBÜM & HABER GÖRÜNTÜLENME (BAKAN KİŞİ SAYISI)
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basmanız yeterlidir.
-- Mevcut albüm ve haberlere 0 başlangıç değeri ekler; anonim ziyaretçiler
-- yalnızca güvenli RPC üzerinden +1 artırabilir.
-- ============================================================================

ALTER TABLE public.albums
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.news
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.increment_album_view(p_album_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.albums
  SET view_count = COALESCE(view_count, 0) + 1
  WHERE id::text = p_album_id
    AND COALESCE(status, 'published') <> 'draft';
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_news_view(p_news_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.news
  SET view_count = COALESCE(view_count, 0) + 1
  WHERE id::text = p_news_id
    AND COALESCE(status, 'published') <> 'draft';
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_album_view(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_news_view(text) TO anon, authenticated;
