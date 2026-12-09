import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSemverDesc,
  computeRustTrainSchedule,
  extractBaseVersion,
  isNightlyVersion,
  parseBlogReleasesJson,
  parseChannelManifest,
  parseReleasesMarkdown,
} from './rustParser.ts';
import { ReleaseDatabase } from './db.ts';

test('parseChannelManifest extracts stable and beta metadata and flags nightly', () => {
  const stableToml = `
manifest-version = "2"
date = "2026-11-12"

[pkg.rust]
version = "1.100.0 (0ef1bc386 2026-11-09)"
git_commit_hash = "0ef1bc386059596dada8fb65b50425aab2ea637a"

[pkg.cargo]
version = "0.101.0 (3acc79c0c 2026-11-05)"
`;
  const parsedStable = parseChannelManifest(stableToml, 'stable');
  assert.equal(parsedStable.cleanVersion, '1.100.0');
  assert.equal(parsedStable.baseVersion, '1.100.0');
  assert.equal(parsedStable.date, '2026-11-12');
  assert.equal(parsedStable.cargoVersion, '0.101.0');
  assert.equal(parsedStable.isNightly, false);

  const betaToml = `
manifest-version = "2"
date = "2026-11-23"

[pkg.rust]
version = "1.101.0-beta.3 (f47eed4a8 2026-11-22)"
git_commit_hash = "f47eed4a8d1ba46b70de4be86b8367c5fa8726c1"

[pkg.cargo]
version = "0.102.0-beta.3 (111443f3d 2026-11-05)"
`;
  const parsedBeta = parseChannelManifest(betaToml, 'beta');
  assert.equal(parsedBeta.cleanVersion, '1.101.0-beta.3');
  assert.equal(parsedBeta.baseVersion, '1.101.0');
  assert.equal(parsedBeta.cargoVersion, '0.102.0-beta.3');
  assert.equal(parsedBeta.isNightly, false);

  assert.equal(isNightlyVersion('1.102.0-nightly (abc123 2026-11-25)'), true);
  assert.equal(isNightlyVersion('1.101.0-beta.3'), false);
});

test('parseReleasesMarkdown categorizes Language, Compiler, Libraries, Cargo, and Fixes', () => {
  const sampleMd = `
Version 1.100.0 (2026-11-12)
============================

Language
--------
- [Stabilize never type](https://github.com/rust-lang/rust/pull/155499)
- [Lint against repeated \`#[repr(..)]\` attributes](https://github.com/rust-lang/rust/pull/157036)
- [\`unfulfilled_lint_expectations\` no longer fires on \`#[expect(dead_code)]\`](https://github.com/rust-lang/rust/pull/161005)

Compiler
--------
- [Stabilize -Cprofile-sample-use](https://github.com/rust-lang/rust/pull/155942)

Libraries
---------
- [Stabilize custom allocators](https://github.com/rust-lang/rust/pull/156882)
  - Supports global allocator traits

Cargo
-----
- [Add workspace resolver v3 default](https://github.com/rust-lang/cargo/pull/99999)

Compatibility Notes
-------------------
- [Reject invalid repr attributes](https://github.com/rust-lang/rust/pull/162160)
`;

  const parsed = parseReleasesMarkdown(sampleMd);
  const v100 = parsed.get('1.100.0');
  assert.ok(v100);
  assert.equal(v100.releaseDate, '2026-11-12');
  assert.equal(v100.notes.highlights[0].text, 'Stabilize never type');
  assert.equal(v100.notes.highlights[0].links[0].url, 'https://github.com/rust-lang/rust/pull/155499');
  assert.equal(v100.notes.highlights[1].text, 'Lint against repeated `#[repr(..)]` attributes');
  assert.equal(v100.notes.highlights[1].links[0].url, 'https://github.com/rust-lang/rust/pull/157036');
  assert.equal(v100.notes.highlights[2].links[0].url, 'https://github.com/rust-lang/rust/pull/161005');
  assert.equal(v100.notes.compiler[0].text, 'Stabilize -Cprofile-sample-use');
  assert.equal(v100.notes.libraries[0].subItems[0], 'Supports global allocator traits');
  assert.equal(v100.notes.cargo[0].text, 'Add workspace resolver v3 default');
  assert.equal(v100.notes.compatibility[0].text, 'Reject invalid repr attributes');
});

test('computeRustTrainSchedule matches official 6-week Rust Forge cadence', () => {
  const schedule = computeRustTrainSchedule(new Date('2026-11-26T00:00:00Z'));
  assert.equal(schedule.stableVersion, '1.100.0');
  assert.equal(schedule.stableReleaseDate, '2026-11-12');
  assert.equal(schedule.betaVersion, '1.101.0');
  assert.equal(schedule.betaExpectedStableDate, '2026-12-24');
});

test('parseBlogReleasesJson parses official announcement URLs and ignores nightly', () => {
  const entries = parseBlogReleasesJson({
    releases: [
      { title: 'Announcing Rust 1.100.0', url: '2026/11/12/Rust-1.100.0/' },
      { title: 'Announcing Rust 1.0', url: '2015/05/15/Rust-1.0/' },
    ],
  });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].version, '1.100.0');
  assert.equal(entries[0].blogUrl, 'https://blog.rust-lang.org/2026/11/12/Rust-1.100.0/');
  assert.equal(entries[1].version, '1.0.0');
});

