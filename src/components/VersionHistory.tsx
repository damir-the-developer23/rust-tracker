import { ArrowDownUp, ArrowRight, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ReleaseRecord } from '../shared/types';
import {
  formatIsoDateRu,
  getChannelLabel,
  getStatusLabel,
} from '../utils/formatters';

interface VersionHistoryProps {
  releases: ReleaseRecord[];
  channelFilter: 'all' | 'stable' | 'beta';
  searchQuery: string;
  sortOrder: 'desc' | 'asc';
  loading: boolean;
  onChannelChange: (channel: 'all' | 'stable' | 'beta') => void;
  onSearchChange: (query: string) => void;
  onSortChange: (order: 'desc' | 'asc') => void;
  onSelectVersion: (version: string) => void;
}

const PAGE_SIZE = 25;

export function VersionHistory({
  releases,
  channelFilter,
  searchQuery,
  sortOrder,
  loading,
  onChannelChange,
  onSearchChange,
  onSortChange,
  onSelectVersion,
}: VersionHistoryProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const visibleReleases = useMemo(
    () => releases.slice(0, visibleCount),
    [releases, visibleCount]
  );

  const hasMore = releases.length > visibleCount;

  const handleResetFilters = () => {
    onChannelChange('all');
    onSearchChange('');
    onSortChange('desc');
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <section
      id="history-section"
      aria-labelledby="history-heading"
      className="py-8 space-y-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-white/[0.08] pb-5">
        <div>
          <h1
            id="history-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
          >
            История версий
          </h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Хронологическая лента всех релизов Stable и Beta (Nightly исключён)
          </p>
        </div>

        {/* Search, Channel Filter & Sort Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Search input */}
          <div className="relative flex-1 min-w-[210px] sm:w-64 sm:flex-initial">
            <label htmlFor="version-search" className="sr-only">
              Поиск по номеру версии
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9CA3AF]"
              aria-hidden="true"
            />
            <input
              id="version-search"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Поиск версии (напр. 1.99)..."
              className="w-full rounded-lg border border-white/[0.12] bg-[#13161B] py-2 pl-9 pr-8 text-sm text-white placeholder:text-[#6B7280] focus:border-[#F74C00] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Очистить поиск"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white p-0.5"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Segmented Channel Filter */}
          <div
            role="group"
            aria-label="Фильтр по каналу"
            className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#13161B] p-1"
          >
            {(
              [
                { key: 'all', label: 'Все' },
                { key: 'stable', label: 'Stable' },
                { key: 'beta', label: 'Beta' },
              ] as const
            ).map((tab) => {
              const active = channelFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    onChannelChange(tab.key);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-pressed={active}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#F74C00] text-white'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Date Sort Button */}
          <button
            type="button"
            onClick={() => onSortChange(sortOrder === 'desc' ? 'asc' : 'desc')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#13161B] px-3.5 py-2 text-xs font-medium text-[#ECEEF2] hover:border-white/[0.24] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
            <span>{sortOrder === 'desc' ? 'Сначала новые' : 'Сначала старые'}</span>
          </button>
        </div>
      </div>

      {/* Results count */}
      <div className="mb-3 flex items-center justify-between text-xs text-[#9CA3AF] tabular-nums">
        <span>Найдено релизов: {releases.length}</span>
        {(channelFilter !== 'all' || searchQuery || sortOrder !== 'desc') && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-[#F74C00] hover:text-[#FF6B2B] transition-colors"
          >
            Сбросить фильтры
          </button>
        )}
      </div>

      {/* Timeline List */}
      {loading && releases.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] divide-y divide-white/[0.06]">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="p-4 flex items-center justify-between">
              <div className="h-4 w-48 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-4 w-24 rounded bg-white/[0.04] animate-pulse" />
            </div>
          ))}
        </div>
      ) : releases.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] p-10 text-center">
          <p className="text-sm text-[#D1D5DB]">
            По вашему запросу релизы не найдены.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-3 inline-flex items-center rounded-lg bg-[#F74C00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E04400] transition-colors"
          >
            Показать все версии
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] divide-y divide-white/[0.06]">
          {visibleReleases.map((rel) => {
            const isBeta = rel.channel === 'beta';
            return (
              <div
                key={rel.baseVersion}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-white/[0.02]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => onSelectVersion(rel.version)}
                      className="font-mono text-sm sm:text-base font-bold text-white hover:text-[#F74C00] transition-colors tabular-nums text-left"
                    >
                      {rel.version}
                    </button>

                    <span
                      className={`text-xs font-semibold ${
                        isBeta ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                      }`}
                    >
                      {getChannelLabel(rel.channel)}
                    </span>

                    <span className="text-xs text-[#9CA3AF] font-mono tabular-nums">
                      {formatIsoDateRu(rel.releaseDate)}
                    </span>

                    {rel.promotedFromBeta && rel.betaVersion && (
                      <span className="text-xs text-[#9CA3AF]">
                        · {getStatusLabel(rel.status)} ({rel.betaVersion})
                      </span>
                    )}
                  </div>

                  {rel.summary && (
                    <p className="mt-1 text-xs sm:text-sm text-[#9CA3AF] truncate">
                      {rel.summary}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0 pt-1 sm:pt-0">
                  <button
                    type="button"
                    onClick={() => onSelectVersion(rel.version)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#ECEEF2] hover:text-[#F74C00] transition-colors whitespace-nowrap"
                  >
                    <span>Открыть {rel.version}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            className="rounded-lg border border-white/[0.12] bg-[#13161B] px-5 py-2.5 text-xs font-semibold text-white hover:border-[#F74C00]/60 hover:text-[#F74C00] transition-colors"
          >
            Показать ещё ({releases.length - visibleCount} осталось)
          </button>
        </div>
      )}
    </section>
  );
}
