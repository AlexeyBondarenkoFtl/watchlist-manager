import { ok, type Result } from "./error";
import { otherLayout } from "./keyboard";
import {
  canonicalizeTag,
  hasRating,
  isRating,
  MAX_YEAR,
  MIN_YEAR,
  ratingFirst,
  scoreOf,
  type Movie,
} from "./movie";
import { hasTypo, letters } from "./typo";
import { shownFace, shownRank, type RarityFilter } from "./rarity";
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
  rarity: RarityFilter | null;
  /**
   * `null` keeps every film, `false` keeps films with no score,
   * and a number keeps that score.
   */
  rated: boolean | number | null;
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
    const search = title === null ? null : searchOf(title);
    const kept = shown.filter((movie) =>
      keeps(movie, query.watched, tag, query.rarity, query.rated, search),
    );
    // The column order was applied above. A query replaces it with search rank
    // and keeps that column only as a tie-break.
    if (search !== null) {
      kept.sort((left, right) => compareSearch(left, right, search, query.sort));
    }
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
      primary = directed(rankOf(left) - rankOf(right), sort.ascending);
      break;
  }
  // A tie keeps title order ascending, including when the chosen column is descending.
  // Equal rarity ranks then follow the score: a higher score stays first either way.
  if (primary !== 0) {
    return primary;
  }
  if (sort.key === "rarity") {
    const byScore = compareScore(left, right);
    if (byScore !== 0) {
      return byScore;
    }
  }
  return compareTitle(left, right);
}

/** Higher scores first. A film with no score stays after every scored film. */
function compareScore(left: Movie, right: Movie): number {
  const leftScore = scoreOf(left.tags);
  const rightScore = scoreOf(right.tags);
  if (leftScore === null && rightScore === null) {
    return 0;
  }
  if (leftScore === null) {
    return 1;
  }
  if (rightScore === null) {
    return -1;
  }
  return rightScore - leftScore;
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

function rankOf(movie: Movie): number {
  return shownRank(movie.title, movie.year, hasRating(movie.tags), movie.rarity);
}

function faceCode(movie: Movie): RarityFilter {
  const face = shownFace(movie.title, movie.year, hasRating(movie.tags), movie.rarity);
  return face.rarity ?? "plain";
}

/** A blank tag means the whole catalog. Any other tag must equal a shown tag. */
function requestedTag(tag: string | null): string | null {
  if (tag === null || tag.trim() === "") {
    return null;
  }
  return tag;
}

/** A blank title means the whole catalog. Any other text is a search query. */
function requestedTitle(title: string | null): string | null {
  if (title === null || title.trim() === "") {
    return null;
  }
  return title.trim().toLowerCase();
}

type Search = {
  needles: string[];
  fuzzy: string[];
  year: number | null;
};

function searchOf(query: string): Search {
  const needles: string[] = [];
  for (const reading of [query, ...otherLayout(query)]) {
    const text = letters(reading);
    if (!needles.includes(text)) {
      needles.push(text);
    }
  }
  // `7 / 10` is the same score as the tag `7/10` shown after ratingFirst.
  const compact = letters(canonicalizeTag(query));
  if (!needles.includes(compact)) {
    needles.push(compact);
  }
  return { needles, fuzzy: needles.filter(allowsTypos), year: releaseYear(query) };
}

/** A year and a score stay exact: one edit would turn `1984` into `1985` and `7/10` into `8/10`. */
function allowsTypos(needle: string): boolean {
  if (isRating(canonicalizeTag(needle)) || /^\d{4}$/.test(needle)) {
    return false;
  }
  return [...needle].length > 2;
}

/** Four digits inside the typed-year bounds. `1887` stays ordinary text. */
function releaseYear(query: string): number | null {
  if (!/^\d{4}$/.test(query)) {
    return null;
  }
  const year = Number(query);
  if (year < MIN_YEAR || year > MAX_YEAR) {
    return null;
  }
  return year;
}

function keeps(
  movie: Movie,
  watched: boolean | null,
  tag: string | null,
  rarity: RarityFilter | null,
  rated: boolean | number | null,
  search: Search | null,
): boolean {
  if (watched !== null && movie.watched !== watched) {
    return false;
  }
  if (tag !== null && !movie.tags.includes(tag)) {
    return false;
  }
  if (rarity !== null && faceCode(movie) !== rarity) {
    return false;
  }
  if (!matchesRating(movie, rated)) {
    return false;
  }
  if (search !== null && !matchesSearch(movie, search)) {
    return false;
  }
  return true;
}

function matchesRating(movie: Movie, rated: boolean | number | null): boolean {
  const score = scoreOf(movie.tags);
  if (rated === null) {
    return true;
  }
  if (rated === true) {
    return score !== null;
  }
  if (rated === false) {
    return score === null;
  }
  return score === rated;
}

function matchesSearch(movie: Movie, search: Search): boolean {
  if (searchBand(movie, search) < 4) {
    return true;
  }
  // A release year keeps the rest of the catalog so neighbors can follow.
  return search.year !== null;
}

/**
 * Exact title, then a title with a typo, then an exact tag, then a tag with a
 * typo, then every other movie when the query is a release year. A title hit
 * stays ahead of a nearer year. Distance from that year orders the year band
 * and breaks ties inside an earlier band. The chosen column breaks whatever
 * is still tied.
 */
function compareSearch(left: Movie, right: Movie, search: Search, sort: Sort): number {
  const byBand = searchBand(left, search) - searchBand(right, search);
  if (byBand !== 0) {
    return byBand;
  }
  if (search.year !== null) {
    const byYear = closerYear(left, right, search.year);
    if (byYear !== 0) {
      return byYear;
    }
  }
  return compareMovies(left, right, sort);
}

function searchBand(movie: Movie, search: Search): number {
  if (includesAny(movie.title, search.needles)) {
    return 0;
  }
  if (fuzzyAny(movie.title, search.fuzzy)) {
    return 1;
  }
  if (movie.tags.some((tag) => includesAny(tag, search.needles))) {
    return 2;
  }
  if (movie.tags.some((tag) => fuzzyAny(tag, search.fuzzy))) {
    return 3;
  }
  return 4;
}

function includesAny(value: string, needles: string[]): boolean {
  const text = letters(value);
  for (const needle of needles) {
    if (text.includes(needle)) {
      return true;
    }
  }
  return false;
}

function fuzzyAny(value: string, needles: string[]): boolean {
  const text = letters(value);
  for (const needle of needles) {
    if (hasTypo(text, needle)) {
      return true;
    }
  }
  return false;
}

/** A missing year stays after every known year. Equal distances tie. */
function closerYear(left: Movie, right: Movie, year: number): number {
  if (left.year === null && right.year === null) {
    return 0;
  }
  if (left.year === null) {
    return 1;
  }
  if (right.year === null) {
    return -1;
  }
  return Math.abs(left.year - year) - Math.abs(right.year - year);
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
