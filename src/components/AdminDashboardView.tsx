import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Check, Crown, Edit3, ImagePlus, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { db, handleFirestoreError, OperationType, PRIMARY_ADMIN_EMAIL } from '../firebase';
import {
  type Movie,
  type MovieCategory,
  type PremierePricing,
  type VideoSourceType,
} from '../types/movie';
import {
  compressThumbnailFile,
  isSafeImageUrlOrDataUrl,
  isSafeMediaUrl,
  normalizeEmbedUrl,
  parseEmbedInput,
  slugifyMovieId,
} from '../utils/media';

interface AdminDashboardViewProps {
  user: User | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  firestoreMovies: Movie[];
  premierePricing: PremierePricing;
  onOpenAuth: () => void;
  onSelectMovie: (movie: Movie) => void;
}

const PRESET_POSTERS = [
  { label: 'Harbor Thriller Still', url: '/src/assets/images/hero_featured_backdrop_1796232558752.jpg' },
  { label: 'Orbital Sci-Fi Poster', url: '/src/assets/images/poster_sci_fi_odyssey_1796232559117.jpg' },
  { label: 'Night Action Poster', url: '/src/assets/images/poster_action_noir_1796232559545.jpg' },
  { label: 'Glass Conservatory Drama', url: '/src/assets/images/poster_drama_conservatory_1796232559557.jpg' },
  { label: 'Hollow Timber Horror', url: '/src/assets/images/poster_horror_timber_1796232559013.jpg' },
  { label: 'Lisbon Romance Poster', url: '/src/assets/images/poster_romance_lisbon_1796232559257.jpg' },
];

