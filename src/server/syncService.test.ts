import test from 'node:test';
import assert from 'node:assert/strict';
import { ReleaseDatabase } from './db.ts';
import { RustSyncService } from './syncService.ts';

test('RustSyncService automatic sync, retry recovery, nightly exclusion, and Beta->Stable promotion', async () => {
  const db = new ReleaseDatabase(':memory:');
  const syncService = new RustSyncService(db);

  const originalFetch = globalThis.fetch;
  let phase: 'initial' | 'promoted' = 'initial';
  let stableAttemptCount = 0;

  globalThis.fetch = (async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    if (url.includes('channel-rust-stable.toml')) {
      stableAttemptCount += 1;
      // Simulate transient 503 on very first attempt to prove automatic retry works
      if (stableAttemptCount === 1) {
        return new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });
      }
      if (phase === 'initial') {
        return new Response(
          `manifest-version = "2"\ndate = "2026-11-12"\n[pkg.rust]\nversion = "1.100.0 (0ef1bc386 2026-11-09)"\ngit_commit_hash = "0ef1bc386"\n[pkg.cargo]\nversion = "0.101.0 (3acc79c0c 2026-11-05)"\n`,
          { status: 200 }
        );
      }
      return new Response(
        `manifest-version = "2"\ndate = "2026-12-24"\n[pkg.rust]\nversion = "1.101.0 (abc999999 2026-12-22)"\ngit_commit_hash = "abc999999"\n[pkg.cargo]\nversion = "0.102.0 (def888888 2026-12-20)"\n`,
        { status: 200 }
      );
    }

    if (url.includes('channel-rust-beta.toml')) {
      if (phase === 'initial') {
        return new Response(
          `manifest-version = "2"\ndate = "2026-11-23"\n[pkg.rust]\nversion = "1.101.0-beta.3 (f47eed4a8 2026-11-22)"\ngit_commit_hash = "f47eed4a8"\n[pkg.cargo]\nversion = "0.102.0-beta.3 (111443f3d 2026-11-05)"\n`,
          { status: 200 }
        );
      }
      return new Response(
        `manifest-version = "2"\ndate = "2026-12-24"\n[pkg.rust]\nversion = "1.102.0-beta.1 (999111222 2026-12-23)"\ngit_commit_hash = "999111222"\n[pkg.cargo]\nversion = "0.103.0-beta.1 (888111222 2026-12-22)"\n`,
        { status: 200 }
      );
    }

    if (url.includes('releases.json')) {
      const releases =
        phase === 'initial'
          ? [{ title: 'Announcing Rust 1.100.0', url: '2026/11/12/Rust-1.100.0/' }]
          : [
              { title: 'Announcing Rust 1.101.0', url: '2026/12/24/Rust-1.101.0/' },
              { title: 'Announcing Rust 1.100.0', url: '2026/11/12/Rust-1.100.0/' },
              { title: 'Announcing Rust 1.103.0-nightly', url: '2026/12/25/nightly/' },
            ];
      return new Response(JSON.stringify({ releases }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('RELEASES.md')) {
      return new Response(
        `Version 1.101.0 (2026-12-24)\n============================\n\nLanguage\n--------\n- Stabilize async traits\n\nVersion 1.100.0 (2026-11-12)\n============================\n\nLanguage\n--------\n- Stabilize never type\n`,
        { status: 200 }
      );
    }

    return new Response('<html>Rust Forge</html>', { status: 200 });
  }) as typeof fetch;

  try {
    // 1. Start scheduler -> triggers automatic startup sync + registers */30 cron
    syncService.startScheduler();

    // Wait for initial automatic boot sync to complete
    for (let i = 0; i < 40; i++) {
      const status = syncService.getStatus();
      if (!status.isSyncing && status.lastSuccessfulSyncAt) break;
      await new Promise((r) => setTimeout(r, 50));
    }

    const afterBoot = syncService.getStatus();
    assert.equal(afterBoot.serviceHealthy, true);
    assert.equal(afterBoot.currentStable, '1.100.0');
    assert.equal(afterBoot.currentBeta, '1.101.0-beta.3');
    assert.equal(afterBoot.totalStableCount, 1);
    assert.equal(afterBoot.totalBetaCount, 1);
    assert.equal(afterBoot.syncIntervalMinutes, 30);
    assert.ok(stableAttemptCount >= 2, 'Should have retried transient 503');

    // 2. Advance upstream channels so 1.101.0-beta.3 promotes to Stable 1.101.0 and 1.102.0-beta.1 appears
    phase = 'promoted';
    const scheduledResult = await syncService.runSync('scheduled');
    assert.equal(scheduledResult.started, true);
    assert.equal(scheduledResult.status.currentStable, '1.101.0');
    assert.equal(scheduledResult.status.currentBeta, '1.102.0-beta.1');
    assert.equal(scheduledResult.status.totalStableCount, 2);

    const allReleases = db.getReleases({ channel: 'all' });
    assert.equal(allReleases.length, 3);
    assert.equal(
      allReleases.some((r) => r.version.includes('nightly')),
      false
    );

    const promoted = db.getReleaseByVersion('1.101.0');
    assert.ok(promoted);
    assert.equal(promoted.channel, 'stable');
    assert.equal(promoted.status, 'promoted_stable');
    assert.equal(promoted.promotedFromBeta, true);
    assert.equal(promoted.betaVersion, '1.101.0-beta.3');
  } finally {
    syncService.stopScheduler();
    globalThis.fetch = originalFetch;
    db.close();
  }
});

