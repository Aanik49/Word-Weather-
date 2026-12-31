/// <reference types="node" />
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { toAppVersion } from '../scripts/app-version.mjs';
import { DAILY_WEATHER_WORDS, isValidEnglishWord } from '../src/game/dictionary';
import { PALETTES } from '../src/game/palettes';
import { WordWeatherEngine } from '../src/game/physicsEngine';
import { DEFAULT_SETTINGS, DEFAULT_STATS, loadStats, recordRoundStats } from '../src/game/storage';
import { parseStack } from '../src/game/telemetry';
import type { AlignedWordCandidate, GameMode, GameSettings, LetterTile, WeekBookState } from '../src/game/types';
import {
  attachPendingWeekBookPage,
  isWeekBookLockedForToday,
  normalizeWeekBookState,
  recordWeekBookWord,
  WEEK_BOOK_DAILY_GOAL,
} from '../src/game/weekBook';

Object.assign(globalThis, {
  localStorage: { getItem: () => null, setItem: () => {} },
  window: { addEventListener: () => {}, removeEventListener: () => {}, devicePixelRatio: 1 },
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
});

/** The engine members these tests drive directly, without a canvas or frame loop */
interface EngineInternals {
  letters: LetterTile[];
  selectedIds: number[];
  wordsFound: string[];
  alignedWords: AlignedWordCandidate[];
  score: number;
  dailyTargetWord: string;
  spawnLetter(char?: string, x?: number, y?: number): void;
  scanAlignedWords(): void;
  getCeilingY(): number;
  getAlignedRow(candidate: AlignedWordCandidate): { tagX: number; tagY: number; tagW: number } | null;
  hitAlignedBanner(x: number, y: number): AlignedWordCandidate | undefined;
  toggleTileSelection(tile: LetterTile, fromDrag: boolean): void;
  updatePhysics(dt: number, timeSec: number): void;
}

