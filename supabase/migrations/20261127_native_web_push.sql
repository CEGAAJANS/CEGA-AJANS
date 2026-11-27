-- ============================================================================
-- CEGAAJANS — 100% YERLİ W3C WEB PUSH (VAPID) BİLDİRİM ALTYAPISI
-- iOS 16.4+ Ana Ekran PWA (Apple APNs) + Android Chrome (FCM) + Masaüstü
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basın (tamamen idempotenttir).
-- ============================================================================

-- 1) İstemcilerin yalnızca VAPID Public Key okuyabileceği genel ayar tablosu
CREATE TABLE IF NOT EXISTS public.push_config (
  id text PRIMARY KEY,
  vapid_public_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.push_config ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.push_config TO anon, authenticated;
GRANT ALL ON TABLE public.push_config TO service_role;

DROP POLICY IF EXISTS "Public read push_config" ON public.push_config;
CREATE POLICY "Public read push_config"
  ON public.push_config FOR SELECT
  TO anon, authenticated
  USING (true);

-- 2) VAPID Private Key yalnızca Edge Function (service_role) tarafından erişilir
CREATE TABLE IF NOT EXISTS public.private_push_keys (
  id text PRIMARY KEY,
  vapid_public_key text NOT NULL,
  vapid_private_jwk jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.private_push_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.private_push_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.private_push_keys TO service_role;

-- 3) Cihaz Push abonelikleri (doğrudan tablo okuma/yazma istemcilere kapalıdır; RPC kullanılır)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  endpoint text PRIMARY KEY,
  p256dh text NOT NULL,
  auth text NOT NULL,
  all_matches boolean NOT NULL DEFAULT false,
  favorite_team text,
  match_ids text[] NOT NULL DEFAULT '{}'::text[],
  lang text NOT NULL DEFAULT 'tr',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subs_all_matches
  ON public.push_subscriptions (all_matches)
  WHERE all_matches = true;

CREATE INDEX IF NOT EXISTS idx_push_subs_favorite_team
  ON public.push_subscriptions (favorite_team)
  WHERE favorite_team IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_push_subs_match_ids
  ON public.push_subscriptions USING GIN (match_ids);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;

-- 4) Güvenli abonelik kayıt/güncelleme RPC'si
CREATE OR REPLACE FUNCTION public.upsert_web_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_all_matches boolean DEFAULT false,
  p_favorite_team text DEFAULT NULL,
  p_match_ids text[] DEFAULT '{}'::text[],
  p_lang text DEFAULT 'tr'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_endpoint text;
  v_p256dh text;
  v_auth text;
  v_fav_team text;
  v_lang text;
  v_match_ids text[];
BEGIN
  v_endpoint := btrim(coalesce(p_endpoint, ''));
  v_p256dh := btrim(coalesce(p_p256dh, ''));
  v_auth := btrim(coalesce(p_auth, ''));

  IF v_endpoint !~ '^https://[A-Za-z0-9]' OR char_length(v_endpoint) > 2048 THEN
    RAISE EXCEPTION 'Invalid push subscription endpoint';
  END IF;

  IF char_length(v_p256dh) < 16 OR char_length(v_p256dh) > 512 THEN
    RAISE EXCEPTION 'Invalid p256dh key';
  END IF;

  IF char_length(v_auth) < 8 OR char_length(v_auth) > 256 THEN
    RAISE EXCEPTION 'Invalid auth secret';
  END IF;

  v_fav_team := NULLIF(left(btrim(coalesce(p_favorite_team, '')), 120), '');
  v_lang := CASE WHEN lower(btrim(coalesce(p_lang, 'tr'))) = 'en' THEN 'en' ELSE 'tr' END;

  SELECT coalesce(array_agg(DISTINCT left(btrim(x), 64)), '{}'::text[])
  INTO v_match_ids
  FROM (
    SELECT unnest(coalesce(p_match_ids, '{}'::text[])) AS x
    LIMIT 200
  ) s
  WHERE btrim(x) <> '';

  INSERT INTO public.push_subscriptions (
    endpoint,
    p256dh,
    auth,
    all_matches,
    favorite_team,
    match_ids,
    lang,
    created_at,
    updated_at
  )
  VALUES (
    v_endpoint,
    v_p256dh,
    v_auth,
    coalesce(p_all_matches, false),
    v_fav_team,
    coalesce(v_match_ids, '{}'::text[]),
    v_lang,
    now(),
    now()
  )
  ON CONFLICT (endpoint) DO UPDATE SET
    p256dh = EXCLUDED.p256dh,
    auth = EXCLUDED.auth,
    all_matches = EXCLUDED.all_matches,
    favorite_team = EXCLUDED.favorite_team,
    match_ids = EXCLUDED.match_ids,
    lang = EXCLUDED.lang,
    updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'matchCount', coalesce(array_length(v_match_ids, 1), 0),
    'allMatches', coalesce(p_all_matches, false),
    'favoriteTeam', v_fav_team
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_web_push_subscription(text, text, text, boolean, text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_web_push_subscription(text, text, text, boolean, text, text[], text) TO anon, authenticated, service_role;

-- 5) Güvenli abonelik silme RPC'si
CREATE OR REPLACE FUNCTION public.delete_web_push_subscription(
  p_endpoint text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_endpoint text;
BEGIN
  v_endpoint := btrim(coalesce(p_endpoint, ''));
  IF v_endpoint !~ '^https://' OR char_length(v_endpoint) > 2048 THEN
    RETURN false;
  END IF;

  DELETE FROM public.push_subscriptions
  WHERE endpoint = v_endpoint;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_web_push_subscription(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_web_push_subscription(text) TO anon, authenticated, service_role;
