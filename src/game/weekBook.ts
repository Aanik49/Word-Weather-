import { getTodayKey } from './dictionary';
import type {
  PaletteId,
  SavedWeekBookArchive,
  WeatherType,
  WeekBookDayEntry,
  WeekBookState,
} from './types';

const WEEK_BOOK_KEY = 'word_weather_week_book_v1';
export const WEEK_BOOK_DAILY_GOAL = 10;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function makeEmptyDay(dayNumber: number, dateKey: string): WeekBookDayEntry {
  return {
    dayNumber,
    dateKey,
    words: [],
    completed: false,
    attachedToBook: false,
    weatherHighlights: [],
  };
}

function makeFreshWeek(savedArchive: SavedWeekBookArchive | null): WeekBookState {
  const today = getTodayKey();
  return {
    weekId: `wb-${today}-${Math.random().toString(36).slice(2, 6)}`,
    currentDayNumber: 1,
    days: [makeEmptyDay(1, today)],
    lastCompletedDateKey: null,
    pendingAttachDay: null,
    savedArchive,
  };
}

/**
 * Normalizes a WeekBookState against the current calendar date & 7-day archive expiry.
 * - Expires savedArchive automatically after 7 days.
 * - Advances from Day N to Day N+1 once a new calendar day arrives after Day N was attached.
 * - Starts a fresh Week (Day 1) on a new calendar day after Day 7 was completed & attached.
 */
export function normalizeWeekBookState(raw: WeekBookState, now = Date.now()): WeekBookState {
  const today = getTodayKey();
  let savedArchive = raw.savedArchive ?? null;
  if (savedArchive && now >= savedArchive.expiresAt) {
    savedArchive = null;
  }

  let state: WeekBookState = {
    ...raw,
    savedArchive,
    days: Array.isArray(raw.days) && raw.days.length > 0 ? raw.days : [makeEmptyDay(1, today)],
  };

  // If no page is pending attachment and the current day was already completed & attached
  // on an EARLIER calendar date, advance to the next day (or start a fresh week after Day 7).
  const currEntry = state.days.find((d) => d.dayNumber === state.currentDayNumber);
  if (
    state.pendingAttachDay === null &&
    currEntry &&
    currEntry.completed &&
    currEntry.attachedToBook &&
    state.lastCompletedDateKey &&
    state.lastCompletedDateKey !== today
  ) {
    if (state.currentDayNumber >= 7) {
      state = makeFreshWeek(savedArchive);
    } else {
      const nextDayNum = state.currentDayNumber + 1;
      const hasNext = state.days.some((d) => d.dayNumber === nextDayNum);
      state = {
        ...state,
        currentDayNumber: nextDayNum,
        days: hasNext ? state.days : [...state.days, makeEmptyDay(nextDayNum, today)],
      };
    }
  }

  // Ensure current day entry exists
  if (!state.days.some((d) => d.dayNumber === state.currentDayNumber)) {
    state = {
      ...state,
      days: [...state.days, makeEmptyDay(state.currentDayNumber, today)],
    };
  }

  return state;
}

