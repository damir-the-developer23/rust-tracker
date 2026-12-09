import cron, { type ScheduledTask } from 'node-cron';
import type { SyncStatusSummary } from '../shared/types.ts';
import { ReleaseDatabase } from './db.ts';
import {
  computeRustTrainSchedule,
  extractBaseVersion,
  isNightlyVersion,
  parseBlogReleasesJson,
  parseChannelManifest,
  parseReleasesMarkdown,
  type BlogReleaseEntry,
  type ParsedChannelManifest,
  type ParsedReleaseEntry,
} from './rustParser.ts';
import type { TelegramNotificationEvent } from './telegramFormatter.ts';
import { TelegramService } from './telegramService.ts';

const OFFICIAL_SOURCES = {
  stableToml: 'https://static.rust-lang.org/dist/channel-rust-stable.toml',
  betaToml: 'https://static.rust-lang.org/dist/channel-rust-beta.toml',
  blogReleasesJson: 'https://blog.rust-lang.org/releases.json',
  releasesMd:
    'https://raw.githubusercontent.com/rust-lang/rust/master/RELEASES.md',
  forgeUrl: 'https://forge.rust-lang.org/',
} as const;

const SYNC_INTERVAL_MINUTES = 30;

async function fetchWithRetry(
  url: string,
  attempts: number = 3,
  timeoutMs: number = 15000
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'RustReleaseTracker/1.0 (+https://rust-lang.org)',
          Accept: 'text/plain, application/json, text/html, */*',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < attempts) {
        const delayMs = 600 * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to fetch ${url}`);
}

export class RustSyncService {
  private readonly db: ReleaseDatabase;
  private readonly telegram: TelegramService;
  private isSyncing = false;
  private cronTask: ScheduledTask | null = null;
  private lastKnownScheduleDate: string | null = null;

  constructor(db: ReleaseDatabase, telegram?: TelegramService) {
    this.db = db;
    this.telegram = telegram ?? new TelegramService(db);
    this.lastKnownScheduleDate = computeRustTrainSchedule().betaExpectedStableDate;
  }

  public getStatus(): SyncStatusSummary {
    const schedule = computeRustTrainSchedule(new Date());
    this.lastKnownScheduleDate = schedule.betaExpectedStableDate;
    const summary = this.db.getSyncStatusSummary(
      this.isSyncing,
      SYNC_INTERVAL_MINUTES,
      this.lastKnownScheduleDate,
      schedule
    );
    return {
      ...summary,
      telegram: this.telegram.getStatusSummary(),
    };
  }

  public startScheduler(): void {
    if (this.cronTask) return;

    this.telegram.startPolling(() => this.getStatus());

    // Run every 30 minutes automatically on the server
    this.cronTask = cron.schedule('*/30 * * * *', () => {
      void this.runSync('scheduled');
    });

    // Run initial sync on boot
    void this.runSync('startup');
  }

  public stopScheduler(): void {
    this.telegram.stopPolling();
    if (this.cronTask) {
      this.cronTask.stop();
      this.cronTask = null;
    }
  }

  public async runSync(
    trigger: 'startup' | 'scheduled' | 'manual' = 'manual'
  ): Promise<{
    started: boolean;
    status: SyncStatusSummary;
  }> {
    if (this.isSyncing) {
      return { started: false, status: this.getStatus() };
    }

    this.isSyncing = true;
    const runId = this.db.recordSyncStart();
    const errors: string[] = [];
    const sourceDetails: Record<string, string> = {};

    let stableManifest: ParsedChannelManifest | null = null;
    let betaManifest: ParsedChannelManifest | null = null;
    let blogEntries: BlogReleaseEntry[] = [];
    let markdownEntries = new Map<string, ParsedReleaseEntry>();

    try {
      const [stableRes, betaRes, blogRes, mdRes, forgeRes] =
        await Promise.allSettled([
          fetchWithRetry(OFFICIAL_SOURCES.stableToml).then((r) => r.text()),
          fetchWithRetry(OFFICIAL_SOURCES.betaToml).then((r) => r.text()),
          fetchWithRetry(OFFICIAL_SOURCES.blogReleasesJson).then((r) => r.json()),
          fetchWithRetry(OFFICIAL_SOURCES.releasesMd).then((r) => r.text()),
          fetchWithRetry(OFFICIAL_SOURCES.forgeUrl, 2, 8000).then((r) => r.text()),
        ]);

      if (stableRes.status === 'fulfilled') {
        try {
          stableManifest = parseChannelManifest(stableRes.value, 'stable');
          sourceDetails.stableToml = `ok:${stableManifest.cleanVersion}`;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`channel-rust-stable.toml parse error: ${msg}`);
          sourceDetails.stableToml = `error:${msg}`;
        }
      } else {
        const msg = stableRes.reason instanceof Error ? stableRes.reason.message : String(stableRes.reason);
        errors.push(`channel-rust-stable.toml unavailable: ${msg}`);
        sourceDetails.stableToml = `error:${msg}`;
      }

      if (betaRes.status === 'fulfilled') {
        try {
          betaManifest = parseChannelManifest(betaRes.value, 'beta');
          sourceDetails.betaToml = `ok:${betaManifest.cleanVersion}`;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`channel-rust-beta.toml parse error: ${msg}`);
          sourceDetails.betaToml = `error:${msg}`;
        }
      } else {
        const msg = betaRes.reason instanceof Error ? betaRes.reason.message : String(betaRes.reason);
        errors.push(`channel-rust-beta.toml unavailable: ${msg}`);
        sourceDetails.betaToml = `error:${msg}`;
      }

      if (blogRes.status === 'fulfilled') {
        blogEntries = parseBlogReleasesJson(blogRes.value);
        sourceDetails.blogReleasesJson = `ok:${blogEntries.length}`;
      } else {
        const msg = blogRes.reason instanceof Error ? blogRes.reason.message : String(blogRes.reason);
        errors.push(`blog.rust-lang.org/releases.json unavailable: ${msg}`);
        sourceDetails.blogReleasesJson = `error:${msg}`;
      }

      if (mdRes.status === 'fulfilled') {
        markdownEntries = parseReleasesMarkdown(mdRes.value);
        sourceDetails.releasesMd = `ok:${markdownEntries.size}`;
      } else {
        const msg = mdRes.reason instanceof Error ? mdRes.reason.message : String(mdRes.reason);
        errors.push(`RELEASES.md unavailable: ${msg}`);
        sourceDetails.releasesMd = `error:${msg}`;
      }

      if (forgeRes.status === 'fulfilled') {
        sourceDetails.forge = 'ok';
      } else {
        sourceDetails.forge = 'fallback_schedule';
      }

      const schedule = computeRustTrainSchedule(new Date());
      this.lastKnownScheduleDate = schedule.betaExpectedStableDate;

      const blogByVersion = new Map<string, BlogReleaseEntry>();
      for (const entry of blogEntries) {
        blogByVersion.set(entry.version, entry);
      }

      let addedCount = 0;
      let updatedCount = 0;
      let promotedCount = 0;

      // Determine confirmed published stable versions (from blog releases.json + current live stable channel)
      const confirmedStableVersions = new Set<string>();
      for (const b of blogEntries) {
        if (!isNightlyVersion(b.version)) {
          confirmedStableVersions.add(b.version);
        }
      }
      if (stableManifest && !stableManifest.isNightly) {
        confirmedStableVersions.add(stableManifest.baseVersion);
      }

      // If both blog and stable manifest failed, avoid wiping or fabricating anything
      const hasAnyChannelData =
        confirmedStableVersions.size > 0 ||
        (betaManifest !== null && !betaManifest.isNightly);

      if (!hasAnyChannelData) {
        const errMsg =
          errors.join('; ') || 'All official Rust sources were unreachable';
        console.error(`[Sync:${trigger}] Failed:`, errMsg);
        this.db.recordSyncFinish(runId, {
          status: 'error',
          stableVersion: null,
          betaVersion: null,
          addedCount: 0,
          updatedCount: 0,
          promotedCount: 0,
          errorMessage: errMsg,
          sourceDetails,
        });
        return { started: true, status: this.getStatus() };
      }

      const hadExistingReleases = this.db.getReleaseCount() > 0;
      const notificationQueue: Array<{
        baseVersion: string;
        eventType: TelegramNotificationEvent;
      }> = [];

      this.db.runInTransaction(() => {
        for (const stableVer of confirmedStableVersions) {
          const md = markdownEntries.get(stableVer);
          const blog = blogByVersion.get(stableVer);
          const isCurrentStable =
            stableManifest !== null &&
            !stableManifest.isNightly &&
            stableManifest.baseVersion === stableVer;

          const releaseDate =
            md?.releaseDate ||
            blog?.dateFromUrl ||
            (isCurrentStable ? stableManifest?.date : '') ||
            '';

          if (!releaseDate) continue;

          const result = this.db.upsertStableRelease({
            version: stableVer,
            releaseDate,
            cargoVersion: isCurrentStable ? stableManifest?.cargoVersion ?? null : null,
            gitCommitHash: isCurrentStable ? stableManifest?.gitCommitHash ?? null : null,
            summary: md?.summary ?? blog?.title ?? null,
            blogUrl: blog?.blogUrl ?? null,
            releaseNotesUrl:
              blog?.blogUrl ??
              `https://releases.rs/docs/${stableVer}/`,
            notes: md?.notes ?? null,
          });

          if (result === 'added') {
            addedCount += 1;
            if (hadExistingReleases) {
              notificationQueue.push({
                baseVersion: stableVer,
                eventType: 'new_stable',
              });
            }
          } else if (result === 'updated') {
            updatedCount += 1;
          } else if (result === 'promoted') {
            promotedCount += 1;
            if (hadExistingReleases) {
              notificationQueue.push({
                baseVersion: stableVer,
                eventType: 'promoted_stable',
              });
            }
          }
        }

        if (betaManifest && !betaManifest.isNightly) {
          const betaBase = extractBaseVersion(betaManifest.cleanVersion);
          const prevBetaVersion =
            this.db.getReleaseByVersion(betaBase)?.version ?? null;
          const expectedStableDate =
            schedule.betaVersion === betaBase
              ? schedule.betaExpectedStableDate
              : null;

          const betaResult = this.db.upsertBetaRelease({
            version: betaManifest.cleanVersion,
            baseVersion: betaBase,
            releaseDate:
              betaManifest.date || new Date().toISOString().slice(0, 10),
            expectedStableDate,
            cargoVersion: betaManifest.cargoVersion,
            gitCommitHash: betaManifest.gitCommitHash,
            releaseNotesUrl: 'https://forge.rust-lang.org/',
          });

          if (betaResult === 'added') {
            addedCount += 1;
            if (hadExistingReleases) {
              notificationQueue.push({
                baseVersion: betaBase,
                eventType: 'new_beta',
              });
            }
          } else if (betaResult === 'updated') {
            updatedCount += 1;
            if (
              hadExistingReleases &&
              prevBetaVersion !== betaManifest.cleanVersion
            ) {
              notificationQueue.push({
                baseVersion: betaBase,
                eventType: 'new_beta',
              });
            }
          }
        }

        // Prevent historical release flood on initial cold-start DB population
        if (!hadExistingReleases) {
          this.db.markAllExistingReleasesNotified();
        }
      });

      // Dispatch Telegram alerts outside DB transaction so network delays never lock SQLite
      if (hadExistingReleases && notificationQueue.length > 0 && this.telegram.isConfigured()) {
        for (const item of notificationQueue) {
          try {
            const releaseRecord = this.db.getReleaseByVersion(item.baseVersion);
            if (releaseRecord) {
              await this.telegram.notifyRelease(releaseRecord, item.eventType);
            }
          } catch (notifyErr) {
            console.warn(
              `[Telegram] Notify error for ${item.baseVersion}:`,
              notifyErr instanceof Error ? notifyErr.message : String(notifyErr)
            );
          }
        }
      }

      const finalStatus = errors.length > 0 ? 'partial_error' : 'success';
      const errorMessage = errors.length > 0 ? errors.join('; ') : null;
      if (errorMessage) {
        console.warn(`[Sync:${trigger}] Completed with warnings:`, errorMessage);
      } else {
        console.log(
          `[Sync:${trigger}] Success: stable=${stableManifest?.cleanVersion ?? '-'}, beta=${betaManifest?.cleanVersion ?? '-'}, +${addedCount} added, ~${updatedCount} updated, ^${promotedCount} promoted`
        );
      }

      this.db.recordSyncFinish(runId, {
        status: finalStatus,
        stableVersion: stableManifest?.cleanVersion ?? null,
        betaVersion: betaManifest?.cleanVersion ?? null,
        addedCount,
        updatedCount,
        promotedCount,
        errorMessage,
        sourceDetails,
      });

      this.isSyncing = false;
      return { started: true, status: this.getStatus() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[Sync:${trigger}] Unexpected error:`, msg);
      this.db.recordSyncFinish(runId, {
        status: 'error',
        stableVersion: stableManifest?.cleanVersion ?? null,
        betaVersion: betaManifest?.cleanVersion ?? null,
        addedCount: 0,
        updatedCount: 0,
        promotedCount: 0,
        errorMessage: msg,
        sourceDetails,
      });
      this.isSyncing = false;
      return { started: true, status: this.getStatus() };
    } finally {
      this.isSyncing = false;
    }
  }
}
