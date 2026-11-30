import { useCallback, useEffect, useRef, useState } from 'react';
import { BauhausModal } from './components/BauhausModal';
import { Day7FinaleScene } from './components/Day7FinaleScene';
import { GameplayScreen } from './components/GameplayScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { SplashScreen } from './components/SplashScreen';
import { WeekBookCeremonyScene } from './components/WeekBookCeremonyScene';
import { audioEngine } from './game/audioEngine';
import { applyPaletteToDocument, PALETTES, WEATHER_ORDER } from './game/palettes';
import {
  loadSettings,
  loadStats,
  recordRoundStats,
  saveSettings,
  updateEquippedPalette,
} from './game/storage';
import {
  attachPendingWeekBookPage,
  createTestDay7Archive,
  getAttachedDaysCount,
  getCurrentWeekBookDay,
  isWeekBookLockedForToday,
  loadWeekBookState,
  normalizeWeekBookState,
  recordWeekBookWord,
  WEEK_BOOK_DAILY_GOAL,
} from './game/weekBook';
import type {
  GameMode,
  GameSettings,
  ModalType,
  PaletteId,
  PlayerStats,
  RoundSummaryData,
  SavedWeekBookArchive,
  ScreenState,
  WeatherType,
  WeekBookDayEntry,
  WeekBookState,
} from './game/types';

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('SPLASH');
  const [mode, setMode] = useState<GameMode>('classic');
  const [weather, setWeather] = useState<WeatherType>('rain');
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [weekBookState, setWeekBookState] = useState<WeekBookState>(() => loadWeekBookState());
  const [ceremonyDayEntry, setCeremonyDayEntry] = useState<WeekBookDayEntry | null>(null);
  const [finaleArchive, setFinaleArchive] = useState<SavedWeekBookArchive | null>(null);
  const [lobbyToast, setLobbyToast] = useState<string | null>(null);

  const statsRef = useRef<PlayerStats>(stats);
  statsRef.current = stats;
  const weekBookRef = useRef<WeekBookState>(weekBookState);
  weekBookRef.current = weekBookState;
  const lobbyToastTimerRef = useRef<number | null>(null);

  const palette = PALETTES[stats.equippedPalette] ?? PALETTES.classic1923;

  const showLobbyToast = useCallback((msg: string, ms = 2200) => {
    setLobbyToast(msg);
    if (lobbyToastTimerRef.current !== null) {
      window.clearTimeout(lobbyToastTimerRef.current);
    }
    lobbyToastTimerRef.current = window.setTimeout(() => {
      setLobbyToast(null);
    }, ms);
  }, []);

  // Cleanup lobby toast timer
  useEffect(() => {
    return () => {
      if (lobbyToastTimerRef.current !== null) {
        window.clearTimeout(lobbyToastTimerRef.current);
      }
    };
  }, []);

  // Re-normalize Week Book whenever entering Lobby (checks date rollover & 7-day archive expiry)
  useEffect(() => {
    if (screen === 'LOBBY') {
      const normalized = normalizeWeekBookState(weekBookRef.current);
      weekBookRef.current = normalized;
      setWeekBookState(normalized);
    }
  }, [screen]);

  // Apply Bauhaus palette tokens to document root
  useEffect(() => {
    applyPaletteToDocument(palette);
  }, [palette]);

  // Sync audio engine settings & context
  useEffect(() => {
    audioEngine.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    audioEngine.setContextState(weather, screen === 'PLAYING', mode === 'zen');
  }, [weather, screen, mode]);

  // Lobby keyboard shortcuts (Enter/Space to start, 1-4 to preview weather)
  useEffect(() => {
    if (screen !== 'LOBBY' || activeModal !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        audioEngine.unlock();
        audioEngine.playMarimbaNote(659.25, 0.14);
        setMode('classic');
        setScreen('PLAYING');
      } else if (e.key === '1') {
        handleSelectWeather('rain');
      } else if (e.key === '2') {
        handleSelectWeather('snow');
      } else if (e.key === '3') {
        handleSelectWeather('wind');
      } else if (e.key === '4') {
        handleSelectWeather('sun');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, activeModal]);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleToggleAudioQuick = useCallback(() => {
    setSettings((prev) => {
      const currentlyMuted = !prev.musicEnabled && !prev.sfxEnabled;
      const next: GameSettings = currentlyMuted
        ? { ...prev, musicEnabled: true, sfxEnabled: true }
        : { ...prev, musicEnabled: false, sfxEnabled: false };
      saveSettings(next);
      audioEngine.applySettings(next);
      if (currentlyMuted) {
        audioEngine.unlock();
        audioEngine.playMarimbaNote(523.25, 0.12);
      }
      return next;
    });
  }, []);

  const handleSelectWeather = useCallback((nextWeather: WeatherType) => {
    setWeather(nextWeather);
    audioEngine.playWeatherSwitch(nextWeather);
  }, []);

  const handleCycleWeather = useCallback(() => {
    setWeather((prev) => {
      const idx = WEATHER_ORDER.indexOf(prev);
      const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
      audioEngine.playWeatherSwitch(next);
      return next;
    });
  }, []);

  const handleStartGame = useCallback((nextMode: GameMode) => {
    audioEngine.unlock();
    audioEngine.playMarimbaNote(659.25, 0.14);
    setMode(nextMode);
    setActiveModal(null);
    setScreen('PLAYING');
  }, []);

  const handleExitToLobby = useCallback(() => {
    setActiveModal(null);
    setScreen('LOBBY');
  }, []);

  const handleSelectPalette = useCallback((paletteId: PaletteId) => {
    const next = updateEquippedPalette(statsRef.current, paletteId);
    statsRef.current = next;
    setStats(next);
  }, []);

  const handleRecordRound = useCallback(
    (rawSummary: RoundSummaryData): RoundSummaryData => {
      const res = recordRoundStats(statsRef.current, {
        mode: rawSummary.mode,
        score: rawSummary.score,
        wordsFound: rawSummary.wordsFound,
        bestCombo: rawSummary.bestCombo,
        physicsBonuses: rawSummary.physicsBonuses,
        dailyCompleted: rawSummary.mode === 'daily' && rawSummary.wordsFound.length > 0,
      });
      statsRef.current = res.nextStats;
      setStats(res.nextStats);
      return {
        ...rawSummary,
        isNewBest: res.isNewBest,
        newlyUnlockedPalettes: res.newlyUnlockedPalettes,
      };
    },
    [],
  );

  // Persist every Week Book word immediately so 2-3 sessions accumulate seamlessly to 10 words
  const handleWeekBookWordFound = useCallback((word: string, activeWeather: WeatherType) => {
    const { nextState } = recordWeekBookWord(weekBookRef.current, word, activeWeather);
    weekBookRef.current = nextState;
    setWeekBookState(nextState);

    // Also credit the word toward lifetime player stats & milestone theme unlocks
    const res = recordRoundStats(statsRef.current, {
      mode: 'weekbook',
      score: 0,
      wordsFound: [word],
      bestCombo: 1,
      physicsBonuses: 0,
      dailyCompleted: false,
    });
    statsRef.current = res.nextStats;
    setStats(res.nextStats);
  }, []);

  // Top hanging book clicked in Lobby
  const handleClickHangingBook = useCallback(() => {
    const wb = normalizeWeekBookState(weekBookRef.current);
    weekBookRef.current = wb;
    setWeekBookState(wb);

    if (wb.pendingAttachDay !== null) {
      const pendingEntry = wb.days.find((d) => d.dayNumber === wb.pendingAttachDay) ?? getCurrentWeekBookDay(wb);
      setCeremonyDayEntry(pendingEntry);
      setScreen('WEEKBOOK_CEREMONY');
      return;
    }

    const curr = getCurrentWeekBookDay(wb);
    if (isWeekBookLockedForToday(wb)) {
      showLobbyToast('Wait for Tomorrow');
    } else {
      showLobbyToast(`Day ${curr.dayNumber} · ${curr.words.length}/${WEEK_BOOK_DAILY_GOAL} words collected`);
    }
  }, [showLobbyToast]);

  // Bottom Week Book button clicked while disabled/locked for today
  const handleLockedWeekBookTap = useCallback(() => {
    if (weekBookRef.current.pendingAttachDay !== null) {
      showLobbyToast('Tap the hanging book above to attach your page');
    } else {
      showLobbyToast('Wait for Tomorrow');
    }
  }, [showLobbyToast]);

  // Hanging Book Attachment Ceremony finished (or skipped)
  const handleCeremonyComplete = useCallback(() => {
    const { nextState, triggerDay7Finale, archive } = attachPendingWeekBookPage(
      weekBookRef.current,
      statsRef.current.equippedPalette,
    );
    weekBookRef.current = nextState;
    setWeekBookState(nextState);
    setCeremonyDayEntry(null);

    if (triggerDay7Finale && archive) {
      setFinaleArchive(archive);
      setScreen('DAY7_FINALE');
    } else {
      setScreen('LOBBY');
    }
  }, []);

  // Test trigger: jump straight into Day 7 page-turning book finale + Save Book
  const handleTestDay7 = useCallback(() => {
    const { nextState, archive } = createTestDay7Archive(
      weekBookRef.current,
      statsRef.current.equippedPalette,
    );
    weekBookRef.current = nextState;
    setWeekBookState(nextState);
    setFinaleArchive(archive);
    setScreen('DAY7_FINALE');
  }, []);

  const currentBookDay = getCurrentWeekBookDay(weekBookState);

  return (
    <div
      className="paper-grain relative w-full h-full overflow-hidden"
      style={{ backgroundColor: palette.paper, color: palette.ink }}
    >
      {screen === 'SPLASH' && (
        <SplashScreen
          palette={palette}
          onFinish={() => setScreen('LOBBY')}
        />
      )}

      {screen === 'LOBBY' && (
        <LobbyScreen
          palette={palette}
          weather={weather}
          stats={stats}
          weekBookState={weekBookState}
          lobbyToast={lobbyToast}
          onSelectWeather={handleSelectWeather}
          onCycleWeather={handleCycleWeather}
          onStartGame={handleStartGame}
          onOpenModal={setActiveModal}
          onClickHangingBook={handleClickHangingBook}
          onLockedWeekBookTap={handleLockedWeekBookTap}
          onTestDay7={handleTestDay7}
        />
      )}

      {screen === 'PLAYING' && (
        <GameplayScreen
          mode={mode}
          initialWeather={weather}
          palette={palette}
          settings={settings}
          weekBookDay={currentBookDay.dayNumber}
          initialWeekBookWords={currentBookDay.words}
          onWeekBookWordFound={handleWeekBookWordFound}
          onWeatherChange={setWeather}
          onExitToLobby={handleExitToLobby}
          onOpenSettings={() => setActiveModal('settings')}
          onSelectPalette={handleSelectPalette}
          onToggleAudioQuick={handleToggleAudioQuick}
          onRecordRound={handleRecordRound}
        />
      )}

      {screen === 'WEEKBOOK_CEREMONY' && ceremonyDayEntry && (
        <WeekBookCeremonyScene
          palette={palette}
          dayEntry={ceremonyDayEntry}
          attachedBeforeCount={getAttachedDaysCount(weekBookState)}
          onComplete={handleCeremonyComplete}
        />
      )}

      {screen === 'DAY7_FINALE' && finaleArchive && (
        <Day7FinaleScene
          palette={palette}
          archive={finaleArchive}
          onCloseToLobby={(savedToSettingsNotice) => {
            setScreen('LOBBY');
            if (savedToSettingsNotice) {
              showLobbyToast('Saved in Settings · Week Book Download', 2800);
            }
          }}
        />
      )}

      <BauhausModal
        modal={activeModal}
        palette={palette}
        settings={settings}
        stats={stats}
        savedWeekBookArchive={weekBookState.savedArchive}
        weekBookCurrentDay={weekBookState.currentDayNumber}
        onClose={() => setActiveModal(null)}
        onUpdateSettings={handleUpdateSettings}
        onSelectPalette={handleSelectPalette}
        onReplaySplash={() => setScreen('SPLASH')}
        onReplayWeekBookFinale={() => {
          if (weekBookState.savedArchive) {
            setFinaleArchive(weekBookState.savedArchive);
            setScreen('DAY7_FINALE');
          }
        }}
      />
    </div>
  );
}
