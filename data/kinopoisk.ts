import { err, ok, type MovieSearch, type MovieSuggestion, type Result } from "../domain/index";

export class Kinopoisk implements MovieSearch {
  constructor(private readonly key: string, private readonly signal?: AbortSignal) {}

  async validate(): Promise<Result<void>> {
    const found = await this.search("кино", null);
    return found.ok ? ok(undefined) : found;
  }

  async search(title: string, year: number | null): Promise<Result<MovieSuggestion[]>> {
    const params = new URLSearchParams({ keyword: title, page: "1" });
    const response = await this.request(params);
    if (!response.ok) {
      return response;
    }
    const films = response.value.films;
    if (!Array.isArray(films)) {
      return err({ kind: "kinopoisk_unavailable" });
    }
    const movies: MovieSuggestion[] = [];
    for (const item of films) {
      if (!isRecord(item)) {
        continue;
      }
      const titleRu = typeof item.nameRu === "string" ? item.nameRu.trim() : "";
      const titleEn = typeof item.nameEn === "string" ? item.nameEn.trim() : "";
      const name = titleRu || titleEn;
      if (!name) {
        continue;
      }
      const released = yearOf(item.year);
      if (year !== null && released !== year) {
        continue;
      }
      movies.push({
        title: name,
        originalTitle: titleEn || undefined,
        year: released,
        posterUrl: posterOf(item.posterUrl),
      });
    }
    return ok(movies);
  }

  private async request(params: URLSearchParams): Promise<Result<Record<string, unknown>>> {
    const timeout = AbortSignal.timeout(10000);
    try {
      const response = await fetch(
        `https://kinopoiskapiunofficial.tech/api/v2.1/films/search-by-keyword?${params}`,
        {
          headers: { "X-API-KEY": this.key, Accept: "application/json" },
          signal: this.signal ? AbortSignal.any([this.signal, timeout]) : timeout,
          referrerPolicy: "no-referrer",
          cache: "no-store",
        },
      );
      if (response.status === 401 || response.status === 403) {
        return err({ kind: "kinopoisk_key" });
      }
      if (response.status === 402) {
        return err({ kind: "kinopoisk_quota" });
      }
      if (response.status === 429) {
        return err({ kind: "kinopoisk_limit" });
      }
      if (!response.ok) {
        return err({ kind: "kinopoisk_unavailable" });
      }
      const body: unknown = await response.json();
      return isRecord(body) ? ok(body) : err({ kind: "kinopoisk_unavailable" });
    } catch {
      return err({ kind: "kinopoisk_unavailable" });
    }
  }
}

function yearOf(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }
  const matched = /^(\d{4})/.exec(value.trim());
  return matched ? Number(matched[1]) : null;
}

function posterOf(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^https:\/\//i.test(value)) {
    return undefined;
  }
  const lower = value.toLowerCase();
  if (lower.includes("no-poster") || lower.includes("placeholder") || lower.includes("film_placeholder")) {
    return undefined;
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
