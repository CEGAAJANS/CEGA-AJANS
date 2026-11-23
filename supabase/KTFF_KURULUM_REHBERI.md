# KTFF Canlı Veri & 5 Dakikalık Otomatik Bildirim Kurulum Rehberi

Sitenizin ön yüzü artık otomatik keşfedilen tüm KTFF ligleri, resmi puan durumları, gol krallığı, detaylı maç olayları (goller, sarı/kırmızı kartlar, oyuncu değişiklikleri) ve canlı bildirimlerle tam uyumlu çalışır.

Canlı verilerin **7/24 her 5 dakikada bir** `https://ktff.org/` üzerinden çekilip telefonlara OneSignal bildirimi atması için Supabase panelinizde şu **3 kısa adımı** tamamlayın:

---

## Adım 1: Veritabanı Tablolarını Oluşturun (1 Dakika)
1. Supabase Dashboard → **SQL Editor** → **New Query** açın.
2. Projede yer alan `supabase/migrations/ktff_live_schema.sql` dosyasının tamamını yapıştırıp **Run** butonuna basın.
3. Bu işlem `leagues`, `standings`, `top_scorers` ve `match_notification_logs` tablolarını oluşturur, anonim okuma (RLS) izinlerini verir ve **Supabase Realtime** yayınını açar.

---

## Adım 2: `ktff-sync` Edge Function ve OneSignal Anahtarı (2 Dakika)
1. Supabase Dashboard → **Edge Functions** → mevcut `ktff-sync` fonksiyonunu açın (veya yoksa `ktff-sync` adıyla oluşturun).
2. `supabase/functions/ktff-sync/index.ts` içeriğini yapıştırıp **Deploy** edin.
3. **Edge Functions → Secrets** (veya Project Settings → Edge Functions) ekranında şu gizli anahtarı ekleyin:
   - `ONESIGNAL_REST_API_KEY` → OneSignal Dashboard → **Settings → Keys & IDs → REST API Key** değeriniz.
   - *(Opsiyonel)* Yalnızca `ktff.org` ileride Cloudflare engeli çıkarırsa yedek olarak `BROWSERLESS_API_KEY` ekleyebilirsiniz. Normal şartlarda fonksiyon **doğrudan `fetch()` kullanır ve 0 Browserless kredisi harcar**.

---

## Adım 3: 5 Dakikalık Cron Görevini Doğrulayın (1 Dakika)
1. **cron-job.org** panelinizde görev URL'sini şu şekilde ayarlayın:
   ```
   https://vgnwzczkskytuozuducz.supabase.co/functions/v1/ktff-sync
   ```
2. Çalışma sıklığını **Every 5 minutes** (`*/5 * * * *`) yapın.
3. İlk seferde tüm ligleri, puan durumlarını ve gol krallarını hemen çekmek için tarayıcınızdan şu adresi bir kez açabilirsiniz:
   ```
   https://vgnwzczkskytuozuducz.supabase.co/functions/v1/ktff-sync?force=true
   ```

---

## Ücretsiz Kota Özeti
- **Supabase Ücretsiz Paket:** Aylık **500.000** Edge Function çağrısı verir. 5 dakikalık cron ayda **8.640** çağrı yapar (%1,7 kullanım) → **tamamen ücretsiz ve süresiz yeterlidir**.
- **Browserless 1K (1.000 Birim):** Doğrudan `fetch()` sayesinde **0 birim** harcanır. Yalnızca bot koruması devredeyken ve aktif maç saatlerinde yedek kullanıldığı için acil durumda bile 1K birim tüm aya yayılır.
