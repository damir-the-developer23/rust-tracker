import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import type { ReleaseRecord, SyncStatusSummary } from './shared/types';
import { Header, type AppTab } from './components/Header';
import { OverviewPage } from './components/OverviewPage';
import { StablePage } from './components/StablePage';
import { BetaPage } from './components/BetaPage';
import { VersionHistory } from './components/VersionHistory';
import { InfoPage } from './components/InfoPage';
import { ReleaseDetail } from './components/ReleaseDetail';

type RouteState =
  | { kind: 'tab'; tab: AppTab }
  | { kind: 'release'; version: string };

function parseLocationRoute(pathname: string): RouteState {
  const releaseMatch = pathname.match(/^\/releases\/([^/]+)\/?$/);
  if (releaseMatch) {
    return { kind: 'release', version: decodeURIComponent(releaseMatch[1]) };
  }
  const normalized = pathname.replace(/\/+$/, '') || '/';
  switch (normalized) {
    case '/stable':
      return { kind: 'tab', tab: 'stable' };
    case '/beta':
      return { kind: 'tab', tab: 'beta' };
    case '/history':
      return { kind: 'tab', tab: 'history' };
    case '/info':
      return { kind: 'tab', tab: 'info' };
    default:
      return { kind: 'tab', tab: 'overview' };
  }
}

