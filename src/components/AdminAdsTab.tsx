import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Megaphone,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import type { AdSlot } from '../types';
import { INITIAL_AD_SLOTS } from '../data/studioStore';
import {
  MISSING_SITE_SETTINGS_PREFIX,
  mergeAdSlotsWithDefaults,
  saveAdSlotsInSupabase,
} from '../data/supabaseCms';
import { deleteR2Keys, extractR2KeyFromUrl, uploadSingleFileToR2 } from '../lib/r2Client';
import { processAdBannerForR2 } from '../utils/watermark';

interface AdminAdsTabProps {
  adSlots: AdSlot[];
  onAdSlotsUpdated: (slots: AdSlot[]) => void;
  onNotify: (msg: string) => void;
}

const SITE_SETTINGS_ADS_SQL = `CREATE TABLE IF NOT EXISTS public.site_settings (
  id TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.site_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.site_settings TO authenticated;
DROP POLICY IF EXISTS "Public read site_settings" ON public.site_settings;
CREATE POLICY "Public read site_settings" ON public.site_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin write site_settings" ON public.site_settings;
CREATE POLICY "Admin write site_settings" ON public.site_settings FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());`;

function isValidHttpUrl(raw?: string): boolean {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const AdminAdsTab: React.FC<AdminAdsTabProps> = ({
  adSlots,
  onAdSlotsUpdated,
  onNotify,
}) => {
  const [draftSlots, setDraftSlots] = useState<AdSlot[]>(() => mergeAdSlotsWithDefaults(adSlots));
  const [dirtySlotIds, setDirtySlotIds] = useState<Record<string, boolean>>({});
  const [uploadingSlotId, setUploadingSlotId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [savingSlotId, setSavingSlotId] = useState<string | null>(null);
  const [adsError, setAdsError] = useState('');
  const [adsSuccess, setAdsSuccess] = useState('');
  const [adsSqlNotice, setAdsSqlNotice] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const hasUnsavedChanges = Object.values(dirtySlotIds).some(Boolean);

  useEffect(() => {
    if (!hasUnsavedChanges) {
      setDraftSlots(mergeAdSlotsWithDefaults(adSlots));
    }
  }, [adSlots, hasUnsavedChanges]);

  const updateSlotField = (slotId: string, patch: Partial<AdSlot>) => {
    setDraftSlots((prev) =>
      prev.map((slot) => (slot.id === slotId ? { ...slot, ...patch } : slot))
    );
    setDirtySlotIds((prev) => ({ ...prev, [slotId]: true }));
    setAdsError('');
    setAdsSuccess('');
  };

  const persistSlots = async (
    nextSlots: AdSlot[],
    successText: string,
    targetSlotId?: string
  ): Promise<boolean> => {
    for (const s of nextSlots) {
      if (!isValidHttpUrl(s.linkUrl)) {
        setAdsError(
          `"${s.name}" için geçerli bir URL girin (https://... şeklinde olmalı) veya boş bırakın.`
        );
        return false;
      }
    }

    if (targetSlotId) {
      setSavingSlotId(targetSlotId);
    } else {
      setSavingAll(true);
    }
    setAdsError('');
    setAdsSuccess('');

    try {
      const saved = await saveAdSlotsInSupabase(nextSlots);
      setDraftSlots(saved);
      setDirtySlotIds({});
      setAdsSqlNotice(false);
      onAdSlotsUpdated(saved);
      setAdsSuccess(successText);
      onNotify(successText);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reklam ayarları kaydedilemedi.';
      if (msg.startsWith(MISSING_SITE_SETTINGS_PREFIX)) {
        setAdsSqlNotice(true);
        setAdsError(msg.slice(MISSING_SITE_SETTINGS_PREFIX.length).trim());
      } else {
        setAdsError(msg);
      }
      return false;
    } finally {
      setSavingSlotId(null);
      setSavingAll(false);
    }
  };

  const handleUploadBannerImage = async (slot: AdSlot, file: File | undefined) => {
    if (!file) return;
    setAdsError('');
    setAdsSuccess('');
    setUploadingSlotId(slot.id);

    const previousUrl = slot.imageUrl;

    try {
      const processed = await processAdBannerForR2(file, 1920);
      const ext =
        processed.mimeType === 'image/png'
          ? 'png'
          : processed.mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
      const key = `news/ads/${slot.id}-${Date.now()}.${ext}`;
      const publicUrl = await uploadSingleFileToR2(key, processed.blob, processed.mimeType);

      const nextSlots = draftSlots.map((item) =>
        item.id === slot.id ? { ...item, imageUrl: publicUrl } : item
      );
      setDraftSlots(nextSlots);

      const savedOk = await persistSlots(
        nextSlots,
        `"${slot.name}" banner görseli Cloudflare R2’ye yüklenip yayına alındı!`,
        slot.id
      );

      if (savedOk && previousUrl && previousUrl !== publicUrl) {
        const oldR2Key = extractR2KeyFromUrl(previousUrl);
        if (oldR2Key) {
          void deleteR2Keys([oldR2Key], 1).catch(() => {});
        }
      } else if (!savedOk) {
        setDirtySlotIds((prev) => ({ ...prev, [slot.id]: true }));
      }
    } catch (err) {
      setAdsError(
        err instanceof Error ? err.message : 'Reklam görseli Cloudflare R2’ye yüklenemedi.'
      );
    } finally {
      setUploadingSlotId(null);
    }
  };

  const handleClearBannerImage = async (slot: AdSlot) => {
    const previousUrl = slot.imageUrl;
    const nextSlots = draftSlots.map((item) =>
      item.id === slot.id ? { ...item, imageUrl: undefined } : item
    );
    setDraftSlots(nextSlots);

    const savedOk = await persistSlots(
      nextSlots,
      `"${slot.name}" görseli kaldırıldı (ziyaretçilere boş reklam alanı olarak gösterilecek).`,
      slot.id
    );

    if (savedOk && previousUrl) {
      const oldR2Key = extractR2KeyFromUrl(previousUrl);
      if (oldR2Key) {
        void deleteR2Keys([oldR2Key], 1).catch(() => {});
      }
    } else if (!savedOk) {
      setDirtySlotIds((prev) => ({ ...prev, [slot.id]: true }));
    }
  };

  const handleResetDefaults = async () => {
    const defaults = INITIAL_AD_SLOTS.map((item) => ({ ...item }));
    setConfirmReset(false);
    await persistSlots(defaults, 'Tüm reklam alanları başlangıç ayarlarına döndürüldü.');
  };

  return (
    <div className="mt-8 space-y-6">
      {/* Header Card */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 flex items-center justify-center text-accent shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950 dark:text-white">
                Reklam Alanları Yönetimi ({draftSlots.length} Alan)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                Ana sayfadaki sponsor banner görsellerini, tıklama bağlantılarını ve arka plan renklerini kod değiştirmeden buradan güncelleyebilirsiniz. Değişiklikler kaydedildiği anda tüm ziyaretçilerde aktif olur.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!confirmReset ? (
              <button
                type="button"
                disabled={savingAll || Boolean(uploadingSlotId)}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-500 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Varsayılana Dön</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 p-1 rounded-xl border border-amber-500/50 bg-amber-500/10">
                <span className="px-2 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  Emin misiniz?
                </span>
                <button
                  type="button"
                  disabled={savingAll}
                  onClick={() => void handleResetDefaults()}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 text-zinc-950 text-[11px] font-bold hover:bg-amber-400 cursor-pointer"
                >
                  Evet, Sıfırla
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:underline cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={savingAll || Boolean(uploadingSlotId)}
              onClick={() => void persistSlots(draftSlots, 'Tüm reklam alanları kaydedildi!')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-xs sm:text-sm font-bold hover:bg-accent-hover disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingAll ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {savingAll
                  ? 'Kaydediliyor...'
                  : hasUnsavedChanges
                    ? 'Değişiklikleri Kaydet *'
                    : 'Tümünü Kaydet'}
              </span>
            </button>
          </div>
        </div>

        {/* One-time SQL setup banner if site_settings table is missing */}
        {adsSqlNotice && (
          <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-4 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-800 dark:text-zinc-200 space-y-1">
                <p className="font-bold text-amber-700 dark:text-amber-300">
                  Supabase SQL Editor Kurulumu Gerekli (Tek Seferlik)
                </p>
                <p>
                  Reklam değişikliklerinin tüm ziyaretçilere görünmesi için aşağıdaki SQL kodunu kopyalayıp Supabase SQL Editor’de 1 kez çalıştırın, ardından tekrar &quot;Tümünü Kaydet&quot; butonuna basın.
                </p>
              </div>
            </div>
            <pre className="p-3 rounded-lg bg-zinc-950 text-amber-200 text-[11px] font-mono overflow-x-auto">
              {SITE_SETTINGS_ADS_SQL}
            </pre>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(SITE_SETTINGS_ADS_SQL);
                setCopiedSql(true);
                onNotify('Reklam tablosu SQL kodu kopyalandı.');
                setTimeout(() => setCopiedSql(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-bold hover:bg-amber-400 transition-colors cursor-pointer"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSql ? 'Kopyalandı' : 'SQL Kodunu Kopyala'}</span>
            </button>
          </div>
        )}

        {adsError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{adsError}</span>
          </div>
        )}

        {adsSuccess && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{adsSuccess}</span>
          </div>
        )}
      </div>

      {/* 8 Ad Slot Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {draftSlots.map((slot) => {
          const isUploading = uploadingSlotId === slot.id;
          const isSavingThis = savingSlotId === slot.id;
          const isDirty = Boolean(dirtySlotIds[slot.id]);
          const hasImage = Boolean(slot.imageUrl);
          const colorInputValue = /^#[0-9a-f]{6}$/i.test(slot.backgroundColor || '')
            ? slot.backgroundColor!
            : '#12141B';

          return (
            <div
              key={slot.id}
              className={`rounded-2xl border bg-white dark:bg-[#111114] p-5 space-y-4 transition-colors ${
                isDirty
                  ? 'border-accent/70 ring-1 ring-accent/25'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              {/* Card Title + Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <div className="min-w-0">
                  <h3 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white truncate">
                    {slot.name}
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    Önerilen Boyut: {slot.sizeLabel} px · Kod: {slot.id}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isDirty && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                      Kaydedilmedi
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${
                      hasImage
                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {hasImage ? 'Aktif Reklam' : 'Boş Alan'}
                  </span>
                </div>
              </div>

              {/* Banner Visual Preview */}
              <div
                style={{
                  backgroundColor:
                    hasImage && slot.backgroundColor ? slot.backgroundColor : undefined,
                }}
                className={`relative w-full h-24 sm:h-28 rounded-xl overflow-hidden flex items-center justify-center ${
                  hasImage
                    ? 'border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#09090C]'
                    : 'border border-dashed border-accent/50 bg-zinc-50 dark:bg-[#09090C]'
                }`}
              >
                {hasImage ? (
                  <img
                    src={slot.imageUrl}
                    alt={slot.sponsorTitle || slot.name}
                    className={`w-full h-full ${
                      slot.objectFit === 'cover' ? 'object-cover' : 'object-contain p-1'
                    }`}
                  />
                ) : (
                  <div className="text-center px-3">
                    <p className="font-mono text-xs font-bold text-accent">{slot.sizeLabel} px</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Görsel yok — ziyaretçilere &quot;Reklam Ver&quot; kutusu görünür
                    </p>
                  </div>
                )}

                {isUploading && (
                  <div className="absolute inset-0 bg-black/70 flex items-center justify-center gap-2 text-xs font-bold text-white">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                    <span>R2&apos;ye Yükleniyor...</span>
                  </div>
                )}
              </div>

              {/* Upload / Remove Creative Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={(el) => {
                    fileInputRefs.current[slot.id] = el;
                  }}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    void handleUploadBannerImage(slot, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={isUploading || savingAll || isSavingThis}
                  onClick={() => fileInputRefs.current[slot.id]?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-accent/50 bg-accent/10 text-xs font-bold text-accent hover:bg-accent/20 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isUploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{hasImage ? 'Görseli Değiştir (R2)' : 'Görsel Yükle (R2)'}</span>
                </button>

                {hasImage && (
                  <button
                    type="button"
                    disabled={isUploading || savingAll || isSavingThis}
                    onClick={() => void handleClearBannerImage(slot)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Görseli Kaldır</span>
                  </button>
                )}

                {slot.linkUrl && isValidHttpUrl(slot.linkUrl) && (
                  <a
                    href={slot.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-accent"
                  >
                    <span>Linki Aç</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {/* Metadata Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Sponsor Adı / Açıklama (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={slot.sponsorTitle || ''}
                    onChange={(e) =>
                      updateSlotField(slot.id, { sponsorTitle: e.target.value })
                    }
                    placeholder="Örn. China Bazaar — Alışveriş keyfini..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Tıklama Bağlantısı (https://...)
                  </label>
                  <input
                    type="url"
                    value={slot.linkUrl || ''}
                    onChange={(e) => updateSlotField(slot.id, { linkUrl: e.target.value })}
                    placeholder="https://ornek-sponsor.com"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Arka Plan Rengi
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={colorInputValue}
                      onChange={(e) =>
                        updateSlotField(slot.id, {
                          backgroundColor: e.target.value.toUpperCase(),
                        })
                      }
                      aria-label={`${slot.name} arka plan rengi`}
                      className="w-9 h-9 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent p-0.5 cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={slot.backgroundColor || ''}
                      onChange={(e) =>
                        updateSlotField(slot.id, { backgroundColor: e.target.value })
                      }
                      placeholder="#FAF005"
                      className="w-full px-2.5 py-2 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Görsel Sığdırma
                  </label>
                  <select
                    value={slot.objectFit || 'contain'}
                    onChange={(e) =>
                      updateSlotField(slot.id, {
                        objectFit: e.target.value === 'cover' ? 'cover' : 'contain',
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                  >
                    <option value="contain">Tam Sığdır (Kesmeden)</option>
                    <option value="cover">Alanı Doldur (Cover)</option>
                  </select>
                </div>
              </div>

              {/* Per-Card Save Button */}
              <div className="pt-2 flex items-center justify-end border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  disabled={savingAll || isSavingThis || isUploading}
                  onClick={() =>
                    void persistSlots(
                      draftSlots,
                      `"${slot.name}" reklam ayarları kaydedildi.`,
                      slot.id
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold hover:bg-accent hover:text-accent-fg dark:hover:bg-accent dark:hover:text-accent-fg disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isSavingThis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{isSavingThis ? 'Kaydediliyor...' : 'Bu Reklamı Kaydet'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
