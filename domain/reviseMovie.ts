import { err, ok, type Result } from "./error";
import {
  MAX_YEAR,
  MIN_YEAR,
  normalizeTags,
  ratingFirst,
  type Movie,
  type MovieId,
  type MovieRevision,
} from "./movie";
import type { MovieRepository } from "./repository";

export class ReviseMovie {
  constructor(private readonly repo: MovieRepository) {}

  async execute(id: MovieId, draft: MovieRevision): Promise<Result<Movie>> {
    const title = draft.title.trim();
    if (title.length === 0) {
      return err({ kind: "empty_title" });
    }
    if (
      draft.year !== null &&
      (!Number.isInteger(draft.year) || draft.year < MIN_YEAR || draft.year > MAX_YEAR)
    ) {
      return err({ kind: "year_out_of_range" });
    }
    const updated = await this.repo.revise(id, {
      title,
      year: draft.year,
      tags: normalizeTags(draft.tags),
    });
    if (!updated.ok) {
      return updated;
    }
    return ok(ratingFirst(updated.value));
  }
}
