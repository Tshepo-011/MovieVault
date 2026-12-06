export const MOVIE_CATEGORIES = [
  'Action',
  'Comedy',
  'Drama',
  'Horror',
  'Romance',
  'Thriller',
  'Sci-Fi',
] as const;

export type MovieCategory = (typeof MOVIE_CATEGORIES)[number];

export type VideoSourceType = 'mp4' | 'embed';

export interface Movie {
  id: string;
  title: string;
  description: string;
  category: MovieCategory;
  releaseYear: number;
  rating: number;
  maturityRating: string;
  durationMinutes: number;
  director: string;
  cast: string[];
  posterUrl: string;
  backdropUrl: string;
  videoType: VideoSourceType;
  videoUrl: string;
  trailerType: VideoSourceType;
  trailerUrl: string;
  featured: boolean;
  isPublished: boolean;
  uploadedBy?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
  isCuratedDefault?: boolean;
}

export interface WatchlistEntry {
  userId: string;
  movieId: string;
  title: string;
  category: MovieCategory;
  releaseYear: number;
  rating: number;
  posterUrl: string;
  addedAt?: unknown;
}

export interface WatchHistoryEntry {
  userId: string;
  movieId: string;
  title: string;
  category: MovieCategory;
  releaseYear: number;
  rating: number;
  posterUrl: string;
  progressSeconds: number;
  durationSeconds: number;
  watchedAt?: unknown;
}

export type MembershipPlan = 'free' | 'premiere';

export interface PremierePricing {
  weeklyPrice: number;
  monthlyPrice: number;
  annualPrice: number;
  currencySymbol: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'member';
  plan: MembershipPlan;
}

export interface MovieRating {
  id: string;
  userId: string;
  movieId: string;
  stars: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MovieComment {
  id: string;
  userId: string;
  movieId: string;
  authorName: string;
  text: string;
  rating: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView = 'home' | 'browse' | 'details' | 'mylist' | 'premiere' | 'admin';
