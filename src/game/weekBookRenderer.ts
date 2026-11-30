import type { BauhausPalette, SavedWeekBookArchive, WeekBookDayEntry } from './types';

export interface BookTimelineConfig {
  introHoldSec: number;
  openCoverSec: number;
  pageHoldSec: number;
  pageTurnSec: number;
  lastPageHoldSec: number;
  closeCoverSec: number;
  outroHoldSec: number;
}

export const LIVE_BOOK_TIMELINE: BookTimelineConfig = {
  introHoldSec: 0.45,
  openCoverSec: 1.45,
  pageHoldSec: 1.95,
  pageTurnSec: 1.25,
  lastPageHoldSec: 2.15,
  closeCoverSec: 1.5,
  outroHoldSec: 0.55,
};

export const EXPORT_BOOK_TIMELINE: BookTimelineConfig = {
  introHoldSec: 0.35,
  openCoverSec: 1.15,
  pageHoldSec: 1.15,
  pageTurnSec: 0.95,
  lastPageHoldSec: 1.3,
  closeCoverSec: 1.15,
  outroHoldSec: 0.55,
};

export interface BookFrameState {
  phase: 'INTRO' | 'OPENING' | 'READING' | 'TURNING' | 'CLOSING' | 'DONE';
  activeDayIndex: number; // 0..6
  turnProgress: number; // 0..1
  openFactor: number; // 0 = closed, 1 = fully open
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

export function getBookTotalDuration(dayCount: number, cfg: BookTimelineConfig): number {
  const count = Math.max(1, dayCount);
  const turns = Math.max(0, count - 1);
  return (
    cfg.introHoldSec +
    cfg.openCoverSec +
    turns * (cfg.pageHoldSec + cfg.pageTurnSec) +
    cfg.lastPageHoldSec +
    cfg.closeCoverSec +
    cfg.outroHoldSec
  );
}

export function evaluateBookTimeline(
  elapsedSec: number,
  dayCount: number,
  cfg: BookTimelineConfig,
): BookFrameState {
  const count = Math.max(1, dayCount);
  const turns = Math.max(0, count - 1);
  let t = Math.max(0, elapsedSec);

  if (t < cfg.introHoldSec) {
    return { phase: 'INTRO', activeDayIndex: 0, turnProgress: 0, openFactor: 0 };
  }
  t -= cfg.introHoldSec;

  if (t < cfg.openCoverSec) {
    return {
      phase: 'OPENING',
      activeDayIndex: 0,
      turnProgress: clamp01(t / cfg.openCoverSec),
      openFactor: easeInOutCubic(t / cfg.openCoverSec),
    };
  }
  t -= cfg.openCoverSec;

  const perTurnCycle = cfg.pageHoldSec + cfg.pageTurnSec;
  if (turns > 0 && t < turns * perTurnCycle) {
    const idx = Math.floor(t / perTurnCycle);
    const local = t - idx * perTurnCycle;
    if (local < cfg.pageHoldSec) {
      return { phase: 'READING', activeDayIndex: idx, turnProgress: 0, openFactor: 1 };
    }
    return {
      phase: 'TURNING',
      activeDayIndex: idx,
      turnProgress: clamp01((local - cfg.pageHoldSec) / cfg.pageTurnSec),
      openFactor: 1,
    };
  }
  t -= turns * perTurnCycle;

  if (t < cfg.lastPageHoldSec) {
    return { phase: 'READING', activeDayIndex: count - 1, turnProgress: 0, openFactor: 1 };
  }
  t -= cfg.lastPageHoldSec;

  if (t < cfg.closeCoverSec) {
    const p = clamp01(t / cfg.closeCoverSec);
    return {
      phase: 'CLOSING',
      activeDayIndex: count - 1,
      turnProgress: p,
      openFactor: 1 - easeInOutCubic(p),
    };
  }

  return { phase: 'DONE', activeDayIndex: count - 1, turnProgress: 1, openFactor: 0 };
}

/** Draws the Front Hardcover Artwork inside local rectangle [0, pageW] x [0, pageH] */
function drawFrontCoverFace(
  ctx: CanvasRenderingContext2D,
  pageW: number,
  pageH: number,
  pal: BauhausPalette,
  archive: SavedWeekBookArchive,
  isClosingStamp: boolean,
) {
  // Base Cover Surface
  ctx.fillStyle = pal.card;
  ctx.fillRect(0, 0, pageW, pageH);

  // Left Architectural Cobalt Spine Band
  const spineW = Math.max(18, pageW * 0.14);
  ctx.fillStyle = pal.blue;
  ctx.fillRect(0, 0, spineW, pageH);

  // Spine binding ribs
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(spineW, 0);
  ctx.lineTo(spineW, pageH);
  ctx.stroke();

  ctx.fillStyle = pal.ink;
  ctx.fillRect(spineW * 0.22, pageH * 0.16, spineW * 0.56, 3);
  ctx.fillRect(spineW * 0.22, pageH * 0.82, spineW * 0.56, 3);

  const cx = spineW + (pageW - spineW) / 2;
  const innerW = pageW - spineW - 24;

  // Title Lockup
  ctx.fillStyle = pal.ink;
  ctx.font = `900 ${Math.round(pageW * 0.095)}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WORD WEATHER', cx, pageH * 0.17);

  // Signature Bauhaus Geometric Cover Emblem
  const rad = Math.min(pageW * 0.21, pageH * 0.165);
  const emblemY = pageH * 0.45;
  ctx.fillStyle = pal.yellow;
  ctx.beginPath();
  ctx.arc(cx, emblemY, rad, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = pal.ink;
  ctx.stroke();

  const sq = rad * 0.92;
  ctx.fillStyle = pal.red;
  ctx.fillRect(cx - sq / 2, emblemY - sq / 2, sq, sq);
  ctx.strokeRect(cx - sq / 2, emblemY - sq / 2, sq, sq);

  ctx.fillStyle = pal.card;
  ctx.font = `900 ${Math.round(sq * 0.48)}px "Outfit", sans-serif`;
  ctx.fillText('7D', cx, emblemY + 1);

  // Subtitle
  ctx.fillStyle = pal.blue;
  ctx.font = `900 ${Math.round(pageW * 0.078)}px "Outfit", sans-serif`;
  ctx.fillText('WEEK BOOK', cx, pageH * 0.71);

  ctx.fillStyle = pal.ink;
  ctx.font = `700 ${Math.round(pageW * 0.044)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    isClosingStamp
      ? `${archive.days.reduce((s, d) => s + d.words.length, 0)} WORDS COLLECTED`
      : '7-DAY EDITION',
    cx,
    pageH * 0.79,
  );

  // 7 Completed Day Primary Squares
  const sqGap = 4;
  const sqSize = Math.min(18, (innerW - sqGap * 6) / 7);
  const rowW = sqSize * 7 + sqGap * 6;
  const startX = cx - rowW / 2;
  const rowY = pageH * 0.86;
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i % 3 === 0 ? pal.red : i % 3 === 1 ? pal.yellow : pal.blue;
    ctx.fillRect(startX + i * (sqSize + sqGap), rowY, sqSize, sqSize);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = pal.ink;
    ctx.strokeRect(startX + i * (sqSize + sqGap), rowY, sqSize, sqSize);
  }

