import { parse as parseToml } from 'smol-toml';
import type {
  BetaScheduleInfo,
  NoteItem,
  NoteLink,
  ReleaseNotesSections,
} from '../shared/types.ts';

export interface ParsedChannelManifest {
  manifestVersion: string;
  date: string;
  rustVersionRaw: string;
  cleanVersion: string;
  baseVersion: string;
  gitCommitHash: string | null;
  cargoVersion: string | null;
  isNightly: boolean;
}

export interface BlogReleaseEntry {
  version: string;
  title: string;
  blogUrl: string;
  dateFromUrl: string | null;
}

export interface ParsedReleaseEntry {
  version: string;
  releaseDate: string;
  summary: string | null;
  notes: ReleaseNotesSections;
  hasAnyDetails: boolean;
}

export function isNightlyVersion(rawVersion: string, channelHint?: string): boolean {
  const normalized = rawVersion.toLowerCase();
  const hint = (channelHint ?? '').toLowerCase();
  return (
    normalized.includes('nightly') ||
    normalized.includes('-dev') ||
    hint.includes('nightly')
  );
}

export function extractCleanVersion(rawVersion: string): string {
  const trimmed = rawVersion.trim();
  const match = trimmed.match(/^(\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?)/);
  return match ? match[1] : trimmed.split(/\s+/)[0];
}

export function extractBaseVersion(rawVersion: string): string {
  const clean = extractCleanVersion(rawVersion);
  const match = clean.match(/^(\d+\.\d+\.\d+)/);
  return match ? match[1] : clean;
}

export function parseSemverParts(version: string): {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
  betaNum: number;
} {
  const clean = extractCleanVersion(version);
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/);
  if (!match) {
    return { major: 0, minor: 0, patch: 0, prerelease: null, betaNum: 0 };
  }
  const prerelease = match[4] ?? null;
  let betaNum = Number.MAX_SAFE_INTEGER;
  if (prerelease) {
    const betaMatch = prerelease.match(/beta\.(\d+)/i);
    betaNum = betaMatch ? Number.parseInt(betaMatch[1], 10) : 0;
  }
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
    prerelease,
    betaNum,
  };
}

export function compareSemverDesc(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (pa.major !== pb.major) return pb.major - pa.major;
  if (pa.minor !== pb.minor) return pb.minor - pa.minor;
  if (pa.patch !== pb.patch) return pb.patch - pa.patch;
  // Stable (no prerelease) sorts above prerelease of same version, or beta builds sort descending
  if (pa.prerelease === null && pb.prerelease !== null) return -1;
  if (pa.prerelease !== null && pb.prerelease === null) return 1;
  return pb.betaNum - pa.betaNum;
}

export function parseChannelManifest(
  tomlText: string,
  expectedChannel: 'stable' | 'beta'
): ParsedChannelManifest {
  const parsed = parseToml(tomlText) as Record<string, unknown>;
  const date = typeof parsed.date === 'string' ? parsed.date : '';
  const manifestVersion =
    typeof parsed['manifest-version'] === 'string'
      ? parsed['manifest-version']
      : '2';

  const pkg = (parsed.pkg ?? {}) as Record<string, Record<string, unknown>>;
  const rustPkg = pkg.rust ?? pkg.rustc ?? {};
  const cargoPkg = pkg.cargo ?? {};

  const rustVersionRaw =
    typeof rustPkg.version === 'string' ? rustPkg.version : '';
  if (!rustVersionRaw) {
    throw new Error(`Missing [pkg.rust].version in ${expectedChannel} manifest`);
  }

  const cleanVersion = extractCleanVersion(rustVersionRaw);
  const baseVersion = extractBaseVersion(rustVersionRaw);
  const gitCommitHash =
    typeof rustPkg.git_commit_hash === 'string' ? rustPkg.git_commit_hash : null;
  const cargoVersion =
    typeof cargoPkg.version === 'string'
      ? extractCleanVersion(cargoPkg.version)
      : null;

  const nightly = isNightlyVersion(rustVersionRaw, expectedChannel);

  return {
    manifestVersion,
    date,
    rustVersionRaw,
    cleanVersion,
    baseVersion,
    gitCommitHash,
    cargoVersion,
    isNightly: nightly,
  };
}

