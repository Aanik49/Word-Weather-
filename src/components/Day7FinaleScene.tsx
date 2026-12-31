import { useEffect, useRef, useState } from 'react';
import { Check, Download, RotateCcw, Share2 } from 'lucide-react';
import { audioEngine } from '../game/audioEngine';
import { isNativeApp } from '../game/native';
import {
  canShareExportedBook,
  formatExportSize,
  generateAnimatedWeekBook,
  saveExportedBook,
  shareExportedWeekBook,
  type ExportedWeekBook,
} from '../game/weekBookExport';
import {
  evaluateBookTimeline,
  getBookTotalDuration,
  LIVE_BOOK_TIMELINE,
  renderPhysicalWeekBookFrame,
} from '../game/weekBookRenderer';
import type { BauhausPalette, SavedWeekBookArchive } from '../game/types';

interface Day7FinaleSceneProps {
  palette: BauhausPalette;
  archive: SavedWeekBookArchive;
  onCloseToLobby: (savedToSettingsNotice?: boolean) => void;
}

/**
 * Day 7 Grand Finale Scene:
 * Smooth 60fps physical 3D Bauhaus Hardcover Book choreography:
 * 1. Closed keepsake book opens its hardcover smoothly (1.45s)
 * 2. Unhurried page-by-page physical turns (1.95s reading hold + 1.25s curved double-sided paper turn)
 *    across Day 1 -> Day 7 showing all user-collected words with dynamic spine shading & stack thickness
 * 3. Smooth hardcover close (1.50s) -> reveals Save Book (universal H.264 MP4 export & mobile share/save) & Later buttons
 *    with top-right Skip option throughout.
 */
