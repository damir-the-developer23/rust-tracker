import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  BetaScheduleInfo,
  ReleaseChannel,
  ReleaseNotesSections,
  ReleaseRecord,
  ReleaseStatus,
  SyncRunRecord,
  SyncStatusSummary,
  TranslatedReleaseNotes,
} from '../shared/types.ts';
import {
  compareSemverDesc,
  extractBaseVersion,
  isNightlyVersion,
} from './rustParser.ts';

export interface StableUpsertInput {
  version: string;
  releaseDate: string;
  cargoVersion: string | null;
  gitCommitHash: string | null;
  summary: string | null;
  blogUrl: string | null;
  releaseNotesUrl: string;
  notes: ReleaseNotesSections | null;
}

export interface BetaUpsertInput {
  version: string; // e.g. "1.101.0-beta.3"
  baseVersion: string; // e.g. "1.101.0"
  releaseDate: string; // manifest date e.g. "2026-11-23"
  expectedStableDate: string | null;
  cargoVersion: string | null;
  gitCommitHash: string | null;
  releaseNotesUrl: string;
}

interface ReleaseRow {
  id: number;
  base_version: string;
  version: string;
  channel: string;
  status: string;
  release_date: string;
  beta_first_seen_date: string | null;
  beta_version: string | null;
  beta_builds_json: string | null;
  expected_stable_date: string | null;
  promoted_from_beta: number;
  promoted_at: string | null;
  cargo_version: string | null;
  git_commit_hash: string | null;
  summary: string | null;
  blog_url: string | null;
  release_notes_url: string;
  notes_json: string | null;
  notes_ru_json?: string | null;
  last_notified_version?: string | null;
  last_notified_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface SyncRunRow {
  id: number;
  started_at: string;
  finished_at: string | null;
  status: string;
  stable_version: string | null;
  beta_version: string | null;
  added_count: number;
  updated_count: number;
  promoted_count: number;
  error_message: string | null;
  source_details: string | null;
}

function parseJsonSafe<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapReleaseRow(row: ReleaseRow): ReleaseRecord {
  return {
    id: row.id,
    baseVersion: row.base_version,
    version: row.version,
    channel: row.channel as ReleaseChannel,
    status: row.status as ReleaseStatus,
    releaseDate: row.release_date,
    betaFirstSeenDate: row.beta_first_seen_date,
    betaVersion: row.beta_version,
    betaBuilds: parseJsonSafe<string[]>(row.beta_builds_json, []),
    expectedStableDate: row.expected_stable_date,
    promotedFromBeta: row.promoted_from_beta === 1,
    promotedAt: row.promoted_at,
    cargoVersion: row.cargo_version,
    gitCommitHash: row.git_commit_hash,
    summary: row.summary,
    blogUrl: row.blog_url,
    releaseNotesUrl: row.release_notes_url,
    notes: parseJsonSafe<ReleaseNotesSections | null>(row.notes_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSyncRunRow(row: SyncRunRow): SyncRunRecord {
  return {
    id: row.id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status as SyncRunRecord['status'],
    stableVersion: row.stable_version,
    betaVersion: row.beta_version,
    addedCount: row.added_count,
    updatedCount: row.updated_count,
    promotedCount: row.promoted_count,
    errorMessage: row.error_message,
    sourceDetails: parseJsonSafe<Record<string, string> | null>(
      row.source_details,
      null
    ),
  };
}

export class ReleaseDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath: string = path.resolve(process.cwd(), 'data', 'rust-releases.db')) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA wal_autocheckpoint = 10;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS releases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        base_version TEXT NOT NULL UNIQUE,
        version TEXT NOT NULL,
        channel TEXT NOT NULL CHECK(channel IN ('stable', 'beta')),
        status TEXT NOT NULL CHECK(status IN ('released', 'active_beta', 'promoted_stable', 'superseded_beta')),
        release_date TEXT NOT NULL,
        beta_first_seen_date TEXT,
        beta_version TEXT,
        beta_builds_json TEXT DEFAULT '[]',
        expected_stable_date TEXT,
        promoted_from_beta INTEGER NOT NULL DEFAULT 0,
        promoted_at TEXT,
        cargo_version TEXT,
        git_commit_hash TEXT,
        summary TEXT,
        blog_url TEXT,
        release_notes_url TEXT NOT NULL,
        notes_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_releases_channel ON releases(channel);
      CREATE INDEX IF NOT EXISTS idx_releases_release_date ON releases(release_date DESC);

      CREATE TABLE IF NOT EXISTS sync_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL CHECK(status IN ('running', 'success', 'partial_error', 'error')),
        stable_version TEXT,
        beta_version TEXT,
        added_count INTEGER NOT NULL DEFAULT 0,
        updated_count INTEGER NOT NULL DEFAULT 0,
        promoted_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        source_details TEXT
      );

      CREATE TABLE IF NOT EXISTS telegram_subscribers (
        chat_id TEXT PRIMARY KEY,
        username TEXT,
        first_name TEXT,
        chat_type TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        subscribed_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const cols = this.db
      .prepare('PRAGMA table_info(releases)')
      .all() as unknown as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('notes_ru_json')) {
      this.db.exec('ALTER TABLE releases ADD COLUMN notes_ru_json TEXT;');
    }
    if (!colNames.has('last_notified_version')) {
      this.db.exec('ALTER TABLE releases ADD COLUMN last_notified_version TEXT;');
    }
    if (!colNames.has('last_notified_at')) {
      this.db.exec('ALTER TABLE releases ADD COLUMN last_notified_at TEXT;');
    }
  }

