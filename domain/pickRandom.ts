import { ok, type Result } from "./error";
import { ratingFirst, scoreOf, type Movie } from "./movie";
import type { MovieRepository } from "./repository";

export type RandomQuery = {
  /** `null` keeps both watched and unwatched films. */
  watched: boolean | null;
  count: number;
  yearFrom: number | null;
  yearExact: number | null;
  yearTo: number | null;
  tag: string | null;
  /**
   * `null` keeps every film, `false` keeps films with no score,
   * `true` keeps any score, and a number keeps that score.
   */
  rated: boolean | number | null;
};

export interface IndexPicker {
  pick(len: number): number | null;
}

export class PickRandomMovie {
  constructor(
    private readonly repo: MovieRepository,
    private readonly picker: IndexPicker,
  ) {}

  async execute(query: RandomQuery): Promise<Result<Movie[]>> {
    const listed = await this.repo.list();
    if (!listed.ok) {
      return listed;
    }
    const pool = listed.value.movies.map(ratingFirst).filter((movie) => isCandidate(movie, query));
    const picked: Movie[] = [];
    const remaining = [...pool];
    while (picked.length < query.count) {
      const index = this.picker.pick(remaining.length);
      if (index === null) {
        break;
      }
      const movie = remaining[index];
      if (movie === undefined) {
        break;
      }
      remaining.splice(index, 1);
      picked.push(movie);
    }
    return ok(picked);
  }
}

function isCandidate(movie: Movie, query: RandomQuery): boolean {
  if (query.watched !== null && movie.watched !== query.watched) {
    return false;
  }
  if (!inYears(movie, query)) {
    return false;
  }
  if (!matchesRating(movie, query.rated)) {
    return false;
  }
  return hasTag(movie, query.tag);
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

function inYears(movie: Movie, query: RandomQuery): boolean {
  const from = query.yearFrom;
  const exact = query.yearExact;
  const to = query.yearTo;
  if (from === null && exact === null && to === null) {
    return true;
  }
  if (from !== null && to !== null && from > to) {
    return false;
  }
  // A year bound cannot include a film that never recorded one.
  if (movie.year === null) {
    return false;
  }
  if (exact !== null && movie.year !== exact) {
    return false;
  }
  if (from !== null && movie.year < from) {
    return false;
  }
  if (to !== null && movie.year > to) {
    return false;
  }
  return true;
}

/** A blank tag means the whole pool. Any other tag must equal a shown tag. */
function hasTag(movie: Movie, tag: string | null): boolean {
  if (tag === null || tag.trim() === "") {
    return true;
  }
  return movie.tags.includes(tag);
}