export function Day7FinaleScene({ palette, archive, onCloseToLobby }: Day7FinaleSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const days = archive.days.length > 0 ? archive.days : [];

  const [replayKey, setReplayKey] = useState(0);
  const [finished, setFinished] = useState(false);
  const [statusText, setStatusText] = useState('Opening Your Week Book…');
  const [activeDayNum, setActiveDayNum] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [exportedBook, setExportedBook] = useState<ExportedWeekBook | null>(null);

  const [saveNote, setSaveNote] = useState<string | null>(null);

  const skippedRef = useRef(false);

  // Clean up generated video blob URL on unmount or regeneration
  useEffect(() => {
    return () => {
      if (exportedBook) URL.revokeObjectURL(exportedBook.url);
    };
  }, [exportedBook]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    skippedRef.current = false;
    setFinished(false);
    setActiveDayNum(1);
    setStatusText('Opening Your Week Book…');

    let width = 420;
    let height = 380;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const totalSec = getBookTotalDuration(days.length, LIVE_BOOK_TIMELINE);
    const startMs = performance.now();
    let rafId = 0;
    let lastPhase = '';
    let lastTurnIdx = -1;
    let lastDayShown = -1;

    const render = (now: number) => {
      const elapsed = skippedRef.current ? totalSec : (now - startMs) / 1000;
      const frame = evaluateBookTimeline(elapsed, days.length, LIVE_BOOK_TIMELINE);

      renderPhysicalWeekBookFrame(ctx, width, height, palette, archive, frame, false);

      // Tactile audio cues synchronized to physical cover open, page turns, and close
      if (frame.phase !== lastPhase) {
        lastPhase = frame.phase;
        if (frame.phase === 'OPENING') {
          audioEngine.playWeatherSwitch('sun');
          setStatusText('Opening Week Book…');
        } else if (frame.phase === 'CLOSING') {
          audioEngine.playMarimbaNote(392, 0.14);
          setStatusText('Closing Your 7-Day Week Book…');
        } else if (frame.phase === 'DONE') {
          if (!skippedRef.current) {
            audioEngine.playWordVictory(6, true);
          }
          setStatusText('7-Day Week Book Complete');
          setFinished(true);
        }
      }

      if (frame.phase === 'TURNING' && frame.activeDayIndex !== lastTurnIdx) {
        lastTurnIdx = frame.activeDayIndex;
        audioEngine.playMarimbaNote(330 + frame.activeDayIndex * 42, 0.11);
      }

      const shownDay =
        frame.phase === 'TURNING' && frame.turnProgress > 0.5
          ? Math.min(days.length, frame.activeDayIndex + 2)
          : Math.min(days.length, frame.activeDayIndex + 1);

      if ((frame.phase === 'READING' || frame.phase === 'TURNING') && shownDay !== lastDayShown) {
        lastDayShown = shownDay;
        setActiveDayNum(shownDay);
        setStatusText(`Day ${shownDay} Exploring Words`);
      }

      if (elapsed < totalSec) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [palette, archive, days.length, replayKey]);

  const handleSkip = () => {
    audioEngine.playUiClick();
    skippedRef.current = true;
    setFinished(true);
    setActiveDayNum(days.length || 7);
    setStatusText('7-Day Week Book Complete');
  };

  const handleReplay = () => {
    audioEngine.playUiClick();
    setReplayKey((k) => k + 1);
  };

  const handleSaveToDevice = async () => {
    if (downloading) return;
    audioEngine.playUiClick();
    setDownloading(true);
    setDownloadPct(5);
    const result = await generateAnimatedWeekBook(archive, (pct) => setDownloadPct(pct));
    setExportedBook(result);
    setSaveNote(await saveExportedBook(result));
    setDownloading(false);
    audioEngine.playWordVictory(5, true);
  };

  const handleShareVideo = async () => {
    if (!exportedBook) return;
    audioEngine.playUiClick();
    await shareExportedWeekBook(exportedBook);
  };

  const canShareReadyBook = Boolean(exportedBook && canShareExportedBook(exportedBook));

  return (
    <section
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden px-4 sm:px-6"
      style={{
        backgroundColor: palette.paper,
        color: palette.ink,
        paddingTop: 'max(1rem, var(--safe-top))',
        paddingBottom: 'max(1.25rem, var(--safe-bottom))',
      }}
      aria-label="Day 7 Week Book Finale"
    >
      {/* Top Bar: Header + Top-Right Skip or Replay */}
      <header className="w-full max-w-lg mx-auto flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="font-display font-black text-base sm:text-lg uppercase tracking-wider leading-tight">
            7-Day Week Book
          </div>
          <div className="text-[11px] font-bold opacity-75 truncate">
            {statusText}
          </div>
        </div>

        {!finished ? (
          <button
            type="button"
            onClick={handleSkip}
            className="bauhaus-btn h-10 px-4 font-display font-black text-xs uppercase tracking-wider cursor-pointer shrink-0"
            style={{ backgroundColor: palette.yellow, color: palette.ink }}
          >
            Skip
          </button>
        ) : (
          <button
            type="button"
            onClick={handleReplay}
            className="bauhaus-btn h-10 px-3 flex items-center gap-1.5 font-display font-black text-xs uppercase tracking-wider cursor-pointer shrink-0"
            style={{ backgroundColor: palette.paper, color: palette.ink }}
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={2.8} />
            <span>Replay</span>
          </button>
        )}
      </header>

      {/* Center 60fps Physical 3D Book Canvas Stage */}
      <main className="flex-1 w-full max-w-xl mx-auto flex flex-col items-center justify-center min-h-0 py-2">
        <canvas
          ref={canvasRef}
          className="block w-full h-full max-h-[430px]"
          aria-label="Smooth 3D animation of your completed 7-Day Bauhaus Week Book opening, turning pages, and closing"
        />
      </main>

      {/* Bottom Dock: 7-Day Progress Strip during playback -> Save Book & Later Panel once closed */}
      <footer className="w-full max-w-md mx-auto shrink-0 space-y-2.5">
        {!finished ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono-num font-bold opacity-70 uppercase">
              <span>{archive.weekStartDate}</span>
              <span>Page 0{activeDayNum} / 0{days.length || 7}</span>
              <span>{archive.weekEndDate}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 7 }).map((_, i) => {
                const isCurrent = i + 1 === activeDayNum;
                const isPast = i + 1 < activeDayNum;
                return (
                  <span
                    key={i}
                    className="h-2.5 flex-1 border-[2px] transition-colors duration-300"
                    style={{
                      borderColor: palette.ink,
                      backgroundColor: isCurrent
                        ? palette.red
                        : isPast
                          ? palette.yellow
                          : palette.paper,
                    }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className="stamp-pop border-[3px] p-3.5 sm:p-4 space-y-3"
            style={{
              borderColor: palette.ink,
              backgroundColor: palette.card,
              boxShadow: `6px 6px 0px ${palette.ink}`,
            }}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span>
                {exportedBook
                  ? saveNote ?? `${exportedBook.formatLabel} Video Ready (${formatExportSize(exportedBook.blob.size)})`
                  : 'Save animated 7-day Week Book (MP4)?'}
              </span>
              <span className="font-mono-num opacity-75 shrink-0">
                {days.reduce((s, d) => s + d.words.length, 0)} words
              </span>
            </div>

            {downloading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Encoding MP4 Video…</span>
                  <span className="font-mono-num">{downloadPct}%</span>
                </div>
                <div
                  className="w-full h-2.5 border-[2px] overflow-hidden"
                  style={{ borderColor: palette.ink, backgroundColor: palette.paper }}
                >
                  <div
                    className="h-full transition-[width] duration-150"
                    style={{ width: `${downloadPct}%`, backgroundColor: palette.red }}
                  />
                </div>
              </div>
            )}

            {!exportedBook ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={downloading}
                  onClick={handleSaveToDevice}
                  className="bauhaus-btn h-11 px-3 flex items-center justify-center gap-1.5 font-display font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: palette.red, color: '#F4F1DE' }}
                >
                  <Download className="w-4 h-4" strokeWidth={2.6} />
                  <span>{downloading ? 'Creating…' : 'Save Book'}</span>
                </button>

                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => {
                    audioEngine.playUiClick();
                    onCloseToLobby(true);
                  }}
                  className="bauhaus-btn h-11 px-3 font-display font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: palette.yellow, color: palette.ink }}
                >
                  Later
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className={`grid gap-2.5 ${canShareReadyBook ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {/* Synchronous anchor tap ensures iOS/Android mobile browsers never block the MP4 download */}
                  <a
                    href={exportedBook.url}
                    download={exportedBook.filename}
                    onClick={(e) => {
                      audioEngine.playUiClick();
                      if (!isNativeApp) return;
                      e.preventDefault();
                      void saveExportedBook(exportedBook).then(setSaveNote);
                    }}
                    className="bauhaus-btn h-11 px-3 flex items-center justify-center gap-1.5 font-display font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer no-underline"
                    style={{ backgroundColor: palette.red, color: '#F4F1DE' }}
                  >
                    <Download className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                    <span>Download {exportedBook.formatLabel}</span>
                  </a>

                  {canShareReadyBook && (
                    <button
                      type="button"
                      onClick={handleShareVideo}
                      className="bauhaus-btn h-11 px-3 flex items-center justify-center gap-1.5 font-display font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer"
                      style={{ backgroundColor: palette.blue, color: '#F4F1DE' }}
                    >
                      <Share2 className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                      <span>Save / Share</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    onCloseToLobby(false);
                  }}
                  className="bauhaus-btn w-full h-10 px-3 flex items-center justify-center gap-1.5 font-display font-black text-xs uppercase tracking-wider cursor-pointer"
                  style={{ backgroundColor: palette.yellow, color: palette.ink }}
                >
                  <Check className="w-4 h-4" strokeWidth={3} />
                  <span>Done · Back to Lobby</span>
                </button>
              </div>
            )}
          </div>
        )}
      </footer>
    </section>
  );
}
