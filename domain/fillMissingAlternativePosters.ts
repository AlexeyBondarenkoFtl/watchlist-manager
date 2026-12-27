import { ok, type Result } from "./error";
import type { AlternativePosterLookup } from "./movieSearch";
import type { MovieRepository } from "./repository";
import type { PosterProgress } from "./fillMissingMovieData";

export class FillMissingAlternativePosters {
  constructor(
    private readonly repo: MovieRepository,
    private readonly lookup: AlternativePosterLookup,
  ) {}

  async execute(
    progress: (report: PosterProgress) => void,
    signal?: AbortSignal,
  ): Promise<Result<PosterProgress>> {
    const list = await this.repo.list();
    if (!list.ok) {
      return list;
    }
    const missing = list.value.movies.filter((movie) => movie.imdbId && !movie.alternativePosterUrl);
    const report = { total: missing.length, added: 0, skipped: 0, failed: 0 };
    progress({ ...report });
    for (const movie of missing) {
      if (signal?.aborted) {
        return ok(report);
      }
      const imdbId = movie.imdbId;
      if (!imdbId) {
        report.skipped++;
        progress({ ...report });
        continue;
      }
      let found;
      try {
        found = await this.lookup.posterFor(imdbId);
      } catch (caught) {
        if (signal?.aborted) {
          return ok(report);
        }
        throw caught;
      }
      if (signal?.aborted) {
        return ok(report);
      }
      if (!found.ok) {
        report.failed++;
        progress({ ...report });
        if (found.error.kind !== "fanart_unavailable") {
          return found;
        }
        continue;
      }
      if (found.value === null) {
        report.skipped++;
      } else {
        const saved = await this.repo.fillAlternativePoster(movie, found.value);
        if (!saved.ok) {
          report.failed++;
          progress({ ...report });
          continue;
        }
        if (saved.value) {
          report.added++;
        } else {
          report.skipped++;
        }
      }
      progress({ ...report });
    }
    return ok(report);
  }
}
