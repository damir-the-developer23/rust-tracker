import type { ReleaseChannel, ReleaseStatus } from '../shared/types';

export function formatIsoDateRu(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Дата не указана';
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export function formatDateTimeRu(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return 'Ещё не выполнялась';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function getChannelLabel(channel: ReleaseChannel): string {
  return channel === 'stable' ? 'Stable' : 'Beta';
}

export function getStatusLabel(status: ReleaseStatus): string {
  switch (status) {
    case 'released':
      return 'Стабильный релиз';
    case 'active_beta':
      return 'Активная Beta';
    case 'promoted_stable':
      return 'Перешла в Stable';
    case 'superseded_beta':
      return 'Предыдущая Beta';
  }
}

export function isSafeExternalUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}
