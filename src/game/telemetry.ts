import { registerPlugin } from '@capacitor/core';
import type { FirebaseAnalyticsPlugin } from '@capacitor-firebase/analytics';
import type { FirebaseCrashlyticsPlugin, StackFrame } from '@capacitor-firebase/crashlytics';
import { isNativeApp } from './native';
import type { GameMode, PaletteId, WeatherType } from './types';

// Registered here because the packages' own entry points pull the Firebase web SDK into the bundle
const FirebaseAnalytics = registerPlugin<FirebaseAnalyticsPlugin>('FirebaseAnalytics');
const FirebaseCrashlytics = registerPlugin<FirebaseCrashlyticsPlugin>('FirebaseCrashlytics');

interface GameEvents {
  round_start: { mode: GameMode; weather: WeatherType };
  /** Analytics has no boolean parameters, so is_new_best is 1 or 0 */
  round_end: { mode: GameMode; score: number; words: number; best_combo: number; is_new_best: 0 | 1 };
  theme_unlocked: { theme: PaletteId };
  theme_selected: { theme: PaletteId };
  weekbook_day_done: { day: number };
  weekbook_finished: Record<string, never>;
}

// A build without google-services.json rejects every call; the game must play on
const warnNotSent = (err: unknown) => console.warn('Firebase call failed:', err);

export function trackEvent<K extends keyof GameEvents>(name: K, params: GameEvents[K]): void {
  if (!isNativeApp) return;
  FirebaseAnalytics.logEvent({ name, params }).catch(warnNotSent);
}

/** Reads "at fn (file:line:col)" and "at file:line:col" lines, the format of Android's WebView */
export function parseStack(stack: string): StackFrame[] {
  return stack.split('\n').flatMap((line) => {
    const match = /^\s*at (?:(.+?) \()?(\S+?):(\d+):\d+\)?$/.exec(line);
    return match
      ? [{ functionName: match[1] ?? 'anonymous', fileName: match[2], lineNumber: Number(match[3]) }]
      : [];
  });
}

function reportError(error: unknown): void {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const stacktrace = parseStack((error instanceof Error && error.stack) || '');
  FirebaseCrashlytics.recordException({
    message,
    ...(stacktrace.length > 0 && { stacktrace }),
  }).catch(warnNotSent);
}

/** Crashlytics sees native crashes by itself; JavaScript errors in the WebView must be handed to it */
export function startErrorReporting(): void {
  if (!isNativeApp) return;
  window.addEventListener('error', (e) => reportError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
