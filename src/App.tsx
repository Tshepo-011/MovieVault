import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { Search, X } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import {
  BannerAdSlot,
  NativeBannerAd,
  ResponsiveLeaderboardAd,
  useMediaMinWidth,
} from './components/AdSlot';
import { AntiAdblockOverlay } from './components/AntiAdblockOverlay';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MovieCard } from './components/MovieCard';
import { MovieDetailsView } from './components/MovieDetailsView';
import { MyListView } from './components/MyListView';
import { Navbar } from './components/Navbar';
import { PremiereSection } from './components/PremiereSection';
import { TaskVerificationModal } from './components/TaskVerificationModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { auth, db, handleFirestoreError, OperationType, PRIMARY_ADMIN_EMAIL } from './firebase';
import { useTvRemoteNavigation } from './hooks/useTvRemoteNavigation';
import {
  MOVIE_CATEGORIES,
  type AppView,
  type MembershipPlan,
  type Movie,
  type PremierePricing,
  type WatchHistoryEntry,
  type WatchlistEntry,
} from './types/movie';

type SortOption = 'rating' | 'newest' | 'title';

const DEFAULT_PREMIERE_PRICING: PremierePricing = {
  weeklyPrice: 2.49,
  monthlyPrice: 6.99,
  annualPrice: 59.99,
  currencySymbol: 'ZAR',
};

function toTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object') {
    const ts = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof ts.toMillis === 'function') {
      return ts.toMillis();
    }
    if (typeof ts.seconds === 'number') {
      return ts.seconds * 1000 + Math.floor((ts.nanoseconds ?? 0) / 1e6);
    }
  }
  return 0;
}

function mapMovieDoc(docSnap: QueryDocumentSnapshot<DocumentData>): Movie {
  const d = docSnap.data({ serverTimestamps: 'estimate' });
  return {
    id: docSnap.id,
    title: String(d.title || ''),
    description: String(d.description || ''),
    category: MOVIE_CATEGORIES.includes(d.category) ? d.category : 'Drama',
    releaseYear: Number(d.releaseYear) || 2025,
    rating: Number(d.rating) || 8.0,
    maturityRating: String(d.maturityRating || 'PG-13'),
    durationMinutes: Number(d.durationMinutes) || 120,
    director: String(d.director || ''),
    cast: Array.isArray(d.cast) ? d.cast.map(String) : [],
    posterUrl: String(d.posterUrl || ''),
    backdropUrl: String(d.backdropUrl || d.posterUrl || ''),
    videoType: d.videoType === 'embed' ? 'embed' : 'mp4',
    videoUrl: String(d.videoUrl || ''),
    trailerType: d.trailerType === 'embed' ? 'embed' : 'mp4',
    trailerUrl: String(d.trailerUrl || ''),
    featured: Boolean(d.featured),
    isPublished: Boolean(d.isPublished),
    uploadedBy: d.uploadedBy ? String(d.uploadedBy) : undefined,
    createdAtMs: toTimestampMillis(d.createdAt),
    updatedAtMs: toTimestampMillis(d.updatedAt),
  };
}

function resolveViewFromLocation(): AppView {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (path === '/admin' || path.startsWith('/admin/') || hash === '#/admin' || params.get('view') === 'admin') {
    return 'admin';
  }
  return params.get('view') === 'premiere' ? 'premiere' : 'home';
}

