import React from 'react';
import { ArrowLeft, ChevronRight, Home } from 'lucide-react';
import { useLanguage } from '../lib/i18n';

interface KunyePageProps {
  onBackHome: () => void;
}

const KUNYE_ITEMS: Array<{ label: string; value: string; href?: string }> = [
  { label: 'SAHİBİ', value: 'Cemil GARİP' },
  { label: 'GENEL YAYIN YÖNETMENİ', value: 'Tandoğan GARİP' },
  { label: 'ADRES', value: 'Atatürk Bulvarı No.55 Balıkesir / Lefkoşa' },
  { label: 'İLETİŞİM', value: '0533 840 77 88', href: 'tel:+905338407788' },
];

export const KunyePage: React.FC<KunyePageProps> = ({ onBackHome }) => {
  const { t } = useLanguage();

  return (
    <section
      aria-label="Künye"
      className="min-h-[calc(100dvh-13rem)] bg-[#F4F4F5] dark:bg-[#09090B]"
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Top Breadcrumb + Back Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <nav
            aria-label="Sayfa konumu"
            className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-500 dark:text-zinc-300"
          >
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-accent" />
              <span>{t('navHome')}</span>
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
            <span className="text-accent font-semibold">Künye</span>
          </nav>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#14161D] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent hover:text-accent transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('navBackHome')}</span>
          </button>
        </div>

        {/* K1 — Minimal Editorial Masthead */}
        <div className="max-w-xl mx-auto pt-12 sm:pt-16 pb-10 sm:pb-14 text-center">
          <div className="flex justify-center">
            <img
              src="/assets/cegaajans-logo-2026.webp"
              alt="CegaAjans Photography"
              width={512}
              height={172}
              loading="eager"
              decoding="async"
              className="h-14 sm:h-18 md:h-20 w-auto object-contain"
            />
          </div>

          <div
            aria-hidden="true"
            className="mt-9 mb-4 h-px w-full bg-gradient-to-r from-transparent via-amber-600/55 dark:via-[#C9A858]/55 to-transparent"
          />

          <dl className="divide-y divide-zinc-200/85 dark:divide-white/[0.08]">
            {KUNYE_ITEMS.map((item) => (
              <div key={item.label} className="py-6 sm:py-7 px-2">
                <dt className="text-xs sm:text-[13px] font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-[#C9A858]">
                  {item.label}
                </dt>
                <dd className="mt-2 text-lg sm:text-xl font-semibold text-zinc-950 dark:text-white tracking-tight">
                  {item.href ? (
                    <a
                      href={item.href}
                      className="hover:text-accent transition-colors underline-offset-4 hover:underline"
                    >
                      {item.value}
                    </a>
                  ) : (
                    item.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
};
