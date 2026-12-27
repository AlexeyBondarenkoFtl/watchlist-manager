import { ok, type Result } from "./error";
import type { MovieDataLookup } from "./movieSearch";
import type { MovieRepository } from "./repository";

export type PosterProgress = {
  total: number;
  added: number;
  skipped: number;
  failed: number;
};

export class FillMissingMovieData {
  constructor(private readonly repo: MovieRepository, private readonly lookup: MovieDataLookup) {}

  async execute(
    progress: (report: PosterProgress) => void,
    signal?: AbortSignal,
  ): Promise<Result<PosterProgress>> {
    const list = await this.repo.list();
    if (!list.ok) {
      return list;
    }
    const missing = list.value.movies.filter((movie) => !movie.imdbId || !movie.posterUrl || !movie.kinopoiskUrl);
    const report = { total: missing.length, added: 0, skipped: 0, failed: 0 };
    progress({ ...report });
    for (const movie of missing) {
      if (signal?.aborted) {
        return ok(report);
      }
      let found;
      try {
        found = await this.lookup.findMovieData(movie.title, movie.year, movie.kinopoiskUrl);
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
        progress({ ...report });
        continue;
      }
      let wrote = false;
      let failed = false;
      if (!movie.imdbId && found.value.imdbId) {
        const saved = await this.repo.fillImdbId(movie, found.value.imdbId);
        if (!saved.ok) {
          failed = true;
        } else if (saved.value) {
          wrote = true;
        }
      }
      if (!movie.posterUrl && found.value.posterUrl) {
        const saved = await this.repo.fillPoster(movie, found.value.posterUrl);
        if (!saved.ok) {
          failed = true;
        } else if (saved.value) {
          wrote = true;
        }
      }
      if (!movie.kinopoiskUrl && found.value.kinopoiskUrl) {
        const saved = await this.repo.fillKinopoiskUrl(movie, found.value.kinopoiskUrl);
        if (!saved.ok) {
          failed = true;
        } else if (saved.value) {
          wrote = true;
        }
      }
      if (failed) {
        report.failed++;
      } else if (wrote) {
        report.added++;
      } else {
        report.skipped++;
      }
      progress({ ...report });
    }
    return ok(report);
  }
}
