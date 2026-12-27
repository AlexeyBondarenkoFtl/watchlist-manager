import { ok, type Result } from "./error";
import { ratingFirst, type Movie, type MovieId } from "./movie";
import type { MovieRepository } from "./repository";

export class ClearRating {
  constructor(private readonly repo: MovieRepository) {}

  async execute(id: MovieId): Promise<Result<Movie>> {
    const updated = await this.repo.setRating(id, null);
    if (!updated.ok) {
      return updated;
    }
    return ok(ratingFirst(updated.value));
  }
}
