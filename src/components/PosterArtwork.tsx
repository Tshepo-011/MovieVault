import { useEffect, useState } from 'react';
import { Film } from 'lucide-react';
import type { MovieCategory } from '../types/movie';
import { isSafeImageUrlOrDataUrl } from '../utils/media';

interface PosterArtworkProps {
  posterUrl: string;
  title: string;
  category: MovieCategory;
  releaseYear: number;
  className?: string;
}

interface PosterTheme {
  bg: string;
  frame: string;
  accent: string;
  ink: string;
}

const POSTER_THEMES: Record<string, PosterTheme> = {
  'svg:comedy-hotel': { bg: '#1E1A16', frame: '#383028', accent: '#E50914', ink: '#F5EFE6' },
  'svg:comedy-cinema': { bg: '#1B1918', frame: '#332E2B', accent: '#D97706', ink: '#FFFFFF' },
  'svg:action-convoy': { bg: '#16191D', frame: '#2C323B', accent: '#E50914', ink: '#F4F4F5' },
  'svg:thriller-tape': { bg: '#141716', frame: '#292F2D', accent: '#E50914', ink: '#EDEDED' },
  'svg:scifi-helios': { bg: '#11151C', frame: '#232B3A', accent: '#E50914', ink: '#F8FAFC' },
  'svg:drama-harbor': { bg: '#171A1C', frame: '#2B3136', accent: '#94A3B8', ink: '#F1F5F9' },
  'svg:horror-bell': { bg: '#181213', frame: '#332325', accent: '#E50914', ink: '#F5F5F4' },
  'svg:romance-train': { bg: '#1A1618', frame: '#362B30', accent: '#E50914', ink: '#FAF5F5' },
};

function getTheme(key: string): PosterTheme {
  return (
    POSTER_THEMES[key] ?? {
      bg: '#181818',
      frame: '#2E2E2E',
      accent: '#E50914',
      ink: '#FFFFFF',
    }
  );
}

export function PosterArtwork({
  posterUrl,
  title,
  category,
  releaseYear,
  className = '',
}: PosterArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [posterUrl]);

  const showSvg =
    !posterUrl ||
    posterUrl.startsWith('svg:') ||
    failed ||
    !isSafeImageUrlOrDataUrl(posterUrl);

  if (!showSvg) {
    return (
      <img
        src={posterUrl}
        alt={`${title} (${releaseYear}) film poster`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const theme = getTheme(posterUrl);

  return (
    <div
      className={`w-full h-full flex flex-col justify-between p-4 select-none ${className}`}
      style={{ backgroundColor: theme.bg }}
      aria-label={`${title} (${releaseYear}) poster artwork`}
    >
      <div className="flex items-center justify-between text-[11px] font-mono tracking-wider text-[#BDBDBD] tabular-nums">
        <span>{category.toUpperCase()}</span>
        <span>{releaseYear}</span>
      </div>

      {/* Bespoke geometric theatrical motif using strictly solid SVG fills */}
      <div className="my-auto flex items-center justify-center py-4">
        <svg
          viewBox="0 0 160 160"
          className="w-28 h-28"
          aria-hidden="true"
        >
          <rect x="8" y="8" width="144" height="144" fill="none" stroke={theme.frame} strokeWidth="2" />
          {posterUrl === 'svg:comedy-hotel' && (
            <>
              <rect x="36" y="42" width="88" height="76" fill={theme.frame} />
              <rect x="48" y="54" width="18" height="22" fill={theme.bg} />
              <rect x="94" y="54" width="18" height="22" fill={theme.bg} />
              <rect x="68" y="84" width="24" height="34" fill={theme.accent} />
              <circle cx="80" cy="30" r="6" fill={theme.accent} />
            </>
          )}
          {posterUrl === 'svg:comedy-cinema' && (
            <>
              <circle cx="56" cy="58" r="22" fill={theme.frame} />
              <circle cx="104" cy="58" r="22" fill={theme.frame} />
              <circle cx="56" cy="58" r="7" fill={theme.bg} />
              <circle cx="104" cy="58" r="7" fill={theme.bg} />
              <rect x="38" y="86" width="84" height="36" fill={theme.accent} />
              <rect x="48" y="96" width="64" height="16" fill={theme.bg} />
            </>
          )}
          {posterUrl === 'svg:action-convoy' && (
            <>
              <polygon points="24,116 64,44 96,44 136,116" fill={theme.frame} />
              <polygon points="56,116 74,56 86,56 104,116" fill={theme.bg} />
              <rect x="77" y="64" width="6" height="44" fill={theme.accent} />
            </>
          )}
          {posterUrl === 'svg:thriller-tape' && (
            <>
              <rect x="26" y="46" width="108" height="68" fill={theme.frame} />
              <circle cx="56" cy="80" r="18" fill={theme.bg} />
              <circle cx="104" cy="80" r="18" fill={theme.bg} />
              <circle cx="56" cy="80" r="6" fill={theme.accent} />
              <circle cx="104" cy="80" r="6" fill={theme.accent} />
            </>
          )}
          {posterUrl === 'svg:scifi-helios' && (
            <>
              <circle cx="80" cy="80" r="42" fill="none" stroke={theme.frame} strokeWidth="6" />
              <circle cx="80" cy="80" r="18" fill={theme.accent} />
              <line x1="20" y1="80" x2="140" y2="80" stroke={theme.ink} strokeWidth="2" />
            </>
          )}
          {posterUrl === 'svg:drama-harbor' && (
            <>
              <rect x="24" y="96" width="112" height="10" fill={theme.frame} />
              <rect x="24" y="114" width="112" height="6" fill={theme.frame} />
              <polygon points="52,96 80,36 108,96" fill={theme.frame} />
              <rect x="78" y="32" width="4" height="64" fill={theme.accent} />
            </>
          )}
          {posterUrl === 'svg:horror-bell' && (
            <>
              <path d="M52 104 L62 46 L98 46 L108 104 Z" fill={theme.frame} />
              <rect x="44" y="104" width="72" height="10" fill={theme.frame} />
              <circle cx="80" cy="122" r="7" fill={theme.accent} />
            </>
          )}
          {posterUrl === 'svg:romance-train' && (
            <>
              <rect x="36" y="40" width="88" height="58" fill={theme.frame} />
              <rect x="46" y="50" width="30" height="32" fill={theme.bg} />
              <rect x="84" y="50" width="30" height="32" fill={theme.bg} />
              <circle cx="80" cy="116" r="8" fill={theme.accent} />
            </>
          )}
          {!POSTER_THEMES[posterUrl] && (
            <>
              <circle cx="80" cy="80" r="34" fill={theme.frame} />
              <polygon points="70,64 102,80 70,96" fill={theme.accent} />
            </>
          )}
        </svg>
      </div>

      <div className="border-t border-[#2E2E2E] pt-3 flex items-end justify-between gap-2">
        <span
          className="font-display text-lg font-bold leading-tight tracking-wide uppercase truncate"
          style={{ color: theme.ink }}
        >
          {title}
        </span>
        <Film className="w-4 h-4 shrink-0 text-[#BDBDBD]" aria-hidden="true" />
      </div>
    </div>
  );
}
