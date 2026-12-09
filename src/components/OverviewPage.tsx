import { ArrowRight, ExternalLink, GitBranch } from 'lucide-react';
import type { ReleaseRecord, SyncStatusSummary } from '../shared/types';
import { formatIsoDateRu, isSafeExternalUrl } from '../utils/formatters';
import type { AppTab } from './Header';
import { StatusOverview } from './StatusOverview';

interface OverviewPageProps {
  status: SyncStatusSummary | null;
  latestStable: ReleaseRecord | null;
  activeBeta: ReleaseRecord | null;
  loading: boolean;
  onSelectVersion: (version: string) => void;
  onNavigateTab: (tab: AppTab) => void;
}

export function OverviewPage({
  status,
  latestStable,
  activeBeta,
  loading,
  onSelectVersion,
  onNavigateTab,
}: OverviewPageProps) {
  return (
    <div className="space-y-8">
      <StatusOverview
        status={status}
        loading={loading}
        onSelectVersion={onSelectVersion}
      />

      {/* Focused spotlight: ONLY the 1 current Stable & 1 active Beta (no duplicate lists) */}
      <section aria-labelledby="spotlight-heading">
        <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-white/[0.08] pb-3">
          <div>
            <h2
              id="spotlight-heading"
              className="text-lg sm:text-xl font-bold tracking-tight text-white"
            >
              Актуальные каналы
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-[#9CA3AF]">
              Сводка последнего стабильного выпуска и текущей ветки Beta
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Latest Stable Spotlight */}
          <article className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold text-[#22C55E]">
                  Актуальный Stable
                </span>
                {latestStable && (
                  <span className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                    {formatIsoDateRu(latestStable.releaseDate)}
                  </span>
                )}
              </div>

              {latestStable ? (
                <>
                  <h3 className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    Rust {latestStable.version}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF]">
                    {latestStable.cargoVersion && (
                      <span className="font-mono tabular-nums">
                        Cargo {latestStable.cargoVersion}
                      </span>
                    )}
                    {latestStable.gitCommitHash && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {latestStable.gitCommitHash.slice(0, 10)}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-3 text-sm text-[#D1D5DB] leading-relaxed line-clamp-3">
                    {latestStable.summary ||
                      'Откройте карточку версии, чтобы просмотреть структурированный список изменений из RELEASES.md.'}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-sm text-[#9CA3AF]">
                  {loading ? 'Загрузка сведений о Stable...' : 'Нет данных о Stable-релизе.'}
                </p>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
              {latestStable && (
                <button
                  type="button"
                  onClick={() => onSelectVersion(latestStable.version)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#F74C00] transition-colors"
                >
                  <span>Открыть релиз {latestStable.version}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab('stable')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors"
              >
                <span>Все Stable ({status?.totalStableCount ?? 0})</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </article>

          {/* Active Beta Spotlight */}
          <article className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold text-[#F59E0B]">
                  Активная Beta-ветка
                </span>
                {activeBeta && (
                  <span className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                    {formatIsoDateRu(activeBeta.releaseDate)}
                  </span>
                )}
              </div>

              {activeBeta ? (
                <>
                  <h3 className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    Rust {activeBeta.version}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF]">
                    {activeBeta.cargoVersion && (
                      <span className="font-mono tabular-nums">
                        Cargo {activeBeta.cargoVersion}
                      </span>
                    )}
                    {activeBeta.betaBuilds.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <GitBranch className="w-3 h-3" aria-hidden="true" />
                          {activeBeta.betaBuilds.length} сб.
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-3 space-y-1.5 text-sm text-[#D1D5DB]">
                    {activeBeta.expectedStableDate && (
                      <p>
                        Ожидаемый переход в Stable:{' '}
                        <span className="font-mono font-semibold text-[#F59E0B] tabular-nums">
                          {formatIsoDateRu(activeBeta.expectedStableDate)}
                        </span>
                      </p>
                    )}
                    <p className="text-xs sm:text-sm text-[#9CA3AF] leading-relaxed">
                      При выходе {activeBeta.baseVersion} в Stable эта запись автоматически обновит статус без создания дубликата.
                    </p>
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm text-[#9CA3AF]">
                  {loading ? 'Загрузка сведений о Beta...' : 'Активная Beta-ветка отсутствует.'}
                </p>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
              {activeBeta && (
                <button
                  type="button"
                  onClick={() => onSelectVersion(activeBeta.version)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#F74C00] transition-colors"
                >
                  <span>Открыть {activeBeta.version}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab('beta')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors"
              >
                <span>Раздел Beta</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* Quick navigation strip to other windows without repeating their contents */}
      <section aria-label="Разделы трекера" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('history')}
          className="group rounded-xl border border-white/[0.08] bg-[#13161B] p-5 text-left hover:border-white/[0.16] transition-colors flex items-center justify-between gap-4"
        >
          <div>
            <div className="text-sm font-bold text-white group-hover:text-[#F74C00] transition-colors">
              Хронологическая история версий
            </div>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              Поиск по номеру версии, фильтр Stable / Beta и сортировка по дате
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#F74C00] shrink-0 transition-colors" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('info')}
          className="group rounded-xl border border-white/[0.08] bg-[#13161B] p-5 text-left hover:border-white/[0.16] transition-colors flex items-center justify-between gap-4"
        >
          <div>
            <div className="text-sm font-bold text-white group-hover:text-[#F74C00] transition-colors">
              Информация, расписание и источники
            </div>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              6-недельный цикл релизов, журнал проверок сервера и официальные каналы
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#F74C00] shrink-0 transition-colors" aria-hidden="true" />
        </button>
      </section>

      {latestStable && isSafeExternalUrl(latestStable.releaseNotesUrl) && (
        <div className="flex justify-end">
          <a
            href={latestStable.releaseNotesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-white transition-colors"
          >
            <span>Официальный анонс Rust {latestStable.version} на blog.rust-lang.org</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}
