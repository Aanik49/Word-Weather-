import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../game/audioEngine';
import { WEATHER_ORDER } from '../game/palettes';
import type { BauhausPalette, WeatherType, WeekBookDayEntry } from '../game/types';

interface WeekBookCeremonySceneProps {
  palette: BauhausPalette;
  dayEntry: WeekBookDayEntry;
  attachedBeforeCount: number;
  onComplete: () => void;
}

const WEATHER_CYCLE_S = 1.3;
const TOTAL_CEREMONY_S = 6.2;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

interface BurstDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'square' | 'circle' | 'triangle';
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
}

function drawSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Full-bleed Bauhaus Book Attachment Ceremony Scene:
 * - Top static WORD WEATHER + Hanging Book remain at top; bottom surface line anchors ground
 * - All 4 weather effects continuously rotate one by one automatically across the sky
 * - Hanging Book detaches, falls to the surface, opens wide, attaches the completed Day page,
 *   closes cleanly, and automatically returns to Lobby (with Skip button in top-right).
 */
export function WeekBookCeremonyScene({
  palette,
  dayEntry,
  attachedBeforeCount,
  onComplete,
}: WeekBookCeremonySceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [exiting, setExiting] = useState(false);
  const [statusCaption, setStatusCaption] = useState(`Day ${dayEntry.dayNumber} Ready`);
  const doneRef = useRef(false);

  const finishScene = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setExiting(true);
    window.setTimeout(onComplete, 240);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;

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

    let rafId = 0;
    const startMs = performance.now();
    let lastMs = startMs;
    let landingSoundPlayed = false;
    let openSoundPlayed = false;
    let attachSoundPlayed = false;
    let closeSoundPlayed = false;
    let lastCaption = '';
    const bursts: BurstDot[] = [];

    const spawnBursts = (cx: number, cy: number, count: number) => {
      const colors = [palette.red, palette.blue, palette.yellow, palette.ink];
      const shapes: BurstDot['shape'][] = ['square', 'circle', 'triangle'];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const spd = 70 + Math.random() * 140;
        bursts.push({
          x: cx + (Math.random() - 0.5) * 50,
          y: cy + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 60,
          size: 5 + Math.random() * 6,
          color: colors[i % colors.length],
          shape: shapes[i % shapes.length],
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 8,
          life: 0,
          maxLife: 0.7 + Math.random() * 0.4,
        });
      }
    };

    const drawClosedBook = (
      cx: number,
      cy: number,
      bw: number,
      bh: number,
      sx: number,
      sy: number,
      rot: number,
      filledCount: number,
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.scale(sx, sy);

      const x = -bw / 2;
      const y = -bh / 2;

      // Hard Bauhaus offset shadow
      ctx.fillStyle = palette.ink;
      ctx.fillRect(x + 6, y + 6, bw, bh);

      // Book cover base
      ctx.fillStyle = palette.card;
      ctx.fillRect(x, y, bw, bh);

      // Bound spine on left
      const spineW = Math.max(18, bw * 0.19);
      ctx.fillStyle = palette.blue;
      ctx.fillRect(x, y, spineW, bh);

      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, bw, bh);
      ctx.beginPath();
      ctx.moveTo(x + spineW, y);
      ctx.lineTo(x + spineW, y + bh);
      ctx.stroke();

      // Cover geometric motif (matches hanging book art style)
      const faceX = x + spineW + 10;
      const faceW = bw - spineW - 20;
      ctx.fillStyle = palette.yellow;
      ctx.beginPath();
      ctx.arc(faceX + 10, y + bh * 0.34, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = palette.ink;
      ctx.fillRect(faceX + 24, y + bh * 0.34 - 1.5, Math.max(12, faceW - 38), 3);

      ctx.fillStyle = palette.red;
      ctx.fillRect(faceX + faceW - 10, y + bh * 0.34 - 5, 10, 10);
      ctx.strokeRect(faceX + faceW - 10, y + bh * 0.34 - 5, 10, 10);

      // 7-day progress squares
      const sqGap = 3;
      const sqW = (faceW - sqGap * 6) / 7;
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i < filledCount ? palette.red : palette.paper;
        ctx.fillRect(faceX + i * (sqW + sqGap), y + bh * 0.64, sqW, 7);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(faceX + i * (sqW + sqGap), y + bh * 0.64, sqW, 7);
      }

      // Bottom page edge strip
      ctx.fillStyle = palette.paper;
      ctx.fillRect(x, y + bh - 8, bw, 8);
      ctx.lineWidth = 2.4;
      ctx.strokeRect(x, y + bh - 8, bw, 8);

      // Ribbon bookmark
      ctx.fillStyle = palette.red;
      ctx.beginPath();
      ctx.moveTo(x + bw - 22, y + bh);
      ctx.lineTo(x + bw - 10, y + bh);
      ctx.lineTo(x + bw - 10, y + bh + 13);
      ctx.lineTo(x + bw - 16, y + bh + 9);
      ctx.lineTo(x + bw - 22, y + bh + 13);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.restore();
    };

    const drawOpenBook = (
      cx: number,
      bottomY: number,
      openFactor: number, // 0..1
      pageAttached: boolean,
    ) => {
      const maxSpreadW = Math.min(width * 0.88, 370);
      const bookH = Math.min(height * 0.31, 210);
      const halfW = (maxSpreadW / 2) * (0.28 + 0.72 * openFactor);
      const topY = bottomY - bookH;

      ctx.save();

      // Ground contact shadow
      ctx.fillStyle = palette.ink;
      ctx.fillRect(cx - halfW + 7, topY + 7, halfW * 2, bookH);

      // Outer Hardcover backing
      ctx.fillStyle = palette.blue;
      ctx.fillRect(cx - halfW - 6, topY - 5, halfW * 2 + 12, bookH + 10);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - halfW - 6, topY - 5, halfW * 2 + 12, bookH + 10);

      // Left & Right Paper Pages
      ctx.fillStyle = palette.card;
      ctx.fillRect(cx - halfW, topY, halfW, bookH);
      ctx.fillRect(cx, topY, halfW, bookH);
      ctx.strokeRect(cx - halfW, topY, halfW, bookH);
      ctx.strokeRect(cx, topY, halfW, bookH);

      // Center Spine Crease
      ctx.fillStyle = palette.ink;
      ctx.fillRect(cx - 2, topY, 4, bookH);

      if (openFactor > 0.55) {
        const textAlpha = clamp01((openFactor - 0.55) / 0.35);
        ctx.globalAlpha = textAlpha;

        // Left Page: Archival Week Book Folio Graphic
        const leftCx = cx - halfW / 2;
        ctx.fillStyle = palette.yellow;
        ctx.beginPath();
        ctx.arc(leftCx, topY + bookH * 0.42, Math.min(28, halfW * 0.25), 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.fillStyle = palette.ink;
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('WEEK BOOK', leftCx, topY + bookH * 0.72);
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillStyle = palette.blue;
        ctx.fillText(`PAGE 0${dayEntry.dayNumber} / 07`, leftCx, topY + bookH * 0.84);

        // Right Page: Empty dashed slot before attach, printed words once attached
        const rx = cx + 10;
        const rw = halfW - 20;
        if (!pageAttached) {
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = palette.blue;
          ctx.lineWidth = 2;
          ctx.strokeRect(rx, topY + 12, rw, bookH - 24);
          ctx.restore();
        } else {
          drawPrintedDayPage(ctx, rx, topY + 10, rw, bookH - 20, dayEntry, palette);
        }
      }

      ctx.restore();
      return { rx: cx + 10, ry: topY + 10, rw: halfW - 20, rh: bookH - 20 };
    };

    const drawPrintedDayPage = (
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      entry: WeekBookDayEntry,
      pal: BauhausPalette,
    ) => {
      c.save();
      c.fillStyle = pal.paper;
      c.fillRect(x, y, w, h);
      c.strokeStyle = pal.ink;
      c.lineWidth = 2;
      c.strokeRect(x, y, w, h);

      // Header bar
      c.fillStyle = pal.red;
      c.fillRect(x, y, w, 4);

      c.fillStyle = pal.ink;
      c.font = '900 9px "Outfit", sans-serif';
      c.textAlign = 'left';
      c.fillText(`DAY ${entry.dayNumber} EXPLORING`, x + 7, y + 17);
      c.fillText('WORDS', x + 7, y + 27);

      // 10 collected words in crisp 2-column Bauhaus layout
      const words = entry.words.slice(0, 10);
      const colW = (w - 14) / 2;
      const startY = y + 42;
      const rowStep = Math.max(16, (h - 50) / 5);
      c.font = '800 9px "JetBrains Mono", monospace';
      for (let i = 0; i < words.length; i++) {
        const col = i < 5 ? 0 : 1;
        const row = i % 5;
        c.fillStyle = i % 2 === 0 ? pal.ink : pal.blue;
        c.fillText(words[i].slice(0, 8), x + 7 + col * colW, startY + row * rowStep);
      }
      c.restore();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastMs) / 1000);
      lastMs = now;
      const t = (now - startMs) / 1000;

      const w = width;
      const h = height;
      const cx = w / 2;
      const surfaceY = h - 76;
      const anchorY = Math.max(122, h * 0.17);
      const closedW = 110;
      const closedH = 62;

      // Auto-rotating 4 weathers continuously one by one
      const weatherIdx = Math.floor(t / WEATHER_CYCLE_S) % WEATHER_ORDER.length;
      const weather: WeatherType = WEATHER_ORDER[weatherIdx];

      // 1. Background Paper + Weather Wash
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = palette.paper;
      ctx.fillRect(0, 0, w, h);

      const wash: Record<WeatherType, string> = {
        rain: 'rgba(43, 91, 132, 0.10)',
        snow: 'rgba(255, 255, 255, 0.48)',
        wind: 'rgba(224, 60, 49, 0.08)',
        sun: 'rgba(244, 185, 66, 0.16)',
      };
      ctx.fillStyle = wash[weather];
      ctx.fillRect(0, 0, w, h);

      // 2. Live Rotating Weather Effects across Full Screen
      if (weather === 'rain') {
        ctx.save();
        ctx.strokeStyle = palette.blue;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'square';
        ctx.globalAlpha = 0.42;
        for (let i = 0; i < 22; i++) {
          const rx = ((i * 73 + 20) % Math.max(200, w - 40)) + 20;
          const ry = ((t * 320 + i * 67) % (surfaceY - 20));
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx, Math.min(surfaceY - 2, ry + 22));
          ctx.stroke();
        }
        ctx.restore();
      } else if (weather === 'snow') {
        for (let i = 0; i < 18; i++) {
          const sx = ((i * 89 + Math.sin(t * 2 + i) * 20) % Math.max(200, w - 40)) + 20;
          const sy = ((t * 74 + i * 53) % (surfaceY - 24));
          drawSnowflake(ctx, sx, sy, 5 + (i % 3), t * 1.1 + i, palette.blue);
        }
      } else if (weather === 'wind') {
        ctx.save();
        ctx.strokeStyle = palette.red;
        ctx.lineWidth = 2.8;
        ctx.setLineDash([12, 10]);
        ctx.lineDashOffset = -t * 260;
        ctx.globalAlpha = 0.45;
        for (let i = 0; i < 5; i++) {
          const wy = 140 + i * ((surfaceY - 190) / 4);
          ctx.beginPath();
          ctx.moveTo(0, wy + 18);
          ctx.lineTo(w, wy - 18);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Sunburst in upper-right corner
        ctx.save();
        ctx.translate(w - 54, 120);
        ctx.rotate(t * 0.6);
        ctx.strokeStyle = palette.yellow;
        ctx.lineWidth = 5;
        ctx.globalAlpha = 0.55;
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 34, Math.sin(a) * 34);
          ctx.lineTo(Math.cos(a) * 62, Math.sin(a) * 62);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fillStyle = palette.yellow;
        ctx.fill();
        ctx.restore();
      }

      // 3. Bottom Architectural Surface Line
      ctx.fillStyle = palette.ink;
      ctx.fillRect(Math.max(18, cx - 220), surfaceY, Math.min(w - 36, 440), 4);
      ctx.fillStyle = palette.blue;
      ctx.fillRect(Math.max(18, cx - 220), surfaceY + 4, 48, 4);
      ctx.fillStyle = palette.yellow;
      ctx.fillRect(Math.max(18, cx - 220) + 52, surfaceY + 4, 28, 4);

      // 4. Braided Hanging Rope remaining at Top under WORD WEATHER
      const detached = t >= 0.72;
      const ropeLen = detached ? 18 : 24;
      ctx.save();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx, anchorY);
      ctx.lineTo(cx, anchorY + ropeLen);
      ctx.stroke();
      ctx.fillStyle = palette.yellow;
      ctx.beginPath();
      ctx.arc(cx, anchorY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // 5. Choreographed Book Ceremony Beats
      let nextCaption = statusCaption;

      if (t < 0.72) {
        // Beat 1: Hanging gently before detaching
        nextCaption = `Detaching Week Book…`;
        const sway = Math.sin(t * 7) * 0.08;
        drawClosedBook(cx, anchorY + ropeLen + closedH / 2 + 2, closedW, closedH, 1, 1, sway, attachedBeforeCount);
      } else if (t < 1.5) {
        // Beat 2: Fall with gravity onto the bottom surface line + bounce squash
        nextCaption = `Landing on Studio Surface…`;
        const fallT = clamp01((t - 0.72) / 0.56);
        const startY = anchorY + ropeLen + closedH / 2 + 2;
        const landY = surfaceY - closedH / 2 - 2;
        const currY = lerp(startY, landY, fallT * fallT);
        let sx = 1;
        let sy = 1;
        let yOffset = 0;

        if (t >= 1.28) {
          if (!landingSoundPlayed) {
            landingSoundPlayed = true;
            audioEngine.playMarimbaNote(261.63, 0.14);
            spawnBursts(cx, surfaceY - 4, 10);
          }
          const b = clamp01((t - 1.28) / 0.22);
          const wave = Math.sin(b * Math.PI);
          sx = 1 + 0.18 * wave;
          sy = 1 - 0.15 * wave;
          yOffset = -wave * 6;
        }
        drawClosedBook(cx, currY + yOffset, closedW, closedH, sx, sy, 0, attachedBeforeCount);
      } else if (t < 2.45) {
        // Beat 3: Book opens wide on surface
        nextCaption = `Opening Week Book…`;
        if (!openSoundPlayed) {
          openSoundPlayed = true;
          audioEngine.playWeatherSwitch('sun');
        }
        const openP = easeInOutCubic((t - 1.5) / 0.85);
        drawOpenBook(cx, surfaceY - 2, openP, false);
      } else if (t < 4.35) {
        // Beat 4: Completed Day X Page glides down and attaches inside the open book!
        const attachMoveT = clamp01((t - 2.45) / 1.15);
        const attachedNow = t >= 3.6;
        nextCaption = attachedNow
          ? `Day ${dayEntry.dayNumber} Page Attached!`
          : `Attaching Day ${dayEntry.dayNumber} Exploring Words…`;

        const slot = drawOpenBook(cx, surfaceY - 2, 1, attachedNow);

        if (!attachedNow) {
          const p = easeOutCubic(attachMoveT);
          const px = lerp(cx - slot.rw / 2, slot.rx, p);
          const py = lerp(anchorY + 34, slot.ry, p);
          const pRot = lerp(-0.12, 0, p);
          ctx.save();
          ctx.translate(px + slot.rw / 2, py + slot.rh / 2);
          ctx.rotate(pRot);
          // Drop shadow for floating archival page
          ctx.fillStyle = 'rgba(24, 24, 27, 0.25)';
          ctx.fillRect(-slot.rw / 2 + 6, -slot.rh / 2 + 6, slot.rw, slot.rh);
          drawPrintedDayPage(ctx, -slot.rw / 2, -slot.rh / 2, slot.rw, slot.rh, dayEntry, palette);
          ctx.restore();
        } else if (!attachSoundPlayed) {
          attachSoundPlayed = true;
          audioEngine.playWordVictory(6, true);
          spawnBursts(slot.rx + slot.rw / 2, slot.ry + slot.rh / 2, 26);
        }
      } else if (t < 5.35) {
        // Beat 5: Book closes cleanly
        nextCaption = `Saving Day ${dayEntry.dayNumber} to Week Book…`;
        if (!closeSoundPlayed) {
          closeSoundPlayed = true;
          audioEngine.playMarimbaNote(523.25, 0.14);
        }
        const closeP = 1 - easeInOutCubic((t - 4.35) / 0.85);
        if (closeP > 0.08) {
          drawOpenBook(cx, surfaceY - 2, closeP, true);
        } else {
          drawClosedBook(cx, surfaceY - closedH / 2 - 2, closedW, closedH, 1, 1, 0, attachedBeforeCount + 1);
        }
      } else {
        // Beat 6: Closed book resting triumphantly before returning to Lobby
        nextCaption =
          dayEntry.dayNumber >= 7
            ? 'All 7 Days Complete! Opening Your Week Book…'
            : `Day ${dayEntry.dayNumber} Saved · Returning to Lobby…`;
        const pop = 1 + 0.05 * Math.sin(clamp01((t - 5.35) / 0.35) * Math.PI);
        drawClosedBook(cx, surfaceY - closedH / 2 - 2, closedW, closedH, pop, pop, 0, attachedBeforeCount + 1);
      }

      if (nextCaption !== lastCaption) {
        lastCaption = nextCaption;
        setStatusCaption(nextCaption);
      }

      // 6. Confetti Bursts
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life += dt;
        if (b.life >= b.maxLife) {
          bursts.splice(i, 1);
          continue;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vy += 220 * dt;
        b.rot += b.vrot * dt;

        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.globalAlpha = 1 - b.life / b.maxLife;
        ctx.fillStyle = b.color;
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 1.4;
        if (b.shape === 'square') {
          ctx.fillRect(-b.size / 2, -b.size / 2, b.size, b.size);
          ctx.strokeRect(-b.size / 2, -b.size / 2, b.size, b.size);
        } else if (b.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, b.size / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -b.size * 0.65);
          ctx.lineTo(b.size * 0.6, b.size * 0.55);
          ctx.lineTo(-b.size * 0.6, b.size * 0.55);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      if (t >= TOTAL_CEREMONY_S) {
        finishScene();
        return;
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palette, dayEntry]);

  return (
    <section
      className={`fixed inset-0 z-50 overflow-hidden transition-opacity duration-200 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
      style={{ backgroundColor: palette.paper, color: palette.ink }}
      aria-label="Week Book attachment ceremony"
    >
      {/* Full-bleed Canvas Stage */}
      <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />

      {/* Top Static WORD WEATHER + Top-Right Skip Button */}
      <div
        className="relative z-10 w-full px-4 sm:px-6 flex items-start justify-between pointer-events-none"
        style={{ paddingTop: 'max(1rem, var(--safe-top))' }}
      >
        <div className="w-16 shrink-0" />

        <div className="text-center leading-[0.86] select-none">
          <div className="font-display font-black tracking-tight text-3xl sm:text-5xl uppercase">
            Word
          </div>
          <div
            className="font-display font-black tracking-tight text-3xl sm:text-5xl uppercase"
            style={{ color: palette.blue }}
          >
            Weather
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            audioEngine.playUiClick();
            finishScene();
          }}
          className="pointer-events-auto bauhaus-btn h-10 px-3.5 font-display font-black text-xs uppercase tracking-wider cursor-pointer shrink-0"
          style={{ backgroundColor: palette.yellow, color: palette.ink }}
        >
          Skip
        </button>
      </div>

      {/* Bottom Minimal Status Caption below Surface Line */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex justify-center px-4"
        style={{ paddingBottom: 'max(1.25rem, var(--safe-bottom))' }}
      >
        <div className="font-display font-black text-xs sm:text-sm uppercase tracking-wider opacity-85 text-center">
          {statusCaption}
        </div>
      </div>
    </section>
  );
}
