import { useEffect, useState } from 'react';
import { Check, Download, Lock, Play, Share2, X } from 'lucide-react';
import { audioEngine } from '../game/audioEngine';
import { isNativeApp } from '../game/native';
import {
  getPaletteUnlockProgress,
  PALETTE_ORDER,
  PALETTES,
  WEATHER_META,
  WEATHER_ORDER,
} from '../game/palettes';
import {
  canShareExportedBook,
  formatExportSize,
  generateAnimatedWeekBook,
  saveExportedBook,
  shareExportedWeekBook,
  type ExportedWeekBook,
} from '../game/weekBookExport';
import type {
  BauhausPalette,
  GameSettings,
  ModalType,
  PaletteId,
  PlayerStats,
  SavedWeekBookArchive,
} from '../game/types';
import { WeatherGlyph } from './GameIcon';

const PRIVACY_POLICY_URL = 'https://mindmazegames.netlify.app/privacy-policy';

interface BauhausModalProps {
  modal: ModalType;
  palette: BauhausPalette;
  settings: GameSettings;
  stats: PlayerStats;
  savedWeekBooks: SavedWeekBookArchive[];
  weekBookCurrentDay: number;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onSelectPalette: (id: PaletteId) => void;
  onReplaySplash: () => void;
  onReplayWeekBookFinale: (book: SavedWeekBookArchive) => void;
}