import { TelegramService } from './telegramService.ts';

test('RustSyncService + TelegramService skips initial seed spam and sends Russian RELEASES.md alerts on new updates', async () => {
  const db = new ReleaseDatabase(':memory:');
  const sentMessages: Array<{ chat_id: string; text: string }> = [];
  let updatesServed = false;

  const mockTelegramFetch = (async (
    input: string | URL | Request,
    init?: RequestInit
  ): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/getMe')) {
      return new Response(
        JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: 'rust_tracker_test_bot' } }),
        { status: 200 }
      );
    }
    if (url.endsWith('/getUpdates')) {
      const updates = updatesServed
        ? []
        : [
            {
              update_id: 1001,
              message: {
                message_id: 1,
                text: '/start',
                chat: { id: 777001, type: 'private', username: 'rustacean', first_name: 'Damir' },
              },
            },
          ];
      updatesServed = true;
      return new Response(JSON.stringify({ ok: true, result: updates }), { status: 200 });
    }
    if (url.endsWith('/sendMessage')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { chat_id: string; text: string };
      sentMessages.push({ chat_id: String(body.chat_id), text: body.text });
      return new Response(JSON.stringify({ ok: true, result: { message_id: sentMessages.length } }), {
        status: 200,
      });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 404 });
  }) as typeof fetch;

  const telegram = new TelegramService(db, {
    botToken: '000000:TEST_BOT_TOKEN',
    fetchFn: mockTelegramFetch,
    translateNotes: async () => ({
      highlights: ['Стабилизированы `async` типажи'],
      compiler: [],
      libraries: ['Добавлен `Vec<T>::pop_if`'],
      cargo: [],
      bugFixes: [],
    }),
  });

  const syncService = new RustSyncService(db, telegram);
  const originalFetch = globalThis.fetch;
  let phase: 'seed' | 'update' = 'seed';

  globalThis.fetch = (async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    if (url.includes('channel-rust-stable.toml')) {
      const ver =
        phase === 'seed'
          ? '1.100.0 (0ef1bc386 2026-11-09)'
          : '1.101.0 (abc999999 2026-12-22)';
      const date = phase === 'seed' ? '2026-11-12' : '2026-12-24';
      return new Response(
        `manifest-version = "2"\ndate = "${date}"\n[pkg.rust]\nversion = "${ver}"\ngit_commit_hash = "abc"\n[pkg.cargo]\nversion = "0.102.0 (def 2026-12-20)"\n`,
        { status: 200 }
      );
    }
    if (url.includes('channel-rust-beta.toml')) {
      const ver =
        phase === 'seed'
          ? '1.101.0-beta.3 (f47eed4a8 2026-11-22)'
          : '1.102.0-beta.1 (999111222 2026-12-23)';
      const date = phase === 'seed' ? '2026-11-23' : '2026-12-24';
      return new Response(
        `manifest-version = "2"\ndate = "${date}"\n[pkg.rust]\nversion = "${ver}"\ngit_commit_hash = "xyz"\n[pkg.cargo]\nversion = "0.103.0-beta.1 (888 2026-12-22)"\n`,
        { status: 200 }
      );
    }
    if (url.includes('releases.json')) {
      const releases =
        phase === 'seed'
          ? [{ title: 'Announcing Rust 1.100.0', url: '2026/11/12/Rust-1.100.0/' }]
          : [
              { title: 'Announcing Rust 1.101.0', url: '2026/12/24/Rust-1.101.0/' },
              { title: 'Announcing Rust 1.100.0', url: '2026/11/12/Rust-1.100.0/' },
            ];
      return new Response(JSON.stringify({ releases }), { status: 200 });
    }
    if (url.includes('RELEASES.md')) {
      return new Response(
        `Version 1.101.0 (2026-12-24)\n============================\n\nLanguage\n--------\n- Stabilize async traits\n\nLibraries\n---------\n- Add Vec<T>::pop_if\n`,
        { status: 200 }
      );
    }
    return new Response('<html>Rust Forge</html>', { status: 200 });
  }) as typeof fetch;

  try {
    // Subscribe via /start
    await telegram.pollUpdates(() => syncService.getStatus());
    assert.equal(db.getActiveTelegramSubscribersCount(), 1);
    assert.equal(sentMessages.length, 1); // welcome reply to /start
    sentMessages.length = 0;

    // 1. Cold-start seed should NOT send historical release spam
    await syncService.runSync('startup');
    assert.equal(sentMessages.length, 0);

    // 2. New Stable (promoted from Beta) + new Beta triggers Russian alerts once
    phase = 'update';
    await syncService.runSync('scheduled');
    assert.equal(sentMessages.length, 2);
    assert.ok(sentMessages[0].text.includes('Beta → Stable: вышел Rust 1.101.0'));
    assert.ok(sentMessages[0].text.includes('Стабилизированы <code>async</code> типажи'));
    assert.ok(sentMessages[0].text.includes('<code>Vec&lt;T&gt;::pop_if</code>'));
    assert.ok(sentMessages[1].text.includes('Новая Beta-сборка Rust 1.102.0-beta.1'));

    // 3. Re-running sync with identical upstream data sends 0 duplicates
    await syncService.runSync('scheduled');
    assert.equal(sentMessages.length, 2);

    const status = syncService.getStatus();
    assert.equal(status.telegram?.configured, true);
    assert.equal(status.telegram?.subscribersCount, 1);
    assert.ok(status.telegram?.lastSentAt);
  } finally {
    syncService.stopScheduler();
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test('TelegramService startPolling uses long-polling (timeout=25) and aborts cleanly on stopPolling', async () => {
  const db = new ReleaseDatabase(':memory:');
  const timeoutsSeen: number[] = [];
  let abortedCleanly = false;
  let repliedToStatus = false;

  const mockFetch = (async (
    input: string | URL | Request,
    init?: RequestInit
  ): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/getMe')) {
      return new Response(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: 'rust_release_bot' } }), { status: 200 });
    }
    if (url.endsWith('/getUpdates')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { timeout?: number };
      timeoutsSeen.push(Number(body.timeout ?? 0));
      if (timeoutsSeen.length === 1) {
        return new Response(
          JSON.stringify({
            ok: true,
            result: [
              {
                update_id: 500,
                message: {
                  message_id: 1,
                  text: '/status',
                  chat: { id: 12345, type: 'private', username: 'user' },
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      // Second call stays open like real Telegram long-poll until aborted
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          abortedCleanly = true;
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }
    if (url.endsWith('/sendMessage')) {
      repliedToStatus = true;
      return new Response(JSON.stringify({ ok: true, result: { message_id: 2 } }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  const telegram = new TelegramService(db, {
    botToken: '000000:TEST_BOT_TOKEN',
    fetchFn: mockFetch,
  });

  try {
    telegram.startPolling(() => ({
      serviceHealthy: true,
      isSyncing: false,
      currentStable: '1.100.1',
      currentStableDate: '2026-11-27',
      currentBeta: '1.101.0-beta.5',
      currentBetaDate: '2026-12-05',
      nextStableScheduleDate: '2026-12-24',
      schedule: null,
      lastSuccessfulSyncAt: null,
      lastAttemptSyncAt: null,
      lastError: null,
      syncIntervalMinutes: 30,
      totalStableCount: 143,
      totalBetaCount: 1,
      recentSyncRuns: [],
    }));

    for (let i = 0; i < 20; i++) {
      if (repliedToStatus && timeoutsSeen.length >= 2) break;
      await new Promise((r) => setTimeout(r, 25));
    }

    assert.ok(timeoutsSeen.includes(25));
    assert.equal(repliedToStatus, true);

    telegram.stopPolling();
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(abortedCleanly, true);
  } finally {
    telegram.stopPolling();
    db.close();
  }
});

test('TelegramService treats 409 getUpdates conflict as external instance active without error state', async () => {
  const db = new ReleaseDatabase(':memory:');

  const mockFetch = (async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/getUpdates')) {
      return new Response(
        JSON.stringify({
          ok: false,
          error_code: 409,
          description: 'Conflict: terminated by other getUpdates request; make sure that only one bot instance is running',
        }),
        { status: 409 }
      );
    }
    return new Response(JSON.stringify({ ok: true, result: { id: 1, is_bot: true, username: 'rust_release_bot' } }), { status: 200 });
  }) as typeof fetch;

  const telegram = new TelegramService(db, {
    botToken: '000000:TEST_BOT_TOKEN',
    fetchFn: mockFetch,
  });

  try {
    const result = await telegram.pollUpdates(undefined, 0);
    assert.equal(result, -2);
    assert.equal(telegram.getStatusSummary().lastError, null);
  } finally {
    telegram.stopPolling();
    db.close();
  }
});



