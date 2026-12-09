import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  GitCommit,
  Info,
  Package,
} from 'lucide-react';
import { useState } from 'react';
import type { NoteItem, ReleaseRecord } from '../shared/types';
import {
  formatIsoDateRu,
  getChannelLabel,
  getStatusLabel,
  isSafeExternalUrl,
} from '../utils/formatters';

interface ReleaseDetailProps {
  release: ReleaseRecord | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
}

interface NotesSectionBlockProps {
  title: string;
  items: NoteItem[];
  emptyText: string;
}

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[0.85em] text-[#F3F4F6]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function NotesSectionBlock({ title, items, emptyText }: NotesSectionBlockProps) {
  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 sm:p-6">
      <h2 className="text-base font-bold text-white border-b border-white/[0.06] pb-3">
        {title}
      </h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-[#9CA3AF]">{emptyText}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((item, idx) => (
            <li key={idx} className="text-sm text-[#E5E7EB] leading-relaxed">
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="font-mono text-[#F74C00] select-none shrink-0"
                >
                  —
                </span>
                <div className="min-w-0 flex-1">
                  <span>{renderInlineCode(item.text)}</span>
                  {item.links.length > 0 && (
                    <span className="ml-2 inline-flex flex-wrap items-center gap-2">
                      {item.links.slice(0, 2).map((link, lIdx) =>
                        isSafeExternalUrl(link.url) ? (
                          <a
                            key={lIdx}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#F74C00] hover:underline"
                          >
                            <span>Источник</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        ) : null
                      )}
                    </span>
                  )}
                  {item.subItems.length > 0 && (
                    <ul className="mt-2 space-y-1.5 pl-4">
                      {item.subItems.map((sub, sIdx) => (
                        <li
                          key={sIdx}
                          className="text-xs sm:text-sm text-[#9CA3AF] flex items-start gap-2"
                        >
                          <span aria-hidden="true" className="text-[#6B7280] select-none">
                            ·
                          </span>
                          <span>{renderInlineCode(sub)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ReleaseDetail({
  release,
  loading,
  error,
  onBack,
}: ReleaseDetailProps) {
  const [copiedHash, setCopiedHash] = useState(false);

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Clipboard blocked or unavailable
    }
  };

  if (loading && !release) {
    return (
      <div className="py-8 space-y-6">
        <div className="h-5 w-40 rounded bg-white/[0.06] animate-pulse" />
        <div className="h-32 rounded-xl border border-white/[0.08] bg-[#13161B] animate-pulse" />
        <div className="h-48 rounded-xl border border-white/[0.08] bg-[#13161B] animate-pulse" />
      </div>
    );
  }

  if (error || !release) {
    return (
      <div className="py-12">
        <button
          type="button"
          onClick={onBack}
          className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#9CA3AF] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Назад к списку релизов</span>
        </button>

        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] p-8 text-center">
          <h1 className="text-lg font-bold text-white">Релиз не найден</h1>
          <p className="mt-2 text-sm text-[#9CA3AF]">
            {error || 'Запрошенная версия отсутствует в базе данных.'}
          </p>
        </div>
      </div>
    );
  }

  const isBeta = release.channel === 'beta';
  const notes = release.notes;
  const bugFixesCombined = [
    ...(notes?.bugFixes ?? []),
    ...(notes?.compatibility ?? []),
  ];
  const platformAndRustdoc = [
    ...(notes?.platformSupport ?? []),
    ...(notes?.rustdoc ?? []),
  ];
  const hasAnyNotes = Boolean(
    notes &&
      (notes.highlights.length > 0 ||
        notes.compiler.length > 0 ||
        notes.libraries.length > 0 ||
        notes.cargo.length > 0 ||
        bugFixesCombined.length > 0 ||
        platformAndRustdoc.length > 0)
  );

  return (
    <div className="py-8 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#9CA3AF] hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Назад к списку релизов</span>
      </button>

      {/* Top Release Header */}
      <div className="rounded-xl border border-white/[0.08] bg-[#13161B] p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
              <span className={isBeta ? 'text-[#F59E0B]' : 'text-[#22C55E]'}>
                Канал: {getChannelLabel(release.channel)}
              </span>
              <span aria-hidden="true" className="text-[#4B5563]">
                ·
              </span>
              <span className="text-[#9CA3AF]">
                {getStatusLabel(release.status)}
              </span>
            </div>

            <h1 className="mt-2 font-mono text-3xl sm:text-4xl font-bold tracking-tight text-white tabular-nums">
              Rust {release.version}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-[#9CA3AF] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4" aria-hidden="true" />
                Дата публикации: {formatIsoDateRu(release.releaseDate)}
              </span>
              {release.cargoVersion && (
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Package className="w-4 h-4" aria-hidden="true" />
                  Cargo {release.cargoVersion}
                </span>
              )}
              {release.gitCommitHash && (
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <GitCommit className="w-4 h-4" aria-hidden="true" />
                  <span>{release.gitCommitHash.slice(0, 10)}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyHash(release.gitCommitHash!)}
                    aria-label="Скопировать git commit hash"
                    className="text-[#9CA3AF] hover:text-white transition-colors p-0.5"
                  >
                    {copiedHash ? (
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </span>
              )}
            </div>
          </div>

          {/* Source links */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {isSafeExternalUrl(release.releaseNotesUrl) && (
              <a
                href={release.releaseNotesUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[#F74C00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E04400] transition-colors whitespace-nowrap"
              >
                <span>Первоисточник</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
            <a
              href={`https://github.com/rust-lang/rust/blob/master/RELEASES.md#${release.baseVersion}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-[#ECEEF2] hover:border-white/[0.24] transition-colors whitespace-nowrap"
            >
              <span>RELEASES.md</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Beta lifecycle info */}
        {(isBeta || release.promotedFromBeta) && (
          <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-col gap-1.5 text-xs sm:text-sm text-[#D1D5DB]">
            {isBeta && release.expectedStableDate && (
              <div>
                <span className="text-[#9CA3AF]">Планируемый переход в Stable (Rust Forge): </span>
                <span className="font-mono font-semibold text-[#F59E0B] tabular-nums">
                  {formatIsoDateRu(release.expectedStableDate)}
                </span>
              </div>
            )}
            {release.promotedFromBeta && (
              <div>
                <span className="text-[#9CA3AF]">История перехода: </span>
                <span>
                  Отслеживалась в Beta ({release.betaVersion || 'beta'}) с{' '}
                  {formatIsoDateRu(release.betaFirstSeenDate)} → переведена в Stable{' '}
                  {formatIsoDateRu(release.promotedAt)}.
                </span>
              </div>
            )}
            {release.betaBuilds.length > 0 && (
              <div className="font-mono text-xs text-[#9CA3AF]">
                Зафиксированные Beta-сборки: {release.betaBuilds.join(', ')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Honest Notice when detailed notes are not yet published */}
      {!hasAnyNotes && (
        <div className="rounded-xl border border-white/[0.08] bg-[#13161B] p-5 flex items-start gap-3">
          <Info className="w-5 h-5 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-sm text-[#D1D5DB] leading-relaxed">
            <p className="font-semibold text-white">
              Подробные Release Notes ещё не опубликованы в официальном RELEASES.md
            </p>
            <p className="mt-1 text-[#9CA3AF]">
              {isBeta
                ? 'Для активного Beta-канала команда Rust формирует финальный список изменений ближе к дате релиза Stable. Мы отображаем только подтверждённые данные из channel-rust-beta.toml и Rust Forge без генерации фиктивных заметок.'
                : 'Официальный текст изменений для этой версии отсутствует в структурированном виде в RELEASES.md. Используйте ссылку на первоисточник выше для ознакомления с анонсом.'}
            </p>
          </div>
        </div>
      )}

      {/* Structured Release Notes Categories */}
      <div className="grid grid-cols-1 gap-4">
        <NotesSectionBlock
          title="Основные изменения"
          items={notes?.highlights ?? []}
          emptyText="В официальном RELEASES.md для этой версии не выделены отдельные изменения языка или основные пункты."
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <NotesSectionBlock
            title="Изменения компилятора"
            items={notes?.compiler ?? []}
            emptyText="Изменения компилятора не указаны в официальном списке для этой версии."
          />
          <NotesSectionBlock
            title="Изменения стандартной библиотеки"
            items={notes?.libraries ?? []}
            emptyText="Изменения стандартной библиотеки и стабилизированные API не указаны для этой версии."
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <NotesSectionBlock
            title="Изменения Cargo"
            items={notes?.cargo ?? []}
            emptyText="Отдельные изменения Cargo не указаны в RELEASES.md для этой версии."
          />
          <NotesSectionBlock
            title="Исправления ошибок и совместимость"
            items={bugFixesCombined}
            emptyText="Отдельные исправления ошибок или заметки совместимости не указаны для этой версии."
          />
        </div>

        {platformAndRustdoc.length > 0 && (
          <NotesSectionBlock
            title="Поддержка платформ и Rustdoc"
            items={platformAndRustdoc}
            emptyText="Изменения поддержки платформ и Rustdoc отсутствуют."
          />
        )}
      </div>
    </div>
  );
}