function formatWeek(book: SavedWeekBookArchive): string {
  const format = (dateKey: string) =>
    new Date(`${dateKey}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${format(book.weekStartDate)} – ${format(book.weekEndDate)}`;
}

export function BauhausModal({
  modal,
  palette,
  settings,
  stats,
  savedWeekBooks,
  weekBookCurrentDay,
  onClose,
  onUpdateSettings,
  onSelectPalette,
  onReplaySplash,
  onReplayWeekBookFinale,
}: BauhausModalProps) {
  const [downloadingBook, setDownloadingBook] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [exportedBook, setExportedBook] = useState<ExportedWeekBook | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [pickedBookId, setPickedBookId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (exportedBook) URL.revokeObjectURL(exportedBook.url);
    };
  }, [exportedBook]);

  const selectedBook = savedWeekBooks.find((b) => b.id === pickedBookId) ?? savedWeekBooks.at(0);
  const selectedBookId = selectedBook?.id;

  // An export belongs to one book; drop it when another is picked or a new one is finished
  useEffect(() => {
    setExportedBook(null);
    setSaveNote(null);
  }, [selectedBookId]);

  if (!modal) return null;

  const canShareReadyBook = Boolean(exportedBook && canShareExportedBook(exportedBook));

  const handleDownloadSavedBook = async () => {
    if (!selectedBook || downloadingBook) return;
    audioEngine.playUiClick();
    setDownloadingBook(true);
    setDownloadProgress(5);
    const result = await generateAnimatedWeekBook(selectedBook, (pct) =>
      setDownloadProgress(pct),
    );
    setExportedBook(result);
    setSaveNote(await saveExportedBook(result));
    setDownloadingBook(false);
    audioEngine.playWordVictory(5, true);
  };

  const handleShareSavedBook = async () => {
    if (!exportedBook) return;
    audioEngine.playUiClick();
    await shareExportedWeekBook(exportedBook);
  };

  const heading =
    modal === 'settings'
      ? 'Settings'
      : modal === 'profile'
        ? 'Player Profile'
        : modal === 'store'
          ? 'Palette Store'
          : 'How to Play';

  const rank =
    stats.totalWords >= 60
      ? 'Bauhaus Master'
      : stats.totalWords >= 20
        ? 'Weimar Architect'
        : stats.totalWords >= 5
          ? 'Studio Designer'
          : 'Apprentice';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          audioEngine.playTileDeselect();
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div
        className="stamp-pop w-full max-w-md max-h-[86dvh] flex flex-col border-[3px]"
        style={{
          borderColor: palette.ink,
          backgroundColor: palette.paper,
          color: palette.ink,
          boxShadow: `8px 8px 0px ${palette.ink}`,
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5 border-b-[3px] shrink-0"
          style={{ borderColor: palette.ink }}
        >
          <h2 className="font-display font-black text-xl tracking-wide uppercase">{heading}</h2>
          <button
            type="button"
            onClick={() => {
              audioEngine.playTileDeselect();
              onClose();
            }}
            aria-label="Close modal"
            className="bauhaus-btn w-10 h-10 flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: palette.red, color: '#F4F1DE' }}
          >
            <X className="w-5 h-5" strokeWidth={3} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-3.5 overflow-y-auto no-scrollbar text-sm">
          {modal === 'settings' && (
            <>
              {/* Music Toggle + Volume */}
              <div className="border-[3px] p-3.5 space-y-2.5" style={{ borderColor: palette.ink }}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-display font-extrabold text-sm">Ambient Music</div>
                    <div className="text-xs opacity-75">Weather-Reactive</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.unlock();
                      onUpdateSettings({ musicEnabled: !settings.musicEnabled });
                    }}
                    className="bauhaus-btn min-w-[76px] h-10 px-3 font-display font-extrabold text-xs uppercase cursor-pointer"
                    style={{
                      backgroundColor: settings.musicEnabled ? palette.yellow : palette.paper,
                      color: palette.ink,
                    }}
                  >
                    {settings.musicEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                {settings.musicEnabled && (
                  <label className="flex items-center gap-3 text-xs font-semibold">
                    <span className="w-16 opacity-75">Volume</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={settings.musicVolume}
                      onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
                      className="flex-1 accent-[#18181B] cursor-pointer"
                    />
                    <span className="font-mono-num w-9 text-right">
                      {Math.round(settings.musicVolume * 100)}%
                    </span>
                  </label>
                )}
              </div>

              {/* Sound Effects Toggle + Volume */}
              <div className="border-[3px] p-3.5 space-y-2.5" style={{ borderColor: palette.ink }}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-display font-extrabold text-sm">Sound Effects</div>
                    <div className="text-xs opacity-75">Tile chimes, snow stacks, and wind sweeps</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.unlock();
                      onUpdateSettings({ sfxEnabled: !settings.sfxEnabled });
                    }}
                    className="bauhaus-btn min-w-[76px] h-10 px-3 font-display font-extrabold text-xs uppercase cursor-pointer"
                    style={{
                      backgroundColor: settings.sfxEnabled ? palette.yellow : palette.paper,
                      color: palette.ink,
                    }}
                  >
                    {settings.sfxEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                {settings.sfxEnabled && (
                  <label className="flex items-center gap-3 text-xs font-semibold">
                    <span className="w-16 opacity-75">Volume</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={settings.sfxVolume}
                      onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
                      className="flex-1 accent-[#18181B] cursor-pointer"
                    />
                    <span className="font-mono-num w-9 text-right">
                      {Math.round(settings.sfxVolume * 100)}%
                    </span>
                  </label>
                )}
              </div>

              {/* Min Word Length */}
              <div
                className="border-[3px] p-3.5 flex items-center justify-between gap-3"
                style={{ borderColor: palette.ink }}
              >
                <div>
                  <div className="font-display font-extrabold text-sm">Minimum Word Length</div>
                  <div className="text-xs opacity-75">3 letters for casual · 4 letters for challenge</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onUpdateSettings({ minWordLen: settings.minWordLen === 3 ? 4 : 3 });
                  }}
                  className="bauhaus-btn h-10 px-3.5 font-display font-extrabold text-xs uppercase whitespace-nowrap shrink-0 cursor-pointer"
                  style={{ backgroundColor: palette.blue, color: '#F4F1DE' }}
                >
                  {settings.minWordLen} Letters
                </button>
              </div>

              {/* Auto-Submit & Haptics */}
              <div
                className="border-[3px] p-3.5 flex items-center justify-between gap-3"
                style={{ borderColor: palette.ink }}
              >
                <div>
                  <div className="font-display font-extrabold text-sm">Auto-Submit 4+ Words</div>
                  <div className="text-xs opacity-75">Score valid 4+ letter chains immediately</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onUpdateSettings({ autoSubmit: !settings.autoSubmit });
                  }}
                  className="bauhaus-btn min-w-[84px] h-10 px-3 font-display font-extrabold text-xs uppercase whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: settings.autoSubmit ? palette.yellow : palette.paper,
                    color: palette.ink,
                  }}
                >
                  {settings.autoSubmit ? 'Auto' : 'Manual'}
                </button>
              </div>

              <div
                className="border-[3px] p-3.5 flex items-center justify-between gap-3"
                style={{ borderColor: palette.ink }}
              >
                <div>
                  <div className="font-display font-extrabold text-sm">Touch Haptics</div>
                  <div className="text-xs opacity-75">Subtle vibration feedback on mobile</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onUpdateSettings({ hapticsEnabled: !settings.hapticsEnabled });
                  }}
                  className="bauhaus-btn min-w-[76px] h-10 px-3 font-display font-extrabold text-xs uppercase cursor-pointer"
                  style={{
                    backgroundColor: settings.hapticsEnabled ? palette.yellow : palette.paper,
                    color: palette.ink,
                  }}
                >
                  {settings.hapticsEnabled ? 'On' : 'Off'}
                </button>
              </div>

              {/* Milestone Archival Bauhaus Themes */}
              <div className="border-[3px] p-3.5 space-y-3" style={{ borderColor: palette.ink }}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-extrabold text-sm">Archival Themes</div>
                    <div className="text-xs opacity-75">Unlock palettes via word & score milestones</div>
                  </div>
                  <span className="font-mono-num text-xs font-bold opacity-80 whitespace-nowrap">
                    {PALETTE_ORDER.filter((id) => getPaletteUnlockProgress(id, stats).unlocked).length}/{PALETTE_ORDER.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {PALETTE_ORDER.map((id) => {
                    const item = PALETTES[id];
                    const active = item.id === palette.id;
                    const { unlocked, progressPct, progressText } = getPaletteUnlockProgress(id, stats);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return;
                          audioEngine.unlock();
                          audioEngine.playWordVictory(3, false);
                          onSelectPalette(item.id);
                        }}
                        className={`w-full p-2.5 text-left border-[2.5px] transition-transform ${
                          unlocked
                            ? 'bauhaus-press cursor-pointer'
                            : 'opacity-75 cursor-not-allowed'
                        }`}
                        style={{
                          backgroundColor: item.paper,
                          color: item.ink,
                          borderColor: item.ink,
                          boxShadow: active ? `3px 3px 0px ${item.ink}` : 'none',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-display font-black text-xs uppercase flex items-center gap-1.5">
                              {!unlocked && <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />}
                              <span className="truncate">{item.name}</span>
                            </div>
                            <div className="text-[11px] font-semibold opacity-75 mt-0.5 leading-snug">
                              {unlocked ? item.desc : item.unlockRule?.requirementText}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="w-3.5 h-3.5 border-[1.5px] border-black" style={{ backgroundColor: item.red }} />
                            <span className="w-3.5 h-3.5 border-[1.5px] border-black" style={{ backgroundColor: item.blue }} />
                            <span className="w-3.5 h-3.5 border-[1.5px] border-black" style={{ backgroundColor: item.yellow }} />
                            <span
                              className="ml-1 px-2 py-0.5 text-[11px] font-display font-black uppercase border-[1.5px] border-black whitespace-nowrap"
                              style={{
                                backgroundColor: active ? item.ink : 'transparent',
                                color: active ? item.paper : item.ink,
                              }}
                            >
                              {active ? 'Active' : unlocked ? 'Use' : 'Locked'}
                            </span>
                          </div>
                        </div>

                        {!unlocked && (
                          <div className="mt-2 space-y-1">
                            <div
                              className="w-full h-2 border-[1.5px] overflow-hidden"
                              style={{ borderColor: item.ink, backgroundColor: item.card }}
                            >
                              <div
                                className="h-full transition-transform duration-200"
                                style={{
                                  width: `${progressPct}%`,
                                  backgroundColor: item.blue,
                                }}
                              />
                            </div>
                            <div className="text-[11px] font-mono-num font-bold opacity-75">
                              {progressText}
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Week Book Shelf: every finished book stays available to save or replay */}
              <div className="border-[3px] p-3.5 space-y-2.5" style={{ borderColor: palette.ink, backgroundColor: palette.card }}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-sm">Week Books</div>
                    <div className="text-xs opacity-75 leading-snug mt-0.5">
                      Finished books stay here. Pick one to save or replay.
                    </div>
                  </div>
                  {selectedBook && (
                    <span
                      className="px-2 py-0.5 border-[2px] font-mono-num font-bold text-[11px] shrink-0 whitespace-nowrap"
                      style={{ borderColor: palette.ink, backgroundColor: palette.yellow, color: palette.ink }}
                    >
                      {savedWeekBooks.length}
                    </span>
                  )}
                </div>

                {selectedBook ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto" role="group" aria-label="Finished Week Books">
                      {savedWeekBooks.map((book) => {
                        const picked = book.id === selectedBook.id;
                        return (
                          <button
                            key={book.id}
                            type="button"
                            disabled={downloadingBook}
                            aria-pressed={picked}
                            onClick={() => {
                              audioEngine.playUiClick();
                              setPickedBookId(book.id);
                            }}
                            className="bauhaus-press h-10 px-2.5 border-[2px] border-l-[8px] font-mono-num font-bold text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-60"
                            style={{
                              borderColor: palette.ink,
                              borderLeftColor: PALETTES[book.paletteId]?.blue ?? palette.blue,
                              backgroundColor: picked ? palette.yellow : palette.paper,
                              color: palette.ink,
                            }}
                          >
                            {formatWeek(book)}
                          </button>
                        );
                      })}
                    </div>

                    {downloadingBook && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span>Encoding MP4 video…</span>
                          <span className="font-mono-num">{downloadProgress}%</span>
                        </div>
                        <div
                          className="w-full h-2 border-[1.5px] overflow-hidden"
                          style={{ borderColor: palette.ink, backgroundColor: palette.paper }}
                        >
                          <div
                            className="h-full transition-[width] duration-150"
                            style={{ width: `${downloadProgress}%`, backgroundColor: palette.red }}
                          />
                        </div>
                      </div>
                    )}

                    {exportedBook && !downloadingBook && (
                      <div
                        className="border-[2px] p-2 space-y-2"
                        style={{ borderColor: palette.ink, backgroundColor: palette.paper }}
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" strokeWidth={3} />
                            <span>{saveNote ?? `${exportedBook.formatLabel} Ready`}</span>
                          </span>
                          <span className="font-mono-num opacity-75">
                            {formatExportSize(exportedBook.blob.size)}
                          </span>
                        </div>
                        <div className={`grid gap-2 ${canShareReadyBook ? 'grid-cols-2' : 'grid-cols-1'}`}>
                          <a
                            href={exportedBook.url}
                            download={exportedBook.filename}
                            onClick={(e) => {
                              audioEngine.playUiClick();
                              if (!isNativeApp) return;
                              e.preventDefault();
                              void saveExportedBook(exportedBook).then(setSaveNote);
                            }}
                            className="bauhaus-btn h-9 px-2.5 flex items-center justify-center gap-1.5 font-display font-black text-[11px] uppercase cursor-pointer no-underline"
                            style={{ backgroundColor: palette.red, color: '#F4F1DE' }}
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />
                            <span>Download {exportedBook.formatLabel}</span>
                          </a>
                          {canShareReadyBook && (
                            <button
                              type="button"
                              onClick={handleShareSavedBook}
                              className="bauhaus-btn h-9 px-2.5 flex items-center justify-center gap-1.5 font-display font-black text-[11px] uppercase cursor-pointer"
                              style={{ backgroundColor: palette.blue, color: '#F4F1DE' }}
                            >
                              <Share2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />
                              <span>Save / Share</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={downloadingBook}
                        onClick={handleDownloadSavedBook}
                        className="bauhaus-btn h-10 px-3 flex items-center justify-center gap-1.5 font-display font-black text-xs uppercase cursor-pointer disabled:opacity-60"
                        style={{ backgroundColor: palette.red, color: '#F4F1DE' }}
                      >
                        <Download className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                        <span>{downloadingBook ? 'Encoding…' : exportedBook ? 'Re-Export' : 'Download'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingBook}
                        onClick={() => {
                          audioEngine.playUiClick();
                          onClose();
                          onReplayWeekBookFinale(selectedBook);
                        }}
                        className="bauhaus-btn h-10 px-3 flex items-center justify-center gap-1.5 font-display font-black text-xs uppercase cursor-pointer disabled:opacity-60"
                        style={{ backgroundColor: palette.yellow, color: palette.ink }}
                      >
                        <Play className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                        <span>Preview</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] font-semibold opacity-70">
                    Day {weekBookCurrentDay}/7 in progress · Complete all 7 days to put your first Week Book here.
                  </div>
                )}
              </div>

              <a
                href={PRIVACY_POLICY_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => audioEngine.playUiClick()}
                className="bauhaus-btn w-full h-10 px-3 flex items-center justify-center font-display font-black text-xs uppercase cursor-pointer no-underline"
                style={{ backgroundColor: palette.paper, color: palette.ink }}
              >
                Privacy Policy
              </a>

              <div className="text-center text-xs font-semibold font-mono-num opacity-75">
                Version {import.meta.env.VITE_APP_VERSION}
              </div>
            </>
          )}

          {modal === 'profile' && (
            <>
              <div
                className="border-[3px] p-4 flex items-center gap-4"
                style={{ borderColor: palette.ink, backgroundColor: palette.card }}
              >
                <div
                  className="w-14 h-14 rounded-full border-[3px] flex items-center justify-center font-display font-black text-2xl shrink-0"
                  style={{ borderColor: palette.ink, backgroundColor: palette.yellow, color: palette.ink }}
                >
                  W
                </div>
                <div className="min-w-0">
                  <div className="font-display font-black text-lg uppercase truncate">{rank}</div>
                  <div className="text-xs font-semibold opacity-75">
                    High Score · <span className="font-mono-num font-bold">{stats.highScore.toLocaleString()}</span> pts
                  </div>
                  <div className="text-xs font-semibold opacity-75">
                    Daily Best · <span className="font-mono-num font-bold">{stats.dailyBestScore.toLocaleString()}</span> pts · Streak {stats.dailyStreak}d
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="border-[3px] p-3" style={{ borderColor: palette.ink }}>
                  <div className="text-xs font-semibold opacity-75">Words Crafted</div>
                  <div className="font-mono-num font-bold text-2xl mt-0.5" style={{ color: palette.blue }}>
                    {stats.totalWords}
                  </div>
                </div>
                <div className="border-[3px] p-3" style={{ borderColor: palette.ink }}>
                  <div className="text-xs font-semibold opacity-75">Best Combo</div>
                  <div className="font-mono-num font-bold text-2xl mt-0.5" style={{ color: palette.red }}>
                    {stats.bestCombo}×
                  </div>
                </div>
                <div className="border-[3px] p-3" style={{ borderColor: palette.ink }}>
                  <div className="text-xs font-semibold opacity-75">Physics Bonuses</div>
                  <div className="font-mono-num font-bold text-2xl mt-0.5" style={{ color: palette.ink }}>
                    {stats.physicsBonuses}
                  </div>
                </div>
                <div className="border-[3px] p-3" style={{ borderColor: palette.ink }}>
                  <div className="text-xs font-semibold opacity-75">Longest Word</div>
                  <div className="font-display font-black text-xl mt-0.5 truncate" style={{ color: palette.blue }}>
                    {stats.longestWord || '—'}
                  </div>
                </div>
              </div>
            </>
          )}

          {modal === 'store' && (
            <>
              <p className="text-xs font-semibold opacity-80">
                Equip an archival Bauhaus studio palette across the lobby, sky arena, and icon:
              </p>
              <div className="space-y-3">
                {Object.values(PALETTES).map((item) => {
                  const active = item.id === palette.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        audioEngine.unlock();
                        audioEngine.playWordVictory(3, false);
                        onSelectPalette(item.id);
                      }}
                      className="bauhaus-btn w-full p-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
                      style={{
                        backgroundColor: item.paper,
                        color: item.ink,
                        borderColor: item.ink,
                      }}
                    >
                      <div className="min-w-0">
                        <div className="font-display font-black text-sm uppercase">{item.name}</div>
                        <div className="text-xs opacity-80 leading-snug mt-0.5">{item.desc}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="w-4 h-4 border-2 border-black" style={{ backgroundColor: item.red }} />
                        <span className="w-4 h-4 border-2 border-black" style={{ backgroundColor: item.blue }} />
                        <span className="w-4 h-4 border-2 border-black" style={{ backgroundColor: item.yellow }} />
                        <span
                          className="ml-1.5 px-2.5 py-1 text-[11px] font-display font-black uppercase border-2 border-black whitespace-nowrap"
                          style={{
                            backgroundColor: active ? item.ink : 'transparent',
                            color: active ? item.paper : item.ink,
                          }}
                        >
                          {active ? 'Active' : 'Use'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {modal === 'guide' && (
            <>
              <div className="space-y-2.5">
                {WEATHER_ORDER.map((w) => (
                  <div
                    key={w}
                    className="border-[3px] p-3 flex items-start gap-3"
                    style={{ borderColor: palette.ink, backgroundColor: palette.card }}
                  >
                    <div
                      className="w-10 h-10 border-[2.5px] flex items-center justify-center shrink-0"
                      style={{ borderColor: palette.ink, backgroundColor: palette.paper }}
                    >
                      <WeatherGlyph weather={w} className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="font-display font-black text-sm uppercase">
                        {WEATHER_META[w].label} · Key {WEATHER_META[w].keyHint}
                      </div>
                      <p className="text-xs opacity-80 leading-relaxed mt-0.5">
                        {WEATHER_META[w].physicsDesc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="border-[3px] p-3.5 text-xs space-y-1.5 leading-relaxed"
                style={{ borderColor: palette.ink, backgroundColor: palette.yellow, color: palette.ink }}
              >
                <div className="font-display font-black uppercase">Physics Word Bonuses</div>
                <p className="font-medium">
                  Stack tiles in Snow or herd them with Wind. Physically aligned horizontal words glow for an instant <strong>2× Tap Capture</strong>, and closely clustered tiles earn a <strong>1.5× Cluster Bonus</strong>.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  onClose();
                  onReplaySplash();
                }}
                className="bauhaus-btn w-full h-11 font-display font-extrabold text-xs uppercase tracking-wider cursor-pointer"
                style={{ backgroundColor: palette.paper, color: palette.ink }}
              >
                Replay Intro Splash
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
