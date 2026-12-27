import { ok, type Result } from "./error";
import type { KinopoiskUrlLookup } from "./movieSearch";
import type { MovieRepository } from "./repository";
import type { PosterProgress } from "./fillMissingPosters";

export class FillMissingKinopoiskUrls {
  constructor(private readonly repo: MovieRepository, private readonly lookup: KinopoiskUrlLookup) {}

  async execute(
    progress: (report: PosterProgress) => void,
    signal?: AbortSignal,
  ): Promise<Result<PosterProgress>> {
    const list = await this.repo.list();
    if (!list.ok) {
      return list;
    }
    const missing = list.value.movies.filter((movie) => !movie.kinopoiskUrl);
    const report = { total: missing.length, added: 0, skipped: 0, failed: 0 };
    progress({ ...report });
    for (const movie of missing) {
      if (signal?.aborted) {
        return ok(report);
      }
      let found;
      try {
        found = await this.lookup.findKinopoiskUrl(movie.title, movie.year);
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
        if (found.error.kind !== "kinopoisk_unavailable") {
          return found;
        }
        continue;
      }
      if (found.value === null) {
        report.skipped++;
      } else {
        const saved = await this.repo.fillKinopoiskUrl(movie, found.value);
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
