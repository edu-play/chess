import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AppShell from './components/layout/AppShell';
import HomeView from './components/views/HomeView';
import RepertoireView from './components/views/RepertoireView';
import PuzzlesView from './components/views/PuzzlesView';
import AnalysisView from './components/views/AnalysisView';
import ReviewView from './components/views/ReviewView';
import PlayView from './components/views/PlayView';
import SettingsModal from './components/views/SettingsModal';
import { OPENINGS, flattenRepertoireLines } from './data/openings';
import { getDueCards } from './services/srs';
import { DEFAULT_STATE, loadState, saveState } from './services/storage';
import { setSoundEnabled } from './components/board/sound';

const VALID_TABS = new Set(['home', 'repertoire', 'puzzles', 'analysis', 'review', 'play']);

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function getInitialTabFromUrl() {
  if (typeof window === 'undefined') return 'home';
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && VALID_TABS.has(tab)) return tab;
  } catch {
    // ignore invalid URL
  }
  return 'home';
}

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  );
}

const INSTALL_DISMISS_KEY = 'chessmaster_install_dismissed_v1';

export default function App() {
  const [state, setState] = useState(() => {
    try {
      return loadState();
    } catch {
      return cloneDefaultState();
    }
  });

  const [activeTab, setActiveTab] = useState(getInitialTabFromUrl);
  const [initialPayload, setInitialPayload] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_DISMISS_KEY) === '1' || isStandaloneMode();
    } catch {
      return isStandaloneMode();
    }
  });

  const settings = state?.settings || DEFAULT_STATE.settings;
  const lang = settings.lang || 'th';
  const theme = settings.theme === 'light' ? 'light' : 'dark';
  const boardTheme = settings.boardTheme || 'green';

  // Sync theme, board theme, language, and sound setting with document/audio layer
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-board-theme', boardTheme);
    document.documentElement.setAttribute('lang', lang);
  }, [theme, boardTheme, lang]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const handleAppInstalled = () => {
      setInstallPromptEvent(null);
      setInstallDismissed(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (!installPromptEvent) return;
    try {
      await installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstallDismissed(true);
      }
      setInstallPromptEvent(null);
    } catch {
      setInstallPromptEvent(null);
    }
  }, [installPromptEvent]);

  const handleDismissInstall = useCallback(() => {
    setInstallDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      setSoundEnabled(settings.soundEnabled !== false);
    } catch {
      // ignore if audio unavailable
    }
  }, [settings.soundEnabled]);

  const handleUpdateState = useCallback((updaterOrPatch) => {
    setState((prev) => {
      const next =
        typeof updaterOrPatch === 'function'
          ? updaterOrPatch(prev)
          : updaterOrPatch && typeof updaterOrPatch === 'object'
            ? {
                ...prev,
                ...updaterOrPatch,
                settings: updaterOrPatch.settings
                  ? { ...prev.settings, ...updaterOrPatch.settings }
                  : prev.settings,
              }
            : prev;

      try {
        saveState(next);
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleUpdateSettings = useCallback(
    (patch) => {
      handleUpdateState((prev) => ({
        ...prev,
        settings: {
          ...(prev.settings || DEFAULT_STATE.settings),
          ...patch,
        },
      }));
    },
    [handleUpdateState]
  );

  const handleResetProgress = useCallback(() => {
    const fresh = cloneDefaultState();
    // Preserve user UI preferences (lang, theme, boardTheme) on progress reset
    fresh.settings = {
      ...fresh.settings,
      lang: settings.lang || 'th',
      theme: settings.theme || 'dark',
      boardTheme: settings.boardTheme || 'green',
      soundEnabled: settings.soundEnabled !== false,
      showCoordinates: settings.showCoordinates !== false,
    };
    try {
      saveState(fresh);
    } catch {
      // ignore
    }
    setState(fresh);
    setInitialPayload(null);
  }, [settings.boardTheme, settings.lang, settings.showCoordinates, settings.soundEnabled, settings.theme]);

  const handleNavigate = useCallback((tab, payload = null) => {
    if (!VALID_TABS.has(tab)) return;
    setActiveTab(tab);
    setInitialPayload(payload);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (tab === 'home') {
          url.searchParams.delete('tab');
        } else {
          url.searchParams.set('tab', tab);
        }
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore history API errors
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const dueCount = useMemo(() => {
    try {
      const baseLines = flattenRepertoireLines(OPENINGS);
      const customLines = Array.isArray(state?.customLines) ? state.customLines : [];
      const allLines = [
        ...baseLines,
        ...customLines.map((cl) => ({
          lineId: cl.id || cl.lineId,
          moves: cl.moves || [],
        })),
      ];
      return getDueCards(allLines, state?.srs || {}).length;
    } catch {
      return 0;
    }
  }, [state?.customLines, state?.srs]);

  const sharedViewProps = {
    state,
    onUpdateState: handleUpdateState,
    lang,
    onNavigate: handleNavigate,
    initialPayload,
  };

  return (
    <>
      {!isOnline && (
        <div className="pwa-offline-bar" role="status" aria-live="polite">
          <span className="pwa-offline-dot" aria-hidden="true" />
          {lang === 'th'
            ? 'โหมดออฟไลน์ — ยังฝึก Opening โจทย์ และวิเคราะห์เกมได้ปกติ'
            : 'Offline mode — drills, puzzles & engine still work locally'}
        </div>
      )}

      <AppShell
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab, null)}
        dueCount={dueCount}
        streakDays={state?.streakDays || 0}
        lang={lang}
        theme={theme}
        onToggleLang={() => handleUpdateSettings({ lang: lang === 'th' ? 'en' : 'th' })}
        onToggleTheme={() => handleUpdateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
        onOpenSettings={() => setSettingsOpen(true)}
      >
        {activeTab === 'home' && <HomeView {...sharedViewProps} />}
        {activeTab === 'repertoire' && <RepertoireView {...sharedViewProps} />}
        {activeTab === 'puzzles' && <PuzzlesView {...sharedViewProps} />}
        {activeTab === 'analysis' && <AnalysisView {...sharedViewProps} />}
        {activeTab === 'review' && <ReviewView {...sharedViewProps} />}
        {activeTab === 'play' && <PlayView {...sharedViewProps} />}
      </AppShell>

      {installPromptEvent && !installDismissed && (
        <aside className="pwa-install-banner" role="dialog" aria-label={lang === 'th' ? 'ติดตั้งแอป' : 'Install App'}>
          <div className="pwa-install-info">
            <img src="./icon-192.png" alt="" width="36" height="36" className="pwa-install-icon" />
            <div>
              <div className="pwa-install-title">
                {lang === 'th' ? 'ติดตั้ง ChessMaster บนเครื่อง' : 'Install ChessMaster App'}
              </div>
              <div className="pwa-install-desc">
                {lang === 'th' ? 'เปิดเร็วเต็มจอ ฝึกได้แม้ออฟไลน์' : 'Launch fullscreen, practice offline'}
              </div>
            </div>
          </div>
          <div className="pwa-install-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={handleInstallClick}>
              {lang === 'th' ? 'ติดตั้ง' : 'Install'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleDismissInstall}
              aria-label={lang === 'th' ? 'ปิด' : 'Dismiss'}
            >
              {lang === 'th' ? 'ไว้ทีหลัง' : 'Later'}
            </button>
          </div>
        </aside>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onResetProgress={handleResetProgress}
      />
    </>
  );
}
