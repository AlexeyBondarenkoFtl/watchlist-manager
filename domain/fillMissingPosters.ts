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

  async execute(progress: (report: PosterProgress) => void): Promise<Result<PosterProgress>> {
    const list = await this.repo.list();
    if (!list.ok) {
      return list;
    }
    const missing = list.value.movies.filter((movie) => !movie.posterUrl);
    const report = { total: missing.length, added: 0, skipped: 0, failed: 0 };
    progress({ ...report });
    for (const movie of missing) {
      const results = await this.search.search(movie.title, movie.year);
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
          return saved;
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
