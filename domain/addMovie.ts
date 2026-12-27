import { err, ok, type Result } from "./error";
import { MAX_YEAR, MIN_YEAR, imdbIdOf, kinopoiskUrlOf, normalizeTags, ratingFirst, type Movie, type NewMovie } from "./movie";
import type { MovieRepository } from "./repository";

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
      posterUrl: draft.posterUrl,
      imdbId: draft.imdbId ? imdbIdOf(draft.imdbId) : undefined,
      kinopoiskUrl: draft.kinopoiskUrl ? kinopoiskUrlOf(draft.kinopoiskUrl) : undefined,
      alternativePosterUrl: draft.alternativePosterUrl,
      watched: draft.watched,
      tags: normalizeTags(draft.tags),
    });
    if (!saved.ok) {
      return saved;
    }
    return ok(ratingFirst(saved.value));
  }
}