  // Outer Hardcover Border
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = pal.ink;
  ctx.strokeRect(0, 0, pageW, pageH);
}

/** Draws the Left Folio Page for a Day (Bauhaus Day Emblem + Date) in [0, pageW] x [0, pageH] */
function drawLeftFolioPage(
  ctx: CanvasRenderingContext2D,
  pageW: number,
  pageH: number,
  pal: BauhausPalette,
  day: WeekBookDayEntry,
) {
  ctx.fillStyle = pal.card;
  ctx.fillRect(0, 0, pageW, pageH);

  // Subtle archival margin border
  const pad = Math.max(10, pageW * 0.075);
  ctx.strokeStyle = pal.ink;
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(pad, pad, pageW - pad * 2, pageH - pad * 2);
  ctx.globalAlpha = 1;

  // Spine gutter shading along right edge (x = pageW)
  const gutterGrad = ctx.createLinearGradient(pageW - 22, 0, pageW, 0);
  gutterGrad.addColorStop(0, 'rgba(24, 24, 27, 0)');
  gutterGrad.addColorStop(1, 'rgba(24, 24, 27, 0.15)');
  ctx.fillStyle = gutterGrad;
  ctx.fillRect(pageW - 22, 0, 22, pageH);

  const cx = pageW * 0.48;

  // Top folio tag
  ctx.fillStyle = pal.ink;
  ctx.globalAlpha = 0.6;
  ctx.font = `800 ${Math.max(8, Math.round(pageW * 0.046))}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`FOLIO 0${day.dayNumber} / 07`, cx, pageH * 0.14);
  ctx.globalAlpha = 1;

  // Geometric Bauhaus Day Emblem
  const accentColor =
    day.dayNumber % 4 === 1
      ? pal.blue
      : day.dayNumber % 4 === 2
        ? pal.ink
        : day.dayNumber % 4 === 3
          ? pal.red
          : pal.yellow;

  const r = Math.min(pageW * 0.27, pageH * 0.185);
  const cy = pageH * 0.44;

  // Decorative architectural crossbar behind circle
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.25, cy);
  ctx.lineTo(cx + r * 1.25, cy);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = pal.ink;
  ctx.stroke();

  ctx.fillStyle = day.dayNumber % 4 === 0 ? pal.ink : '#FAF8EE';
  ctx.font = `900 ${Math.round(r * 0.92)}px "Outfit", sans-serif`;
  ctx.fillText(`0${day.dayNumber}`, cx, cy + 2);

  // Day Label & Date
  ctx.fillStyle = pal.ink;
  ctx.font = `900 ${Math.max(12, Math.round(pageW * 0.088))}px "Outfit", sans-serif`;
  ctx.fillText(`DAY ${day.dayNumber}`, cx, pageH * 0.72);

  ctx.fillStyle = pal.blue;
  ctx.font = `700 ${Math.max(8, Math.round(pageW * 0.048))}px "JetBrains Mono", monospace`;
  ctx.fillText(day.dateKey || '', cx, pageH * 0.8);

  // Small 3-color Bauhaus weather bar
  const barW = Math.min(72, pageW * 0.36);
  const bx = cx - barW / 2;
  const by = pageH * 0.87;
  ctx.fillStyle = pal.red;
  ctx.fillRect(bx, by, barW / 3, 5);
  ctx.fillStyle = pal.yellow;
  ctx.fillRect(bx + barW / 3, by, barW / 3, 5);
  ctx.fillStyle = pal.blue;
  ctx.fillRect(bx + (barW * 2) / 3, by, barW / 3, 5);

  ctx.lineWidth = 2.4;
  ctx.strokeStyle = pal.ink;
  ctx.strokeRect(0, 0, pageW, pageH);
}

/** Draws the Right Words Page ("Day X Exploring Words" + 10 words) in [0, pageW] x [0, pageH] */
function drawRightWordsPage(
  ctx: CanvasRenderingContext2D,
  pageW: number,
  pageH: number,
  pal: BauhausPalette,
  day: WeekBookDayEntry,
) {
  ctx.fillStyle = pal.card;
  ctx.fillRect(0, 0, pageW, pageH);

  // Spine gutter shading along left edge (x = 0)
  const gutterGrad = ctx.createLinearGradient(0, 0, 22, 0);
  gutterGrad.addColorStop(0, 'rgba(24, 24, 27, 0.16)');
  gutterGrad.addColorStop(1, 'rgba(24, 24, 27, 0)');
  ctx.fillStyle = gutterGrad;
  ctx.fillRect(0, 0, 22, pageH);

  const padX = Math.max(12, pageW * 0.075);
  const padTop = Math.max(14, pageH * 0.065);
  const contentW = pageW - padX * 2;

  // Title
  ctx.fillStyle = pal.ink;
  ctx.font = `900 ${Math.max(10, Math.round(pageW * 0.066))}px "Outfit", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`DAY ${day.dayNumber} EXPLORING`, padX, padTop);
  ctx.fillStyle = pal.blue;
  ctx.fillText('WORDS', padX, padTop + Math.max(13, pageW * 0.078));

  // Crisp Bauhaus divider rule
  const ruleY = padTop + Math.max(29, pageW * 0.165);
  ctx.fillStyle = pal.red;
  ctx.fillRect(padX, ruleY, contentW, 3.5);

  // 10 Words in 2x5 crisp archival boxes
  const words = day.words.slice(0, 10);
  const gridTop = ruleY + 12;
  const gridBottom = pageH - padTop;
  const gridH = Math.max(120, gridBottom - gridTop);
  const gapX = Math.max(6, pageW * 0.032);
  const gapY = Math.max(5, gridH * 0.035);
  const cellW = (contentW - gapX) / 2;
  const cellH = (gridH - gapY * 4) / 5;

  for (let i = 0; i < words.length; i++) {
    const col = i < 5 ? 0 : 1;
    const row = i % 5;
    const wx = padX + col * (cellW + gapX);
    const wy = gridTop + row * (cellH + gapY);

    ctx.fillStyle = pal.paper;
    ctx.fillRect(wx, wy, cellW, cellH);
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(wx, wy, cellW, cellH);

    // Number index
    ctx.fillStyle = pal.blue;
    ctx.font = `800 ${Math.max(7.5, Math.round(cellH * 0.29))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1).padStart(2, '0'), wx + 5, wy + cellH * 0.5);

    // Word text
    ctx.fillStyle = pal.ink;
    ctx.font = `900 ${Math.max(9, Math.round(Math.min(cellH * 0.44, cellW * 0.17)))}px "Outfit", sans-serif`;
    ctx.fillText(words[i].slice(0, 8), wx + Math.max(18, cellW * 0.27), wy + cellH * 0.52);
  }

  ctx.lineWidth = 2.4;
  ctx.strokeStyle = pal.ink;
  ctx.strokeRect(0, 0, pageW, pageH);
}

/**
 * Draws a physically turning leaf pinned strictly to `spineX`, smoothly rotating
 * from right-hand flat (angle 0) through vertical arch (angle PI/2) to left-hand flat (angle PI).
 */
function drawTurningSheet(
  ctx: CanvasRenderingContext2D,
  spineX: number,
  topY: number,
  pageW: number,
  pageH: number,
  progress: number, // 0 = flat on right, 1 = flat on left
  drawFront: (c: CanvasRenderingContext2D) => void,
  drawBack: (c: CanvasRenderingContext2D) => void,
) {
  const eased = easeInOutSine(progress);
  const theta = eased * Math.PI;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const skewFactor = 0.115;

  // 1. Cast shadow onto the static underlying book spread
  if (sinT > 0.02) {
    ctx.save();
    if (cosT >= 0) {
      // Lifting off right side -> soft shadow sweeps right of spine
      const shW = Math.max(12, pageW * (0.25 + 0.55 * sinT));
      const grad = ctx.createLinearGradient(spineX, 0, spineX + shW, 0);
      grad.addColorStop(0, `rgba(24, 24, 27, ${(0.24 * sinT).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(spineX, topY, shW, pageH);
    } else {
      // Settling onto left side -> soft shadow sweeps left of spine
      const shW = Math.max(12, pageW * (0.25 + 0.55 * sinT));
      const grad = ctx.createLinearGradient(spineX, 0, spineX - shW, 0);
      grad.addColorStop(0, `rgba(24, 24, 27, ${(0.24 * sinT).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(spineX - shW, topY, shW, pageH);
    }
    ctx.restore();
  }

  // 2. Transform and render the physical sheet (front face when theta < PI/2, back face when theta >= PI/2)
  ctx.save();
  if (cosT >= 0) {
    const sx = Math.max(0.015, cosT);
    const skewY = -sinT * skewFactor;
    ctx.transform(sx, skewY, 0, 1, spineX, topY);
    drawFront(ctx);

    // Specular paper bend lighting across turning front face
    const lightGrad = ctx.createLinearGradient(0, 0, pageW, 0);
    lightGrad.addColorStop(0, `rgba(24, 24, 27, ${(0.18 * sinT).toFixed(3)})`);
    lightGrad.addColorStop(0.55, `rgba(255, 255, 255, ${(0.16 * sinT).toFixed(3)})`);
    lightGrad.addColorStop(1, `rgba(24, 24, 27, ${(0.08 * sinT).toFixed(3)})`);
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, pageW, pageH);
  } else {
    const sx = Math.max(0.015, -cosT);
    const skewY = sinT * skewFactor;
    ctx.transform(sx, skewY, 0, 1, spineX - sx * pageW, topY - skewY * pageW);
    drawBack(ctx);

    // Subtle paper lighting across settling back face
    const lightGrad = ctx.createLinearGradient(0, 0, pageW, 0);
    lightGrad.addColorStop(0, `rgba(24, 24, 27, ${(0.07 * sinT).toFixed(3)})`);
    lightGrad.addColorStop(0.45, `rgba(255, 255, 255, ${(0.15 * sinT).toFixed(3)})`);
    lightGrad.addColorStop(1, `rgba(24, 24, 27, ${(0.2 * sinT).toFixed(3)})`);
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, pageW, pageH);
  }
  ctx.restore();
}

/**
 * Renders one silky-smooth 60fps frame of the physical 3D Bauhaus Hardcover Week Book:
 * Closed cover -> Smooth Cover Open -> Slow physical page-by-page turns -> Smooth Cover Close.
 */
export function renderPhysicalWeekBookFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: BauhausPalette,
  archive: SavedWeekBookArchive,
  frame: BookFrameState,
  showHeaderFooter = false,
): void {
  const days = archive.days;
  if (days.length === 0) return;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pal.paper;
  ctx.fillRect(0, 0, w, h);

  // Subtle Bauhaus Studio Grid Lines
  ctx.save();
  ctx.strokeStyle = pal.ink;
  ctx.globalAlpha = 0.06;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 20, w - 40, h - 40);
  ctx.restore();

  if (showHeaderFooter) {
    ctx.fillStyle = pal.ink;
    ctx.font = '900 22px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WORD WEATHER · WEEK BOOK', w / 2, 46);
  }

  // Responsive single-page dimensions (fits comfortably in portrait phone & square video)
  const maxSpreadW = Math.min(w * 0.9, 540);
  const pageW = Math.floor(maxSpreadW / 2);
  const maxBookH = showHeaderFooter ? h * 0.64 : h * 0.72;
  const pageH = Math.min(Math.round(pageW * 1.38), Math.floor(maxBookH));

  // As the hardcover opens (openFactor 0 -> 1), the spine smoothly glides from left-of-center
  // (where the closed book is visually centered!) to exact horizontal center (where the open spread is centered!)
  const closedSpineX = w / 2 - pageW / 2;
  const openSpineX = w / 2;
  const spineX = closedSpineX + (openSpineX - closedSpineX) * frame.openFactor;
  const topY = Math.round((h - pageH) / 2 + (showHeaderFooter ? 8 : 0));

  const coverPad = 7;

  // Determine how many stacked pages sit on left vs right
  const totalDays = days.length;
  const leftPagesCount =
    frame.phase === 'INTRO' || frame.phase === 'DONE'
      ? 0
      : frame.phase === 'OPENING'
        ? 0
        : frame.phase === 'CLOSING'
          ? Math.round((totalDays - 1) * frame.openFactor)
          : frame.activeDayIndex;
  const rightPagesCount =
    frame.phase === 'INTRO' || frame.phase === 'DONE'
      ? totalDays
      : Math.max(1, totalDays - frame.activeDayIndex);

  const leftStackPx = Math.min(10, leftPagesCount * 1.5);
  const rightStackPx = Math.min(10, rightPagesCount * 1.5);

  // 1. Grounded Bauhaus Hard Offset Shadow beneath the book
  ctx.save();
  const shadowLeft = frame.openFactor > 0.04 ? spineX - pageW * frame.openFactor - coverPad : spineX - 2;
  const shadowRight = spineX + pageW + coverPad + rightStackPx;
  ctx.fillStyle = pal.ink;
  ctx.globalAlpha = 0.92;
  ctx.fillRect(
    shadowLeft + 9,
    topY - coverPad + 10,
    shadowRight - shadowLeft,
    pageH + coverPad * 2,
  );
  ctx.restore();

  // 2. Hardcover Back Board (Right Half) + Visible Stacked Paper Edge
  ctx.fillStyle = pal.blue;
  ctx.fillRect(spineX - 2, topY - coverPad, pageW + coverPad + rightStackPx + 2, pageH + coverPad * 2);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(spineX - 2, topY - coverPad, pageW + coverPad + rightStackPx + 2, pageH + coverPad * 2);

  // Stacked paper edge lines on right edge
  if (rightStackPx > 1) {
    ctx.fillStyle = pal.paper;
    ctx.fillRect(spineX + pageW, topY + 2, rightStackPx, pageH - 4);
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(spineX + pageW, topY + 2, rightStackPx, pageH - 4);
    for (let s = 3; s < rightStackPx; s += 2.5) {
      ctx.beginPath();
      ctx.moveTo(spineX + pageW + s, topY + 3);
      ctx.lineTo(spineX + pageW + s, topY + pageH - 3);
      ctx.stroke();
    }
  }

  // 3. Hardcover Left Board (visible once openFactor > 0.5)
  if (frame.openFactor > 0.5) {
    const leftBoardW = pageW + coverPad + leftStackPx;
    ctx.fillStyle = pal.blue;
    ctx.fillRect(spineX - leftBoardW, topY - coverPad, leftBoardW + 2, pageH + coverPad * 2);
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(spineX - leftBoardW, topY - coverPad, leftBoardW + 2, pageH + coverPad * 2);

    if (leftStackPx > 1) {
      ctx.fillStyle = pal.paper;
      ctx.fillRect(spineX - pageW - leftStackPx, topY + 2, leftStackPx, pageH - 4);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(spineX - pageW - leftStackPx, topY + 2, leftStackPx, pageH - 4);
    }
  }

  // 4. Render Phase-Specific Book Pages & Turning Sheets
  if (frame.phase === 'INTRO' || frame.phase === 'DONE') {
    ctx.save();
    ctx.translate(spineX, topY);
    drawFrontCoverFace(ctx, pageW, pageH, pal, archive, frame.phase === 'DONE');
    ctx.restore();
  } else if (frame.phase === 'OPENING') {
    // Underneath right page: Day 1 Words already waiting to be revealed!
    ctx.save();
    ctx.translate(spineX, topY);
    drawRightWordsPage(ctx, pageW, pageH, pal, days[0]);
    ctx.restore();

    // Turning Front Cover -> reveals inside Day 1 Folio on its back face!
    drawTurningSheet(
      ctx,
      spineX,
      topY,
      pageW,
      pageH,
      frame.turnProgress,
      (c) => drawFrontCoverFace(c, pageW, pageH, pal, archive, false),
      (c) => drawLeftFolioPage(c, pageW, pageH, pal, days[0]),
    );
  } else if (frame.phase === 'READING') {
    const day = days[Math.min(totalDays - 1, frame.activeDayIndex)];
    ctx.save();
    ctx.translate(spineX - pageW, topY);
    drawLeftFolioPage(ctx, pageW, pageH, pal, day);
    ctx.restore();

    ctx.save();
    ctx.translate(spineX, topY);
    drawRightWordsPage(ctx, pageW, pageH, pal, day);
    ctx.restore();
  } else if (frame.phase === 'TURNING') {
    const currDay = days[Math.min(totalDays - 1, frame.activeDayIndex)];
    const nextDay = days[Math.min(totalDays - 1, frame.activeDayIndex + 1)];

    // Static Left Base: current Day's Left Folio
    ctx.save();
    ctx.translate(spineX - pageW, topY);
    drawLeftFolioPage(ctx, pageW, pageH, pal, currDay);
    ctx.restore();

    // Static Right Base (underneath the turning leaf): NEXT Day's 10 Words!
    ctx.save();
    ctx.translate(spineX, topY);
    drawRightWordsPage(ctx, pageW, pageH, pal, nextDay);
    ctx.restore();

    // Physical Turning Paper Sheet:
    // Front face = Current Day's Right Words lifting off;
    // Back face = Next Day's Left Folio landing gracefully on the left!
    drawTurningSheet(
      ctx,
      spineX,
      topY,
      pageW,
      pageH,
      frame.turnProgress,
      (c) => drawRightWordsPage(c, pageW, pageH, pal, currDay),
      (c) => drawLeftFolioPage(c, pageW, pageH, pal, nextDay),
    );
  } else if (frame.phase === 'CLOSING') {
    const lastDay = days[totalDays - 1];

    // Static Right Base: Day 7 Words slowly covered as the hardcover closes from left -> right
    ctx.save();
    ctx.translate(spineX, topY);
    drawRightWordsPage(ctx, pageW, pageH, pal, lastDay);
    ctx.restore();

    // Closing Cover sweeps from left (progress 1) back to closed right (progress 0)!
    drawTurningSheet(
      ctx,
      spineX,
      topY,
      pageW,
      pageH,
      1 - frame.turnProgress,
      (c) => drawFrontCoverFace(c, pageW, pageH, pal, archive, true),
      (c) => drawLeftFolioPage(c, pageW, pageH, pal, lastDay),
    );
  }

  // 5. Crisp Center Spine Crease Accent Line when open
  if (frame.openFactor > 0.35) {
    ctx.save();
    ctx.fillStyle = pal.ink;
    ctx.globalAlpha = Math.min(1, (frame.openFactor - 0.35) * 1.5);
    ctx.fillRect(spineX - 1.5, topY - 1, 3, pageH + 2);
    ctx.restore();
  }

  if (showHeaderFooter) {
    ctx.fillStyle = pal.ink;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${archive.weekStartDate} — ${archive.weekEndDate}`, w / 2, h - 34);
  }
}
