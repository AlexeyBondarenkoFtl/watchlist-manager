import {
  addMovie,
  deleteMovie,
  exportLibrary,
  importLibrary,
  listMovies,
  randomMovie,
  rateMovie as saveRating,
  reviseMovie,
  setWatched,
  type Answer,
  type ImportReport,
  type LibraryDocument,
  type MovieFilters,
  type RandomPick,
  type RarityFilter,
  type SortKey,
  type StoredRarity,
} from "../../host/library";
import type { MovieBody, MovieListBody } from "../../host/present";

export type Movie = MovieBody;
export type MovieList = MovieListBody;
export type { FaceSource, Rarity } from "../../host/present";
export type { ImportReport, LibraryDocument, MovieFilters, RandomPick, RarityFilter, SortKey, StoredRarity };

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
  listMovies: (key: SortKey, ascending: boolean, filters: MovieFilters = {}) =>
    unwrap(listMovies(key, ascending, filters)),
  addMovie: (movie: { title: string; year: number; watched: boolean; tags: string[] }) =>
    unwrap(addMovie(movie)),
  deleteMovie: (id: string) => unwrap(deleteMovie(id)),
  reviseMovie: (id: string, revision: { title: string; year: number | null; tags: string[] }) =>
    unwrap(reviseMovie(id, revision)),
  setWatched: (id: string, watched: boolean) => unwrap(setWatched(id, watched)),
  rateMovie: (id: string, score: number, rarity: StoredRarity | null) =>
    unwrap(saveRating(id, score, rarity)),
  randomMovie: (pick: RandomPick) => unwrap(randomMovie(pick)),
  importLibrary: (files: LibraryDocument[]) => unwrap(importLibrary(files)),
  exportLibrary: () => unwrap(exportLibrary()),
};
