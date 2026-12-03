import { Info, Play } from 'lucide-react';
import type { Movie } from '../types/movie';
import { PosterArtwork } from './PosterArtwork';

interface MovieCardProps {
  movie: Movie;
  inWatchlist?: boolean;
  progressPercent?: number;
  onSelect: (movie: Movie) => void;
  onPlay: (movie: Movie) => void;
  onToggleWatchlist?: (movie: Movie) => void;
}

export function MovieCard({
  movie,
  progressPercent,
  onSelect,
  onPlay,
}: MovieCardProps) {
  const hasProgress =
    typeof progressPercent === 'number' &&
    Number.isFinite(progressPercent) &&
    progressPercent > 0;
  const clampedProgress = hasProgress
    ? Math.min(100, Math.max(1, Math.round(progressPercent)))
    : 0;
  const isCompleted = clampedProgress >= 95;
  const watchLabel = hasProgress
    ? isCompleted
      ? 'Watch Again'
      : 'Resume'
    : 'Watch';

  return (
    <article className="group bg-[#202020] border border-[#2B2B2B] hover:border-[#444444] focus-within:border-[#E50914] focus-within:scale-[1.02] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 shadow-lg">
      {/* Poster Image Slot (3:4 ratio) */}
      <div
        onClick={() => onSelect(movie)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(movie);
          }
        }}
        className="relative aspect-[3/4] w-full bg-[#151515] overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E50914]"
        aria-label={`View details for ${movie.title}`}
      >
        <PosterArtwork
          posterUrl={movie.posterUrl}
          title={movie.title}
          category={movie.category}
          releaseYear={movie.releaseYear}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Visual Watch Progress Bar Overlay (Pinned to Bottom of Poster) */}
        {hasProgress && (
          <div className="absolute inset-x-0 bottom-0 z-10 bg-[#080808]/90 border-t border-[#262626] px-3 py-2 pointer-events-none">
            <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
              <span className="font-semibold text-[#FFFFFF]">
                {isCompleted ? 'Watched' : 'In Progress'}
              </span>
              <span className="font-mono font-semibold text-[#BDBDBD] tabular-nums">
                {clampedProgress}%
              </span>
            </div>
            <div
              className="w-full h-1.5 bg-[#2A2A2A] rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={clampedProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${movie.title} watch progress: ${clampedProgress}%`}
            >
              <div
                className="h-full bg-[#E50914] transition-all duration-300"
                style={{ width: `${Math.max(4, clampedProgress)}%` }}
              />
            </div>
          </div>
        )}

        {/* Subtle solid hover play button */}
        <div className="absolute inset-0 z-20 bg-[#080808]/60 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
          <span className="inline-flex items-center gap-2 px-4 py-2 bg-[#E50914] text-[#FFFFFF] text-xs font-semibold rounded-lg">
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            {hasProgress && !isCompleted ? 'Resume Film' : 'Watch Film'}
          </span>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
        <div>
          <h3
            onClick={() => onSelect(movie)}
            className="text-base font-semibold text-[#FFFFFF] leading-snug truncate cursor-pointer hover:text-[#E50914] transition-colors"
          >
            {movie.title}
          </h3>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#BDBDBD] tabular-nums truncate">
            <span>{movie.releaseYear}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#FFFFFF] font-medium">{movie.rating.toFixed(1)}</span>
          </div>
        </div>

        {/* Clean Action Row */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onPlay(movie)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[36px]"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            {watchLabel}
          </button>

          <button
            type="button"
            onClick={() => onSelect(movie)}
            className="p-2 bg-[#151515] hover:bg-[#2A2A2A] text-[#BDBDBD] hover:text-[#FFFFFF] border border-[#2F2F2F] rounded-lg transition-colors cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
            aria-label={`Details for ${movie.title}`}
            title="Movie Details"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
