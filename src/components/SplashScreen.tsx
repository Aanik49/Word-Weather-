import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../game/audioEngine';
import type { BauhausPalette, WeatherType } from '../game/types';
import { WordWeatherTitle } from './WordWeatherTitle';

interface SplashScreenProps {
  palette: BauhausPalette;
  onFinish: () => void;
}

const PHASE_DURATION_S = 0.92;
const TOTAL_CHOREOGRAPHY_S = 3.85;
const AUTO_EXIT_MS = 4250;

const PHASE_LABEL: Record<WeatherType, string> = {
  rain: 'Rain · Fall',
  snow: 'Snow · Stack',
  wind: 'Wind · Slide',
  sun: 'Sun · Float',
};

interface TileAnimState {
  char: string;
  x: number;
  y: number;
  rot: number;
  sx: number;
  sy: number;
  gold: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  shape: 'square' | 'circle' | 'triangle';
  color: string;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
}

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

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function getPhaseFromTime(t: number): WeatherType {
  if (t < PHASE_DURATION_S) return 'rain';
  if (t < PHASE_DURATION_S * 2) return 'snow';
  if (t < PHASE_DURATION_S * 3) return 'wind';
  return 'sun';
}

/** Draws the signature faceted Bauhaus cloud matching GameIcon.tsx */
function drawFacetedCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  fill: string,
  ink: string,
  tilt = 0,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);

  const pts: [number, number][] = [
    [-58, 18],
    [-38, -10],
    [-20, -10],
    [-10, -32],
    [16, -32],
    [28, -10],
    [50, -10],
    [60, 8],
    [48, 22],
    [-50, 22],
  ];

  // Hard Bauhaus offset shadow
  ctx.save();
  ctx.translate(4.5, 4.5);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.restore();

  // Faceted cloud silhouette
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.stroke();

  // Inner geometric Bauhaus facets
  ctx.beginPath();
  ctx.moveTo(-38, -10);
  ctx.lineTo(-18, 22);
  ctx.lineTo(-10, -32);
  ctx.lineTo(12, 22);
  ctx.lineTo(16, -32);
  ctx.lineTo(34, 22);
  ctx.lineTo(28, -10);
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-38, -10);
  ctx.lineTo(28, -10);
  ctx.stroke();

  ctx.restore();
}