export function parseBlogReleasesJson(data: unknown): BlogReleaseEntry[] {
  if (!data || typeof data !== 'object' || !Array.isArray((data as { releases?: unknown }).releases)) {
    return [];
  }
  const rawReleases = (data as { releases: Array<{ title?: unknown; url?: unknown }> }).releases;
  const entries: BlogReleaseEntry[] = [];

  for (const item of rawReleases) {
    if (typeof item.title !== 'string' || typeof item.url !== 'string') continue;
    const versionMatch = item.title.match(/\b(\d+\.\d+(?:\.\d+)?)\b/);
    if (!versionMatch) continue;
    let version = versionMatch[1];
    if (/^\d+\.\d+$/.test(version)) {
      version = `${version}.0`;
    }
    if (isNightlyVersion(item.title) || isNightlyVersion(version)) continue;

    const cleanPath = item.url.replace(/^\/+/, '');
    const blogUrl = item.url.startsWith('http')
      ? item.url
      : `https://blog.rust-lang.org/${cleanPath}`;

    const dateMatch = cleanPath.match(/^(\d{4})\/(\d{2})\/(\d{2})\//);
    const dateFromUrl = dateMatch
      ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`
      : null;

    entries.push({
      version,
      title: item.title,
      blogUrl,
      dateFromUrl,
    });
  }

  return entries;
}

/**
 * Computes official Rust 6-week train schedule matching https://forge.rust-lang.org/js/index-57e5a5f4.js
 * Rust 1.5.0 was released on 2015-12-10 UTC.
 */
export function computeRustTrainSchedule(nowUtc: Date = new Date()): BetaScheduleInfo {
  const EPOCH_MS = Date.UTC(2015, 11, 10, 0, 0, 0); // 2015-12-10 UTC
  const EPOCH_RELEASE = 5;
  const SIX_WEEKS_MS = 6 * 7 * 24 * 60 * 60 * 1000;
  const SIX_DAYS_MS = 6 * 24 * 60 * 60 * 1000;

  const diffMs = Math.max(0, nowUtc.getTime() - EPOCH_MS);
  const newReleases = Math.floor(diffMs / SIX_WEEKS_MS);

  const stableMinor = EPOCH_RELEASE + newReleases;
  const betaMinor = EPOCH_RELEASE + newReleases + 1;

  const stableReleaseMs = EPOCH_MS + newReleases * SIX_WEEKS_MS;
  const betaReleaseMs = EPOCH_MS + (newReleases + 1) * SIX_WEEKS_MS;
  const betaBranchMs = EPOCH_MS + newReleases * SIX_WEEKS_MS - SIX_DAYS_MS;

  const toIsoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  return {
    stableVersion: `1.${stableMinor}.0`,
    stableReleaseDate: toIsoDate(stableReleaseMs),
    betaVersion: `1.${betaMinor}.0`,
    betaExpectedStableDate: toIsoDate(betaReleaseMs),
    betaBranchDate: toIsoDate(betaBranchMs),
  };
}

function sanitizeHttpUrl(url: string): string | null {
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

/**
 * Balanced-bracket markdown link parser: handles labels containing inner `[...]`
 * such as `[Lint against repeated \`#[repr(..)]\` attributes](https://...)`
 * and reference links `[label][ref]`.
 */
function parseMarkdownLinksAndText(
  line: string,
  refDefs: Map<string, string>
): { text: string; links: NoteLink[] } {
  const links: NoteLink[] = [];
  let out = '';
  let i = 0;

  while (i < line.length) {
    if (line[i] === '[') {
      // Find matching closing ']' respecting nested brackets
      let depth = 1;
      let j = i + 1;
      while (j < line.length && depth > 0) {
        if (line[j] === '[') depth += 1;
        else if (line[j] === ']') depth -= 1;
        j += 1;
      }

      if (depth === 0) {
        const label = line.slice(i + 1, j - 1);
        const afterBracket = line[j];

        // Case 1: Inline link [label](url)
        if (afterBracket === '(') {
          const closeParen = line.indexOf(')', j + 1);
          if (closeParen !== -1) {
            const rawUrl = line.slice(j + 1, closeParen).trim();
            const safe = sanitizeHttpUrl(rawUrl);
            if (safe) {
              links.push({ label: label.trim(), url: safe });
            }
            out += label.trim();
            i = closeParen + 1;
            continue;
          }
        }

        // Case 2: Reference link [label][ref] or [label][]
        if (afterBracket === '[') {
          const closeRef = line.indexOf(']', j + 1);
          if (closeRef !== -1) {
            const refKey = (line.slice(j + 1, closeRef) || label)
              .trim()
              .toLowerCase();
            const resolved = refDefs.get(refKey);
            const safe = resolved ? sanitizeHttpUrl(resolved) : null;
            if (safe) {
              links.push({ label: label.trim(), url: safe });
            }
            out += label.trim();
            i = closeRef + 1;
            continue;
          }
        }
      }
    }

    out += line[i];
    i += 1;
  }

  // Clean HTML anchor tags while preserving Rust generic type parameters like Vec<T>
  const cleaned = out.replace(/<\/?a\b[^>]*>/gi, '').replace(/\s{2,}/g, ' ').trim();
  return { text: cleaned, links };
}

function stripBackticks(text: string): string {
  return text.replace(/`([^`]*)`/g, '$1').trim();
}

function emptyNotesSections(): ReleaseNotesSections {
  return {
    highlights: [],
    compiler: [],
    libraries: [],
    cargo: [],
    bugFixes: [],
    platformSupport: [],
    compatibility: [],
    rustdoc: [],
  };
}

function classifySection(
  heading: string,
  itemText: string
): keyof ReleaseNotesSections {
  const h = heading.toLowerCase().trim();
  const t = itemText.toLowerCase();

  if (h.includes('compiler') || h.includes('internal')) return 'compiler';
  if (h.includes('cargo')) return 'cargo';
  if (h.includes('librar') || h.includes('stabilized api')) return 'libraries';
  if (h.includes('platform')) return 'platformSupport';
  if (h.includes('compatibility')) return 'compatibility';
  if (h.includes('rustdoc')) return 'rustdoc';
  if (h.includes('fix') || h === 'other' || h === 'misc') return 'bugFixes';
  if (h.includes('language') || h.includes('what')) return 'highlights';

  // Point-release items without subheadings
  if (t.includes('fix') || t.includes('regression') || t.includes('ice') || t.includes('soundness')) {
    return 'bugFixes';
  }
  if (t.includes('cargo')) return 'cargo';
  if (t.includes('library') || t.includes('std::')) return 'libraries';
  if (t.includes('compiler') || t.includes('rustc')) return 'compiler';
  return 'highlights';
}

export function parseReleasesMarkdown(markdown: string): Map<string, ParsedReleaseEntry> {
  const lines = markdown.split(/\r?\n/);

  // Collect global/section markdown reference links: [id]: https://...
  const refDefs = new Map<string, string>();
  for (const line of lines) {
    const refMatch = line.match(/^\[([^\]]+)\]:\s*(\S+)/);
    if (refMatch) {
      refDefs.set(refMatch[1].trim().toLowerCase(), refMatch[2].trim());
    }
  }

  const entries = new Map<string, ParsedReleaseEntry>();
  let currentVersion: string | null = null;
  let currentDate = '';
  let currentNotes = emptyNotesSections();
  let currentHeading = '';
  let lastAddedItem: { section: keyof ReleaseNotesSections; item: NoteItem } | null = null;

  const flushCurrent = () => {
    if (!currentVersion) return;
    const allItems = [
      ...currentNotes.highlights,
      ...currentNotes.compiler,
      ...currentNotes.libraries,
      ...currentNotes.cargo,
      ...currentNotes.bugFixes,
      ...currentNotes.compatibility,
      ...currentNotes.platformSupport,
      ...currentNotes.rustdoc,
    ];
    const topHighlights = allItems
      .slice(0, 3)
      .map((item) => stripBackticks(item.text));
    const summary =
      topHighlights.length > 0 ? topHighlights.join(' · ') : null;

    entries.set(currentVersion, {
      version: currentVersion,
      releaseDate: currentDate,
      summary,
      notes: currentNotes,
      hasAnyDetails: allItems.length > 0,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match "Version 1.100.0 (2026-11-12)" followed by "====="
    const versionMatch = line.match(/^Version\s+(\d+\.\d+\.\d+)\s+\((\d{4}-\d{2}-\d{2})\)/);
    if (versionMatch && lines[i + 1] && /^=+$/.test(lines[i + 1].trim())) {
      flushCurrent();
      currentVersion = versionMatch[1];
      currentDate = versionMatch[2];
      currentNotes = emptyNotesSections();
      currentHeading = '';
      lastAddedItem = null;
      i += 1; // skip === underline
      continue;
    }

    if (!currentVersion) continue;

    // Skip reference definitions
    if (/^\[[^\]]+\]:\s*\S+/.test(line)) continue;

    // Match subheadings like "Language\n--------" or "### Language"
    if (
      line.trim().length > 0 &&
      !line.trim().startsWith('-') &&
      !line.trim().startsWith('*') &&
      !line.trim().startsWith('<a ') &&
      lines[i + 1] &&
      /^-+$/.test(lines[i + 1].trim())
    ) {
      currentHeading = line.trim();
      lastAddedItem = null;
      i += 1;
      continue;
    }

    const hashHeading = line.match(/^#{2,4}\s+(.+)/);
    if (hashHeading) {
      currentHeading = hashHeading[1].trim();
      lastAddedItem = null;
      continue;
    }

    // Top-level bullet "- ..."
    const topBullet = line.match(/^[-*]\s+(.+)/);
    if (topBullet) {
      const parsed = parseMarkdownLinksAndText(topBullet[1], refDefs);
      if (parsed.text) {
        const targetSection = classifySection(currentHeading, parsed.text);
        const item: NoteItem = {
          text: parsed.text,
          subItems: [],
          links: parsed.links,
        };
        currentNotes[targetSection].push(item);
        lastAddedItem = { section: targetSection, item };
      }
      continue;
    }

    // Nested bullet "  - ..."
    const nestedBullet = line.match(/^\s{2,}[-*]\s+(.+)/);
    if (nestedBullet && lastAddedItem) {
      const parsed = parseMarkdownLinksAndText(nestedBullet[1], refDefs);
      if (parsed.text) {
        lastAddedItem.item.subItems.push(parsed.text);
        for (const link of parsed.links) {
          lastAddedItem.item.links.push(link);
        }
      }
      continue;
    }

    // Plain continuation line inside a bullet
    if (lastAddedItem && /^\s{2,}\S/.test(line)) {
      const parsed = parseMarkdownLinksAndText(line.trim(), refDefs);
      if (parsed.text) {
        if (lastAddedItem.item.subItems.length > 0) {
          const idx = lastAddedItem.item.subItems.length - 1;
          lastAddedItem.item.subItems[idx] += ` ${parsed.text}`;
        } else {
          lastAddedItem.item.text += ` ${parsed.text}`;
        }
        for (const link of parsed.links) {
          lastAddedItem.item.links.push(link);
        }
      }
    }
  }

  flushCurrent();
  return entries;
}
