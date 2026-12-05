import type { User } from 'firebase/auth';
import { Trash2 } from 'lucide-react';
import type { Movie, WatchHistoryEntry, WatchlistEntry } from '../types/movie';
import { formatTimecode } from '../utils/media';
import { NativeBannerAd, ResponsiveLeaderboardAd } from './AdSlot';
import { MovieCard } from './MovieCard';

interface MyListViewProps {
  user: User | null;
  movies: Movie[];
  watchlist: WatchlistEntry[];
  history: WatchHistoryEntry[];
  watchlistIds: Set<string>;
  onOpenAuth: () => void;
  onBrowse: () => void;
  onSelectMovie: (movie: Movie) => void;
  onPlayMovie: (movie: Movie, resumeSeconds?: number) => void;
  onToggleWatchlist: (movie: Movie) => void;
  onClearHistoryItem: (movieId: string) => void;
  showAds?: boolean;
}

export function MyListView({
  user,
  movies,
  watchlist,
  history,
  watchlistIds,
  onOpenAuth,
  onBrowse,
  onSelectMovie,
  onPlayMovie,
  onToggleWatchlist,
  onClearHistoryItem,
  showAds = true,
}: MyListViewProps) {
  if (!user) {
    return (
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-16">
        <div className="max-w-xl mx-auto bg-[#151515] border border-[#2A2A2A] rounded-xl p-8 text-center">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#FFFFFF]">
            Your Personal Library
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#BDBDBD] leading-relaxed">
            Sign in to save films to your watchlist and pick up recently watched movies right where you left off.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-6 py-3 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Sign In or Register
            </button>
            <button
              type="button"
              onClick={onBrowse}
              className="px-5 py-3 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] text-sm font-semibold rounded-lg border border-[#333333] transition-colors cursor-pointer"
            >
              Browse Catalog
            </button>
          </div>
        </div>
        {showAds && <ResponsiveLeaderboardAd desktopVariant="468x60" className="mt-10" />}
      </section>
    );
  }

  const movieMap = new Map(movies.map((m) => [m.id, m]));

  const resolveMovieFromEntry = (entry: {
    movieId: string;
    title: string;
    category: Movie['category'];
    releaseYear: number;
    rating: number;
    posterUrl: string;
  }): Movie => {
    const existing = movieMap.get(entry.movieId);
    if (existing) return existing;
    return {
      id: entry.movieId,
      title: entry.title,
      description: 'Saved catalog title.',
      category: entry.category,
      releaseYear: entry.releaseYear,
      rating: entry.rating,
      maturityRating: 'PG-13',
      durationMinutes: 120,
      director: 'Featured Director',
      cast: [],
      posterUrl: entry.posterUrl,
      backdropUrl: entry.posterUrl,
      videoType: 'mp4',
      videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      trailerType: 'mp4',
      trailerUrl: '',
      featured: false,
      isPublished: true,
    };
  };

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 flex flex-col gap-14">
      {/* Watchlist Section */}
      <div>
        <div className="flex items-end justify-between gap-4 border-b border-[#222222] pb-4 mb-6">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#FFFFFF]">
              My Watchlist
            </h1>
            <p className="mt-1 text-sm text-[#BDBDBD] tabular-nums">
              {watchlist.length} {watchlist.length === 1 ? 'film' : 'films'} saved
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowse}
            className="px-4 py-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] text-xs font-semibold rounded-lg border border-[#333333] transition-colors cursor-pointer whitespace-nowrap"
          >
            Explore More
          </button>
        </div>

        {watchlist.length === 0 ? (
          <div className="bg-[#151515] border border-[#262626] rounded-xl p-8 text-center">
            <p className="text-base font-medium text-[#FFFFFF]">Your watchlist is empty</p>
            <p className="mt-1.5 text-sm text-[#BDBDBD]">
              Click the bookmark button on any film to save it for later viewing.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {watchlist.map((entry) => {
              const movie = resolveMovieFromEntry(entry);
              const hist = history.find((h) => h.movieId === movie.id);
              const pct =
                hist && hist.progressSeconds > 0
                  ? Math.min(
                      100,
                      Math.max(
                        1,
                        (hist.progressSeconds /
                          (hist.durationSeconds > 0
                            ? hist.durationSeconds
                            : movie.durationMinutes * 60)) *
                          100
                      )
                    )
                  : undefined;
              return (
                <MovieCard
                  key={entry.movieId}
                  movie={movie}
                  inWatchlist={watchlistIds.has(movie.id)}
                  progressPercent={pct}
                  onSelect={onSelectMovie}
                  onPlay={(m) => onPlayMovie(m, hist?.progressSeconds)}
                  onToggleWatchlist={onToggleWatchlist}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Recently Watched Section */}
      <div>
        <div className="flex items-end justify-between gap-4 border-b border-[#222222] pb-4 mb-6">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#FFFFFF]">
              Recently Watched
            </h2>
            <p className="mt-1 text-sm text-[#BDBDBD] tabular-nums">
              {history.length} {history.length === 1 ? 'title' : 'titles'} in your viewing history
            </p>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="bg-[#151515] border border-[#262626] rounded-xl p-8 text-center">
            <p className="text-base font-medium text-[#FFFFFF]">No viewing history yet</p>
            <p className="mt-1.5 text-sm text-[#BDBDBD]">
              Start streaming any film and your resume progress will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {history.map((entry) => {
              const movie = resolveMovieFromEntry(entry);
              const pct =
                entry.durationSeconds > 0
                  ? Math.round((entry.progressSeconds / entry.durationSeconds) * 100)
                  : 0;
              return (
                <div key={entry.movieId} className="flex flex-col gap-2">
                  <MovieCard
                    movie={movie}
                    inWatchlist={watchlistIds.has(movie.id)}
                    progressPercent={pct}
                    onSelect={onSelectMovie}
                    onPlay={(m) => onPlayMovie(m, entry.progressSeconds)}
                    onToggleWatchlist={onToggleWatchlist}
                  />
                  <div className="flex items-center justify-between px-1 text-xs text-[#BDBDBD] tabular-nums">
                    <span>
                      {entry.progressSeconds > 0
                        ? `At ${formatTimecode(entry.progressSeconds)}`
                        : 'Started'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onClearHistoryItem(entry.movieId)}
                      className="inline-flex items-center gap-1 text-[#BDBDBD] hover:text-[#E50914] transition-colors cursor-pointer"
                      aria-label={`Remove ${entry.title} from history`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showAds && (
        <div className="flex flex-col gap-6 pt-4 border-t border-[#1E1E1E]">
          <ResponsiveLeaderboardAd desktopVariant="468x60" />
          <NativeBannerAd />
        </div>
      )}
    </section>
  );
}
