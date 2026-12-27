import { ok, type Result } from "./error";
import type { MovieSearch } from "./movieSearch";
import type { MovieRepository } from "./repository";

export type PosterProgress = {
  total: number;
  added: number;
  skipped: number;
  failed: number;
};

function titleKey(title: string): string {
  return title.trim().toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
}

export class FillMissingPosters {
  constructor(private readonly repo: MovieRepository, private readonly search: MovieSearch) {}

  async execute(
    progress: (report: PosterProgress) => void,
    signal?: AbortSignal,
  ): Promise<Result<PosterProgress>> {
    const list = await this.repo.list();
    if (!list.ok) {
      return list;
    }
    const missing = list.value.movies.filter((movie) => !movie.posterUrl);
    const report = { total: missing.length, added: 0, skipped: 0, failed: 0 };
    progress({ ...report });
    for (const movie of missing) {
      if (signal?.aborted) {
        return ok(report);
      }
      let results;
      try {
        results = await this.search.search(movie.title, movie.year);
      } catch (caught) {
        if (signal?.aborted) {
          return ok(report);
        }
        throw caught;
      }
      if (signal?.aborted) {
        return ok(report);
      }
      if (!results.ok) {
        report.failed++;
        progress({ ...report });
        if (results.error.kind !== "kinopoisk_unavailable") {
          return results;
        }
        continue;
      }
      // A partial search hit can be a sequel, especially for notes without a year.
      const title = titleKey(movie.title);
      const match = results.value.find((hit) =>
        hit.posterUrl && (movie.year === null || hit.year === movie.year) &&
        (titleKey(hit.title) === title || titleKey(hit.originalTitle ?? "") === title)
      );
      if (!match?.posterUrl) {
        report.skipped++;
      } else {
        const saved = await this.repo.fillPoster(movie, match.posterUrl);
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
