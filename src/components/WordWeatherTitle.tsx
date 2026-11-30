import type { CSSProperties } from 'react';
import type { BauhausPalette, WeatherType } from '../game/types';

interface WordWeatherTitleProps {
  weather: WeatherType;
  palette: BauhausPalette;
  className?: string;
}

const LINE_ONE = ['W', 'O', 'R', 'D'];
const LINE_TWO = ['W', 'E', 'A', 'T', 'H', 'E', 'R'];

const ANIM_CLASS_BY_WEATHER: Record<WeatherType, string> = {
  rain: 'title-letter-rain',
  snow: 'title-letter-snow',
  wind: 'title-letter-wind',
  sun: 'title-letter-sun',
};

const BASE_IDLE_DELAY_MS: Record<WeatherType, number> = {
  rain: 440,
  snow: 640,
  wind: 480,
  sun: 540,
};

/** Weather-reactive Bauhaus kinetic typography lockup for "WORD WEATHER" */
export function WordWeatherTitle({ weather, palette, className = '' }: WordWeatherTitleProps) {
  const animClass = ANIM_CLASS_BY_WEATHER[weather];
  const baseIdle = BASE_IDLE_DELAY_MS[weather];

  const wordLineStyle: CSSProperties = {
    color: palette.ink,
    textShadow:
      weather === 'snow'
        ? `0 -2px 0 ${palette.card}`
        : weather === 'wind'
          ? `2px 0 0 ${palette.red}33`
          : weather === 'sun'
            ? `2px 2px 0 ${palette.yellow}`
            : `0 2px 0 ${palette.blue}2E`,
    transition: 'color 220ms ease, text-shadow 220ms ease',
  };

  const weatherLineStyle: CSSProperties = {
    color:
      weather === 'wind'
        ? palette.red
        : weather === 'sun'
          ? palette.yellow
          : palette.blue,
    WebkitTextStroke: weather === 'sun' ? `1.4px ${palette.ink}` : undefined,
    paintOrder: weather === 'sun' ? 'stroke fill' : undefined,
    textShadow:
      weather === 'rain'
        ? `0 2.5px 0 ${palette.ink}22`
        : weather === 'snow'
          ? `0 -2px 0 ${palette.card}, 2px 2px 0 ${palette.ink}28`
          : weather === 'wind'
            ? `-3px 1.5px 0 ${palette.ink}22`
            : `2.5px 2.5px 0 ${palette.ink}`,
    transition: 'color 220ms ease, text-shadow 220ms ease',
  };

  return (
    <div
      key={weather}
      aria-label="Word Weather"
      className={`text-center leading-[0.88] select-none shrink-0 ${className}`}
    >
      <h1
        className="font-display font-black tracking-tight text-4xl sm:text-5xl uppercase flex items-center justify-center"
        style={wordLineStyle}
      >
        {LINE_ONE.map((char, idx) => {
          const stagger = idx * 42;
          return (
            <span
              key={`w1-${idx}`}
              aria-hidden="true"
              className={`inline-block will-change-transform ${animClass}`}
              style={{
                animationDelay: `${stagger}ms, ${baseIdle + idx * 85}ms`,
              }}
            >
              {char}
            </span>
          );
        })}
      </h1>

      <div
        className="font-display font-black tracking-tight text-4xl sm:text-5xl uppercase flex items-center justify-center"
        style={weatherLineStyle}
      >
        {LINE_TWO.map((char, idx) => {
          const stagger = 70 + idx * 36;
          return (
            <span
              key={`w2-${idx}`}
              aria-hidden="true"
              className={`inline-block will-change-transform ${animClass}`}
              style={{
                animationDelay: `${stagger}ms, ${baseIdle + 110 + idx * 75}ms`,
              }}
            >
              {char}
            </span>
          );
        })}
      </div>
    </div>
  );
}