  public close(): void {
    this.db.close();
  }

  public runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public upsertStableRelease(
    input: StableUpsertInput
  ): 'added' | 'updated' | 'promoted' | 'unchanged' | 'rejected' {
    if (isNightlyVersion(input.version)) {
      return 'rejected';
    }

    const baseVersion = extractBaseVersion(input.version);
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT * FROM releases WHERE base_version = ?')
      .get(baseVersion) as ReleaseRow | undefined;

    const notesJson = input.notes ? JSON.stringify(input.notes) : null;

    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO releases (
            base_version, version, channel, status, release_date,
            beta_first_seen_date, beta_version, beta_builds_json,
            expected_stable_date, promoted_from_beta, promoted_at,
            cargo_version, git_commit_hash, summary, blog_url,
            release_notes_url, notes_json, created_at, updated_at
          ) VALUES (?, ?, 'stable', 'released', ?, NULL, NULL, '[]', NULL, 0, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          baseVersion,
          baseVersion,
          input.releaseDate,
          input.cargoVersion,
          input.gitCommitHash,
          input.summary,
          input.blogUrl,
          input.releaseNotesUrl,
          notesJson,
          now,
          now
        );
      return 'added';
    }

    // Beta -> Stable transition on the exact same row (no duplicate created)
    if (existing.channel === 'beta') {
      this.db
        .prepare(
          `UPDATE releases SET
            version = ?,
            channel = 'stable',
            status = 'promoted_stable',
            release_date = ?,
            promoted_from_beta = 1,
            promoted_at = ?,
            cargo_version = COALESCE(?, cargo_version),
            git_commit_hash = COALESCE(?, git_commit_hash),
            summary = COALESCE(?, summary),
            blog_url = COALESCE(?, blog_url),
            release_notes_url = ?,
            notes_json = COALESCE(?, notes_json),
            updated_at = ?
          WHERE id = ?`
        )
        .run(
          baseVersion,
          input.releaseDate,
          input.releaseDate,
          input.cargoVersion,
          input.gitCommitHash,
          input.summary,
          input.blogUrl,
          input.releaseNotesUrl,
          notesJson,
          now,
          existing.id
        );
      return 'promoted';
    }

    // Already stable: update only if new metadata arrived
    const nextCargo = input.cargoVersion ?? existing.cargo_version;
    const nextHash = input.gitCommitHash ?? existing.git_commit_hash;
    const nextSummary = input.summary ?? existing.summary;
    const nextBlog = input.blogUrl ?? existing.blog_url;
    const nextNotes = notesJson ?? existing.notes_json;
    const nextDate =
      input.releaseDate && input.releaseDate !== existing.release_date
        ? input.releaseDate
        : existing.release_date;

    const changed =
      nextCargo !== existing.cargo_version ||
      nextHash !== existing.git_commit_hash ||
      nextSummary !== existing.summary ||
      nextBlog !== existing.blog_url ||
      nextNotes !== existing.notes_json ||
      nextDate !== existing.release_date ||
      input.releaseNotesUrl !== existing.release_notes_url;

    if (!changed) {
      return 'unchanged';
    }

