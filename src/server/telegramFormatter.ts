import type {
  ReleaseNotesSections,
  ReleaseRecord,
  TranslatedReleaseNotes,
} from '../shared/types.ts';

export const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

export type TelegramNotificationEvent =
  | 'new_stable'
  | 'promoted_stable'
  | 'new_beta';

export function escapeTelegramHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeHref(url: string): string {
  return url.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

export function isValidSafeUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatInlineCodeTelegramHtml(text: string): string {
  // Convert markdown `code` spans into Telegram <code>...</code> safely
  const parts = text.split(/(`[^`\n]+`)/g);
  return parts
    .map((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        const inner = part.slice(1, -1);
        return `<code>${escapeTelegramHtml(inner)}</code>`;
      }
      return escapeTelegramHtml(part);
    })
    .join('');
}

const RU_MONTHS_SHORT = [
  'янв.',
  'фев.',
  'мар.',
  'апр.',
  'мая',
  'июн.',
  'июл.',
  'авг.',
  'сен.',
  'окт.',
  'ноя.',
  'дек.',
];

export function formatIsoDateRussian(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = RU_MONTHS_SHORT[monthIdx];
  if (!month) return isoDate;
  return `${day} ${month} ${year} г.`;
}

function fallbackSectionsFromEnglish(
  notes: ReleaseNotesSections | null
): TranslatedReleaseNotes | null {
  if (!notes) return null;
  const take = (arr: { text: string }[], limit: number) =>
    arr
      .slice(0, limit)
      .map((item) => item.text.trim())
      .filter(Boolean);

  const result: TranslatedReleaseNotes = {
    highlights: take(notes.highlights, 6),
    compiler: take(notes.compiler, 4),
    libraries: take(notes.libraries, 6),
    cargo: take(notes.cargo, 4),
    bugFixes: take(notes.bugFixes, 3),
  };

  const hasAny =
    result.highlights.length > 0 ||
    result.compiler.length > 0 ||
    result.libraries.length > 0 ||
    result.cargo.length > 0 ||
    result.bugFixes.length > 0;

  return hasAny ? result : null;
}

export function formatTelegramReleaseMessage(params: {
  release: ReleaseRecord;
  eventType: TelegramNotificationEvent;
  translatedNotes?: TranslatedReleaseNotes | null;
  appUrl?: string | null;
}): string {
  const { release, eventType, translatedNotes, appUrl } = params;
  const lines: string[] = [];

  if (eventType === 'promoted_stable') {
    lines.push(
      `🚀 <b>Beta → Stable: вышел Rust ${escapeTelegramHtml(release.version)}</b>`
    );
  } else if (eventType === 'new_stable') {
    lines.push(
      `🦀 <b>Новый стабильный релиз Rust ${escapeTelegramHtml(release.version)}</b>`
    );
  } else {
    lines.push(
      `🧪 <b>Новая Beta-сборка Rust ${escapeTelegramHtml(release.version)}</b>`
    );
  }

  lines.push('');

  if (eventType === 'new_beta') {
    lines.push(
      `<b>Дата сборки:</b> ${escapeTelegramHtml(formatIsoDateRussian(release.releaseDate))}`
    );
    if (release.expectedStableDate) {
      lines.push(
        `<b>Ожидаемый переход в Stable (${escapeTelegramHtml(release.baseVersion)}):</b> ${escapeTelegramHtml(formatIsoDateRussian(release.expectedStableDate))}`
      );
    }
    if (release.cargoVersion) {
      lines.push(
        `<b>Cargo:</b> <code>${escapeTelegramHtml(release.cargoVersion)}</code>`
      );
    }
    if (release.betaBuilds.length > 1) {
      lines.push(
        `<b>Сборок в ветке:</b> ${release.betaBuilds.length} (последняя: <code>${escapeTelegramHtml(release.version)}</code>)`
      );
    }
    lines.push('');
    lines.push(
      'Подробный список изменений появится в <code>RELEASES.md</code> после стабилизации ветки.'
    );
  } else {
    lines.push(
      `<b>Дата выпуска:</b> ${escapeTelegramHtml(formatIsoDateRussian(release.releaseDate))}`
    );
    if (release.cargoVersion) {
      lines.push(
        `<b>Cargo:</b> <code>${escapeTelegramHtml(release.cargoVersion)}</code>`
      );
    }
    if (release.promotedFromBeta && release.betaBuilds.length > 0) {
      lines.push(
        `<b>Путь из Beta:</b> ${release.betaBuilds.length} сб. (${escapeTelegramHtml(release.betaBuilds.join(', '))})`
      );
    }

    const sections =
      translatedNotes ?? fallbackSectionsFromEnglish(release.notes);
    const isTranslated = Boolean(translatedNotes);

    const blocks: Array<{ title: string; items: string[] }> = sections
      ? [
          { title: 'Главное и язык', items: sections.highlights },
          { title: 'Компилятор', items: sections.compiler },
          { title: 'Библиотеки (std)', items: sections.libraries },
          { title: 'Cargo', items: sections.cargo },
          { title: 'Исправления и совместимость', items: sections.bugFixes },
        ].filter((b) => b.items.length > 0)
      : [];

    if (blocks.length > 0) {
      lines.push('');
      lines.push(
        isTranslated
          ? '<b>Основные изменения из RELEASES.md:</b>'
          : '<b>Основные изменения из RELEASES.md (оригинал):</b>'
      );

      for (const block of blocks) {
        lines.push('');
        lines.push(`<b>${escapeTelegramHtml(block.title)}</b>`);
        for (const item of block.items) {
          lines.push(`• ${formatInlineCodeTelegramHtml(item)}`);
        }
      }
    } else if (release.summary) {
      lines.push('');
      lines.push(formatInlineCodeTelegramHtml(release.summary));
    }
  }

  const linkParts: string[] = [];
  if (isValidSafeUrl(release.blogUrl)) {
    linkParts.push(
      `<a href="${escapeHref(release.blogUrl)}">Официальный анонс</a>`
    );
  }
  const releasesMdUrl = `https://github.com/rust-lang/rust/blob/master/RELEASES.md#version-${release.baseVersion.replaceAll('.', '')}-${release.releaseDate}`;
  if (eventType !== 'new_beta') {
    linkParts.push(`<a href="${escapeHref(releasesMdUrl)}">RELEASES.md</a>`);
  } else if (isValidSafeUrl(release.releaseNotesUrl)) {
    linkParts.push(
      `<a href="${escapeHref(release.releaseNotesUrl)}">Rust Forge</a>`
    );
  }

  if (isValidSafeUrl(appUrl)) {
    const cleanBase = appUrl.replace(/\/+$/, '');
    const trackerUrl = `${cleanBase}/releases/${encodeURIComponent(release.version)}`;
    linkParts.push(
      `<a href="${escapeHref(trackerUrl)}">Открыть в трекере</a>`
    );
  }

  const footer =
    linkParts.length > 0 ? `\n\n${linkParts.join(' · ')}` : '';
  const body = lines.join('\n');
  const full = `${body}${footer}`;

  if (full.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
    return full;
  }

  // Safely truncate at line boundary before footer so HTML tags never get sliced mid-tag
  const maxBodyLen = Math.max(
    400,
    TELEGRAM_MAX_MESSAGE_LENGTH - footer.length - 48
  );
  const bodyLines = body.split('\n');
  const kept: string[] = [];
  let currentLen = 0;

  for (const line of bodyLines) {
    const nextLen = currentLen + line.length + 1;
    if (nextLen > maxBodyLen) {
      break;
    }
    kept.push(line);
    currentLen = nextLen;
  }

  // Drop trailing empty line or orphan section header
  while (
    kept.length > 0 &&
    (kept[kept.length - 1] === '' ||
      (kept[kept.length - 1].startsWith('<b>') &&
        kept[kept.length - 1].endsWith('</b>')))
  ) {
    kept.pop();
  }

  kept.push('• …полный список изменений доступен по ссылке ниже.');
  return `${kept.join('\n')}${footer}`;
}

export type BotCommand = 'start' | 'stop' | 'status' | 'help' | null;

export function parseTelegramCommand(text: string | undefined | null): BotCommand {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const firstToken = trimmed.split(/\s+/)[0]?.toLowerCase() ?? '';
  // Strip @bot_username suffix if present
  const cmd = firstToken.split('@')[0];
  if (cmd === '/start') return 'start';
  if (cmd === '/stop') return 'stop';
  if (cmd === '/status') return 'status';
  if (cmd === '/help') return 'help';
  return null;
}
