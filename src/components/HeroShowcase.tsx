import { useState } from 'react';
import { Bookmark, Check, ChevronLeft, ChevronRight, Info, Play } from 'lucide-react';
import type { Movie } from '../types/movie';
import { formatDuration } from '../utils/media';
import { PosterArtwork } from './PosterArtwork';

interface HeroShowcaseProps {
  featuredMovies: Movie[];
  watchlistIds: Set<string>;
  onPlay: (movie: Movie) => void;
  onSelect: (movie: Movie) => void;
  onToggleWatchlist: (movie: Movie) => void;
}

export function HeroShowcase({
  featuredMovies,
  watchlistIds,
  onPlay,
  onSelect,
  onToggleWatchlist,
}: HeroShowcaseProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  if (featuredMovies.length === 0) return null;

  const safeIndex = activeIndex % featuredMovies.length;
  const movie = featuredMovies[safeIndex];
  const inWatchlist = watchlistIds.has(movie.id);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + featuredMovies.length) % featuredMovies.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % featuredMovies.length);
  };

  return (
    <section
      className="bg-[#080808] border-b border-[#1E1E1E]"
      aria-label="Featured Premiere"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Column: Solid Typography & Primary Actions */}
          <div className="lg:col-span-5 bg-[#151515] border border-[#262626] rounded-xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-mono uppercase tracking-widest text-[#E50914]">
                  Featured Premiere
                </span>
                {featuredMovies.length > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-[#BDBDBD] tabular-nums">
                      {String(safeIndex + 1).padStart(2, '0')} /{' '}
                      {String(featuredMovies.length).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={handlePrev}
                      className="p-1.5 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] border border-[#333333] rounded-md cursor-pointer transition-colors"
                      aria-label="Previous featured film"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="p-1.5 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] border border-[#333333] rounded-md cursor-pointer transition-colors"
                      aria-label="Next featured film"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <h1 className="mt-4 font-display text-4xl sm:text-5xl xl:text-6xl font-bold text-[#FFFFFF] tracking-tight leading-[0.95]">
                {movie.title}
              </h1>

              {/* Unboxed Metadata Strip */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-[#BDBDBD] tabular-nums">
                <span>{movie.releaseYear}</span>
                <span aria-hidden="true">·</span>
                <span>{movie.category}</span>
                <span aria-hidden="true">·</span>
                <span>{movie.maturityRating}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(movie.durationMinutes)}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#FFFFFF] font-semibold">
                  {movie.rating.toFixed(1)}
                </span>
              </div>

              <p className="mt-5 text-sm sm:text-base text-[#BDBDBD] leading-relaxed line-clamp-4">
                {movie.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onPlay(movie)}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Watch Now
              </button>

              <button
                type="button"
                onClick={() => onSelect(movie)}
                className="inline-flex items-center gap-2 px-4 py-3 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] text-sm font-semibold rounded-lg border border-[#333333] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Info className="w-4 h-4" />
                More Info
              </button>

              <button
                type="button"
                onClick={() => onToggleWatchlist(movie)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  inWatchlist
                    ? 'bg-[#202020] text-[#FFFFFF] border-[#E50914]'
                    : 'bg-[#080808] hover:bg-[#202020] text-[#BDBDBD] hover:text-[#FFFFFF] border-[#2C2C2C]'
                }`}
                aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
              >
                {inWatchlist ? (
                  <>
                    <Check className="w-4 h-4 text-[#E50914]" />
                    Saved
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" />
                    Watchlist
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Column: Widescreen 16:9 Cinema Still */}
          <div className="lg:col-span-7">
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
              className="w-full h-full min-h-[260px] sm:min-h-[360px] aspect-video lg:aspect-auto bg-[#151515] border border-[#262626] rounded-xl overflow-hidden cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#E50914]"
              aria-label={`Open ${movie.title} details`}
            >
              {movie.backdropUrl && !movie.backdropUrl.startsWith('svg:') ? (
                <img
                  src={movie.backdropUrl}
                  alt={`${movie.title} cinema still`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              ) : (
                <PosterArtwork
                  posterUrl={movie.posterUrl}
                  title={movie.title}
                  category={movie.category}
                  releaseYear={movie.releaseYear}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
