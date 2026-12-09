export type ReleaseChannel = 'stable' | 'beta';

export type ReleaseStatus =
  | 'released'
  | 'active_beta'
  | 'promoted_stable'
  | 'superseded_beta';

export interface NoteLink {
  label: string;
  url: string;
}

export interface NoteItem {
  text: string;
  subItems: string[];
  links: NoteLink[];
}

export interface ReleaseNotesSections {
  highlights: NoteItem[];
  compiler: NoteItem[];
  libraries: NoteItem[];
  cargo: NoteItem[];
  bugFixes: NoteItem[];
  platformSupport: NoteItem[];
  compatibility: NoteItem[];
  rustdoc: NoteItem[];
}

export interface ReleaseRecord {
  id: number;
  baseVersion: string;
  version: string;
  channel: ReleaseChannel;
  status: ReleaseStatus;
  releaseDate: string;
  betaFirstSeenDate: string | null;
  betaVersion: string | null;
  betaBuilds: string[];
  expectedStableDate: string | null;
  promotedFromBeta: boolean;
  promotedAt: string | null;
  cargoVersion: string | null;
  gitCommitHash: string | null;
  summary: string | null;
  blogUrl: string | null;
  releaseNotesUrl: string;
  notes: ReleaseNotesSections | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncRunRecord {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'success' | 'partial_error' | 'error';
  stableVersion: string | null;
  betaVersion: string | null;
  addedCount: number;
  updatedCount: number;
  promotedCount: number;
  errorMessage: string | null;
  sourceDetails: Record<string, string> | null;
}

export interface BetaScheduleInfo {
  stableVersion: string;
  stableReleaseDate: string;
  betaVersion: string;
  betaExpectedStableDate: string;
  betaBranchDate: string;
}

export interface TranslatedReleaseNotes {
  highlights: string[];
  compiler: string[];
  libraries: string[];
  cargo: string[];
  bugFixes: string[];
}

export interface TelegramStatusSummary {
  configured: boolean;
  botUsername: string | null;
  subscribersCount: number;
  hasEnvChatId: boolean;
  lastSentAt: string | null;
  lastError: string | null;
}

export interface SyncStatusSummary {
  serviceHealthy: boolean;
  isSyncing: boolean;
  currentStable: string | null;
  currentStableDate: string | null;
  currentBeta: string | null;
  currentBetaDate: string | null;
  nextStableScheduleDate: string | null;
  schedule: BetaScheduleInfo | null;
  lastSuccessfulSyncAt: string | null;
  lastAttemptSyncAt: string | null;
  lastError: string | null;
  syncIntervalMinutes: number;
  totalStableCount: number;
  totalBetaCount: number;
  recentSyncRuns: SyncRunRecord[];
  telegram?: TelegramStatusSummary;
}

