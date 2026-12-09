import { ArrowDownUp, ArrowRight, ExternalLink, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReleaseRecord } from '../shared/types';
import { formatIsoDateRu, isSafeExternalUrl } from '../utils/formatters';

interface StablePageProps {
  stableReleases: ReleaseRecord[];
  loading: boolean;
  onSelectVersion: (version: string) => void;
}

const PAGE_SIZE = 20;

export function StablePage({
  stableReleases,
  loading,
  onSelectVersion,
}: StablePageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filteredReleases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? stableReleases.filter(
          (r) =>
            r.version.toLowerCase().includes(q) ||
            (r.summary && r.summary.toLowerCase().includes(q))
        )
      : stableReleases;

    return sortOrder === 'asc' ? [...list].reverse() : list;
  }, [stableReleases, searchQuery, sortOrder]);

  const visibleReleases = useMemo(
    () => filteredReleases.slice(0, visibleCount),
    [filteredReleases, visibleCount]
  );

  const latestStableVersion = stableReleases[0]?.version ?? null;
  const hasMore = filteredReleases.length > visibleCount;

  return (
    <section aria-labelledby="stable-page-heading" className="py-8 space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-white/[0.08] pb-5">
        <div>
          <h1
            id="stable-page-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
          >
            Stable Releases
          </h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Все стабильные выпуски Rust ({stableReleases.length} версий в базе), готовые для промышленной эксплуатации
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[210px] sm:w-64 sm:flex-initial">
            <label htmlFor="stable-search" className="sr-only">
              Поиск по Stable-версиям
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9CA3AF]"
              aria-hidden="true"
            />
            <input
              id="stable-search"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Фильтр (напр. 1.100)..."
              className="w-full rounded-lg border border-white/[0.12] bg-[#13161B] py-2 pl-9 pr-8 text-sm text-white placeholder:text-[#6B7280] focus:border-[#F74C00] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setVisibleCount(PAGE_SIZE);
                }}
                aria-label="Очистить поиск по Stable"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white p-0.5"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#13161B] px-3.5 py-2 text-xs font-medium text-[#ECEEF2] hover:border-white/[0.24] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
            <span>{sortOrder === 'desc' ? 'Сначала новые' : 'Сначала старые'}</span>
          </button>
        </div>
      </div>

      {loading && stableReleases.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-36 rounded-xl border border-white/[0.08] bg-[#13161B] p-5 animate-pulse"
            />
          ))}
        </div>
      ) : filteredReleases.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] p-10 text-center">
          <p className="text-sm text-[#D1D5DB]">
            {searchQuery
              ? `По запросу «${searchQuery}» стабильные версии не найдены.`
              : 'Стабильные релизы пока не загружены.'}
          </p>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-3 inline-flex items-center rounded-lg bg-[#F74C00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E04400] transition-colors"
            >
              Сбросить фильтр
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleReleases.map((rel) => (
              <article
                key={rel.baseVersion}
                className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#13161B] p-5 transition-colors duration-150 hover:border-white/[0.16]"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectVersion(rel.version)}
                      className="font-mono text-lg font-bold text-white hover:text-[#F74C00] transition-colors text-left tabular-nums"
                    >
                      Rust {rel.version}
                    </button>
                    <span className="text-xs font-mono text-[#9CA3AF] tabular-nums shrink-0">
                      {formatIsoDateRu(rel.releaseDate)}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF]">
                    <span className="text-[#22C55E] font-medium">
                      {rel.version === latestStableVersion ? 'Текущий Stable' : 'Stable'}
                    </span>
                    {rel.promotedFromBeta && rel.betaVersion && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Перешёл из {rel.betaVersion}</span>
                      </>
                    )}
                    {rel.cargoVersion && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Cargo {rel.cargoVersion}
                        </span>
                      </>
                    )}
                  </div>

                  <p className="mt-3 text-sm text-[#D1D5DB] leading-relaxed line-clamp-2">
                    {rel.summary ||
                      'Краткое описание недоступно в ленте анонсов. Откройте карточку версии для просмотра деталей.'}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => onSelectVersion(rel.version)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#F74C00] transition-colors whitespace-nowrap"
                  >
                    <span>Подробнее о {rel.version}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  {isSafeExternalUrl(rel.releaseNotesUrl) && (
                    <a
                      href={rel.releaseNotesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#9CA3AF] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <span>Release Notes</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="rounded-lg border border-white/[0.12] bg-[#13161B] px-5 py-2.5 text-xs font-semibold text-white hover:border-[#F74C00]/60 hover:text-[#F74C00] transition-colors"
              >
                Показать ещё ({filteredReleases.length - visibleCount} осталось)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
