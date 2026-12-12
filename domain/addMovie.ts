import { err, ok, type Result } from "./error";
import { canonicalizeTag, ratingFirst, type Movie, type NewMovie } from "./movie";
import type { MovieRepository } from "./repository";

const MIN_YEAR = 1888;
const MAX_YEAR = 2100;

export class AddMovie {
  constructor(private readonly repo: MovieRepository) {}

  async execute(draft: NewMovie): Promise<Result<Movie>> {
    const title = draft.title.trim();
    if (title.length === 0) {
      return err({ kind: "empty_title" });
    }
    if (!Number.isInteger(draft.year) || draft.year < MIN_YEAR || draft.year > MAX_YEAR) {
      return err({ kind: "year_out_of_range" });
    }
    // The file keeps the entered order. The returned movie shows the score first.
    const saved = await this.repo.add({
      title,
      year: draft.year,
      watched: draft.watched,
      tags: normalizeTags(draft.tags),
    });
    if (!saved.ok) {
      return saved;
    }
    return ok(ratingFirst(saved.value));
  }
}

function normalizeTags(tags: string[]): string[] {
  const normalized: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag.length === 0) {
      continue;
    }
    // A score is stored without spaces, so `8 / 10` and `8/10` are one tag.
    const canonical = canonicalizeTag(tag);
    if (normalized.includes(canonical)) {
      continue;
    }
    normalized.push(canonical);
  }
  return normalized;
}
