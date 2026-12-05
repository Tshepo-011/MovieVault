import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Edit3,
  Film,
  MessageSquare,
  Play,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Movie, MovieComment, MovieRating } from '../types/movie';
import { BannerAdSlot, NativeBannerAd, ResponsiveLeaderboardAd } from './AdSlot';
import { MovieCard } from './MovieCard';
import { PosterArtwork } from './PosterArtwork';

interface MovieDetailsViewProps {
  movie: Movie;
  relatedMovies: Movie[];
  inWatchlist: boolean;
  watchlistIds: Set<string>;
  getProgressPercent?: (movie: Movie) => number | undefined;
  user: User | null;
  isAdmin: boolean;
  onOpenAuth: () => void;
  onToast: (message: string) => void;
  onBack: () => void;
  onPlay: (movie: Movie, mode: 'movie' | 'trailer') => void;
  onToggleWatchlist: (movie: Movie) => void;
  onSelectMovie: (movie: Movie) => void;
  showAds?: boolean;
}

function getTimestampMillis(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return 0;
  const maybe = ts as { toMillis?: () => number; seconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  return 0;
}

function formatCommentDate(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return 'Just now';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return 'Recent';
  }
}

export function MovieDetailsView({
  movie,
  relatedMovies,
  inWatchlist,
  watchlistIds,
  getProgressPercent,
  user,
  isAdmin,
  onOpenAuth,
  onToast,
  onBack,
  onPlay,
  onToggleWatchlist,
  onSelectMovie,
  showAds = true,
}: MovieDetailsViewProps) {
  const hasTrailer = Boolean(movie.trailerUrl && movie.trailerUrl.trim().length > 0);

  const [ratings, setRatings] = useState<MovieRating[]>([]);
  const [comments, setComments] = useState<MovieComment[]>([]);
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [savingRating, setSavingRating] = useState(false);

  const [commentText, setCommentText] = useState('');
  const [commentStars, setCommentStars] = useState<number>(0);
  const [postingComment, setPostingComment] = useState(false);

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState('');
  const [editCommentStars, setEditCommentStars] = useState<number>(0);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Subscribe to movie 5-star ratings and viewer comments
  useEffect(() => {
    const ratingsPath = `movies/${movie.id}/ratings`;
    const commentsPath = `movies/${movie.id}/comments`;

    const ratingsQuery = query(
      collection(db, ratingsPath),
      where('movieId', '==', movie.id)
    );
    const commentsQuery = query(
      collection(db, commentsPath),
      where('movieId', '==', movie.id)
    );

    const unsubRatings = onSnapshot(
      ratingsQuery,
      (snapshot) => {
        const list: MovieRating[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            userId: String(d.userId || docSnap.id),
            movieId: String(d.movieId || movie.id),
            stars: Math.min(5, Math.max(1, Math.round(Number(d.stars) || 5))),
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };
        });
        setRatings(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, ratingsPath);
      }
    );

    const unsubComments = onSnapshot(
      commentsQuery,
      (snapshot) => {
        const list: MovieComment[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            userId: String(d.userId || ''),
            movieId: String(d.movieId || movie.id),
            authorName: String(d.authorName || 'Viewer'),
            text: String(d.text || ''),
            rating: Math.min(5, Math.max(0, Math.round(Number(d.rating) || 0))),
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };
        });
        setComments(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, commentsPath);
      }
    );

    return () => {
      unsubRatings();
      unsubComments();
    };
  }, [movie.id]);

  // Reset draft fields when switching movies
  useEffect(() => {
    setCommentText('');
    setCommentStars(0);
    setHoveredStar(0);
    setEditingCommentId(null);
    setConfirmDeleteId(null);
  }, [movie.id]);

  const userRating = useMemo(
    () => (user ? ratings.find((r) => r.userId === user.uid) || null : null),
    [ratings, user]
  );

  const averageStars = useMemo(() => {
    if (ratings.length > 0) {
      const sum = ratings.reduce((acc, item) => acc + item.stars, 0);
      return sum / ratings.length;
    }
    return Math.min(5, Math.max(0, movie.rating / 2));
  }, [ratings, movie.rating]);

  const sortedComments = useMemo(
    () =>
      [...comments].sort(
        (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
      ),
    [comments]
  );

  const handleRateMovie = async (stars: number) => {
    if (!user) {
      onOpenAuth();
      onToast('Sign in to rate this film.');
      return;
    }
    if (!user.emailVerified) {
      onToast('Verify your email or sign in with Google to submit a rating.');
      return;
    }
    if (savingRating) return;

    const cleanStars = Math.min(5, Math.max(1, Math.round(stars)));
    const ratingPath = `movies/${movie.id}/ratings/${user.uid}`;
    const ratingRef = doc(db, 'movies', movie.id, 'ratings', user.uid);

    setSavingRating(true);
    try {
      if (userRating) {
        await updateDoc(ratingRef, {
          stars: cleanStars,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ratingRef, {
          userId: user.uid,
          movieId: movie.id,
          stars: cleanStars,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (commentStars === 0) {
        setCommentStars(cleanStars);
      }
      onToast(`Rated "${movie.title}" ${cleanStars} out of 5 stars.`);
    } catch (error) {
      handleFirestoreError(
        error,
        userRating ? OperationType.UPDATE : OperationType.CREATE,
        ratingPath
      );
    } finally {
      setSavingRating(false);
    }
  };

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      onToast('Sign in to post a comment.');
      return;
    }
    if (!user.emailVerified) {
      onToast('Verify your email or sign in with Google to comment.');
      return;
    }

    const cleanText = commentText.trim().slice(0, 1000);
    if (!cleanText) {
      onToast('Write a comment before posting.');
      return;
    }

    const authorName =
      (user.displayName || user.email?.split('@')[0] || 'Viewer').trim().slice(0, 80) ||
      'Viewer';
    const cleanRating = Math.min(5, Math.max(0, Math.round(commentStars || userRating?.stars || 0)));
    const commentId = `${user.uid}_${Date.now()}`.slice(0, 128);
    const commentPath = `movies/${movie.id}/comments/${commentId}`;

    setPostingComment(true);
    try {
      await setDoc(doc(db, 'movies', movie.id, 'comments', commentId), {
        userId: user.uid,
        movieId: movie.id,
        authorName,
        text: cleanText,
        rating: cleanRating,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCommentText('');
      onToast('Comment posted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, commentPath);
    } finally {
      setPostingComment(false);
    }
  };

  const startEditComment = (comment: MovieComment) => {
    setEditingCommentId(comment.id);
    setEditCommentText(comment.text);
    setEditCommentStars(comment.rating);
    setConfirmDeleteId(null);
  };

  const handleSaveCommentEdit = async (comment: MovieComment) => {
    if (!user || !user.emailVerified) return;
    const cleanText = editCommentText.trim().slice(0, 1000);
    if (!cleanText) {
      onToast('Comment text cannot be empty.');
      return;
    }

    const commentPath = `movies/${movie.id}/comments/${comment.id}`;
    setSavingEdit(true);
    try {
      await updateDoc(doc(db, 'movies', movie.id, 'comments', comment.id), {
        authorName: comment.authorName.slice(0, 80) || 'Viewer',
        text: cleanText,
        rating: Math.min(5, Math.max(0, Math.round(editCommentStars))),
        updatedAt: serverTimestamp(),
      });
      setEditingCommentId(null);
      onToast('Comment updated.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, commentPath);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!user || !user.emailVerified) return;
    const commentPath = `movies/${movie.id}/comments/${commentId}`;
    try {
      await deleteDoc(doc(db, 'movies', movie.id, 'comments', commentId));
      setConfirmDeleteId(null);
      if (editingCommentId === commentId) {
        setEditingCommentId(null);
      }
      onToast('Comment deleted.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, commentPath);
    }
  };

  const visualFilledStars =
    hoveredStar > 0 ? hoveredStar : Math.round(averageStars);

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#BDBDBD] hover:text-[#FFFFFF] transition-colors cursor-pointer mb-8"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Catalog
      </button>

      {/* Main Details Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Theatrical Poster */}
        <div className="lg:col-span-4">
          <div className="aspect-[3/4] w-full max-w-sm mx-auto lg:max-w-none bg-[#202020] border border-[#2B2B2B] rounded-xl overflow-hidden shadow-xl">
            <PosterArtwork
              posterUrl={movie.posterUrl}
              title={movie.title}
              category={movie.category}
              releaseYear={movie.releaseYear}
            />
          </div>
          {showAds && <BannerAdSlot variant="300x250" className="mt-6 mx-auto w-fit" />}
        </div>

        {/* Right: Synopsis, 5-Star Rating, Credits & Actions */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div>
            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-[#FFFFFF] leading-none">
              {movie.title}
            </h1>

            {/* Visual & Interactive 5-Star Rating System directly below Title */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-1 bg-[#151515] border border-[#2A2A2A] rounded-lg px-3 py-2"
                role="group"
                aria-label={`5-star rating: ${averageStars.toFixed(1)} out of 5`}
                onMouseLeave={() => setHoveredStar(0)}
              >
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const isActive = starValue <= visualFilledStars;
                  return (
                    <button
                      key={starValue}
                      type="button"
                      disabled={savingRating}
                      onMouseEnter={() => setHoveredStar(starValue)}
                      onFocus={() => setHoveredStar(starValue)}
                      onBlur={() => setHoveredStar(0)}
                      onClick={() => void handleRateMovie(starValue)}
                      aria-label={`Rate ${starValue} out of 5 stars`}
                      aria-pressed={userRating?.stars === starValue}
                      className="p-1 rounded transition-transform duration-150 hover:scale-110 cursor-pointer disabled:opacity-60"
                    >
                      <Star
                        className={`w-5 h-5 transition-colors ${
                          isActive
                            ? 'text-[#E50914] fill-[#E50914]'
                            : 'text-[#4A4A4A] fill-transparent'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
                <span className="font-bold text-[#FFFFFF]">
                  {averageStars.toFixed(1)} / 5
                </span>
                {ratings.length > 0 && (
                  <span className="text-[#BDBDBD]">
                    ({ratings.length} {ratings.length === 1 ? 'rating' : 'ratings'})
                  </span>
                )}
                {hoveredStar > 0 ? (
                  <span className="text-xs font-medium text-[#E50914]">
                    Rate {hoveredStar} {hoveredStar === 1 ? 'star' : 'stars'}
                  </span>
                ) : userRating ? (
                  <span className="text-xs text-[#BDBDBD]">
                    · Your rating: <span className="text-[#FFFFFF] font-semibold">{userRating.stars}/5</span>
                  </span>
                ) : (
                  <span className="text-xs text-[#BDBDBD]">
                    · {user ? 'Click a star to rate' : 'Sign in to rate'}
                  </span>
                )}
              </div>
            </div>

            {/* Unboxed Metadata Line */}
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[#BDBDBD] tabular-nums">
              <span>{movie.releaseYear}</span>
            </div>
          </div>

          <p className="text-base sm:text-lg text-[#BDBDBD] leading-relaxed max-w-3xl">
            {movie.description}
          </p>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onPlay(movie, 'movie')}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              Watch Now
            </button>

            {hasTrailer && (
              <button
                type="button"
                onClick={() => onPlay(movie, 'trailer')}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] text-sm font-semibold rounded-lg border border-[#333333] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Film className="w-4 h-4" />
                Watch Trailer
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleWatchlist(movie)}
              className={`inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                inWatchlist
                  ? 'bg-[#202020] text-[#FFFFFF] border-[#E50914]'
                  : 'bg-[#151515] hover:bg-[#202020] text-[#BDBDBD] hover:text-[#FFFFFF] border-[#2E2E2E]'
              }`}
            >
              {inWatchlist ? (
                <>
                  <Check className="w-4 h-4 text-[#E50914]" />
                  In My List
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4" />
                  Add to Watchlist
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {showAds && <ResponsiveLeaderboardAd desktopVariant="728x90" className="mt-10" />}

      {/* Viewer Comments & Reviews Section */}
      <div className="mt-12 pt-10 border-t border-[#222222]">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <MessageSquare className="w-5 h-5 text-[#E50914]" aria-hidden="true" />
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
              Comments &amp; Reviews
            </h2>
            <span className="px-2.5 py-0.5 bg-[#202020] border border-[#2F2F2F] rounded text-xs font-mono text-[#BDBDBD] tabular-nums">
              {sortedComments.length}
            </span>
          </div>
        </div>

        {/* Comment Composer */}
        {user ? (
          <form
            onSubmit={(e) => void handlePostComment(e)}
            className="bg-[#151515] border border-[#262626] rounded-xl p-5 sm:p-6 mb-8 flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#BDBDBD]">
                Posting as{' '}
                <span className="text-[#FFFFFF] font-semibold">
                  {user.displayName || user.email?.split('@')[0] || 'Viewer'}
                </span>
              </span>

              <div className="flex items-center gap-2">
                <span className="text-xs text-[#BDBDBD]">Review Rating:</span>
                <div className="inline-flex items-center gap-1" role="group" aria-label="Optional review stars">
                  {[1, 2, 3, 4, 5].map((s) => {
                    const active = s <= commentStars;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setCommentStars((prev) => (prev === s ? 0 : s))}
                        aria-label={`Set comment rating ${s} star${s === 1 ? '' : 's'}`}
                        className="p-0.5 cursor-pointer"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            active
                              ? 'text-[#E50914] fill-[#E50914]'
                              : 'text-[#4A4A4A] fill-transparent'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <textarea
              rows={3}
              maxLength={1000}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={`Share your review of ${movie.title}...`}
              aria-label="Write a comment"
              className="w-full px-4 py-3 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF] placeholder:text-[#BDBDBD]"
            />

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-mono text-[#BDBDBD] tabular-nums">
                {commentText.length} / 1000
              </span>
              <button
                type="submit"
                disabled={postingComment || !commentText.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-50 text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {postingComment ? 'Posting...' : 'Post Comment'}
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-[#151515] border border-[#262626] rounded-xl p-6 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[#BDBDBD]">
              Sign in to leave a comment and rate <span className="text-[#FFFFFF] font-medium">{movie.title}</span>.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
            >
              Sign In to Comment
            </button>
          </div>
        )}

        {/* Comments List */}
        {sortedComments.length === 0 ? (
          <div className="bg-[#151515] border border-[#262626] rounded-xl p-8 text-center">
            <p className="text-sm text-[#BDBDBD]">
              No comments yet. Be the first viewer to share your thoughts.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {sortedComments.map((comment) => {
              const canModify = Boolean(user && (user.uid === comment.userId || isAdmin));
              const isEditing = editingCommentId === comment.id;

              return (
                <article
                  key={comment.id}
                  className="bg-[#151515] border border-[#262626] rounded-xl p-5 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-lg bg-[#202020] border border-[#333333] flex items-center justify-center text-sm font-bold text-[#FFFFFF] uppercase shrink-0"
                        aria-hidden="true"
                      >
                        {comment.authorName.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#FFFFFF] truncate">
                          {comment.authorName}
                        </p>
                        <p className="text-xs text-[#BDBDBD] tabular-nums">
                          {formatCommentDate(comment.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {comment.rating > 0 && !isEditing && (
                        <div
                          className="inline-flex items-center gap-0.5 bg-[#202020] border border-[#2F2F2F] rounded px-2 py-1"
                          aria-label={`Rated ${comment.rating} out of 5 stars`}
                        >
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= comment.rating
                                  ? 'text-[#E50914] fill-[#E50914]'
                                  : 'text-[#4A4A4A] fill-transparent'
                              }`}
                            />
                          ))}
                        </div>
                      )}

                      {canModify && !isEditing && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditComment(comment)}
                            className="p-1.5 bg-[#202020] hover:bg-[#2C2C2C] text-[#BDBDBD] hover:text-[#FFFFFF] rounded-lg cursor-pointer"
                            aria-label="Edit comment"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === comment.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteComment(comment.id)}
                                className="px-2 py-1 bg-[#E50914] text-[#FFFFFF] text-[11px] font-semibold rounded cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 bg-[#202020] text-[#BDBDBD] text-[11px] rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(comment.id)}
                              className="p-1.5 bg-[#202020] hover:bg-[#2C2C2C] text-[#BDBDBD] hover:text-[#E50914] rounded-lg cursor-pointer"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="flex flex-col gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#BDBDBD]">Rating:</span>
                        <div className="inline-flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setEditCommentStars((prev) => (prev === s ? 0 : s))}
                              className="p-0.5 cursor-pointer"
                              aria-label={`Set edited rating ${s} stars`}
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  s <= editCommentStars
                                    ? 'text-[#E50914] fill-[#E50914]'
                                    : 'text-[#4A4A4A] fill-transparent'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={editCommentText}
                        onChange={(e) => setEditCommentText(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingCommentId(null)}
                          className="px-3.5 py-1.5 bg-[#202020] hover:bg-[#2C2C2C] text-[#BDBDBD] text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit || !editCommentText.trim()}
                          onClick={() => void handleSaveCommentEdit(comment)}
                          className="px-4 py-1.5 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-50 text-[#FFFFFF] text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          {savingEdit ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-[#BDBDBD] leading-relaxed whitespace-pre-wrap break-words">
                      {comment.text}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {showAds && <NativeBannerAd className="mt-12" />}

      {/* Related Films */}
      {relatedMovies.length > 0 && (
        <div className="mt-16 pt-10 border-t border-[#222222]">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF] mb-6">
            More Films
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 sm:gap-6">
            {relatedMovies.map((item) => (
              <MovieCard
                key={item.id}
                movie={item}
                inWatchlist={watchlistIds.has(item.id)}
                progressPercent={getProgressPercent?.(item)}
                onSelect={onSelectMovie}
                onPlay={(m) => onPlay(m, 'movie')}
                onToggleWatchlist={onToggleWatchlist}
              />
            ))}
          </div>
        </div>
      )}

      {showAds && <ResponsiveLeaderboardAd desktopVariant="468x60" className="mt-10" />}
    </section>
  );
}
