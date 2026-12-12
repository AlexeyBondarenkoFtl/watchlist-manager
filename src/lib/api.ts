import {
  addMovie,
  exportLibrary,
  importLibrary,
  listMovies,
  randomMovie,
  setWatched,
  type Answer,
  type ImportReport,
  type LibraryDocument,
  type MovieFilters,
  type Rarity,
  type SortKey,
} from "../../host/library";
import type { MovieBody, MovieListBody } from "../../host/present";

export type Movie = MovieBody;
export type MovieList = MovieListBody;
export type { ImportReport, LibraryDocument, MovieFilters, Rarity, SortKey };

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
  setWatched: (id: string, watched: boolean) => unwrap(setWatched(id, watched)),
  randomMovie: (yearFrom: number | null, yearTo: number | null) =>
    unwrap(randomMovie(yearFrom, yearTo)),
  importLibrary: (files: LibraryDocument[]) => unwrap(importLibrary(files)),
  exportLibrary: () => unwrap(exportLibrary()),
};
