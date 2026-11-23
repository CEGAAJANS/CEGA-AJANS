-- ============================================================================
-- CEGAAJANS — KTFF CANLI SKOR, LİGLER, PUAN DURUMU, GOL KRALLARI & BİLDİRİM
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basmanız yeterlidir.
-- Tekrar çalıştırmaya (idempotent) tamamen uygundur; mevcut verilerinizi silmez.
-- ============================================================================

-- 1) Mevcut matches tablosunda eksik olabilecek canlı olay / detay sütunlarını güvenceye al
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'matches'
  ) THEN
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS league_slug text;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS minute text;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS is_half_time boolean DEFAULT false;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS half_time_score text;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS stadium text;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS match_url text;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS events jsonb DEFAULT '[]'::jsonb;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS lineups jsonb;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS referees jsonb DEFAULT '[]'::jsonb;
    ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
  END IF;
END $$;

-- 2) Otomatik keşfedilen tüm aktif KTFF ligleri
CREATE TABLE IF NOT EXISTS public.leagues (
  slug text PRIMARY KEY,
  name text NOT NULL,
  short_name text NOT NULL,
  category text DEFAULT 'ktff',
  season text DEFAULT '2026-2027',
  ktff_id text,
  ktff_url text,
  standings_url text,
  top_scorers_url text,
  fixtures_url text,
  display_order integer DEFAULT 100,
  is_active boolean DEFAULT true,
  updated_at timestamptz DEFAULT now()
);

-- 3) Resmi KTFF Puan Durumu tablosu (lig bazlı)
CREATE TABLE IF NOT EXISTS public.standings (
  id text PRIMARY KEY,
  league_slug text NOT NULL,
  league_name text NOT NULL,
  rank integer NOT NULL,
  team text NOT NULL,
  logo_url text,
  played integer NOT NULL DEFAULT 0,
  won integer NOT NULL DEFAULT 0,
  drawn integer NOT NULL DEFAULT 0,
  lost integer NOT NULL DEFAULT 0,
  gf integer NOT NULL DEFAULT 0,
  ga integer NOT NULL DEFAULT 0,
  gd text NOT NULL DEFAULT '0',
  points integer NOT NULL DEFAULT 0,
  zone_color text,
  season text DEFAULT '2026-2027',
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_standings_league_rank
  ON public.standings (league_slug, rank);

-- 4) Resmi KTFF Gol Kralları tablosu (lig bazlı)
CREATE TABLE IF NOT EXISTS public.top_scorers (
  id text PRIMARY KEY,
  league_slug text NOT NULL,
  league_name text NOT NULL,
  rank integer NOT NULL,
  player_name text NOT NULL,
  team_name text NOT NULL,
  team_logo text,
  goals integer NOT NULL DEFAULT 0,
  penalties integer DEFAULT 0,
  matches_played integer,
  season text DEFAULT '2026-2027',
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_top_scorers_league_goals
  ON public.top_scorers (league_slug, goals DESC, rank ASC);

-- 5) Çift bildirim önleme günlüğü (yalnızca Edge Function / service_role erişir)
CREATE TABLE IF NOT EXISTS public.match_notification_logs (
  event_key text PRIMARY KEY,
  match_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb,
  sent_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_match_notif_logs_match
  ON public.match_notification_logs (match_id, sent_at DESC);

-- 6) Anonim & oturumlu okuma izinleri (RLS + SELECT)
ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.top_scorers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_notification_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.leagues TO anon, authenticated;
GRANT SELECT ON public.standings TO anon, authenticated;
GRANT SELECT ON public.top_scorers TO anon, authenticated;
GRANT SELECT ON public.match_notification_logs TO anon, authenticated;

-- Edge Function (service_role) yazma izinleri
GRANT ALL ON public.leagues TO service_role;
GRANT ALL ON public.standings TO service_role;
GRANT ALL ON public.top_scorers TO service_role;
GRANT ALL ON public.match_notification_logs TO service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'matches'
  ) THEN
    GRANT SELECT ON public.matches TO anon, authenticated;
    GRANT ALL ON public.matches TO service_role;
  END IF;
END $$;

DROP POLICY IF EXISTS "Public read leagues" ON public.leagues;
CREATE POLICY "Public read leagues"
  ON public.leagues FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public read standings" ON public.standings;
CREATE POLICY "Public read standings"
  ON public.standings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public read top_scorers" ON public.top_scorers;
CREATE POLICY "Public read top_scorers"
  ON public.top_scorers FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public read match_notification_logs" ON public.match_notification_logs;
CREATE POLICY "Public read match_notification_logs"
  ON public.match_notification_logs FOR SELECT
  TO anon, authenticated
  USING (true);

-- 7) Supabase Realtime yayınına tabloları güvenle ekle
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['matches', 'leagues', 'standings', 'top_scorers', 'match_notification_logs']
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