function startEngine(mode: GameMode, settings: GameSettings = DEFAULT_SETTINGS) {
  const canvas = {
    getContext: () => ({
      setTransform: () => {},
      save: () => {},
      restore: () => {},
      measureText: (text: string) => ({ width: text.length * 7 }),
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
    parentElement: { getBoundingClientRect: () => ({ width: 390, height: 520 }) },
  } as unknown as HTMLCanvasElement;
  const toasts: string[] = [];
  const engine = new WordWeatherEngine(canvas, PALETTES.classic1923, settings, 'rain', {
    onHudUpdate: () => {},
    onToast: (message) => toasts.push(message),
    onInvalidShake: () => {},
    onRoundComplete: () => {},
  });
  engine.start(mode, 'rain');
  return { engine, inner: engine as unknown as EngineInternals, toasts };
}

function addTiles(inner: EngineInternals, word: string): LetterTile[] {
  const before = inner.letters.length;
  [...word].forEach((char, i) => inner.spawnLetter(char, 80 + i * 50, 300));
  return inner.letters.slice(before);
}

function hasLetters(inner: EngineInternals, word: string): boolean {
  const sky = inner.letters.map((l) => l.char);
  return [...word].every((char) => {
    const idx = sky.indexOf(char);
    if (idx === -1) return false;
    sky.splice(idx, 1);
    return true;
  });
}

function onDay<T>(day: string, run: () => T): T {
  mock.timers.enable({ apis: ['Date'], now: new Date(`${day}T12:00:00`) });
  try {
    return run();
  } finally {
    mock.timers.reset();
  }
}

test('every daily target is a playable word', () => {
  assert.deepEqual(DAILY_WEATHER_WORDS.filter((w) => !isValidEnglishWord(w)), []);
});

test('daily target letters stay in the sky through rain and breeze', () => {
  const { engine, inner } = startEngine('daily');
  for (let frame = 0; frame < 60 * 30; frame++) {
    inner.updatePhysics(1 / 60, frame / 60);
    assert.ok(hasLetters(inner, inner.dailyTargetWord), `target letters lost at frame ${frame}`);
  }
  engine.triggerBreezeShuffle();
  assert.ok(hasLetters(inner, inner.dailyTargetWord), 'target letters lost after breeze');
});

test('daily target letters come back after being spent on another word', () => {
  const { engine, inner } = startEngine('daily');
  inner.dailyTargetWord = 'CLOUD';
  inner.letters = [];
  const [, ...loud] = addTiles(inner, 'CLOUD');
  engine.submitWord(loud.map((t) => t.id));
  assert.deepEqual(inner.wordsFound, ['LOUD']);
  assert.ok(hasLetters(inner, 'CLOUD'));
});

test('a word scores only once per round', () => {
  const { engine, inner, toasts } = startEngine('classic');
  engine.submitWord(addTiles(inner, 'CAT').map((t) => t.id));
  const scoreAfterFirst = inner.score;
  engine.submitWord(addTiles(inner, 'CAT').map((t) => t.id));
  assert.equal(inner.score, scoreAfterFirst);
  assert.deepEqual(inner.wordsFound, ['CAT']);
  assert.match(toasts.at(-1) ?? '', /already/);

  engine.start('classic', 'rain');
  engine.submitWord(addTiles(inner, 'CAT').map((t) => t.id));
  assert.deepEqual(inner.wordsFound, ['CAT']);
});

test('a used word is not offered as an aligned capture', () => {
  const { inner } = startEngine('classic');
  inner.letters = [];
  addTiles(inner, 'CAT');
  inner.scanAlignedWords();
  assert.deepEqual(inner.alignedWords.map((a) => a.word), ['CAT']);
  inner.wordsFound = ['CAT'];
  inner.scanAlignedWords();
  assert.deepEqual(inner.alignedWords, []);
});

test('auto-submit lets a used word grow into a longer one', () => {
  const { inner, toasts } = startEngine('classic', { ...DEFAULT_SETTINGS, autoSubmit: true });
  inner.wordsFound = ['RAIN'];
  addTiles(inner, 'RAINS').forEach((tile) => inner.toggleTileSelection(tile, false));
  assert.deepEqual(inner.wordsFound, ['RAIN', 'RAINS']);
  assert.ok(!toasts.some((t) => /already/.test(t)));
});

test('daily streak grows on consecutive days and restarts after a gap', () => {
  const playDaily = (day: string, stats = DEFAULT_STATS) =>
    onDay(day, () =>
      recordRoundStats(stats, {
        mode: 'daily',
        score: 100,
        wordsFound: ['SUN'],
        bestCombo: 1,
        physicsBonuses: 0,
        dailyCompleted: true,
      }).nextStats,
    );

  let stats = playDaily('2026-02-28');
  stats = playDaily('2026-03-01', stats);
  assert.equal(stats.dailyStreak, 2);
  stats = playDaily('2026-03-01', stats);
  assert.equal(stats.dailyStreak, 2);
  stats = playDaily('2026-03-03', stats);
  assert.equal(stats.dailyStreak, 1);
});

test('attaching a finished page a day late does not cost a day', () => {
  let state: WeekBookState = onDay('2026-03-02', () => {
    let s = normalizeWeekBookState({
      weekId: 'test',
      currentDayNumber: 1,
      days: [],
      lastCompletedDateKey: null,
      pendingAttachDay: null,
      savedArchives: [],
    });
    for (let i = 0; i < WEEK_BOOK_DAILY_GOAL; i++) s = recordWeekBookWord(s, `WORD${i}`, 'rain').nextState;
    return s;
  });

  const sameDay = onDay('2026-03-02', () =>
    normalizeWeekBookState(attachPendingWeekBookPage(state, 'classic1923').nextState),
  );
  assert.equal(isWeekBookLockedForToday(sameDay), true);

  state = onDay('2026-03-03', () =>
    normalizeWeekBookState(attachPendingWeekBookPage(normalizeWeekBookState(state), 'classic1923').nextState),
  );
  assert.equal(state.currentDayNumber, 2);
  assert.equal(isWeekBookLockedForToday(state), false);
});

test('finished books stay on the shelf through later weeks', () => {
  const dayKey = (n: number) => new Date(Date.UTC(2026, 2, 2 + n)).toISOString().slice(0, 10);
  let state = onDay(dayKey(0), () =>
    normalizeWeekBookState({
      weekId: 'test',
      currentDayNumber: 1,
      days: [],
      lastCompletedDateKey: null,
      pendingAttachDay: null,
      savedArchives: [],
    }),
  );
  for (let n = 0; n < 14; n++) {
    state = onDay(dayKey(n), () => {
      let s = normalizeWeekBookState(state);
      assert.equal(s.currentDayNumber, (n % 7) + 1);
      for (let i = 0; i < WEEK_BOOK_DAILY_GOAL; i++) s = recordWeekBookWord(s, `WORD${n}-${i}`, 'rain').nextState;
      const attached = attachPendingWeekBookPage(s, 'classic1923');
      assert.equal(attached.triggerDay7Finale, n % 7 === 6);
      return attached.nextState;
    });
  }
  state = onDay(dayKey(400), () => normalizeWeekBookState(state));
  assert.deepEqual(
    state.savedArchives.map((b) => [b.weekStartDate, b.weekEndDate, b.days.length]),
    [
      [dayKey(7), dayKey(13), 7],
      [dayKey(0), dayKey(6), 7],
    ],
  );
});

test('the single book saved by older versions moves onto the shelf', () => {
  const book = {
    id: 'old',
    createdAt: 0,
    weekStartDate: '2026-01-01',
    weekEndDate: '2026-01-07',
    days: [],
    paletteId: 'classic1923' as const,
  };
  const state = normalizeWeekBookState({
    weekId: 'test',
    currentDayNumber: 1,
    days: [],
    lastCompletedDateKey: null,
    pendingAttachDay: null,
    savedArchive: book,
  });
  assert.deepEqual(state.savedArchives, [book]);
  assert.ok(!('savedArchive' in state));
});

test('a saved theme that no longer exists falls back to Classic 1923 and keeps the scores', () => {
  const saved = {
    ...DEFAULT_STATS,
    highScore: 900,
    totalWords: 20,
    equippedPalette: 'dessauNight',
    unlockedPalettes: ['classic1923', 'dessauNight', 'weimarTeal', 'primaryRed'],
  };
  const read = mock.method(localStorage, 'getItem', () => JSON.stringify(saved));
  const stats = loadStats();
  read.mock.restore();
  assert.equal(stats.equippedPalette, 'classic1923');
  assert.deepEqual(stats.unlockedPalettes, ['classic1923', 'weimarTeal']);
  assert.equal(stats.highScore, 900);
});

test('a WebView error stack becomes Crashlytics frames', () => {
  const stack = [
    'TypeError: x is not a function',
    '    at Engine.start (https://localhost/assets/index-abc.js:12:345)',
    '    at https://localhost/assets/index-abc.js:7:8',
    '    at new Promise (<anonymous>)',
  ].join('\n');
  assert.deepEqual(parseStack(stack), [
    { functionName: 'Engine.start', fileName: 'https://localhost/assets/index-abc.js', lineNumber: 12 },
    { functionName: 'anonymous', fileName: 'https://localhost/assets/index-abc.js', lineNumber: 7 },
  ]);
  assert.deepEqual(parseStack(''), []);
});

test('each release gets a higher version code and a 1.001 style name', () => {
  assert.deepEqual(toAppVersion('1.0.1'), { name: '1.001', code: 1 });
  assert.deepEqual(toAppVersion('1.0.2'), { name: '1.002', code: 2 });
  assert.deepEqual(toAppVersion('1.0.999'), { name: '1.999', code: 999 });
  assert.deepEqual(toAppVersion('2.0.0'), { name: '2.000', code: 1000 });
  for (const bad of ['1.0.0', '1.1.0', '1.0.1000', '1.001']) assert.throws(() => toAppVersion(bad));
});

test('letter tiles do not cover each other outside snow', () => {
  for (const weather of ['rain', 'wind', 'sun'] as const) {
    const { engine, inner } = startEngine('classic');
    engine.start('classic', weather);
    let overlaps = 0;
    let frames = 0;
    for (let t = 0; t < 20; t += 1 / 60) {
      inner.updatePhysics(1 / 60, t);
      if (t < 3) continue;
      frames++;
      inner.letters.forEach((a, i) => {
        for (const b of inner.letters.slice(i + 1)) {
          if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) < a.size - 6) overlaps++;
        }
      });
    }
    // Fresh tiles may touch for a moment; before the fix wind and sun averaged about ten pairs
    assert.ok(overlaps / frames < 4, `${weather}: ${overlaps / frames} overlapping pairs`);
  }
});

test('a capture tag can be tapped where it is drawn, also for a row against the clouds', () => {
  const { inner } = startEngine('zen');
  for (const y of [300, inner.getCeilingY() + 30]) {
    inner.letters = [];
    const tiles = [...'RAIN'].map((char, i) => {
      inner.spawnLetter(char, 80 + i * 55, y);
      return Object.assign(inner.letters[i], { x: 80 + i * 55, y });
    });
    inner.scanAlignedWords();
    const row = inner.getAlignedRow(inner.alignedWords[0]);
    assert.ok(row);
    assert.ok(row.tagY >= inner.getCeilingY());
    // Neither this row nor the ones packed right above and below it lose their letters
    const { size } = tiles[0];
    for (const rowY of [y - size - 5, y, y + size + 5]) {
      assert.ok(row.tagY >= rowY + size * 0.22 || row.tagY + 18 <= rowY - size * 0.22);
    }
    assert.equal(inner.hitAlignedBanner(row.tagX + row.tagW / 2, row.tagY + 9)?.word, 'RAIN');
  }
});
