import { ok, type Result } from "./error";
import { ratingFirst, type Movie, type MovieId } from "./movie";
import type { Rarity } from "./rarity";
import type { MovieRepository } from "./repository";

export class SetRarity {
  constructor(private readonly repo: MovieRepository) {}

  async execute(id: MovieId, rarity: Rarity | null): Promise<Result<Movie>> {
    const updated = await this.repo.setRarity(id, rarity);
    if (!updated.ok) {
      return updated;
    }
    return ok(ratingFirst(updated.value));
  }
}
