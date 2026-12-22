import type { Result } from "./error";

export type MovieSuggestion = {
  title: string;
  originalTitle?: string;
  year: number | null;
  posterUrl?: string;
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
