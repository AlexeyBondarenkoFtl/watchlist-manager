import type { DomainError } from "../domain/error";
import type { Movie, MovieCatalog } from "../domain/index";
import { MovieId, scoreOf } from "../domain/movie";
import {
  shownFace,
  type FaceSource,
  type Rarity,
  type StoredRarity,
} from "../domain/rarity";

export type { FaceSource, Rarity, StoredRarity };

export type MovieBody = {
  id: string;
  title: string;
  year: number | null;
  posterUrl?: string;
  imdbId?: string;
  kinopoiskUrl?: string;
  alternativePosterUrl?: string;
  watched: boolean;
  tags: string[];
  /** The face on the card. Null is the plain card. */
  rarity: Rarity | null;
  pattern: number;
  source: FaceSource;
  /** What the file stores. `random` is kept so a later rarity write can replace it. */
  stored: StoredRarity | null;
  score: number | null;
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
    case "score_out_of_range":
      return "score_out_of_range";
    case "movie_not_found":
      return "movie_not_found";
    case "kinopoisk_key":
    case "kinopoisk_quota":
    case "kinopoisk_limit":
    case "kinopoisk_unavailable":
    case "fanart_key":
    case "fanart_limit":
    case "fanart_unavailable":
    case "dropbox_auth":
    case "dropbox_unavailable":
      return error.kind;
    case "io":
      return "io";
  }
}

export function presentMovie(movie: Movie): MovieBody {
  const score = scoreOf(movie.tags);
  const face = shownFace(movie.title, movie.year, movie.rarity);
  return {
    id: movie.id.asStr(),
    title: movie.title,
    year: movie.year,
    posterUrl: movie.posterUrl,
    imdbId: movie.imdbId,
    kinopoiskUrl: movie.kinopoiskUrl,
    alternativePosterUrl: movie.alternativePosterUrl,
    watched: movie.watched,
    tags: movie.tags,
    rarity: face.rarity,
    pattern: face.pattern,
    source: face.source,
    stored: movie.rarity,
    score,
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
