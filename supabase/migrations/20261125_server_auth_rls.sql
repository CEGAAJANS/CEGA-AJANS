-- ============================================================================
-- CEGAAJANS — GERÇEK SUNUCU YETKİLENDİRMESİ (SUPABASE AUTH + RLS + ADMIN ALLOWLIST)
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basmanız yeterlidir.
-- Tekrar çalıştırmaya (idempotent) tamamen uygundur; mevcut verilerinizi silmez.
-- ============================================================================

-- 1) Yetkili yönetici e-posta tablosu (yalnızca kendi kaydını okuyabilir)
CREATE TABLE IF NOT EXISTS public.admin_users (
  email TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_lower_email
  ON public.admin_users (lower(email));

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_users FROM anon, authenticated;
GRANT SELECT ON public.admin_users TO authenticated;
GRANT ALL ON public.admin_users TO service_role;

DROP POLICY IF EXISTS "Admin can read own record" ON public.admin_users;
CREATE POLICY "Admin can read own record"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Yetkili yönetici hesaplarını ekle (yeni yönetici eklemek için bu bloğu çoğaltabilirsiniz)
INSERT INTO public.admin_users (email, role)
SELECT 'tandogangarip99@gmail.com', 'super_admin'
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_users WHERE lower(email) = 'tandogangarip99@gmail.com'
);

INSERT INTO public.admin_users (email, role)
SELECT 'cegarip@gmail.com', 'super_admin'
WHERE NOT EXISTS (
  SELECT 1 FROM public.admin_users WHERE lower(email) = 'cegarip@gmail.com'
);

-- 2) Sunucu tarafı yönetici doğrulama fonksiyonu
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND auth.role() = 'authenticated'
    AND coalesce(auth.jwt() ->> 'email', '') <> ''
    AND EXISTS (
      SELECT 1
      FROM public.admin_users u
      WHERE lower(u.email) = lower(auth.jwt() ->> 'email')
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

-- 3) albums, news ve photos tablolarındaki eski açık politikaları temizle ve sıkı RLS uygula
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('albums', 'news', 'photos')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

ALTER TABLE public.albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.albums FROM anon, authenticated;
REVOKE ALL ON public.news FROM anon, authenticated;
REVOKE ALL ON public.photos FROM anon, authenticated;

GRANT SELECT ON public.albums, public.news, public.photos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.albums, public.news, public.photos TO authenticated;
GRANT ALL ON public.albums, public.news, public.photos TO service_role;

-- ALBUMS RLS
CREATE POLICY "Public read published albums or admin all"
  ON public.albums FOR SELECT
  TO anon, authenticated
  USING (COALESCE(status, 'published') <> 'draft' OR public.is_admin());

CREATE POLICY "Admin insert albums"
  ON public.albums FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin update albums"
  ON public.albums FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin delete albums"
  ON public.albums FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- NEWS RLS
CREATE POLICY "Public read published news or admin all"
  ON public.news FOR SELECT
  TO anon, authenticated
  USING (COALESCE(status, 'published') <> 'draft' OR public.is_admin());

CREATE POLICY "Admin insert news"
  ON public.news FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin update news"
  ON public.news FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin delete news"
  ON public.news FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- PHOTOS RLS
CREATE POLICY "Public read photos of published albums or admin all"
  ON public.photos FOR SELECT
  TO anon, authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.albums a
      WHERE a.id = album_id
        AND COALESCE(a.status, 'published') <> 'draft'
    )
  );

CREATE POLICY "Admin insert photos"
  ON public.photos FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin update photos"
  ON public.photos FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin delete photos"
  ON public.photos FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4) matches tablosunun da yalnızca okunabilir (yazmanın sadece service_role'de) olmasını güvenceye al
DO $$
DECLARE
  pol RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'matches'
  ) THEN
    FOR pol IN
      SELECT schemaname, tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'matches'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
    END LOOP;

    ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.matches FROM anon, authenticated;
    GRANT SELECT ON public.matches TO anon, authenticated;
    GRANT ALL ON public.matches TO service_role;

    CREATE POLICY "Public read matches"
      ON public.matches FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END $$;
