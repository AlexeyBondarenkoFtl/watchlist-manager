import type { Result } from "./error";
import type { Movie, MovieId, NewMovie } from "./movie";
import type { StoredRarity } from "./rarity";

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
  setRating(id: MovieId, score: number, rarity: StoredRarity | null): Promise<Result<Movie>>;
}