function tabToPath(tab: AppTab): string {
  switch (tab) {
    case 'overview':
      return '/';
    case 'stable':
      return '/stable';
    case 'beta':
      return '/beta';
    case 'history':
      return '/history';
    case 'info':
      return '/info';
  }
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() =>
    parseLocationRoute(window.location.pathname)
  );
  const [lastTab, setLastTab] = useState<AppTab>(() => {
    const initial = parseLocationRoute(window.location.pathname);
    return initial.kind === 'tab' ? initial.tab : 'overview';
  });

  const [status, setStatus] = useState<SyncStatusSummary | null>(null);
  const [allReleases, setAllReleases] = useState<ReleaseRecord[]>([]);
  const [detailRelease, setDetailRelease] = useState<ReleaseRecord | null>(null);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Filter & sort state for Version History window
  const [channelFilter, setChannelFilter] = useState<'all' | 'stable' | 'beta'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const fetchOverviewData = useCallback(async () => {
    try {
      setFetchError(null);
      const [statusRes, releasesRes] = await Promise.all([
        fetch('/api/status'),
        fetch('/api/releases?channel=all&sort=desc'),
      ]);

      if (!statusRes.ok || !releasesRes.ok) {
        throw new Error('Не удалось загрузить данные с сервера');
      }

      const statusData = (await statusRes.json()) as SyncStatusSummary;
      const releasesData = (await releasesRes.json()) as {
        releases: ReleaseRecord[];
      };

      setStatus(statusData);
      setAllReleases(releasesData.releases);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : 'Ошибка соединения с сервером'
      );
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const fetchReleaseDetail = useCallback(async (version: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/releases/${encodeURIComponent(version)}`);
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? `Версия ${version} не найдена в базе данных`
            : 'Ошибка при загрузке сведений о релизе'
        );
      }
      const data = (await res.json()) as { release: ReleaseRecord };
      setDetailRelease(data.release);
    } catch (err) {
      setDetailRelease(null);
      setDetailError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  // Initial load + automatic periodic UI refresh
  useEffect(() => {
    void fetchOverviewData();
  }, [fetchOverviewData]);

  useEffect(() => {
    const intervalMs = status?.isSyncing ? 2500 : 60000;
    const timer = window.setInterval(() => {
      void fetchOverviewData();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [status?.isSyncing, fetchOverviewData]);

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = parseLocationRoute(window.location.pathname);
      setRoute(next);
      if (next.kind === 'tab') {
        setLastTab(next.tab);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const selectedVersion = route.kind === 'release' ? route.version : null;

  useEffect(() => {
    if (selectedVersion) {
      const cached = allReleases.find(
        (r) =>
          r.version === selectedVersion ||
          r.baseVersion === selectedVersion ||
          r.betaVersion === selectedVersion
      );
      if (cached) {
        setDetailRelease(cached);
      }
      void fetchReleaseDetail(selectedVersion);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setDetailRelease(null);
      setDetailError(null);
    }
  }, [selectedVersion, allReleases, fetchReleaseDetail]);

  const handleNavigateTab = (tab: AppTab) => {
    const targetPath = tabToPath(tab);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab }, '', targetPath);
    }
    setLastTab(tab);
    setRoute({ kind: 'tab', tab });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectVersion = (version: string) => {
    if (route.kind === 'tab') {
      setLastTab(route.tab);
    }
    const targetPath = `/releases/${encodeURIComponent(version)}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ version }, '', targetPath);
    }
    setRoute({ kind: 'release', version });
  };

  const handleBackFromDetail = () => {
    handleNavigateTab(lastTab);
  };

  const stableReleases = useMemo(
    () => allReleases.filter((r) => r.channel === 'stable'),
    [allReleases]
  );

  const betaReleases = useMemo(
    () => allReleases.filter((r) => r.channel === 'beta' || r.promotedFromBeta),
    [allReleases]
  );

  const latestStable = stableReleases[0] ?? null;
  const activeBeta =
    betaReleases.find((r) => r.channel === 'beta') ?? betaReleases[0] ?? null;

  const filteredHistoryReleases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = allReleases.filter((r) => {
      if (channelFilter === 'stable' && r.channel !== 'stable') return false;
      if (channelFilter === 'beta' && r.channel !== 'beta' && !r.promotedFromBeta) {
        return false;
      }
      if (!q) return true;
      return (
        r.version.toLowerCase().includes(q) ||
        r.baseVersion.toLowerCase().includes(q) ||
        (r.betaVersion && r.betaVersion.toLowerCase().includes(q)) ||
        (r.summary && r.summary.toLowerCase().includes(q))
      );
    });

    if (sortOrder === 'asc') {
      return [...base].reverse();
    }
    return base;
  }, [allReleases, channelFilter, searchQuery, sortOrder]);

  const activeTab: AppTab | null = route.kind === 'tab' ? route.tab : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#0D0F12] text-[#ECEEF2]">
      <Header activeTab={activeTab} onNavigateTab={handleNavigateTab} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 pb-16">
        {fetchError && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#FCA5A5]"
          >
            {fetchError}
          </div>
        )}

        {route.kind === 'release' ? (
          <motion.div
            key={`release-${route.version}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <ReleaseDetail
              release={detailRelease}
              loading={loadingDetail}
              error={detailError}
              onBack={handleBackFromDetail}
            />
          </motion.div>
        ) : route.tab === 'stable' ? (
          <motion.div
            key="stable"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          >
            <StablePage
              stableReleases={stableReleases}
              loading={loadingOverview}
              onSelectVersion={handleSelectVersion}
            />
          </motion.div>
        ) : route.tab === 'beta' ? (
          <motion.div
            key="beta"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          >
            <BetaPage
              betaReleases={betaReleases}
              schedule={status?.schedule ?? null}
              loading={loadingOverview}
              onSelectVersion={handleSelectVersion}
            />
          </motion.div>
        ) : route.tab === 'history' ? (
          <motion.div
            key="history"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          >
            <VersionHistory
              releases={filteredHistoryReleases}
              channelFilter={channelFilter}
              searchQuery={searchQuery}
              sortOrder={sortOrder}
              loading={loadingOverview}
              onChannelChange={setChannelFilter}
              onSearchChange={setSearchQuery}
              onSortChange={setSortOrder}
              onSelectVersion={handleSelectVersion}
            />
          </motion.div>
        ) : route.tab === 'info' ? (
          <motion.div
            key="info"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          >
            <InfoPage status={status} />
          </motion.div>
        ) : (
          <motion.div
            key="overview"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          >
            <OverviewPage
              status={status}
              latestStable={latestStable}
              activeBeta={activeBeta}
              loading={loadingOverview}
              onSelectVersion={handleSelectVersion}
              onNavigateTab={handleNavigateTab}
            />
          </motion.div>
        )}
      </main>

      <footer className="border-t border-white/[0.08] py-5 text-xs text-[#9CA3AF]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Rust Release Tracker · Автоматический мониторинг релизов</span>
          <button
            type="button"
            onClick={() => handleNavigateTab('info')}
            className="text-left sm:text-right text-[#9CA3AF] hover:text-white transition-colors"
          >
            Источники и регламент работы →
          </button>
        </div>
      </footer>
    </div>
  );
}
