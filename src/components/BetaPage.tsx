import { ArrowRight, Calendar, ExternalLink, GitBranch } from 'lucide-react';
import type { BetaScheduleInfo, ReleaseRecord } from '../shared/types';
import {
  formatIsoDateRu,
  getStatusLabel,
  isSafeExternalUrl,
} from '../utils/formatters';

interface BetaPageProps {
  betaReleases: ReleaseRecord[];
  schedule: BetaScheduleInfo | null;
  loading: boolean;
  onSelectVersion: (version: string) => void;
}

export function BetaPage({
  betaReleases,
  schedule,
  loading,
  onSelectVersion,
}: BetaPageProps) {
  const activeBeta = betaReleases.find((r) => r.channel === 'beta') ?? null;

  return (
    <section aria-labelledby="beta-page-heading" className="py-8 space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <h1
          id="beta-page-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-white"
        >
          Beta Releases
        </h1>
        <p className="mt-1 text-sm text-[#9CA3AF]">
          Мониторинг актуального Beta-канала, зафиксированных сборок и перехода Beta → Stable по официальному графику Rust Forge
        </p>
      </div>

      {/* Rust Forge schedule panel for the current Beta train */}
      {schedule && (
        <div className="grid grid-cols-1 sm:grid-cols-3 border border-white/[0.08] rounded-xl bg-[#13161B] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
          <div className="p-5">
            <div className="text-xs text-[#9CA3AF]">Целевая версия Beta-ветки</div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#F59E0B] tabular-nums">
              {activeBeta?.version ?? schedule.betaVersion}
            </div>
            <div className="mt-1 text-xs text-[#9CA3AF]">
              Базовая ветка {schedule.betaVersion}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#9CA3AF]">Ответвление от main (Rust Forge)</div>
            <div className="mt-1.5 font-mono text-lg font-semibold text-white tabular-nums">
              {formatIsoDateRu(schedule.betaBranchDate)}
            </div>
            <div className="mt-1 text-xs text-[#9CA3AF]">
              Начало стабилизации релизного поезда
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#9CA3AF]">Планируемый выход в Stable</div>
            <div className="mt-1.5 font-mono text-lg font-semibold text-[#22C55E] tabular-nums">
              {formatIsoDateRu(
                activeBeta?.expectedStableDate ?? schedule.betaExpectedStableDate
              )}
            </div>
            <div className="mt-1 text-xs text-[#9CA3AF]">
              Автоматическое обновление статуса в базе
            </div>
          </div>
        </div>
      )}

      {/* Tracked Beta Releases list */}
      {loading && betaReleases.length === 0 ? (
        <div className="h-36 rounded-xl border border-white/[0.08] bg-[#13161B] p-5 animate-pulse" />
      ) : betaReleases.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] p-10 text-center text-sm text-[#9CA3AF]">
          Нет отслеженных Beta-релизов. Сервер автоматически добавит актуальный Beta-канал при следующей синхронизации.
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] divide-y divide-white/[0.08]">
          {betaReleases.map((rel) => {
            const displayBetaVersion =
              rel.channel === 'beta' ? rel.version : rel.betaVersion || rel.version;
            const appearedDate = rel.betaFirstSeenDate || rel.releaseDate;

            return (
              <div
                key={rel.baseVersion}
                className="p-5 sm:p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => onSelectVersion(rel.version)}
                      className="font-mono text-lg font-bold text-white hover:text-[#F74C00] transition-colors tabular-nums text-left"
                    >
                      Rust {displayBetaVersion}
                    </button>
                    <span
                      className={`text-xs font-semibold ${
                        rel.channel === 'beta' ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                      }`}
                    >
                      {rel.promotedFromBeta
                        ? `Перешла в Stable (${rel.baseVersion})`
                        : getStatusLabel(rel.status)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#9CA3AF] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      Появилась: {formatIsoDateRu(appearedDate)}
                    </span>
                    {rel.channel === 'beta' && rel.expectedStableDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#ECEEF2]">
                          Ожидаемый переход в Stable:{' '}
                          <strong className="font-mono font-semibold text-[#F59E0B]">
                            {formatIsoDateRu(rel.expectedStableDate)}
                          </strong>
                        </span>
                      </>
                    )}
                    {rel.promotedFromBeta && rel.promotedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Стала Stable: {formatIsoDateRu(rel.promotedAt)}</span>
                      </>
                    )}
                    {rel.cargoVersion && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Cargo {rel.cargoVersion}</span>
                      </>
                    )}
                  </div>

                  {rel.betaBuilds.length > 0 && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 font-mono text-xs text-[#9CA3AF]">
                      <GitBranch className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Зафиксированные сборки: {rel.betaBuilds.join(', ')}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  {isSafeExternalUrl(rel.releaseNotesUrl) && (
                    <a
                      href={rel.releaseNotesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#9CA3AF] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <span>Rust Forge</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectVersion(rel.version)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:border-[#F74C00]/60 hover:text-[#F74C00] transition-colors whitespace-nowrap"
                  >
                    <span>Детали {displayBetaVersion}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
