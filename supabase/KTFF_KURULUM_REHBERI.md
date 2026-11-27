# KTFF Canlı Veri & Yerli W3C Web Push (Kilit Ekranı Bildirim) Kurulum Rehberi

Sitenizin ön yüzü otomatik keşfedilen tüm KTFF ligleri, resmi puan durumları, gol krallığı, detaylı maç olayları ve **%100 yerli W3C Web Push (VAPID)** altyapısıyla iPhone (iOS 16.4+ Ana Ekran PWA) ve Android cihazlara telefon kilitliyken bile anlık bildirim gönderir.

Harici bildirim servisi veya ek API anahtarı gerekmez. Tüm kurulum Supabase panelinizde şu **3 kısa adımdan** oluşur:

---

## Adım 1: Veritabanı & Yerli Web Push Tablolarını Oluşturun (1 Dakika)
1. Supabase Dashboard → **SQL Editor** → **New Query** açın.
2. `supabase/migrations/ktff_live_schema.sql` dosyasının tamamını yapıştırıp **Run** butonuna basın.
3. Ardından yeni bir sorgu açıp `supabase/migrations/20261127_native_web_push.sql` dosyasının tamamını yapıştırıp **Run** butonuna basın.
   - Bu işlem `push_config`, yalnızca sunucunun (`service_role`) görebildiği `private_push_keys` ve cihaz aboneliklerini güvenli tutan `push_subscriptions` tabloları ile RPC fonksiyonlarını oluşturur.

---

## Adım 2: `ktff-sync` Edge Function'ı Güncelleyip Deploy Edin (1 Dakika)
1. Supabase Dashboard → **Edge Functions** → mevcut `ktff-sync` fonksiyonunu açın.
2. `supabase/functions/ktff-sync/index.ts` dosyasının **tamamını** yapıştırıp **Deploy** butonuna basın.
3. İlk çağrıda sunucu kendi P-256 VAPID anahtar çiftini otomatik olarak üretip `private_push_keys` ve `push_config` tablolarına kaydeder (**hiçbir secret girmenize gerek yoktur**).
4. *(Opsiyonel)* Yalnızca `ktff.org` ileride Cloudflare engeli çıkarırsa yedek olarak `BROWSERLESS_API_KEY` ekleyebilirsiniz.

---

## Adım 3: 20 Saniyelik Ücretsiz Canlı Senkronizasyon (pg_cron)
1. Supabase Dashboard → **SQL Editor** → **New Query** açın.
2. `supabase/migrations/20261125_pg_cron_live_20s.sql` dosyasının tamamını yapıştırıp **Run** butonuna basın.
3. İlk kez VAPID anahtarını hemen oluşturmak ve ligleri senkronize etmek için şu adresi bir kez açabilirsiniz:
   ```
   https://vgnwzczkskytuozuducz.supabase.co/functions/v1/ktff-sync?mode=vapid-key
   ```

---

## Kilit Ekranı Testi (iPhone & Android)
1. Web sitesi güncel sürümü yayınlandıktan sonra iPhone'daki **Ana Ekran (CegaAjans)** uygulamasını açın.
2. Canlı Skor Çubuğundaki **Zil** ikonuna basıp **Test Bildirimi Gönder**'e dokunun.
3. Ekrandaki uyarıdan sonra hemen telefonu kilitleyin — **5 saniye içinde** kilit ekranına gerçek Apple APNs bildirimi gelecektir.
