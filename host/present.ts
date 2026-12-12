import type { DomainError } from "../domain/error";
import type { Movie, MovieCatalog } from "../domain/index";
import { MovieId } from "../domain/movie";
import { cardFace, rarityShare, type Rarity } from "../domain/rarity";

export type MovieBody = {
  id: string;
  title: string;
  year: number | null;
  watched: boolean;
  tags: string[];
  rarity: Rarity;
  pattern: number;
  /** Films out of 100 that land on this rarity. */
  share: number;
};

export type MovieListBody = {
  movies: MovieBody[];
  warnings: string[];
  total: number;
  watched_count: number;
  catalog_tags: string[];
};

export function errorCode(error: DomainError): string {
  switch (error.kind) {
    case "empty_title":
      return "empty_title";
    case "year_out_of_range":
      return "year_out_of_range";
    case "movie_not_found":
      return "movie_not_found";
    case "io":
      return "io";
  }
}

export function presentMovie(movie: Movie): MovieBody {
  const face = cardFace(movie.title, movie.year);
  return {
    id: movie.id.asStr(),
    title: movie.title,
    year: movie.year,
    watched: movie.watched,
    tags: movie.tags,
    rarity: face.rarity,
    pattern: face.pattern,
    share: rarityShare(face.rarity),
  };
}

export function presentList(list: MovieCatalog): MovieListBody {
  return {
    warnings: list.warnings,
    movies: list.movies.map(presentMovie),
    total: list.total,
    watched_count: list.watchedCount,
    catalog_tags: list.catalogTags,
  };
}

export function movieId(value: string): MovieId {
  return MovieId.new(value);
}