    this.db
      .prepare(
        `UPDATE releases SET
          release_date = ?,
          cargo_version = ?,
          git_commit_hash = ?,
          summary = ?,
          blog_url = ?,
          release_notes_url = ?,
          notes_json = ?,
          updated_at = ?
        WHERE id = ?`
      )
      .run(
        nextDate,
        nextCargo,
        nextHash,
        nextSummary,
        nextBlog,
        input.releaseNotesUrl,
        nextNotes,
        now,
        existing.id
      );

    return 'updated';
  }

  public upsertBetaRelease(
    input: BetaUpsertInput
  ): 'added' | 'updated' | 'unchanged' | 'rejected' {
    if (isNightlyVersion(input.version) || isNightlyVersion(input.baseVersion)) {
      return 'rejected';
    }

    const baseVersion = extractBaseVersion(input.baseVersion);
    const now = new Date().toISOString();

    const existing = this.db
      .prepare('SELECT * FROM releases WHERE base_version = ?')
      .get(baseVersion) as ReleaseRow | undefined;

    // Never downgrade a version that is already Stable back to Beta
    if (existing && existing.channel === 'stable') {
      return 'unchanged';
    }

    // Mark any *other* currently active_beta releases as superseded_beta
    this.db
      .prepare(
        `UPDATE releases SET status = 'superseded_beta', updated_at = ?
         WHERE channel = 'beta' AND status = 'active_beta' AND base_version != ?`
      )
      .run(now, baseVersion);

    if (!existing) {
      const builds = [input.version];
      this.db
        .prepare(
          `INSERT INTO releases (
            base_version, version, channel, status, release_date,
            beta_first_seen_date, beta_version, beta_builds_json,
            expected_stable_date, promoted_from_beta, promoted_at,
            cargo_version, git_commit_hash, summary, blog_url,
            release_notes_url, notes_json, created_at, updated_at
          ) VALUES (?, ?, 'beta', 'active_beta', ?, ?, ?, ?, ?, 0, NULL, ?, ?, NULL, NULL, ?, NULL, ?, ?)`
        )
        .run(
          baseVersion,
          input.version,
          input.releaseDate,
          input.releaseDate,
          input.version,
          JSON.stringify(builds),
          input.expectedStableDate,
          input.cargoVersion,
          input.gitCommitHash,
          input.releaseNotesUrl,
          now,
          now
        );
      return 'added';
    }

    const existingBuilds = parseJsonSafe<string[]>(existing.beta_builds_json, []);
    const nextBuilds = existingBuilds.includes(input.version)
      ? existingBuilds
      : [...existingBuilds, input.version];

    const changed =
      existing.version !== input.version ||
      existing.status !== 'active_beta' ||
      existing.release_date !== input.releaseDate ||
      existing.expected_stable_date !== input.expectedStableDate ||
      existing.cargo_version !== input.cargoVersion ||
      existing.git_commit_hash !== input.gitCommitHash ||
      nextBuilds.length !== existingBuilds.length;

    if (!changed) {
      return 'unchanged';
    }

    this.db
      .prepare(
        `UPDATE releases SET
          version = ?,
          status = 'active_beta',
          release_date = ?,
          beta_version = ?,
          beta_builds_json = ?,
          expected_stable_date = ?,
          cargo_version = COALESCE(?, cargo_version),
          git_commit_hash = COALESCE(?, git_commit_hash),
          release_notes_url = ?,
          updated_at = ?
        WHERE id = ?`
      )
      .run(
        input.version,
        input.releaseDate,
        input.version,
        JSON.stringify(nextBuilds),
        input.expectedStableDate,
        input.cargoVersion,
        input.gitCommitHash,
        input.releaseNotesUrl,
        now,
        existing.id
      );

    return 'updated';
  }

  public getReleases(options?: {
    channel?: 'all' | 'stable' | 'beta';
    search?: string;
    sort?: 'desc' | 'asc';
  }): ReleaseRecord[] {
    const channel = options?.channel ?? 'all';
    const search = (options?.search ?? '').trim().toLowerCase();
    const sort = options?.sort === 'asc' ? 'asc' : 'desc';

    let rows: ReleaseRow[];
    if (channel === 'stable') {
      rows = this.db
        .prepare("SELECT * FROM releases WHERE channel = 'stable'")
        .all() as unknown as ReleaseRow[];
    } else if (channel === 'beta') {
      rows = this.db
        .prepare(
          "SELECT * FROM releases WHERE channel = 'beta' OR promoted_from_beta = 1"
        )
        .all() as unknown as ReleaseRow[];
    } else {
      rows = this.db
        .prepare('SELECT * FROM releases')
        .all() as unknown as ReleaseRow[];
    }

    let records = rows
      .map(mapReleaseRow)
      .filter((r) => !isNightlyVersion(r.version) && !isNightlyVersion(r.baseVersion));

    if (search) {
      records = records.filter(
        (r) =>
          r.version.toLowerCase().includes(search) ||
          r.baseVersion.toLowerCase().includes(search) ||
          (r.betaVersion && r.betaVersion.toLowerCase().includes(search)) ||
          (r.summary && r.summary.toLowerCase().includes(search))
      );
    }

    records.sort((a, b) => {
      const dateCmp =
        sort === 'desc'
          ? b.releaseDate.localeCompare(a.releaseDate)
          : a.releaseDate.localeCompare(b.releaseDate);
      if (dateCmp !== 0) return dateCmp;
      return sort === 'desc'
        ? compareSemverDesc(a.version, b.version)
        : compareSemverDesc(b.version, a.version);
    });

    return records;
  }

  public getReleaseByVersion(versionParam: string): ReleaseRecord | null {
    const clean = versionParam.trim();
    if (!clean || isNightlyVersion(clean)) return null;

    const row = this.db
      .prepare(
        'SELECT * FROM releases WHERE version = ? OR base_version = ? OR beta_version = ? LIMIT 1'
      )
      .get(clean, extractBaseVersion(clean), clean) as ReleaseRow | undefined;

    return row ? mapReleaseRow(row) : null;
  }

  public recordSyncStart(): number {
    const startedAt = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO sync_runs (started_at, status) VALUES (?, 'running')`
      )
      .run(startedAt);
    return Number(res.lastInsertRowid);
  }

  public recordSyncFinish(
    runId: number,
    payload: {
      status: 'success' | 'partial_error' | 'error';
      stableVersion: string | null;
      betaVersion: string | null;
      addedCount: number;
      updatedCount: number;
      promotedCount: number;
      errorMessage: string | null;
      sourceDetails?: Record<string, string>;
    }
  ): void {
    const finishedAt = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE sync_runs SET
          finished_at = ?,
          status = ?,
          stable_version = ?,
          beta_version = ?,
          added_count = ?,
          updated_count = ?,
          promoted_count = ?,
          error_message = ?,
          source_details = ?
        WHERE id = ?`
      )
      .run(
        finishedAt,
        payload.status,
        payload.stableVersion,
        payload.betaVersion,
        payload.addedCount,
        payload.updatedCount,
        payload.promotedCount,
        payload.errorMessage,
        payload.sourceDetails ? JSON.stringify(payload.sourceDetails) : null,
        runId
      );
    this.checkpointSafe();
  }

  private checkpointSafe(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    } catch {
      // Ignore checkpoint contention
    }
  }

  public getSyncStatusSummary(
    isSyncing: boolean,
    syncIntervalMinutes: number,
    nextStableScheduleDate: string | null,
    schedule: BetaScheduleInfo | null = null
  ): SyncStatusSummary {
    const stableRows = this.db
      .prepare("SELECT * FROM releases WHERE channel = 'stable'")
      .all() as unknown as ReleaseRow[];
    const betaRows = this.db
      .prepare(
        "SELECT * FROM releases WHERE channel = 'beta' OR promoted_from_beta = 1"
      )
      .all() as unknown as ReleaseRow[];

    const stables = stableRows
      .map(mapReleaseRow)
      .sort((a, b) => compareSemverDesc(a.version, b.version));

    const activeBetas = betaRows
      .map(mapReleaseRow)
      .filter((r) => r.channel === 'beta')
      .sort((a, b) => compareSemverDesc(a.version, b.version));

    const latestStable = stables[0] ?? null;
    const latestBeta = activeBetas[0] ?? null;

    const lastSuccess = this.db
      .prepare(
        "SELECT * FROM sync_runs WHERE status IN ('success', 'partial_error') ORDER BY id DESC LIMIT 1"
      )
      .get() as SyncRunRow | undefined;

    const lastRun = this.db
      .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 1')
      .get() as SyncRunRow | undefined;

    const recentRuns = (
      this.db
        .prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 8')
        .all() as unknown as SyncRunRow[]
    ).map(mapSyncRunRow);

    const serviceHealthy =
      lastRun?.status === 'success' ||
      lastRun?.status === 'partial_error' ||
      (lastRun?.status === 'running' && lastSuccess !== undefined) ||
      stables.length > 0;

    return {
      serviceHealthy: Boolean(serviceHealthy && lastRun?.status !== 'error'),
      isSyncing,
      currentStable: latestStable?.version ?? null,
      currentStableDate: latestStable?.releaseDate ?? null,
      currentBeta: latestBeta?.version ?? null,
      currentBetaDate: latestBeta?.releaseDate ?? null,
      nextStableScheduleDate:
        latestBeta?.expectedStableDate ?? nextStableScheduleDate,
      schedule,
      lastSuccessfulSyncAt: lastSuccess?.finished_at ?? null,
      lastAttemptSyncAt: lastRun?.finished_at ?? lastRun?.started_at ?? null,
      lastError: lastRun?.status === 'error' ? lastRun.error_message : lastRun?.error_message ?? null,
      syncIntervalMinutes,
      totalStableCount: stables.length,
      totalBetaCount: betaRows.length,
      recentSyncRuns: recentRuns,
    };
  }

  public getReleaseCount(): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM releases')
      .get() as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public getTranslatedNotes(baseVersion: string): TranslatedReleaseNotes | null {
    const row = this.db
      .prepare('SELECT notes_ru_json FROM releases WHERE base_version = ?')
      .get(extractBaseVersion(baseVersion)) as
      | { notes_ru_json: string | null }
      | undefined;
    return parseJsonSafe<TranslatedReleaseNotes | null>(
      row?.notes_ru_json ?? null,
      null
    );
  }

  public saveTranslatedNotes(
    baseVersion: string,
    notesRu: TranslatedReleaseNotes
  ): void {
    this.db
      .prepare('UPDATE releases SET notes_ru_json = ? WHERE base_version = ?')
      .run(JSON.stringify(notesRu), extractBaseVersion(baseVersion));
  }

  public getLastNotifiedVersion(baseVersion: string): string | null {
    const row = this.db
      .prepare(
        'SELECT last_notified_version FROM releases WHERE base_version = ?'
      )
      .get(extractBaseVersion(baseVersion)) as
      | { last_notified_version: string | null }
      | undefined;
    return row?.last_notified_version ?? null;
  }

  public markReleaseNotified(baseVersion: string, notifiedVersion: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE releases SET last_notified_version = ?, last_notified_at = ? WHERE base_version = ?'
      )
      .run(notifiedVersion, now, extractBaseVersion(baseVersion));
  }

  public markAllExistingReleasesNotified(): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE releases SET last_notified_version = version, last_notified_at = ? WHERE last_notified_version IS NULL'
      )
      .run(now);
  }

  public upsertTelegramSubscriber(input: {
    chatId: string;
    username?: string | null;
    firstName?: string | null;
    chatType?: string | null;
  }): 'created' | 'reactivated' | 'existing' {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT active FROM telegram_subscribers WHERE chat_id = ?')
      .get(input.chatId) as { active: number } | undefined;

    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO telegram_subscribers (
            chat_id, username, first_name, chat_type, active, subscribed_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, ?, ?)`
        )
        .run(
          input.chatId,
          input.username ?? null,
          input.firstName ?? null,
          input.chatType ?? null,
          now,
          now
        );
      this.checkpointSafe();
      return 'created';
    }

    this.db
      .prepare(
        `UPDATE telegram_subscribers SET
          username = COALESCE(?, username),
          first_name = COALESCE(?, first_name),
          chat_type = COALESCE(?, chat_type),
          active = 1,
          updated_at = ?
        WHERE chat_id = ?`
      )
      .run(
        input.username ?? null,
        input.firstName ?? null,
        input.chatType ?? null,
        now,
        input.chatId
      );

    this.checkpointSafe();
    return existing.active === 0 ? 'reactivated' : 'existing';
  }

  public deactivateTelegramSubscriber(chatId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE telegram_subscribers SET active = 0, updated_at = ? WHERE chat_id = ?'
      )
      .run(now, chatId);
    this.checkpointSafe();
  }

  public getActiveTelegramChatIds(): string[] {
    const rows = this.db
      .prepare('SELECT chat_id FROM telegram_subscribers WHERE active = 1')
      .all() as unknown as Array<{ chat_id: string }>;
    return rows.map((r) => r.chat_id);
  }

  public getActiveTelegramSubscribersCount(): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM telegram_subscribers WHERE active = 1')
      .get() as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public getMeta(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM app_meta WHERE key = ?')
      .get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  public setMeta(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO app_meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, value);
  }
}

