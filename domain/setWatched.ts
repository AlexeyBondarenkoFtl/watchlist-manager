import { ok, type Result } from "./error";
import { ratingFirst, type Movie, type MovieId } from "./movie";
import type { MovieRepository } from "./repository";

export class SetWatched {
  constructor(private readonly repo: MovieRepository) {}

  async execute(id: MovieId, watched: boolean): Promise<Result<Movie>> {
    const updated = await this.repo.setWatched(id, watched);
    if (!updated.ok) {
      return updated;
    }
    return ok(ratingFirst(updated.value));
  }
}
