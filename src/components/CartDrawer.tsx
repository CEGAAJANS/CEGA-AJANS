import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Instagram,
  MessageCircle,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { Album, CartItem, ContactSettings } from '../types';
import { ProtectedPhoto } from './ProtectedPhoto';
import { useLanguage } from '../lib/i18n';
import { formatAlbumDateTr } from '../data/supabaseCms';
import { useBodyScrollLock } from '../utils/scrollLock';

const MessengerLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 0C5.24 0 0 4.952 0 11.64c0 3.499 1.434 6.521 3.769 8.61.196.175.314.421.322.685l.065 2.138a.96.96 0 0 0 1.347.849l2.385-1.053a.96.96 0 0 1 .642-.046c1.097.302 2.263.464 3.47.464 6.76 0 12-4.952 12-11.64S18.76 0 12 0Zm1.192 15.675-3.055-3.258-5.963 3.258 6.559-6.963 3.13 3.258 5.888-3.258-6.559 6.963Z" />
  </svg>
);

function fallbackCopyText(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function copyTextReliably(text: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {
      fallbackCopyText(text);
    });
    return;
  }
  fallbackCopyText(text);
}

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  albums?: Album[];
  contactSettings: ContactSettings;
  onClose: () => void;
  onRemoveItem: (id: string) => void;
  onClearCart: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  items,
  albums = [],
  contactSettings,
  onClose,
  onRemoveItem,
  onClearCart,
}) => {
  const { t } = useLanguage();
  const [customerName, setCustomerName] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [copiedList, setCopiedList] = useState(false);
  const [socialNotice, setSocialNotice] = useState<'instagram' | 'messenger' | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const albumById = useMemo(() => {
    const map = new Map<string, Album>();
    for (const alb of albums) {
      map.set(alb.id, alb);
    }
    return map;
  }, [albums]);

  const resolveItemContext = useMemo(() => {
    return (item: CartItem) => {
      const album = albumById.get(item.albumId);
      const league = (item.league || album?.category || '').trim();
      const rawDate = (item.matchDate || album?.shootDate || '').trim();
      const dateLabel = rawDate ? formatAlbumDateTr(rawDate) : '';
      const albumTitle = (item.albumTitle || album?.title || '').trim();
      return { league, dateLabel, albumTitle };
    };
  }, [albumById]);

  const messageText = useMemo(() => {
    const header = customerName.trim()
      ? `Merhaba CegaAjans Foto, ben ${customerName.trim()}.`
      : 'Merhaba CegaAjans Foto,';

    if (items.length === 0) {
      return `${header} Filigransız fotoğraflar hakkında iletişime geçmek istiyorum.`;
    }

    const lines = items.map((item, idx) => {
      const { league, dateLabel, albumTitle } = resolveItemContext(item);
      const leagueTag = league ? `[${league}] ` : '';
      const dateSuffix = dateLabel ? ` (${dateLabel})` : '';

      if (item.type === 'album') {
        const baseTitle = albumTitle ? `${albumTitle} (Tüm Albüm Paketi)` : item.title;
        return `${idx + 1}. ${leagueTag}${baseTitle}${dateSuffix}`;
      }

      if (item.photoLabel && albumTitle) {
        return `${idx + 1}. ${item.photoLabel} · ${leagueTag}${albumTitle}${dateSuffix}`;
      }

      const sepIdx = item.title.indexOf(' · ');
      if (sepIdx > 0) {
        const head = item.title.slice(0, sepIdx);
        const rest = item.title.slice(sepIdx + 3);
        return `${idx + 1}. ${head} · ${leagueTag}${rest}${dateSuffix}`;
      }

      const metaParts = [league, dateLabel].filter(Boolean);
      return `${idx + 1}. ${item.title}${metaParts.length > 0 ? ` · [${metaParts.join(' · ')}]` : ''}`;
    });
    const noteLine = customerNote.trim() ? `\nNot: ${customerNote.trim()}` : '';

    return `${header}\nAşağıdaki filigransız fotoğrafları / albümleri talep etmek istiyorum:\n\n${lines.join(
      '\n'
    )}${noteLine}`;
  }, [customerName, customerNote, items, resolveItemContext]);

  const cleanPhone = (contactSettings.whatsappPhone || '905338889018').replace(/[^0-9]/g, '');
  const cleanIg = (contactSettings.instagramHandle || 'cegaajans')
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/+$/, '')
    .trim();

  const encodedMessage = encodeURIComponent(messageText);
  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodedMessage}`;
  const instagramUrl = `https://ig.me/m/${encodeURIComponent(cleanIg)}`;
  const messengerUrl = `https://m.me/cegaajans?text=${encodedMessage}`;

  if (!open) return null;

  const triggerSocialReadyMessage = (channel: 'instagram' | 'messenger') => {
    copyTextReliably(messageText);
    setSocialNotice(channel);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSocialNotice(null);
    }, 6500);
  };

  const handleCopyList = () => {
    copyTextReliably(messageText);
    setCopiedList(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedList(false);
    }, 2400);
  };

  const socialNoticeBanner = socialNotice ? (
    <div
      role="status"
      className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed flex items-start gap-2 text-left"
    >
      <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
      <span>
        {socialNotice === 'messenger'
          ? 'Hazır mesajınız Messenger sohbetine aktarıldı (yedek olarak panoya da kopyalandı).'
          : 'Hazır mesajınız panoya kopyalandı! Açılan Instagram sohbet kutusuna basılı tutup "Yapıştır" diyerek hemen gönderebilirsiniz.'}
      </span>
    </div>
  ) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sepetim"
      className="fixed inset-0 z-50 bg-black/80 flex justify-end overflow-hidden overscroll-none"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-dvh sm:h-full sm:max-w-md bg-white dark:bg-[#181A22] sm:border-l border-zinc-200 dark:border-zinc-700/85 flex flex-col pt-[env(safe-area-inset-top)] sm:pt-0 pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1E212B] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-accent" />
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {t('navMyCart')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent dark:bg-[#252834] text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6">
          {items.length === 0 ? (
            <div className="py-12 text-center space-y-5">
              <ShoppingBag className="w-10 h-10 text-zinc-300 dark:text-zinc-700 mx-auto" />
              <div>
                <p className="text-base font-semibold text-zinc-950 dark:text-white">
                  {t('cartEmptyTitle')}
                </p>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {t('cartEmptyDescPrefix')}{' '}
                  <strong className="text-zinc-950 dark:text-white">{t('addToCart')}</strong>{' '}
                  {t('cartEmptyDescSuffix')}
                </p>
              </div>

              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/80 space-y-2.5 text-left">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-colors"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={2.2} />
                  <span>{t('contactWhatsApp')}</span>
                </a>
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => triggerSocialReadyMessage('instagram')}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-sm font-semibold text-zinc-900 dark:text-white hover:border-accent hover:text-accent transition-colors"
                >
                  <Instagram className="w-4 h-4" />
                  <span>Instagram (@{cleanIg})</span>
                </a>
                <a
                  href={messengerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => triggerSocialReadyMessage('messenger')}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-sm font-semibold text-zinc-900 dark:text-white hover:border-[#0084FF] hover:text-[#3897F0] transition-colors"
                >
                  <MessengerLogo className="w-4 h-4 text-[#0084FF]" />
                  <span>Facebook Messenger</span>
                </a>
                {socialNoticeBanner}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
                <span className="tabular-nums">
                  {items.length} {t('selectedItems')}
                </span>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                >
                  {t('clearCart')}
                </button>
              </div>

              {items.map((item) => {
                const { league, dateLabel } = resolveItemContext(item);
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProtectedPhoto
                        src={item.thumbnailUrl}
                        alt={item.title}
                        isPreWatermarked={
                          item.thumbnailUrl.startsWith('/uploads/') ||
                          item.thumbnailUrl.startsWith('data:') ||
                          item.thumbnailUrl.startsWith('https://') ||
                          item.thumbnailUrl.startsWith('http://')
                        }
                        maxEdge={160}
                        sizes="56px"
                        loading="lazy"
                        className="w-14 h-14 rounded-lg shrink-0 border border-zinc-200 dark:border-zinc-700"
                      />
                      <div className="min-w-0">
                        {(league || dateLabel) && (
                          <p className="text-[11px] font-bold text-accent truncate mb-0.5">
                            {[league, dateLabel].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        <p className="text-sm font-semibold text-zinc-950 dark:text-white truncate">{item.title}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-300 truncate mt-0.5">{item.subtitle}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`${item.title} sepetten çıkar`}
                      onClick={() => onRemoveItem(item.id)}
                      className="p-2 rounded-lg text-zinc-400 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}

              {/* Contact / Inquiry Section instead of payment */}
              <div className="pt-6 mt-6 border-t border-zinc-200 dark:border-zinc-700/80 space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    {t('contactForDelivery')}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {contactSettings.contactNote}
                  </p>
                </div>

                <div>
                  <label className="block text-xs text-zinc-600 dark:text-zinc-300 mb-1.5">
                    Adınız / Takım veya Firma (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Örn: Ahmet Yılmaz"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#111319] border border-zinc-300 dark:border-zinc-700/85 text-base sm:text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-400 focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-600 dark:text-zinc-300 mb-1.5">
                    Ek Notunuz (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Örn: Maç fotoğraflarını orijinal boyutta rica ederim"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#111319] border border-zinc-300 dark:border-zinc-700/85 text-base sm:text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-400 focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-2.5 pt-2">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-5 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={2.2} />
                    <span>WhatsApp ile İletişime Geç</span>
                  </a>

                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerSocialReadyMessage('instagram')}
                    className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-sm font-semibold text-zinc-900 dark:text-white hover:border-accent hover:text-accent transition-colors"
                  >
                    <Instagram className="w-4 h-4" />
                    <span>Instagram (@{cleanIg}) ile İletişime Geç</span>
                  </a>

                  <a
                    href={messengerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerSocialReadyMessage('messenger')}
                    className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-sm font-semibold text-zinc-900 dark:text-white hover:border-[#0084FF] hover:text-[#3897F0] transition-colors"
                  >
                    <MessengerLogo className="w-4 h-4 text-[#0084FF]" />
                    <span>Facebook Messenger ile İletişime Geç</span>
                  </a>

                  {socialNoticeBanner}

                  <button
                    type="button"
                    onClick={handleCopyList}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-zinc-300 dark:border-zinc-700/85 bg-zinc-100 dark:bg-[#111319] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-accent hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors cursor-pointer"
                  >
                    {copiedList ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-accent" />
                        <span className="text-accent">Hazır Mesaj Panoya Kopyalandı</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Hazır Mesajı Kopyala (Instagram / Messenger için)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
