import test from 'node:test';
import assert from 'node:assert/strict';
import type { ReleaseRecord } from '../shared/types.ts';
import {
  escapeTelegramHtml,
  formatTelegramReleaseMessage,
  parseTelegramCommand,
  TELEGRAM_MAX_MESSAGE_LENGTH,
} from './telegramFormatter.ts';

function makeRelease(overrides: Partial<ReleaseRecord> = {}): ReleaseRecord {
  return {
    id: 1,
    baseVersion: '1.101.0',
    version: '1.101.0',
    channel: 'stable',
    status: 'promoted_stable',
    releaseDate: '2026-12-24',
    betaFirstSeenDate: '2026-11-12',
    betaVersion: '1.101.0-beta.5',
    betaBuilds: ['1.101.0-beta.3', '1.101.0-beta.5'],
    expectedStableDate: '2026-12-24',
    promotedFromBeta: true,
    promotedAt: '2026-12-24',
    cargoVersion: '0.102.0',
    gitCommitHash: 'abc123456',
    summary: 'Stabilize async traits',
    blogUrl: 'https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/',
    releaseNotesUrl: 'https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/',
    notes: {
      highlights: [
        {
          text: 'Stabilize `Vec<T, A>` and `&mut T` improvements',
          subItems: [],
          links: [],
        },
      ],
      compiler: [],
      libraries: [],
      cargo: [],
      bugFixes: [],
      platformSupport: [],
      compatibility: [],
      rustdoc: [],
    },
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
    ...overrides,
  };
}

test('escapeTelegramHtml escapes generics and ampersands safely', () => {
  assert.equal(escapeTelegramHtml('Vec<T, A> & Option<T>'), 'Vec&lt;T, A&gt; &amp; Option&lt;T&gt;');
});

test('formatTelegramReleaseMessage formats Russian translated promoted Stable message safely', () => {
  const msg = formatTelegramReleaseMessage({
    release: makeRelease(),
    eventType: 'promoted_stable',
    translatedNotes: {
      highlights: ['Стабилизированы улучшения для `Vec<T, A>` и `&mut T`'],
      compiler: ['Ускорена инкрементальная пересборка.'],
      libraries: [],
      cargo: ['Добавлен флаг `--timings`.'],
      bugFixes: [],
    },
    appUrl: 'https://tracker.example.com',
  });

  assert.ok(msg.includes('Beta → Stable: вышел Rust 1.101.0'));
  assert.ok(msg.includes('<code>Vec&lt;T, A&gt;</code>'));
  assert.ok(msg.includes('<code>&amp;mut T</code>'));
  assert.ok(msg.includes('Основные изменения из RELEASES.md:'));
  assert.ok(msg.includes('https://tracker.example.com/releases/1.101.0'));
  assert.ok(msg.length <= TELEGRAM_MAX_MESSAGE_LENGTH);
});

test('formatTelegramReleaseMessage truncates oversized notes within Telegram 4096-char limit without slicing HTML tags', () => {
  const longItems = Array.from({ length: 60 }, (_, idx) =>
    `Пункт изменения #${idx + 1}: стабилизирован метод \`Slice::split_first_${idx}<T>\` для работы со срезами и буферами.`
  );

  const msg = formatTelegramReleaseMessage({
    release: makeRelease(),
    eventType: 'new_stable',
    translatedNotes: {
      highlights: longItems,
      compiler: longItems,
      libraries: longItems,
      cargo: [],
      bugFixes: [],
    },
  });

  assert.ok(msg.length <= TELEGRAM_MAX_MESSAGE_LENGTH);
  assert.ok(msg.includes('полный список изменений доступен по ссылке ниже'));
  // Every opened <b> or <code> must be closed
  assert.equal((msg.match(/<b>/g) ?? []).length, (msg.match(/<\/b>/g) ?? []).length);
  assert.equal((msg.match(/<code>/g) ?? []).length, (msg.match(/<\/code>/g) ?? []).length);
});

test('parseTelegramCommand handles standard and @bot commands', () => {
  assert.equal(parseTelegramCommand('/start'), 'start');
  assert.equal(parseTelegramCommand('/start@rust_tracker_bot'), 'start');
  assert.equal(parseTelegramCommand('/status'), 'status');
  assert.equal(parseTelegramCommand('/stop'), 'stop');
  assert.equal(parseTelegramCommand('hello'), null);
});
