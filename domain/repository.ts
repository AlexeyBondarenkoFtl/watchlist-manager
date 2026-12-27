import type { Result } from "./error";
import type { Movie, MovieId, MovieRevision, NewMovie } from "./movie";
import type { Rarity } from "./rarity";

export type MovieList = {
  movies: Movie[];
  warnings: string[];
};

// IndexedDB cannot answer synchronously. A use case waits on the promise so the
// write that replaced a stored markdown file is finished before the page hears success.
export interface MovieRepository {
  list(): Promise<Result<MovieList>>;
  add(movie: NewMovie): Promise<Result<Movie>>;
  setWatched(id: MovieId, watched: boolean): Promise<Result<Movie>>;
  revise(id: MovieId, revision: MovieRevision): Promise<Result<Movie>>;
  remove(id: MovieId): Promise<Result<void>>;
  setRating(id: MovieId, score: number | null): Promise<Result<Movie>>;
  setRarity(id: MovieId, rarity: Rarity | null): Promise<Result<Movie>>;
  /** False if the lookup no longer applies to the current document. */
  fillPoster(movie: Movie, url: string): Promise<Result<boolean>>;
  /** False if the lookup no longer applies to the current document. */
  fillImdbId(movie: Movie, imdbId: string): Promise<Result<boolean>>;
  /** False if the lookup no longer applies to the current document. */
  fillKinopoiskUrl(movie: Movie, url: string): Promise<Result<boolean>>;
  /** False if the lookup no longer applies to the current document. */
  fillAlternativePoster(movie: Movie, url: string): Promise<Result<boolean>>;
}
