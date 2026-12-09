import {
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  GitBranch,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type { SyncRunRecord, SyncStatusSummary } from '../shared/types';
import { formatDateTimeRu, formatIsoDateRu } from '../utils/formatters';

interface InfoPageProps {
  status: SyncStatusSummary | null;
}

interface OfficialSourceItem {
  key: 'stableToml' | 'betaToml' | 'blogReleasesJson' | 'forge' | 'releasesMd';
  name: string;
  url: string;
  displayHost: string;
  purpose: string;
  fieldsExtracted: string;
}

const OFFICIAL_SOURCES: OfficialSourceItem[] = [
  {
    key: 'stableToml',
    name: 'Stable Channel Manifest',
    url: 'https://static.rust-lang.org/dist/channel-rust-stable.toml',
    displayHost: 'static.rust-lang.org/dist/channel-rust-stable.toml',
    purpose: 'Эталонный TOML-манифест текущего стабильного канала Rust.',
    fieldsExtracted: 'Версия rustc, версия Cargo, дата сборки, git commit hash',
  },
  {
    key: 'betaToml',
    name: 'Beta Channel Manifest',
    url: 'https://static.rust-lang.org/dist/channel-rust-beta.toml',
    displayHost: 'static.rust-lang.org/dist/channel-rust-beta.toml',
    purpose: 'Актуальная предрелизная ветка Beta для отслеживания новых сборок.',
    fieldsExtracted: 'Текущий номер сборки (beta.N), Cargo, дата ветки, commit hash',
  },
  {
    key: 'blogReleasesJson',
    name: 'Rust Blog Releases Index',
    url: 'https://blog.rust-lang.org/',
    displayHost: 'blog.rust-lang.org/releases.json',
    purpose: 'Полный исторический индекс официальных анонсов Stable-версий с Rust 1.0.',
    fieldsExtracted: 'Номер версии, заголовок анонса, точная ссылка и дата публикации',
  },
  {
    key: 'forge',
    name: 'Rust Forge Release Schedule',
    url: 'https://forge.rust-lang.org/',
    displayHost: 'forge.rust-lang.org',
    purpose: 'Официальная документация по 6-недельному циклу выпуска и календарь релизов.',
    fieldsExtracted: 'Даты ветвления Beta и плановая дата перехода Beta в Stable',
  },
  {
    key: 'releasesMd',
    name: 'Official RELEASES.md',
    url: 'https://github.com/rust-lang/rust/blob/master/RELEASES.md',
    displayHost: 'github.com/rust-lang/rust/blob/master/RELEASES.md',
    purpose: 'Подробный журнал изменений каждой стабильной версии в репозитории Rust.',
    fieldsExtracted: 'Язык, компилятор, std, Cargo, платформы, исправления, PR-ссылки',
  },
];

function formatSourceState(raw: string | undefined): {
  label: string;
  ok: boolean | null;
} {
  if (!raw) return { label: 'Ожидает проверки', ok: null };
  if (raw.startsWith('ok:')) {
    return { label: `Доступен (${raw.slice(3)})`, ok: true };
  }
  if (raw === 'ok') {
    return { label: 'Доступен', ok: true };
  }
  if (raw === 'fallback_schedule') {
    return { label: 'Расписание 6-недельного цикла', ok: true };
  }
  if (raw.startsWith('error:')) {
    return { label: 'Ошибка запроса', ok: false };
  }
  return { label: raw, ok: null };
}

function getRunStatusLabel(runStatus: SyncRunRecord['status']): {
  label: string;
  colorClass: string;
} {
  switch (runStatus) {
    case 'success':
      return { label: 'Успешно', colorClass: 'text-[#22C55E]' };
    case 'partial_error':
      return { label: 'Частично', colorClass: 'text-[#F59E0B]' };
    case 'running':
      return { label: 'Выполняется', colorClass: 'text-[#F74C00]' };
    case 'error':
      return { label: 'Ошибка', colorClass: 'text-[#EF4444]' };
  }
}

export function InfoPage({ status }: InfoPageProps) {
  const latestSourceDetails = status?.recentSyncRuns?.[0]?.sourceDetails ?? null;
  const recentRuns = status?.recentSyncRuns ?? [];
  const schedule = status?.schedule ?? null;

  return (
    <div className="py-8 space-y-8">
      <div className="border-b border-white/[0.08] pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Информация о системе
        </h1>
        <p className="mt-1 text-sm text-[#9CA3AF] max-w-3xl">
          Устройство 6-недельного цикла релизов Rust, механика серверной синхронизации в SQLite, журнал проверок и перечень официальных источников.
        </p>
      </div>

      {/* 1. Release Train & Sync Architecture */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* 6-Week Release Train */}
        <section
          aria-labelledby="train-heading"
          className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3">
            <GitBranch className="w-4 h-4 text-[#F74C00] shrink-0" aria-hidden="true" />
            <h2 id="train-heading" className="text-base font-bold text-white">
              6-недельный цикл релизов Rust
            </h2>
          </div>

          <p className="text-sm text-[#D1D5DB] leading-relaxed">
            Язык Rust выпускается по фиксированному 6-недельному расписанию (модель релизного поезда от версии 1.5.0). Каждые 6 недель текущая ветка Beta становится новым Stable, а из main ответвляется следующая Beta.
          </p>

          {schedule && (
            <dl className="space-y-3 text-sm pt-1">
              <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] pb-2.5">
                <dt className="text-[#9CA3AF]">Текущий поезд Stable</dt>
                <dd className="font-mono text-xs sm:text-sm font-semibold text-white tabular-nums text-right">
                  {status?.currentStable ?? schedule.stableVersion} (от{' '}
                  {formatIsoDateRu(status?.currentStableDate ?? schedule.stableReleaseDate)})
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] pb-2.5">
                <dt className="text-[#9CA3AF]">Текущая ветка Beta</dt>
                <dd className="font-mono text-xs sm:text-sm font-semibold text-[#F59E0B] tabular-nums text-right">
                  {status?.currentBeta ?? schedule.betaVersion}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] pb-2.5">
                <dt className="text-[#9CA3AF]">Ответвление Beta от main</dt>
                <dd className="font-mono text-xs sm:text-sm font-semibold text-white tabular-nums text-right">
                  {formatIsoDateRu(schedule.betaBranchDate)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#9CA3AF]">Следующий Stable ({schedule.betaVersion})</dt>
                <dd className="font-mono text-xs sm:text-sm font-semibold text-[#22C55E] tabular-nums text-right">
                  {formatIsoDateRu(schedule.betaExpectedStableDate)}
                </dd>
              </div>
            </dl>
          )}

          <p className="text-xs text-[#9CA3AF] leading-relaxed border-t border-white/[0.06] pt-3">
            Ежедневные сборки Nightly намеренно исключены на уровне парсера и базы данных: трекер фиксирует только стабильные релизы и ветку Beta.
          </p>
        </section>

        {/* Sync Architecture & Guarantees */}
        <section
          aria-labelledby="sync-arch-heading"
          className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-white/[0.06] pb-3">
            <Database className="w-4 h-4 text-[#F74C00] shrink-0" aria-hidden="true" />
            <h2 id="sync-arch-heading" className="text-base font-bold text-white">
              Автоматизация и хранение в SQLite
            </h2>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] pb-2.5">
              <dt className="text-[#9CA3AF]">Серверный планировщик</dt>
              <dd className="font-mono text-xs sm:text-sm font-semibold text-white tabular-nums text-right">
                Cron каждые {status?.syncIntervalMinutes ?? 30} минут
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] pb-2.5">
              <dt className="text-[#9CA3AF]">Сетевая устойчивость</dt>
              <dd className="text-xs sm:text-sm font-medium text-[#ECEEF2] text-right">
                До 3 попыток с задержкой, таймаут 15 сек
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.05] pb-2.5">
              <dt className="text-[#9CA3AF]">База данных</dt>
              <dd className="font-mono text-xs sm:text-sm font-semibold text-white tabular-nums text-right">
                SQLite WAL ({status?.totalStableCount ?? 0} Stable · {status?.totalBetaCount ?? 0} Beta)
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-[#9CA3AF]">Последняя проверка</dt>
              <dd className="font-mono text-xs sm:text-sm font-semibold text-white tabular-nums text-right">
                {formatDateTimeRu(status?.lastSuccessfulSyncAt)}
              </dd>
            </div>
          </dl>

          <ul className="space-y-2 border-t border-white/[0.06] pt-3 text-xs text-[#9CA3AF] leading-relaxed">
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Защита от дубликатов: уникальным ключом служит базовая версия (<code className="font-mono text-[#ECEEF2]">1.101.0</code>). Новые сборки <code className="font-mono text-[#ECEEF2]">beta.N</code> дополняют существующую запись.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Переход Beta → Stable: при выходе стабильного релиза запись переводится в Stable с сохранением истории сборок Beta, а не дублируется.
              </span>
            </li>
          </ul>
        </section>
      </div>

      {/* Telegram Notifications Read-Only Status */}
      <section
        aria-labelledby="telegram-heading"
        className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#F74C00] shrink-0" aria-hidden="true" />
            <h2 id="telegram-heading" className="text-base font-bold text-white">
              Уведомления в Telegram-бот
            </h2>
          </div>
          <span
            className={`text-xs font-mono ${
              status?.telegram?.configured ? 'text-[#22C55E]' : 'text-[#9CA3AF]'
            }`}
          >
            {status?.telegram?.configured
              ? status.telegram.botUsername
                ? `@${status.telegram.botUsername} · Активен`
                : 'Бот подключён'
              : 'Ожидает токен сервера'}
          </span>
        </div>

        <p className="text-sm text-[#D1D5DB] leading-relaxed">
          При появлении новой версии Stable, переходе Beta → Stable или выходе новой сборки Beta сервер автоматически переводит ключевые пункты официального <code className="font-mono text-[#ECEEF2]">RELEASES.md</code> на русский язык и отправляет сводку подписчикам бота.
        </p>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-xs sm:text-sm">
          <div className="rounded-lg border border-white/[0.06] bg-[#0D0F12]/60 px-3.5 py-2.5">
            <dt className="text-xs text-[#9CA3AF]">Получатели</dt>
            <dd className="mt-1 font-mono font-semibold text-white tabular-nums">
              {status?.telegram?.subscribersCount ?? 0} по /start
              {status?.telegram?.hasEnvChatId ? ' + чат сервера' : ''}
            </dd>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0D0F12]/60 px-3.5 py-2.5">
            <dt className="text-xs text-[#9CA3AF]">Последняя отправка</dt>
            <dd className="mt-1 font-mono font-semibold text-white tabular-nums">
              {status?.telegram?.lastSentAt
                ? formatDateTimeRu(status.telegram.lastSentAt)
                : 'Новых релизов не было'}
            </dd>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#0D0F12]/60 px-3.5 py-2.5">
            <dt className="text-xs text-[#9CA3AF]">Команды в боте</dt>
            <dd className="mt-1 font-mono font-semibold text-[#ECEEF2]">
              /start · /status · /stop
            </dd>
          </div>
        </dl>
      </section>

      {/* 2. Official Sources */}
      <section
        aria-labelledby="sources-heading"
        className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div>
            <h2 id="sources-heading" className="text-base sm:text-lg font-bold text-white">
              Источники
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Все версии, даты и Release Notes загружаются напрямую из официальной инфраструктуры проекта Rust
            </p>
          </div>
          <span className="text-xs font-mono text-[#9CA3AF] tabular-nums">
            5 официальных источников
          </span>
        </div>

        <ul className="divide-y divide-white/[0.06]">
          {OFFICIAL_SOURCES.map((source) => {
            const state = formatSourceState(latestSourceDetails?.[source.key]);

            return (
              <li
                key={source.key}
                className="py-4 first:pt-4 last:pb-1 flex flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-6"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-[#F74C00] transition-colors"
                    >
                      <span>{source.name}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                    <span className="font-mono text-xs text-[#6B7280] max-w-full truncate">
                      {source.displayHost}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#D1D5DB] leading-relaxed">
                    {source.purpose}
                  </p>
                  <p className="text-xs text-[#9CA3AF]">
                    Извлекаемые данные: {source.fieldsExtracted}
                  </p>
                </div>

                <div className="shrink-0 md:text-right">
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      state.ok === true
                        ? 'text-[#22C55E]'
                        : state.ok === false
                          ? 'text-[#EF4444]'
                          : 'text-[#9CA3AF]'
                    }`}
                  >
                    {state.label}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 3. Real Server Sync History Log */}
      <section
        aria-labelledby="sync-log-heading"
        className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#F74C00] shrink-0" aria-hidden="true" />
            <h2 id="sync-log-heading" className="text-base sm:text-lg font-bold text-white">
              Журнал последних синхронизаций сервера
            </h2>
          </div>
          <span className="text-xs text-[#9CA3AF]">
            Таблица <code className="font-mono">sync_runs</code> в SQLite
          </span>
        </div>

        {recentRuns.length === 0 ? (
          <p className="mt-4 text-sm text-[#9CA3AF]">
            Записи о синхронизациях пока отсутствуют.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#9CA3AF]">
                  <th className="py-2.5 pr-4 font-medium">Время завершения</th>
                  <th className="py-2.5 pr-4 font-medium">Статус</th>
                  <th className="py-2.5 pr-4 font-medium">Stable</th>
                  <th className="py-2.5 pr-4 font-medium">Beta</th>
                  <th className="py-2.5 text-right font-medium">Изменения</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] tabular-nums">
                {recentRuns.map((run) => {
                  const runMeta = getRunStatusLabel(run.status);
                  return (
                    <tr key={run.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-4 font-mono text-xs text-[#ECEEF2] whitespace-nowrap">
                        {formatDateTimeRu(run.finishedAt ?? run.startedAt)}
                      </td>
                      <td className={`py-2.5 pr-4 text-xs font-semibold whitespace-nowrap ${runMeta.colorClass}`}>
                        {runMeta.label}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-[#D1D5DB] whitespace-nowrap">
                        {run.stableVersion ?? '—'}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-[#D1D5DB] whitespace-nowrap">
                        {run.betaVersion ?? '—'}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs text-[#9CA3AF] whitespace-nowrap">
                        +{run.addedCount} / ~{run.updatedCount} / ^{run.promotedCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
