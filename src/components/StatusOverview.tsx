import { AlertTriangle, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import type { SyncStatusSummary } from '../shared/types';
import { formatDateTimeRu, formatIsoDateRu } from '../utils/formatters';

interface StatusOverviewProps {
  status: SyncStatusSummary | null;
  loading: boolean;
  onSelectVersion: (version: string) => void;
}

export function StatusOverview({
  status,
  loading,
  onSelectVersion,
}: StatusOverviewProps) {
  if (loading && !status) {
    return (
      <section id="overview" className="pt-8 pb-6">
        <div className="mb-6">
          <div className="h-8 w-72 rounded bg-white/[0.06] animate-pulse mb-2" />
          <div className="h-4 w-96 max-w-full rounded bg-white/[0.04] animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-white/[0.08] rounded-xl bg-[#13161B] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-5 space-y-2.5">
              <div className="h-3.5 w-28 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-7 w-24 rounded bg-white/[0.08] animate-pulse" />
              <div className="h-3.5 w-36 rounded bg-white/[0.04] animate-pulse" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section id="overview" className="pt-8 pb-6">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
            Мониторинг релизов Rust
          </h1>
          <p className="mt-1.5 text-sm text-[#9CA3AF] max-w-2xl">
            Автоматическое отслеживание официальных каналов Stable и Beta без Nightly-сборок, с сохранением полной истории в SQLite.
          </p>
        </div>
        {status && (
          <div className="text-xs text-[#9CA3AF] font-mono tabular-nums shrink-0">
            В базе: {status.totalStableCount} Stable · {status.totalBetaCount} Beta
          </div>
        )}
      </div>

      {/* 4-column unified status strip (no nested cards-within-cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-white/[0.08] rounded-xl bg-[#13161B] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
        {/* 1. Current Stable */}
        <div className="p-5 flex flex-col justify-between gap-2">
          <div className="text-xs font-medium text-[#9CA3AF]">
            Текущая Stable-версия
          </div>
          {status?.currentStable ? (
            <button
              type="button"
              onClick={() => onSelectVersion(status.currentStable!)}
              className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F74C00] rounded"
            >
              <div className="font-mono text-2xl font-bold text-white tabular-nums group-hover:text-[#F74C00] transition-colors">
                {status.currentStable}
              </div>
              <div className="mt-1 text-xs text-[#9CA3AF] tabular-nums">
                Выпуск: {formatIsoDateRu(status.currentStableDate)}
              </div>
            </button>
          ) : (
            <div className="text-sm text-[#6B7280]">Ожидание данных...</div>
          )}
        </div>

        {/* 2. Current Beta */}
        <div className="p-5 flex flex-col justify-between gap-2">
          <div className="text-xs font-medium text-[#9CA3AF]">
            Текущая Beta-версия
          </div>
          {status?.currentBeta ? (
            <button
              type="button"
              onClick={() => onSelectVersion(status.currentBeta!)}
              className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F74C00] rounded"
            >
              <div className="font-mono text-2xl font-bold text-[#F59E0B] tabular-nums group-hover:text-[#F74C00] transition-colors">
                {status.currentBeta}
              </div>
              <div className="mt-1 text-xs text-[#9CA3AF] tabular-nums">
                {status.nextStableScheduleDate
                  ? `Переход в Stable: ${formatIsoDateRu(status.nextStableScheduleDate)}`
                  : `Сборка: ${formatIsoDateRu(status.currentBetaDate)}`}
              </div>
            </button>
          ) : (
            <div className="text-sm text-[#6B7280]">Нет активной Beta</div>
          )}
        </div>

        {/* 3. Last Sync */}
        <div className="p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF]">
            <Clock className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
            <span>Последняя синхронизация</span>
          </div>
          <div className="font-mono text-sm sm:text-base font-semibold text-white tabular-nums">
            {formatDateTimeRu(status?.lastSuccessfulSyncAt)}
          </div>
          <div className="text-xs text-[#9CA3AF] tabular-nums">
            {status?.isSyncing
              ? 'Идёт проверка источников...'
              : `Интервал: каждые ${status?.syncIntervalMinutes ?? 30} мин`}
          </div>
        </div>

        {/* 4. Service Health */}
        <div className="p-5 flex flex-col justify-between gap-2">
          <div className="text-xs font-medium text-[#9CA3AF]">
            Состояние сервиса
          </div>
          {status?.isSyncing ? (
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F74C00]">
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              <span>Синхронизация источников</span>
            </div>
          ) : status?.serviceHealthy ? (
            <div className="flex items-center gap-2 text-sm font-semibold text-[#22C55E]">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Работает стабильно</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm font-semibold text-[#EF4444]">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Требуется проверка источников</span>
            </div>
          )}
          <div className="text-xs text-[#9CA3AF]">
            Каналы: Stable и Beta (без Nightly)
          </div>
        </div>
      </div>

      {status?.lastError && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-2.5 text-xs text-[#FCD34D]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">Предупреждение синхронизации:</span>{' '}
            <span>{status.lastError}</span>
          </div>
        </div>
      )}
    </section>
  );
}
