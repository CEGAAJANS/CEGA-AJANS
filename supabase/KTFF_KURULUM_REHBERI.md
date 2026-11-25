# KTFF Canlı Veri & 1 Dakikalık Otomatik Bildirim Kurulum Rehberi

Sitenizin ön yüzü artık otomatik keşfedilen tüm KTFF ligleri, resmi puan durumları, gol krallığı, detaylı maç olayları (goller, sarı/kırmızı kartlar, oyuncu değişiklikleri) ve arka plan bildirim senkronizasyonuyla tam uyumlu çalışır.

Canlı verilerin **7/24 her 1 dakikada bir** `https://ktff.org/` üzerinden çekilip telefonlara OneSignal bildirimi atması ve istemci bildirim durumunun arka planda senkronize kalması için Supabase panelinizde şu **3 kısa adımı** tamamlayın:

---

## Adım 1: Veritabanı Tablolarını Oluşturun / Güncelleyin (1 Dakika)
1. Supabase Dashboard → **SQL Editor** → **New Query** açın.
2. Projede yer alan `supabase/migrations/ktff_live_schema.sql` dosyasının tamamını yapıştırıp **Run** butonuna basın.
3. Bu işlem `leagues`, `standings`, `top_scorers` ve `match_notification_logs` tablolarını oluşturur/günceller, güvenli okuma (RLS) izinlerini açar ve **Supabase Realtime** yayınını aktifleştirir.

---

## Adım 2: `ktff-sync` Edge Function ve OneSignal Anahtarı (2 Dakika)
1. Supabase Dashboard → **Edge Functions** → mevcut `ktff-sync` fonksiyonunu açın (veya yoksa `ktff-sync` adıyla oluşturun).
2. `supabase/functions/ktff-sync/index.ts` içeriğini yapıştırıp **Deploy** edin.
3. **Edge Functions → Secrets** (veya Project Settings → Edge Functions) ekranında şu gizli anahtarı ekleyin:
   - `ONESIGNAL_REST_API_KEY` → OneSignal Dashboard → **Settings → Keys & IDs → REST API Key** değeriniz.
   - *(Opsiyonel)* Yalnızca `ktff.org` ileride Cloudflare engeli çıkarırsa yedek olarak `BROWSERLESS_API_KEY` ekleyebilirsiniz. Normal şartlarda fonksiyon **doğrudan `fetch()` kullanır ve 0 Browserless kredisi harcar**.

---

## Adım 3: 20 Saniyelik Ücretsiz Canlı Senkronizasyon (pg_cron)
1. Supabase Dashboard → **SQL Editor** → **New Query** açın.
2. Projede yer alan `supabase/migrations/20261125_pg_cron_live_20s.sql` dosyasının tamamını yapıştırıp **Run** butonuna basın.
3. Bu sorgu iki işi tamamen ücretsiz olarak Supabase içinde zamanlar:
   - `ktff-live-sync-20s`: Her **20 saniyede bir** `ktff-sync?mode=live` çağırır (canlı veya yaklaşan maç yoksa ~30 ms'de erken çıkar, maç varken yalnızca aktif liglerin canlı skor, gol, kart ve İY/MS bilgilerini ~1 saniyede günceller).
   - `ktff-full-sync-1m`: Her **1 dakikada bir** tüm ligleri, gelecek haftaları ve (yarım saatte bir) puan durumu/gol krallığını senkronize eder.
4. Mevcut **cron-job.org** görevinizi isterseniz yedek olarak açık bırakabilirsiniz veya kapatabilirsiniz (ikisi birlikte çalışsa bile ücretsiz kota içinde kalır).
5. İlk seferde tüm ligleri, puan durumlarını ve gol krallarını hemen çekmek için tarayıcınızdan şu adresi bir kez açabilirsiniz:
   ```
   https://vgnwzczkskytuozuducz.supabase.co/functions/v1/ktff-sync?force=true
   ```

---

## Ücretsiz Kota Özeti
- **Supabase Ücretsiz Paket:** Aylık **500.000** Edge Function çağrısı verir. **20 saniyelik** canlı mod (`129.600`) + **1 dakikalık** tam tarama (`43.200`) = ayda toplam **172.800** çağrı (%34,5 kullanım) → **tamamen ücretsiz ve süresiz yeterlidir**.
- **Sunucu Yükü Optimizasyonu:** Canlı modda yalnızca aktif/yaklaşan maçların ligleri taranır; puan durumu ve gol krallığı yalnızca saat başı (`dk 0`) ve yarım saatte (`dk 30`), geçmiş hafta taraması ise saatte 1 kez (`dk 5`) çalışır.
- **Browserless 1K (1.000 Birim):** Doğrudan `fetch()` sayesinde **0 birim** harcanır. Yalnızca bot koruması devredeyken ve aktif maç saatlerinde yedek kullanıldığı için acil durumda bile 1K birim tüm aya yayılır.