function formatUploadedAt(ms?: number): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export function AdminDashboardView({
  user,
  isAdmin,
  firestoreMovies,
  premierePricing,
  onOpenAuth,
  onSelectMovie,
}: AdminDashboardViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<MovieCategory>('Action');
  const [releaseYear, setReleaseYear] = useState<number>(2026);
  const [rating, setRating] = useState<number>(8.5);
  const [maturityRating, setMaturityRating] = useState('PG-13');
  const [durationMinutes, setDurationMinutes] = useState<number>(124);
  const [director, setDirector] = useState('');
  const [castInput, setCastInput] = useState('');
  const [posterUrl, setPosterUrl] = useState(PRESET_POSTERS[1].url);
  const [backdropUrl, setBackdropUrl] = useState(PRESET_POSTERS[0].url);
  const [videoType, setVideoType] = useState<VideoSourceType>('mp4');
  const [videoUrl, setVideoUrl] = useState(
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4'
  );
  const [trailerType, setTrailerType] = useState<VideoSourceType>('mp4');
  const [trailerUrl, setTrailerUrl] = useState('');
  const [thumbnailUploading, setThumbnailUploading] = useState(false);
  const [featured, setFeatured] = useState(false);
  const [isPublished, setIsPublished] = useState(true);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deletingSelected, setDeletingSelected] = useState(false);

  const [weeklyPriceInput, setWeeklyPriceInput] = useState(
    premierePricing.weeklyPrice.toFixed(2)
  );
  const [monthlyPriceInput, setMonthlyPriceInput] = useState(
    premierePricing.monthlyPrice.toFixed(2)
  );
  const [annualPriceInput, setAnnualPriceInput] = useState(
    premierePricing.annualPrice.toFixed(2)
  );
  const [currencySymbolInput, setCurrencySymbolInput] = useState(
    premierePricing.currencySymbol
  );
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingMsg, setPricingMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setWeeklyPriceInput(premierePricing.weeklyPrice.toFixed(2));
    setMonthlyPriceInput(premierePricing.monthlyPrice.toFixed(2));
    setAnnualPriceInput(premierePricing.annualPrice.toFixed(2));
    setCurrencySymbolInput(premierePricing.currencySymbol);
  }, [
    premierePricing.annualPrice,
    premierePricing.currencySymbol,
    premierePricing.monthlyPrice,
    premierePricing.weeklyPrice,
  ]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory('Action');
    setReleaseYear(2026);
    setRating(8.5);
    setMaturityRating('PG-13');
    setDurationMinutes(124);
    setDirector('');
    setCastInput('');
    setPosterUrl(PRESET_POSTERS[1].url);
    setBackdropUrl(PRESET_POSTERS[0].url);
    setVideoType('mp4');
    setVideoUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4');
    setTrailerType('mp4');
    setTrailerUrl('');
    setFeatured(false);
    setIsPublished(true);
  };

  const loadMovieIntoForm = (movie: Movie) => {
    setEditingId(movie.id);
    setTitle(movie.title);
    setDescription(movie.description);
    setCategory(movie.category);
    setReleaseYear(movie.releaseYear);
    setRating(movie.rating);
    setMaturityRating(movie.maturityRating);
    setDurationMinutes(movie.durationMinutes);
    setDirector(movie.director);
    setCastInput(movie.cast.join(', '));
    setPosterUrl(movie.posterUrl);
    setBackdropUrl(movie.backdropUrl);
    setVideoType(movie.videoType);
    setVideoUrl(movie.videoUrl);
    setTrailerType(movie.trailerType);
    setTrailerUrl(movie.trailerUrl);
    setFeatured(movie.featured);
    setIsPublished(movie.isPublished);
    setStatusMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleThumbnailFileUpload = async (file: File | null) => {
    if (!file) return;
    setStatusMsg(null);
    setThumbnailUploading(true);
    try {
      const dataUrl = await compressThumbnailFile(file);
      setPosterUrl(dataUrl);
      setBackdropUrl(dataUrl);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload thumbnail image.',
      });
    } finally {
      setThumbnailUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setStatusMsg(null);

    const cleanTitle = title.trim();
    if (cleanTitle.length < 1 || cleanTitle.length > 140) {
      setStatusMsg({ type: 'err', text: 'Title must be between 1 and 140 characters.' });
      return;
    }

    const rawDesc = description.trim();
    const cleanDesc =
      rawDesc.length >= 10
        ? rawDesc.slice(0, 2000)
        : `Watch ${cleanTitle} in full high-definition streaming quality on MovieVault.`;
    const cleanDirector = (director.trim() || 'MovieVault Studio').slice(0, 120);
    let cleanVideo = videoUrl.trim();
    let cleanTrailer = trailerUrl.trim();
    const cleanPoster = posterUrl.trim() || PRESET_POSTERS[1].url;
    const cleanBackdrop = backdropUrl.trim() || cleanPoster;

    let resolvedVideoType = videoType;
    if (parseEmbedInput(cleanVideo).isIframeTag || resolvedVideoType === 'embed') {
      const normalized = normalizeEmbedUrl(cleanVideo);
      if (!normalized) {
        setStatusMsg({
          type: 'err',
          text: 'Could not extract a valid HTTPS embed URL from the video source.',
        });
        return;
      }
      cleanVideo = normalized;
      resolvedVideoType = 'embed';
    } else if (!isSafeMediaUrl(cleanVideo)) {
      setStatusMsg({ type: 'err', text: 'Video URL must be a valid HTTPS/HTTP stream or embed URL.' });
      return;
    }

    let resolvedTrailerType = trailerType;
    if (cleanTrailer) {
      if (parseEmbedInput(cleanTrailer).isIframeTag || resolvedTrailerType === 'embed') {
        const normalizedTrailer = normalizeEmbedUrl(cleanTrailer);
        if (!normalizedTrailer) {
          setStatusMsg({
            type: 'err',
            text: 'Could not extract a valid HTTPS embed URL from the trailer source.',
          });
          return;
        }
        cleanTrailer = normalizedTrailer;
        resolvedTrailerType = 'embed';
      } else if (!isSafeMediaUrl(cleanTrailer)) {
        setStatusMsg({ type: 'err', text: 'Trailer URL must be a valid HTTPS/HTTP URL.' });
        return;
      }
    }

    if (cleanPoster && !isSafeImageUrlOrDataUrl(cleanPoster)) {
      setStatusMsg({
        type: 'err',
        text: 'Thumbnail must be an uploaded image file, asset path, or valid HTTPS image URL.',
      });
      return;
    }

    const parsedCast = castInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10)
      .map((s) => s.slice(0, 80));

    const payload = {
      title: cleanTitle,
      description: cleanDesc,
      category,
      releaseYear: Math.min(2035, Math.max(1900, Math.round(releaseYear))),
      rating: Math.min(10, Math.max(0, Number(rating.toFixed(1)))),
      maturityRating: maturityRating.trim().slice(0, 16) || 'PG-13',
      durationMinutes: Math.min(600, Math.max(1, Math.round(durationMinutes))),
      director: cleanDirector,
      cast: parsedCast,
      posterUrl: cleanPoster.slice(0, 250000),
      backdropUrl: cleanBackdrop.slice(0, 250000),
      videoType: resolvedVideoType,
      videoUrl: cleanVideo.slice(0, 1000),
      trailerType: resolvedTrailerType,
      trailerUrl: cleanTrailer.slice(0, 1000),
      featured,
      isPublished,
      updatedAt: serverTimestamp(),
    };

    setSaving(true);
    try {
      if (editingId) {
        const path = `movies/${editingId}`;
        try {
          await updateDoc(doc(db, 'movies', editingId), payload);
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
        setStatusMsg({ type: 'ok', text: `Updated "${cleanTitle}" in the streaming catalog.` });
      } else {
        const newId = slugifyMovieId(cleanTitle);
        const path = `movies/${newId}`;
        try {
          await setDoc(doc(db, 'movies', newId), {
            ...payload,
            uploadedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
        setStatusMsg({ type: 'ok', text: `Published "${cleanTitle}" to the streaming catalog.` });
      }
      resetForm();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save movie.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMovie = async (movieId: string) => {
    const path = `movies/${movieId}`;
    try {
      await deleteDoc(doc(db, 'movies', movieId));
      setConfirmDeleteId(null);
      if (editingId === movieId) resetForm();
      setStatusMsg({ type: 'ok', text: 'Film deleted from catalog.' });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const toggleSelectRow = (movieId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(movieId)) {
        next.delete(movieId);
      } else {
        next.add(movieId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === firestoreMovies.length && firestoreMovies.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(firestoreMovies.map((m) => m.id)));
    }
  };

  const handleDeleteSelected = async () => {
    if (!user || !isAdmin || selectedIds.size === 0) return;
    setDeletingSelected(true);
    try {
      const batch = writeBatch(db);
      for (const id of selectedIds) {
        batch.delete(doc(db, 'movies', id));
      }
      await batch.commit();
      if (editingId && selectedIds.has(editingId)) {
        resetForm();
      }
      const count = selectedIds.size;
      setSelectedIds(new Set());
      setStatusMsg({ type: 'ok', text: `Deleted ${count} selected film${count === 1 ? '' : 's'} from catalog.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'movies');
    } finally {
      setDeletingSelected(false);
    }
  };

  const handleSavePricing = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setPricingMsg(null);

    const parsedWeekly = Number(weeklyPriceInput);
    const parsedMonthly = Number(monthlyPriceInput);
    const parsedAnnual = Number(annualPriceInput);
    const rawSymbol = currencySymbolInput.trim().slice(0, 6);
    const cleanSymbol = rawSymbol === '$' ? 'ZAR' : rawSymbol;

    if (!cleanSymbol) {
      setPricingMsg({ type: 'err', text: 'Enter a currency code or symbol (for example ZAR or R).' });
      return;
    }
    if (!Number.isFinite(parsedWeekly) || parsedWeekly < 0 || parsedWeekly > 9999.99) {
      setPricingMsg({ type: 'err', text: 'Weekly price must be between 0 and 9999.99.' });
      return;
    }
    if (!Number.isFinite(parsedMonthly) || parsedMonthly < 0 || parsedMonthly > 9999.99) {
      setPricingMsg({ type: 'err', text: 'Monthly price must be between 0 and 9999.99.' });
      return;
    }
    if (!Number.isFinite(parsedAnnual) || parsedAnnual < 0 || parsedAnnual > 99999.99) {
      setPricingMsg({ type: 'err', text: 'Annual price must be between 0 and 99999.99.' });
      return;
    }

    const weeklyRounded = Number(parsedWeekly.toFixed(2));
    const monthlyRounded = Number(parsedMonthly.toFixed(2));
    const annualRounded = Number(parsedAnnual.toFixed(2));
    const prefix = /^[A-Za-z]{2,}$/.test(cleanSymbol) ? `${cleanSymbol} ` : cleanSymbol;

    setSavingPricing(true);
    try {
      await setDoc(doc(db, 'settings', 'pricing'), {
        weeklyPrice: weeklyRounded,
        monthlyPrice: monthlyRounded,
        annualPrice: annualRounded,
        currencySymbol: cleanSymbol,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      setPricingMsg({
        type: 'ok',
        text: `Updated Premiere pricing to ${prefix}${weeklyRounded.toFixed(2)}/week, ${prefix}${monthlyRounded.toFixed(2)}/month, and ${prefix}${annualRounded.toFixed(2)}/year.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/pricing');
    } finally {
      setSavingPricing(false);
    }
  };

  if (!user) {
    return (
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-16">
        <div className="max-w-xl mx-auto bg-[#151515] border border-[#2A2A2A] rounded-xl p-8 text-center">
          <ShieldCheck className="w-10 h-10 text-[#E50914] mx-auto" />
          <h1 className="mt-4 font-display text-3xl font-bold text-[#FFFFFF]">
            Catalog Administration
          </h1>
          <p className="mt-2 text-sm text-[#BDBDBD] leading-relaxed">
            Sign in with an authorized curator account to upload films, manage posters, configure video streams, and feature premieres.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-6 px-6 py-3 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Sign In to Admin Portal
          </button>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-16">
        <div className="max-w-xl mx-auto bg-[#151515] border border-[#2A2A2A] rounded-xl p-8">
          <h1 className="font-display text-3xl font-bold text-[#FFFFFF]">
            Curator Access Required
          </h1>
          <p className="mt-3 text-sm text-[#BDBDBD] leading-relaxed">
            Signed in as <span className="text-[#FFFFFF] font-medium">{user.email}</span> (UID:{' '}
            <span className="font-mono text-xs text-[#FFFFFF]">{user.uid}</span>). Uploading and editing catalog titles is restricted to verified administrators ({PRIMARY_ADMIN_EMAIL} or granted curators).
          </p>
        </div>
      </section>
    );
  }

  const orderedMovies = [...firestoreMovies].sort((a, b) => {
    const aTime = a.createdAtMs ?? 0;
    const bTime = b.createdAtMs ?? 0;
    if (bTime !== aTime) return bTime - aTime;
    const aUpd = a.updatedAtMs ?? 0;
    const bUpd = b.updatedAtMs ?? 0;
    if (bUpd !== aUpd) return bUpd - aUpd;
    return b.releaseYear - a.releaseYear || b.rating - a.rating;
  });

  const newReleaseIds = new Map<string, number>();
  orderedMovies
    .filter((m) => m.isPublished)
    .slice(0, 3)
    .forEach((m, index) => {
      newReleaseIds.set(m.id, index + 1);
    });

  const publishedCount = firestoreMovies.filter((m) => m.isPublished).length;
  const featuredCount = firestoreMovies.filter((m) => m.featured).length;

  return (
    <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10 flex flex-col gap-10">
      {/* Header & Summary Metrics */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#222222] pb-6">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#E50914]">
            Catalog Administration
          </p>
          <h1 className="mt-1 font-display text-4xl font-bold text-[#FFFFFF]">
            Studio Upload & Library Manager
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="bg-[#151515] border border-[#2A2A2A] rounded-lg px-4 py-2.5">
            <span className="block text-[11px] text-[#BDBDBD]">Firestore Titles</span>
            <span className="font-mono text-lg font-bold text-[#FFFFFF] tabular-nums">
              {firestoreMovies.length}
            </span>
          </div>
          <div className="bg-[#151515] border border-[#2A2A2A] rounded-lg px-4 py-2.5">
            <span className="block text-[11px] text-[#BDBDBD]">Published</span>
            <span className="font-mono text-lg font-bold text-[#FFFFFF] tabular-nums">
              {publishedCount}
            </span>
          </div>
          <div className="bg-[#151515] border border-[#2A2A2A] rounded-lg px-4 py-2.5">
            <span className="block text-[11px] text-[#BDBDBD]">Featured</span>
            <span className="font-mono text-lg font-bold text-[#FFFFFF] tabular-nums">
              {featuredCount}
            </span>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-4 rounded-xl border text-sm ${
            statusMsg.type === 'ok'
              ? 'bg-[#151515] border-[#333333] text-[#FFFFFF]'
              : 'bg-[#2A1215] border-[#E50914] text-[#FFFFFF]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Upload / Edit Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-[#151515] border border-[#262626] rounded-xl p-6 sm:p-8 flex flex-col gap-6"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-bold text-[#FFFFFF]">
            {editingId ? 'Edit Film Entry' : 'Upload New Film'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-[#BDBDBD] hover:text-[#FFFFFF] cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div>
          <label htmlFor="adm-title" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
            Movie Title *
          </label>
          <input
            id="adm-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            placeholder="e.g. Meridian Echo"
            className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
          />
        </div>

        {/* Film Thumbnail Upload */}
        <div className="pt-2 border-t border-[#242424] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="adm-thumb"
              className="inline-flex items-center gap-2 text-xs font-medium text-[#BDBDBD]"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#E50914]" aria-hidden="true" />
              <span>Film Thumbnail</span>
            </label>
            <select
              value={PRESET_POSTERS.some((p) => p.url === posterUrl) ? posterUrl : ''}
              onChange={(e) => {
                if (e.target.value) {
                  setPosterUrl(e.target.value);
                  setBackdropUrl(e.target.value);
                }
              }}
              aria-label="Choose preset thumbnail"
              className="px-2.5 py-1 bg-[#080808] border border-[#2E2E2E] rounded text-xs text-[#FFFFFF]"
            >
              <option value="">Custom Thumbnail</option>
              {PRESET_POSTERS.map((preset) => (
                <option key={preset.url} value={preset.url}>
                  Preset: {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <div className="w-20 h-28 rounded-lg overflow-hidden bg-[#080808] border border-[#2E2E2E] shrink-0">
              {posterUrl && isSafeImageUrlOrDataUrl(posterUrl) ? (
                <img
                  src={posterUrl}
                  alt="Film thumbnail preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[11px] text-[#BDBDBD] text-center p-1">
                  No Preview
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-col gap-2.5 min-w-0">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="adm-thumb"
                  type="text"
                  value={posterUrl.startsWith('data:') ? '' : posterUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setPosterUrl(nextUrl);
                    setBackdropUrl(nextUrl);
                  }}
                  placeholder={
                    posterUrl.startsWith('data:')
                      ? 'Uploaded thumbnail image ready (or paste a new image URL)'
                      : 'Paste thumbnail image URL or upload an image file'
                  }
                  className="flex-1 px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
                />

                <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{thumbnailUploading ? 'Uploading...' : 'Upload Thumbnail'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={thumbnailUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      void handleThumbnailFileUpload(file);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-[11px] text-[#BDBDBD]">
                {posterUrl.startsWith('data:')
                  ? 'Custom thumbnail image uploaded and optimized for streaming cards.'
                  : 'Upload a JPG, PNG, or WebP thumbnail from your device or paste an HTTPS image link.'}
              </p>
            </div>
          </div>
        </div>

        {/* Stream Source */}
        <div className="pt-2 border-t border-[#242424]">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label htmlFor="adm-vurl" className="text-xs font-medium text-[#BDBDBD]">
                Full Film Source *
              </label>
              <select
                value={videoType}
                onChange={(e) => setVideoType(e.target.value as VideoSourceType)}
                aria-label="Full film source type"
                className="px-2.5 py-1 bg-[#080808] border border-[#2E2E2E] rounded text-xs text-[#FFFFFF]"
              >
                <option value="mp4">HTML5 MP4</option>
                <option value="embed">Authorized Embed Link</option>
              </select>
            </div>
            <input
              id="adm-vurl"
              type="text"
              required
              value={videoUrl}
              onChange={(e) => {
                const raw = e.target.value;
                if (/<iframe\b/i.test(raw)) {
                  setVideoType('embed');
                  const extracted = normalizeEmbedUrl(raw);
                  setVideoUrl(extracted || raw);
                } else {
                  setVideoUrl(raw);
                }
              }}
              placeholder={
                videoType === 'mp4'
                  ? 'https://example.com/film.mp4'
                  : 'Paste <iframe> embed code or YouTube/Vimeo link'
              }
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
            />
            {videoType === 'embed' && (
              <p className="text-[11px] text-[#BDBDBD]">
                Paste an authorized &lt;iframe&gt; embed snippet or URL — player width and height auto-resize to fit every screen.
              </p>
            )}
          </div>
        </div>

        {/* Visibility Flags & Submit */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#242424]">
          <div className="flex flex-wrap items-center gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-[#FFFFFF] cursor-pointer">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="w-4 h-4 accent-[#E50914]"
              />
              Feature in Hero Showcase
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-[#FFFFFF] cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="w-4 h-4 accent-[#E50914]"
              />
              Published in Catalog
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-60 text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Film'}
          </button>
        </div>
      </form>

      {/* Published Firestore Catalog Table */}
      <div className="bg-[#151515] border border-[#262626] rounded-xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h2 className="font-display text-2xl font-bold text-[#FFFFFF]">
            Managed Firestore Films
          </h2>
          {selectedIds.size > 0 && (
            <button
              type="button"
              disabled={deletingSelected}
              onClick={() => void handleDeleteSelected()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-60 text-[#FFFFFF] text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deletingSelected ? 'Removing...' : `Delete Selected (${selectedIds.size})`}
            </button>
          )}
        </div>
        {firestoreMovies.length === 0 ? (
          <p className="text-sm text-[#BDBDBD]">
            No films published in Firestore yet. Upload a film above to add it to your streaming catalog.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#2A2A2A] text-xs font-mono text-[#BDBDBD]">
                  <th className="py-3 pr-3 w-8">
                    <input
                      type="checkbox"
                      checked={firestoreMovies.length > 0 && selectedIds.size === firestoreMovies.length}
                      onChange={toggleSelectAll}
                      aria-label="Select all films"
                      className="w-4 h-4 accent-[#E50914] cursor-pointer"
                    />
                  </th>
                  <th className="py-3 pr-4">Title</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Year</th>
                  <th className="py-3 px-4">Rating</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222222] text-sm">
                {orderedMovies.map((movie) => {
                  const newReleaseRank = newReleaseIds.get(movie.id);
                  return (
                  <tr key={movie.id} className="hover:bg-[#1B1B1B]">
                    <td className="py-3.5 pr-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(movie.id)}
                        onChange={() => toggleSelectRow(movie.id)}
                        aria-label={`Select ${movie.title}`}
                        className="w-4 h-4 accent-[#E50914] cursor-pointer"
                      />
                    </td>
                    <td className="py-3.5 pr-4 font-semibold text-[#FFFFFF]">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectMovie(movie)}
                          className="hover:text-[#E50914] text-left cursor-pointer"
                        >
                          {movie.title}
                        </button>
                        {newReleaseRank && (
                          <span className="px-2 py-0.5 bg-[#E50914] text-[#FFFFFF] text-[10px] font-mono font-semibold rounded">
                            New Release #{newReleaseRank}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-[#BDBDBD]">{movie.category}</td>
                    <td className="py-3.5 px-4 text-[#BDBDBD] tabular-nums">{movie.releaseYear}</td>
                    <td className="py-3.5 px-4 text-[#FFFFFF] tabular-nums">
                      {movie.rating.toFixed(1)}
                    </td>
                    <td className="py-3.5 px-4 text-[#BDBDBD] uppercase text-xs font-mono">
                      {movie.videoType}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#BDBDBD] whitespace-nowrap tabular-nums">
                      {formatUploadedAt(movie.createdAtMs)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#BDBDBD]">
                      {movie.isPublished ? 'Published' : 'Draft'}
                      {movie.featured ? ' · Featured' : ''}
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => loadMovieIntoForm(movie)}
                          className="p-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] rounded-lg cursor-pointer"
                          aria-label={`Edit ${movie.title}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === movie.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteMovie(movie.id)}
                              className="px-2.5 py-1.5 bg-[#E50914] text-[#FFFFFF] text-xs font-semibold rounded cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1.5 bg-[#202020] text-[#BDBDBD] text-xs rounded cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(movie.id)}
                            className="p-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#BDBDBD] hover:text-[#E50914] rounded-lg cursor-pointer"
                            aria-label={`Delete ${movie.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Premiere Membership Pricing Editor */}
      <form
        onSubmit={(e) => void handleSavePricing(e)}
        className="bg-[#151515] border border-[#262626] rounded-xl p-6 sm:p-8 flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-[#E50914]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-2xl font-bold text-[#FFFFFF]">
                Premiere Plan Pricing
              </h2>
              <p className="text-xs text-[#BDBDBD] mt-0.5">
                Set the weekly, monthly, and annual ad-free Premiere prices shown to all members.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-[#BDBDBD] tabular-nums">
            Live:{' '}
            {/^[A-Za-z]{2,}$/.test(premierePricing.currencySymbol)
              ? `${premierePricing.currencySymbol} `
              : premierePricing.currencySymbol}
            {premierePricing.weeklyPrice.toFixed(2)}/wk ·{' '}
            {/^[A-Za-z]{2,}$/.test(premierePricing.currencySymbol)
              ? `${premierePricing.currencySymbol} `
              : premierePricing.currencySymbol}
            {premierePricing.monthlyPrice.toFixed(2)}/mo ·{' '}
            {/^[A-Za-z]{2,}$/.test(premierePricing.currencySymbol)
              ? `${premierePricing.currencySymbol} `
              : premierePricing.currencySymbol}
            {premierePricing.annualPrice.toFixed(2)}/yr
          </span>
        </div>

        {pricingMsg && (
          <div
            className={`p-3.5 rounded-lg border text-xs ${
              pricingMsg.type === 'ok'
                ? 'bg-[#202020] border-[#333333] text-[#FFFFFF]'
                : 'bg-[#2A1215] border-[#E50914] text-[#FFFFFF]'
            }`}
          >
            {pricingMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="adm-currency" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
              Currency (ZAR)
            </label>
            <input
              id="adm-currency"
              type="text"
              required
              maxLength={6}
              value={currencySymbolInput}
              onChange={(e) => setCurrencySymbolInput(e.target.value)}
              placeholder="ZAR"
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
            />
          </div>

          <div>
            <label htmlFor="adm-weekly-price" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
              Weekly Price
            </label>
            <input
              id="adm-weekly-price"
              type="number"
              required
              min={0}
              max={9999.99}
              step="0.01"
              value={weeklyPriceInput}
              onChange={(e) => setWeeklyPriceInput(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF] tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="adm-monthly-price" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
              Monthly Price
            </label>
            <input
              id="adm-monthly-price"
              type="number"
              required
              min={0}
              max={9999.99}
              step="0.01"
              value={monthlyPriceInput}
              onChange={(e) => setMonthlyPriceInput(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF] tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="adm-annual-price" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
              Annual Price
            </label>
            <input
              id="adm-annual-price"
              type="number"
              required
              min={0}
              max={99999.99}
              step="0.01"
              value={annualPriceInput}
              onChange={(e) => setAnnualPriceInput(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF] tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#242424]">
          <button
            type="submit"
            disabled={savingPricing}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-60 text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>{savingPricing ? 'Saving Prices...' : 'Save Premiere Prices'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