test('ReleaseDatabase rejects Nightly, prevents duplicates, and promotes Beta to Stable in-place', () => {
  const db = new ReleaseDatabase(':memory:');

  // 1. Nightly must be rejected
  const nightlyRes = db.upsertBetaRelease({
    version: '1.102.0-nightly',
    baseVersion: '1.102.0',
    releaseDate: '2026-11-26',
    expectedStableDate: null,
    cargoVersion: null,
    gitCommitHash: null,
    releaseNotesUrl: 'https://forge.rust-lang.org/',
  });
  assert.equal(nightlyRes, 'rejected');
  assert.equal(db.getReleases().length, 0);

  // 2. Insert Beta 1.101.0-beta.2 then update to 1.101.0-beta.3 (same row, no duplicate)
  assert.equal(
    db.upsertBetaRelease({
      version: '1.101.0-beta.2',
      baseVersion: '1.101.0',
      releaseDate: '2026-11-18',
      expectedStableDate: '2026-12-24',
      cargoVersion: '0.102.0-beta.2',
      gitCommitHash: 'aaa111',
      releaseNotesUrl: 'https://forge.rust-lang.org/',
    }),
    'added'
  );
  assert.equal(
    db.upsertBetaRelease({
      version: '1.101.0-beta.3',
      baseVersion: '1.101.0',
      releaseDate: '2026-11-23',
      expectedStableDate: '2026-12-24',
      cargoVersion: '0.102.0-beta.3',
      gitCommitHash: 'bbb222',
      releaseNotesUrl: 'https://forge.rust-lang.org/',
    }),
    'updated'
  );
  assert.equal(
    db.upsertBetaRelease({
      version: '1.101.0-beta.3',
      baseVersion: '1.101.0',
      releaseDate: '2026-11-23',
      expectedStableDate: '2026-12-24',
      cargoVersion: '0.102.0-beta.3',
      gitCommitHash: 'bbb222',
      releaseNotesUrl: 'https://forge.rust-lang.org/',
    }),
    'unchanged'
  );
  assert.equal(db.getReleases().length, 1);

  // 3. Promote Beta 1.101.0 -> Stable 1.101.0 in place (no duplicate created)
  const promoRes = db.upsertStableRelease({
    version: '1.101.0',
    releaseDate: '2026-12-24',
    cargoVersion: '0.102.0',
    gitCommitHash: 'ccc333',
    summary: 'Stabilized feature X',
    blogUrl: 'https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/',
    releaseNotesUrl: 'https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/',
    notes: null,
  });
  assert.equal(promoRes, 'promoted');
  assert.equal(db.getReleases().length, 1);

  const promoted = db.getReleaseByVersion('1.101.0');
  assert.ok(promoted);
  assert.equal(promoted.channel, 'stable');
  assert.equal(promoted.status, 'promoted_stable');
  assert.equal(promoted.promotedFromBeta, true);
  assert.equal(promoted.betaVersion, '1.101.0-beta.3');
  assert.equal(promoted.betaFirstSeenDate, '2026-11-18');
  assert.deepEqual(promoted.betaBuilds, ['1.101.0-beta.2', '1.101.0-beta.3']);

  // 4. Re-syncing stable produces 'unchanged' and beta cannot downgrade stable
  assert.equal(
    db.upsertStableRelease({
      version: '1.101.0',
      releaseDate: '2026-12-24',
      cargoVersion: '0.102.0',
      gitCommitHash: 'ccc333',
      summary: 'Stabilized feature X',
      blogUrl: 'https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/',
      releaseNotesUrl: 'https://blog.rust-lang.org/2026/12/24/Rust-1.101.0/',
      notes: null,
    }),
    'unchanged'
  );
  assert.equal(
    db.upsertBetaRelease({
      version: '1.101.0-beta.3',
      baseVersion: '1.101.0',
      releaseDate: '2026-11-23',
      expectedStableDate: '2026-12-24',
      cargoVersion: '0.102.0-beta.3',
      gitCommitHash: 'bbb222',
      releaseNotesUrl: 'https://forge.rust-lang.org/',
    }),
    'unchanged'
  );
  assert.equal(db.getReleaseByVersion('1.101.0')?.channel, 'stable');

  // 5. Add another stable 1.100.0 and verify sort & semver ordering
  assert.equal(
    db.upsertStableRelease({
      version: '1.100.0',
      releaseDate: '2026-11-12',
      cargoVersion: '0.101.0',
      gitCommitHash: 'ddd444',
      summary: 'Stabilize never type',
      blogUrl: 'https://blog.rust-lang.org/2026/11/12/Rust-1.100.0/',
      releaseNotesUrl: 'https://blog.rust-lang.org/2026/11/12/Rust-1.100.0/',
      notes: null,
    }),
    'added'
  );
  const descList = db.getReleases({ sort: 'desc' });
  assert.equal(descList[0].version, '1.101.0');
  assert.equal(descList[1].version, '1.100.0');

  const ascList = db.getReleases({ sort: 'asc' });
  assert.equal(ascList[0].version, '1.100.0');
  assert.equal(ascList[1].version, '1.101.0');

  assert.equal(extractBaseVersion('1.101.0-beta.3'), '1.101.0');
  assert.ok(compareSemverDesc('1.100.0', '1.99.1') < 0);

  db.close();
});