function StreamingApp() {
  const [currentView, setCurrentView] = useState<AppView>(resolveViewFromLocation);
  const [selectedMovieId, setSelectedMovieId] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [userPlan, setUserPlan] = useState<MembershipPlan>('free');
  const [userDisplayName, setUserDisplayName] = useState('');
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [premierePricing, setPremierePricing] = useState<PremierePricing>(DEFAULT_PREMIERE_PRICING);
  const [firestoreMovies, setFirestoreMovies] = useState<Movie[]>([]);
  const [dbNewReleases, setDbNewReleases] = useState<Movie[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [history, setHistory] = useState<WatchHistoryEntry[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('rating');

  const [playerState, setPlayerState] = useState<{
    movie: Movie;
    mode: 'movie' | 'trailer';
    resumeSeconds: number;
  } | null>(null);
  const [pendingTaskPlay, setPendingTaskPlay] = useState<{
    movie: Movie;
    mode: 'movie' | 'trailer';
    resumeSeconds: number;
  } | null>(null);
  const [unlockedMovieIds, setUnlockedMovieIds] = useState<Set<string>>(() => {
    try {
      const saved = window.sessionStorage.getItem('kv_unlocked_movies');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return new Set(parsed.filter((id): id is string => typeof id === 'string'));
        }
      }
    } catch {
      // Ignore storage failures
    }
    return new Set();
  });
  const [localProgress, setLocalProgress] = useState<
    Record<string, { progressSeconds: number; durationSeconds: number }>
  >(() => {
    try {
      const raw = window.localStorage.getItem('kv_local_progress');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, { progressSeconds?: number; durationSeconds?: number }>;
        if (parsed && typeof parsed === 'object') {
          const clean: Record<string, { progressSeconds: number; durationSeconds: number }> = {};
          for (const [id, entry] of Object.entries(parsed)) {
            if (entry && typeof entry.progressSeconds === 'number') {
              clean[id] = {
                progressSeconds: Math.max(0, entry.progressSeconds),
                durationSeconds: Math.max(0, Number(entry.durationSeconds) || 0),
              };
            }
          }
          return clean;
        }
      }
    } catch {
      // Ignore storage failures
    }
    return {};
  });

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const demoPurgeRanRef = useRef(false);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  // Auth listener + user profile & admin role verification
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser || !nextUser.emailVerified) {
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setUserPlan('free');
        setUserDisplayName('');
        setWatchlist([]);
        setHistory([]);
        return;
      }

      const primary =
        nextUser.email?.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase();
      setIsPrimaryAdmin(primary);

      // Ensure user profile doc exists
      const userPath = `users/${nextUser.uid}`;
      try {
        const userSnap = await getDoc(doc(db, 'users', nextUser.uid));
        if (!userSnap.exists()) {
          await setDoc(doc(db, 'users', nextUser.uid), {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'Member').slice(0, 80),
            email: nextUser.email || '',
            role: 'member',
            plan: 'free',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }

      // Verify admin status
      if (primary) {
        setIsAdmin(true);
      } else {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          setIsAdmin(adminSnap.exists());
        } catch {
          setIsAdmin(false);
        }
      }
    });

    return () => unsub();
  }, []);

  // Movies subscription
  useEffect(() => {
    if (!authReady) return;

    const moviesRef = collection(db, 'movies');
    const q = isAdmin ? moviesRef : query(moviesRef, where('isPublished', '==', true));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const loaded: Movie[] = snapshot.docs.map(mapMovieDoc);
        loaded.sort((a, b) => {
          const aTime = a.createdAtMs ?? 0;
          const bTime = b.createdAtMs ?? 0;
          if (bTime !== aTime) return bTime - aTime;
          const aUpd = a.updatedAtMs ?? 0;
          const bUpd = b.updatedAtMs ?? 0;
          if (bUpd !== aUpd) return bUpd - aUpd;
          return b.releaseYear - a.releaseYear || b.rating - a.rating;
        });
        setFirestoreMovies(loaded);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'movies');
      }
    );

    return () => unsub();
  }, [authReady, isAdmin]);

  // Dedicated Firestore query dynamically sorting published New Releases by upload timestamp
  useEffect(() => {
    if (!authReady) return;

    const moviesRef = collection(db, 'movies');
    const newReleasesQuery = query(
      moviesRef,
      where('isPublished', '==', true),
      orderBy('createdAt', 'desc'),
      limit(10)
    );

    const unsub = onSnapshot(
      newReleasesQuery,
      (snapshot) => {
        const ordered = snapshot.docs.map(mapMovieDoc);
        ordered.sort((a, b) => {
          const aTime = a.createdAtMs ?? 0;
          const bTime = b.createdAtMs ?? 0;
          if (bTime !== aTime) return bTime - aTime;
          return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
        });
        setDbNewReleases(ordered);
      },
      (error) => {
        const code = (error as { code?: string })?.code;
        if (code === 'failed-precondition') {
          setDbNewReleases([]);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, 'movies');
      }
    );

    return () => unsub();
  }, [authReady]);

  // Remove any previously synced starter demo movies from Firestore when admin connects
  useEffect(() => {
    if (!authReady || !user || !isAdmin || demoPurgeRanRef.current || firestoreMovies.length === 0) {
      return;
    }
    const demoTargets = firestoreMovies.filter(
      (m) =>
        m.posterUrl.startsWith('svg:') ||
        (m.videoUrl.startsWith('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/') &&
          (m.cast.length >= 1 || m.description.length > 100))
    );
    demoPurgeRanRef.current = true;
    if (demoTargets.length === 0) return;

    const batch = writeBatch(db);
    for (const demo of demoTargets) {
      batch.delete(doc(db, 'movies', demo.id));
    }
    void batch
      .commit()
      .then(() => {
        showToast(`Removed ${demoTargets.length} demo movies from catalog.`);
      })
      .catch((error) => {
        handleFirestoreError(error, OperationType.DELETE, 'movies');
      });
  }, [authReady, user, isAdmin, firestoreMovies]);

  // Premiere Pricing subscription (publicly readable settings/pricing)
  useEffect(() => {
    if (!authReady) return;
    const pricingRef = doc(db, 'settings', 'pricing');
    const unsub = onSnapshot(
      pricingRef,
      (snap) => {
        if (!snap.exists()) {
          setPremierePricing(DEFAULT_PREMIERE_PRICING);
          return;
        }
        const d = snap.data();
        const weeklyPrice =
          typeof d.weeklyPrice === 'number' && Number.isFinite(d.weeklyPrice) && d.weeklyPrice >= 0
            ? d.weeklyPrice
            : DEFAULT_PREMIERE_PRICING.weeklyPrice;
        const monthlyPrice =
          typeof d.monthlyPrice === 'number' && Number.isFinite(d.monthlyPrice) && d.monthlyPrice >= 0
            ? d.monthlyPrice
            : DEFAULT_PREMIERE_PRICING.monthlyPrice;
        const annualPrice =
          typeof d.annualPrice === 'number' && Number.isFinite(d.annualPrice) && d.annualPrice >= 0
            ? d.annualPrice
            : DEFAULT_PREMIERE_PRICING.annualPrice;
        const rawCurrency =
          typeof d.currencySymbol === 'string' ? d.currencySymbol.trim().slice(0, 6) : '';
        const currencySymbol =
          rawCurrency && rawCurrency !== '$'
            ? rawCurrency
            : DEFAULT_PREMIERE_PRICING.currencySymbol;
        setPremierePricing({ weeklyPrice, monthlyPrice, annualPrice, currencySymbol });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'settings/pricing');
      }
    );
    return () => unsub();
  }, [authReady]);

  // User Profile & Plan subscription (only when authenticated & verified)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setUserPlan('free');
      setUserDisplayName('');
      return;
    }

    const userPath = `users/${user.uid}`;
    const unsubProfile = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (!snap.exists()) {
          setUserPlan('free');
          setUserDisplayName(user.displayName || user.email?.split('@')[0] || 'Member');
          return;
        }
        const d = snap.data();
        setUserPlan(d.plan === 'premiere' ? 'premiere' : 'free');
        setUserDisplayName(
          typeof d.displayName === 'string' && d.displayName.trim()
            ? d.displayName
            : user.displayName || user.email?.split('@')[0] || 'Member'
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    );

    return () => unsubProfile();
  }, [authReady, user]);

  // Verify Whop membership automatically when returning from Whop checkout
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('whop_return') !== '1') return;

    params.delete('whop_return');
    const cleanSearch = params.toString();
    const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}`;
    window.history.replaceState({}, '', nextUrl);
    setCurrentView('premiere');

    void user
      .getIdToken()
      .then((token) =>
        fetch('/api/whop/sync', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })
      )
      .then((res) => (res.ok ? (res.json() as Promise<{ active?: boolean }>) : null))
      .then((data) => {
        if (data?.active) {
          showToast('Whop payment verified — Premiere ad-free streaming is active!');
        } else {
          showToast('Verifying your Whop payment... Click "Check Payment Status" if needed.');
        }
      })
      .catch(() => {
        showToast('Verifying payment status...');
      });
  }, [authReady, user]);

  // Watchlist & History subscriptions (only when authenticated & verified)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setWatchlist([]);
      setHistory([]);
      return;
    }

    const watchlistPath = `users/${user.uid}/watchlist`;
    const watchlistQuery = query(
      collection(db, watchlistPath),
      where('userId', '==', user.uid),
      orderBy('addedAt', 'desc')
    );

    const unsubWatchlist = onSnapshot(
      watchlistQuery,
      (snap) => {
        const items: WatchlistEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            userId: String(data.userId),
            movieId: String(data.movieId),
            title: String(data.title),
            category: MOVIE_CATEGORIES.includes(data.category) ? data.category : 'Drama',
            releaseYear: Number(data.releaseYear) || 2025,
            rating: Number(data.rating) || 8.0,
            posterUrl: String(data.posterUrl || ''),
            addedAt: data.addedAt,
          };
        });
        setWatchlist(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, watchlistPath);
      }
    );

    const historyPath = `users/${user.uid}/history`;
    const historyQuery = query(
      collection(db, historyPath),
      where('userId', '==', user.uid),
      orderBy('watchedAt', 'desc')
    );

    const unsubHistory = onSnapshot(
      historyQuery,
      (snap) => {
        const items: WatchHistoryEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            userId: String(data.userId),
            movieId: String(data.movieId),
            title: String(data.title),
            category: MOVIE_CATEGORIES.includes(data.category) ? data.category : 'Drama',
            releaseYear: Number(data.releaseYear) || 2025,
            rating: Number(data.rating) || 8.0,
            posterUrl: String(data.posterUrl || ''),
            progressSeconds: Number(data.progressSeconds) || 0,
            durationSeconds: Number(data.durationSeconds) || 0,
            watchedAt: data.watchedAt,
          };
        });
        setHistory(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, historyPath);
      }
    );

    return () => {
      unsubWatchlist();
      unsubHistory();
    };
  }, [authReady, user]);

  // Keyboard "/" shortcut to focus search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !playerState &&
        !pendingTaskPlay &&
        !showAuthModal &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        if (currentView !== 'browse') {
          setCurrentView('browse');
          window.setTimeout(() => searchInputRef.current?.focus(), 0);
        } else {
          searchInputRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentView, pendingTaskPlay, playerState, showAuthModal]);

  useTvRemoteNavigation({
    enabled: true,
    onBack: () => {
      if (playerState) {
        setPlayerState(null);
      } else if (pendingTaskPlay) {
        setPendingTaskPlay(null);
      } else if (showAuthModal) {
        setShowAuthModal(false);
      } else if (currentView !== 'home') {
        handleNavigate('home');
      }
    },
  });

  // Published Firestore movies catalog
  const allMovies = useMemo(
    () => firestoreMovies.filter((m) => m.isPublished),
    [firestoreMovies]
  );

  const newReleaseMovies = useMemo(() => {
    if (dbNewReleases.length > 0) {
      const seenIds = new Set(dbNewReleases.map((m) => m.id));
      const remaining = allMovies.filter((m) => !seenIds.has(m.id));
      return [...dbNewReleases, ...remaining];
    }
    return [...allMovies].sort((a, b) => {
      const aTime = a.createdAtMs ?? 0;
      const bTime = b.createdAtMs ?? 0;
      if (bTime !== aTime) return bTime - aTime;
      const aUpd = a.updatedAtMs ?? 0;
      const bUpd = b.updatedAtMs ?? 0;
      if (bUpd !== aUpd) return bUpd - aUpd;
      if (b.releaseYear !== a.releaseYear) return b.releaseYear - a.releaseYear;
      return b.rating - a.rating;
    });
  }, [allMovies, dbNewReleases]);

  const watchlistIds = useMemo(
    () => new Set(watchlist.map((item) => item.movieId)),
    [watchlist]
  );

  const historyMap = useMemo(
    () => new Map(history.map((item) => [item.movieId, item])),
    [history]
  );

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allMovies.filter((m) => {
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.director.toLowerCase().includes(q) ||
        m.cast.some((actor) => actor.toLowerCase().includes(q)) ||
        String(m.releaseYear).includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'newest') {
        const aTime = a.createdAtMs ?? 0;
        const bTime = b.createdAtMs ?? 0;
        if (bTime !== aTime) return bTime - aTime;
        return b.releaseYear - a.releaseYear || b.rating - a.rating;
      }
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      return b.rating - a.rating || b.releaseYear - a.releaseYear;
    });
  }, [allMovies, searchQuery, sortBy]);

  const selectedMovie = useMemo(
    () => allMovies.find((m) => m.id === selectedMovieId) || null,
    [allMovies, selectedMovieId]
  );

  const handleSelectMovie = (movie: Movie) => {
    setSelectedMovieId(movie.id);
    setCurrentView('details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getProgressPercent = (movie: Movie): number | undefined => {
    const histEntry = historyMap.get(movie.id);
    const localEntry = localProgress[movie.id];
    const progressSeconds = histEntry?.progressSeconds ?? localEntry?.progressSeconds ?? 0;
    if (progressSeconds <= 0) return undefined;
    const rawDuration = histEntry?.durationSeconds || localEntry?.durationSeconds || 0;
    const totalSeconds = rawDuration > 0 ? rawDuration : movie.durationMinutes * 60;
    if (totalSeconds <= 0) return undefined;
    return Math.min(100, Math.max(1, (progressSeconds / totalSeconds) * 100));
  };

  const isOwnerAccount =
    isPrimaryAdmin ||
    Boolean(user?.email && user.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase());

  const handlePlayMovie = (
    movie: Movie,
    mode: 'movie' | 'trailer' = 'movie',
    resumeSeconds?: number
  ) => {
    const savedProgress =
      typeof resumeSeconds === 'number'
        ? resumeSeconds
        : historyMap.get(movie.id)?.progressSeconds ?? localProgress[movie.id]?.progressSeconds ?? 0;

    if (
      !isOwnerAccount &&
      userPlan !== 'premiere' &&
      mode === 'movie' &&
      !unlockedMovieIds.has(movie.id)
    ) {
      setPendingTaskPlay({
        movie,
        mode,
        resumeSeconds: savedProgress,
      });
      return;
    }

    setPlayerState({
      movie,
      mode,
      resumeSeconds: savedProgress,
    });
  };

  const handleTaskUnlockComplete = () => {
    if (!pendingTaskPlay) return;
    const unlockedId = pendingTaskPlay.movie.id;
    setUnlockedMovieIds((prev) => {
      const next = new Set(prev);
      next.add(unlockedId);
      try {
        window.sessionStorage.setItem('kv_unlocked_movies', JSON.stringify([...next]));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
    setPlayerState(pendingTaskPlay);
    setPendingTaskPlay(null);
    showToast(`Unlocked "${pendingTaskPlay.movie.title}". Enjoy the film!`);
  };

  const handleToggleWatchlist = async (movie: Movie) => {
    if (!user) {
      setShowAuthModal(true);
      showToast('Sign in to save films to your Watchlist.');
      return;
    }
    if (!user.emailVerified) {
      showToast('Verify your email or sign in with Google to sync Watchlist.');
      return;
    }

    const docPath = `users/${user.uid}/watchlist/${movie.id}`;
    const ref = doc(db, 'users', user.uid, 'watchlist', movie.id);

    if (watchlistIds.has(movie.id)) {
      try {
        await deleteDoc(ref);
        showToast(`Removed "${movie.title}" from My List.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      }
    } else {
      try {
        await setDoc(ref, {
          userId: user.uid,
          movieId: movie.id,
          title: movie.title.slice(0, 140),
          category: movie.category,
          releaseYear: movie.releaseYear,
          rating: movie.rating,
          posterUrl: movie.posterUrl.slice(0, 250000),
          addedAt: serverTimestamp(),
        });
        showToast(`Added "${movie.title}" to My List.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
      }
    }
  };

  const handleProgressUpdate = async (
    movie: Movie,
    progressSeconds: number,
    durationSeconds: number
  ) => {
    const safeProgress = Math.max(0, Math.min(86400, Math.round(progressSeconds)));
    const safeDuration = Math.max(0, Math.min(86400, Math.round(durationSeconds)));

    setLocalProgress((prev) => {
      const next = {
        ...prev,
        [movie.id]: {
          progressSeconds: safeProgress,
          durationSeconds: safeDuration,
        },
      };
      try {
        window.localStorage.setItem('kv_local_progress', JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });

    if (!user || !user.emailVerified) return;

    const docPath = `users/${user.uid}/history/${movie.id}`;
    const ref = doc(db, 'users', user.uid, 'history', movie.id);

    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          title: movie.title.slice(0, 140),
          category: movie.category,
          releaseYear: movie.releaseYear,
          rating: movie.rating,
          posterUrl: movie.posterUrl.slice(0, 250000),
          progressSeconds: safeProgress,
          durationSeconds: safeDuration,
          watchedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          userId: user.uid,
          movieId: movie.id,
          title: movie.title.slice(0, 140),
          category: movie.category,
          releaseYear: movie.releaseYear,
          rating: movie.rating,
          posterUrl: movie.posterUrl.slice(0, 250000),
          progressSeconds: safeProgress,
          durationSeconds: safeDuration,
          watchedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  };

  const handleClearHistoryItem = async (movieId: string) => {
    if (!user || !user.emailVerified) return;
    const docPath = `users/${user.uid}/history/${movieId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'history', movieId));
      showToast('Removed from Recently Watched.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  };

  const handleUpdatePlan = async (nextPlan: MembershipPlan) => {
    if (!user || !user.emailVerified || !isAdmin) return;
    const userPath = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        plan: nextPlan,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextPlan === 'premiere'
          ? 'Premiere activated — ads removed on your account.'
          : 'Switched back to Free plan.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast('Signed out.');
    if (currentView === 'admin') {
      setCurrentView('home');
    }
  };

  useEffect(() => {
    const syncFromLocation = () => {
      setCurrentView(resolveViewFromLocation());
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  const handleNavigate = (view: AppView) => {
    setCurrentView(view);
    if (view === 'admin') {
      if (window.location.pathname.replace(/\/+$/, '').toLowerCase() !== '/admin') {
        window.history.pushState({}, '', '/admin');
      }
    } else if (window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/admin') {
      window.history.pushState({}, '', '/');
    }
    if (view === 'home') {
      setSearchQuery('');
    }
    if (view !== 'details') {
      setSelectedMovieId(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isFilteredView = currentView === 'browse' || searchQuery.trim().length > 0;
  const showAds = userPlan !== 'premiere';
  const isLargeDesktop = useMediaMinWidth(1024);
  const isTabletOrDesktop = useMediaMinWidth(640);

  return (
    <div className="min-h-screen bg-[#080808] text-[#FFFFFF] flex flex-col">
      {authReady && showAds && currentView !== 'admin' && currentView !== 'premiere' && (
        <AntiAdblockOverlay />
      )}
      <Navbar
        currentView={currentView}
        onNavigate={handleNavigate}
        user={user}
        userDisplayName={userDisplayName}
        userPlan={userPlan}
        onOpenAuth={() => setShowAuthModal(true)}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1">
        {currentView === 'details' && selectedMovie ? (
          <MovieDetailsView
            movie={selectedMovie}
            relatedMovies={allMovies
              .filter((m) => m.id !== selectedMovie.id)
              .slice(0, 4)}
            inWatchlist={watchlistIds.has(selectedMovie.id)}
            watchlistIds={watchlistIds}
            getProgressPercent={getProgressPercent}
            user={user}
            isAdmin={isAdmin}
            onOpenAuth={() => setShowAuthModal(true)}
            onToast={showToast}
            onBack={() => handleNavigate('home')}
            onPlay={(m, mode) => handlePlayMovie(m, mode)}
            onToggleWatchlist={(m) => void handleToggleWatchlist(m)}
            onSelectMovie={handleSelectMovie}
            showAds={showAds}
          />
        ) : currentView === 'mylist' ? (
          <MyListView
            user={user}
            movies={allMovies}
            watchlist={watchlist}
            history={history}
            watchlistIds={watchlistIds}
            showAds={showAds}
            onOpenAuth={() => setShowAuthModal(true)}
            onBrowse={() => handleNavigate('browse')}
            onSelectMovie={handleSelectMovie}
            onPlayMovie={(m, resume) => handlePlayMovie(m, 'movie', resume)}
            onToggleWatchlist={(m) => void handleToggleWatchlist(m)}
            onClearHistoryItem={(id) => void handleClearHistoryItem(id)}
          />
        ) : currentView === 'premiere' ? (
          isAdmin ? (
            <PremiereSection
              user={user}
              userPlan={userPlan}
              isAdmin={isAdmin}
              pricing={premierePricing}
              standalone
              onOpenAuth={() => setShowAuthModal(true)}
              onUpdatePlan={handleUpdatePlan}
              onToast={showToast}
            />
          ) : (
            <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-16 text-center">
              <h1 className="font-display text-3xl font-bold text-[#FFFFFF]">Catalog Streaming</h1>
              <p className="mt-2 text-sm text-[#BDBDBD]">Explore our curated movie collection from the home or browse page.</p>
            </div>
          )
        ) : currentView === 'admin' ? (
          <AdminDashboardView
            user={user}
            isAdmin={isAdmin}
            isPrimaryAdmin={isPrimaryAdmin}
            firestoreMovies={firestoreMovies}
            premierePricing={premierePricing}
            onOpenAuth={() => setShowAuthModal(true)}
            onSelectMovie={handleSelectMovie}
          />
        ) : (
          <>
            {/* New Releases Shelf at Top of Home */}
            {currentView === 'home' && !isFilteredView && newReleaseMovies.length > 0 && (
              <section
                className="bg-[#080808] border-b border-[#1E1E1E]"
                aria-label="New Releases"
              >
                <div className="max-w-[1440px] mx-auto px-4 sm:px-8 pt-6 pb-10">
                  {showAds && <ResponsiveLeaderboardAd desktopVariant="728x90" className="mb-6" />}
                  <div className="flex items-baseline justify-between gap-4 mb-5 border-b border-[#1E1E1E] pb-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="inline-block w-1.5 h-6 bg-[#E50914] rounded-sm"
                        aria-hidden="true"
                      />
                      <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF] tracking-tight">
                        New Releases
                      </h1>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy('newest');
                        setCurrentView('browse');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="text-xs font-semibold text-[#BDBDBD] hover:text-[#E50914] transition-colors cursor-pointer"
                    >
                      View All New
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
                    {newReleaseMovies.slice(0, 3).map((movie) => (
                      <MovieCard
                        key={movie.id}
                        movie={movie}
                        inWatchlist={watchlistIds.has(movie.id)}
                        progressPercent={getProgressPercent(movie)}
                        onSelect={handleSelectMovie}
                        onPlay={(m) => handlePlayMovie(m, 'movie')}
                        onToggleWatchlist={(m) => void handleToggleWatchlist(m)}
                      />
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Search Bar & Genre Filter Toolbar (Shown on Browse) */}
            {currentView === 'browse' && (
              <section className="bg-[#080808] border-b border-[#1E1E1E]" aria-label="Search and filter catalog">
                <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6 flex flex-col gap-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  {/* Search Input */}
                  <div className="relative flex-1 max-w-xl">
                    <Search
                      className="w-4 h-4 text-[#BDBDBD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search films, directors, or cast..."
                      aria-label="Search movies"
                      className="w-full pl-10 pr-10 py-2.5 bg-[#151515] border border-[#2B2B2B] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF] placeholder:text-[#BDBDBD]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-[#FFFFFF] cursor-pointer"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Sort Control */}
                  <div className="flex items-center gap-3 shrink-0">
                    <label htmlFor="catalog-sort" className="text-xs text-[#BDBDBD] whitespace-nowrap">
                      Sort by
                    </label>
                    <select
                      id="catalog-sort"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="px-3 py-2 bg-[#151515] border border-[#2B2B2B] focus:border-[#E50914] focus:outline-none rounded-lg text-xs font-medium text-[#FFFFFF] cursor-pointer"
                    >
                      <option value="rating">Top Rated</option>
                      <option value="newest">Recently Uploaded</option>
                      <option value="title">Title A–Z</option>
                    </select>
                  </div>
                </div>
                </div>
              </section>
            )}

            {/* Catalog Content */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 flex flex-col gap-10">
              {showAds && <ResponsiveLeaderboardAd desktopVariant="728x90" />}

              <div className="flex flex-col lg:flex-row items-start gap-8">
                <div className="flex-1 min-w-0 w-full flex flex-col gap-12">
              {isFilteredView ? (
                <div>
                  <div className="flex items-baseline justify-between gap-4 mb-6">
                    <h2 className="font-display text-3xl font-bold text-[#FFFFFF]">
                      All Films
                    </h2>
                    <span className="text-xs font-mono text-[#BDBDBD] tabular-nums">
                      {filteredMovies.length} {filteredMovies.length === 1 ? 'title' : 'titles'}
                    </span>
                  </div>

                  {filteredMovies.length === 0 ? (
                    <div className="bg-[#151515] border border-[#262626] rounded-xl p-10 text-center">
                      <p className="text-base font-medium text-[#FFFFFF]">
                        No films matched your search
                      </p>
                      <p className="mt-1.5 text-sm text-[#BDBDBD]">
                        Try clearing your search query.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                        }}
                        className="mt-5 px-5 py-2.5 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Reset Search
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5 sm:gap-6">
                      {filteredMovies.map((movie) => (
                        <MovieCard
                          key={movie.id}
                          movie={movie}
                          inWatchlist={watchlistIds.has(movie.id)}
                          progressPercent={getProgressPercent(movie)}
                          onSelect={handleSelectMovie}
                          onPlay={(m) => handlePlayMovie(m, 'movie')}
                          onToggleWatchlist={(m) => void handleToggleWatchlist(m)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Recently Watched Shelf (when user has history) */}
                  {history.length > 0 && (
                    <div>
                      <div className="flex items-baseline justify-between gap-4 mb-5">
                        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
                          Continue Watching
                        </h2>
                        <button
                          type="button"
                          onClick={() => handleNavigate('mylist')}
                          className="text-xs font-semibold text-[#BDBDBD] hover:text-[#FFFFFF] cursor-pointer"
                        >
                          View All
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
                        {history.slice(0, 5).map((entry) => {
                          const matched = allMovies.find((m) => m.id === entry.movieId);
                          if (!matched) return null;
                          const pct = getProgressPercent(matched) ?? 5;
                          return (
                            <MovieCard
                              key={matched.id}
                              movie={matched}
                              inWatchlist={watchlistIds.has(matched.id)}
                              progressPercent={pct}
                              onSelect={handleSelectMovie}
                              onPlay={(m) => handlePlayMovie(m, 'movie', entry.progressSeconds)}
                              onToggleWatchlist={(m) => void handleToggleWatchlist(m)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Full Movies Catalog Grid (No Category Grouping) */}
                  <div>
                    <div className="flex items-baseline justify-between gap-4 mb-5 border-b border-[#1E1E1E] pb-3">
                      <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
                        All Movies
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentView('browse');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-xs font-semibold text-[#BDBDBD] hover:text-[#E50914] transition-colors cursor-pointer"
                      >
                        Browse All
                      </button>
                    </div>
                    {allMovies.length === 0 ? (
                      <div className="bg-[#151515] border border-[#262626] rounded-xl p-10 text-center">
                        <p className="text-base font-medium text-[#FFFFFF]">
                          No movies published yet
                        </p>
                        <p className="mt-1.5 text-sm text-[#BDBDBD]">
                          Upload your first movie or embed code in the Admin Portal to start streaming.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
                        {allMovies.map((movie) => (
                          <MovieCard
                            key={movie.id}
                            movie={movie}
                            inWatchlist={watchlistIds.has(movie.id)}
                            progressPercent={getProgressPercent(movie)}
                            onSelect={handleSelectMovie}
                            onPlay={(m) => handlePlayMovie(m, 'movie')}
                            onToggleWatchlist={(m) => void handleToggleWatchlist(m)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

                  {showAds && (
                    <div className="flex flex-col gap-8 pt-4 border-t border-[#1E1E1E]">
                      <NativeBannerAd />
                      <div className="flex flex-wrap items-center justify-center gap-6">
                        <BannerAdSlot variant="300x250" />
                        <BannerAdSlot variant={isTabletOrDesktop ? '468x60' : '320x50'} />
                      </div>
                    </div>
                  )}
                </div>

                {showAds && isLargeDesktop && (
                  <aside
                    aria-label="Sponsored sidebar"
                    className="w-[184px] shrink-0 flex flex-col items-center gap-6 sticky top-24"
                  >
                    <BannerAdSlot variant="160x600" />
                    <BannerAdSlot variant="160x300" />
                  </aside>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Clean Solid Footer */}
      <footer className="bg-[#151515] border-t border-[#262626] mt-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <span className="font-display text-xl font-bold text-[#FFFFFF]">MovieVault</span>
            <p className="mt-1 text-xs text-[#BDBDBD]">
              © 2026 MovieVault Streaming. All rights reserved.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#BDBDBD]">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="hover:text-[#FFFFFF] cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('browse')}
              className="hover:text-[#FFFFFF] cursor-pointer"
            >
              Browse
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('mylist')}
              className="hover:text-[#FFFFFF] cursor-pointer"
            >
              My List
            </button>

          </div>
        </div>
      </footer>

      {/* Video Player Modal */}
      {playerState && (
        <VideoPlayerModal
          movie={playerState.movie}
          initialMode={playerState.mode}
          initialProgressSeconds={playerState.resumeSeconds}
          showAds={showAds}
          onClose={() => setPlayerState(null)}
          onProgressUpdate={(m, prog, dur) => void handleProgressUpdate(m, prog, dur)}
        />
      )}

      {/* Free Plan Task Verification Modal */}
      {pendingTaskPlay && (
        <TaskVerificationModal
          movie={pendingTaskPlay.movie}
          onClose={() => setPendingTaskPlay(null)}
          onUnlocked={handleTaskUnlockComplete}
          onGoPremiere={() => {
            setPendingTaskPlay(null);
            handleNavigate('premiere');
          }}
        />
      )}

      {/* Auth Modal */}
      {showAuthModal && <AuthModal onClose={() => setShowAuthModal(false)} />}

      {/* Non-Blocking Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 bg-[#202020] border border-[#E50914] text-[#FFFFFF] px-4 py-3 rounded-lg text-sm font-medium shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StreamingApp />
    </ErrorBoundary>
  );
}
