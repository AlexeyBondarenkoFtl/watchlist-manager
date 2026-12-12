import { ok, type Result } from "./error";
import { ratingFirst, type Movie } from "./movie";
import type { MovieRepository } from "./repository";

export type RandomQuery = {
  yearFrom: number | null;
  yearTo: number | null;
};

export interface IndexPicker {
  pick(len: number): number | null;
}

export class PickRandomMovie {
  constructor(
    private readonly repo: MovieRepository,
    private readonly picker: IndexPicker,
  ) {}

  async execute(query: RandomQuery): Promise<Result<Movie | null>> {
    const listed = await this.repo.list();
    if (!listed.ok) {
      return listed;
    }
    const pool = listed.value.movies.filter((movie) => isCandidate(movie, query));
    const index = this.picker.pick(pool.length);
    if (index === null) {
      return ok(null);
    }
    const movie = pool[index];
    if (movie === undefined) {
      return ok(null);
    }
    return ok(ratingFirst(movie));
  }
}

function isCandidate(movie: Movie, query: RandomQuery): boolean {
  if (movie.watched) {
    return false;
  }
  const from = query.yearFrom;
  const to = query.yearTo;
  if (from === null && to === null) {
    return true;
  }
  if (from !== null && to !== null && from > to) {
    return false;
  }
  // A year bound cannot include a film that never recorded one.
  if (movie.year === null) {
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
