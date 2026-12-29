import type { StoredRarity } from "./rarity";

/** File name inside the library folder. The title can change later without renaming the file. */
export class MovieId {
  readonly value: string;

  private constructor(value: string) {
    this.value = value;
  }

  static new(value: string): MovieId {
    return new MovieId(value);
  }

  asStr(): string {
    return this.value;
  }
}

export type Movie = {
  id: MovieId;
  title: string;
  year: number | null;
  posterUrl?: string;
  imdbId?: string;
  kinopoiskUrl?: string;
  alternativePosterUrl?: string;
  watched: boolean;
  tags: string[];
  /** Absent until a rarity is stored. `random` is a leftover key and shows as a plain card. */
  rarity: StoredRarity | null;
};

/** A year the user can type. A file may already store a year outside this range. */
export const MIN_YEAR = 1888;
export const MAX_YEAR = 2100;

/** A movie the user is adding. The year is required here; files that already exist may omit it. */
export type NewMovie = {
  title: string;
  year: number;
  posterUrl?: string;
  imdbId?: string;
  kinopoiskUrl?: string;
  alternativePosterUrl?: string;
  watched: boolean;
  tags: string[];
};

/** IMDb ids are `tt` plus digits. Anything else is not stored. */
export function imdbIdOf(value: string): string | undefined {
  const trimmed = value.trim();
  return /^tt\d+$/i.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

/** Kinopoisk film pages are `https://www.kinopoisk.ru/film/{digits}/`. Anything else is not stored. */
export function kinopoiskUrlOf(value: string): string | undefined {
  const matched = /^https:\/\/www\.kinopoisk\.ru\/film\/(\d+)\/?$/i.exec(value.trim());
  return matched ? `https://www.kinopoisk.ru/film/${matched[1]}/` : undefined;
}

/** Title, year, and tags the user edited. The file name and the watched flag stay. */
export type MovieRevision = {
  title: string;
  year: number | null;
  tags: string[];
};

/** A score is one of `1/10` through `10/10`. Spaces inside that tag are not part of the score. */
export function isRating(tag: string): boolean {
  return (
    tag === "1/10" ||
    tag === "2/10" ||
    tag === "3/10" ||
    tag === "4/10" ||
    tag === "5/10" ||
    tag === "6/10" ||
    tag === "7/10" ||
    tag === "8/10" ||
    tag === "9/10" ||
    tag === "10/10"
  );
}

/** Drop whitespace when the tag is a score. Any other tag is returned unchanged. */
export function canonicalizeTag(tag: string): string {
  const compact = [...tag].filter((character) => !/\s/u.test(character)).join("");
  if (isRating(compact)) {
    return compact;
  }
  return tag;
}

/** Drop blanks and repeated tags. A score is stored without spaces, so `8 / 10` and `8/10` are one tag. */
export function normalizeTags(tags: string[]): string[] {
  const normalized: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag.length === 0) {
      continue;
    }
    const canonical = canonicalizeTag(tag);
    if (normalized.includes(canonical)) {
      continue;
    }
    normalized.push(canonical);
  }
  return normalized;
}

/**
 * Scores come first, without spaces, in the order they were stored.
 * Two stored spellings of the same score become one tag.
 */
export function ratingFirst(movie: Movie): Movie {
  const ratings: string[] = [];
  const rest: string[] = [];
  for (const tag of movie.tags) {
    const shown = canonicalizeTag(tag);
    if (isRating(shown)) {
      if (ratings.includes(shown)) {
        continue;
      }
      ratings.push(shown);
    } else {
      rest.push(tag);
    }
  }
  return {
    ...movie,
    tags: [...ratings, ...rest],
  };
}

/** The first stored score, after spaces are dropped. Any other tag is ignored. */
export function scoreOf(tags: readonly string[]): number | null {
  for (const tag of tags) {
    const shown = canonicalizeTag(tag);
    if (!isRating(shown)) {
      continue;
    }
    const value = Number(shown.slice(0, shown.indexOf("/")));
    if (value >= 1 && value <= 10) {
      return value;
    }
  }
  return null;
}

/**
 * `null` keeps every film, `false` keeps films with no score,
 * `true` keeps any score, and a number keeps that score.
 */
export function matchesRating(movie: Movie, rated: boolean | number | null): boolean {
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

/** One canonical score replaces every stored score. Other tags keep their order. */
export function replaceScore(tags: readonly string[], score: number): string[] {
  const rest = tags.filter((tag) => !isRating(canonicalizeTag(tag)));
  return [`${score}/10`, ...rest];
}

/** Every stored score leaves. Other tags keep their order. */
export function dropScore(tags: readonly string[]): string[] {
  return tags.filter((tag) => !isRating(canonicalizeTag(tag)));
}
