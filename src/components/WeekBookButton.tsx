import { useState } from 'react';
import { audioEngine } from '../game/audioEngine';
import type { BauhausPalette, WeatherType } from '../game/types';

interface WeekBookButtonProps {
  weather: WeatherType;
  palette: BauhausPalette;
  highlightReady?: boolean;
  completedDaysCount?: number;
  onPress?: () => void;
}

const PENDULUM_CLASS_BY_WEATHER: Record<WeatherType, string> = {
  rain: 'weekbook-pendulum-rain',
  snow: 'weekbook-pendulum-snow',
  wind: 'weekbook-pendulum-wind',
  sun: 'weekbook-pendulum-sun',
};

/**
 * Pure visual Bauhaus Minimalist hardcover book hanging by a braided rope
 * directly beneath the Lobby WORD WEATHER title (no text label).
 * Styled as both a tactile Bauhaus book and clickable button, reacting physically
 * and visually whenever the weather changes.
 */
export function WeekBookButton({
  weather,
  palette,
  highlightReady = false,
  completedDaysCount = 0,
  onPress,
}: WeekBookButtonProps) {
  const [tapPulse, setTapPulse] = useState(0);

  // Monday = 0 .. Sunday = 6 fallback when no attached pages yet
  const todayIdx = (new Date().getDay() + 6) % 7;

  const spineColor =
    weather === 'rain'
      ? palette.blue
      : weather === 'snow'
        ? palette.paper
        : weather === 'wind'
          ? palette.red
          : palette.yellow;

  const coverBg =
    weather === 'snow'
      ? '#FFFFFF'
      : weather === 'sun'
        ? palette.card
        : palette.paper;

  const accentColor =
    weather === 'rain'
      ? palette.blue
      : weather === 'wind'
        ? palette.red
        : weather === 'sun'
          ? palette.yellow
          : palette.ink;

  const ribbonColor =
    weather === 'wind'
      ? palette.yellow
      : weather === 'sun'
        ? palette.red
        : weather === 'snow'
          ? palette.blue
          : palette.red;

  const handleClick = () => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    setTapPulse((n) => n + 1);
    onPress?.();
  };

  return (
    <div className="relative flex flex-col items-center select-none z-20 -mt-0.5">
      {/* Top Rope Anchor Pin attached directly beneath WORD WEATHER */}
      <div
        aria-hidden="true"
        className="w-2.5 h-2.5 rounded-full border-[2.5px] z-20"
        style={{
          borderColor: palette.ink,
          backgroundColor: highlightReady ? palette.red : palette.yellow,
        }}
      />

      {/* Pendulum Wrapper: pivots right at the top rope knot when weather changes */}
      <div
        key={weather}
        className={`relative flex flex-col items-center will-change-transform ${PENDULUM_CLASS_BY_WEATHER[weather]}`}
      >
        {/* Braided Bauhaus Hanging Rope + Brass Ring Clasp */}
        <svg
          aria-hidden="true"
          viewBox="0 0 28 22"
          className="w-7 h-[18px] -mt-1 -mb-1 shrink-0 overflow-visible pointer-events-none"
        >
          <line x1="14" y1="0" x2="14" y2="15" stroke={palette.ink} strokeWidth="3.2" strokeLinecap="square" />
          <line x1="11.5" y1="4.5" x2="16.5" y2="7" stroke={palette.yellow} strokeWidth="1.7" />
          <line x1="11.5" y1="9" x2="16.5" y2="11.5" stroke={palette.yellow} strokeWidth="1.7" />
          <circle cx="14" cy="17.5" r="3.8" fill={palette.paper} stroke={palette.ink} strokeWidth="2.4" />
        </svg>

        {/* Tap Physics Feedback Layer */}
        <div key={tapPulse} className={`relative ${tapPulse > 0 ? 'weekbook-tap-swing' : ''}`}>
          {/* Indicator Cue when a Completed Day Page is Ready to Attach */}
          {highlightReady && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-[98px] sm:-right-[106px] top-1/2 -translate-y-1/2 flex items-center gap-1 animate-bounce z-30"
            >
              <span className="font-display font-black text-sm" style={{ color: palette.red }}>
                ◀
              </span>
              <span
                className="px-1.5 py-0.5 border-[2px] font-display font-black text-[11px] uppercase tracking-wider whitespace-nowrap"
                style={{
                  borderColor: palette.ink,
                  backgroundColor: palette.yellow,
                  color: palette.ink,
                  boxShadow: `2px 2px 0px ${palette.ink}`,
                }}
              >
                Tap Book
              </span>
            </div>
          )}
          {/* WEATHER-REACTIVE ART EFFECTS AROUND THE HANGING BOOK */}
          {weather === 'sun' && (
            <svg
              aria-hidden="true"
              viewBox="0 0 156 84"
              className="pointer-events-none absolute -inset-x-6 -top-3.5 w-[calc(100%+48px)] h-20 overflow-visible -z-10"
            >
              <g stroke={palette.yellow} strokeWidth="3.2" strokeLinecap="square" strokeOpacity="0.92">
                <line x1="78" y1="2" x2="78" y2="12" />
                <line x1="14" y1="18" x2="26" y2="25" />
                <line x1="142" y1="18" x2="130" y2="25" />
                <line x1="6" y1="45" x2="18" y2="45" />
                <line x1="150" y1="45" x2="138" y2="45" />
                <line x1="18" y1="70" x2="29" y2="63" />
                <line x1="138" y1="70" x2="127" y2="63" />
              </g>
            </svg>
          )}

          {weather === 'rain' && (
            <svg
              aria-hidden="true"
              viewBox="0 0 156 76"
              className="pointer-events-none absolute -inset-x-6 -top-2.5 w-[calc(100%+48px)] h-[72px] overflow-visible z-20"
            >
              <g stroke={palette.blue} strokeWidth="2.5" strokeLinecap="square">
                <line x1="14" y1="8" x2="14" y2="24" className="weekbook-drop" />
                <line x1="142" y1="10" x2="142" y2="26" className="weekbook-drop" style={{ animationDelay: '300ms' }} />
                <line x1="22" y1="30" x2="22" y2="44" className="weekbook-drop" style={{ animationDelay: '560ms' }} />
                <line x1="132" y1="32" x2="132" y2="46" className="weekbook-drop" style={{ animationDelay: '160ms' }} />
              </g>
              <g stroke={palette.blue} strokeWidth="2.1" strokeLinecap="square" fill="none">
                <polyline points="46,10 50,5 54,10" />
                <polyline points="104,10 108,5 112,10" />
              </g>
            </svg>
          )}

          {weather === 'snow' && (
            <svg
              aria-hidden="true"
              viewBox="0 0 156 76"
              className="pointer-events-none absolute -inset-x-6 -top-2 w-[calc(100%+48px)] h-[72px] overflow-visible z-20"
            >
              <g className="weekbook-flake" style={{ transformOrigin: '16px 26px' }} stroke={palette.blue} strokeWidth="2">
                <line x1="16" y1="20" x2="16" y2="32" />
                <line x1="10.5" y1="23" x2="21.5" y2="29" />
                <line x1="21.5" y1="23" x2="10.5" y2="29" />
              </g>
              <g
                className="weekbook-flake"
                style={{ transformOrigin: '140px 38px', animationDelay: '900ms' }}
                stroke={palette.blue}
                strokeWidth="2"
              >
                <line x1="140" y1="32" x2="140" y2="44" />
                <line x1="134.5" y1="35" x2="145.5" y2="41" />
                <line x1="145.5" y1="35" x2="134.5" y2="41" />
              </g>
              {/* Crisp Bauhaus snow cap settled along the top edge of the book */}
              <path
                d="M32 10 H62 L67 13.5 H90 L95 10 H124 V14.5 H32 Z"
                fill="#FFFFFF"
                stroke={palette.ink}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {weather === 'wind' && (
            <svg
              aria-hidden="true"
              viewBox="0 0 168 78"
              className="pointer-events-none absolute -inset-x-7 -top-2 w-[calc(100%+56px)] h-[74px] overflow-visible z-20"
            >
              <g
                stroke={palette.red}
                strokeWidth="2.4"
                strokeDasharray="7 5"
                strokeLinecap="square"
                className="animate-dash"
              >
                <line x1="4" y1="18" x2="44" y2="10" />
                <line x1="124" y1="48" x2="164" y2="38" />
                <line x1="8" y1="54" x2="42" y2="47" />
              </g>
            </svg>
          )}

          {/* PURE ICONIC BAUHAUS HARDCOVER BOOK BUTTON (No Text) */}
          <button
            type="button"
            onClick={handleClick}
            aria-label={highlightReady ? 'Tap hanging book to attach completed page' : 'Open hanging book'}
            className="bauhaus-btn group relative flex flex-col w-[96px] sm:w-[106px] cursor-pointer focus-visible:outline-none"
            style={{
              backgroundColor: coverBg,
              color: palette.ink,
              borderColor: highlightReady ? palette.red : palette.ink,
              boxShadow: highlightReady ? `0 0 0 3px ${palette.yellow}, 4px 4px 0px ${palette.ink}` : undefined,
            }}
          >
            {/* Hardcover Body: Bound Spine + Geometric Front Cover */}
            <div className="flex w-full items-stretch h-[42px] sm:h-[46px]">
              {/* Left Bound Spine with Bauhaus Binding Ribs */}
              <div
                className="w-[18px] sm:w-5 shrink-0 border-r-[2.5px] flex flex-col items-center justify-between py-1.5 transition-colors duration-200"
                style={{
                  backgroundColor: spineColor,
                  borderColor: palette.ink,
                }}
              >
                <span className="w-2.5 h-[2px]" style={{ backgroundColor: palette.ink }} />
                <span
                  className="w-1.5 h-1.5 rounded-full border-[1.5px]"
                  style={{ borderColor: palette.ink, backgroundColor: palette.card }}
                />
                <span className="w-2.5 h-[2px]" style={{ backgroundColor: palette.ink }} />
              </div>

              {/* Front Cover: Pure Bauhaus Geometric Composition (No Text) */}
              <div className="flex-1 px-2 py-1.5 flex flex-col justify-between min-w-0">
                {/* Top Geometric Emblem Row: Circle + Horizontal Folio Line + Corner Square */}
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-3.5 rounded-full border-[2px] shrink-0 transition-colors duration-200"
                    style={{
                      borderColor: palette.ink,
                      backgroundColor:
                        weather === 'rain'
                          ? palette.blue
                          : weather === 'wind'
                            ? palette.red
                            : palette.yellow,
                    }}
                  />
                  <span
                    aria-hidden="true"
                    className="flex-1 h-[2.5px]"
                    style={{ backgroundColor: palette.ink }}
                  />
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 border-[2px] shrink-0 transition-colors duration-200"
                    style={{
                      borderColor: palette.ink,
                      backgroundColor: weather === 'sun' ? palette.red : accentColor,
                    }}
                  />
                </div>

                {/* Bottom 7-Day Architectural Micro-Grid */}
                <div className="grid grid-cols-7 gap-[2px] w-full" aria-hidden="true">
                  {Array.from({ length: 7 }).map((_, dayIdx) => {
                    const isFilled =
                      completedDaysCount > 0 ? dayIdx < completedDaysCount : dayIdx === todayIdx;
                    return (
                      <span
                        key={dayIdx}
                        className="h-[6px] border-[1.3px] transition-colors duration-200"
                        style={{
                          borderColor: palette.ink,
                          backgroundColor: isFilled
                            ? completedDaysCount > 0
                              ? palette.red
                              : accentColor
                            : palette.paper,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Visible Stacked Book Pages Edge */}
            <div
              aria-hidden="true"
              className="w-full h-[6px] border-t-[2.5px] flex flex-col justify-evenly px-1"
              style={{
                borderColor: palette.ink,
                backgroundColor: palette.card,
              }}
            >
              <div className="w-full h-[1px] opacity-40" style={{ backgroundColor: palette.ink }} />
              <div className="w-full h-[1px] opacity-30" style={{ backgroundColor: palette.ink }} />
            </div>

            {/* Dangling Bauhaus Ribbon Bookmark */}
            <svg
              aria-hidden="true"
              viewBox="0 0 12 14"
              className="pointer-events-none absolute -bottom-[12px] right-2.5 w-3 h-3.5 overflow-visible transition-transform duration-300"
              style={{
                transformOrigin: '50% 0%',
                transform:
                  weather === 'wind'
                    ? 'rotate(-24deg) translateX(2px)'
                    : weather === 'sun'
                      ? 'rotate(4deg)'
                      : 'rotate(0deg)',
              }}
            >
              <polygon
                points="1,0 11,0 11,12 6,8.5 1,12"
                fill={ribbonColor}
                stroke={palette.ink}
                strokeWidth="1.9"
                strokeLinejoin="miter"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
