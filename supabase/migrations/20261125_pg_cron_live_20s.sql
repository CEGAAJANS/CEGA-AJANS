-- ============================================================================
-- CEGAAJANS — 20 SANİYELİK ÜCRETSİZ KTFF CANLI SKOR & BİLDİRİM CRON'U (pg_cron)
-- Supabase SQL Editor'e yapıştırıp "Run" butonuna basmanız yeterlidir.
-- Tamamen idempotent'tir; tekrar çalıştırılabilir, mevcut verileri etkilemez.
-- ============================================================================

-- 1) Supabase pg_cron ve pg_net eklentilerini aktifleştir
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2) Aynı isimde eski zamanlanmış görev varsa temizle
DO $$
DECLARE
  existing_job_id BIGINT;
BEGIN
  SELECT jobid INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'ktff-live-sync-20s'
  LIMIT 1;

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;

  SELECT jobid INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'ktff-full-sync-1m'
  LIMIT 1;

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;

  SELECT jobid INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'ktff-full-sync-20m'
  LIMIT 1;

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;
END $$;

-- 3) Her 20 saniyede bir SADECE 4 canlı organizasyon (AKSA Süper Lig, AKSA 1. Lig, Kıbrıs Kupası, KTFF Süper Kupa) için hafif canlı skor kontrolü (?mode=live)
--    Canlı/yaklaşan maç yoksa ~30 ms içinde erken çıkar; maç varsa ~1 sn'de skor/gol/kart/İY/MS günceller.
SELECT cron.schedule(
  'ktff-live-sync-20s',
  '20 seconds',
  $$
  SELECT net.http_post(
    url := 'https://vgnwzczkskytuozuducz.supabase.co/functions/v1/ktff-sync?mode=live',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);

-- 4) Her 20 dakikada bir tüm diğer ligler + 48 saatlik sonradan girilen maç detayları + puan durumu + gol krallığı senkronizasyonu
SELECT cron.schedule(
  'ktff-full-sync-20m',
  '*/20 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://vgnwzczkskytuozuducz.supabase.co/functions/v1/ktff-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $$
);

