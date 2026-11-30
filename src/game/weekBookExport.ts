import { PALETTES } from './palettes';
import {
  evaluateBookTimeline,
  EXPORT_BOOK_TIMELINE,
  getBookTotalDuration,
  renderPhysicalWeekBookFrame,
} from './weekBookRenderer';
import type { BauhausPalette, SavedWeekBookArchive } from './types';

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

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generates and downloads a smooth physical 3D animated Bauhaus Week Book video (.webm)
 * using the shared weekBookRenderer (cover open -> physical double-sided page flips -> cover close),
 * gracefully falling back to a self-contained animated HTML book where MediaRecorder isn't supported.
 */
export async function downloadAnimatedWeekBook(
  archive: SavedWeekBookArchive,
  onProgress?: (pct: number) => void,
): Promise<'video' | 'html'> {
  const pal = PALETTES[archive.paletteId] ?? PALETTES.classic1923;
  const filenameBase = `Word-Weather-Week-Book-${archive.weekEndDate || '7Days'}`;

  const canRecordVideo =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype;

  if (!canRecordVideo) {
    onProgress?.(100);
    const html = buildStandaloneAnimatedHtml(archive, pal);
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${filenameBase}.html`);
    return 'html';
  }

  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const html = buildStandaloneAnimatedHtml(archive, pal);
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${filenameBase}.html`);
    return 'html';
  }

  const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

  if (!mimeType) {
    onProgress?.(100);
    const html = buildStandaloneAnimatedHtml(archive, pal);
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${filenameBase}.html`);
    return 'html';
  }

  return new Promise<'video' | 'html'>((resolve) => {
    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_600_000 });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        onProgress?.(100);
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size > 0) {
          triggerBlobDownload(blob, `${filenameBase}.webm`);
          resolve('video');
        } else {
          const html = buildStandaloneAnimatedHtml(archive, pal);
          triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${filenameBase}.html`);
          resolve('html');
        }
      };

      recorder.start();

      const totalSec = getBookTotalDuration(archive.days.length, EXPORT_BOOK_TIMELINE);
      const startMs = performance.now();

      const step = (now: number) => {
        const elapsed = (now - startMs) / 1000;
        const pct = Math.min(99, Math.round((elapsed / totalSec) * 100));
        onProgress?.(pct);

        const frame = evaluateBookTimeline(elapsed, archive.days.length, EXPORT_BOOK_TIMELINE);
        renderPhysicalWeekBookFrame(ctx, 720, 720, pal, archive, frame, true);

        if (elapsed < totalSec) {
          requestAnimationFrame(step);
        } else {
          recorder.stop();
        }
      };

      requestAnimationFrame(step);
    } catch {
      onProgress?.(100);
      const html = buildStandaloneAnimatedHtml(archive, pal);
      triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${filenameBase}.html`);
      resolve('html');
    }
  });
}
