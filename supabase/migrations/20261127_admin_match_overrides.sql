-- ============================================================================
-- CEGAAJANS — ADMİN PANELİ MANUEL İLK YARI (İY) & MAÇ SONUCU (MS) YÖNETİMİ
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basmanız yeterlidir.
-- Tekrar çalıştırmaya (idempotent) uygundur; aktif KTFF akışını bozmaz.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'matches'
  ) THEN
    ALTER TABLE public.matches
      ADD COLUMN IF NOT EXISTS manual_override boolean NOT NULL DEFAULT false;

    ALTER TABLE public.matches
      ADD COLUMN IF NOT EXISTS manual_override_at timestamptz;

    GRANT UPDATE ON public.matches TO authenticated;

    DROP POLICY IF EXISTS "Admin update matches" ON public.matches;
    CREATE POLICY "Admin update matches"
      ON public.matches FOR UPDATE
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;
