import { ok, type Result } from "./error";
import { ratingFirst, type Movie } from "./movie";
import { cardFace, rarityRank, type Rarity } from "./rarity";
import type { MovieRepository } from "./repository";

/** The listed catalog. Counts and tags are taken before the filters run. */
export type MovieCatalog = {
  movies: Movie[];
  warnings: string[];
  total: number;
  watchedCount: number;
  catalogTags: string[];
};

export type SortKey = "title" | "watched" | "year" | "tags" | "rarity";

export type Sort = {
  key: SortKey;
  ascending: boolean;
};

export type CatalogQuery = {
  sort: Sort;
  watched: boolean | null;
  tag: string | null;
  rarity: Rarity | null;
  title: string | null;
};

export class ListMovies {
  constructor(private readonly repo: MovieRepository) {}

  async execute(query: CatalogQuery): Promise<Result<MovieCatalog>> {
    const listed = await this.repo.list();
    if (!listed.ok) {
      return listed;
    }
    const movies = [...listed.value.movies];
    movies.sort((left, right) => compareMovies(left, right, query.sort));
    // Scores move first after the comparison. The tags column still compares
    // the stored sequence, so a score in the middle does not change row order.
    // Filters then see that shown tag, so `8 / 10` matches a request for `8/10`.
    const shown = movies.map(ratingFirst);
    const total = shown.length;
    const watchedCount = shown.filter((movie) => movie.watched).length;
    const catalogTags = collectTags(shown);
    const tag = requestedTag(query.tag);
    const title = requestedTitle(query.title);
    const kept = shown.filter((movie) => keeps(movie, query.watched, tag, query.rarity, title));
    return ok({
      movies: kept,
      warnings: listed.value.warnings,
      total,
      watchedCount,
      catalogTags,
    });
  }
}

function compareMovies(left: Movie, right: Movie, sort: Sort): number {
  let primary: number;
  switch (sort.key) {
    case "title":
      primary = directed(compareTitle(left, right), sort.ascending);
      break;
    case "watched":
      primary = directed(Number(left.watched) - Number(right.watched), sort.ascending);
      break;
    case "year":
      primary = compareYear(left, right, sort.ascending);
      break;
    case "tags":
      primary = directed(compareText(tagKey(left), tagKey(right)), sort.ascending);
      break;
    case "rarity":
      primary = directed(rarityRank(rarityOf(left)) - rarityRank(rarityOf(right)), sort.ascending);
      break;
  }
  // A tie keeps title order ascending, including when the chosen column is descending.
  if (primary !== 0) {
    return primary;
  }
  return compareTitle(left, right);
}

function directed(ordering: number, ascending: boolean): number {
  if (ordering === 0) {
    return 0;
  }
  const sign = ordering < 0 ? -1 : 1;
  return ascending ? sign : -sign;
}

function compareTitle(left: Movie, right: Movie): number {
  return compareText(left.title.toLowerCase(), right.title.toLowerCase());
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function rarityOf(movie: Movie): Rarity {
  return cardFace(movie.title, movie.year).rarity;
}

/** A blank tag means the whole catalog. Any other tag must equal a shown tag. */
function requestedTag(tag: string | null): string | null {
  if (tag === null || tag.trim() === "") {
    return null;
  }
  return tag;
}

/** A blank title means the whole catalog. Any other title must occur in the movie title. */
function requestedTitle(title: string | null): string | null {
  if (title === null || title.trim() === "") {
    return null;
  }
  return title.trim().toLowerCase();
}

function keeps(
  movie: Movie,
  watched: boolean | null,
  tag: string | null,
  rarity: Rarity | null,
  title: string | null,
): boolean {
  if (watched !== null && movie.watched !== watched) {
    return false;
  }
  if (tag !== null && !movie.tags.includes(tag)) {
    return false;
  }
  if (rarity !== null && rarityOf(movie) !== rarity) {
    return false;
  }
  if (title !== null && !movie.title.toLowerCase().includes(title)) {
    return false;
  }
  return true;
}

function collectTags(movies: Movie[]): string[] {
  const tags: string[] = [];
  for (const movie of movies) {
    for (const tag of movie.tags) {
      if (!tags.includes(tag)) {
        tags.push(tag);
      }
    }
  }
  tags.sort((left, right) => compareText(left.toLowerCase(), right.toLowerCase()));
  return tags;
}

function tagKey(movie: Movie): string {
  return movie.tags.map((tag) => tag.toLowerCase()).join(", ");
}

/** A missing year stays after every known year, in both directions. */
function compareYear(left: Movie, right: Movie, ascending: boolean): number {
  if (left.year === null && right.year === null) {
    return 0;
  }
  if (left.year === null) {
    return 1;
  }
  if (right.year === null) {
    return -1;
  }
  return directed(left.year - right.year, ascending);
}
