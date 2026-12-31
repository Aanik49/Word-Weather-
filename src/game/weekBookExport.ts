import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { isNativeApp, isShareCanceled, saveToDocuments, shareFile } from './native';
import { PALETTES } from './palettes';
import {
  evaluateBookTimeline,
  EXPORT_BOOK_TIMELINE,
  getBookTotalDuration,
  renderPhysicalWeekBookFrame,
} from './weekBookRenderer';
import type { BauhausPalette, SavedWeekBookArchive } from './types';

const VIDEO_W = 720; // Divisible by 16 for universal H.264 hardware/software encoders
const VIDEO_H = 720;
const VIDEO_FPS = 30;
const VIDEO_BITRATE = 2_400_000;

export interface ExportedWeekBook {
  blob: Blob;
  url: string;
  filename: string;
  mimeType: string;
  formatLabel: 'MP4' | 'WEBM' | 'HTML';
  isVideo: boolean;
}

/** Builds a standalone self-playing animated HTML Bauhaus Week Book fallback */
function buildStandaloneAnimatedHtml(archive: SavedWeekBookArchive, pal: BauhausPalette): string {
  const daysJson = JSON.stringify(archive.days);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Word Weather — Week Book (${archive.weekStartDate})</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${pal.paper};color:${pal.ink};font-family:system-ui,-apple-system,sans-serif;padding:20px}
  .spread{width:min(94vw,640px);display:grid;grid-template-columns:1fr 1fr;border:4px solid ${pal.ink};background:${pal.card};box-shadow:10px 10px 0 ${pal.ink};perspective:1200px}
  .left{border-right:3px solid ${pal.ink};padding:22px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center}
  .badge{width:96px;height:96px;border-radius:999px;border:3px solid ${pal.ink};background:${pal.blue};color:#FAF8EE;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:38px}
  .right{padding:20px;transform-origin:left center;transition:transform .85s cubic-bezier(.45,0,.55,1)}
  .right.flip{transform:rotateY(-180deg)}
  h1{font-size:15px;font-weight:900;text-transform:uppercase;margin-bottom:10px;border-bottom:3px solid ${pal.red};padding-bottom:6px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .word{border:2px solid ${pal.ink};background:${pal.paper};padding:7px 8px;font-weight:900;font-size:12px;display:flex;gap:6px;align-items:center}
  .num{font-family:monospace;font-size:10px;color:${pal.blue}}
  .controls{margin-top:18px;display:flex;gap:10px}
  button{border:3px solid ${pal.ink};background:${pal.yellow};color:${pal.ink};padding:10px 16px;font-weight:900;text-transform:uppercase;cursor:pointer;box-shadow:4px 4px 0 ${pal.ink}}
</style>
</head>
<body>
  <div class="spread">
    <div class="left">
      <div class="badge" id="num">01</div>
      <div style="font-weight:900;font-size:18px" id="dayLabel">DAY 1</div>
      <div style="font-family:monospace;font-size:12px;color:${pal.blue}" id="meta"></div>
    </div>
    <div id="right" class="right">
      <h1 id="title">Day 1 Exploring Words</h1>
      <div id="grid" class="grid"></div>
    </div>
  </div>
  <div class="controls">
    <button onclick="prev()">Prev</button>
    <button onclick="togglePlay()" id="playBtn">Pause</button>
    <button onclick="next()">Next</button>
  </div>
<script>
  const days=${daysJson};
  let idx=0, playing=true;
  function render(){
    const d=days[idx]||days[0];
    document.getElementById('num').textContent='0'+d.dayNumber;
    document.getElementById('dayLabel').textContent='DAY '+d.dayNumber;
    document.getElementById('title').textContent='Day '+d.dayNumber+' Exploring Words';
    document.getElementById('meta').textContent=d.dateKey||'';
    document.getElementById('grid').innerHTML=(d.words||[]).map((w,i)=>'<div class="word"><span class="num">'+String(i+1).padStart(2,'0')+'</span><span>'+w+'</span></div>').join('');
  }
  function flipTo(nextIdx){
    const el=document.getElementById('right');
    el.classList.add('flip');
    setTimeout(()=>{idx=(nextIdx+days.length)%days.length;render();el.classList.remove('flip');},450);
  }
  function next(){flipTo(idx+1);}
  function prev(){flipTo(idx-1);}
  function togglePlay(){playing=!playing;document.getElementById('playBtn').textContent=playing?'Pause':'Play';}
  render();
  setInterval(()=>{if(playing)next();},2800);
</script>
</body>
</html>`;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/**
 * Tier 1: Encodes a universally playable H.264 Baseline/Main MP4 (.mp4) with fast-start moov atom
 * using WebCodecs VideoEncoder + mp4-muxer. Plays natively on iOS Photos, Android Gallery,
 * WhatsApp, macOS QuickTime, Windows Media Player, and every modern browser.
 */
async function encodeUniversalMp4WithWebCodecs(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  pal: BauhausPalette,
  archive: SavedWeekBookArchive,
  onProgress?: (pct: number) => void,
): Promise<Blob | null> {
  if (
    typeof window === 'undefined' ||
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined'
  ) {
    return null;
  }

  // Order codecs by broadest hardware/software player compatibility (H.264 Baseline -> Main -> High)
  const codecCandidates = [
    'avc1.42001f', // Baseline Level 3.1 (universal mobile & desktop)
    'avc1.42e01f', // Constrained Baseline Level 3.1
    'avc1.4d001f', // Main Level 3.1
    'avc1.64001f', // High Level 3.1
  ];
  const accelModes: HardwareAcceleration[] = ['no-preference', 'prefer-software'];

  let chosenConfig: VideoEncoderConfig | null = null;
  for (const hardwareAcceleration of accelModes) {
    for (const codec of codecCandidates) {
      const candidate: VideoEncoderConfig = {
        codec,
        width: VIDEO_W,
        height: VIDEO_H,
        bitrate: VIDEO_BITRATE,
        framerate: VIDEO_FPS,
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        const support = await VideoEncoder.isConfigSupported(candidate);
        if (support.supported) {
          chosenConfig = support.config ?? candidate;
          break;
        }
      } catch {
        // Try next codec candidate
      }
    }
    if (chosenConfig) break;
  }

  if (!chosenConfig) return null;

  let encoderError: unknown = null;
  let encoder: VideoEncoder | null = null;

  try {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width: VIDEO_W,
        height: VIDEO_H,
        frameRate: VIDEO_FPS,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err;
      },
    });

    encoder.configure(chosenConfig);

    const totalSec = getBookTotalDuration(archive.days.length, EXPORT_BOOK_TIMELINE);
    const totalFrames = Math.max(1, Math.ceil(totalSec * VIDEO_FPS));
    const frameDurationUs = Math.round(1_000_000 / VIDEO_FPS);

    for (let i = 0; i < totalFrames; i++) {
      if (encoderError) throw encoderError;

      // Backpressure so mobile GPUs never overflow frame buffers
      while (encoder.encodeQueueSize > 6) {
        if (encoderError) throw encoderError;
        await yieldFrame();
      }

      const elapsedSec = i / VIDEO_FPS;
      const frameState = evaluateBookTimeline(elapsedSec, archive.days.length, EXPORT_BOOK_TIMELINE);
      renderPhysicalWeekBookFrame(ctx, VIDEO_W, VIDEO_H, pal, archive, frameState, true);

      const timestampUs = i * frameDurationUs;
      const videoFrame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      try {
        encoder.encode(videoFrame, { keyFrame: i % (VIDEO_FPS * 2) === 0 });
      } finally {
        videoFrame.close();
      }

      if (i % 6 === 0) {
        onProgress?.(Math.min(95, Math.round(((i + 1) / totalFrames) * 95)));
        await yieldFrame();
      }
    }

    if (encoderError) throw encoderError;
    await encoder.flush();
    encoder.close();
    encoder = null;

    muxer.finalize();
    const buffer = target.buffer;
    if (!buffer || buffer.byteLength === 0) return null;

    onProgress?.(100);
    return new Blob([buffer], { type: 'video/mp4' });
  } catch {
    try {
      if (encoder && encoder.state !== 'closed') encoder.close();
    } catch {
      // Ignore cleanup errors
    }
    return null;
  }
}

/**
 * Tier 2: Native MediaRecorder fallback prioritizing MP4 (H.264) on Safari/Chrome Android,
 * then falling back to WebM only on browsers without MP4 recording support.
 */
async function recordWithMediaRecorder(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  pal: BauhausPalette,
  archive: SavedWeekBookArchive,
  onProgress?: (pct: number) => void,
): Promise<{ blob: Blob; isMp4: boolean; mimeType: string } | null> {
  const canRecord =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;

  if (!canRecord) return null;

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1.42001E',
    'video/mp4;codecs=avc1.42001F',
    'video/mp4;codecs=avc1',
    'video/mp4;codecs=h264',
    'video/mp4',
    'video/webm;codecs=h264',
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => {
    try {
      return MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  });

  if (!mimeType) return null;
  const isMp4 = mimeType.startsWith('video/mp4');

  return new Promise((resolve) => {
    try {
      const stream = canvas.captureStream(VIDEO_FPS);
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: VIDEO_BITRATE,
      });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onerror = () => resolve(null);

      recorder.onstop = () => {
        onProgress?.(100);
        const cleanMime = isMp4 ? 'video/mp4' : 'video/webm';
        const blob = new Blob(chunks, { type: cleanMime });
        if (blob.size > 0) {
          resolve({ blob, isMp4, mimeType: cleanMime });
        } else {
          resolve(null);
        }
      };

      recorder.start(250);

      const totalSec = getBookTotalDuration(archive.days.length, EXPORT_BOOK_TIMELINE);
      const startMs = performance.now();

      const step = (now: number) => {
        const elapsed = (now - startMs) / 1000;
        onProgress?.(Math.min(98, Math.round((elapsed / totalSec) * 98)));

        const frame = evaluateBookTimeline(elapsed, archive.days.length, EXPORT_BOOK_TIMELINE);
        renderPhysicalWeekBookFrame(ctx, VIDEO_W, VIDEO_H, pal, archive, frame, true);

        if (elapsed < totalSec) {
          requestAnimationFrame(step);
        } else {
          if (recorder.state !== 'inactive') recorder.stop();
        }
      };

      requestAnimationFrame(step);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves the export: a browser download on the web, the Documents folder in the installed app.
 * Returns a note for the player when the app saved it, or null when the browser shows its own download UI.
 */
export async function saveExportedBook(exported: ExportedWeekBook): Promise<string | null> {
  if (isNativeApp) {
    try {
      return `Saved in ${await saveToDocuments(exported.blob, exported.filename)}`;
    } catch (err) {
      // Older Android versions or a file left by a previous install can refuse the write
      console.error('Week Book save failed, offering the share sheet instead', err);
      return (await shareExportedWeekBook(exported)) ? 'Not saved · Pick an app to keep it' : 'Could not save the file';
    }
  }

  const a = document.createElement('a');
  a.href = exported.url;
  a.download = exported.filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return null;
}

/** Returns true if this device supports native mobile Share Sheet file saving (iOS Photos / Android Gallery) */
export function canShareExportedBook(exported: ExportedWeekBook): boolean {
  if (isNativeApp) return true;
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof File === 'undefined') {
    return false;
  }
  try {
    const file = new File([exported.blob], exported.filename, { type: exported.mimeType });
    if (typeof navigator.canShare === 'function') {
      return navigator.canShare({ files: [file] });
    }
    return true;
  } catch {
    return false;
  }
}

/** Opens the native OS Share Sheet (Save Video to Photos / Gallery / Files / WhatsApp) on mobile devices */
export async function shareExportedWeekBook(exported: ExportedWeekBook): Promise<boolean> {
  const title = 'Word Weather — 7-Day Week Book';
  const text = 'My 7-Day Word Weather Week Book animation';
  if (isNativeApp) {
    try {
      await shareFile(exported.blob, exported.filename, title, text);
      return true;
    } catch (err) {
      if (isShareCanceled(err)) return true;
      console.error('Week Book share failed', err);
      return false;
    }
  }
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof File === 'undefined') {
    return false;
  }
  try {
    const file = new File([exported.blob], exported.filename, { type: exported.mimeType });
    await navigator.share({
      files: [file],
      title,
      text,
    });
    return true;
  } catch (err) {
    // AbortError means user closed the share sheet normally — treat gracefully
    if (isShareCanceled(err)) {
      return true;
    }
    return false;
  }
}

export function formatExportSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Generates a universal H.264 MP4 animation of the 7-Day Bauhaus Week Book
 * (fast WebCodecs + mp4-muxer -> MediaRecorder MP4 -> WebM -> interactive HTML fallback).
 * Returns a persistent ExportedWeekBook whose URL stays valid for synchronous mobile downloads & sharing.
 */
export async function generateAnimatedWeekBook(
  archive: SavedWeekBookArchive,
  onProgress?: (pct: number) => void,
): Promise<ExportedWeekBook> {
  const pal = PALETTES[archive.paletteId] ?? PALETTES.classic1923;
  const filenameBase = `Word-Weather-Week-Book-${archive.weekEndDate || '7Days'}`;

  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W;
  canvas.height = VIDEO_H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Tier 1: Fast universal H.264 .mp4 via WebCodecs + mp4-muxer (works on iOS, Android, Windows, macOS)
    const mp4Blob = await encodeUniversalMp4WithWebCodecs(canvas, ctx, pal, archive, onProgress);
    if (mp4Blob && mp4Blob.size > 0) {
      return {
        blob: mp4Blob,
        url: URL.createObjectURL(mp4Blob),
        filename: `${filenameBase}.mp4`,
        mimeType: 'video/mp4',
        formatLabel: 'MP4',
        isVideo: true,
      };
    }

    // Tier 2: Native MediaRecorder (MP4 preferred, WebM fallback)
    const recorded = await recordWithMediaRecorder(canvas, ctx, pal, archive, onProgress);
    if (recorded && recorded.blob.size > 0) {
      const ext = recorded.isMp4 ? 'mp4' : 'webm';
      return {
        blob: recorded.blob,
        url: URL.createObjectURL(recorded.blob),
        filename: `${filenameBase}.${ext}`,
        mimeType: recorded.mimeType,
        formatLabel: recorded.isMp4 ? 'MP4' : 'WEBM',
        isVideo: true,
      };
    }
  }

  // Tier 3: Standalone animated HTML book fallback
  onProgress?.(100);
  const html = buildStandaloneAnimatedHtml(archive, pal);
  const htmlBlob = new Blob([html], { type: 'text/html;charset=utf-8' });
  return {
    blob: htmlBlob,
    url: URL.createObjectURL(htmlBlob),
    filename: `${filenameBase}.html`,
    mimeType: 'text/html',
    formatLabel: 'HTML',
    isVideo: false,
  };
}
