import { err, ok, type Result } from "./error";
import { ratingFirst, type Movie, type MovieId } from "./movie";
import type { MovieRepository } from "./repository";

export class RateMovie {
  constructor(private readonly repo: MovieRepository) {}

  async execute(id: MovieId, score: number): Promise<Result<Movie>> {
    if (!Number.isInteger(score) || score < 1 || score > 10) {
      return err({ kind: "score_out_of_range" });
    }
    const updated = await this.repo.setRating(id, score);
    if (!updated.ok) {
      return updated;
    }
    return ok(ratingFirst(updated.value));
  }
}
