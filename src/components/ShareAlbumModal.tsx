import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Lock, Mail, MessageCircle, MessageSquare, Share2, X } from 'lucide-react';
import type { Album } from '../types';
import { getPublicShareOrigin } from '../utils/shareUrl';

interface ShareAlbumModalProps {
  album: Album | null;
  photoCount: number;
  onClose: () => void;
  onShared: (albumId: string) => void;
}

export const ShareAlbumModal: React.FC<ShareAlbumModalProps> = ({
  album,
  photoCount,
  onClose,
  onShared,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  if (!album) return null;

  const shareUrl = `${getPublicShareOrigin()}/?album=${encodeURIComponent(album.slug)}`;
  const albumDesc =
    album.description ||
    `${album.category}${album.shootDate ? ` · ${album.shootDate}` : ''} — CegaAjans Photography (${photoCount} kare)`;
  const whatsappText = `[${album.category}] ${album.title}\n\n${albumDesc}\n\nAlbümü incele: ${shareUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(`[${album.category}] ${album.title}`)}&url=${encodeURIComponent(shareUrl)}`;

  const inviteText = `Merhaba, CegaAjans Foto üzerinden [${album.category}] "${album.title}" albümündeki ${photoCount} adet filigranlı kareyi sizinle paylaşıyorum.\n\nAlbümü incelemek ve lisanslamak için:\n${shareUrl}${
    album.visibility === 'pin' ? '\n\n(Bu albüm şifre korumalıdır; erişim PIN kodunu ayrıca ileteceğim.)' : ''
  }`;

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: album.title,
          text: albumDesc,
          url: shareUrl,
        });
        onShared(album.id);
      } catch {
        // User dismissed native share
      }
    }
  };

  const copyToClipboard = async (text: string, type: 'link' | 'invite') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 2000);
      }
      onShared(album.id);
    } catch {
      // Fallback ignored cleanly
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Toplu Albüm Paylaşımı"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] my-auto overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] p-6 lg:p-7 shadow-2xl dark:shadow-none"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-accent">Albümü Paylaş</p>
            <h3 className="mt-1 font-display text-xl font-bold text-zinc-950 dark:text-white">{album.title}</h3>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
              {photoCount} filigranlı fotoğraf
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Paylaşım penceresini kapat"
            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-transparent dark:bg-[#222530] text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {album.visibility === 'pin' && (
          <div className="mt-4 p-3.5 rounded-xl border border-accent/40 bg-accent/10 flex items-center gap-3 text-xs text-zinc-800 dark:text-zinc-200">
            <Lock className="w-4 h-4 text-accent shrink-0" />
            <span>
              Bu albüm PIN kilidi ile korunmaktadır. Bağlantıyı açan müşteriniz şifre ile giriş
              yapacaktır.
            </span>
          </div>
        )}

        <div className="mt-5">
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-2">
            Doğrudan Albüm Bağlantısı
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onClick={(e) => (e.target as HTMLInputElement).select()}
              className="min-w-0 flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#111319] border border-zinc-300 dark:border-zinc-700/85 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => copyToClipboard(shareUrl, 'link')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors shrink-0 cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Kopyalandı' : 'Linki Kopyala'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onShared(album.id)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 text-xs font-semibold text-emerald-700 dark:text-[#25D366] hover:bg-[#25D366]/25 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp&apos;ta Paylaş</span>
          </a>

          <a
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onShared(album.id)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1877F2]/15 border border-[#1877F2]/40 text-xs font-semibold text-blue-700 dark:text-[#60A5FA] hover:bg-[#1877F2]/25 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Facebook&apos;ta Paylaş</span>
          </a>

          <a
            href={xUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onShared(album.id)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>X (Twitter) Paylaş</span>
          </a>

          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Diğer Uygulamalar</span>
            </button>
          )}
        </div>

        <div className="mt-5">
          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-2">
            Müşteri Davet Metni (WhatsApp / E-posta)
          </label>
          <textarea
            readOnly
            rows={4}
            value={inviteText}
            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#111319] border border-zinc-300 dark:border-zinc-700/85 text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed focus:outline-none resize-none"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => copyToClipboard(inviteText, 'invite')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-xs font-semibold text-zinc-900 dark:text-white hover:border-accent hover:text-accent transition-colors cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{copiedInvite ? 'Davet Metni Kopyalandı' : 'Davet Metnini Kopyala'}</span>
            </button>
            <a
              href={`mailto:?subject=${encodeURIComponent(
                `CegaAjans Foto — ${album.title}`
              )}&body=${encodeURIComponent(inviteText)}`}
              onClick={() => onShared(album.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>E-posta ile Gönder</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
