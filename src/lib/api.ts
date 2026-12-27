import {
  addMovie,
  beginDropboxConnect,
  chooseDropboxLibrary,
  clearLibrary,
  clearRating as dropRating,
  deleteMovie,
  disconnectDropbox,
  dropboxStatus,
  exportLibrary,
  fillMissingAlternativePosters,
  fillMissingImdbIds,
  fillMissingKinopoiskUrls,
  fillMissingMovieData,
  fillMissingPosters,
  fanartStatus,
  finishDropboxConnect,
  importLibrary,
  prepareImport,
  kinopoiskStatus,
  listMovies,
  randomMovie,
  rateMovie as saveRating,
  setRarity as saveRarity,
  resolveDropboxConflict,
  reviseMovie,
  saveAlternativePosters,
  saveFanartKey,
  saveKinopoiskKey,
  searchKinopoisk,
  setWatched,
  syncDropbox,
  watchDropbox,
  watchDropboxStatus,
  type Answer,
  type ConflictChoice,
  type DropboxLink,
  type ExportKind,
  type ExportPayload,
  type ImportKind,
  type ImportPreview,
  type ImportProgress,
  type ImportReport,
  type IncomingFile,
  type FanartStatus,
  type KinopoiskStatus,
  type LibraryChoice,
  type LibraryDocument,
  type MovieFilters,
  type MovieSuggestion,
  type PosterProgress,
  type RandomPick,
  type RarityFilter,
  type SortKey,
  type StoredRarity,
  type SyncReport,
} from "../../host/library";
import type { MovieBody, MovieListBody, Rarity } from "../../host/present";

export type Movie = MovieBody;
export type MovieList = MovieListBody;
export type { DropboxLink, FanartStatus, KinopoiskStatus, MovieSuggestion, PosterProgress, SyncReport };
export type { ConflictChoice, LibraryChoice };
export type { FaceSource, Rarity } from "../../host/present";
export type {
  ExportKind,
  ExportPayload,
  ImportKind,
  ImportPreview,
  ImportProgress,
  ImportReport,
  IncomingFile,
  LibraryDocument,
  MovieFilters,
  RandomPick,
  RarityFilter,
  SortKey,
  StoredRarity,
};

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "ApiError";
    this.code = code;
  }
}

async function unwrap<T>(answer: Promise<Answer<T>>): Promise<T> {
  const resolved = await answer;
  if (!resolved.ok) {
    throw new ApiError(resolved.code);
  }
  return resolved.value;
}

export const api = {
  kinopoiskStatus: () => unwrap(kinopoiskStatus()),
  saveKinopoiskKey: (key: string | null) => unwrap(saveKinopoiskKey(key)),
  fillMissingPosters: (progress: (report: PosterProgress) => void, signal?: AbortSignal) =>
    unwrap(fillMissingPosters(progress, signal)),
  fillMissingImdbIds: (progress: (report: PosterProgress) => void, signal?: AbortSignal) =>
    unwrap(fillMissingImdbIds(progress, signal)),
  fillMissingKinopoiskUrls: (progress: (report: PosterProgress) => void, signal?: AbortSignal) =>
    unwrap(fillMissingKinopoiskUrls(progress, signal)),
  fillMissingMovieData: (progress: (report: PosterProgress) => void, signal?: AbortSignal) =>
    unwrap(fillMissingMovieData(progress, signal)),
  fillMissingAlternativePosters: (progress: (report: PosterProgress) => void, signal?: AbortSignal) =>
    unwrap(fillMissingAlternativePosters(progress, signal)),
  fanartStatus: () => unwrap(fanartStatus()),
  saveFanartKey: (key: string | null) => unwrap(saveFanartKey(key)),
  saveAlternativePosters: (alternativePosters: boolean) => unwrap(saveAlternativePosters(alternativePosters)),
  searchKinopoisk: (title: string, year: number | null, signal: AbortSignal) =>
    unwrap(searchKinopoisk(title, year, signal)),
  listMovies: (key: SortKey, ascending: boolean, filters: MovieFilters = {}) =>
    unwrap(listMovies(key, ascending, filters)),
  addMovie: (
    movie: { title: string; year: number; watched: boolean; tags: string[]; posterUrl?: string },
    suggestion?: { title: string; year: number | null; imdbId?: string; kinopoiskUrl?: string },
  ) => unwrap(addMovie(movie, suggestion)),
  deleteMovie: (id: string) => unwrap(deleteMovie(id)),
  reviseMovie: (id: string, revision: { title: string; year: number | null; tags: string[] }) =>
    unwrap(reviseMovie(id, revision)),
  setWatched: (id: string, watched: boolean) => unwrap(setWatched(id, watched)),
  rateMovie: (id: string, score: number) => unwrap(saveRating(id, score)),
  clearRating: (id: string) => unwrap(dropRating(id)),
  setRarity: (id: string, rarity: Rarity | null) => unwrap(saveRarity(id, rarity)),
  randomMovie: (pick: RandomPick) => unwrap(randomMovie(pick)),
  prepareImport: (
    kind: ImportKind,
    files: IncomingFile[],
    pasted: string,
    progress?: (report: ImportProgress) => void,
  ) => unwrap(prepareImport(kind, files, pasted, progress)),
  importLibrary: (files: LibraryDocument[]) => unwrap(importLibrary(files)),
  exportLibrary: (kind: ExportKind) => unwrap(exportLibrary(kind)),
  clearLibrary: () => unwrap(clearLibrary()),
  dropboxStatus: () => unwrap(dropboxStatus()),
  beginDropboxConnect: (origin: string) => unwrap(beginDropboxConnect(origin)),
  finishDropboxConnect: (search: string) => unwrap(finishDropboxConnect(search)),
  disconnectDropbox: () => unwrap(disconnectDropbox()),
  syncDropbox: () => unwrap(syncDropbox()),
  chooseDropboxLibrary: (choice: LibraryChoice) => unwrap(chooseDropboxLibrary(choice)),
  resolveDropboxConflict: (name: string, choice: ConflictChoice) =>
    unwrap(resolveDropboxConflict(name, choice)),
  watchDropbox: (onChange: (report: SyncReport) => void) => watchDropbox(onChange),
  watchDropboxStatus: (onStatus: () => void) => watchDropboxStatus(onStatus),
};