/** Draws a crisp Bauhaus letter tile with offset shadow and active gold lock state */
function drawLetterTile(
  ctx: CanvasRenderingContext2D,
  tile: TileAnimState,
  size: number,
  palette: BauhausPalette,
) {
  const half = size / 2;
  ctx.save();
  ctx.translate(tile.x, tile.y);
  ctx.rotate(tile.rot);
  ctx.scale(tile.sx, tile.sy);

  // Offset architectural shadow
  ctx.fillStyle = palette.ink;
  ctx.fillRect(-half + 4.5, -half + 4.5, size, size);

  // Tile face
  ctx.fillStyle = tile.gold > 0.5 ? palette.yellow : palette.card;
  ctx.fillRect(-half, -half, size, size);

  // Crisp ink border
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette.ink;
  ctx.strokeRect(-half, -half, size, size);

  // Subtle vermilion corner square when word locks
  if (tile.gold > 0.5) {
    ctx.fillStyle = palette.red;
    ctx.fillRect(-half + 4.5, -half + 4.5, 6.5, 6.5);
  }

  // Bold geometric letter
  ctx.fillStyle = palette.ink;
  ctx.font = `900 ${Math.round(size * 0.58)}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tile.char, 0, 1.5);

  ctx.restore();
}

/** Draws a minimal 6-point Bauhaus snowflake */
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
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.restore();
}

export function SplashScreen({ palette, onFinish }: SplashScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [exiting, setExiting] = useState(false);
  const [activeWeather, setActiveWeather] = useState<WeatherType>('rain');
  const exitingRef = useRef(false);

  const dismiss = () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    audioEngine.unlock();
    setExiting(true);
    window.setTimeout(onFinish, 220);
  };

  useEffect(() => {
    const autoTimer = window.setTimeout(() => {
      if (exitingRef.current) return;
      exitingRef.current = true;
      setExiting(true);
      window.setTimeout(onFinish, 220);
    }, AUTO_EXIT_MS);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(autoTimer);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Full-bleed 60fps Bauhaus Physics Storyboard Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    const startTime = performance.now();
    let lastTime = startTime;
    let lastPhase: WeatherType = 'rain';
    let burstSpawned = false;
    const particles: BurstParticle[] = [];

    const spawnWordBurst = (cx: number, cy: number, spreadX: number) => {
      const colors = [palette.red, palette.blue, palette.yellow, palette.ink];
      const shapes: BurstParticle['shape'][] = ['square', 'circle', 'triangle'];
      for (let i = 0; i < 28; i++) {
        const angle = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
        const speed = 85 + Math.random() * 170;
        particles.push({
          x: cx + (Math.random() - 0.5) * spreadX,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 42,
          size: 6 + Math.random() * 6.5,
          shape: shapes[i % shapes.length],
          color: colors[i % colors.length],
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 8,
          life: 0,
          maxLife: 0.8 + Math.random() * 0.45,
        });
      }
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsed = prefersReduced ? 3.55 : (now - startTime) / 1000;
      const t = Math.min(elapsed, TOTAL_CHOREOGRAPHY_S + 0.5);

      const phase = getPhaseFromTime(t);
      if (phase !== lastPhase) {
        lastPhase = phase;
        setActiveWeather(phase);
      }

      const w = width;
      const h = height;
      const cx = w / 2;

      // Focused center composition coordinates (responsive without any enclosing box)
      const stageW = Math.min(w * 0.88, 390);
      const stageLeft = cx - stageW / 2;
      const stageRight = cx + stageW / 2;
      const tileSize = Math.max(46, Math.min(62, Math.round(stageW * 0.155)));

      // Vertical choreography centered nicely below title and above footer hint
      const stageTop = Math.max(152, h * 0.27);
      const floorY = Math.min(h - 110, Math.max(stageTop + 210, h * 0.72));
      const cloudY = stageTop + 42;
      const cloudBaseX = cx - stageW * 0.05;
      const cloudScale = Math.max(0.88, Math.min(1.18, stageW / 320));

      // 1. Clean Archival Paper Base + Gentle Weather Wash
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = palette.paper;
      ctx.fillRect(0, 0, w, h);

      const washByPhase: Record<WeatherType, string> = {
        rain: 'rgba(43, 91, 132, 0.08)',
        snow: 'rgba(255, 255, 255, 0.44)',
        wind: 'rgba(224, 60, 49, 0.07)',
        sun: 'rgba(244, 185, 66, 0.14)',
      };
      ctx.fillStyle = washByPhase[phase];
      ctx.fillRect(0, 0, w, h);

      // 2. Weather-Specific Full-Bleed Bauhaus Atmosphere Elements
      const p2 = clamp01((t - PHASE_DURATION_S) / PHASE_DURATION_S);
      const p3 = clamp01((t - PHASE_DURATION_S * 2) / PHASE_DURATION_S);
      const p4 = clamp01((t - PHASE_DURATION_S * 3) / 1.05);

      // ACT 4: SUNBURST & UPWARD THERMALS
      if (t >= PHASE_DURATION_S * 3) {
        const sunPop = easeOutBack(clamp01(p4 * 2.2));
        const sunX = cloudBaseX + 74 * cloudScale;
        const sunY = cloudY - 12 * cloudScale;
        ctx.save();
        ctx.translate(sunX, sunY);

        // Rotating golden Bauhaus rays
        ctx.save();
        ctx.rotate(t * 0.85);
        ctx.strokeStyle = palette.yellow;
        ctx.lineWidth = 5;
        ctx.lineCap = 'square';
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const r1 = 30 * sunPop * cloudScale;
          const r2 = 52 * sunPop * cloudScale;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
          ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
          ctx.stroke();
        }
        ctx.restore();

        // Ochre sun disk + vermilion Bauhaus core
        ctx.beginPath();
        ctx.arc(0, 0, 29 * sunPop * cloudScale, 0, Math.PI * 2);
        ctx.fillStyle = palette.yellow;
        ctx.fill();
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = palette.ink;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 13 * sunPop * cloudScale, 0, Math.PI * 2);
        ctx.fillStyle = palette.red;
        ctx.fill();
        ctx.restore();

        // Rising golden thermal strokes
        ctx.save();
        ctx.strokeStyle = palette.yellow;
        ctx.lineWidth = 3;
        ctx.lineCap = 'square';
        ctx.globalAlpha = 0.58;
        for (let i = 0; i < 6; i++) {
          const lx = stageLeft + (stageW * (i + 0.5)) / 6;
          const scroll = (t * 82 + i * 44) % Math.max(120, floorY - cloudY + 40);
          const ly = floorY - scroll;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx, ly - 22);
          ctx.stroke();
        }
        ctx.restore();
      }

      // ACT 1: FALLING COBALT RAIN LINES
      if (phase === 'rain') {
        ctx.save();
        ctx.strokeStyle = palette.blue;
        ctx.lineWidth = 3;
        ctx.lineCap = 'square';
        ctx.globalAlpha = 0.55;
        for (let i = 0; i < 16; i++) {
          const rx = stageLeft - 24 + ((i * 59) % (stageW + 48));
          const span = Math.max(140, floorY - cloudY - 12);
          const ry = cloudY + 22 + ((t * 290 + i * 51) % span);
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx, Math.min(floorY - 2, ry + 18));
          ctx.stroke();
        }
        ctx.restore();
      }

      // ACT 2: DRIFTING SNOWFLAKES + SOFT ARCHITECTURAL SNOW LINE
      if (phase === 'snow') {
        const snowW = stageW * 0.92 * easeOutCubic(p2 * 1.4);
        ctx.fillStyle = palette.card;
        ctx.fillRect(cx - snowW / 2, floorY - 7, snowW, 7);
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - snowW / 2, floorY - 7);
        ctx.lineTo(cx + snowW / 2, floorY - 7);
        ctx.stroke();

        for (let i = 0; i < 14; i++) {
          const sx = stageLeft - 30 + ((i * 71 + Math.sin(t * 2.4 + i) * 16) % (stageW + 60));
          const span = Math.max(140, floorY - cloudY - 24);
          const sy = cloudY + 20 + ((t * 72 + i * 43) % span);
          drawSnowflake(ctx, sx, sy, 5.5 + (i % 3), t * 1.1 + i, palette.blue);
        }
      }

      // ACT 3: WIND STREAMLINES & SWIPE GESTURE ARROW
      if (phase === 'wind') {
        ctx.save();
        ctx.strokeStyle = palette.red;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 9]);
        ctx.lineDashOffset = -t * 240;
        ctx.globalAlpha = 0.72;
        for (let i = 0; i < 4; i++) {
          const wy = lerp(cloudY + 45, floorY - 24, i / 3);
          ctx.beginPath();
          ctx.moveTo(Math.max(16, stageLeft - 44), wy + 10);
          ctx.lineTo(Math.min(w - 16, stageRight + 44), wy - 12);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // Signature Bauhaus Swipe Arrow sweeping left -> right
        const swipeT = easeInOutCubic(clamp01(p3 * 1.35));
        const swipeAlpha = 1 - clamp01((p3 - 0.65) * 3);
        const startX = stageLeft + 8;
        const endX = lerp(stageLeft + stageW * 0.16, stageRight - 8, swipeT);
        const swipeY = lerp(cloudY + 50, floorY - 20, 0.56);
        ctx.globalAlpha = swipeAlpha * 0.92;
        ctx.strokeStyle = palette.red;
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'square';
        ctx.beginPath();
        ctx.moveTo(startX, swipeY);
        ctx.lineTo(endX, swipeY - 9);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(endX - 12, swipeY - 19);
        ctx.lineTo(endX, swipeY - 9);
        ctx.lineTo(endX - 10, swipeY + 3);
        ctx.stroke();
        ctx.restore();
      }

      // Minimal Bauhaus horizon line (no enclosing box)
      const horizonW = stageW * 0.96;
      ctx.fillStyle = palette.ink;
      ctx.fillRect(cx - horizonW / 2, floorY, horizonW, 3);

      // 3. Faceted Bauhaus Cloud + Tap-Shift Ripple Rings
      const cloudFillByPhase: Record<WeatherType, string> = {
        rain: palette.blue,
        snow: palette.card,
        wind: palette.red,
        sun: palette.yellow,
      };
      const cloudBob = Math.sin(t * 3.1) * 3.5;
      const cloudTilt = phase === 'wind' ? -0.09 * Math.sin(p3 * Math.PI) : 0;
      const cloudX = cloudBaseX + (phase === 'wind' ? Math.sin(p3 * Math.PI) * 18 : 0);

      // Crisp geometric ripple ring on each cloud weather switch
      const phaseTransitions = [PHASE_DURATION_S, PHASE_DURATION_S * 2, PHASE_DURATION_S * 3];
      for (const transT of phaseTransitions) {
        const dtTrans = t - transT;
        if (dtTrans >= 0 && dtTrans < 0.48) {
          const rProg = easeOutCubic(dtTrans / 0.48);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cloudX, cloudY + cloudBob, (18 + rProg * 64) * cloudScale, 0, Math.PI * 2);
          ctx.strokeStyle = palette.ink;
          ctx.lineWidth = 3 * (1 - rProg);
          ctx.globalAlpha = 1 - rProg;
          ctx.stroke();
          ctx.restore();
        }
      }

      drawFacetedCloud(
        ctx,
        cloudX,
        cloudY + cloudBob,
        cloudScale,
        cloudFillByPhase[phase],
        palette.ink,
        cloudTilt,
      );

      // 4. Choreographed W · O · R · D Letter Tiles
      const gap = Math.max(10, Math.round(tileSize * 0.22));
      const rowTotalW = tileSize * 4 + gap * 3;
      const rowStartX = cx - rowTotalW / 2 + tileSize / 2;
      const finalRowX = [0, 1, 2, 3].map((i) => rowStartX + i * (tileSize + gap));

      // Rain arrival X spots
      const rainTargetX = [
        stageLeft + stageW * 0.16,
        stageLeft + stageW * 0.41,
        stageLeft + stageW * 0.59,
        stageLeft + stageW * 0.84,
      ];
      const rainFloorY = floorY - tileSize / 2 - 2;

      // Snow stacked columns (W atop O; R atop D)
      const stackLeftX = cx - stageW * 0.19;
      const stackRightX = cx + stageW * 0.19;
      const stackBottomY = floorY - tileSize / 2 - 8;
      const stackTopY = stackBottomY - tileSize - 3;
      const snowPos = [
        { x: stackLeftX, y: stackTopY, rot: -0.04 },
        { x: stackLeftX + 2, y: stackBottomY, rot: 0.02 },
        { x: stackRightX, y: stackTopY, rot: 0.03 },
        { x: stackRightX - 2, y: stackBottomY, rot: -0.02 },
      ];

      // Wind horizontal slide row
      const windRowY = floorY - tileSize / 2 - 4;

      // Sun buoyant float target
      const sunFloatY = lerp(cloudY + 56, floorY - 36, 0.48);

      const chars = ['W', 'O', 'R', 'D'];
      const wordLocked = t >= PHASE_DURATION_S * 3 + 0.42;

      if (wordLocked && !burstSpawned && !prefersReduced) {
        burstSpawned = true;
        spawnWordBurst(cx, sunFloatY, rowTotalW * 0.8);
      }

      const tiles: TileAnimState[] = chars.map((char, idx) => {
        // ACT 1: RAIN (fall with gravity + impact squash)
        if (t < PHASE_DURATION_S) {
          const delay = idx * 0.11;
          const local = clamp01((t - delay) / 0.48);
          const fallY = lerp(cloudY + 14, rainFloorY, local * local);
          const impactTime = t - (delay + 0.48);
          let sx = 1;
          let sy = 1;
          let y = fallY;
          if (impactTime > 0 && impactTime < 0.22) {
            const b = Math.sin((impactTime / 0.22) * Math.PI);
            sx = 1 + 0.16 * b;
            sy = 1 - 0.14 * b;
            y = rainFloorY - b * 6;
          }
          const startCloudX = cloudBaseX + (idx - 1.5) * 22;
          return {
            char,
            x: lerp(startCloudX, rainTargetX[idx], easeOutCubic(local)),
            y,
            rot: lerp((idx % 2 === 0 ? -1 : 1) * 0.16, (idx - 1.5) * 0.035, local),
            sx,
            sy,
            gold: 0,
          };
        }

        // ACT 2: SNOW (stack neatly into two crisp columns)
        if (t < PHASE_DURATION_S * 2) {
          const stackOrder = idx === 1 || idx === 3 ? 0 : 0.16;
          const local = easeInOutCubic((p2 - stackOrder) / (1 - stackOrder));
          const arcLift = (idx === 0 || idx === 2 ? -28 : -8) * Math.sin(local * Math.PI);
          return {
            char,
            x: lerp(rainTargetX[idx], snowPos[idx].x, local),
            y: lerp(rainFloorY, snowPos[idx].y, local) + arcLift,
            rot: lerp((idx - 1.5) * 0.035, snowPos[idx].rot, local),
            sx: 1,
            sy: 1,
            gold: 0,
          };
        }

        // ACT 3: WIND (gust slides stacked tiles sideways into W O R D)
        if (t < PHASE_DURATION_S * 3) {
          const stagger = idx * 0.06;
          const local = easeInOutCubic((p3 - stagger) / (1 - stagger));
          const gustLean = 0.14 * Math.sin(local * Math.PI);
          return {
            char,
            x: lerp(snowPos[idx].x, finalRowX[idx], local),
            y: lerp(snowPos[idx].y, windRowY, easeOutCubic(local)),
            rot: lerp(snowPos[idx].rot, 0, local) + gustLean,
            sx: 1 + 0.06 * Math.sin(local * Math.PI),
            sy: 1 - 0.04 * Math.sin(local * Math.PI),
            gold: 0,
          };
        }

        // ACT 4: SUN (buoyant float upward + golden WORD alignment lock)
        const stagger = idx * 0.055;
        const floatLocal = easeOutBack(clamp01((p4 - stagger) / 0.56));
        const hover = Math.sin(t * 4.2 + idx * 0.75) * 4;
        const lockPop = wordLocked
          ? 1 + 0.11 * Math.sin(clamp01((t - (PHASE_DURATION_S * 3 + 0.42)) / 0.24) * Math.PI)
          : 1;
        return {
          char,
          x: finalRowX[idx],
          y: lerp(windRowY, sunFloatY, floatLocal) + hover,
          rot: 0,
          sx: lockPop,
          sy: lockPop,
          gold: wordLocked ? 1 : 0,
        };
      });

      // Clean blue Bauhaus alignment accent bar beneath floating WORD
      if (wordLocked) {
        const barProg = easeOutCubic((t - (PHASE_DURATION_S * 3 + 0.42)) / 0.28);
        const barW = rowTotalW * barProg;
        const barY = sunFloatY + tileSize / 2 + 14;
        ctx.fillStyle = palette.blue;
        ctx.fillRect(cx - barW / 2, barY, barW, 5);
      }

      // Draw letter tiles
      const drawOrder = phase === 'snow' ? [1, 3, 0, 2] : [0, 1, 2, 3];
      for (const idx of drawOrder) {
        drawLetterTile(ctx, tiles[idx], tileSize, palette);
      }

      // 5. Geometric Bauhaus Confetti Burst
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 190 * dt;
        pt.rot += pt.vrot * dt;

        const alpha = 1 - pt.life / pt.maxLife;
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 1.6;

        if (pt.shape === 'square') {
          ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
          ctx.strokeRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
        } else if (pt.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, pt.size / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -pt.size * 0.65);
          ctx.lineTo(pt.size * 0.6, pt.size * 0.55);
          ctx.lineTo(-pt.size * 0.6, pt.size * 0.55);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [palette]);

  return (
    <section
      onClick={dismiss}
      role="button"
      tabIndex={0}
      aria-label="Word Weather splash screen. Tap anywhere to enter lobby."
      className={`fixed inset-0 z-50 overflow-hidden cursor-pointer transition-opacity duration-200 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
      style={{
        backgroundColor: palette.paper,
        color: palette.ink,
      }}
    >
      {/* Full-Bleed Unframed Bauhaus Physics Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full"
        aria-label="Animated preview of Word Weather physics: rain falls, snow stacks, wind slides, and sun floats letters into words"
      />

      {/* Clean Unboxed Title + Minimal Phase Caption Overlay */}
      <div
        className="pointer-events-none relative z-10 w-full h-full flex flex-col items-center justify-between px-6"
        style={{
          paddingTop: 'max(2.75rem, calc(var(--safe-top) + 1.5rem))',
          paddingBottom: 'max(2rem, calc(var(--safe-bottom) + 1rem))',
        }}
      >
        <WordWeatherTitle weather={activeWeather} palette={palette} />

        <div className="flex flex-col items-center gap-1.5 text-center select-none">
          <div
            className="font-display font-black text-xs sm:text-sm uppercase tracking-[0.22em] transition-colors duration-200"
            style={{
              color:
                activeWeather === 'rain'
                  ? palette.blue
                  : activeWeather === 'wind'
                    ? palette.red
                    : palette.ink,
            }}
          >
            {PHASE_LABEL[activeWeather]}
          </div>
          <div className="text-[11px] font-bold tracking-wider opacity-55">
            Tap anywhere to enter
          </div>
        </div>
      </div>
    </section>
  );
}
