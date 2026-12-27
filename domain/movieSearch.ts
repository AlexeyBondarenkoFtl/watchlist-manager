import type { Result } from "./error";

export type MovieSuggestion = {
  title: string;
  originalTitle?: string;
  year: number | null;
  posterUrl?: string;
  imdbId?: string;
  kinopoiskUrl?: string;
};

// The remote catalog can be unavailable independently of the local library.
export interface MovieSearch {
  search(title: string, year: number | null): Promise<Result<MovieSuggestion[]>>;
}

export type KinopoiskAccess = { key: string; valid: boolean };

// Settings survive replacing the library and never travel with the movie documents.
export interface KinopoiskSettings {
  readAccess(): Promise<Result<KinopoiskAccess | null>>;
  saveAccess(access: KinopoiskAccess | null): Promise<Result<void>>;
}

export type FanartAccess = { key: string; valid: boolean; alternativePosters: boolean };

// Settings survive replacing the library and never travel with the movie documents.
export interface FanartSettings {
  readFanart(): Promise<Result<FanartAccess | null>>;
  saveFanart(access: FanartAccess | null): Promise<Result<void>>;
}

export type MovieData = {
  imdbId?: string;
  posterUrl?: string;
  kinopoiskUrl?: string;
};

// One v2.2 catalog hit carries the IMDb id, poster and Kinopoisk page.
export interface MovieDataLookup {
  findMovieData(title: string, year: number | null, kinopoiskUrl?: string): Promise<Result<MovieData | null>>;
}

// Kinopoisk search for posters does not carry an IMDb id. Lookup is a separate catalog call.
export interface ImdbLookup {
  findImdbId(title: string, year: number | null): Promise<Result<string | null>>;
}

// The v2.2 catalog carries the Kinopoisk id. Search for posters does not.
export interface KinopoiskUrlLookup {
  findKinopoiskUrl(title: string, year: number | null): Promise<Result<string | null>>;
}

// Fanart answers by IMDb id. A missing poster is null, not a refusal.
export interface AlternativePosterLookup {
  posterFor(imdbId: string): Promise<Result<string | null>>;
}