export function loadWeekBookState(): WeekBookState {
  try {
    const raw = localStorage.getItem(WEEK_BOOK_KEY);
    if (!raw) {
      const fresh = makeFreshWeek(null);
      saveWeekBookState(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as WeekBookState;
    const normalized = normalizeWeekBookState(parsed);
    saveWeekBookState(normalized);
    return normalized;
  } catch {
    return makeFreshWeek(null);
  }
}

export function saveWeekBookState(state: WeekBookState): void {
  try {
    localStorage.setItem(WEEK_BOOK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCurrentWeekBookDay(state: WeekBookState): WeekBookDayEntry {
  return (
    state.days.find((d) => d.dayNumber === state.currentDayNumber) ??
    makeEmptyDay(state.currentDayNumber, getTodayKey())
  );
}

/**
 * True when today's 10-word mission is already complete & attached (or complete & pending attach)
 * so the bottom Week Book button should be disabled with the red bookmark badge on its text
 * and show "Wait for Tomorrow" on tap.
 */
export function isWeekBookLockedForToday(state: WeekBookState): boolean {
  const curr = getCurrentWeekBookDay(state);
  return curr.completed;
}

/**
 * Records a newly found word into the current Week Book day immediately.
 * Persists across multiple sessions (e.g., 3 words now + 7 words later).
 */
export function recordWeekBookWord(
  state: WeekBookState,
  word: string,
  weather: WeatherType,
): { nextState: WeekBookState; justCompletedDay: boolean; dayEntry: WeekBookDayEntry } {
  const clean = word.toUpperCase();
  const today = getTodayKey();
  const existing = getCurrentWeekBookDay(state);

  if (existing.completed || existing.words.includes(clean)) {
    return { nextState: state, justCompletedDay: false, dayEntry: existing };
  }

  const nextWords = [...existing.words, clean].slice(0, WEEK_BOOK_DAILY_GOAL);
  const completedNow = nextWords.length >= WEEK_BOOK_DAILY_GOAL;
  const nextHighlights = existing.weatherHighlights.includes(weather)
    ? existing.weatherHighlights
    : [...existing.weatherHighlights, weather];

  const updatedDay: WeekBookDayEntry = {
    ...existing,
    dateKey: existing.dateKey || today,
    words: nextWords,
    completed: completedNow,
    weatherHighlights: nextHighlights,
  };

  const nextDays = state.days.some((d) => d.dayNumber === updatedDay.dayNumber)
    ? state.days.map((d) => (d.dayNumber === updatedDay.dayNumber ? updatedDay : d))
    : [...state.days, updatedDay];

  const nextState: WeekBookState = {
    ...state,
    days: nextDays,
    lastCompletedDateKey: completedNow ? today : state.lastCompletedDateKey,
    pendingAttachDay: completedNow ? updatedDay.dayNumber : state.pendingAttachDay,
  };

  saveWeekBookState(nextState);
  return { nextState, justCompletedDay: completedNow, dayEntry: updatedDay };
}

/**
 * Marks the pending day's page as attached inside the physical Week Book.
 * If Day 7 was just attached, archives the completed 7-day Week Book for 7 days
 * (replacing any previous week's archive) and returns `triggerDay7Finale: true`.
 */
export function attachPendingWeekBookPage(
  state: WeekBookState,
  paletteId: PaletteId,
): { nextState: WeekBookState; triggerDay7Finale: boolean; archive: SavedWeekBookArchive | null } {
  const attachDayNum = state.pendingAttachDay ?? state.currentDayNumber;
  const today = getTodayKey();

  const nextDays = state.days.map((d) =>
    d.dayNumber === attachDayNum ? { ...d, attachedToBook: true } : d,
  );

  let savedArchive = state.savedArchive;
  let triggerDay7Finale = false;

  if (attachDayNum >= 7) {
    const now = Date.now();
    const sortedDays = [...nextDays].sort((a, b) => a.dayNumber - b.dayNumber).slice(0, 7);
    savedArchive = {
      id: `archive-${today}-${now}`,
      createdAt: now,
      expiresAt: now + SEVEN_DAYS_MS,
      weekStartDate: sortedDays[0]?.dateKey ?? today,
      weekEndDate: sortedDays[sortedDays.length - 1]?.dateKey ?? today,
      days: sortedDays,
      paletteId,
    };
    triggerDay7Finale = true;
  }

  const nextState: WeekBookState = {
    ...state,
    days: nextDays,
    lastCompletedDateKey: today,
    pendingAttachDay: null,
    savedArchive,
  };

  saveWeekBookState(nextState);
  return { nextState, triggerDay7Finale, archive: triggerDay7Finale ? savedArchive : null };
}

export function getArchiveDaysRemaining(archive: SavedWeekBookArchive | null, now = Date.now()): number {
  if (!archive) return 0;
  const remainingMs = archive.expiresAt - now;
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

export function getAttachedDaysCount(state: WeekBookState): number {
  return state.days.filter((d) => d.attachedToBook).length;
}

const SAMPLE_DAY_WORDS: string[][] = [
  ['RAIN', 'DROP', 'CLOUD', 'MIST', 'STORM', 'DRIP', 'FLOW', 'BLUE', 'POUR', 'SKY'],
  ['SNOW', 'FROST', 'ICE', 'DRIFT', 'FLAKE', 'COLD', 'STACK', 'WHITE', 'CHILL', 'PEAK'],
  ['WIND', 'GUST', 'BREEZE', 'GALE', 'SWEEP', 'DRAFT', 'BLOW', 'WHIRL', 'AIR', 'SAIL'],
  ['SUN', 'WARM', 'GLOW', 'RAY', 'GOLD', 'LIGHT', 'RISE', 'FLOAT', 'BRIGHT', 'DAWN'],
  ['FORM', 'GRID', 'LINE', 'SHAPE', 'CUBE', 'ARC', 'POINT', 'FRAME', 'CRAFT', 'ART'],
  ['TONE', 'CHIME', 'NOTE', 'BEAT', 'PULSE', 'RING', 'CHORD', 'HUM', 'ECHO', 'SONG'],
  ['BOOK', 'PAGE', 'WORD', 'INK', 'STORY', 'WEEK', 'PRINT', 'FOLIO', 'LEAF', 'BIND'],
];

/** Builds and persists a complete 7-day test archive so the Day 7 finale & Save Book can be tested immediately */
export function createTestDay7Archive(
  state: WeekBookState,
  paletteId: PaletteId,
): { nextState: WeekBookState; archive: SavedWeekBookArchive } {
  const now = Date.now();
  const baseDate = new Date();
  const formatDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const days: WeekBookDayEntry[] = Array.from({ length: 7 }, (_, i) => {
    const dayNum = i + 1;
    const existing = state.days.find((entry) => entry.dayNumber === dayNum);
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() - (6 - i));
    const dateKey = existing?.dateKey || formatDate(d);

    // Keep any real words the player already collected and top up to 10 unique words
    const mergedWords = [...(existing?.words ?? [])];
    for (const sample of SAMPLE_DAY_WORDS[i]) {
      if (mergedWords.length >= WEEK_BOOK_DAILY_GOAL) break;
      if (!mergedWords.includes(sample)) mergedWords.push(sample);
    }

    return {
      dayNumber: dayNum,
      dateKey,
      words: mergedWords.slice(0, WEEK_BOOK_DAILY_GOAL),
      completed: true,
      attachedToBook: true,
      weatherHighlights: existing?.weatherHighlights?.length
        ? existing.weatherHighlights
        : (['rain', 'snow', 'wind', 'sun'] as WeatherType[]),
    };
  });

  const archive: SavedWeekBookArchive = {
    id: `archive-test-${now}`,
    createdAt: now,
    expiresAt: now + SEVEN_DAYS_MS,
    weekStartDate: days[0].dateKey,
    weekEndDate: days[6].dateKey,
    days,
    paletteId,
  };

  const nextState: WeekBookState = {
    ...state,
    savedArchive: archive,
  };

  saveWeekBookState(nextState);
  return { nextState, archive };
}
